/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  ArrowRight,
  Clock,
  LogIn,
  LogOut,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import { auth, db, googleProvider } from './firebase';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastContainer, ToastItem } from './components/ToastContainer';
import { TeacherPortal } from './components/teacher/TeacherPortal';
import { StudentPortal } from './components/student/StudentPortal';

type PortalView = 'LANDING' | 'TEACHER' | 'STUDENT';

const BOOTSTRAPPED_ADMIN_EMAIL = 'kkhmstorage@gmail.com';

function parseHashPortal(): PortalView {
  const h = (window.location.hash || '').toLowerCase();
  if (h === '#teacher') return 'TEACHER';
  if (h === '#student') return 'STUDENT';
  return 'LANDING';
}

function AppInner() {
  const [portal, setPortal] = useState<PortalView>(() => parseHashPortal());
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [roleChecked, setRoleChecked] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isAuthorizedStaff, setIsAuthorizedStaff] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback(
    (type: ToastItem['type'], title: string, detail?: string) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, title, detail }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const navigatePortal = useCallback((next: PortalView) => {
    setPortal(next);
    const targetHash = next === 'TEACHER' ? '#teacher' : next === 'STUDENT' ? '#student' : '';
    if (window.location.hash !== targetHash) {
      window.history.replaceState(null, '', targetHash || window.location.pathname);
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => setPortal(parseHashPortal());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Verify admin / teacher authorization when user signs in
  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setIsAdmin(false);
      setIsAuthorizedStaff(false);
      setRoleChecked(true);
      return;
    }

    let active = true;
    setRoleChecked(false);
    void (async () => {
      const emailVerifiedAdmin =
        user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL;
      if (emailVerifiedAdmin) {
        if (!active) return;
        setIsAdmin(true);
        setIsAuthorizedStaff(true);
        setRoleChecked(true);
        return;
      }

      try {
        const snap = await getDoc(doc(db, 'teachers', user.uid));
        if (!active) return;
        if (snap.exists()) {
          const role = (snap.data() as { role?: string }).role;
          setIsAdmin(role === 'admin');
          setIsAuthorizedStaff(true);
        } else {
          setIsAdmin(false);
          setIsAuthorizedStaff(false);
        }
      } catch {
        if (!active) return;
        setIsAdmin(false);
        setIsAuthorizedStaff(false);
      } finally {
        if (active) setRoleChecked(true);
      }
    })();

    return () => {
      active = false;
    };
  }, [authReady, user]);

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider);
      notify('success', 'Signed in successfully');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        notify('error', 'Sign-in failed', msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    try {
      sessionStorage.removeItem('campus_phone_pin_unlocked_v1');
    } catch {
      // ignore
    }
    notify('info', 'Signed out');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-6">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigatePortal('LANDING')}
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 hover:text-teal-700 transition-colors"
          >
            CampusPhone Vault
          </button>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => navigatePortal('LANDING')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                portal === 'LANDING'
                  ? 'text-teal-700 font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => navigatePortal('TEACHER')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                portal === 'TEACHER'
                  ? 'text-teal-700 font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              Teacher Portal
            </button>
            <button
              type="button"
              onClick={() => navigatePortal('STUDENT')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                portal === 'STUDENT'
                  ? 'text-teal-700 font-semibold'
                  : 'hover:text-slate-900'
              }`}
            >
              Student Scanner
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            {!authReady ? (
              <span className="text-xs text-slate-400 whitespace-nowrap">Connecting...</span>
            ) : user ? (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleGoogleSignIn()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors disabled:opacity-60"
              >
                <LogIn className="w-3.5 h-3.5" />
                {signingIn ? 'Signing in...' : 'Sign In with Google'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1">
        {portal === 'LANDING' && (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10">
            {/* Hero Introduction */}
            <div className="max-w-3xl space-y-3">
              <p className="text-xs font-semibold text-teal-700 tracking-wide">
                COLLEGE MOBILE PHONE IN &amp; OUT REGISTER · കോളേജ് മൊബൈൽ ഫോൺ രജിസ്റ്റർ
              </p>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 leading-tight [text-wrap:balance]">
                Real-Time Phone Custody, Teacher Special Permissions &amp; Strict Ban Enforcement
              </h1>
              <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                വിദ്യാർത്ഥികളുടെ ഫോൺ വിതരണം (3:30 PM – 5:15 PM), അധ്യാപകരുടെ സ്പെഷ്യൽ പെർമിഷൻ,
                ഫോൺ ബാൻ അലാറം സംവിധാനം എന്നിവ തത്സമയം നിയന്ത്രിക്കുന്നതിനുള്ള സുരക്ഷിത പ്ലാറ്റ്‌ഫോം.
              </p>
            </div>

            {/* Dual Portal Selector Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
              <button
                type="button"
                onClick={() => navigatePortal('TEACHER')}
                className="text-left bg-white border border-slate-200 hover:border-teal-600 rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6 transition-colors group"
              >
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-slate-900 text-white flex items-center justify-center">
                    <QrCode className="w-6 h-6" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-xl font-bold text-slate-900">
                      Teacher / Admin Portal
                    </h2>
                    <p className="text-xs font-semibold text-teal-700">
                      അധ്യാപക / വാർഡൻ പോർട്ടൽ (PIN Protected)
                    </p>
                    <p className="text-sm text-slate-600 leading-relaxed pt-1">
                      Display live rotating one-time QR codes, view teacher-approved Special
                      Permissions in real time, enforce strict Phone Bans with live audio alarms,
                      and manage students &amp; device locks.
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 group-hover:text-teal-700">
                  Open Teacher Portal
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </button>

              <button
                type="button"
                onClick={() => navigatePortal('STUDENT')}
                className="text-left bg-white border border-slate-200 hover:border-teal-600 rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6 transition-colors group"
              >
                <div className="space-y-4">
                  <div className="w-12 h-12 rounded-2xl bg-teal-700 text-white flex items-center justify-center">
                    <Smartphone className="w-6 h-6" />
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-xl font-bold text-slate-900">
                      Student Scanner Portal
                    </h2>
                    <p className="text-xs font-semibold text-teal-700">
                      വിദ്യാർത്ഥി സ്കാനർ പോർട്ടൽ (Anti-Proxy Locked)
                    </p>
                    <p className="text-sm text-slate-600 leading-relaxed pt-1">
                      Bind your smartphone once with your Admission Number, check your live
                      permission or regular window status, and scan the teacher&apos;s live QR code
                      to mark your phone IN or OUT.
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 group-hover:text-teal-700">
                  Open Student Scanner
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </button>
            </div>

            {/* 3 Core Policy Pillars */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2 border-t border-slate-200">
              <div className="pt-4 space-y-2">
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                  <Clock className="w-4 h-4 text-teal-700" />
                  Regular Hours: 3:30 PM – 5:15 PM
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  അനുവദിക്കപ്പെട്ട സമയം 3:30 മുതൽ 5:15 വരെയാണ്. Returns (IN) are permitted anytime;
                  taking phones OUT outside this window is automatically blocked unless approved.
                </p>
              </div>

              <div className="pt-4 space-y-2">
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                  <UserCheck className="w-4 h-4 text-teal-700" />
                  Teacher Special Permission Sync
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  മറ്റു അധ്യാപകർ നൽകുന്ന സ്പെഷ്യൽ പെർമിഷൻ (സമയം &amp; കാരണം) ഫോൺ കൈകാര്യം
                  ചെയ്യുന്ന അധ്യാപകന്റെ സ്ക്രീനിൽ തത്സമയം തെളിഞ്ഞുവരും.
                </p>
              </div>

              <div className="pt-4 space-y-2">
                <div className="flex items-center gap-2 text-slate-900 font-semibold text-sm">
                  <ShieldAlert className="w-4 h-4 text-red-600" />
                  Strict Ban &amp; Siren Alarm Lock
                </div>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  ഫോൺ ബാൻ ചെയ്ത വിദ്യാർത്ഥി ബാൻ കാലാവധിക്കുള്ളിൽ ഫോൺ എടുക്കാൻ ശ്രമിച്ചാൽ സിസ്റ്റം
                  കർശനമായി തടയുകയും അധ്യാപകന്റെ സ്ക്രീനിൽ അലാറം മുഴക്കുകയും ചെയ്യും.
                </p>
              </div>
            </div>
          </div>
        )}

        {portal !== 'LANDING' && (!authReady || (user && !roleChecked)) && (
          <div className="max-w-md mx-auto py-16 px-4 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-800">
              Verifying session... / കണക്റ്റ് ചെയ്യുന്നു...
            </p>
          </div>
        )}

        {portal !== 'LANDING' && authReady && !user && (
          <div className="max-w-md mx-auto py-12 px-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 text-center space-y-5">
              <div className="w-12 h-12 rounded-2xl bg-teal-700 text-white flex items-center justify-center mx-auto">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-bold text-slate-900">
                  Sign In Required / ലോഗിൻ ചെയ്യുക
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Sign in with your Google account to securely access the{' '}
                  {portal === 'TEACHER' ? 'Teacher / Admin Portal' : 'Student Scanner Portal'}.
                </p>
              </div>
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleGoogleSignIn()}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
              >
                <LogIn className="w-4 h-4" />
                {signingIn ? 'Opening Google Sign-In...' : 'Continue with Google'}
              </button>
              <button
                type="button"
                onClick={() => navigatePortal('LANDING')}
                className="text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                Back to Portal Switcher
              </button>
            </div>
          </div>
        )}

        {portal === 'TEACHER' && authReady && user && roleChecked && (
          <TeacherPortal
            user={user}
            isAdmin={isAdmin}
            isAuthorizedStaff={isAuthorizedStaff}
            onNotify={notify}
            onSwitchToStudent={() => navigatePortal('STUDENT')}
          />
        )}

        {portal === 'STUDENT' && authReady && user && roleChecked && (
          <StudentPortal user={user} onNotify={notify} />
        )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}
