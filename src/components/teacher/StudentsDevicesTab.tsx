import React, { useMemo, useRef, useState } from 'react';
import {
  Bell,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileSpreadsheet,
  KeyRound,
  Lock,
  Plus,
  RotateCcw,
  Shield,
  Smartphone,
  Trash2,
  Upload,
  UserPlus,
  Volume2,
  X,
} from 'lucide-react';
import {
  PIN_REGEX,
  PublicSchedule,
  StudentRecord,
  TeacherRole,
  sanitizeAdmissionNo,
} from '../../types/models';
import {
  ParsedBulkStudent,
  downloadSampleExcelTemplate,
  maskDeviceId,
  minutesToTimeInput,
  parseBulkStudentsText,
  parseExcelFileToStudents,
  timeInputToMinutes,
} from '../../utils/time';
import { playSingleBanAlarmBurst, requestNotificationPermission } from '../../utils/audio';

interface StudentsDevicesTabProps {
  students: StudentRecord[];
  contactsMap: Record<string, string>;
  currentPin: string;
  schedule: PublicSchedule;
  isAdmin: boolean;
  teachers: TeacherRole[];
  onSaveStudent: (
    data: {
      admissionNo: string;
      name: string;
      classBatch: string;
      boxNo: string;
      parentWhatsapp: string;
    },
    isEdit: boolean
  ) => Promise<void>;
  onBulkUpload: (rows: ParsedBulkStudent[]) => Promise<void>;
  onDeleteStudent: (student: StudentRecord) => void;
  onResetDevice: (student: StudentRecord) => void;
  onUpdatePin: (newPin: string) => Promise<void>;
  onUpdateSchedule: (startMin: number, endMin: number, collegeName: string) => Promise<void>;
  onAddTeacher: (uid: string, name: string, role: 'admin' | 'teacher') => Promise<void>;
  onRemoveTeacher: (teacher: TeacherRole) => void;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, detail?: string) => void;
}

export const StudentsDevicesTab: React.FC<StudentsDevicesTabProps> = ({
  students,
  contactsMap,
  currentPin,
  schedule,
  isAdmin,
  teachers,
  onSaveStudent,
  onBulkUpload,
  onDeleteStudent,
  onResetDevice,
  onUpdatePin,
  onUpdateSchedule,
  onAddTeacher,
  onRemoveTeacher,
  onNotify,
}) => {
  // Single student form state
  const [editingAdm, setEditingAdm] = useState<string | null>(null);
  const [admissionNo, setAdmissionNo] = useState('');
  const [name, setName] = useState('');
  const [classBatch, setClassBatch] = useState('');
  const [boxNo, setBoxNo] = useState('');
  const [parentWhatsapp, setParentWhatsapp] = useState('');
  const [savingSingle, setSavingSingle] = useState(false);

  // Bulk import state (Excel .xlsx/.xls + copy-paste fallback)
  const [excelRows, setExcelRows] = useState<ParsedBulkStudent[]>([]);
  const [excelFileName, setExcelFileName] = useState<string | null>(null);
  const [parsingExcel, setParsingExcel] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [uploadingBulk, setUploadingBulk] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Search within device list
  const [deviceSearch, setDeviceSearch] = useState('');

  // Admin Security PIN state (Admin-only visibility inside unlocked portal)
  const [showPin, setShowPin] = useState(false);
  const [newPin, setNewPin] = useState('');
  const [savingPin, setSavingPin] = useState(false);

  // College Hours schedule state
  const [startTimeStr, setStartTimeStr] = useState(() =>
    minutesToTimeInput(schedule.allowedStartMinutes)
  );
  const [endTimeStr, setEndTimeStr] = useState(() =>
    minutesToTimeInput(schedule.allowedEndMinutes)
  );
  const [collegeName, setCollegeName] = useState(schedule.collegeName);
  const [savingSchedule, setSavingSchedule] = useState(false);

  // Staff / Teacher registration state
  const [staffUid, setStaffUid] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState<'teacher' | 'admin'>('teacher');
  const [savingStaff, setSavingStaff] = useState(false);

  const parsedBulkRows = useMemo(() => {
    if (excelFileName) return excelRows;
    return parseBulkStudentsText(bulkText, sanitizeAdmissionNo);
  }, [excelFileName, excelRows, bulkText]);

  const filteredDevices = useMemo(() => {
    const q = deviceSearch.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.admissionNo.toLowerCase().includes(q) ||
        s.boxNo.toLowerCase().includes(q) ||
        s.boundDeviceId.toLowerCase().includes(q)
    );
  }, [students, deviceSearch]);

  const resetSingleForm = () => {
    setEditingAdm(null);
    setAdmissionNo('');
    setName('');
    setClassBatch('');
    setBoxNo('');
    setParentWhatsapp('');
  };

  const handleStartEdit = (s: StudentRecord) => {
    setEditingAdm(s.admissionNo);
    setAdmissionNo(s.admissionNo);
    setName(s.name);
    setClassBatch(s.classBatch);
    setBoxNo(s.boxNo);
    setParentWhatsapp(contactsMap[s.admissionNo] || '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSingleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSingle(true);
    try {
      await onSaveStudent(
        {
          admissionNo,
          name,
          classBatch,
          boxNo,
          parentWhatsapp,
        },
        editingAdm !== null
      );
      resetSingleForm();
    } finally {
      setSavingSingle(false);
    }
  };

  const handleDownloadSampleExcel = () => {
    downloadSampleExcelTemplate();
    onNotify('info', 'Excel Template Downloaded', 'Fill college_students_template.xlsx and upload it back.');
  };

  const handleClearExcelFile = () => {
    setExcelFileName(null);
    setExcelRows([]);
  };

  const handleExcelFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setParsingExcel(true);
    try {
      const rows = await parseExcelFileToStudents(file, sanitizeAdmissionNo);
      if (rows.length === 0) {
        onNotify(
          'error',
          'No valid student rows found',
          'Check that your Excel file has Admission No and Student Name columns.'
        );
        return;
      }
      setExcelFileName(file.name);
      setExcelRows(rows);
      setBulkText('');
      onNotify('success', `Loaded ${rows.length} students from ${file.name}`);
    } catch {
      onNotify(
        'error',
        'Could not read Excel file',
        'Please upload a valid .xlsx, .xls, or .csv spreadsheet.'
      );
    } finally {
      setParsingExcel(false);
    }
  };

  const handleBulkSubmit = async () => {
    if (parsedBulkRows.length === 0) return;
    setUploadingBulk(true);
    try {
      await onBulkUpload(parsedBulkRows);
      setBulkText('');
      setExcelFileName(null);
      setExcelRows([]);
    } finally {
      setUploadingBulk(false);
    }
  };

  const handlePinSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!PIN_REGEX.test(newPin.trim())) {
      onNotify('error', 'Invalid PIN format', 'PIN must be 4 to 8 numeric digits.');
      return;
    }
    setSavingPin(true);
    try {
      await onUpdatePin(newPin.trim());
      setNewPin('');
      setShowPin(false);
    } finally {
      setSavingPin(false);
    }
  };

  const handleScheduleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const startMin = timeInputToMinutes(startTimeStr);
    const endMin = timeInputToMinutes(endTimeStr);
    if (endMin <= startMin) {
      onNotify('error', 'Invalid Time Window', 'End time must be later than start time.');
      return;
    }
    setSavingSchedule(true);
    try {
      await onUpdateSchedule(startMin, endMin, collegeName);
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleEnableNotifications = async () => {
    const res = await requestNotificationPermission();
    if (res === 'granted') {
      onNotify('success', 'Ban Alarm Notifications Enabled', 'You will receive alerts if a banned phone is scanned.');
    } else if (res === 'unsupported') {
      onNotify('info', 'Browser Notifications Unavailable', 'On-screen siren audio and red alarm overlay remain active.');
    } else {
      onNotify('warning', 'Notifications Blocked', 'Enable notifications in browser settings for background popups.');
    }
  };

  const handleAddTeacherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffUid.trim() || !staffName.trim()) return;
    setSavingStaff(true);
    try {
      await onAddTeacher(staffUid.trim(), staffName.trim(), staffRole);
      setStaffUid('');
      setStaffName('');
    } finally {
      setSavingStaff(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Top 2-Column Forms: Single Student + Bulk Add */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Single Student Add & Edit */}
        <form
          onSubmit={handleSingleSubmit}
          className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {editingAdm
                  ? `Edit Student (${editingAdm})`
                  : 'Add Single Student / വിദ്യാർത്ഥിയെ ചേർക്കുക'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Parent WhatsApp numbers are stored in a restricted staff-only collection.
              </p>
            </div>
            {editingAdm && (
              <button
                type="button"
                onClick={resetSingleForm}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Admission No * / അഡ്മിഷൻ നമ്പർ
              </label>
              <input
                type="text"
                required
                disabled={editingAdm !== null}
                value={admissionNo}
                onChange={(e) => setAdmissionNo(e.target.value)}
                placeholder="e.g. ADM-2026-01"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-mono-tabular text-slate-900 disabled:bg-slate-100 focus:outline-none focus:border-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Student Name * / പേര്
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Class / Batch / ക്ലാസ്
              </label>
              <input
                type="text"
                value={classBatch}
                onChange={(e) => setClassBatch(e.target.value)}
                placeholder="e.g. BSc CS S4"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-teal-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Box / Slot No / ബോക്സ് നമ്പർ
              </label>
              <input
                type="text"
                value={boxNo}
                onChange={(e) => setBoxNo(e.target.value)}
                placeholder="e.g. B-14"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-mono-tabular text-slate-900 focus:outline-none focus:border-teal-600"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Parent WhatsApp Number / രക്ഷിതാവിന്റെ വാട്സ്ആപ്പ്
            </label>
            <input
              type="tel"
              value={parentWhatsapp}
              onChange={(e) => setParentWhatsapp(e.target.value)}
              placeholder="e.g. 919876543210"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-mono-tabular text-slate-900 focus:outline-none focus:border-teal-600"
            />
          </div>

          <button
            type="submit"
            disabled={savingSingle}
            className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {savingSingle
              ? 'Saving...'
              : editingAdm
                ? 'Update Student / പുതുക്കുക'
                : 'Save Student / ചേർക്കുക'}
          </button>
        </form>

        {/* Bulk Add Students via Excel (.xlsx / .xls) + Copy-Paste */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                Bulk Add Students (Excel) / എക്സൽ വഴി ചേർക്കുക
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Upload an Excel file (.xlsx / .xls) or paste rows directly from Excel / Google Sheets.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadSampleExcel}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-900 inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Excel Template (.xlsx)
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => void handleExcelFileChange(e)}
            className="hidden"
          />

          {/* Primary Excel Drop/Upload Area */}
          {!excelFileName ? (
            <button
              type="button"
              disabled={parsingExcel}
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-[96px] px-4 py-5 rounded-xl border-2 border-dashed border-slate-300 hover:border-teal-600 hover:bg-teal-50/30 flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
            >
              <Upload className="w-5 h-5 text-teal-700" />
              <span className="text-sm font-semibold text-slate-900">
                {parsingExcel
                  ? 'Reading Excel file...'
                  : 'Choose Excel File (.xlsx / .xls) / എക്സൽ ഫയൽ തിരഞ്ഞെടുക്കുക'}
              </span>
              <span className="text-xs text-slate-500">
                Columns: Admission No, Student Name, Class / Batch, Box No, Parent WhatsApp
              </span>
            </button>
          ) : (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="text-xs font-semibold text-slate-900 truncate">
                    {excelFileName}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleClearExcelFile}
                  className="text-xs font-semibold text-slate-600 hover:text-red-700 inline-flex items-center gap-1 shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  Remove
                </button>
              </div>

              <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-1.5 px-2.5 font-medium">Adm No</th>
                      <th className="py-1.5 px-2.5 font-medium">Name</th>
                      <th className="py-1.5 px-2.5 font-medium">Class</th>
                      <th className="py-1.5 px-2.5 font-medium">Box</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {excelRows.slice(0, 4).map((r) => (
                      <tr key={r.admissionNo}>
                        <td className="py-1.5 px-2.5 font-mono-tabular text-slate-800">
                          {r.admissionNo}
                        </td>
                        <td className="py-1.5 px-2.5 text-slate-900 font-medium">{r.name}</td>
                        <td className="py-1.5 px-2.5 text-slate-600">{r.classBatch || '—'}</td>
                        <td className="py-1.5 px-2.5 font-mono-tabular text-slate-700">
                          {r.boxNo || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {excelRows.length > 4 && (
                  <p className="text-[11px] text-slate-500 px-2.5 py-1.5 border-t border-slate-100">
                    + {excelRows.length - 4} more students ready to upload
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Optional Direct Paste from Excel / Sheets */}
          {!excelFileName && (
            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-slate-500">
                Or paste rows directly from Excel / Google Sheets:
              </label>
              <textarea
                rows={3}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={'ADM101\tStudent Name\tBSc S4\tB-01\t919876543210'}
                className="w-full p-3 rounded-xl border border-slate-200 text-xs font-mono-tabular text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-600"
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-semibold text-slate-700 font-mono-tabular">
              {parsedBulkRows.length} valid student{parsedBulkRows.length === 1 ? '' : 's'} ready
            </p>
            <button
              type="button"
              disabled={uploadingBulk || parsedBulkRows.length === 0}
              onClick={() => void handleBulkSubmit()}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap disabled:opacity-45"
            >
              {uploadingBulk ? 'Uploading...' : 'Upload All Students / എല്ലാം ചേർക്കുക'}
            </button>
          </div>
        </div>
      </div>

      {/* Device Lock & Student Registry */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-slate-600" />
              Students &amp; Device Locks ({students.length}) · ഡിവൈസ് ലോക്കുകൾ
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Reset a student&apos;s device lock if they switch phones or clear browser storage.
            </p>
          </div>
          <input
            type="text"
            value={deviceSearch}
            onChange={(e) => setDeviceSearch(e.target.value)}
            placeholder="Filter students or devices..."
            className="sm:w-64 min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs text-slate-900 focus:outline-none focus:border-teal-600"
          />
        </div>

        {filteredDevices.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No students registered yet. Add a student above or import via CSV.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredDevices.map((s) => {
              const isLocked = Boolean(s.boundDeviceId);
              return (
                <div
                  key={s.admissionNo}
                  className="p-4 sm:px-5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/50"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-sm font-bold text-slate-900">{s.name}</span>
                      <span className="text-xs font-mono-tabular text-slate-500">
                        {s.admissionNo} · Box {s.boxNo || '—'}
                        {s.classBatch ? ` · ${s.classBatch}` : ''}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 text-xs">
                      {isLocked ? (
                        <span className="text-teal-800 font-medium inline-flex items-center gap-1">
                          <Lock className="w-3.5 h-3.5" />
                          Locked:{' '}
                          <span className="font-mono-tabular">{maskDeviceId(s.boundDeviceId)}</span>
                          {s.boundDeviceOs ? ` · ${s.boundDeviceOs}` : ''}
                        </span>
                      ) : (
                        <span className="text-slate-500">Not Bound Yet · ഡിവൈസ് ബന്ധിപ്പിച്ചിട്ടില്ല</span>
                      )}
                      {contactsMap[s.admissionNo] && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-500 font-mono-tabular">
                            WA: {contactsMap[s.admissionNo]}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isLocked && (
                      <button
                        type="button"
                        onClick={() => onResetDevice(s)}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reset Device
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleStartEdit(s)}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteStudent(s)}
                      className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:border-red-300 hover:bg-red-50 text-slate-700 hover:text-red-700 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Admin Security Settings & College Schedule (Visible ONLY after PIN unlock) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* PIN Security Settings */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-slate-700" />
              Admin Security Settings · സുരക്ഷാ പിൻ ക്രമീകരണം
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Only visible inside the unlocked Teacher Portal. Never shared on public screens.
            </p>
          </div>

          <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div>
              <p className="text-xs text-slate-500">Current Portal PIN</p>
              <p className="text-lg font-bold font-mono-tabular tracking-widest text-slate-900 mt-0.5">
                {showPin ? currentPin : '•'.repeat(Math.max(4, currentPin.length))}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPin((v) => !v)}
              className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
            >
              {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              {showPin ? 'Hide' : 'Show'}
            </button>
          </div>

          <form onSubmit={handlePinSave} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                New Numeric PIN (4–8 digits) / പുതിയ പിൻ
              </label>
              <input
                type="password"
                inputMode="numeric"
                pattern="[0-9]{4,8}"
                maxLength={8}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="Enter 4–8 digits"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm font-mono-tabular tracking-widest text-slate-900 focus:outline-none focus:border-teal-600"
              />
            </div>
            <button
              type="submit"
              disabled={savingPin || newPin.length < 4}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold transition-colors disabled:opacity-45"
            >
              {savingPin ? 'Updating PIN...' : 'Update PIN / പിൻ മാറ്റുക'}
            </button>
          </form>

          {/* Alarm Audio & Browser Notifications Controls */}
          <div className="pt-4 border-t border-slate-100 space-y-2.5">
            <p className="text-xs font-semibold text-slate-700">
              Ban Alarm Sound &amp; Notifications / ബാൻ അലാറം പരിശോധന
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  playSingleBanAlarmBurst();
                  onNotify('info', 'Ban Alarm Siren Tested', 'Ensure device volume is turned up on the phone counter.');
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-red-200 bg-red-50 hover:bg-red-100 text-red-800 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Volume2 className="w-4 h-4" />
                Test Siren Audio
              </button>
              <button
                type="button"
                onClick={() => void handleEnableNotifications()}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Bell className="w-4 h-4" />
                Enable Alerts
              </button>
            </div>
          </div>
        </div>

        {/* Regular Phone Hours & Staff Access */}
        <div className="lg:col-span-6 space-y-6">
          <form
            onSubmit={handleScheduleSave}
            className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Shield className="w-4 h-4 text-teal-700" />
                Regular Phone Hours / സാധാരണ അനുവദിച്ച സമയം
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Default is 3:30 PM – 5:15 PM. Outside this window, only students with Teacher Special
                Permission can collect phones.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Institution Name / കോളേജ് പേര്
              </label>
              <input
                type="text"
                maxLength={120}
                value={collegeName}
                onChange={(e) => setCollegeName(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-teal-600"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Start Time (Default 15:30)
                </label>
                <input
                  type="time"
                  value={startTimeStr}
                  onChange={(e) => setStartTimeStr(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm font-mono-tabular text-slate-900 focus:outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  End Time (Default 17:15)
                </label>
                <input
                  type="time"
                  value={endTimeStr}
                  onChange={(e) => setEndTimeStr(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm font-mono-tabular text-slate-900 focus:outline-none focus:border-teal-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingSchedule}
              className="min-h-[44px] px-5 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold transition-colors disabled:opacity-50"
            >
              {savingSchedule ? 'Saving...' : 'Save College Schedule'}
            </button>
          </form>

          {isAdmin && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-slate-700" />
                  Authorized Teachers / അംഗീകൃത അധ്യാപകർ
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Add other teachers&apos; User IDs (shown on their Teacher Access screen) so they
                  can grant Special Permissions and issue Bans from their own phones.
                </p>
              </div>

              <form onSubmit={handleAddTeacherSubmit} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={staffUid}
                    onChange={(e) => setStaffUid(e.target.value)}
                    placeholder="Teacher User ID (UID)"
                    className="min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs font-mono-tabular text-slate-900"
                  />
                  <input
                    type="text"
                    required
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    placeholder="Teacher Name"
                    className="min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs text-slate-900"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={staffRole}
                    onChange={(e) => setStaffRole(e.target.value as 'teacher' | 'admin')}
                    className="min-h-[40px] px-3 rounded-xl border border-slate-200 text-xs text-slate-900 bg-white"
                  >
                    <option value="teacher">Teacher (Permissions, Bans, QR)</option>
                    <option value="admin">Admin (Full Control)</option>
                  </select>
                  <button
                    type="submit"
                    disabled={savingStaff}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    {savingStaff ? 'Adding...' : 'Authorize Teacher'}
                  </button>
                </div>
              </form>

              {teachers.length > 0 && (
                <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
                  {teachers.map((t) => (
                    <div key={t.uid} className="py-2 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {t.name} · <span className="text-teal-700">{t.role}</span>
                        </p>
                        <p className="font-mono-tabular text-slate-500 truncate">{t.uid}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveTeacher(t)}
                        className="text-red-600 hover:text-red-800 font-semibold whitespace-nowrap"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
