const BASE = 'http://127.0.0.1:3000';

async function req(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const res = await fetch(`${BASE}${path}`, {
    method: opts.method || 'GET',
    headers,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function assert(cond, msg) {
  if (!cond) {
    console.error('FAIL:', msg);
    process.exit(1);
  }
  console.log('PASS:', msg);
}

async function run() {
  // Demo logins
  const stu1 = await req('/api/auth/demo-login', { method: 'POST', body: { externalId: 'STU-2026-101', role: 'student' } });
  const stu2 = await req('/api/auth/demo-login', { method: 'POST', body: { externalId: 'STU-2026-102', role: 'student' } });
  const tech1 = await req('/api/auth/demo-login', { method: 'POST', body: { externalId: 'TECH-2026-001', role: 'technician' } });
  const tech2 = await req('/api/auth/demo-login', { method: 'POST', body: { externalId: 'TECH-2026-002', role: 'technician' } });
  const admin = await req('/api/auth/demo-login', { method: 'POST', body: { externalId: 'ADM-2026-001', role: 'admin' } });

  assert(stu1.status === 200 && admin.status === 200, 'Demo logins succeeded');

  // 6. Missing mandatory fields rejected
  const missingFields = await req('/api/tickets', {
    method: 'POST',
    token: stu1.data.token,
    body: { title: 'Only title', description: '' },
  });
  assert(missingFields.status === 400, 'Test 6: Missing mandatory fields rejected (400)');

  // Step 3 & 4: Student 1 submits a real ticket
  const createRes = await req('/api/tickets', {
    method: 'POST',
    token: stu1.data.token,
    body: {
      title: 'Verification Test: Switch port flapping in Lab 2',
      description: 'Ethernet jack 08 drops link every 2 minutes during lab tests.',
      category: 'Network',
      priority: 'High',
      building: 'Innovation Block',
      floor: '2nd Floor',
      room_lab: 'Lab 2',
      department: 'Computer Science',
    },
  });
  assert(createRes.status === 201 && createRes.data.ticket.ticket_code.startsWith('TIXO-'), `Created ticket ${createRes.data.ticket?.ticket_code}`);
  const newTicketId = createRes.data.ticket.id;

  // 7. Duplicate issue warning works
  const dupRes = await req('/api/tickets/check-duplicates', {
    method: 'POST',
    token: stu1.data.token,
    body: {
      title: 'Switch port flapping in Lab 2',
      description: 'Ethernet link drops in Lab 2',
      category: 'Network',
      building: 'Innovation Block',
      room_lab: 'Lab 2',
    },
  });
  assert(dupRes.status === 200 && dupRes.data.matches.length > 0, 'Test 7: Duplicate issue warning detects matching location/category ticket');

  // 1. Student 2 cannot access Student 1's ticket
  const stu2Access = await req(`/api/tickets/${newTicketId}`, { token: stu2.data.token });
  assert(stu2Access.status === 403, 'Test 1: Student cannot access another student ticket (403)');

  // 2. Technician cannot access unassigned ticket
  const techUnassigned = await req(`/api/tickets/${newTicketId}`, { token: tech1.data.token });
  assert(techUnassigned.status === 403, 'Test 2: Technician cannot access unassigned ticket (403)');

  // 3. Admin can view all tickets
  const adminAll = await req('/api/tickets', { token: admin.data.token });
  assert(adminAll.status === 200 && adminAll.data.tickets.some((t) => t.id === newTicketId), 'Test 3: Admin can view all tickets');

  // 5. Invalid technician assignment rejected (e.g. assigning a student ID as technician)
  const invalidAssign = await req(`/api/tickets/${newTicketId}/assign`, {
    method: 'POST',
    token: admin.data.token,
    body: { technician_id: stu1.data.user.id, action_type: 'ASSIGN' },
  });
  assert(invalidAssign.status === 400, 'Test 5: Invalid technician assignment rejected (400)');

  // Step 7: Admin assigns valid technician (tech1)
  const validAssign = await req(`/api/tickets/${newTicketId}/assign`, {
    method: 'POST',
    token: admin.data.token,
    body: { technician_id: tech1.data.user.id, action_type: 'ASSIGN', reason: 'Assigned to Network lead' },
  });
  assert(validAssign.status === 200, 'Admin assigned ticket to valid technician');

  // Tech 2 (not assigned) cannot modify tech 1's ticket
  const tech2Access = await req(`/api/tickets/${newTicketId}/status`, {
    method: 'POST',
    token: tech2.data.token,
    body: { new_status: 'IN PROGRESS' },
  });
  assert(tech2Access.status === 403, 'Unauthorized technician modification blocked (403)');

  // 4. Invalid status transition rejected (ASSIGNED -> RESOLVED directly without IN PROGRESS)
  const invalidTransition = await req(`/api/tickets/${newTicketId}/status`, {
    method: 'POST',
    token: tech1.data.token,
    body: { new_status: 'RESOLVED', resolution_note: 'Trying to skip IN PROGRESS' },
  });
  assert(invalidTransition.status === 400, 'Test 4: Invalid status transition ASSIGNED -> RESOLVED rejected (400)');

  // Step 9: Technician starts work (ASSIGNED -> IN PROGRESS)
  const startWork = await req(`/api/tickets/${newTicketId}/status`, {
    method: 'POST',
    token: tech1.data.token,
    body: { new_status: 'IN PROGRESS', note: 'Testing switch port 08' },
  });
  assert(startWork.status === 200, 'Technician started work (IN PROGRESS)');

  // 8. Resolution note is mandatory
  const missingResNote = await req(`/api/tickets/${newTicketId}/status`, {
    method: 'POST',
    token: tech1.data.token,
    body: { new_status: 'RESOLVED', resolution_note: '   ' },
  });
  assert(missingResNote.status === 400, 'Test 8: Mandatory resolution note enforced (400)');

  // Step 10: Resolve with valid note
  const resolveOk = await req(`/api/tickets/${newTicketId}/status`, {
    method: 'POST',
    token: tech1.data.token,
    body: { new_status: 'RESOLVED', resolution_note: 'Recrimmed RJ45 keystone jack on port 08.', time_spent_minutes: 25 },
  });
  assert(resolveOk.status === 200, 'Ticket resolved with mandatory note');

  // 9. Reopening requires a reason
  const reopenNoReason = await req(`/api/tickets/${newTicketId}/reopen-request`, {
    method: 'POST',
    token: stu1.data.token,
    body: { reason: '' },
  });
  assert(reopenNoReason.status === 400, 'Test 9: Reopening requires a reason (400)');

  // 10. Dashboard analytics reflect actual ticket data
  const analytics = await req('/api/analytics', { token: admin.data.token });
  assert(
    analytics.status === 200 && analytics.data.summary.total >= 7 && analytics.data.summary.resolved_count >= 4,
    `Test 10: Admin analytics reflect real DB counts (total=${analytics.data.summary.total}, resolved=${analytics.data.summary.resolved_count})`
  );

  console.log('\nALL 10 SECURITY & WORKFLOW TESTS PASSED.');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
