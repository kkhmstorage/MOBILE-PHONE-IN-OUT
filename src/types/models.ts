import { Timestamp } from 'firebase/firestore';

export type PhoneStatus = 'IN' | 'OUT';
export type QrMode = 'AUTO' | 'FORCE_IN' | 'FORCE_OUT';
export type QrStatus = 'ACTIVE' | 'PAUSED' | 'USED';
export type LogAction = 'IN' | 'OUT' | 'BLOCKED' | 'BAN_ALARM';

export interface AdminConfig {
  adminPin: string;
  updatedBy: string;
  updatedAt: Timestamp | null;
}

export interface PublicSchedule {
  allowedStartMinutes: number; // Default 930 (15:30 / 3:30 PM)
  allowedEndMinutes: number;   // Default 1035 (17:15 / 5:15 PM)
  collegeName: string;
  updatedAt: Timestamp | null;
}

export interface TeacherRole {
  uid: string;
  name: string;
  role: 'admin' | 'teacher';
  createdAt: Timestamp | null;
}

export interface StudentRecord {
  admissionNo: string;
  name: string;
  classBatch: string;
  boxNo: string;
  status: PhoneStatus;
  boundDeviceId: string;
  boundDeviceOs: string;
  boundUid: string;
  lastActionAt: number;
  activePermId: string;
  activePermFrom: number;
  activePermUntil: number;
  activePermBy: string;
  activePermReason: string;
  activeBanId: string;
  activeBanFrom: number;
  activeBanUntil: number;
  activeBanBy: string;
  activeBanReason: string;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface StudentContact {
  admissionNo: string;
  parentWhatsapp: string;
  updatedAt: Timestamp | null;
}

export interface ActiveQrRecord {
  token: string;
  mode: QrMode;
  status: QrStatus;
  expiresAt: number;
  usedByAdmissionNo: string;
  usedByName: string;
  usedByBoxNo: string;
  usedAction: '' | 'IN' | 'OUT';
  usedNote: string;
  updatedAt: Timestamp | null;
}

export interface SpecialPermission {
  id: string;
  admissionNo: string;
  studentName: string;
  boxNo: string;
  grantedBy: string;
  grantedByUid: string;
  reason: string;
  validFrom: number;
  validUntil: number;
  status: 'ACTIVE' | 'REVOKED';
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface PhoneBan {
  id: string;
  admissionNo: string;
  studentName: string;
  boxNo: string;
  bannedBy: string;
  bannedByUid: string;
  reason: string;
  bannedFrom: number;
  bannedUntil: number;
  status: 'ACTIVE' | 'LIFTED';
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface BanAlert {
  id: string;
  admissionNo: string;
  studentName: string;
  boxNo: string;
  banReason: string;
  bannedBy: string;
  bannedUntil: number;
  source: 'QR_SCAN' | 'MANUAL_OUT';
  acknowledged: boolean;
  triggeredByUid: string;
  createdAt: Timestamp | null;
}

export interface PhoneLog {
  id: string;
  admissionNo: string;
  studentName: string;
  boxNo: string;
  action: LogAction;
  note: string;
  deviceId: string;
  actorUid: string;
  studentUid: string;
  createdAt: Timestamp | null;
}

// =============================================================================
// Validation Synchronicity Constants (Matched verbatim to firebase-blueprint.json)
// =============================================================================

export const ID_REGEX = /^[a-zA-Z0-9_-]+$/;
export const PIN_REGEX = /^[0-9]{4,8}$/;
export const TOKEN_REGEX = /^[A-Z0-9-]+$/;

export const LIMITS = {
  admissionNo: 40,
  name: 120,
  classBatch: 60,
  boxNo: 30,
  parentWhatsapp: 25,
  teacherName: 100,
  reason: 200,
  note: 300,
  usedNote: 240,
  deviceId: 64,
  deviceOs: 80,
  collegeName: 120,
} as const;

export const DEFAULT_SCHEDULE = {
  allowedStartMinutes: 15 * 60 + 30, // 3:30 PM (930)
  allowedEndMinutes: 17 * 60 + 15,   // 5:15 PM (1035)
  collegeName: 'College Mobile Phone Register',
} as const;

/**
 * Normalizes an Admission Number to strictly conform to ^[a-zA-Z0-9_-]+$
 */
export function sanitizeAdmissionNo(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[\s/\\.]+/g, '-')
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, LIMITS.admissionNo);
}

export function clampStr(raw: string | undefined | null, maxLen: number): string {
  return (raw ?? '').trim().slice(0, maxLen);
}

export function sanitizePhone(raw: string | undefined | null): string {
  return (raw ?? '').replace(/[^0-9+]/g, '').slice(0, LIMITS.parentWhatsapp);
}

export function generateDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return `${prefix}_${ts}_${rand}`.slice(0, 60);
}

export function generateQrToken(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = (len: number) =>
    Array.from({ length: len }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `QR-${part(4)}-${part(4)}`;
}
