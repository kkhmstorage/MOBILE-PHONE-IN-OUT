import * as XLSX from 'xlsx';
import { StudentRecord } from '../types/models';

const DEVICE_ID_KEY = 'campus_phone_device_id_v1';
const TEACHER_NAME_KEY = 'campus_phone_teacher_name_v1';

export function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && /^DEV-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(existing)) {
      return existing;
    }
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const seg = () =>
      Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
    const created = `DEV-${seg()}-${seg()}`;
    localStorage.setItem(DEVICE_ID_KEY, created);
    return created;
  } catch {
    return 'DEV-TEMP-0001';
  }
}

export function detectDeviceOs(): string {
  if (typeof navigator === 'undefined') return 'Unknown Device';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) {
    const m = ua.match(/Android\s([\d.]+)/);
    return m ? `Android ${m[1]}` : 'Android';
  }
  if (/iPhone/i.test(ua)) return 'iPhone (iOS)';
  if (/iPad/i.test(ua)) return 'iPad (iPadOS)';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Mac OS X/i.test(ua)) return 'macOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Web Browser';
}

export function maskDeviceId(deviceId: string): string {
  if (!deviceId) return '—';
  if (deviceId.length <= 8) return deviceId;
  return `${deviceId.slice(0, 8)}••••`;
}

export function getSavedTeacherName(): string {
  try {
    return localStorage.getItem(TEACHER_NAME_KEY) || '';
  } catch {
    return '';
  }
}

export function saveTeacherName(name: string): void {
  try {
    localStorage.setItem(TEACHER_NAME_KEY, name.trim());
  } catch {
    // ignore storage errors
  }
}

/**
 * Formats minutes from midnight (e.g., 930 -> "3:30 PM", 1035 -> "5:15 PM")
 */
export function formatMinutesTo12h(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(1439, Math.floor(totalMinutes)));
  const hours24 = Math.floor(clamped / 60);
  const mins = clamped % 60;
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${mins.toString().padStart(2, '0')} ${period}`;
}

export function minutesToTimeInput(totalMinutes: number): string {
  const hours24 = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hours24.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}`;
}

export function timeInputToMinutes(val: string): number {
  const [hStr, mStr] = val.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 930;
  return Math.max(0, Math.min(1439, h * 60 + m));
}

export function isWithinRegularHours(
  nowMs: number,
  allowedStartMinutes: number,
  allowedEndMinutes: number
): boolean {
  const d = new Date(nowMs);
  const currentMinutes = d.getHours() * 60 + d.getMinutes();
  return currentMinutes >= allowedStartMinutes && currentMinutes <= allowedEndMinutes;
}

export function isStudentCurrentlyBanned(student: StudentRecord, nowMs = Date.now()): boolean {
  return (
    student.activeBanUntil > 0 &&
    nowMs >= student.activeBanFrom &&
    nowMs <= student.activeBanUntil
  );
}

export function hasActiveSpecialPermission(student: StudentRecord, nowMs = Date.now()): boolean {
  return (
    student.activePermUntil > 0 &&
    nowMs >= student.activePermFrom &&
    nowMs <= student.activePermUntil
  );
}

export function formatShortDateTime(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return '—';
  const d = new Date(ms);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatTimeOnly(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return '—';
  const d = new Date(ms);
  return d.toLocaleTimeString('en-IN', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

export function toDateTimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function buildParentWhatsappUrl(
  phone: string,
  student: StudentRecord,
  isBanned: boolean
): string {
  const digits = phone.replace(/[^0-9]/g, '');
  const fullNumber = digits.length === 10 ? `91${digits}` : digits;
  const statusText =
    student.status === 'OUT'
      ? `is currently OUT (with student)`
      : `is safely IN (deposited in Box ${student.boxNo || 'N/A'})`;
  const banExtra = isBanned
    ? ` Note: Phone usage is currently restricted until ${formatShortDateTime(student.activeBanUntil)} (${student.activeBanReason}).`
    : '';
  const message = `College Mobile Register Update: ${student.name} (Adm: ${student.admissionNo}, Box: ${student.boxNo || '-'}) phone ${statusText}.${banExtra}`;
  return `https://wa.me/${fullNumber}?text=${encodeURIComponent(message)}`;
}

export interface ParsedBulkStudent {
  admissionNo: string;
  name: string;
  classBatch: string;
  boxNo: string;
  parentWhatsapp: string;
}

/**
 * Parses CSV or tab-separated spreadsheet rows pasted from Excel / Google Sheets.
 * Expected column order: Admission No, Student Name, Class/Batch, Box No, Parent WhatsApp
 */
export function parseBulkStudentsText(
  rawText: string,
  sanitizeAdm: (s: string) => string
): ParsedBulkStudent[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const results: ParsedBulkStudent[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const delimiter = line.includes('\t') ? '\t' : ',';
    const cols = line
      .split(delimiter)
      .map((c) => c.trim().replace(/^["']|["']$/g, '').trim());

    if (cols.length < 2) continue;

    // Auto-skip header row
    const firstLower = cols[0].toLowerCase();
    const secondLower = cols[1].toLowerCase();
    if (
      i === 0 &&
      (firstLower.includes('admission') ||
        firstLower.includes('adm') ||
        firstLower === 'id' ||
        secondLower.includes('name'))
    ) {
      continue;
    }

    const admissionNo = sanitizeAdm(cols[0]);
    const name = cols[1].slice(0, 120);
    if (!admissionNo || !name) continue;
    if (seen.has(admissionNo)) continue;
    seen.add(admissionNo);

    results.push({
      admissionNo,
      name,
      classBatch: (cols[2] || '').slice(0, 60),
      boxNo: (cols[3] || '').slice(0, 30),
      parentWhatsapp: (cols[4] || '').replace(/[^0-9+]/g, '').slice(0, 25),
    });
  }

  return results;
}

export function triggerCsvDownload(filename: string, csvContent: string): void {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Generates and downloads a formatted Excel (.xlsx) template for bulk student import.
 */
export function downloadSampleExcelTemplate(): void {
  const rows = [
    ['Admission No', 'Student Name', 'Class / Batch', 'Box No', 'Parent WhatsApp'],
    ['ADM-2026-01', 'Muhammed Safwan', 'BSc CS S4', 'B-01', '919876543210'],
    ['ADM-2026-02', 'Fathima Nida', 'BCom S2', 'B-02', '919876543211'],
    ['ADM-2026-03', 'Arjun Krishna', 'BA English S6', 'B-03', '919876543212'],
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(rows);
  worksheet['!cols'] = [
    { wch: 18 },
    { wch: 24 },
    { wch: 18 },
    { wch: 12 },
    { wch: 18 },
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Students');
  XLSX.writeFile(workbook, 'college_students_template.xlsx');
}

/**
 * Parses an uploaded Excel (.xlsx / .xls) or CSV file into normalized student rows.
 * Automatically detects column order from header labels or falls back to columns 0..4.
 */
export async function parseExcelFileToStudents(
  file: File,
  sanitizeAdm: (s: string) => string
): Promise<ParsedBulkStudent[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) return [];

  const sheet = workbook.Sheets[firstSheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: false,
  });

  if (matrix.length === 0) return [];

  const firstRow = matrix[0].map((cell) => String(cell ?? '').trim().toLowerCase());
  const looksLikeHeader = firstRow.some(
    (h) =>
      h.includes('admission') ||
      h.includes('adm') ||
      h.includes('name') ||
      h.includes('box') ||
      h.includes('slot') ||
      h.includes('whatsapp') ||
      h.includes('phone')
  );

  let admIdx = 0;
  let nameIdx = 1;
  let classIdx = 2;
  let boxIdx = 3;
  let phoneIdx = 4;

  if (looksLikeHeader) {
    const findCol = (keywords: string[], fallback: number) => {
      const idx = firstRow.findIndex((h) => keywords.some((k) => h.includes(k)));
      return idx >= 0 ? idx : fallback;
    };
    admIdx = findCol(['admission', 'adm', 'reg', 'roll', 'id'], 0);
    nameIdx = findCol(['student', 'name'], 1);
    classIdx = findCol(['class', 'batch', 'dept', 'course', 'sem'], 2);
    boxIdx = findCol(['box', 'slot', 'locker', 'rack'], 3);
    phoneIdx = findCol(['whatsapp', 'parent', 'phone', 'mobile', 'contact'], 4);
  }

  const startRow = looksLikeHeader ? 1 : 0;
  const results: ParsedBulkStudent[] = [];
  const seen = new Set<string>();

  for (let i = startRow; i < matrix.length; i++) {
    const row = matrix[i];
    if (!row || row.length < 2) continue;

    const rawAdm = String(row[admIdx] ?? '').trim();
    const rawName = String(row[nameIdx] ?? '').trim();
    const admissionNo = sanitizeAdm(rawAdm);
    const name = rawName.slice(0, 120);
    if (!admissionNo || !name) continue;
    if (seen.has(admissionNo)) continue;
    seen.add(admissionNo);

    results.push({
      admissionNo,
      name,
      classBatch: String(row[classIdx] ?? '').trim().slice(0, 60),
      boxNo: String(row[boxIdx] ?? '').trim().slice(0, 30),
      parentWhatsapp: String(row[phoneIdx] ?? '')
        .replace(/[^0-9+]/g, '')
        .slice(0, 25),
    });
  }

  return results;
}
