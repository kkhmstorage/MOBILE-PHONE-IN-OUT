import React, { useEffect, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  CheckCircle2,
  Clock,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  ActiveQrRecord,
  PhoneLog,
  PublicSchedule,
  QrMode,
  StudentRecord,
} from '../../types/models';
import {
  formatMinutesTo12h,
  formatShortDateTime,
  formatTimeOnly,
  hasActiveSpecialPermission,
  isStudentCurrentlyBanned,
  isWithinRegularHours,
} from '../../utils/time';
import { playSuccessChime } from '../../utils/audio';

interface LiveQrTabProps {
  activeQr: ActiveQrRecord | null;
  schedule: PublicSchedule;
  students: StudentRecord[];
  recentLogs: PhoneLog[];
  nowMs: number;
  onRotateQr: (mode: QrMode) => Promise<void>;
  onTogglePause: (paused: boolean) => Promise<void>;
  onChangeMode: (mode: QrMode) => Promise<void>;
  onOpenPermissionsTab: () => void;
}

interface ScanBanner {
  studentName: string;
  admissionNo: string;
  boxNo: string;
  action: 'IN' | 'OUT';
  note: string;
}

export const LiveQrTab: React.FC<LiveQrTabProps> = ({
  activeQr,
  schedule,
  students,
  recentLogs,
  nowMs,
  onRotateQr,
  onTogglePause,
  onChangeMode,
  onOpenPermissionsTab,
}) => {
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<ScanBanner | null>(null);
  const lastHandledTokenRef = useRef<string>('');
  const rotateTimerRef = useRef<number | null>(null);

  // Instant Auto-Rotation within 700ms when status becomes USED
  useEffect(() => {
    if (!activeQr) return;
    if (activeQr.status === 'USED' && activeQr.token !== lastHandledTokenRef.current) {
      lastHandledTokenRef.current = activeQr.token;
      playSuccessChime();
      setBanner({
        studentName: activeQr.usedByName || activeQr.usedByAdmissionNo,
        admissionNo: activeQr.usedByAdmissionNo,
        boxNo: activeQr.usedByBoxNo || '—',
        action: activeQr.usedAction === 'OUT' ? 'OUT' : 'IN',
        note: activeQr.usedNote || '',
      });

      if (rotateTimerRef.current) {
        window.clearTimeout(rotateTimerRef.current);
      }
      rotateTimerRef.current = window.setTimeout(() => {
        void onRotateQr(activeQr.mode);
      }, 650);
    }
  }, [activeQr, onRotateQr]);

  // Clear banner after 5.5s
  useEffect(() => {
    if (!banner) return;
    const t = window.setTimeout(() => setBanner(null), 5500);
    return () => window.clearTimeout(t);
  }, [banner]);

  useEffect(() => {
    return () => {
      if (rotateTimerRef.current) window.clearTimeout(rotateTimerRef.current);
    };
  }, []);

  // Auto-generate initial QR if none exists
  useEffect(() => {
    if (activeQr === null && !busy) {
      // handled gracefully by teacher clicking Start or auto-init in parent
    }
  }, [activeQr, busy]);

  const inRegularHours = isWithinRegularHours(
    nowMs,
    schedule.allowedStartMinutes,
    schedule.allowedEndMinutes
  );

  const activePermittedStudents = students.filter(
    (s) => hasActiveSpecialPermission(s, nowMs) && !isStudentCurrentlyBanned(s, nowMs)
  );
  const activeBannedStudents = students.filter((s) => isStudentCurrentlyBanned(s, nowMs));

  const secondsLeft = activeQr
    ? Math.max(0, Math.floor((activeQr.expiresAt - nowMs) / 1000))
    : 0;
  const minsPart = Math.floor(secondsLeft / 60);
  const secsPart = secondsLeft % 60;
  const isExpired = activeQr ? activeQr.status === 'ACTIVE' && secondsLeft === 0 : false;

  const handleManualRefresh = async () => {
    setBusy(true);
    try {
      await onRotateQr(activeQr?.mode || 'AUTO');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePause = async () => {
    if (!activeQr) return;
    setBusy(true);
    try {
      await onTogglePause(activeQr.status !== 'PAUSED');
    } finally {
      setBusy(false);
    }
  };

  const handleModeSelect = async (mode: QrMode) => {
    setBusy(true);
    try {
      if (!activeQr) {
        await onRotateQr(mode);
      } else {
        await onChangeMode(mode);
      }
    } finally {
      setBusy(false);
    }
  };

  const currentMode = activeQr?.mode || 'AUTO';
  const lastFiveScans = recentLogs.slice(0, 5);

  return (
    <div className="space-y-6">
      {/* Scan Success Pop-up Banner */}
      {banner && (
        <div
          className={`rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            banner.action === 'OUT'
              ? 'bg-amber-50 border-amber-200 text-amber-950'
              : 'bg-emerald-50 border-emerald-200 text-emerald-950'
          }`}
          role="status"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2
              className={`w-6 h-6 shrink-0 mt-0.5 ${
                banner.action === 'OUT' ? 'text-amber-600' : 'text-emerald-600'
              }`}
            />
            <div>
              <p className="text-base font-bold">
                {banner.studentName}{' '}
                <span className="font-mono-tabular font-semibold">({banner.admissionNo})</span> —
                Marked {banner.action === 'OUT' ? 'OUT / പുറത്ത്' : 'IN / ഉള്ളിൽ'}
              </p>
              <p className="text-xs sm:text-sm opacity-90 mt-0.5">
                Box {banner.boxNo} {banner.note ? `· ${banner.note}` : ''}
              </p>
            </div>
          </div>
          <span className="text-xs font-semibold font-mono-tabular whitespace-nowrap">
            Auto-rotating QR...
          </span>
        </div>
      )}

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Live One-Time Dynamic QR Panel */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                Live One-Time Dynamic QR / തത്സമയ QR കോഡ്
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Single-use token rotates automatically within 700ms after every valid scan.
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs text-slate-500">Token Expiry</p>
              <p className="text-sm font-semibold font-mono-tabular text-slate-900">
                {activeQr?.status === 'PAUSED'
                  ? 'Paused'
                  : isExpired
                    ? 'Expired'
                    : `${minsPart}:${secsPart.toString().padStart(2, '0')}`}
              </p>
            </div>
          </div>

          {/* Mode Segmented Control */}
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
            {(
              [
                { id: 'AUTO', label: 'Auto Toggle', ml: 'ഓട്ടോ' },
                { id: 'FORCE_IN', label: 'Force IN', ml: 'ഉള്ളിൽ (IN)' },
                { id: 'FORCE_OUT', label: 'Force OUT', ml: 'പുറത്ത് (OUT)' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={busy}
                onClick={() => void handleModeSelect(m.id)}
                className={`min-h-[44px] px-2 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                  currentMode === m.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{m.label}</span>
                <span className="hidden sm:inline text-[11px] font-normal text-slate-500 ml-1">
                  · {m.ml}
                </span>
              </button>
            ))}
          </div>

          {/* QR Frame */}
          <div className="flex flex-col items-center justify-center py-4">
            <div className="relative p-5 sm:p-6 bg-white border border-slate-200 rounded-2xl">
              {activeQr ? (
                <QRCodeSVG
                  value={activeQr.token}
                  size={232}
                  level="M"
                  includeMargin={false}
                  fgColor="#0f172a"
                  bgColor="#ffffff"
                />
              ) : (
                <div className="w-[232px] h-[232px] flex items-center justify-center bg-slate-50 rounded-xl text-sm text-slate-500">
                  Initializing QR...
                </div>
              )}

              {activeQr?.status === 'PAUSED' && (
                <div className="absolute inset-0 rounded-2xl bg-slate-900/80 backdrop-blur-xs flex flex-col items-center justify-center text-white p-4 text-center">
                  <Pause className="w-8 h-8 mb-2" />
                  <p className="text-base font-bold">Scanning Paused</p>
                  <p className="text-xs text-slate-300 mt-1">സ്കാനിംഗ് താൽക്കാലികമായി നിർത്തി</p>
                </div>
              )}

              {isExpired && (
                <div className="absolute inset-0 rounded-2xl bg-amber-950/85 backdrop-blur-xs flex flex-col items-center justify-center text-white p-4 text-center">
                  <RefreshCw className="w-8 h-8 mb-2" />
                  <p className="text-base font-bold">QR Expired</p>
                  <button
                    type="button"
                    onClick={() => void handleManualRefresh()}
                    className="mt-3 px-4 py-2 rounded-lg bg-white text-slate-900 text-xs font-semibold"
                  >
                    Generate New QR
                  </button>
                </div>
              )}
            </div>

            {activeQr && (
              <div className="mt-4 text-center">
                <p className="text-xs text-slate-500">Manual Fallback Token / ടോക്കൺ</p>
                <p className="text-lg font-bold font-mono-tabular tracking-wider text-slate-900 mt-0.5">
                  {activeQr.token}
                </p>
              </div>
            )}
          </div>

          {/* Primary QR Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              disabled={busy || !activeQr}
              onClick={() => void handleTogglePause()}
              className={`min-h-[48px] px-4 py-2.5 rounded-xl font-semibold text-sm inline-flex items-center justify-center gap-2 border transition-colors whitespace-nowrap ${
                activeQr?.status === 'PAUSED'
                  ? 'bg-teal-700 hover:bg-teal-800 text-white border-teal-700'
                  : 'bg-white hover:bg-slate-50 text-slate-800 border-slate-300'
              }`}
            >
              {activeQr?.status === 'PAUSED' ? (
                <>
                  <Play className="w-4 h-4" />
                  Resume QR / പുനരാരംഭിക്കുക
                </>
              ) : (
                <>
                  <Pause className="w-4 h-4" />
                  Pause QR / നിർത്തിവെക്കുക
                </>
              )}
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleManualRefresh()}
              className="min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
              Refresh QR / പുതിയ QR
            </button>
          </div>
        </div>

        {/* Right: Phone Hours, Live Teacher Special Permissions & Recent Scans */}
        <div className="lg:col-span-5 space-y-6">
          {/* Allowed Phone Window Status */}
          <div
            className={`rounded-2xl border p-5 space-y-2 ${
              inRegularHours
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-amber-50/70 border-amber-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock
                  className={`w-5 h-5 ${inRegularHours ? 'text-emerald-700' : 'text-amber-700'}`}
                />
                <h3 className="text-sm font-bold text-slate-900">
                  {inRegularHours
                    ? 'Regular Phone Window Open'
                    : 'Outside Regular Phone Hours'}
                </h3>
              </div>
              <span className="text-xs font-semibold font-mono-tabular text-slate-700">
                {formatTimeOnly(nowMs)}
              </span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              Standard Hours / അനുവദിച്ച സമയം:{' '}
              <strong className="font-mono-tabular">
                {formatMinutesTo12h(schedule.allowedStartMinutes)} –{' '}
                {formatMinutesTo12h(schedule.allowedEndMinutes)}
              </strong>
              .{' '}
              {inRegularHours
                ? 'Non-banned students may scan OUT.'
                : 'Only students with Teacher Special Permission may take phones OUT. Returns (IN) are always open.'}
            </p>
          </div>

          {/* Active Teacher Special Permissions Right Now */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-teal-700" />
                  Active Special Permissions ({activePermittedStudents.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ഇപ്പോൾ അധ്യാപകരുടെ സ്പെഷ്യൽ അനുമതിയുള്ള വിദ്യാർത്ഥികൾ
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenPermissionsTab}
                className="text-xs font-semibold text-teal-700 hover:text-teal-900 whitespace-nowrap"
              >
                Manage →
              </button>
            </div>

            {activePermittedStudents.length === 0 ? (
              <p className="text-xs text-slate-500 py-3 border-t border-slate-100">
                No active special permissions at this moment. Teachers can record approvals in the
                Permissions &amp; Bans tab.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 border-t border-slate-100">
                {activePermittedStudents.map((s) => (
                  <div key={s.admissionNo} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {s.name}{' '}
                        <span className="font-mono-tabular text-xs font-normal text-slate-500">
                          · Box {s.boxNo || '—'}
                        </span>
                      </p>
                      <span className="text-xs font-semibold font-mono-tabular text-teal-800 whitespace-nowrap">
                        Until {formatTimeOnly(s.activePermUntil)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600">
                      Approved by <strong className="text-slate-900">{s.activePermBy}</strong> ·{' '}
                      {s.activePermReason}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Active Bans Watchlist */}
          {activeBannedStudents.length > 0 && (
            <div className="bg-red-50/70 border border-red-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-red-900 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-red-600" />
                  Active Phone Bans ({activeBannedStudents.length}) · ഫോൺ ബാൻ
                </h3>
                <button
                  type="button"
                  onClick={onOpenPermissionsTab}
                  className="text-xs font-semibold text-red-700 hover:text-red-900 whitespace-nowrap"
                >
                  View all →
                </button>
              </div>
              <div className="divide-y divide-red-200/60">
                {activeBannedStudents.slice(0, 4).map((s) => (
                  <div key={s.admissionNo} className="py-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-red-950">
                        {s.name} ({s.admissionNo}) · Box {s.boxNo || '—'}
                      </span>
                      <span className="font-mono-tabular text-red-700 whitespace-nowrap">
                        Until {formatShortDateTime(s.activeBanUntil)}
                      </span>
                    </div>
                    <p className="text-red-800/90 mt-0.5">
                      {s.activeBanReason} · By {s.activeBanBy}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recent Scans (Last 5) */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-slate-600" />
                Recent Scans (Last 5) · അവസാന 5 സ്കാനുകൾ
              </h3>
            </div>
            {lastFiveScans.length === 0 ? (
              <p className="text-xs text-slate-500 py-2">No scans recorded yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 border-t border-slate-100">
                {lastFiveScans.map((log) => {
                  const actionColor =
                    log.action === 'IN'
                      ? 'text-emerald-700'
                      : log.action === 'OUT'
                        ? 'text-amber-700'
                        : 'text-red-700';
                  return (
                    <div key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {log.studentName || log.admissionNo}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          <span className="font-mono-tabular">{log.admissionNo}</span>
                          {log.boxNo ? ` · Box ${log.boxNo}` : ''} · {log.note}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className={`text-xs font-bold ${actionColor}`}>{log.action}</p>
                        <p className="text-[11px] font-mono-tabular text-slate-400">
                          {log.createdAt ? formatTimeOnly(log.createdAt.toMillis()) : 'Now'}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
