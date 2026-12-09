/**
 * Security Rules Specification & Verification Matrix for CampusPhone Vault.
 * Mirrors the "Dirty Dozen" attack payloads in security_spec.md.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  actor: 'student' | 'attacker_student' | 'unauthenticated';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'PIN Exfiltration',
    actor: 'student',
    operation: 'get',
    path: '/settings/config',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Parent Phone PII Leak',
    actor: 'student',
    operation: 'get',
    path: '/student_contacts/ADM101',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Active Phone Ban Bypass (Student Forces OUT)',
    actor: 'student',
    operation: 'update',
    path: '/students/ADM101',
    payload: { status: 'OUT', lastActionAt: Date.now() },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Anti-Proxy Device Hijack',
    actor: 'attacker_student',
    operation: 'update',
    path: '/students/ADM101',
    payload: { boundDeviceId: 'DEV-HIJACK', boundUid: 'attacker_uid' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'One-Time QR Replay Attack',
    actor: 'student',
    operation: 'update',
    path: '/active_qr/current',
    payload: { status: 'USED', usedAction: 'OUT' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Student Self-Grant Special Permission',
    actor: 'student',
    operation: 'create',
    path: '/permissions/perm_fake',
    payload: { admissionNo: 'ADM101', grantedBy: 'Self', status: 'ACTIVE' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Student Self-Lift Phone Ban',
    actor: 'student',
    operation: 'update',
    path: '/bans/ban_1',
    payload: { status: 'LIFTED' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Shadow Field Injection',
    actor: 'student',
    operation: 'update',
    path: '/students/ADM101',
    payload: { status: 'IN', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Self-Assigned Teacher Privilege Escalation',
    actor: 'student',
    operation: 'create',
    path: '/teachers/student_uid',
    payload: { uid: 'student_uid', name: 'Hacker', role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Blanket Student List Scraping',
    actor: 'student',
    operation: 'list',
    path: '/students',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Client-Forged Timestamp Injection',
    actor: 'student',
    operation: 'create',
    path: '/logs/log_forged',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'ID Poisoning & Oversized Payload Attack',
    actor: 'student',
    operation: 'create',
    path: '/logs/bad..id!!',
    payload: { note: 'A'.repeat(5000) },
    expected: 'PERMISSION_DENIED',
  },
];
