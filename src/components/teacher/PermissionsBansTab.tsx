import React, { useEffect, useMemo, useState } from 'react';
import { Ban, CalendarClock, ShieldAlert, UserCheck, XCircle } from 'lucide-react';
import { PhoneBan, SpecialPermission, StudentRecord } from '../../types/models';
import {
  formatShortDateTime,
  formatTimeOnly,
  getSavedTeacherName,
  saveTeacherName,
  toDateTimeLocalValue,
} from '../../utils/time';

interface PermissionsBansTabProps {
  students: StudentRecord[];
  permissions: SpecialPermission[];
  bans: PhoneBan[];
  nowMs: number;
  initialSubTab?: 'PERMISSIONS' | 'BANS';
  preselectedAdmissionNo?: string;
  onGrantPermission: (params: {
    student: StudentRecord;
    grantedBy: string;
    reason: string;
    validFrom: number;
    validUntil: number;
  }) => Promise<void>;
  onRevokePermission: (perm: SpecialPermission) => void;
  onIssueBan: (params: {
    student: StudentRecord;
    bannedBy: string;
    reason: string;
    bannedFrom: number;
    bannedUntil: number;
  }) => Promise<void>;
  onLiftBan: (ban: PhoneBan) => void;
}

export const PermissionsBansTab: React.FC<PermissionsBansTabProps> = ({
  students,
  permissions,
  bans,
  nowMs,
  initialSubTab = 'PERMISSIONS',
  preselectedAdmissionNo = '',
  onGrantPermission,
  onRevokePermission,
  onIssueBan,
  onLiftBan,
}) => {
  const [subTab, setSubTab] = useState<'PERMISSIONS' | 'BANS'>(initialSubTab);
  const [teacherName, setTeacherName] = useState(() => getSavedTeacherName());

  // Special Permission form state
  const [permStudentAdm, setPermStudentAdm] = useState(preselectedAdmissionNo);
  const [permReason, setPermReason] = useState('');
  const [permFrom, setPermFrom] = useState(() => toDateTimeLocalValue(Date.now()));
  const [permUntil, setPermUntil] = useState(() => toDateTimeLocalValue(Date.now() + 45 * 60 * 1000));
  const [permSubmitting, setPermSubmitting] = useState(false);

  // Ban form state
  const [banStudentAdm, setBanStudentAdm] = useState(preselectedAdmissionNo);
  const [banReason, setBanReason] = useState('');
  const [banFrom, setBanFrom] = useState(() => toDateTimeLocalValue(Date.now()));
  const [banUntil, setBanUntil] = useState(() =>
    toDateTimeLocalValue(Date.now() + 24 * 60 * 60 * 1000)
  );
  const [banSubmitting, setBanSubmitting] = useState(false);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    if (preselectedAdmissionNo) {
      setPermStudentAdm(preselectedAdmissionNo);
      setBanStudentAdm(preselectedAdmissionNo);
    }
  }, [preselectedAdmissionNo]);

  const handleTeacherNameChange = (val: string) => {
    setTeacherName(val);
    saveTeacherName(val);
  };

  const applyPermPreset = (minutes: number) => {
    const start = Date.now();
    setPermFrom(toDateTimeLocalValue(start));
    setPermUntil(toDateTimeLocalValue(start + minutes * 60 * 1000));
  };

  const applyBanPreset = (hours: number) => {
    const start = Date.now();
    setBanFrom(toDateTimeLocalValue(start));
    setBanUntil(toDateTimeLocalValue(start + hours * 60 * 60 * 1000));
  };

  const handleGrantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const student = students.find((s) => s.admissionNo === permStudentAdm);
    if (!student || !teacherName.trim() || !permReason.trim()) return;
    const validFrom = new Date(permFrom).getTime();
    const validUntil = new Date(permUntil).getTime();
    if (Number.isNaN(validFrom) || Number.isNaN(validUntil) || validUntil <= validFrom) return;

    setPermSubmitting(true);
    try {
      await onGrantPermission({
        student,
        grantedBy: teacherName.trim(),
        reason: permReason.trim(),
        validFrom,
        validUntil,
      });
      setPermReason('');
    } finally {
      setPermSubmitting(false);
    }
  };

  const handleBanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const student = students.find((s) => s.admissionNo === banStudentAdm);
    if (!student || !teacherName.trim() || !banReason.trim()) return;
    const bannedFrom = new Date(banFrom).getTime();
    const bannedUntil = new Date(banUntil).getTime();
    if (Number.isNaN(bannedFrom) || Number.isNaN(bannedUntil) || bannedUntil <= bannedFrom) return;

    setBanSubmitting(true);
    try {
      await onIssueBan({
        student,
        bannedBy: teacherName.trim(),
        reason: banReason.trim(),
        bannedFrom,
        bannedUntil,
      });
      setBanReason('');
    } finally {
      setBanSubmitting(false);
    }
  };

  const sortedStudents = useMemo(
    () => [...students].sort((a, b) => a.name.localeCompare(b.name)),
    [students]
  );

  const activePermCount = permissions.filter(
    (p) => p.status === 'ACTIVE' && nowMs >= p.validFrom && nowMs <= p.validUntil
  ).length;

  const activeBanCount = bans.filter(
    (b) => b.status === 'ACTIVE' && nowMs >= b.bannedFrom && nowMs <= b.bannedUntil
  ).length;

  return (
    <div className="space-y-6">
      {/* Approving Teacher Name Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Teacher Permission &amp; Ban Desk · സ്പെഷ്യൽ പെർമിഷൻ &amp; ഫോൺ ബാൻ
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Permissions recorded here appear immediately on the phone-handling teacher&apos;s live
            screen. Active bans strictly block OUT scans and trigger an urgent siren alarm.
          </p>
        </div>
        <div className="sm:w-64 shrink-0">
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Your Teacher Name / അധ്യാപകന്റെ പേര്
          </label>
          <input
            type="text"
            value={teacherName}
            onChange={(e) => handleTeacherNameChange(e.target.value)}
            placeholder="e.g. Prof. Abdul Rahman"
            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
          />
        </div>
      </div>

      {/* Sub-tab Switcher */}
      <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl max-w-md">
        <button
          type="button"
          onClick={() => setSubTab('PERMISSIONS')}
          className={`min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
            subTab === 'PERMISSIONS'
              ? 'bg-white text-teal-800 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <UserCheck className="w-4 h-4" />
          Special Permissions ({activePermCount})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('BANS')}
          className={`min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
            subTab === 'BANS'
              ? 'bg-white text-red-700 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Ban className="w-4 h-4" />
          Phone Bans ({activeBanCount})
        </button>
      </div>

      {subTab === 'PERMISSIONS' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Grant Special Permission Form */}
          <form
            onSubmit={handleGrantSubmit}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Grant Special Permission / സ്പെഷ്യൽ പെർമിഷൻ നൽകുക
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Approve a student for phone collection outside 3:30 PM – 5:15 PM.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Student / വിദ്യാർത്ഥി
              </label>
              <select
                required
                value={permStudentAdm}
                onChange={(e) => setPermStudentAdm(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              >
                <option value="">Select student...</option>
                {sortedStudents.map((s) => (
                  <option key={s.admissionNo} value={s.admissionNo}>
                    {s.name} ({s.admissionNo}) — Box {s.boxNo || '-'}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-slate-700">
                  Quick Time Presets / സമയം
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: '30 min', mins: 30 },
                  { label: '1 hour', mins: 60 },
                  { label: '2 hours', mins: 120 },
                  { label: '4 hours', mins: 240 },
                ].map((preset) => (
                  <button
                    key={preset.mins}
                    type="button"
                    onClick={() => applyPermPreset(preset.mins)}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-slate-100 hover:bg-teal-50 hover:text-teal-800 text-xs font-medium text-slate-700 transition-colors"
                  >
                    Now + {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Allowed From / തുടക്കം
                </label>
                <input
                  type="datetime-local"
                  required
                  value={permFrom}
                  onChange={(e) => setPermFrom(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs font-mono-tabular text-slate-900 focus:outline-none focus:border-teal-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Allowed Until / അവസാനം
                </label>
                <input
                  type="datetime-local"
                  required
                  value={permUntil}
                  onChange={(e) => setPermUntil(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs font-mono-tabular text-slate-900 focus:outline-none focus:border-teal-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reason / കാരണം
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={permReason}
                onChange={(e) => setPermReason(e.target.value)}
                placeholder="e.g. Parent call, Online exam, Project work"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-teal-600"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {['Parent Call', 'Project Work', 'Online Class/Exam', 'Medical Emergency'].map(
                  (quickReason) => (
                    <button
                      key={quickReason}
                      type="button"
                      onClick={() => setPermReason(quickReason)}
                      className="text-[11px] px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700"
                    >
                      {quickReason}
                    </button>
                  )
                )}
              </div>
            </div>

            {!teacherName.trim() && (
              <p className="text-xs text-amber-700">
                Enter your Teacher Name in the top bar before recording permission.
              </p>
            )}

            <button
              type="submit"
              disabled={permSubmitting || !teacherName.trim() || !permStudentAdm || !permReason.trim()}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors disabled:opacity-50"
            >
              {permSubmitting
                ? 'Saving Permission...'
                : 'Approve Special Permission / അനുമതി രേഖപ്പെടുത്തുക'}
            </button>
          </form>

          {/* Recorded Special Permissions List */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Recorded Permissions / നൽകിയ അനുമതികൾ
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Visible in real time to the phone-handling teacher and QR verifier.
                </p>
              </div>
              <CalendarClock className="w-5 h-5 text-slate-400" />
            </div>

            {permissions.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No special permissions recorded yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {permissions.map((perm) => {
                  const isActive =
                    perm.status === 'ACTIVE' && nowMs >= perm.validFrom && nowMs <= perm.validUntil;
                  const isUpcoming = perm.status === 'ACTIVE' && nowMs < perm.validFrom;
                  const isRevoked = perm.status === 'REVOKED';

                  const stateLabel = isRevoked
                    ? 'Revoked'
                    : isActive
                      ? 'Active Now · ഇപ്പോൾ സജീവം'
                      : isUpcoming
                        ? 'Upcoming'
                        : 'Expired';
                  const stateColor = isRevoked
                    ? 'text-slate-400'
                    : isActive
                      ? 'text-teal-700'
                      : isUpcoming
                        ? 'text-amber-700'
                        : 'text-slate-500';

                  return (
                    <div
                      key={perm.id}
                      className={`p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isActive ? 'bg-teal-50/35' : ''
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="text-sm font-bold text-slate-900">
                            {perm.studentName}
                          </span>
                          <span className={`text-xs font-semibold ${stateColor}`}>
                            {stateLabel}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">
                          <span className="font-mono-tabular">{perm.admissionNo}</span> · Box{' '}
                          {perm.boxNo || '—'} · Approved by{' '}
                          <strong className="text-slate-900">{perm.grantedBy}</strong>
                        </p>
                        <p className="text-xs text-slate-700">
                          <span className="font-mono-tabular font-medium">
                            {formatShortDateTime(perm.validFrom)} → {formatTimeOnly(perm.validUntil)}
                          </span>{' '}
                          · {perm.reason}
                        </p>
                      </div>

                      {perm.status === 'ACTIVE' && nowMs <= perm.validUntil && (
                        <button
                          type="button"
                          onClick={() => onRevokePermission(perm)}
                          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 hover:border-red-300 hover:bg-red-50 text-xs font-semibold text-slate-700 hover:text-red-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          Revoke
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Issue Phone Ban Form */}
          <form
            onSubmit={handleBanSubmit}
            className="lg:col-span-5 bg-white border border-red-200 rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold text-red-900 flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-red-600" />
                Issue Strict Phone Ban / ഫോൺ ബാൻ രേഖപ്പെടുത്തുക
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                Banned students cannot take their phone OUT during the ban period. Any OUT scan
                triggers a loud siren alarm on the teacher&apos;s screen.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Student / വിദ്യാർത്ഥി
              </label>
              <select
                required
                value={banStudentAdm}
                onChange={(e) => setBanStudentAdm(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-red-600"
              >
                <option value="">Select student...</option>
                {sortedStudents.map((s) => (
                  <option key={s.admissionNo} value={s.admissionNo}>
                    {s.name} ({s.admissionNo}) — Box {s.boxNo || '-'}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-700">
                Ban Duration Presets / ബാൻ കാലാവധി
              </label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: '24 Hours', hrs: 24 },
                  { label: '3 Days', hrs: 72 },
                  { label: '7 Days', hrs: 168 },
                  { label: '14 Days', hrs: 336 },
                ].map((preset) => (
                  <button
                    key={preset.hrs}
                    type="button"
                    onClick={() => applyBanPreset(preset.hrs)}
                    className="min-h-[34px] px-3 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-xs font-medium text-red-800 transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ban Starts / തുടക്കം
                </label>
                <input
                  type="datetime-local"
                  required
                  value={banFrom}
                  onChange={(e) => setBanFrom(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs font-mono-tabular text-slate-900 focus:outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ban Ends / അവസാനം
                </label>
                <input
                  type="datetime-local"
                  required
                  value={banUntil}
                  onChange={(e) => setBanUntil(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-xs font-mono-tabular text-slate-900 focus:outline-none focus:border-red-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Ban Reason / ബാൻ കാരണം
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
                placeholder="e.g. Late phone submission, Classroom phone usage"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm text-slate-900 focus:outline-none focus:border-red-600"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {[
                  'Used phone during class',
                  'Late deposit after 5:15 PM',
                  'Disciplinary restriction',
                ].map((quickReason) => (
                  <button
                    key={quickReason}
                    type="button"
                    onClick={() => setBanReason(quickReason)}
                    className="text-[11px] px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700"
                  >
                    {quickReason}
                  </button>
                ))}
              </div>
            </div>

            {!teacherName.trim() && (
              <p className="text-xs text-amber-700">
                Enter your Teacher Name in the top bar before issuing a ban.
              </p>
            )}

            <button
              type="submit"
              disabled={banSubmitting || !teacherName.trim() || !banStudentAdm || !banReason.trim()}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold transition-colors disabled:opacity-50"
            >
              {banSubmitting
                ? 'Activating Ban...'
                : 'Enforce Phone Ban / ഫോൺ ബാൻ നടപ്പിലാക്കുക'}
            </button>
          </form>

          {/* Active & Historical Bans List */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Phone Bans Registry / ഫോൺ ബാൻ പട്ടിക
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Active bans override regular hours and special permissions until lifted or expired.
                </p>
              </div>
              <Ban className="w-5 h-5 text-red-500" />
            </div>

            {bans.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No phone bans recorded.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {bans.map((ban) => {
                  const isActive =
                    ban.status === 'ACTIVE' && nowMs >= ban.bannedFrom && nowMs <= ban.bannedUntil;
                  const isLifted = ban.status === 'LIFTED';
                  const stateLabel = isLifted
                    ? 'Lifted Early'
                    : isActive
                      ? 'ACTIVE BAN · ബാൻ സജീവം'
                      : nowMs < ban.bannedFrom
                        ? 'Scheduled'
                        : 'Completed';
                  const stateColor = isLifted
                    ? 'text-slate-400'
                    : isActive
                      ? 'text-red-700'
                      : 'text-slate-500';

                  return (
                    <div
                      key={ban.id}
                      className={`p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        isActive ? 'bg-red-50/45' : ''
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-baseline gap-x-2">
                          <span className="text-sm font-bold text-slate-900">
                            {ban.studentName}
                          </span>
                          <span className={`text-xs font-bold ${stateColor}`}>{stateLabel}</span>
                        </div>
                        <p className="text-xs text-slate-600">
                          <span className="font-mono-tabular">{ban.admissionNo}</span> · Box{' '}
                          {ban.boxNo || '—'} · Banned by{' '}
                          <strong className="text-slate-900">{ban.bannedBy}</strong>
                        </p>
                        <p className="text-xs text-slate-700">
                          <span className="font-mono-tabular font-medium">
                            {formatShortDateTime(ban.bannedFrom)} →{' '}
                            {formatShortDateTime(ban.bannedUntil)}
                          </span>{' '}
                          · {ban.reason}
                        </p>
                      </div>

                      {ban.status === 'ACTIVE' && nowMs <= ban.bannedUntil && (
                        <button
                          type="button"
                          onClick={() => onLiftBan(ban)}
                          className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 hover:border-teal-300 hover:bg-teal-50 text-xs font-semibold text-slate-700 hover:text-teal-800 whitespace-nowrap shrink-0"
                        >
                          Lift Ban / ബാൻ നീക്കുക
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
