import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { createServer as createViteServer } from 'vite';
import {
  db,
  initDatabase,
  hashPassword,
  verifyPassword,
  hashOtp,
  UserRole,
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from './server/db.ts';
import { analyzeReportDraft, parseSmartSearch, chatAssistant } from './server/ai.ts';

initDatabase();

const PORT = Number(process.env.PORT || 3000);
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

interface AuthUser {
  id: number;
  external_id: string;
  role: UserRole;
  full_name: string;
  email: string;
  department: string;
  phone: string;
  is_demo: number;
}

interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

const VALID_ROLES: UserRole[] = ['student', 'teacher', 'technician', 'admin'];
const VALID_CATEGORIES: TicketCategory[] = ['Hardware', 'Software', 'Network', 'Facility'];
const VALID_PRIORITIES: TicketPriority[] = ['Low', 'Medium', 'High', 'Critical'];

function signToken(payload: { userId: number; role: UserRole; exp: number }): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): { userId: number; role: UserRole; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed.userId || !parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid token.' });
    return;
  }
  const user = db
    .prepare(
      'SELECT id, external_id, role, full_name, email, department, phone, is_demo, is_active FROM users WHERE id = ?'
    )
    .get(payload.userId) as (AuthUser & { is_active: number }) | undefined;

  if (!user || !user.is_active) {
    res.status(401).json({ error: 'Account is inactive or not found.' });
    return;
  }
  req.user = {
    id: user.id,
    external_id: user.external_id,
    role: user.role,
    full_name: user.full_name,
    email: user.email,
    department: user.department,
    phone: user.phone,
    is_demo: user.is_demo,
  };
  next();
}

function requireRole(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Access denied: insufficient role permissions for this operation.' });
      return;
    }
    next();
  };
}

function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function createNotification(userId: number, ticketId: number | null, title: string, message: string, type = 'info'): void {
  db.prepare(
    'INSERT INTO notifications (user_id, ticket_id, title, message, type, is_read, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)'
  ).run(userId, ticketId, title, message, type, new Date().toISOString());
}

function notifyAdmins(ticketId: number | null, title: string, message: string, type = 'info'): void {
  const admins = db.prepare("SELECT id FROM users WHERE role = 'admin' AND is_active = 1").all() as Array<{ id: number }>;
  for (const a of admins) {
    createNotification(a.id, ticketId, title, message, type);
  }
}

function canViewTicket(user: AuthUser, ticket: { reporter_id: number; assigned_technician_id: number | null; is_draft: number }): boolean {
  if (ticket.is_draft && ticket.reporter_id !== user.id) return false;
  if (user.role === 'admin') return true;
  if (user.role === 'technician') return ticket.assigned_technician_id === user.id;
  return ticket.reporter_id === user.id;
}

function nextTicketCode(): string {
  const year = new Date().getFullYear();
  const row = db
    .prepare("SELECT ticket_code FROM tickets WHERE ticket_code LIKE ? ORDER BY id DESC LIMIT 1")
    .get(`TIXO-${year}-%`) as { ticket_code: string } | undefined;
  let seq = 1;
  if (row?.ticket_code) {
    const parts = row.ticket_code.split('-');
    const lastNum = parseInt(parts[2] || '0', 10);
    if (!Number.isNaN(lastNum)) seq = lastNum + 1;
  }
  return `TIXO-${year}-${String(seq).padStart(4, '0')}`;
}

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
    const safeName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
    cb(null, safeName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new Error('Unsupported file type. Allowed: JPG, PNG, WEBP, GIF, MP4, WEBM.'));
      return;
    }
    cb(null, true);
  },
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      smtpConfigured: isSmtpConfigured(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    });
  });

  // Safe uploaded file serving (path traversal protected)
  app.get('/api/uploads/:filename', (req, res) => {
    const rawName = path.basename(req.params.filename || '');
    const resolved = path.resolve(UPLOADS_DIR, rawName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    res.sendFile(resolved);
  });

  // Upload endpoint
  app.post('/api/uploads', authenticate, (req: AuthenticatedRequest, res: Response) => {
    upload.array('files', 5)(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'File upload failed.' });
        return;
      }
      const files = (req.files as Express.Multer.File[]) || [];
      const uploaded = files.map((f) => ({
        file_name: f.originalname,
        mime_type: f.mimetype,
        file_size: f.size,
        file_path: `/api/uploads/${f.filename}`,
      }));
      res.json({ files: uploaded });
    });
  });

  // =================== AUTHENTICATION ROUTES ===================

  app.post('/api/auth/login', (req, res) => {
    const { externalId, password, role, rememberMe } = req.body || {};
    if (!externalId || !password || !role || !VALID_ROLES.includes(role)) {
      res.status(400).json({ error: 'Role, ID, and password are required.' });
      return;
    }

    const user = db
      .prepare('SELECT * FROM users WHERE UPPER(external_id) = UPPER(?)')
      .get(String(externalId).trim()) as
      | (AuthUser & { password_hash: string; password_salt: string; is_active: number })
      | undefined;

    if (!user || !user.is_active) {
      res.status(401).json({ error: 'Invalid credentials or inactive account.' });
      return;
    }

    if (user.role !== role) {
      res.status(403).json({
        error: `This ID belongs to a ${user.role} account. Please sign in through the ${user.role} portal.`,
      });
      return;
    }

    if (!verifyPassword(String(password), user.password_hash, user.password_salt)) {
      res.status(401).json({ error: 'Invalid credentials.' });
      return;
    }

    const ttlMs = (rememberMe ? 168 : 12) * 3600 * 1000;
    const token = signToken({ userId: user.id, role: user.role, exp: Date.now() + ttlMs });

    res.json({
      token,
      user: {
        id: user.id,
        external_id: user.external_id,
        role: user.role,
        full_name: user.full_name,
        email: user.email,
        department: user.department,
        phone: user.phone,
        is_demo: user.is_demo,
      },
    });
  });

  // Clearly labelled development demo account quick-login (strictly for seeded is_demo=1 accounts)
  app.post('/api/auth/demo-login', (req, res) => {
    const { externalId, role } = req.body || {};
    if (!externalId || !role || !VALID_ROLES.includes(role)) {
      res.status(400).json({ error: 'Valid demo externalId and role are required.' });
      return;
    }
    const user = db
      .prepare('SELECT * FROM users WHERE external_id = ? AND role = ? AND is_demo = 1 AND is_active = 1')
      .get(String(externalId).trim(), role) as AuthUser | undefined;

    if (!user) {
      res.status(404).json({ error: 'Development demo account not found.' });
      return;
    }

    const token = signToken({ userId: user.id, role: user.role, exp: Date.now() + 12 * 3600 * 1000 });
    res.json({
      token,
      user: {
        id: user.id,
        external_id: user.external_id,
        role: user.role,
        full_name: user.full_name,
        email: user.email,
        department: user.department,
        phone: user.phone,
        is_demo: user.is_demo,
      },
    });
  });

  app.get('/api/auth/demo-accounts', (_req, res) => {
    const rows = db
      .prepare('SELECT external_id, role, full_name, email, department FROM users WHERE is_demo = 1 ORDER BY id ASC')
      .all();
    const openRecords = db
      .prepare(
        `SELECT r.external_id, r.role, r.full_name, r.email, r.department
         FROM authorized_college_records r
         LEFT JOIN users u ON UPPER(u.external_id) = UPPER(r.external_id)
         WHERE u.id IS NULL`
      )
      .all();
    res.json({ demoAccounts: rows, availableRegistrationRecords: openRecords });
  });

  app.get('/api/auth/me', authenticate, (req: AuthenticatedRequest, res: Response) => {
    res.json({ user: req.user });
  });

  // Registration Step 1: Validate college ID + email against authorized_college_records & issue OTP
  app.post('/api/auth/register/request-otp', (req, res) => {
    const { externalId, email, role } = req.body || {};
    if (role !== 'student' && role !== 'teacher') {
      res.status(403).json({ error: 'Public registration is restricted to Student and Teacher/Staff accounts.' });
      return;
    }
    if (!externalId || !email) {
      res.status(400).json({ error: 'College ID and registered college email are required.' });
      return;
    }

    const record = db
      .prepare(
        'SELECT * FROM authorized_college_records WHERE UPPER(external_id) = UPPER(?) AND LOWER(email) = LOWER(?) AND role = ?'
      )
      .get(String(externalId).trim(), String(email).trim(), role) as
      | { external_id: string; role: string; full_name: string; email: string; department: string }
      | undefined;

    if (!record) {
      res.status(404).json({
        error: 'No matching authorized college record found for this ID, email, and role.',
      });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE UPPER(external_id) = UPPER(?) OR LOWER(email) = LOWER(?)')
      .get(record.external_id, record.email);

    if (existing) {
      res.status(409).json({ error: 'An account for this college record is already activated. Please sign in.' });
      return;
    }

    const otp = String(crypto.randomInt(100000, 999999));
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    db.prepare(
      'INSERT INTO otp_verifications (external_id, email, purpose, otp_code_hash, expires_at, verified, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)'
    ).run(record.external_id, record.email, 'register', hashOtp(otp), expiresAt, now);

    const emailDelivered = isSmtpConfigured();
    res.json({
      verifiedRecord: record,
      emailDelivered,
      devOtpPreview: emailDelivered ? undefined : otp,
      message: emailDelivered
        ? `Verification code sent to ${record.email}.`
        : 'Email delivery is not configured in this local environment. Use the development-only OTP code displayed below.',
    });
  });

  app.post('/api/auth/register/verify-otp', (req, res) => {
    const { externalId, otp } = req.body || {};
    if (!externalId || !otp) {
      res.status(400).json({ error: 'College ID and OTP code are required.' });
      return;
    }
    const row = db
      .prepare(
        "SELECT * FROM otp_verifications WHERE UPPER(external_id) = UPPER(?) AND purpose = 'register' ORDER BY id DESC LIMIT 1"
      )
      .get(String(externalId).trim()) as
      | { id: number; otp_code_hash: string; expires_at: string }
      | undefined;

    if (!row || new Date(row.expires_at).getTime() < Date.now()) {
      res.status(400).json({ error: 'OTP has expired or was not requested.' });
      return;
    }
    if (row.otp_code_hash !== hashOtp(String(otp).trim())) {
      res.status(400).json({ error: 'Invalid OTP code.' });
      return;
    }
    db.prepare('UPDATE otp_verifications SET verified = 1 WHERE id = ?').run(row.id);
    res.json({ verified: true });
  });

  app.post('/api/auth/register/complete', (req, res) => {
    const { externalId, role, fullName, department, phone, password } = req.body || {};
    if (role !== 'student' && role !== 'teacher') {
      res.status(403).json({ error: 'Only Student and Teacher accounts can be registered publicly.' });
      return;
    }
    if (!externalId || !fullName || !department || !password || String(password).length < 8) {
      res.status(400).json({ error: 'All profile fields and a password (min 8 chars) are required.' });
      return;
    }

    const verifiedOtp = db
      .prepare(
        "SELECT * FROM otp_verifications WHERE UPPER(external_id) = UPPER(?) AND purpose = 'register' AND verified = 1 ORDER BY id DESC LIMIT 1"
      )
      .get(String(externalId).trim()) as { id: number; email: string } | undefined;

    if (!verifiedOtp) {
      res.status(400).json({ error: 'Email OTP verification must be completed first.' });
      return;
    }

    const record = db
      .prepare('SELECT * FROM authorized_college_records WHERE UPPER(external_id) = UPPER(?) AND role = ?')
      .get(String(externalId).trim(), role) as
      | { external_id: string; email: string }
      | undefined;

    if (!record) {
      res.status(404).json({ error: 'Authorized college record not found.' });
      return;
    }

    const { hash, salt } = hashPassword(String(password));
    const now = new Date().toISOString();

    try {
      const insertRes = db
        .prepare(
          `INSERT INTO users (external_id, role, full_name, email, department, phone, password_hash, password_salt, is_active, is_demo, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?)`
        )
        .run(
          record.external_id,
          role,
          String(fullName).trim(),
          record.email,
          String(department).trim(),
          String(phone || '').trim(),
          hash,
          salt,
          now
        );
      const userId = Number(insertRes.lastInsertRowid);
      const token = signToken({ userId, role, exp: Date.now() + 12 * 3600 * 1000 });
      res.status(201).json({
        token,
        user: {
          id: userId,
          external_id: record.external_id,
          role,
          full_name: String(fullName).trim(),
          email: record.email,
          department: String(department).trim(),
          phone: String(phone || '').trim(),
          is_demo: 0,
        },
      });
    } catch {
      res.status(409).json({ error: 'Account already exists.' });
    }
  });

  // Forgot Password OTP & Admin Assistance
  app.post('/api/auth/forgot/request-otp', (req, res) => {
    const { externalId, email, role } = req.body || {};
    if (!externalId || !email || !role || !VALID_ROLES.includes(role)) {
      res.status(400).json({ error: 'Role, ID, and registered email are required.' });
      return;
    }

    const user = db
      .prepare('SELECT id, external_id, email, role FROM users WHERE UPPER(external_id) = UPPER(?) AND LOWER(email) = LOWER(?) AND role = ?')
      .get(String(externalId).trim(), String(email).trim(), role) as
      | { id: number; external_id: string; email: string; role: string }
      | undefined;

    if (!user) {
      res.status(404).json({ error: 'No matching account found. You may submit an Admin Assistance request below.' });
      return;
    }

    const otp = String(crypto.randomInt(100000, 999999));
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    db.prepare(
      'INSERT INTO otp_verifications (external_id, email, purpose, otp_code_hash, expires_at, verified, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)'
    ).run(user.external_id, user.email, 'reset', hashOtp(otp), expiresAt, now);

    const emailDelivered = isSmtpConfigured();
    res.json({
      emailDelivered,
      devOtpPreview: emailDelivered ? undefined : otp,
      message: emailDelivered
        ? `Password reset OTP sent to ${user.email}.`
        : 'Email delivery is not configured locally. Use the development-only OTP preview below.',
    });
  });

  app.post('/api/auth/forgot/reset', (req, res) => {
    const { externalId, otp, newPassword } = req.body || {};
    if (!externalId || !otp || !newPassword || String(newPassword).length < 8) {
      res.status(400).json({ error: 'ID, OTP, and new password (min 8 chars) are required.' });
      return;
    }
    const row = db
      .prepare("SELECT * FROM otp_verifications WHERE UPPER(external_id) = UPPER(?) AND purpose = 'reset' ORDER BY id DESC LIMIT 1")
      .get(String(externalId).trim()) as { id: number; otp_code_hash: string; expires_at: string } | undefined;

    if (!row || new Date(row.expires_at).getTime() < Date.now() || row.otp_code_hash !== hashOtp(String(otp).trim())) {
      res.status(400).json({ error: 'Invalid or expired OTP code.' });
      return;
    }

    const { hash, salt } = hashPassword(String(newPassword));
    db.prepare('UPDATE users SET password_hash = ?, password_salt = ? WHERE UPPER(external_id) = UPPER(?)').run(
      hash,
      salt,
      String(externalId).trim()
    );
    db.prepare('UPDATE otp_verifications SET verified = 1 WHERE id = ?').run(row.id);
    res.json({ message: 'Password updated successfully. You may now sign in.' });
  });

  app.post('/api/auth/forgot/admin-assist', (req, res) => {
    const { externalId, email, role, reason } = req.body || {};
    if (!externalId || !email || !role || !reason) {
      res.status(400).json({ error: 'ID, email, role, and reason are required.' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO admin_assistance_requests (external_id, email, role, reason, status, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(String(externalId).trim(), String(email).trim(), String(role), String(reason).trim(), 'PENDING', now);

    notifyAdmins(
      null,
      'Account Recovery Assistance Requested',
      `${role.toUpperCase()} ID ${externalId} (${email}) requested admin recovery help: ${reason}`,
      'warning'
    );
    res.status(201).json({ message: 'Recovery request logged for Campus Admin review.' });
  });

  // =================== TICKET ROUTES ===================

  app.get('/api/tickets', authenticate, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const { q, category, priority, status, building, department, includeDrafts } = req.query;

    const conditions: string[] = [];
    const params: Array<string | number> = [];

    if (user.role === 'student' || user.role === 'teacher') {
      conditions.push('t.reporter_id = ?');
      params.push(user.id);
    } else if (user.role === 'technician') {
      conditions.push('t.assigned_technician_id = ? AND t.is_draft = 0');
      params.push(user.id);
    } else if (user.role === 'admin') {
      if (includeDrafts === 'true') {
        conditions.push('(t.is_draft = 0 OR t.reporter_id = ?)');
        params.push(user.id);
      } else {
        conditions.push('t.is_draft = 0');
      }
    }

    if (category && VALID_CATEGORIES.includes(category as TicketCategory)) {
      conditions.push('t.category = ?');
      params.push(String(category));
    }
    if (priority && VALID_PRIORITIES.includes(priority as TicketPriority)) {
      conditions.push('t.priority = ?');
      params.push(String(priority));
    }
    if (status && ['OPEN', 'ASSIGNED', 'IN PROGRESS', 'RESOLVED'].includes(String(status))) {
      conditions.push('t.status = ?');
      params.push(String(status));
    }
    if (building) {
      conditions.push('LOWER(t.building) LIKE LOWER(?)');
      params.push(`%${String(building).trim()}%`);
    }
    if (department) {
      conditions.push('LOWER(t.department) LIKE LOWER(?)');
      params.push(`%${String(department).trim()}%`);
    }
    if (q) {
      const words = String(q).trim().split(/\s+/).filter(Boolean);
      for (const w of words) {
        conditions.push(
          '(LOWER(t.ticket_code) LIKE LOWER(?) OR LOWER(t.title) LIKE LOWER(?) OR LOWER(t.description) LIKE LOWER(?) OR LOWER(t.room_lab) LIKE LOWER(?) OR LOWER(t.building) LIKE LOWER(?))'
        );
        const pat = `%${w}%`;
        params.push(pat, pat, pat, pat, pat);
      }
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT t.*,
                r.full_name as reporter_name, r.external_id as reporter_external_id, r.role as reporter_role,
                tech.full_name as technician_name, tech.external_id as technician_external_id
         FROM tickets t
         JOIN users r ON t.reporter_id = r.id
         LEFT JOIN users tech ON t.assigned_technician_id = tech.id
         ${whereClause}
         ORDER BY t.updated_at DESC`
      )
      .all(...params) as Array<Record<string, unknown>>;

    res.json({ tickets: rows });
  });

  // Department-wide non-confidential visibility for Teachers/Staff
  app.get('/api/tickets/department', authenticate, requireRole('teacher', 'admin'), (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    const rows = db
      .prepare(
        `SELECT t.id, t.ticket_code, t.title, t.category, t.priority, t.status, t.building, t.floor, t.room_lab, t.department, t.created_at, t.updated_at, t.is_confidential,
                CASE WHEN t.is_confidential = 1 AND t.reporter_id != ? THEN 'Confidential Reporter' ELSE r.full_name END as reporter_name
         FROM tickets t
         JOIN users r ON t.reporter_id = r.id
         WHERE t.is_draft = 0 AND t.department = ?
         ORDER BY t.updated_at DESC`
      )
      .all(user.id, user.department);
    res.json({ tickets: rows });
  });

  app.post('/api/tickets/check-duplicates', authenticate, (req: AuthenticatedRequest, res: Response) => {
    const { title = '', description = '', category = '', building = '', room_lab = '' } = req.body || {};
    if (!building && !title && !room_lab) {
      res.json({ matches: [] });
      return;
    }

    const active = db
      .prepare(
        `SELECT id, ticket_code, title, description, category, priority, status, building, floor, room_lab, created_at
         FROM tickets
         WHERE is_draft = 0 AND status != 'RESOLVED'`
      )
      .all() as Array<{
      id: number;
      ticket_code: string;
      title: string;
      description: string;
      category: string;
      priority: string;
      status: string;
      building: string;
      floor: string;
      room_lab: string;
      created_at: string;
    }>;

    const inputTokens = new Set(
      `${title} ${description} ${room_lab}`
        .toLowerCase()
        .replace(/[^\w\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2)
    );

    const matches = active
      .map((t) => {
        let score = 0;
        if (building && t.building.toLowerCase() === String(building).toLowerCase()) score += 3;
        if (room_lab && t.room_lab.toLowerCase().includes(String(room_lab).toLowerCase())) score += 3;
        if (category && t.category === category) score += 2;
        const targetWords = `${t.title} ${t.description} ${t.room_lab}`.toLowerCase().split(/\s+/);
        let overlap = 0;
        for (const w of targetWords) {
          if (inputTokens.has(w.replace(/[^\w]/g, ''))) overlap++;
        }
        score += Math.min(overlap, 5);
        return { ...t, matchScore: score };
      })
      .filter((t) => t.matchScore >= 5)
      .sort((a, b) => b.matchScore - a.matchScore)
      .slice(0, 3);

    res.json({ matches });
  });

  app.get('/api/tickets/:id', authenticate, (req: AuthenticatedRequest, res: Response) => {
    const ticketId = Number(req.params.id);
    if (!Number.isInteger(ticketId)) {
      res.status(400).json({ error: 'Invalid ticket ID.' });
      return;
    }

    const ticket = db
      .prepare(
        `SELECT t.*,
                r.full_name as reporter_name, r.external_id as reporter_external_id, r.role as reporter_role, r.email as reporter_email,
                tech.full_name as technician_name, tech.external_id as technician_external_id, tech.email as technician_email
         FROM tickets t
         JOIN users r ON t.reporter_id = r.id
         LEFT JOIN users tech ON t.assigned_technician_id = tech.id
         WHERE t.id = ?`
      )
      .get(ticketId) as (Record<string, unknown> & { reporter_id: number; assigned_technician_id: number | null; is_draft: number; is_confidential: number }) | undefined;

    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }

    if (!canViewTicket(req.user!, ticket)) {
      res.status(403).json({ error: 'Access denied: you are not authorized to view this ticket.' });
      return;
    }

    // Mask reporter identity on confidential tickets for technicians
    if (ticket.is_confidential === 1 && req.user!.role === 'technician') {
      ticket.reporter_name = 'Confidential Reporter';
      ticket.reporter_external_id = 'CONFIDENTIAL';
      ticket.reporter_email = '';
    }

    const history = db
      .prepare('SELECT * FROM ticket_history WHERE ticket_id = ? ORDER BY created_at ASC, id ASC')
      .all(ticketId);
    const evidence = db
      .prepare('SELECT * FROM ticket_evidence WHERE ticket_id = ? ORDER BY created_at ASC')
      .all(ticketId);
    const assignments = db
      .prepare(
        `SELECT a.*, tech.full_name as technician_name, admin.full_name as assigned_by_name
         FROM ticket_assignments a
         LEFT JOIN users tech ON a.technician_id = tech.id
         JOIN users admin ON a.assigned_by = admin.id
         WHERE a.ticket_id = ?
         ORDER BY a.created_at ASC`
      )
      .all(ticketId);
    const reopenRequests = db
      .prepare(
        `SELECT rr.*, reqUser.full_name as requested_by_name, revUser.full_name as reviewed_by_name
         FROM reopening_requests rr
         JOIN users reqUser ON rr.requested_by = reqUser.id
         LEFT JOIN users revUser ON rr.reviewed_by = revUser.id
         WHERE rr.ticket_id = ?
         ORDER BY rr.created_at DESC`
      )
      .all(ticketId);

    res.json({ ticket, history, evidence, assignments, reopenRequests });
  });

  app.post('/api/tickets', authenticate, (req: AuthenticatedRequest, res: Response) => {
    const user = req.user!;
    if (user.role === 'technician') {
      res.status(403).json({ error: 'Technicians manage assigned tickets and do not submit student/staff issue reports.' });
      return;
    }

    const {
      title,
      description,
      category,
      priority,
      building,
      floor,
      room_lab,
      department,
      impact_assessment = '',
      urgency_justification = '',
      preferred_contact = 'In-App Notification',
      is_confidential = false,
      is_draft = false,
      dynamic_details = {},
      evidence_files = [],
    } = req.body || {};

    if (!is_draft) {
      if (!title?.trim() || !description?.trim() || !building?.trim() || !floor?.trim() || !room_lab?.trim() || !department?.trim()) {
        res.status(400).json({ error: 'Title, description, building, floor, room/lab, and department are mandatory.' });
        return;
      }
      if (!VALID_CATEGORIES.includes(category) || !VALID_PRIORITIES.includes(priority)) {
        res.status(400).json({ error: 'Valid category and priority are required.' });
        return;
      }
    }

    const now = new Date().toISOString();
    const ticketCode = is_draft ? `DRAFT-${Date.now()}` : nextTicketCode();

    const insertRes = db
      .prepare(
        `INSERT INTO tickets (
          ticket_code, reporter_id, title, description, category, priority, status,
          building, floor, room_lab, department, impact_assessment, urgency_justification,
          preferred_contact, is_confidential, is_draft, dynamic_details, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        ticketCode,
        user.id,
        String(title || 'Untitled Draft').trim(),
        String(description || '').trim(),
        VALID_CATEGORIES.includes(category) ? category : 'Hardware',
        VALID_PRIORITIES.includes(priority) ? priority : 'Medium',
        String(building || '').trim(),
        String(floor || '').trim(),
        String(room_lab || '').trim(),
        String(department || user.department).trim(),
        String(impact_assessment).trim(),
        String(urgency_justification).trim(),
        String(preferred_contact).trim(),
        is_confidential ? 1 : 0,
        is_draft ? 1 : 0,
        JSON.stringify(dynamic_details || {}),
        now,
        now
      );

    const ticketId = Number(insertRes.lastInsertRowid);

    if (Array.isArray(evidence_files)) {
      const insertEv = db.prepare(
        'INSERT INTO ticket_evidence (ticket_id, uploaded_by, stage, file_name, mime_type, file_size, file_path, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const f of evidence_files) {
        if (f?.file_path && f?.file_name) {
          insertEv.run(ticketId, user.id, 'report', String(f.file_name), String(f.mime_type || 'application/octet-stream'), Number(f.file_size || 0), String(f.file_path), now);
        }
      }
    }

    if (!is_draft) {
      db.prepare(
        'INSERT INTO ticket_history (ticket_id, actor_id, actor_name, actor_role, action, note, old_status, new_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(ticketId, user.id, user.full_name, user.role, 'Ticket submitted', `Reported in ${building}, ${floor}, ${room_lab}.`, null, 'OPEN', now);

      createNotification(user.id, ticketId, `Ticket ${ticketCode} Submitted`, `Your issue "${title}" is now OPEN and queued for review.`, 'info');
      notifyAdmins(ticketId, `New ${priority} Ticket ${ticketCode}`, `${user.full_name} reported "${title}" in ${building} (${room_lab}).`, 'new');
    }

    const created = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId);
    res.status(201).json({ ticket: created });
  });

  app.put('/api/tickets/:id/draft', authenticate, (req: AuthenticatedRequest, res: Response) => {
    const ticketId = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId) as
      | { id: number; reporter_id: number; is_draft: number }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Draft not found.' });
      return;
    }
    if (existing.reporter_id !== req.user!.id || existing.is_draft !== 1) {
      res.status(403).json({ error: 'Only your own draft tickets can be edited or published here.' });
      return;
    }

    const {
      title,
      description,
      category,
      priority,
      building,
      floor,
      room_lab,
      department,
      impact_assessment = '',
      urgency_justification = '',
      preferred_contact = 'In-App Notification',
      is_confidential = false,
      publish = false,
      dynamic_details = {},
      evidence_files = [],
    } = req.body || {};

    if (publish) {
      if (!title?.trim() || !description?.trim() || !building?.trim() || !floor?.trim() || !room_lab?.trim() || !department?.trim()) {
        res.status(400).json({ error: 'All mandatory fields are required before submitting.' });
        return;
      }
      if (!VALID_CATEGORIES.includes(category) || !VALID_PRIORITIES.includes(priority)) {
        res.status(400).json({ error: 'Valid category and priority are required.' });
        return;
      }
    }

    const now = new Date().toISOString();
    const newCode = publish ? nextTicketCode() : `DRAFT-${ticketId}`;

    db.prepare(
      `UPDATE tickets SET
        ticket_code = ?, title = ?, description = ?, category = ?, priority = ?,
        building = ?, floor = ?, room_lab = ?, department = ?,
        impact_assessment = ?, urgency_justification = ?, preferred_contact = ?,
        is_confidential = ?, is_draft = ?, dynamic_details = ?, updated_at = ?
       WHERE id = ?`
    ).run(
      newCode,
      String(title || 'Untitled Draft').trim(),
      String(description || '').trim(),
      VALID_CATEGORIES.includes(category) ? category : 'Hardware',
      VALID_PRIORITIES.includes(priority) ? priority : 'Medium',
      String(building || '').trim(),
      String(floor || '').trim(),
      String(room_lab || '').trim(),
      String(department || req.user!.department).trim(),
      String(impact_assessment).trim(),
      String(urgency_justification).trim(),
      String(preferred_contact).trim(),
      is_confidential ? 1 : 0,
      publish ? 0 : 1,
      JSON.stringify(dynamic_details || {}),
      now,
      ticketId
    );

    if (Array.isArray(evidence_files) && evidence_files.length > 0) {
      const insertEv = db.prepare(
        'INSERT INTO ticket_evidence (ticket_id, uploaded_by, stage, file_name, mime_type, file_size, file_path, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const f of evidence_files) {
        if (f?.file_path && f?.file_name) {
          insertEv.run(ticketId, req.user!.id, 'report', String(f.file_name), String(f.mime_type || 'application/octet-stream'), Number(f.file_size || 0), String(f.file_path), now);
        }
      }
    }

    if (publish) {
      db.prepare(
        'INSERT INTO ticket_history (ticket_id, actor_id, actor_name, actor_role, action, note, old_status, new_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(ticketId, req.user!.id, req.user!.full_name, req.user!.role, 'Ticket submitted', `Published from draft (${building}, ${floor}, ${room_lab}).`, null, 'OPEN', now);
      createNotification(req.user!.id, ticketId, `Ticket ${newCode} Submitted`, `Your issue "${title}" is now OPEN.`, 'info');
      notifyAdmins(ticketId, `New ${priority} Ticket ${newCode}`, `${req.user!.full_name} reported "${title}" in ${building} (${room_lab}).`, 'new');
    }

    const updated = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId);
    res.json({ ticket: updated });
  });

  // Admin Assign / Reassign / Return workflow
  app.post('/api/tickets/:id/assign', authenticate, requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
    const ticketId = Number(req.params.id);
    const { technician_id, action_type = 'ASSIGN', reason = '' } = req.body || {};

    const ticket = db.prepare('SELECT * FROM tickets WHERE id = ? AND is_draft = 0').get(ticketId) as
      | { id: number; ticket_code: string; title: string; status: TicketStatus; reporter_id: number; assigned_technician_id: number | null }
      | undefined;

    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }

    if (ticket.status === 'RESOLVED') {
      res.status(400).json({ error: 'Cannot assign or return an already RESOLVED ticket. Approve a reopening request first.' });
      return;
    }

    const now = new Date().toISOString();

    if (action_type === 'RETURN') {
      if (!String(reason).trim()) {
        res.status(400).json({ error: 'A clear reason is mandatory when returning a ticket.' });
        return;
      }
      db.prepare('UPDATE tickets SET status = ?, assigned_technician_id = NULL, updated_at = ? WHERE id = ?').run('OPEN', now, ticketId);
      db.prepare('INSERT INTO ticket_assignments (ticket_id, technician_id, assigned_by, action_type, reason, created_at) VALUES (?, NULL, ?, ?, ?, ?)').run(
        ticketId,
        req.user!.id,
        'RETURN',
        String(reason).trim(),
        now
      );
      db.prepare(
        'INSERT INTO ticket_history (ticket_id, actor_id, actor_name, actor_role, action, note, old_status, new_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(ticketId, req.user!.id, req.user!.full_name, 'admin', 'Ticket returned to Open queue', String(reason).trim(), ticket.status, 'OPEN', now);
      createNotification(ticket.reporter_id, ticketId, `Update on ${ticket.ticket_code}`, `Admin returned ticket to OPEN queue: ${reason}`, 'warning');
      res.json({ message: 'Ticket returned to OPEN queue.' });
      return;
    }

    const techIdNum = Number(technician_id);
    if (!Number.isInteger(techIdNum)) {
      res.status(400).json({ error: 'A valid technician must be selected.' });
      return;
    }

    const tech = db
      .prepare("SELECT id, full_name, role, is_active FROM users WHERE id = ? AND role = 'technician' AND is_active = 1")
      .get(techIdNum) as { id: number; full_name: string } | undefined;

    if (!tech) {
      res.status(400).json({ error: 'Invalid technician assignment: user does not exist or does not hold Technician role.' });
      return;
    }

    const isReassign = Boolean(ticket.assigned_technician_id) && action_type === 'REASSIGN';
    if (isReassign && !String(reason).trim()) {
      res.status(400).json({ error: 'A reason is mandatory when reassigning a ticket.' });
      return;
    }

    const newStatus: TicketStatus = ticket.status === 'OPEN' ? 'ASSIGNED' : ticket.status;
    db.prepare('UPDATE tickets SET assigned_technician_id = ?, status = ?, updated_at = ? WHERE id = ?').run(tech.id, newStatus, now, ticketId);
    db.prepare('INSERT INTO ticket_assignments (ticket_id, technician_id, assigned_by, action_type, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      ticketId,
      tech.id,
      req.user!.id,
      isReassign ? 'REASSIGN' : 'ASSIGN',
      String(reason).trim() || `Assigned to ${tech.full_name}`,
      now
    );
    db.prepare(
      'INSERT INTO ticket_history (ticket_id, actor_id, actor_name, actor_role, action, note, old_status, new_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      ticketId,
      req.user!.id,
      req.user!.full_name,
      'admin',
      isReassign ? `Ticket reassigned to ${tech.full_name}` : `Ticket assigned to ${tech.full_name}`,
      String(reason).trim() || `Assigned to ${tech.full_name} for resolution.`,
      ticket.status,
      newStatus,
      now
    );

    createNotification(tech.id, ticketId, `${isReassign ? 'Reassigned' : 'New Assignment'}: ${ticket.ticket_code}`, `Admin assigned "${ticket.title}" to you.`, 'assigned');
    createNotification(ticket.reporter_id, ticketId, `Technician Assigned to ${ticket.ticket_code}`, `${tech.full_name} is now assigned to your ticket.`, 'assigned');

    res.json({ message: `Ticket assigned to ${tech.full_name}.` });
  });

  // Technician / Admin Status Transition Workflow
  app.post('/api/tickets/:id/status', authenticate, requireRole('technician', 'admin'), (req: AuthenticatedRequest, res: Response) => {
    const ticketId = Number(req.params.id);
    const {
      new_status,
      note = '',
      resolution_note = '',
      time_spent_minutes = 0,
      request_info = false,
      evidence_files = [],
    } = req.body || {};

    const ticket = db.prepare('SELECT * FROM tickets WHERE id = ? AND is_draft = 0').get(ticketId) as
      | {
          id: number;
          ticket_code: string;
          title: string;
          status: TicketStatus;
          reporter_id: number;
          assigned_technician_id: number | null;
        }
      | undefined;

    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }

    if (req.user!.role === 'technician' && ticket.assigned_technician_id !== req.user!.id) {
      res.status(403).json({ error: 'Access denied: technicians can only modify tickets assigned to them.' });
      return;
    }

    const now = new Date().toISOString();

    // Progress update / additional info request without changing status
    if (request_info || new_status === ticket.status) {
      if (!String(note).trim()) {
        res.status(400).json({ error: 'A progress note or info request message is required.' });
        return;
      }
      const actionLabel = request_info ? 'Additional information requested' : 'Progress updated';
      db.prepare('UPDATE tickets SET updated_at = ? WHERE id = ?').run(now, ticketId);
      db.prepare(
        'INSERT INTO ticket_history (ticket_id, actor_id, actor_name, actor_role, action, note, old_status, new_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(ticketId, req.user!.id, req.user!.full_name, req.user!.role, actionLabel, String(note).trim(), ticket.status, ticket.status, now);

      createNotification(
        ticket.reporter_id,
        ticketId,
        request_info ? `Action Needed on ${ticket.ticket_code}` : `Progress Update on ${ticket.ticket_code}`,
        String(note).trim(),
        request_info ? 'warning' : 'progress'
      );
      res.json({ message: `${actionLabel} recorded.` });
      return;
    }

    // Strict valid state machine transitions: OPEN -> ASSIGNED (via /assign), ASSIGNED -> IN PROGRESS -> RESOLVED
    const validTransitions: Record<TicketStatus, TicketStatus[]> = {
      OPEN: [],
      ASSIGNED: ['IN PROGRESS'],
      'IN PROGRESS': ['RESOLVED'],
      RESOLVED: [],
    };

    if (!validTransitions[ticket.status]?.includes(new_status)) {
      res.status(400).json({
        error: `Invalid status transition from ${ticket.status} to ${new_status}. Valid workflow is OPEN -> ASSIGNED -> IN PROGRESS -> RESOLVED.`,
      });
      return;
    }

    if (new_status === 'IN PROGRESS') {
      db.prepare("UPDATE tickets SET status = 'IN PROGRESS', updated_at = ? WHERE id = ?").run(now, ticketId);
      db.prepare(
        'INSERT INTO ticket_history (ticket_id, actor_id, actor_name, actor_role, action, note, old_status, new_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(
        ticketId,
        req.user!.id,
        req.user!.full_name,
        req.user!.role,
        'Technician started work',
        String(note).trim() || 'Diagnostic and repair work initiated.',
        ticket.status,
        'IN PROGRESS',
        now
      );
      createNotification(ticket.reporter_id, ticketId, `Work Started on ${ticket.ticket_code}`, `${req.user!.full_name} started working on "${ticket.title}".`, 'progress');
      res.json({ message: 'Ticket moved to IN PROGRESS.' });
      return;
    }

    if (new_status === 'RESOLVED') {
      if (!String(resolution_note).trim()) {
        res.status(400).json({ error: 'A mandatory resolution note is required to resolve a ticket.' });
        return;
      }
      const mins = Math.max(0, Number(time_spent_minutes) || 0);
      db.prepare(
        "UPDATE tickets SET status = 'RESOLVED', resolution_note = ?, time_spent_minutes = ?, resolved_at = ?, updated_at = ? WHERE id = ?"
      ).run(String(resolution_note).trim(), mins, now, now, ticketId);

      if (Array.isArray(evidence_files)) {
        const insertEv = db.prepare(
          'INSERT INTO ticket_evidence (ticket_id, uploaded_by, stage, file_name, mime_type, file_size, file_path, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        );
        for (const f of evidence_files) {
          if (f?.file_path && f?.file_name) {
            insertEv.run(ticketId, req.user!.id, 'resolution', String(f.file_name), String(f.mime_type || 'application/octet-stream'), Number(f.file_size || 0), String(f.file_path), now);
          }
        }
      }

      db.prepare(
        'INSERT INTO ticket_history (ticket_id, actor_id, actor_name, actor_role, action, note, old_status, new_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(
        ticketId,
        req.user!.id,
        req.user!.full_name,
        req.user!.role,
        'Ticket resolved',
        String(resolution_note).trim(),
        ticket.status,
        'RESOLVED',
        now
      );

      createNotification(ticket.reporter_id, ticketId, `Ticket ${ticket.ticket_code} Resolved`, `${req.user!.full_name} resolved "${ticket.title}": ${resolution_note}`, 'resolved');
      notifyAdmins(ticketId, `Ticket ${ticket.ticket_code} Resolved`, `${req.user!.full_name} completed resolution in ${mins || 'N/A'} mins.`, 'resolved');

      res.json({ message: 'Ticket resolved successfully.' });
    }
  });

  // Append-only comment / reply on ticket
  app.post('/api/tickets/:id/comment', authenticate, (req: AuthenticatedRequest, res: Response) => {
    const ticketId = Number(req.params.id);
    const { message } = req.body || {};
    if (!String(message || '').trim()) {
      res.status(400).json({ error: 'Comment text cannot be empty.' });
      return;
    }

    const ticket = db.prepare('SELECT * FROM tickets WHERE id = ? AND is_draft = 0').get(ticketId) as
      | { id: number; ticket_code: string; reporter_id: number; assigned_technician_id: number | null; is_draft: number; status: TicketStatus }
      | undefined;

    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    if (!canViewTicket(req.user!, ticket)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE tickets SET updated_at = ? WHERE id = ?').run(now, ticketId);
    db.prepare(
      'INSERT INTO ticket_history (ticket_id, actor_id, actor_name, actor_role, action, note, old_status, new_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(ticketId, req.user!.id, req.user!.full_name, req.user!.role, 'Comment posted', String(message).trim(), ticket.status, ticket.status, now);

    if (req.user!.id !== ticket.reporter_id) {
      createNotification(ticket.reporter_id, ticketId, `New Reply on ${ticket.ticket_code}`, `${req.user!.full_name}: ${message}`, 'info');
    } else if (ticket.assigned_technician_id) {
      createNotification(ticket.assigned_technician_id, ticketId, `Reporter Reply on ${ticket.ticket_code}`, `${req.user!.full_name}: ${message}`, 'info');
    }

    res.status(201).json({ message: 'Comment appended to history.' });
  });

  // Reopen Ticket Request (Student / Teacher)
  app.post('/api/tickets/:id/reopen-request', authenticate, requireRole('student', 'teacher'), (req: AuthenticatedRequest, res: Response) => {
    const ticketId = Number(req.params.id);
    const { reason, evidence_files = [] } = req.body || {};
    if (!String(reason || '').trim()) {
      res.status(400).json({ error: 'A reopening reason is mandatory.' });
      return;
    }

    const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId) as
      | { id: number; ticket_code: string; title: string; reporter_id: number; assigned_technician_id: number | null; status: TicketStatus }
      | undefined;

    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    if (ticket.reporter_id !== req.user!.id) {
      res.status(403).json({ error: 'Only the ticket reporter can request reopening.' });
      return;
    }
    if (ticket.status !== 'RESOLVED') {
      res.status(400).json({ error: 'Only RESOLVED tickets can be requested for reopening.' });
      return;
    }

    const pending = db.prepare("SELECT id FROM reopening_requests WHERE ticket_id = ? AND status = 'PENDING'").get(ticketId);
    if (pending) {
      res.status(409).json({ error: 'A reopening request is already pending review for this ticket.' });
      return;
    }

    const now = new Date().toISOString();
    let evidenceId: number | null = null;
    if (Array.isArray(evidence_files) && evidence_files[0]?.file_path) {
      const f = evidence_files[0];
      const evRes = db
        .prepare(
          'INSERT INTO ticket_evidence (ticket_id, uploaded_by, stage, file_name, mime_type, file_size, file_path, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(ticketId, req.user!.id, 'reopen', String(f.file_name), String(f.mime_type || 'application/octet-stream'), Number(f.file_size || 0), String(f.file_path), now);
      evidenceId = Number(evRes.lastInsertRowid);
    }

    db.prepare(
      'INSERT INTO reopening_requests (ticket_id, requested_by, reason, evidence_id, status, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(ticketId, req.user!.id, String(reason).trim(), evidenceId, 'PENDING', now);

    db.prepare(
      'INSERT INTO ticket_history (ticket_id, actor_id, actor_name, actor_role, action, note, old_status, new_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(ticketId, req.user!.id, req.user!.full_name, req.user!.role, 'Reopening requested', String(reason).trim(), 'RESOLVED', 'RESOLVED', now);

    notifyAdmins(ticketId, `Reopen Request: ${ticket.ticket_code}`, `${req.user!.full_name} requested reopening: ${reason}`, 'warning');
    if (ticket.assigned_technician_id) {
      createNotification(ticket.assigned_technician_id, ticketId, `Reopen Request: ${ticket.ticket_code}`, `Reporter requested reopening: ${reason}`, 'warning');
    }

    res.status(201).json({ message: 'Reopening request submitted for review.' });
  });

  // Reopen Decision (Admin or Assigned Technician)
  app.post('/api/tickets/:id/reopen-decision', authenticate, requireRole('admin', 'technician'), (req: AuthenticatedRequest, res: Response) => {
    const ticketId = Number(req.params.id);
    const { request_id, decision, decision_reason } = req.body || {};

    if (!['APPROVED', 'REJECTED'].includes(decision) || !String(decision_reason || '').trim()) {
      res.status(400).json({ error: 'Decision (APPROVED or REJECTED) and a mandatory reason are required.' });
      return;
    }

    const ticket = db.prepare('SELECT * FROM tickets WHERE id = ?').get(ticketId) as
      | { id: number; ticket_code: string; reporter_id: number; assigned_technician_id: number | null; status: TicketStatus }
      | undefined;

    if (!ticket) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    if (req.user!.role === 'technician' && ticket.assigned_technician_id !== req.user!.id) {
      res.status(403).json({ error: 'Access denied: only Admin or the assigned technician can review reopening.' });
      return;
    }

    const reopenReq = db
      .prepare("SELECT * FROM reopening_requests WHERE id = ? AND ticket_id = ? AND status = 'PENDING'")
      .get(Number(request_id), ticketId) as { id: number } | undefined;

    if (!reopenReq) {
      res.status(404).json({ error: 'Pending reopening request not found.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE reopening_requests SET status = ?, reviewed_by = ?, decision_reason = ?, reviewed_at = ? WHERE id = ?').run(
      decision,
      req.user!.id,
      String(decision_reason).trim(),
      now,
      reopenReq.id
    );

    if (decision === 'APPROVED') {
      const nextStatus: TicketStatus = ticket.assigned_technician_id ? 'ASSIGNED' : 'OPEN';
      db.prepare('UPDATE tickets SET status = ?, resolved_at = NULL, updated_at = ? WHERE id = ?').run(nextStatus, now, ticketId);
      db.prepare(
        'INSERT INTO ticket_history (ticket_id, actor_id, actor_name, actor_role, action, note, old_status, new_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(ticketId, req.user!.id, req.user!.full_name, req.user!.role, 'Ticket reopened', String(decision_reason).trim(), 'RESOLVED', nextStatus, now);
      createNotification(ticket.reporter_id, ticketId, `Reopening Approved: ${ticket.ticket_code}`, `Ticket reopened (${nextStatus}): ${decision_reason}`, 'assigned');
    } else {
      db.prepare(
        'INSERT INTO ticket_history (ticket_id, actor_id, actor_name, actor_role, action, note, old_status, new_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).run(ticketId, req.user!.id, req.user!.full_name, req.user!.role, 'Reopening rejected', String(decision_reason).trim(), 'RESOLVED', 'RESOLVED', now);
      createNotification(ticket.reporter_id, ticketId, `Reopening Rejected: ${ticket.ticket_code}`, `Decision note: ${decision_reason}`, 'warning');
    }

    res.json({ message: `Reopening request ${decision.toLowerCase()}.` });
  });

  // =================== ADMIN & ANALYTICS ROUTES ===================

  app.get('/api/admin/technicians', authenticate, requireRole('admin'), (_req: AuthenticatedRequest, res: Response) => {
    const technicians = db
      .prepare(
        `SELECT u.id, u.external_id, u.full_name, u.email, u.department, u.phone, u.is_active, u.created_at,
                SUM(CASE WHEN t.status = 'ASSIGNED' AND t.is_draft = 0 THEN 1 ELSE 0 END) as assigned_count,
                SUM(CASE WHEN t.status = 'IN PROGRESS' AND t.is_draft = 0 THEN 1 ELSE 0 END) as in_progress_count,
                SUM(CASE WHEN t.status = 'RESOLVED' AND t.is_draft = 0 THEN 1 ELSE 0 END) as resolved_count,
                AVG(CASE WHEN t.status = 'RESOLVED' AND t.time_spent_minutes > 0 THEN t.time_spent_minutes ELSE NULL END) as avg_minutes
         FROM users u
         LEFT JOIN tickets t ON u.id = t.assigned_technician_id
         WHERE u.role = 'technician'
         GROUP BY u.id
         ORDER BY u.full_name ASC`
      )
      .all();
    res.json({ technicians });
  });

  app.post('/api/admin/technicians', authenticate, requireRole('admin'), (req: AuthenticatedRequest, res: Response) => {
    const { external_id, full_name, email, department, phone = '', password } = req.body || {};
    if (!external_id?.trim() || !full_name?.trim() || !email?.trim() || !department?.trim() || !password || String(password).length < 8) {
      res.status(400).json({ error: 'Technician ID, full name, email, department, and password (min 8 chars) are required.' });
      return;
    }

    const { hash, salt } = hashPassword(String(password));
    const now = new Date().toISOString();
    try {
      const insertRes = db
        .prepare(
          `INSERT INTO users (external_id, role, full_name, email, department, phone, password_hash, password_salt, is_active, is_demo, created_at)
           VALUES (?, 'technician', ?, ?, ?, ?, ?, ?, 1, 0, ?)`
        )
        .run(String(external_id).trim(), String(full_name).trim(), String(email).trim(), String(department).trim(), String(phone).trim(), hash, salt, now);
      res.status(201).json({
        technician: {
          id: Number(insertRes.lastInsertRowid),
          external_id: String(external_id).trim(),
          full_name: String(full_name).trim(),
          email: String(email).trim(),
          department: String(department).trim(),
        },
      });
    } catch {
      res.status(409).json({ error: 'Technician ID or email already exists.' });
    }
  });

  app.get('/api/analytics', authenticate, requireRole('admin'), (_req: AuthenticatedRequest, res: Response) => {
    const summary = db
      .prepare(
        `SELECT
          COUNT(*) as total,
          SUM(CASE WHEN status = 'OPEN' THEN 1 ELSE 0 END) as open_count,
          SUM(CASE WHEN status = 'ASSIGNED' THEN 1 ELSE 0 END) as assigned_count,
          SUM(CASE WHEN status = 'IN PROGRESS' THEN 1 ELSE 0 END) as in_progress_count,
          SUM(CASE WHEN status = 'RESOLVED' THEN 1 ELSE 0 END) as resolved_count,
          AVG(CASE WHEN status = 'RESOLVED' AND resolved_at IS NOT NULL THEN (julianday(resolved_at) - julianday(created_at)) * 24.0 ELSE NULL END) as avg_resolution_hours
         FROM tickets
         WHERE is_draft = 0`
      )
      .get();

    const byCategory = db
      .prepare('SELECT category as label, COUNT(*) as count FROM tickets WHERE is_draft = 0 GROUP BY category ORDER BY count DESC')
      .all();

    const byBuilding = db
      .prepare('SELECT building as label, COUNT(*) as count FROM tickets WHERE is_draft = 0 GROUP BY building ORDER BY count DESC')
      .all();

    const byDepartment = db
      .prepare('SELECT department as label, COUNT(*) as count FROM tickets WHERE is_draft = 0 GROUP BY department ORDER BY count DESC')
      .all();

    const recurringHotspots = db
      .prepare(
        `SELECT building, room_lab, category, COUNT(*) as ticket_count,
                SUM(CASE WHEN status != 'RESOLVED' THEN 1 ELSE 0 END) as active_count
         FROM tickets
         WHERE is_draft = 0
         GROUP BY building, room_lab, category
         HAVING COUNT(*) >= 2
         ORDER BY ticket_count DESC`
      )
      .all();

    const pendingReopens = db
      .prepare(
        `SELECT rr.*, t.ticket_code, t.title, u.full_name as requested_by_name
         FROM reopening_requests rr
         JOIN tickets t ON rr.ticket_id = t.id
         JOIN users u ON rr.requested_by = u.id
         WHERE rr.status = 'PENDING'
         ORDER BY rr.created_at DESC`
      )
      .all();

    const recoveryRequests = db
      .prepare("SELECT * FROM admin_assistance_requests WHERE status = 'PENDING' ORDER BY created_at DESC")
      .all();

    res.json({
      summary,
      byCategory,
      byBuilding,
      byDepartment,
      recurringHotspots,
      pendingReopens,
      recoveryRequests,
    });
  });

  // =================== NOTIFICATIONS & PREFERENCES ===================

  app.get('/api/notifications', authenticate, (req: AuthenticatedRequest, res: Response) => {
    const notifications = db
      .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
      .all(req.user!.id);
    res.json({ notifications });
  });

  app.post('/api/notifications/:id/read', authenticate, (req: AuthenticatedRequest, res: Response) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user!.id);
    res.json({ ok: true });
  });

  app.post('/api/notifications/read-all', authenticate, (req: AuthenticatedRequest, res: Response) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  app.get('/api/preferences', authenticate, (req: AuthenticatedRequest, res: Response) => {
    const pref = db.prepare('SELECT * FROM dashboard_preferences WHERE user_id = ?').get(req.user!.id) as
      | { sidebar_collapsed: number; widget_order: string; hidden_widgets: string }
      | undefined;

    if (!pref) {
      res.json({ sidebarCollapsed: false, widgetOrder: [], hiddenWidgets: [] });
      return;
    }
    res.json({
      sidebarCollapsed: Boolean(pref.sidebar_collapsed),
      widgetOrder: JSON.parse(pref.widget_order || '[]'),
      hiddenWidgets: JSON.parse(pref.hidden_widgets || '[]'),
    });
  });

  app.put('/api/preferences', authenticate, (req: AuthenticatedRequest, res: Response) => {
    const { sidebarCollapsed = false, widgetOrder = [], hiddenWidgets = [] } = req.body || {};
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO dashboard_preferences (user_id, sidebar_collapsed, widget_order, hidden_widgets, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(user_id) DO UPDATE SET
         sidebar_collapsed = excluded.sidebar_collapsed,
         widget_order = excluded.widget_order,
         hidden_widgets = excluded.hidden_widgets,
         updated_at = excluded.updated_at`
    ).run(req.user!.id, sidebarCollapsed ? 1 : 0, JSON.stringify(widgetOrder), JSON.stringify(hiddenWidgets), now);
    res.json({ ok: true });
  });

  // =================== AI ASSISTANT ROUTES ===================

  app.post('/api/ai/analyze-draft', authenticate, async (req: AuthenticatedRequest, res: Response) => {
    const { title = '', description = '', category, building, floor, room_lab, dynamic_details } = req.body || {};
    const result = await analyzeReportDraft({
      title: String(title),
      description: String(description),
      category,
      building,
      floor,
      room_lab,
      dynamic_details,
    });
    res.json(result);
  });

  app.post('/api/ai/smart-search', authenticate, async (req: AuthenticatedRequest, res: Response) => {
    const { query = '' } = req.body || {};
    if (!String(query).trim()) {
      res.status(400).json({ error: 'Search query cannot be empty.' });
      return;
    }
    const parsed = await parseSmartSearch(String(query).trim());

    const user = req.user!;
    const conditions: string[] = ['t.is_draft = 0'];
    const params: Array<string | number> = [];

    if (user.role === 'student' || user.role === 'teacher') {
      conditions.push('t.reporter_id = ?');
      params.push(user.id);
    } else if (user.role === 'technician') {
      conditions.push('t.assigned_technician_id = ?');
      params.push(user.id);
    }

    if (parsed.filters.category) {
      conditions.push('t.category = ?');
      params.push(parsed.filters.category);
    }
    if (parsed.filters.priority) {
      conditions.push('t.priority = ?');
      params.push(parsed.filters.priority);
    }
    if (parsed.filters.status) {
      conditions.push('t.status = ?');
      params.push(parsed.filters.status);
    }
    if (parsed.filters.building) {
      conditions.push('LOWER(t.building) LIKE LOWER(?)');
      params.push(`%${parsed.filters.building}%`);
    }
    if (parsed.filters.keywords) {
      const tokens = parsed.filters.keywords.split(/\s+/).filter(Boolean);
      for (const tok of tokens) {
        conditions.push(
          '(LOWER(t.title) LIKE LOWER(?) OR LOWER(t.description) LIKE LOWER(?) OR LOWER(t.room_lab) LIKE LOWER(?) OR LOWER(t.ticket_code) LIKE LOWER(?))'
        );
        const pat = `%${tok}%`;
        params.push(pat, pat, pat, pat);
      }
    }

    const tickets = db
      .prepare(
        `SELECT t.*, r.full_name as reporter_name, tech.full_name as technician_name
         FROM tickets t
         JOIN users r ON t.reporter_id = r.id
         LEFT JOIN users tech ON t.assigned_technician_id = tech.id
         WHERE ${conditions.join(' AND ')}
         ORDER BY t.updated_at DESC`
      )
      .all(...params);

    res.json({ ...parsed, tickets });
  });

  app.post('/api/ai/chat', authenticate, async (req: AuthenticatedRequest, res: Response) => {
    const { message = '' } = req.body || {};
    if (!String(message).trim()) {
      res.status(400).json({ error: 'Message cannot be empty.' });
      return;
    }

    const user = req.user!;
    let contextQuery = 'SELECT COUNT(*) as cnt FROM tickets WHERE is_draft = 0';
    let args: number[] = [];
    if (user.role === 'student' || user.role === 'teacher') {
      contextQuery += ' AND reporter_id = ?';
      args = [user.id];
    } else if (user.role === 'technician') {
      contextQuery += ' AND assigned_technician_id = ?';
      args = [user.id];
    }
    const countRow = db.prepare(contextQuery).get(...args) as { cnt: number };
    const summaryContext = `Currently ${countRow.cnt} visible tickets in your workspace.`;

    const result = await chatAssistant({
      message: String(message).trim(),
      role: user.role,
      userName: user.full_name,
      ticketSummaryContext: summaryContext,
    });
    res.json(result);
  });

  // Vite dev middleware or production static files
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TIXO server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
