import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  ActiveQrRecord,
  AdminConfig,
  DEFAULT_SCHEDULE,
  LIMITS,
  LogAction,
  PIN_REGEX,
  PhoneBan,
  PhoneStatus,
  PublicSchedule,
  QrMode,
  SpecialPermission,
  StudentRecord,
  clampStr,
  generateDocId,
  generateQrToken,
  sanitizeAdmissionNo,
  sanitizePhone,
} from '../types/models';
import {
  ParsedBulkStudent,
  formatMinutesTo12h,
  formatTimeOnly,
  hasActiveSpecialPermission,
  isStudentCurrentlyBanned,
  isWithinRegularHours,
} from '../utils/time';

const INTERNAL_FALLBACK_PIN = '1234';

export async function ensureAdminConfig(uid: string): Promise<AdminConfig> {
  const ref = doc(db, 'settings', 'config');
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as AdminConfig;
    }
    const payload = {
      adminPin: INTERNAL_FALLBACK_PIN,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return { adminPin: INTERNAL_FALLBACK_PIN, updatedBy: uid, updatedAt: null };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/config');
  }
}

export async function updateAdminPin(newPin: string, uid: string): Promise<void> {
  const clean = newPin.trim();
  if (!PIN_REGEX.test(clean)) {
    throw new Error('PIN must be 4 to 8 numeric digits.');
  }
  const ref = doc(db, 'settings', 'config');
  try {
    await updateDoc(ref, {
      adminPin: clean,
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'settings/config');
  }
}

export async function ensurePublicSchedule(): Promise<PublicSchedule> {
  const ref = doc(db, 'settings', 'public_schedule');
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as PublicSchedule;
    }
    const payload = {
      allowedStartMinutes: DEFAULT_SCHEDULE.allowedStartMinutes,
      allowedEndMinutes: DEFAULT_SCHEDULE.allowedEndMinutes,
      collegeName: DEFAULT_SCHEDULE.collegeName,
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, payload);
    return {
      allowedStartMinutes: DEFAULT_SCHEDULE.allowedStartMinutes,
      allowedEndMinutes: DEFAULT_SCHEDULE.allowedEndMinutes,
      collegeName: DEFAULT_SCHEDULE.collegeName,
      updatedAt: null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/public_schedule');
  }
}

export async function updatePublicSchedule(
  allowedStartMinutes: number,
  allowedEndMinutes: number,
  collegeName: string
): Promise<void> {
  const ref = doc(db, 'settings', 'public_schedule');
  try {
    await setDoc(ref, {
      allowedStartMinutes,
      allowedEndMinutes,
      collegeName: clampStr(collegeName, LIMITS.collegeName) || DEFAULT_SCHEDULE.collegeName,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/public_schedule');
  }
}

export async function addAuthorizedTeacher(uid: string, name: string, role: 'admin' | 'teacher'): Promise<void> {
  const cleanUid = clampStr(uid, 128).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleanUid) throw new Error('Invalid User ID');
  const ref = doc(db, 'teachers', cleanUid);
  try {
    await setDoc(ref, {
      uid: cleanUid,
      name: clampStr(name, LIMITS.teacherName) || 'Faculty',
      role,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `teachers/${cleanUid}`);
  }
}

export async function removeAuthorizedTeacher(uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'teachers', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `teachers/${uid}`);
  }
}

export async function writePhoneLog(params: {
  admissionNo: string;
  studentName: string;
  boxNo: string;
  action: LogAction;
  note: string;
  deviceId: string;
  actorUid: string;
  studentUid: string;
}): Promise<void> {
  const id = generateDocId('LOG');
  const safeAdm = sanitizeAdmissionNo(params.admissionNo) || 'UNKNOWN';
  const ref = doc(db, 'logs', id);
  try {
    await setDoc(ref, {
      id,
      admissionNo: safeAdm,
      studentName: clampStr(params.studentName, LIMITS.name),
      boxNo: clampStr(params.boxNo, LIMITS.boxNo),
      action: params.action,
      note: clampStr(params.note, LIMITS.note),
      deviceId: clampStr(params.deviceId, LIMITS.deviceId),
      actorUid: clampStr(params.actorUid, 128),
      studentUid: clampStr(params.studentUid, 128),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `logs/${id}`);
  }
}

export async function upsertStudent(
  data: {
    admissionNo: string;
    name: string;
    classBatch: string;
    boxNo: string;
    parentWhatsapp: string;
  },
  isEdit: boolean
): Promise<string> {
  const adm = sanitizeAdmissionNo(data.admissionNo);
  const name = clampStr(data.name, LIMITS.name);
  if (!adm || !name) {
    throw new Error('Admission No and Student Name are required.');
  }
  const classBatch = clampStr(data.classBatch, LIMITS.classBatch);
  const boxNo = clampStr(data.boxNo, LIMITS.boxNo);
  const parentWhatsapp = sanitizePhone(data.parentWhatsapp);

  const studentRef = doc(db, 'students', adm);
  const contactRef = doc(db, 'student_contacts', adm);

  try {
    const batch = writeBatch(db);
    if (isEdit) {
      batch.update(studentRef, {
        name,
        classBatch,
        boxNo,
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingSnap = await getDoc(studentRef);
      if (existingSnap.exists()) {
        throw new Error(`Student with Admission No "${adm}" already exists.`);
      }
      batch.set(studentRef, {
        admissionNo: adm,
        name,
        classBatch,
        boxNo,
        status: 'IN',
        boundDeviceId: '',
        boundDeviceOs: '',
        boundUid: '',
        lastActionAt: 0,
        activePermId: '',
        activePermFrom: 0,
        activePermUntil: 0,
        activePermBy: '',
        activePermReason: '',
        activeBanId: '',
        activeBanFrom: 0,
        activeBanUntil: 0,
        activeBanBy: '',
        activeBanReason: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(contactRef, {
      admissionNo: adm,
      parentWhatsapp,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return adm;
  } catch (err) {
    if (err instanceof Error && err.message.includes('already exists')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `students/${adm}`);
  }
}

export async function bulkUploadStudents(
  rows: ParsedBulkStudent[],
  existingAdmissions: Set<string>
): Promise<{ created: number; updated: number }> {
  let created = 0;
  let updated = 0;
  const CHUNK_SIZE = 180; // 2 writes per student = 360 ops (< 500 Firestore batch cap)

  try {
    for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
      const chunk = rows.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);

      for (const row of chunk) {
        const adm = sanitizeAdmissionNo(row.admissionNo);
        const name = clampStr(row.name, LIMITS.name);
        if (!adm || !name) continue;

        const studentRef = doc(db, 'students', adm);
        const contactRef = doc(db, 'student_contacts', adm);

        if (existingAdmissions.has(adm)) {
          batch.update(studentRef, {
            name,
            classBatch: clampStr(row.classBatch, LIMITS.classBatch),
            boxNo: clampStr(row.boxNo, LIMITS.boxNo),
            updatedAt: serverTimestamp(),
          });
          updated++;
        } else {
          batch.set(studentRef, {
            admissionNo: adm,
            name,
            classBatch: clampStr(row.classBatch, LIMITS.classBatch),
            boxNo: clampStr(row.boxNo, LIMITS.boxNo),
            status: 'IN',
            boundDeviceId: '',
            boundDeviceOs: '',
            boundUid: '',
            lastActionAt: 0,
            activePermId: '',
            activePermFrom: 0,
            activePermUntil: 0,
            activePermBy: '',
            activePermReason: '',
            activeBanId: '',
            activeBanFrom: 0,
            activeBanUntil: 0,
            activeBanBy: '',
            activeBanReason: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          created++;
        }

        batch.set(contactRef, {
          admissionNo: adm,
          parentWhatsapp: sanitizePhone(row.parentWhatsapp),
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
    }
    return { created, updated };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'students');
  }
}

export async function deleteStudentRecord(admissionNo: string): Promise<void> {
  const adm = sanitizeAdmissionNo(admissionNo);
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'students', adm));
    batch.delete(doc(db, 'student_contacts', adm));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `students/${adm}`);
  }
}

export async function resetStudentDeviceLock(admissionNo: string): Promise<void> {
  const adm = sanitizeAdmissionNo(admissionNo);
  try {
    await updateDoc(doc(db, 'students', adm), {
      boundDeviceId: '',
      boundDeviceOs: '',
      boundUid: '',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `students/${adm}`);
  }
}

export async function rotateActiveQr(mode: QrMode): Promise<string> {
  const token = generateQrToken();
  const ref = doc(db, 'active_qr', 'current');
  try {
    await setDoc(ref, {
      token,
      mode,
      status: 'ACTIVE',
      expiresAt: Date.now() + 5 * 60 * 1000,
      usedByAdmissionNo: '',
      usedByName: '',
      usedByBoxNo: '',
      usedAction: '',
      usedNote: '',
      updatedAt: serverTimestamp(),
    });
    return token;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'active_qr/current');
  }
}

export async function setQrPaused(paused: boolean): Promise<void> {
  const ref = doc(db, 'active_qr', 'current');
  try {
    await updateDoc(ref, {
      status: paused ? 'PAUSED' : 'ACTIVE',
      expiresAt: Date.now() + 5 * 60 * 1000,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'active_qr/current');
  }
}

export async function setQrMode(mode: QrMode): Promise<void> {
  const ref = doc(db, 'active_qr', 'current');
  try {
    await updateDoc(ref, {
      mode,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'active_qr/current');
  }
}

export async function grantSpecialPermission(params: {
  student: StudentRecord;
  grantedBy: string;
  grantedByUid: string;
  reason: string;
  validFrom: number;
  validUntil: number;
}): Promise<string> {
  const id = generateDocId('PERM');
  const grantedBy = clampStr(params.grantedBy, LIMITS.teacherName);
  const reason = clampStr(params.reason, LIMITS.reason);
  if (!grantedBy || !reason || params.validUntil <= params.validFrom) {
    throw new Error('Teacher name, reason, and a valid time window are required.');
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'permissions', id), {
      id,
      admissionNo: params.student.admissionNo,
      studentName: params.student.name,
      boxNo: params.student.boxNo,
      grantedBy,
      grantedByUid: params.grantedByUid,
      reason,
      validFrom: params.validFrom,
      validUntil: params.validUntil,
      status: 'ACTIVE',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'students', params.student.admissionNo), {
      activePermId: id,
      activePermFrom: params.validFrom,
      activePermUntil: params.validUntil,
      activePermBy: grantedBy,
      activePermReason: reason,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `permissions/${id}`);
  }
}

export async function revokeSpecialPermission(
  perm: SpecialPermission,
  student?: StudentRecord
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'permissions', perm.id), {
      status: 'REVOKED',
      updatedAt: serverTimestamp(),
    });
    if (student && student.activePermId === perm.id) {
      batch.update(doc(db, 'students', perm.admissionNo), {
        activePermId: '',
        activePermFrom: 0,
        activePermUntil: 0,
        activePermBy: '',
        activePermReason: '',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `permissions/${perm.id}`);
  }
}

export async function issuePhoneBan(params: {
  student: StudentRecord;
  bannedBy: string;
  bannedByUid: string;
  reason: string;
  bannedFrom: number;
  bannedUntil: number;
}): Promise<string> {
  const id = generateDocId('BAN');
  const bannedBy = clampStr(params.bannedBy, LIMITS.teacherName);
  const reason = clampStr(params.reason, LIMITS.reason);
  if (!bannedBy || !reason || params.bannedUntil <= params.bannedFrom) {
    throw new Error('Teacher name, ban reason, and valid ban period are required.');
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'bans', id), {
      id,
      admissionNo: params.student.admissionNo,
      studentName: params.student.name,
      boxNo: params.student.boxNo,
      bannedBy,
      bannedByUid: params.bannedByUid,
      reason,
      bannedFrom: params.bannedFrom,
      bannedUntil: params.bannedUntil,
      status: 'ACTIVE',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'students', params.student.admissionNo), {
      activeBanId: id,
      activeBanFrom: params.bannedFrom,
      activeBanUntil: params.bannedUntil,
      activeBanBy: bannedBy,
      activeBanReason: reason,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `bans/${id}`);
  }
}

export async function liftPhoneBan(ban: PhoneBan, student?: StudentRecord): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'bans', ban.id), {
      status: 'LIFTED',
      updatedAt: serverTimestamp(),
    });
    if (student && student.activeBanId === ban.id) {
      batch.update(doc(db, 'students', ban.admissionNo), {
        activeBanId: '',
        activeBanFrom: 0,
        activeBanUntil: 0,
        activeBanBy: '',
        activeBanReason: '',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `bans/${ban.id}`);
  }
}

export async function triggerBanAlertEvent(params: {
  student: StudentRecord;
  source: 'QR_SCAN' | 'MANUAL_OUT';
  actorUid: string;
  deviceId: string;
}): Promise<void> {
  const alertId = generateDocId('ALERT');
  const logId = generateDocId('LOG');
  const note = `BAN ALARM: Blocked OUT attempt (${params.source === 'QR_SCAN' ? 'QR Scan' : 'Manual Desk'}) — ${params.student.activeBanReason} (Banned by ${params.student.activeBanBy})`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'ban_alerts', alertId), {
      id: alertId,
      admissionNo: params.student.admissionNo,
      studentName: params.student.name,
      boxNo: params.student.boxNo,
      banReason: clampStr(params.student.activeBanReason || 'Active phone ban', LIMITS.reason),
      bannedBy: clampStr(params.student.activeBanBy || 'Faculty', LIMITS.teacherName),
      bannedUntil: params.student.activeBanUntil || Date.now() + 3600000,
      source: params.source,
      acknowledged: false,
      triggeredByUid: params.actorUid,
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'logs', logId), {
      id: logId,
      admissionNo: params.student.admissionNo,
      studentName: params.student.name,
      boxNo: params.student.boxNo,
      action: 'BAN_ALARM',
      note: clampStr(note, LIMITS.note),
      deviceId: clampStr(params.deviceId, LIMITS.deviceId),
      actorUid: params.actorUid,
      studentUid: params.student.boundUid || params.actorUid,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `ban_alerts/${alertId}`);
  }
}

export async function acknowledgeBanAlert(alertId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'ban_alerts', alertId), {
      acknowledged: true,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `ban_alerts/${alertId}`);
  }
}

export type ManualToggleResult =
  | { ok: true; action: PhoneStatus; note: string }
  | { ok: false; code: 'BANNED'; student: StudentRecord }
  | { ok: false; code: 'OUTSIDE_HOURS'; student: StudentRecord };

export async function manualToggleStudentPhone(params: {
  student: StudentRecord;
  schedule: PublicSchedule;
  actorUid: string;
  teacherLabel: string;
}): Promise<ManualToggleResult> {
  const now = Date.now();
  const targetStatus: PhoneStatus = params.student.status === 'IN' ? 'OUT' : 'IN';

  if (targetStatus === 'OUT') {
    if (isStudentCurrentlyBanned(params.student, now)) {
      await triggerBanAlertEvent({
        student: params.student,
        source: 'MANUAL_OUT',
        actorUid: params.actorUid,
        deviceId: 'TEACHER-DESK',
      });
      return { ok: false, code: 'BANNED', student: params.student };
    }

    const inRegular = isWithinRegularHours(
      now,
      params.schedule.allowedStartMinutes,
      params.schedule.allowedEndMinutes
    );
    const hasPerm = hasActiveSpecialPermission(params.student, now);
    if (!inRegular && !hasPerm) {
      await writePhoneLog({
        admissionNo: params.student.admissionNo,
        studentName: params.student.name,
        boxNo: params.student.boxNo,
        action: 'BLOCKED',
        note: `Manual OUT blocked outside ${formatMinutesTo12h(params.schedule.allowedStartMinutes)}–${formatMinutesTo12h(params.schedule.allowedEndMinutes)} (No Special Permission)`,
        deviceId: 'TEACHER-DESK',
        actorUid: params.actorUid,
        studentUid: params.student.boundUid || params.actorUid,
      });
      return { ok: false, code: 'OUTSIDE_HOURS', student: params.student };
    }
  }

  let note =
    targetStatus === 'IN'
      ? `Manual IN by ${params.teacherLabel || 'Teacher'}`
      : `Manual OUT by ${params.teacherLabel || 'Teacher'}`;

  if (targetStatus === 'OUT' && hasActiveSpecialPermission(params.student, now)) {
    note = `Manual OUT via Special Permission by ${params.student.activePermBy} (${params.student.activePermReason}) until ${formatTimeOnly(params.student.activePermUntil)}`;
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'students', params.student.admissionNo), {
      status: targetStatus,
      lastActionAt: now,
      updatedAt: serverTimestamp(),
    });
    const logId = generateDocId('LOG');
    batch.set(doc(db, 'logs', logId), {
      id: logId,
      admissionNo: params.student.admissionNo,
      studentName: params.student.name,
      boxNo: params.student.boxNo,
      action: targetStatus,
      note: clampStr(note, LIMITS.note),
      deviceId: 'TEACHER-DESK',
      actorUid: params.actorUid,
      studentUid: params.student.boundUid || params.actorUid,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return { ok: true, action: targetStatus, note };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `students/${params.student.admissionNo}`);
  }
}

export type BindDeviceResult =
  | { ok: true; student: StudentRecord }
  | { ok: false; code: 'NOT_FOUND' }
  | { ok: false; code: 'PROXY_BLOCKED'; studentName: string; boundDeviceId: string };

export async function bindStudentDevice(params: {
  rawAdmissionNo: string;
  deviceId: string;
  deviceOs: string;
  uid: string;
}): Promise<BindDeviceResult> {
  const adm = sanitizeAdmissionNo(params.rawAdmissionNo);
  if (!adm) return { ok: false, code: 'NOT_FOUND' };

  const studentRef = doc(db, 'students', adm);
  try {
    const snap = await getDoc(studentRef);
    if (!snap.exists()) {
      return { ok: false, code: 'NOT_FOUND' };
    }
    const student = snap.data() as StudentRecord;

    if (student.boundDeviceId && student.boundDeviceId !== params.deviceId) {
      await writePhoneLog({
        admissionNo: student.admissionNo,
        studentName: student.name,
        boxNo: student.boxNo,
        action: 'BLOCKED',
        note: `PROXY BLOCKED: Unauthorized device (${params.deviceId}) attempted to bind account locked to ${student.boundDeviceId}`,
        deviceId: params.deviceId,
        actorUid: params.uid,
        studentUid: params.uid,
      });
      return {
        ok: false,
        code: 'PROXY_BLOCKED',
        studentName: student.name,
        boundDeviceId: student.boundDeviceId,
      };
    }

    if (!student.boundDeviceId || !student.boundUid) {
      await updateDoc(studentRef, {
        boundDeviceId: clampStr(params.deviceId, LIMITS.deviceId),
        boundDeviceOs: clampStr(params.deviceOs, LIMITS.deviceOs),
        boundUid: params.uid,
        updatedAt: serverTimestamp(),
      });
      const updated: StudentRecord = {
        ...student,
        boundDeviceId: params.deviceId,
        boundDeviceOs: params.deviceOs,
        boundUid: params.uid,
      };
      return { ok: true, student: updated };
    }

    // Already bound to this same device
    if (student.boundUid !== params.uid) {
      return {
        ok: false,
        code: 'PROXY_BLOCKED',
        studentName: student.name,
        boundDeviceId: student.boundDeviceId,
      };
    }

    return { ok: true, student };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `students/${adm}`);
  }
}

export type QrScanResult =
  | { ok: true; action: PhoneStatus; note: string; studentName: string; boxNo: string }
  | { ok: false; code: 'QR_INVALID'; message: string }
  | { ok: false; code: 'BANNED'; student: StudentRecord }
  | { ok: false; code: 'OUTSIDE_HOURS'; windowLabel: string }
  | { ok: false; code: 'DEVICE_MISMATCH' };

export async function processStudentQrScan(params: {
  admissionNo: string;
  scannedToken: string;
  deviceId: string;
  uid: string;
  schedule: PublicSchedule;
}): Promise<QrScanResult> {
  const cleanToken = params.scannedToken.trim().toUpperCase();
  const adm = sanitizeAdmissionNo(params.admissionNo);
  const qrRef = doc(db, 'active_qr', 'current');
  const studentRef = doc(db, 'students', adm);
  const now = Date.now();
  const windowLabel = `${formatMinutesTo12h(params.schedule.allowedStartMinutes)} – ${formatMinutesTo12h(params.schedule.allowedEndMinutes)}`;

  type TxOutcome =
    | { kind: 'OK'; action: PhoneStatus; note: string; student: StudentRecord }
    | { kind: 'QR_INVALID'; reason: string; student?: StudentRecord }
    | { kind: 'BANNED'; student: StudentRecord }
    | { kind: 'OUTSIDE_HOURS'; student: StudentRecord }
    | { kind: 'DEVICE_MISMATCH'; student?: StudentRecord };

  let outcome: TxOutcome;

  try {
    outcome = await runTransaction<TxOutcome>(db, async (tx) => {
      const [qrSnap, studentSnap] = await Promise.all([tx.get(qrRef), tx.get(studentRef)]);

      if (!studentSnap.exists()) {
        return { kind: 'DEVICE_MISMATCH' };
      }
      const student = studentSnap.data() as StudentRecord;

      if (student.boundDeviceId !== params.deviceId || student.boundUid !== params.uid) {
        return { kind: 'DEVICE_MISMATCH', student };
      }

      if (!qrSnap.exists()) {
        return { kind: 'QR_INVALID', reason: 'No active QR code session', student };
      }

      const qr = qrSnap.data() as ActiveQrRecord;
      if (qr.status === 'PAUSED') {
        return { kind: 'QR_INVALID', reason: 'QR scanner is currently PAUSED by teacher', student };
      }
      if (qr.status !== 'ACTIVE' || qr.token !== cleanToken || now > qr.expiresAt) {
        return { kind: 'QR_INVALID', reason: 'EXPIRED / ALREADY USED QR CODE', student };
      }

      const targetAction: PhoneStatus =
        qr.mode === 'FORCE_IN'
          ? 'IN'
          : qr.mode === 'FORCE_OUT'
            ? 'OUT'
            : student.status === 'IN'
              ? 'OUT'
              : 'IN';

      if (targetAction === 'OUT') {
        if (isStudentCurrentlyBanned(student, now)) {
          return { kind: 'BANNED', student };
        }
        const inRegular = isWithinRegularHours(
          now,
          params.schedule.allowedStartMinutes,
          params.schedule.allowedEndMinutes
        );
        const hasPerm = hasActiveSpecialPermission(student, now);
        if (!inRegular && !hasPerm) {
          return { kind: 'OUTSIDE_HOURS', student };
        }
      }

      let usedNote =
        targetAction === 'IN'
          ? 'Phone returned IN via QR'
          : `Regular hours (${windowLabel}) via QR`;

      if (targetAction === 'OUT' && hasActiveSpecialPermission(student, now)) {
        const inReg = isWithinRegularHours(
          now,
          params.schedule.allowedStartMinutes,
          params.schedule.allowedEndMinutes
        );
        if (!inReg) {
          usedNote = `Special Permission by ${student.activePermBy} (${student.activePermReason}) until ${formatTimeOnly(student.activePermUntil)}`;
        }
      }

      const clampedNote = clampStr(usedNote, LIMITS.usedNote);

      tx.update(qrRef, {
        status: 'USED',
        usedByAdmissionNo: student.admissionNo,
        usedByName: student.name,
        usedByBoxNo: student.boxNo,
        usedAction: targetAction,
        usedNote: clampedNote,
        updatedAt: serverTimestamp(),
      });

      tx.update(studentRef, {
        status: targetAction,
        lastActionAt: now,
        updatedAt: serverTimestamp(),
      });

      const logId = generateDocId('LOG');
      tx.set(doc(db, 'logs', logId), {
        id: logId,
        admissionNo: student.admissionNo,
        studentName: student.name,
        boxNo: student.boxNo,
        action: targetAction,
        note: clampedNote,
        deviceId: clampStr(params.deviceId, LIMITS.deviceId),
        actorUid: params.uid,
        studentUid: params.uid,
        createdAt: serverTimestamp(),
      });

      return { kind: 'OK', action: targetAction, note: clampedNote, student };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'active_qr/current');
  }

  if (outcome.kind === 'OK') {
    return {
      ok: true,
      action: outcome.action,
      note: outcome.note,
      studentName: outcome.student.name,
      boxNo: outcome.student.boxNo,
    };
  }

  if (outcome.kind === 'BANNED') {
    await triggerBanAlertEvent({
      student: outcome.student,
      source: 'QR_SCAN',
      actorUid: params.uid,
      deviceId: params.deviceId,
    });
    return { ok: false, code: 'BANNED', student: outcome.student };
  }

  if (outcome.kind === 'OUTSIDE_HOURS') {
    await writePhoneLog({
      admissionNo: outcome.student.admissionNo,
      studentName: outcome.student.name,
      boxNo: outcome.student.boxNo,
      action: 'BLOCKED',
      note: `QR OUT blocked outside ${windowLabel} — No active Special Permission`,
      deviceId: params.deviceId,
      actorUid: params.uid,
      studentUid: params.uid,
    });
    return { ok: false, code: 'OUTSIDE_HOURS', windowLabel };
  }

  if (outcome.kind === 'QR_INVALID') {
    if (outcome.student) {
      await writePhoneLog({
        admissionNo: outcome.student.admissionNo,
        studentName: outcome.student.name,
        boxNo: outcome.student.boxNo,
        action: 'BLOCKED',
        note: `${outcome.reason} (Token: ${cleanToken.slice(0, 24)})`,
        deviceId: params.deviceId,
        actorUid: params.uid,
        studentUid: params.uid,
      });
    }
    return { ok: false, code: 'QR_INVALID', message: outcome.reason };
  }

  return { ok: false, code: 'DEVICE_MISMATCH' };
}

export function getLogsCollectionRef() {
  return collection(db, 'logs');
}
