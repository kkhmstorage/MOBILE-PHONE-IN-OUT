import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import {
  ClipboardList,
  Copy,
  KeyRound,
  LayoutDashboard,
  Lock,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import {
  ActiveQrRecord,
  BanAlert,
  DEFAULT_SCHEDULE,
  PhoneBan,
  PhoneLog,
  PublicSchedule,
  QrMode,
  SpecialPermission,
  StudentContact,
  StudentRecord,
  TeacherRole,
} from '../../types/models';
import {
  acknowledgeBanAlert,
  addAuthorizedTeacher,
  bulkUploadStudents,
  deleteStudentRecord,
  ensureAdminConfig,
  ensurePublicSchedule,
  grantSpecialPermission,
  issuePhoneBan,
  liftPhoneBan,
  manualToggleStudentPhone,
  removeAuthorizedTeacher,
  resetStudentDeviceLock,
  revokeSpecialPermission,
  rotateActiveQr,
  setQrMode,
  setQrPaused,
  updateAdminPin,
  updatePublicSchedule,
  upsertStudent,
} from '../../services/firestoreService';
import {
  ParsedBulkStudent,
  getSavedTeacherName,
  hasActiveSpecialPermission,
  isStudentCurrentlyBanned,
} from '../../utils/time';
import { playErrorBuzz, playSuccessChime } from '../../utils/audio';
import { ConfirmModal } from '../ConfirmModal';
import { BanAlarmOverlay } from './BanAlarmOverlay';
import { LiveQrTab } from './LiveQrTab';
import { StatusDashboardTab } from './StatusDashboardTab';
import { PermissionsBansTab } from './PermissionsBansTab';
import { StudentsDevicesTab } from './StudentsDevicesTab';
import { LogsSecurityTab } from './LogsSecurityTab';

type TeacherTab = 'QR' | 'STATUS' | 'PERMISSIONS' | 'DEVICES' | 'LOGS';

interface TeacherPortalProps {
  user: User;
  isAdmin: boolean;
  isAuthorizedStaff: boolean;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', title: string, detail?: string) => void;
  onSwitchToStudent: () => void;
}

const PIN_SESSION_KEY = 'campus_phone_pin_unlocked_v1';

export const TeacherPortal: React.FC<TeacherPortalProps> = ({
  user,
  isAdmin,
  isAuthorizedStaff,
  onNotify,
  onSwitchToStudent,
}) => {
  const [pinLoaded, setPinLoaded] = useState(false);
  const [storedPin, setStoredPin] = useState('');
  const [unlocked, setUnlocked] = useState(() => {
    try {
      return sessionStorage.getItem(PIN_SESSION_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  const [activeTab, setActiveTab] = useState<TeacherTab>('QR');
  const [permSubTab, setPermSubTab] = useState<'PERMISSIONS' | 'BANS'>('PERMISSIONS');
  const [preselectedAdm, setPreselectedAdm] = useState('');

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [schedule, setSchedule] = useState<PublicSchedule>({
    allowedStartMinutes: DEFAULT_SCHEDULE.allowedStartMinutes,
    allowedEndMinutes: DEFAULT_SCHEDULE.allowedEndMinutes,
    collegeName: DEFAULT_SCHEDULE.collegeName,
    updatedAt: null,
  });

  const [activeQr, setActiveQr] = useState<ActiveQrRecord | null>(null);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [contactsMap, setContactsMap] = useState<Record<string, string>>({});
  const [permissions, setPermissions] = useState<SpecialPermission[]>([]);
  const [bans, setBans] = useState<PhoneBan[]>([]);
  const [logs, setLogs] = useState<PhoneLog[]>([]);
  const [banAlerts, setBanAlerts] = useState<BanAlert[]>([]);
  const [teachers, setTeachers] = useState<TeacherRole[]>([]);

  const [busyToggleAdm, setBusyToggleAdm] = useState<string | null>(null);
  const [acknowledgingAlert, setAcknowledgingAlert] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    confirmLabel: string;
    danger?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [confirmLoading, setConfirmLoading] = useState(false);

  // Live 1-second clock tick for countdowns & real-time window checks
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Load config PIN & public schedule once authorized
  useEffect(() => {
    if (!isAuthorizedStaff) return;
    let active = true;
    void (async () => {
      try {
        const [cfg, sched] = await Promise.all([
          ensureAdminConfig(user.uid),
          ensurePublicSchedule(),
        ]);
        if (!active) return;
        setStoredPin(cfg.adminPin);
        setSchedule(sched);
        setPinLoaded(true);
      } catch (err) {
        console.error(err);
      }
    })();
    return () => {
      active = false;
    };
  }, [isAuthorizedStaff, user.uid]);

  // Attach real-time Firestore listeners ONLY after PIN unlock & staff authorization
  useEffect(() => {
    if (!isAuthorizedStaff || !unlocked) return;

    const unsubs: (() => void)[] = [];

    // 1. Live settings/config (PIN)
    unsubs.push(
      onSnapshot(
        doc(db, 'settings', 'config'),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data() as { adminPin?: string };
            if (d.adminPin) setStoredPin(d.adminPin);
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'settings/config')
      )
    );

    // 2. Live settings/public_schedule
    unsubs.push(
      onSnapshot(
        doc(db, 'settings', 'public_schedule'),
        (snap) => {
          if (snap.exists()) {
            setSchedule(snap.data() as PublicSchedule);
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'settings/public_schedule')
      )
    );

    // 3. Live active_qr/current
    unsubs.push(
      onSnapshot(
        doc(db, 'active_qr', 'current'),
        (snap) => {
          if (snap.exists()) {
            setActiveQr(snap.data() as ActiveQrRecord);
          } else {
            setActiveQr(null);
            void rotateActiveQr('AUTO');
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'active_qr/current')
      )
    );

    // 4. Students roster
    unsubs.push(
      onSnapshot(
        query(collection(db, 'students'), orderBy('name', 'asc'), limit(500)),
        (snap) => {
          setStudents(snap.docs.map((d) => d.data() as StudentRecord));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'students')
      )
    );

    // 5. PII-isolated Student Contacts
    unsubs.push(
      onSnapshot(
        query(collection(db, 'student_contacts'), limit(500)),
        (snap) => {
          const map: Record<string, string> = {};
          snap.docs.forEach((d) => {
            const c = d.data() as StudentContact;
            map[c.admissionNo] = c.parentWhatsapp;
          });
          setContactsMap(map);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'student_contacts')
      )
    );

    // 6. Special Permissions
    unsubs.push(
      onSnapshot(
        query(collection(db, 'permissions'), orderBy('createdAt', 'desc'), limit(150)),
        (snap) => {
          setPermissions(snap.docs.map((d) => d.data() as SpecialPermission));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'permissions')
      )
    );

    // 7. Phone Bans
    unsubs.push(
      onSnapshot(
        query(collection(db, 'bans'), orderBy('createdAt', 'desc'), limit(150)),
        (snap) => {
          setBans(snap.docs.map((d) => d.data() as PhoneBan));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'bans')
      )
    );

    // 8. Chronological Logs
    unsubs.push(
      onSnapshot(
        query(collection(db, 'logs'), orderBy('createdAt', 'desc'), limit(200)),
        (snap) => {
          setLogs(snap.docs.map((d) => d.data() as PhoneLog));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'logs')
      )
    );

    // 9. Unacknowledged Live Ban Alarms!
    unsubs.push(
      onSnapshot(
        query(collection(db, 'ban_alerts'), where('acknowledged', '==', false), limit(10)),
        (snap) => {
          setBanAlerts(snap.docs.map((d) => d.data() as BanAlert));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'ban_alerts')
      )
    );

    // 10. Authorized Teachers list (Admin only)
    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'teachers'), limit(100)),
          (snap) => {
            setTeachers(snap.docs.map((d) => d.data() as TeacherRole));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'teachers')
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [isAuthorizedStaff, unlocked, isAdmin]);

  const handlePinUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinLoaded) return;
    if (pinInput.trim() === storedPin) {
      setPinError('');
      setPinInput('');
      setUnlocked(true);
      try {
        sessionStorage.setItem(PIN_SESSION_KEY, 'true');
      } catch {
        // ignore
      }
      playSuccessChime();
    } else {
      playErrorBuzz();
      setPinError('Incorrect PIN. Please try again. / തെറ്റായ പിൻ.');
      setPinInput('');
    }
  };

  const handleLockPortal = () => {
    setUnlocked(false);
    try {
      sessionStorage.removeItem(PIN_SESSION_KEY);
    } catch {
      // ignore
    }
  };

  const handleRotateQr = useCallback(async (mode: QrMode) => {
    await rotateActiveQr(mode);
  }, []);

  const handleTogglePause = useCallback(async (paused: boolean) => {
    await setQrPaused(paused);
  }, []);

  const handleChangeMode = useCallback(async (mode: QrMode) => {
    await setQrMode(mode);
  }, []);

  const handleManualToggle = async (student: StudentRecord) => {
    setBusyToggleAdm(student.admissionNo);
    try {
      const result = await manualToggleStudentPhone({
        student,
        schedule,
        actorUid: user.uid,
        teacherLabel: getSavedTeacherName() || user.displayName || 'Teacher',
      });
      if (result.ok) {
        playSuccessChime();
        onNotify(
          'success',
          `${student.name} marked ${result.action}`,
          result.note
        );
      } else if (result.code === 'BANNED') {
        // BanAlert doc triggers BanAlarmOverlay automatically via onSnapshot
        onNotify(
          'error',
          `BLOCKED — ${student.name} IS BANNED`,
          'Phone cannot be handed over during an active ban.'
        );
      } else if (result.code === 'OUTSIDE_HOURS') {
        playErrorBuzz();
        onNotify(
          'warning',
          'Outside Allowed Hours (No Special Permission)',
          `Record a Teacher Special Permission for ${student.name} first to release phone outside regular hours.`
        );
      }
    } finally {
      setBusyToggleAdm(null);
    }
  };

  const handleAcknowledgeAlert = async (alertId: string) => {
    setAcknowledgingAlert(true);
    try {
      await acknowledgeBanAlert(alertId);
      onNotify('info', 'Ban Alarm Acknowledged', 'Student phone remains locked IN.');
    } finally {
      setAcknowledgingAlert(false);
    }
  };

  const counts = useMemo(() => {
    let inCount = 0;
    let outCount = 0;
    let activePermCount = 0;
    let activeBanCount = 0;
    for (const s of students) {
      if (s.status === 'OUT') outCount++;
      else inCount++;
      if (isStudentCurrentlyBanned(s, nowMs)) activeBanCount++;
      else if (hasActiveSpecialPermission(s, nowMs)) activePermCount++;
    }
    return { inCount, outCount, activePermCount, activeBanCount };
  }, [students, nowMs]);

  // If signed-in Google user is not an authorized teacher/admin yet
  if (!isAuthorizedStaff) {
    return (
      <div className="max-w-lg mx-auto py-12 px-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-slate-900">
              Teacher Access Not Authorized Yet
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Your Google account (<span className="font-medium text-slate-900">{user.email}</span>)
              is not listed as an authorized college teacher yet. Share your User ID below with the
              college Admin so they can add you under Devices &rarr; Authorized Teachers.
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs text-slate-500">Your User ID (UID)</p>
              <p className="text-xs font-mono-tabular font-semibold text-slate-900 truncate">
                {user.uid}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(user.uid);
                onNotify('info', 'User ID Copied');
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy
            </button>
          </div>
          <button
            type="button"
            onClick={onSwitchToStudent}
            className="w-full min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors"
          >
            Go to Student Scanner Portal / വിദ്യാർത്ഥി പോർട്ടൽ
          </button>
        </div>
      </div>
    );
  }

  // Strict Zero-Hints PIN Unlock Gate
  if (!unlocked) {
    return (
      <div className="max-w-md mx-auto py-12 px-4">
        <form
          onSubmit={handlePinUnlock}
          className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6"
        >
          <div className="space-y-2 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center mx-auto">
              <KeyRound className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">
              Teacher / Admin Portal
            </h2>
            <p className="text-xs sm:text-sm text-slate-500">
              അധ്യാപക പോർട്ടൽ തുറക്കുന്നതിന് സുരക്ഷാ പിൻ നൽകുക
            </p>
          </div>

          <div className="space-y-2">
            <label htmlFor="teacher-pin-input" className="block text-xs font-medium text-slate-700">
              Security PIN / സുരക്ഷാ പിൻ
            </label>
            <input
              id="teacher-pin-input"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={8}
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value.replace(/[^0-9]/g, ''));
                if (pinError) setPinError('');
              }}
              placeholder="Enter PIN / പിൻ നൽകുക"
              className="w-full min-h-[48px] px-4 rounded-xl border border-slate-200 text-center text-lg font-mono-tabular tracking-[0.35em] text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
            />
            {pinError && <p className="text-xs font-medium text-red-600 text-center">{pinError}</p>}
          </div>

          <button
            type="submit"
            disabled={!pinLoaded || pinInput.length < 4}
            className="w-full min-h-[48px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors disabled:opacity-50"
          >
            {pinLoaded ? 'Unlock Portal / തുറക്കുക' : 'Connecting...'}
          </button>
        </form>
      </div>
    );
  }

  const activeAlert = banAlerts[0] || null;

  const navItems: {
    id: TeacherTab;
    label: string;
    ml: string;
    icon: React.ComponentType<{ className?: string }>;
    badgeCount?: number;
  }[] = [
    { id: 'QR', label: 'Live QR', ml: 'QR കോഡ്', icon: QrCode },
    { id: 'STATUS', label: 'Status', ml: 'നിലവിലെ സ്ഥിതി', icon: LayoutDashboard },
    {
      id: 'PERMISSIONS',
      label: 'Perm & Bans',
      ml: 'പെർമിഷൻ / ബാൻ',
      icon: ShieldCheck,
      badgeCount: counts.activePermCount + counts.activeBanCount,
    },
    { id: 'DEVICES', label: 'Students', ml: 'വിദ്യാർത്ഥികൾ', icon: Users },
    { id: 'LOGS', label: 'Logs', ml: 'ലോഗുകൾ', icon: ClipboardList },
  ];

  return (
    <div className="min-h-[calc(100vh-64px)] pb-24 lg:pb-10">
      {/* Real-time Urgent Ban Alarm Overlay */}
      <BanAlarmOverlay
        alert={activeAlert}
        acknowledging={acknowledgingAlert}
        onAcknowledge={(id) => void handleAcknowledgeAlert(id)}
      />

      {/* Custom Confirmation Modal */}
      {confirmState && (
        <ConfirmModal
          open={confirmState.open}
          title={confirmState.title}
          description={confirmState.description}
          confirmLabel={confirmState.confirmLabel}
          danger={confirmState.danger}
          loading={confirmLoading}
          onCancel={() => setConfirmState(null)}
          onConfirm={async () => {
            setConfirmLoading(true);
            try {
              await confirmState.onConfirm();
              setConfirmState(null);
            } finally {
              setConfirmLoading(false);
            }
          }}
        />
      )}

      {/* Responsive Desktop Sidebar + Main Workspace */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
        <div className="flex flex-col lg:flex-row gap-6 items-start">
          {/* Desktop Left Sidebar */}
          <aside className="hidden lg:flex flex-col w-60 shrink-0 bg-white border border-slate-200 rounded-2xl p-3 space-y-1 sticky top-20">
            <div className="px-3 py-2.5 border-b border-slate-100 mb-1">
              <p className="text-xs font-semibold text-slate-500">Live Count / ഫോൺ നില</p>
              <div className="flex items-center gap-3 mt-1 text-sm font-bold font-mono-tabular">
                <span className="text-emerald-700">IN {counts.inCount}</span>
                <span className="text-slate-300">/</span>
                <span className="text-amber-700">OUT {counts.outCount}</span>
              </div>
            </div>

            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full min-h-[44px] px-3 py-2 rounded-xl flex items-center justify-between gap-2 text-left transition-colors ${
                    isActive
                      ? 'bg-teal-700 text-white font-semibold'
                      : 'text-slate-700 hover:bg-slate-100 font-medium'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="text-sm truncate">{item.label}</span>
                  </span>
                  {item.badgeCount ? (
                    <span
                      className={`text-xs font-mono-tabular font-semibold ${
                        isActive ? 'text-teal-100' : 'text-slate-500'
                      }`}
                    >
                      {item.badgeCount}
                    </span>
                  ) : null}
                </button>
              );
            })}

            <div className="pt-3 mt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={handleLockPortal}
                className="w-full min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2 transition-colors"
              >
                <Lock className="w-3.5 h-3.5" />
                Lock Portal / ലോക്ക് ചെയ്യുക
              </button>
            </div>
          </aside>

          {/* Main Content Area */}
          <main className="flex-1 min-w-0 w-full space-y-5">
            {/* Compact Mobile Summary Bar */}
            <div className="lg:hidden flex items-center justify-between bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2.5 font-mono-tabular font-bold">
                <span className="text-emerald-700">IN: {counts.inCount}</span>
                <span className="text-slate-300">·</span>
                <span className="text-amber-700">OUT: {counts.outCount}</span>
                {counts.activeBanCount > 0 && (
                  <>
                    <span className="text-slate-300">·</span>
                    <span className="text-red-700">BAN: {counts.activeBanCount}</span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={handleLockPortal}
                className="text-slate-600 font-medium inline-flex items-center gap-1"
              >
                <Lock className="w-3.5 h-3.5" />
                Lock
              </button>
            </div>

            {activeTab === 'QR' && (
              <LiveQrTab
                activeQr={activeQr}
                schedule={schedule}
                students={students}
                recentLogs={logs}
                nowMs={nowMs}
                onRotateQr={handleRotateQr}
                onTogglePause={handleTogglePause}
                onChangeMode={handleChangeMode}
                onOpenPermissionsTab={() => {
                  setPermSubTab('PERMISSIONS');
                  setActiveTab('PERMISSIONS');
                }}
              />
            )}

            {activeTab === 'STATUS' && (
              <StatusDashboardTab
                students={students}
                contactsMap={contactsMap}
                schedule={schedule}
                nowMs={nowMs}
                busyAdmissionNo={busyToggleAdm}
                onManualToggle={handleManualToggle}
                onQuickGrantPermission={(s) => {
                  setPreselectedAdm(s.admissionNo);
                  setPermSubTab('PERMISSIONS');
                  setActiveTab('PERMISSIONS');
                }}
                onQuickBanStudent={(s) => {
                  setPreselectedAdm(s.admissionNo);
                  setPermSubTab('BANS');
                  setActiveTab('PERMISSIONS');
                }}
              />
            )}

            {activeTab === 'PERMISSIONS' && (
              <PermissionsBansTab
                students={students}
                permissions={permissions}
                bans={bans}
                nowMs={nowMs}
                initialSubTab={permSubTab}
                preselectedAdmissionNo={preselectedAdm}
                onGrantPermission={async (params) => {
                  await grantSpecialPermission({ ...params, grantedByUid: user.uid });
                  playSuccessChime();
                  onNotify(
                    'success',
                    `Special Permission Approved for ${params.student.name}`,
                    `Visible immediately on the phone-handling teacher's live screen.`
                  );
                }}
                onRevokePermission={(perm) => {
                  setConfirmState({
                    open: true,
                    title: 'Revoke Special Permission?',
                    description: `Revoke special permission for ${perm.studentName} (${perm.admissionNo})?`,
                    confirmLabel: 'Revoke Permission',
                    danger: true,
                    onConfirm: async () => {
                      const st = students.find((s) => s.admissionNo === perm.admissionNo);
                      await revokeSpecialPermission(perm, st);
                      onNotify('info', 'Special Permission Revoked');
                    },
                  });
                }}
                onIssueBan={async (params) => {
                  await issuePhoneBan({ ...params, bannedByUid: user.uid });
                  onNotify(
                    'warning',
                    `Phone Ban Enforced on ${params.student.name}`,
                    'Strict OUT block and siren alarm are now active.'
                  );
                }}
                onLiftBan={(ban) => {
                  setConfirmState({
                    open: true,
                    title: 'Lift Phone Ban Early?',
                    description: `Remove active phone ban for ${ban.studentName} (${ban.admissionNo})?`,
                    confirmLabel: 'Lift Ban',
                    onConfirm: async () => {
                      const st = students.find((s) => s.admissionNo === ban.admissionNo);
                      await liftPhoneBan(ban, st);
                      onNotify('success', `Phone Ban Lifted for ${ban.studentName}`);
                    },
                  });
                }}
              />
            )}

            {activeTab === 'DEVICES' && (
              <StudentsDevicesTab
                students={students}
                contactsMap={contactsMap}
                currentPin={storedPin}
                schedule={schedule}
                isAdmin={isAdmin}
                teachers={teachers}
                onSaveStudent={async (data, isEdit) => {
                  try {
                    const adm = await upsertStudent(data, isEdit);
                    onNotify(
                      'success',
                      isEdit ? `Updated ${adm}` : `Added student ${adm}`
                    );
                  } catch (err) {
                    onNotify(
                      'error',
                      'Could not save student',
                      err instanceof Error ? err.message : 'Please check inputs.'
                    );
                  }
                }}
                onBulkUpload={async (rows: ParsedBulkStudent[]) => {
                  const existingSet = new Set(students.map((s) => s.admissionNo));
                  const res = await bulkUploadStudents(rows, existingSet);
                  onNotify(
                    'success',
                    'Bulk Upload Complete',
                    `Added ${res.created} new, updated ${res.updated} existing students.`
                  );
                }}
                onDeleteStudent={(s) => {
                  setConfirmState({
                    open: true,
                    title: `Delete ${s.name}?`,
                    description: `Permanently delete ${s.name} (${s.admissionNo}) from the mobile register?`,
                    confirmLabel: 'Delete Student',
                    danger: true,
                    onConfirm: async () => {
                      await deleteStudentRecord(s.admissionNo);
                      onNotify('info', `Deleted ${s.name}`);
                    },
                  });
                }}
                onResetDevice={(s) => {
                  setConfirmState({
                    open: true,
                    title: 'Reset Student Device Lock?',
                    description: `Unlock device binding for ${s.name} (${s.admissionNo}) so they can bind a new smartphone?`,
                    confirmLabel: 'Reset Device Lock',
                    danger: true,
                    onConfirm: async () => {
                      await resetStudentDeviceLock(s.admissionNo);
                      onNotify('success', `Device unlocked for ${s.name}`);
                    },
                  });
                }}
                onUpdatePin={async (newPin) => {
                  await updateAdminPin(newPin, user.uid);
                  onNotify('success', 'Admin PIN Updated');
                }}
                onUpdateSchedule={async (startMin, endMin, collegeName) => {
                  await updatePublicSchedule(startMin, endMin, collegeName);
                  onNotify('success', 'College Regular Phone Hours Saved');
                }}
                onAddTeacher={async (uid, name, role) => {
                  await addAuthorizedTeacher(uid, name, role);
                  onNotify('success', `Authorized ${name}`);
                }}
                onRemoveTeacher={(t) => {
                  setConfirmState({
                    open: true,
                    title: `Remove ${t.name}?`,
                    description: `Revoke teacher portal access for ${t.name} (${t.uid})?`,
                    confirmLabel: 'Remove Teacher',
                    danger: true,
                    onConfirm: async () => {
                      await removeAuthorizedTeacher(t.uid);
                      onNotify('info', `Removed ${t.name}`);
                    },
                  });
                }}
                onNotify={onNotify}
              />
            )}

            {activeTab === 'LOGS' && <LogsSecurityTab logs={logs} />}
          </main>
        </div>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar (<= 15% mobile viewport height, thumb-zone friendly) */}
      <nav
        aria-label="Teacher portal navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-5 h-16">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition-colors ${
                  isActive ? 'text-teal-700 font-semibold' : 'text-slate-500'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] leading-tight whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
