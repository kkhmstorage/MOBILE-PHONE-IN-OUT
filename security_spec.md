# Security Specification — CampusPhone Vault (College Mobile IN & OUT Register)

## 1. Data Invariants

1. **Zero-Trust Admin PIN Privacy**: `/settings/config` contains the Teacher/Admin PIN and is strictly readable and writable ONLY by verified Admins/Teachers (`isTeacherOrAdmin()`). Students can NEVER read or modify it.
2. **PII Isolation (Split Collection)**: Parent WhatsApp numbers live exclusively in `/student_contacts/{admissionNo}` and are strictly readable and writable ONLY by verified Admins/Teachers. `/students/{admissionNo}` contains zero phone numbers, emails, or addresses.
3. **Strict Server-Enforced Phone Ban**: A student document with an active ban (`activeBanUntil > 0 && request.time.toMillis() >= activeBanFrom && request.time.toMillis() <= activeBanUntil`) CANNOT be transitioned to `status == 'OUT'` by any non-admin client. Returning a phone `IN` remains permitted.
4. **Anti-Proxy One-Time Device Binding**: Once a student binds `boundDeviceId` and `boundUid`, no other student user can overwrite `boundDeviceId` or `boundUid`. Only a Teacher/Admin can reset a student's device lock.
5. **Single-Use Atomic QR Consumption**: Only an `ACTIVE`, unexpired `/active_qr/current` token can be transitioned to `USED` by a verified student. Once `USED`, terminal state locking prevents re-consumption by any student; only a Teacher/Admin can rotate a new `ACTIVE` token.
6. **Self-Assigned Role Prevention**: No non-admin user can create or modify `/teachers/{uid}` records.
7. **Scoped Student Logs**: Students can ONLY list `/logs` where `resource.data.studentUid == request.auth.uid`. Blanket log listing is restricted exclusively to Teachers/Admins.
8. **Temporal Integrity & Path Hardening**: Every single-document path ID must pass `isValidId(id)`. Every `createdAt` / `updatedAt` timestamp must equal `request.time`. Every string field enforces explicit `.size()` bounds matching `firebase-blueprint.json`.

## 2. The "Dirty Dozen" Attack Payloads (Must Return `PERMISSION_DENIED`)

1. **PIN Exfiltration**: Student attempts `get('/settings/config')` to steal the Teacher PIN.
2. **Parent Phone PII Leak**: Student attempts `get('/student_contacts/ADM101')` or `list('/student_contacts')`.
3. **Ban Bypass Attack**: Banned student (with `activeBanUntil > now`) attempts `update('/students/ADM101', { status: 'OUT', lastActionAt: now, updatedAt: serverTimestamp() })`.
4. **Device Hijack (Proxy Spoof)**: Attacker student (`uid: 'attacker'`) attempts `update('/students/ADM101', { boundDeviceId: 'DEV-FAKE', boundUid: 'attacker', updatedAt: serverTimestamp() })` when `ADM101` is already bound to `'victim'`.
5. **QR Replay Attack**: Student attempts to `update('/active_qr/current', { status: 'USED', ... })` when `existing().status == 'USED'` or `existing().status == 'PAUSED'`.
6. **Self-Grant Special Permission**: Student attempts `create('/permissions/perm_fake', { admissionNo: 'ADM101', grantedBy: 'Fake', ... })`.
7. **Self-Lift Phone Ban**: Student attempts `update('/bans/ban_1', { status: 'LIFTED', updatedAt: serverTimestamp() })` or `update('/students/ADM101', { activeBanUntil: 0 })`.
8. **Shadow Field Injection**: Student or Teacher sends an extra undocumented field `isAdmin: true` or `ghostField: 'x'` in a `students` or `logs` write.
9. **Privilege Escalation (Teacher Role Creation)**: Student attempts `create('/teachers/' + uid, { uid, name: 'Hacker', role: 'admin', createdAt: serverTimestamp() })`.
10. **Blanket Student Scraping**: Student attempts `list('/students')` or `list('/logs')` without matching `studentUid == request.auth.uid`.
11. **Timestamp Forgery**: Client sends a client-fabricated `createdAt` timestamp instead of `request.time` (`serverTimestamp()`).
12. **Resource Exhaustion / ID Poisoning**: Client attempts `create('/logs/../../bad id!'` or passes a 5,000-character string into `note` or `admissionNo`.
