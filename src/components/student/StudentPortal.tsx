import React, { useCallback, useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  KeyRound,
  Lock,
  ShieldAlert,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import {
  DEFAULT_SCHEDULE,
  PhoneLog,
  PublicSchedule,
  StudentRecord,
} from '../../types/models';
import { bindStudentDevice, processStudentQrScan } from '../../services/firestoreService';
import {
  detectDeviceOs,
  formatMinutesTo12h,
  formatShortDateTime,
  formatTimeOnly,
  getOrCreateDeviceId,
  hasActiveSpecialPermission,
  isStudentCurrentlyBanned,
  isWithinRegularHours,
  maskDeviceId,
} from '../../utils/time';
import {
  playErrorBuzz,
  playSingleBanAlarmBurst,
  playSuccessChime,
} from '../../utils/audio';

const BOUND_ADM_KEY = 'campus_phone_bound_adm_v1';

interface StudentPortalProps {
  user: User;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, detail?: string) => void;
}

interface ScanFeedback {
  kind: 'SUCCESS' | 'ERROR' | 'BANNED';
  title: string;
  subtitle: string;
}

export const StudentPortal: React.FC<StudentPortalProps> = ({ user, onNotify }) => {
  const [deviceId] = useState(() => getOrCreateDeviceId());
  const [deviceOs] = useState(() => detectDeviceOs());

  const [boundAdmissionNo, setBoundAdmissionNo] = useState<string>(() => {
    try {
      return localStorage.getItem(BOUND_ADM_KEY) || '';
    } catch {
      return '';
    }
  });
  const [admInput, setAdmInput] = useState('');
  const [binding, setBinding] = useState(false);
  const [proxyAlert, setProxyAlert] = useState<string | null>(null);

  const [student, setStudent] = useState<StudentRecord | null>(null);
  const [schedule, setSchedule] = useState<PublicSchedule>({
    allowedStartMinutes: DEFAULT_SCHEDULE.allowedStartMinutes,
    allowedEndMinutes: DEFAULT_SCHEDULE.allowedEndMinutes,
    collegeName: DEFAULT_SCHEDULE.collegeName,
    updatedAt: null,
  });
  const [recentLogs, setRecentLogs] = useState<PhoneLog[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Scanner state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualToken, setManualToken] = useState('');
  const [processingScan, setProcessingScan] = useState(false);
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScannedRef = useRef<{ token: string; at: number }>({ token: '', at: 0 });
  const scannerRegionId = 'student-qr-reader-region';

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Listen to public college phone schedule (3:30 PM – 5:15 PM)
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'settings', 'public_schedule'),
      (snap) => {
        if (snap.exists()) {
          setSchedule(snap.data() as PublicSchedule);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, 'settings/public_schedule')
    );
    return unsub;
  }, []);

  // Listen to bound student record in real time (so bans/permissions update live!)
  useEffect(() => {
    if (!boundAdmissionNo) {
      setStudent(null);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'students', boundAdmissionNo),
      (snap) => {
        if (!snap.exists()) {
          setStudent(null);
          return;
        }
        const data = snap.data() as StudentRecord;
        // If teacher reset the student's device lock, return to binding screen
        if (!data.boundDeviceId || data.boundDeviceId !== deviceId || data.boundUid !== user.uid) {
          setStudent(null);
          setBoundAdmissionNo('');
          try {
            localStorage.removeItem(BOUND_ADM_KEY);
          } catch {
            // ignore
          }
          return;
        }
        setStudent(data);
      },
      (err) => handleFirestoreError(err, OperationType.GET, `students/${boundAdmissionNo}`)
    );
    return unsub;
  }, [boundAdmissionNo, deviceId, user.uid]);

  // Listen to student's own last 5 logs (strictly scoped by studentUid == user.uid)
  useEffect(() => {
    if (!boundAdmissionNo) {
      setRecentLogs([]);
      return;
    }
    const q = query(
      collection(db, 'logs'),
      where('studentUid', '==', user.uid),
      orderBy('createdAt', 'desc'),
      limit(5)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setRecentLogs(snap.docs.map((d) => d.data() as PhoneLog));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'logs')
    );
    return unsub;
  }, [boundAdmissionNo, user.uid]);

  const stopCamera = useCallback(async () => {
    const inst = scannerRef.current;
    if (inst) {
      try {
        if (inst.isScanning) {
          await inst.stop();
        }
        inst.clear();
      } catch {
        // ignore cleanup errors
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  const handleBindSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!admInput.trim()) return;
    setBinding(true);
    setProxyAlert(null);
    try {
      const res = await bindStudentDevice({
        rawAdmissionNo: admInput,
        deviceId,
        deviceOs,
        uid: user.uid,
      });
      if (res.ok) {
        playSuccessChime();
        setBoundAdmissionNo(res.student.admissionNo);
        setStudent(res.student);
        try {
          localStorage.setItem(BOUND_ADM_KEY, res.student.admissionNo);
        } catch {
          // ignore
        }
        onNotify('success', 'Device Verified & Locked', `Bound to ${res.student.name}`);
      } else if (res.code === 'NOT_FOUND') {
        playErrorBuzz();
        setProxyAlert(
          'Admission Number not found. Please check with your teacher. / അഡ്മിഷൻ നമ്പർ കണ്ടെത്താനായില്ല.'
        );
      } else if (res.code === 'PROXY_BLOCKED') {
        playErrorBuzz();
        setProxyAlert(
          `SECURITY ALERT: ${res.studentName} is already locked to another smartphone (${maskDeviceId(res.boundDeviceId)}). Proxy attempt logged! Ask your teacher to reset your device lock if you changed phones.`
        );
      }
    } finally {
      setBinding(false);
    }
  };

  const executeTokenScan = useCallback(
    async (rawToken: string) => {
      const token = rawToken.trim().toUpperCase();
      if (!token || !boundAdmissionNo || processingScan) return;

      // Debounce rapid duplicate frames from camera
      const now = Date.now();
      if (
        lastScannedRef.current.token === token &&
        now - lastScannedRef.current.at < 2500
      ) {
        return;
      }
      lastScannedRef.current = { token, at: now };

      setProcessingScan(true);
      try {
        const res = await processStudentQrScan({
          admissionNo: boundAdmissionNo,
          scannedToken: token,
          deviceId,
          uid: user.uid,
          schedule,
        });

        if (res.ok) {
          playSuccessChime();
          setFeedback({
            kind: 'SUCCESS',
            title:
              res.action === 'OUT'
                ? 'PHONE MARKED OUT / ഫോൺ എടുത്തു'
                : 'PHONE MARKED IN / ഫോൺ തിരിച്ചേൽപ്പിച്ചു',
            subtitle: `${res.studentName} · Box ${res.boxNo || '—'} · ${res.note}`,
          });
          setManualToken('');
          await stopCamera();
        } else if (res.code === 'BANNED') {
          playSingleBanAlarmBurst();
          setFeedback({
            kind: 'BANNED',
            title: 'PHONE BANNED — ACCESS DENIED / ഫോൺ ബാൻ ചെയ്തിരിക്കുന്നു!',
            subtitle: `Banned until ${formatShortDateTime(res.student.activeBanUntil)} by ${res.student.activeBanBy}. Reason: ${res.student.activeBanReason}. Teacher desk has been alerted with an alarm.`,
          });
          await stopCamera();
        } else if (res.code === 'OUTSIDE_HOURS') {
          playErrorBuzz();
          setFeedback({
            kind: 'ERROR',
            title: 'OUTSIDE ALLOWED HOURS / അനുവദിച്ച സമയമല്ല',
            subtitle: `Regular phone hours are ${res.windowLabel}. A Teacher Special Permission is required to take your phone OUT right now.`,
          });
        } else if (res.code === 'QR_INVALID') {
          playErrorBuzz();
          setFeedback({
            kind: 'ERROR',
            title: 'EXPIRED / ALREADY USED QR CODE',
            subtitle: `${res.message}. Please scan the fresh live QR code on the teacher's screen.`,
          });
        } else {
          playErrorBuzz();
          setFeedback({
            kind: 'ERROR',
            title: 'DEVICE VERIFICATION FAILED',
            subtitle: 'This device binding is no longer valid. Please contact your teacher.',
          });
        }
      } finally {
        setProcessingScan(false);
      }
    },
    [boundAdmissionNo, deviceId, processingScan, schedule, stopCamera, user.uid]
  );

  const startCamera = async () => {
    setCameraError(null);
    setFeedback(null);

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setCameraError(
        'Camera access requires HTTPS. Use the "Enter Token Manually" section below instead.'
      );
      setManualOpen(true);
      return;
    }

    try {
      setCameraActive(true);
      // Wait for DOM element to mount
      await new Promise((r) => window.setTimeout(r, 80));
      const qr = new Html5Qrcode(scannerRegionId);
      scannerRef.current = qr;
      await qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          void executeTokenScan(decodedText);
        },
        () => {
          // ignore frame-by-frame decode misses
        }
      );
    } catch (err) {
      await stopCamera();
      const msg = err instanceof Error ? err.message : String(err);
      setCameraError(
        msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('notallowed')
          ? 'Camera permission denied. Allow camera access in browser settings or use Manual Token entry below.'
          : 'Could not open rear camera on this device. Use Manual Token entry below.'
      );
      setManualOpen(true);
    }
  };

  // First-Time Device Binding Screen
  if (!boundAdmissionNo || !student) {
    return (
      <div className="max-w-lg mx-auto py-8 sm:py-12 px-4 space-y-5">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-teal-700 text-white flex items-center justify-center">
              <Smartphone className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">
              Student Device Verification
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              വിദ്യാർത്ഥി സ്കാനർ പോർട്ടൽ — Bind your smartphone once using your college Admission
              Number. Anti-proxy locking prevents another phone from scanning for you.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
            <span className="text-slate-500">This Device ID</span>
            <span className="font-mono-tabular font-semibold text-slate-900">
              {deviceId} · {deviceOs}
            </span>
          </div>

          {proxyAlert && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-start gap-3 text-red-900">
              <ShieldAlert className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
              <p className="text-xs sm:text-sm font-medium leading-relaxed">{proxyAlert}</p>
            </div>
          )}

          <form onSubmit={handleBindSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="student-adm-input"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Admission Number / അഡ്മിഷൻ നമ്പർ
              </label>
              <input
                id="student-adm-input"
                type="text"
                required
                value={admInput}
                onChange={(e) => setAdmInput(e.target.value)}
                placeholder="e.g. ADM-2026-01"
                className="w-full min-h-[48px] px-4 rounded-xl border border-slate-200 text-sm font-mono-tabular uppercase text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
              />
            </div>

            <button
              type="submit"
              disabled={binding || !admInput.trim()}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              <Lock className="w-4 h-4" />
              {binding ? 'Verifying...' : 'Verify & Lock My Device / പരിശോധിക്കുക'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Verified Student Dashboard
  const banned = isStudentCurrentlyBanned(student, nowMs);
  const permitted = hasActiveSpecialPermission(student, nowMs) && !banned;
  const inRegularHours = isWithinRegularHours(
    nowMs,
    schedule.allowedStartMinutes,
    schedule.allowedEndMinutes
  );

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Live Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-2xl border p-4 sm:p-5 flex items-start gap-3 ${
            feedback.kind === 'SUCCESS'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-red-50 border-red-300 text-red-950'
          }`}
          role="alert"
        >
          {feedback.kind === 'SUCCESS' ? (
            <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <ShieldAlert className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <p className="text-sm sm:text-base font-bold">{feedback.title}</p>
            <p className="text-xs sm:text-sm opacity-90 leading-relaxed">{feedback.subtitle}</p>
          </div>
        </div>
      )}

      {/* 2-Column Responsive Grid on Desktop, Clean Stack on Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Profile + Eligibility Status */}
        <div className="lg:col-span-5 space-y-5">
          {/* Student Profile Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs text-slate-500">Verified Student · പരിശോധിച്ച വിദ്യാർത്ഥി</p>
                <h2 className="text-xl font-bold text-slate-900 mt-0.5">{student.name}</h2>
                <p className="text-xs text-slate-600 mt-1">
                  <span className="font-mono-tabular font-semibold">{student.admissionNo}</span>
                  {student.classBatch ? ` · ${student.classBatch}` : ''} · Box{' '}
                  <strong className="font-mono-tabular text-slate-900">
                    {student.boxNo || '—'}
                  </strong>
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-xs text-slate-500">Phone Status</p>
                <p
                  className={`text-lg font-bold mt-0.5 ${
                    student.status === 'OUT' ? 'text-amber-700' : 'text-emerald-700'
                  }`}
                >
                  {student.status === 'OUT' ? 'OUT / പുറത്ത്' : 'IN / ഉള്ളിൽ'}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-teal-700" />
                Locked Device
              </span>
              <span className="font-mono-tabular text-slate-700">
                {maskDeviceId(student.boundDeviceId)}
              </span>
            </div>
          </div>

          {/* Eligibility / Ban / Special Permission Card */}
          {banned ? (
            <div className="bg-red-50 border border-red-300 rounded-2xl p-5 space-y-2">
              <div className="flex items-center gap-2 text-red-800">
                <ShieldAlert className="w-5 h-5 shrink-0" />
                <h3 className="text-sm font-bold">
                  Phone Banned — Cannot Take OUT / ഫോൺ ബാൻ സജീവം
                </h3>
              </div>
              <p className="text-xs text-red-900 leading-relaxed">
                Your phone is banned until{' '}
                <strong className="font-mono-tabular">
                  {formatShortDateTime(student.activeBanUntil)}
                </strong>{' '}
                by <strong>{student.activeBanBy}</strong>. Reason: {student.activeBanReason}.
                Attempting to take it OUT will trigger an alarm on the teacher&apos;s desk.
              </p>
            </div>
          ) : permitted ? (
            <div className="bg-teal-50 border border-teal-200 rounded-2xl p-5 space-y-2">
              <div className="flex items-center gap-2 text-teal-900">
                <UserCheck className="w-5 h-5 shrink-0 text-teal-700" />
                <h3 className="text-sm font-bold">
                  Special Permission Active / സ്പെഷ്യൽ പെർമിഷൻ സജീവം
                </h3>
              </div>
              <p className="text-xs text-teal-900 leading-relaxed">
                Approved by <strong>{student.activePermBy}</strong> until{' '}
                <strong className="font-mono-tabular">
                  {formatTimeOnly(student.activePermUntil)}
                </strong>{' '}
                ({student.activePermReason}). You may scan the teacher&apos;s QR code to collect
                your phone.
              </p>
            </div>
          ) : (
            <div
              className={`rounded-2xl border p-5 space-y-1.5 ${
                inRegularHours
                  ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                  : 'bg-amber-50/70 border-amber-200 text-amber-950'
              }`}
            >
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 shrink-0" />
                <h3 className="text-sm font-bold">
                  {inRegularHours
                    ? 'Regular Phone Window Open'
                    : 'Outside Regular Phone Hours'}
                </h3>
              </div>
              <p className="text-xs leading-relaxed opacity-90">
                Standard hours:{' '}
                <strong className="font-mono-tabular">
                  {formatMinutesTo12h(schedule.allowedStartMinutes)} –{' '}
                  {formatMinutesTo12h(schedule.allowedEndMinutes)}
                </strong>
                .{' '}
                {inRegularHours
                  ? 'You can scan the live QR code now.'
                  : 'Phone returns (IN) are always allowed. Taking a phone OUT right now requires a Teacher Special Permission.'}
              </p>
            </div>
          )}

          {/* Student Recent History (Last 5 entries) */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              My Recent History (Last 5) · എന്റെ അവസാന 5 രേഖകൾ
            </h3>
            {recentLogs.length === 0 ? (
              <p className="text-xs text-slate-500">No scans recorded for your device yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 border-t border-slate-100">
                {recentLogs.map((log) => (
                  <div key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-slate-800">{log.note}</p>
                      <p className="text-[11px] font-mono-tabular text-slate-400 mt-0.5">
                        {log.createdAt ? formatShortDateTime(log.createdAt.toMillis()) : 'Just now'}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-bold shrink-0 ${
                        log.action === 'IN'
                          ? 'text-emerald-700'
                          : log.action === 'OUT'
                            ? 'text-amber-700'
                            : 'text-red-700'
                      }`}
                    >
                      {log.action}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: QR Camera Scanner + Manual Fallback */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Scan Teacher&apos;s Live QR Code / QR കോഡ് സ്കാൻ ചെയ്യുക
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Point your rear camera at the dynamic QR displayed on the teacher&apos;s desk.
            </p>
          </div>

          {/* Camera Viewport */}
          <div className="rounded-2xl overflow-hidden border border-slate-200 bg-slate-950 min-h-[260px] flex flex-col items-center justify-center relative">
            <div id={scannerRegionId} className="w-full" />
            {!cameraActive && (
              <div className="p-8 text-center text-slate-300 space-y-3">
                <Camera className="w-10 h-10 mx-auto text-slate-400" />
                <p className="text-sm font-medium text-white">Camera Ready</p>
                <p className="text-xs text-slate-400 max-w-xs mx-auto">
                  Tap Start Scanner below to scan the live rotating QR code.
                </p>
              </div>
            )}
          </div>

          {cameraError && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              {cameraError}
            </div>
          )}

          {/* Start / Stop Camera Button */}
          <button
            type="button"
            disabled={processingScan}
            onClick={() => (cameraActive ? void stopCamera() : void startCamera())}
            className={`w-full min-h-[48px] px-4 py-3 rounded-xl font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors ${
              cameraActive
                ? 'bg-slate-900 hover:bg-slate-800 text-white'
                : 'bg-teal-700 hover:bg-teal-800 text-white'
            }`}
          >
            {cameraActive ? (
              <>
                <CameraOff className="w-4 h-4" />
                Stop Camera Scanner / ക്യാമറ നിർത്തുക
              </>
            ) : (
              <>
                <Camera className="w-4 h-4" />
                Start QR Camera Scanner / സ്കാനർ തുറക്കുക
              </>
            )}
          </button>

          {/* Collapsible Manual Token Fallback */}
          <div className="border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setManualOpen((o) => !o)}
              className="w-full flex items-center justify-between text-xs font-semibold text-slate-700 hover:text-slate-900 py-1"
            >
              <span className="inline-flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-slate-500" />
                Enter Token Manually (Fallback) / ടോക്കൺ നേരിട്ട് നൽകുക
              </span>
              {manualOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {manualOpen && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void executeTokenScan(manualToken);
                }}
                className="mt-3 flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  type="text"
                  required
                  value={manualToken}
                  onChange={(e) => setManualToken(e.target.value.toUpperCase())}
                  placeholder="QR-XXXX-XXXX"
                  className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono-tabular uppercase tracking-wider text-slate-900 focus:outline-none focus:border-teal-600"
                />
                <button
                  type="submit"
                  disabled={processingScan || !manualToken.trim()}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold whitespace-nowrap disabled:opacity-50"
                >
                  {processingScan ? 'Checking...' : 'Submit Token'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
