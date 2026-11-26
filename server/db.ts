import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type UserRole = 'student' | 'teacher' | 'technician' | 'admin';
export type TicketCategory = 'Hardware' | 'Software' | 'Network' | 'Facility';
export type TicketPriority = 'Low' | 'Medium' | 'High' | 'Critical';
export type TicketStatus = 'OPEN' | 'ASSIGNED' | 'IN PROGRESS' | 'RESOLVED';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const DB_PATH = path.join(DATA_DIR, 'tixo.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(storedHash, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function hashOtp(otp: string): string {
  return crypto.createHash('sha256').update(otp).digest('hex');
}

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      external_id TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL CHECK(role IN ('student', 'teacher', 'technician', 'admin')),
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      department TEXT NOT NULL,
      phone TEXT DEFAULT '',
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS authorized_college_records (
      external_id TEXT PRIMARY KEY,
      role TEXT NOT NULL CHECK(role IN ('student', 'teacher')),
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      department TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS otp_verifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      external_id TEXT NOT NULL,
      email TEXT NOT NULL,
      purpose TEXT NOT NULL CHECK(purpose IN ('register', 'reset')),
      otp_code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_assistance_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      external_id TEXT NOT NULL,
      email TEXT NOT NULL,
      role TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_code TEXT NOT NULL UNIQUE,
      reporter_id INTEGER NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('Hardware', 'Software', 'Network', 'Facility')),
      priority TEXT NOT NULL CHECK(priority IN ('Low', 'Medium', 'High', 'Critical')),
      status TEXT NOT NULL CHECK(status IN ('OPEN', 'ASSIGNED', 'IN PROGRESS', 'RESOLVED')),
      building TEXT NOT NULL,
      floor TEXT NOT NULL,
      room_lab TEXT NOT NULL,
      department TEXT NOT NULL,
      impact_assessment TEXT DEFAULT '',
      urgency_justification TEXT DEFAULT '',
      preferred_contact TEXT DEFAULT 'In-App Notification',
      is_confidential INTEGER NOT NULL DEFAULT 0,
      is_draft INTEGER NOT NULL DEFAULT 0,
      dynamic_details TEXT DEFAULT '{}',
      assigned_technician_id INTEGER REFERENCES users(id),
      resolution_note TEXT DEFAULT '',
      time_spent_minutes INTEGER DEFAULT 0,
      resolved_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ticket_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
      technician_id INTEGER REFERENCES users(id),
      assigned_by INTEGER NOT NULL REFERENCES users(id),
      action_type TEXT NOT NULL CHECK(action_type IN ('ASSIGN', 'REASSIGN', 'RETURN')),
      reason TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ticket_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
      actor_id INTEGER NOT NULL REFERENCES users(id),
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      note TEXT DEFAULT '',
      old_status TEXT,
      new_status TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ticket_evidence (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
      uploaded_by INTEGER NOT NULL REFERENCES users(id),
      stage TEXT NOT NULL CHECK(stage IN ('report', 'resolution', 'reopen')),
      file_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      file_size INTEGER NOT NULL DEFAULT 0,
      file_path TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      ticket_id INTEGER REFERENCES tickets(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'info',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reopening_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
      requested_by INTEGER NOT NULL REFERENCES users(id),
      reason TEXT NOT NULL,
      evidence_id INTEGER REFERENCES ticket_evidence(id),
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'APPROVED', 'REJECTED')),
      reviewed_by INTEGER REFERENCES users(id),
      decision_reason TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      reviewed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS dashboard_preferences (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      sidebar_collapsed INTEGER NOT NULL DEFAULT 0,
      widget_order TEXT NOT NULL DEFAULT '[]',
      hidden_widgets TEXT NOT NULL DEFAULT '[]',
      updated_at TEXT NOT NULL
    );
  `);

  seedInitialData();
}

function isoHoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3600 * 1000).toISOString();
}

function seedInitialData(): void {
  const userCountRow = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
  if (userCountRow.count > 0) return;

  const now = new Date().toISOString();

  // Seed authorized college records (includes both already-registered demo records and open records for registration testing)
  const insertAuthRecord = db.prepare(`
    INSERT INTO authorized_college_records (external_id, role, full_name, email, department)
    VALUES (?, ?, ?, ?, ?)
  `);

  const collegeRecords: Array<[string, 'student' | 'teacher', string, string, string]> = [
    ['STU-2026-101', 'student', 'Aarav Sharma', 'aarav.sharma@campus.edu', 'Computer Science'],
    ['STU-2026-102', 'student', 'Priya Nair', 'priya.nair@campus.edu', 'Electronics Engineering'],
    ['STU-2026-205', 'student', 'Diya Kapoor', 'diya.kapoor@campus.edu', 'Mechanical Engineering'],
    ['STU-2026-206', 'student', 'Kabir Mehta', 'kabir.mehta@campus.edu', 'Data Science'],
    ['FAC-2026-042', 'teacher', 'Prof. Meera Kulkarni', 'meera.kulkarni@campus.edu', 'Computer Science'],
    ['FAC-2026-088', 'teacher', 'Dr. Arjun Rao', 'arjun.rao@campus.edu', 'Physics & Photonics'],
    ['FAC-2026-089', 'teacher', 'Prof. Neha Bose', 'neha.bose@campus.edu', 'Information Technology'],
  ];

  for (const r of collegeRecords) {
    insertAuthRecord.run(...r);
  }

  // Seed development demo users with scrypt hashes (different per-user salts)
  const insertUser = db.prepare(`
    INSERT INTO users (external_id, role, full_name, email, department, phone, password_hash, password_salt, is_active, is_demo, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)
  `);

  const demoUsers: Array<{
    externalId: string;
    role: UserRole;
    name: string;
    email: string;
    dept: string;
    phone: string;
    pass: string;
  }> = [
    {
      externalId: 'STU-2026-101',
      role: 'student',
      name: 'Aarav Sharma',
      email: 'aarav.sharma@campus.edu',
      dept: 'Computer Science',
      phone: '+91-98201-10421',
      pass: 'Student@2026',
    },
    {
      externalId: 'STU-2026-102',
      role: 'student',
      name: 'Priya Nair',
      email: 'priya.nair@campus.edu',
      dept: 'Electronics Engineering',
      phone: '+91-98201-10422',
      pass: 'Student@2026',
    },
    {
      externalId: 'FAC-2026-042',
      role: 'teacher',
      name: 'Prof. Meera Kulkarni',
      email: 'meera.kulkarni@campus.edu',
      dept: 'Computer Science',
      phone: '+91-98201-20410',
      pass: 'Faculty@2026',
    },
    {
      externalId: 'TECH-2026-001',
      role: 'technician',
      name: 'Rohan Verma',
      email: 'rohan.verma@campus.edu',
      dept: 'Network & IT Infrastructure',
      phone: '+91-98201-30001',
      pass: 'Tech@2026',
    },
    {
      externalId: 'TECH-2026-002',
      role: 'technician',
      name: 'Kavita Desai',
      email: 'kavita.desai@campus.edu',
      dept: 'Lab Hardware & AV Systems',
      phone: '+91-98201-30002',
      pass: 'Tech@2026',
    },
    {
      externalId: 'ADM-2026-001',
      role: 'admin',
      name: 'Vikram Menon',
      email: 'vikram.menon@campus.edu',
      dept: 'Campus Operations',
      phone: '+91-98201-40001',
      pass: 'Admin@2026',
    },
  ];

  const userIds: Record<string, number> = {};
  for (const u of demoUsers) {
    const { hash, salt } = hashPassword(u.pass);
    const res = insertUser.run(u.externalId, u.role, u.name, u.email, u.dept, u.phone, hash, salt, now);
    userIds[u.externalId] = Number(res.lastInsertRowid);
  }

  const insertTicket = db.prepare(`
    INSERT INTO tickets (
      ticket_code, reporter_id, title, description, category, priority, status,
      building, floor, room_lab, department, impact_assessment, urgency_justification,
      preferred_contact, is_confidential, is_draft, dynamic_details,
      assigned_technician_id, resolution_note, time_spent_minutes, resolved_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertHistory = db.prepare(`
    INSERT INTO ticket_history (ticket_id, actor_id, actor_name, actor_role, action, note, old_status, new_status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertAssign = db.prepare(`
    INSERT INTO ticket_assignments (ticket_id, technician_id, assigned_by, action_type, reason, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertEvidence = db.prepare(`
    INSERT INTO ticket_evidence (ticket_id, uploaded_by, stage, file_name, mime_type, file_size, file_path, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, ticket_id, title, message, type, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, 0, ?)
  `);

  const stu1 = userIds['STU-2026-101'];
  const stu2 = userIds['STU-2026-102'];
  const fac1 = userIds['FAC-2026-042'];
  const tech1 = userIds['TECH-2026-001'];
  const tech2 = userIds['TECH-2026-002'];
  const admin1 = userIds['ADM-2026-001'];

  // Ticket 1: RESOLVED (with realistic timing for analytics)
  const t1Created = isoHoursAgo(48);
  const t1Resolved = isoHoursAgo(42);
  const t1 = Number(
    insertTicket.run(
      'TIXO-2026-0001',
      stu1,
      'Overhead projector HDMI signal dropping in Lecture Hall 104',
      'The ceiling-mounted Epson projector loses HDMI sync every 4 minutes during lab demonstrations, flashing "No Signal" on the podium wall plate.',
      'Hardware',
      'High',
      'RESOLVED',
      'Innovation Block',
      '1st Floor',
      'LH-104',
      'Computer Science',
      'Affects 65 students during morning algorithms lecture',
      'Core systems lectures require live code projection',
      'Email & In-App',
      0,
      JSON.stringify({ deviceType: 'Projector / AV', assetId: 'AV-IB1-104', equipmentName: 'Epson EB-L520U' }),
      tech2,
      'Replaced faulty 10m HDMI coupler inside podium wall plate and tested sustained 4K signal for 25 minutes.',
      45,
      t1Resolved,
      t1Created,
      t1Resolved
    ).lastInsertRowid
  );
  insertHistory.run(t1, stu1, 'Aarav Sharma', 'student', 'Ticket submitted', 'Initial issue report filed with podium photo.', null, 'OPEN', t1Created);
  insertAssign.run(t1, tech2, admin1, 'ASSIGN', 'Assigned to AV & Hardware specialist', isoHoursAgo(47));
  insertHistory.run(t1, admin1, 'Vikram Menon', 'admin', 'Ticket assigned', 'Assigned to Kavita Desai for AV inspection.', 'OPEN', 'ASSIGNED', isoHoursAgo(47));
  insertHistory.run(t1, tech2, 'Kavita Desai', 'technician', 'Work started', 'Inspecting wall plate HDMI matrix and ceiling projector input.', 'ASSIGNED', 'IN PROGRESS', isoHoursAgo(44));
  insertHistory.run(t1, tech2, 'Kavita Desai', 'technician', 'Ticket resolved', 'Replaced faulty 10m HDMI coupler inside podium wall plate and tested sustained 4K signal for 25 minutes.', 'IN PROGRESS', 'RESOLVED', t1Resolved);
  insertEvidence.run(t1, stu1, 'report', 'lecture_hall_projector.jpg', 'image/jpeg', 248120, '/src/assets/images/evidence_projector_lab_1795698191363.jpg', t1Created);

  // Ticket 2: IN PROGRESS (Network switch issue in Lab 2)
  const t2Created = isoHoursAgo(18);
  const t2 = Number(
    insertTicket.run(
      'TIXO-2026-0002',
      fac1,
      'Packet loss and amber port fault on Lab 2 distribution switch',
      'Workstations 12 through 18 in Computer Lab 2 are experiencing 35% packet loss and intermittent DHCP lease drops on wired LAN.',
      'Network',
      'Critical',
      'IN PROGRESS',
      'Innovation Block',
      '2nd Floor',
      'Lab 2',
      'Computer Science',
      'Blocks scheduled distributed systems lab evaluation for 40 students',
      'Exam lab batch starts tomorrow morning',
      'Phone & In-App',
      0,
      JSON.stringify({ connectionType: 'LAN', networkLocation: 'Innovation Block · Rack IB2-SW02', connectivityProblem: 'Severe packet loss and amber uplink LED on port 14' }),
      tech1,
      '',
      0,
      null,
      t2Created,
      isoHoursAgo(6)
    ).lastInsertRowid
  );
  insertHistory.run(t2, fac1, 'Prof. Meera Kulkarni', 'teacher', 'Ticket submitted', 'Reported LAN instability across row B in Lab 2.', null, 'OPEN', t2Created);
  insertAssign.run(t2, tech1, admin1, 'ASSIGN', 'Urgent network escalation', isoHoursAgo(16));
  insertHistory.run(t2, admin1, 'Vikram Menon', 'admin', 'Ticket assigned', 'Assigned to Rohan Verma for immediate rack diagnostics.', 'OPEN', 'ASSIGNED', isoHoursAgo(16));
  insertHistory.run(t2, tech1, 'Rohan Verma', 'technician', 'Work started', 'Verified amber warning on port 14 of LA6-SW-02; testing spare SFP+ patch.', 'ASSIGNED', 'IN PROGRESS', isoHoursAgo(6));
  insertEvidence.run(t2, fac1, 'report', 'lab2_switch_rack.jpg', 'image/jpeg', 312450, '/src/assets/images/evidence_network_switch_1795698191592.jpg', t2Created);

  // Ticket 3: ASSIGNED (Software license / compiler issue)
  const t3Created = isoHoursAgo(10);
  const t3 = Number(
    insertTicket.run(
      'TIXO-2026-0003',
      stu1,
      'MATLAB R2026a license server timeout in Simulation Lab 4',
      'Launching MATLAB on any terminal in Simulation Lab 4 throws FlexNet Error -15: Cannot connect to license server system.',
      'Software',
      'Medium',
      'ASSIGNED',
      'Engineering Annex',
      '3rd Floor',
      'Sim Lab 4',
      'Computer Science',
      'Delays numerical modeling coursework submissions',
      'Needed before Friday lab check-off',
      'In-App Notification',
      0,
      JSON.stringify({ applicationName: 'MATLAB R2026a', errorDescription: 'FlexNet Licensing error: -15,570', operatingSystem: 'Ubuntu 24.04 LTS' }),
      tech1,
      '',
      0,
      null,
      t3Created,
      isoHoursAgo(8)
    ).lastInsertRowid
  );
  insertHistory.run(t3, stu1, 'Aarav Sharma', 'student', 'Ticket submitted', 'FlexNet license daemon unreachable from Sim Lab 4 subnet.', null, 'OPEN', t3Created);
  insertAssign.run(t3, tech1, admin1, 'ASSIGN', 'Assigned to IT infrastructure team', isoHoursAgo(8));
  insertHistory.run(t3, admin1, 'Vikram Menon', 'admin', 'Ticket assigned', 'Assigned to Rohan Verma to verify campus FlexNet daemon.', 'OPEN', 'ASSIGNED', isoHoursAgo(8));

  // Ticket 4: OPEN (Pending admin assignment)
  const t4Created = isoHoursAgo(4);
  const t4 = Number(
    insertTicket.run(
      'TIXO-2026-0004',
      stu2,
      'Oscilloscope bench power strip tripping breaker in Embedded Lab',
      'Bench #4 power rail trips the 16A MCB whenever two benchtop oscilloscopes and a DC power supply are powered together.',
      'Facility',
      'High',
      'OPEN',
      'Science Wing',
      '2nd Floor',
      'Embedded Lab 203',
      'Electronics Engineering',
      'Safety concern and loss of 4 lab benches during practicals',
      'Sparking sound heard near under-desk surge strip',
      'Phone & In-App',
      0,
      JSON.stringify({ building: 'Science Wing', room: 'Embedded Lab 203', facilityType: 'Electrical & Power' }),
      null,
      '',
      0,
      null,
      t4Created,
      t4Created
    ).lastInsertRowid
  );
  insertHistory.run(t4, stu2, 'Priya Nair', 'student', 'Ticket submitted', 'Reported tripping breaker on Bench #4.', null, 'OPEN', t4Created);

  // Ticket 5: RESOLVED (Recurring Lab 2 network issue from earlier week for intelligence panel)
  const t5Created = isoHoursAgo(96);
  const t5Resolved = isoHoursAgo(88);
  const t5 = Number(
    insertTicket.run(
      'TIXO-2026-0005',
      stu1,
      'Campus Wi-Fi EduCampus-5G authentication drop in Lab 2',
      'Devices inside Lab 2 intermittently de-authenticate from EduCampus-5G access point AP-IB2-04 every 15 minutes.',
      'Network',
      'High',
      'RESOLVED',
      'Innovation Block',
      '2nd Floor',
      'Lab 2',
      'Computer Science',
      'Students unable to pull Git repositories during studio session',
      'Disrupts collaborative coding lab',
      'In-App Notification',
      0,
      JSON.stringify({ connectionType: 'Wi-Fi', networkLocation: 'Innovation Block · Lab 2', connectivityProblem: '802.1X RADIUS re-auth timeout' }),
      tech1,
      'Updated AP-IB2-04 firmware and shifted channel width from 80MHz to 40MHz to eliminate DFS radar drops.',
      65,
      t5Resolved,
      t5Created,
      t5Resolved
    ).lastInsertRowid
  );
  insertHistory.run(t5, stu1, 'Aarav Sharma', 'student', 'Ticket submitted', 'Reported Wi-Fi dropouts in Lab 2.', null, 'OPEN', t5Created);
  insertHistory.run(t5, admin1, 'Vikram Menon', 'admin', 'Ticket assigned', 'Assigned to Rohan Verma.', 'OPEN', 'ASSIGNED', isoHoursAgo(94));
  insertHistory.run(t5, tech1, 'Rohan Verma', 'technician', 'Work started', 'Reviewing RADIUS logs on controller.', 'ASSIGNED', 'IN PROGRESS', isoHoursAgo(91));
  insertHistory.run(t5, tech1, 'Rohan Verma', 'technician', 'Ticket resolved', 'Updated AP-IB2-04 firmware and shifted channel width from 80MHz to 40MHz.', 'IN PROGRESS', 'RESOLVED', t5Resolved);

  // Ticket 6: RESOLVED (Facility HVAC in Central Library)
  const t6Created = isoHoursAgo(72);
  const t6Resolved = isoHoursAgo(60);
  const t6 = Number(
    insertTicket.run(
      'TIXO-2026-0006',
      fac1,
      'HVAC cooling failure in Quiet Reading Zone B',
      'Ambient temperature climbed above 29°C in Reading Zone B after air handler fan belt slipped.',
      'Facility',
      'Medium',
      'RESOLVED',
      'Central Library',
      '2nd Floor',
      'Reading Zone B',
      'Computer Science',
      'Uncomfortable study conditions for ~80 students',
      'Midterm preparation week',
      'Email',
      0,
      JSON.stringify({ building: 'Central Library', room: 'Reading Zone B', facilityType: 'HVAC / Ventilation' }),
      tech2,
      'Tensioned AHU-2B drive belt and recalibrated zone damper actuator.',
      90,
      t6Resolved,
      t6Created,
      t6Resolved
    ).lastInsertRowid
  );
  insertHistory.run(t6, fac1, 'Prof. Meera Kulkarni', 'teacher', 'Ticket submitted', 'Reported HVAC overheating.', null, 'OPEN', t6Created);
  insertHistory.run(t6, tech2, 'Kavita Desai', 'technician', 'Ticket resolved', 'Tensioned AHU-2B drive belt and recalibrated zone damper actuator.', 'IN PROGRESS', 'RESOLVED', t6Resolved);

  // Notifications
  insertNotif.run(stu1, t1, 'Ticket TIXO-2026-0001 Resolved', 'Kavita Desai resolved "Overhead projector HDMI signal dropping in Lecture Hall 104".', 'resolved', t1Resolved);
  insertNotif.run(stu1, t3, 'Technician Assigned to TIXO-2026-0003', 'Rohan Verma has been assigned to investigate the MATLAB license timeout.', 'assigned', isoHoursAgo(8));
  insertNotif.run(fac1, t2, 'Work Started on TIXO-2026-0002', 'Rohan Verma started diagnostics on Lab 2 distribution switch.', 'progress', isoHoursAgo(6));
  insertNotif.run(admin1, t4, 'New High-Priority Ticket TIXO-2026-0004', 'Priya Nair reported a tripping breaker in Embedded Lab 203 awaiting assignment.', 'new', t4Created);
  insertNotif.run(tech1, t3, 'New Assignment: TIXO-2026-0003', 'Admin assigned MATLAB R2026a license server timeout in Sim Lab 4 to you.', 'assigned', isoHoursAgo(8));
}
