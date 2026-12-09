import React, { useMemo, useState } from 'react';
import {
  Ban,
  Clock,
  MessageCircle,
  Search,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { PublicSchedule, StudentRecord } from '../../types/models';
import {
  buildParentWhatsappUrl,
  formatMinutesTo12h,
  formatShortDateTime,
  formatTimeOnly,
  hasActiveSpecialPermission,
  isStudentCurrentlyBanned,
  isWithinRegularHours,
} from '../../utils/time';

interface StatusDashboardTabProps {
  students: StudentRecord[];
  contactsMap: Record<string, string>;
  schedule: PublicSchedule;
  nowMs: number;
  busyAdmissionNo: string | null;
  onManualToggle: (student: StudentRecord) => Promise<void>;
  onQuickGrantPermission: (student: StudentRecord) => void;
  onQuickBanStudent: (student: StudentRecord) => void;
}

type StatusFilter = 'ALL' | 'OUT' | 'IN' | 'PERMITTED' | 'BANNED';

export const StatusDashboardTab: React.FC<StatusDashboardTabProps> = ({
  students,
  contactsMap,
  schedule,
  nowMs,
  busyAdmissionNo,
  onManualToggle,
  onQuickGrantPermission,
  onQuickBanStudent,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('ALL');

  const stats = useMemo(() => {
    let inCount = 0;
    let outCount = 0;
    let permCount = 0;
    let banCount = 0;
    for (const s of students) {
      if (s.status === 'OUT') outCount++;
      else inCount++;
      if (isStudentCurrentlyBanned(s, nowMs)) banCount++;
      else if (hasActiveSpecialPermission(s, nowMs)) permCount++;
    }
    return { total: students.length, inCount, outCount, permCount, banCount };
  }, [students, nowMs]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      const banned = isStudentCurrentlyBanned(s, nowMs);
      const permitted = hasActiveSpecialPermission(s, nowMs) && !banned;
      if (filter === 'IN' && s.status !== 'IN') return false;
      if (filter === 'OUT' && s.status !== 'OUT') return false;
      if (filter === 'PERMITTED' && !permitted) return false;
      if (filter === 'BANNED' && !banned) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.admissionNo.toLowerCase().includes(q) ||
        s.boxNo.toLowerCase().includes(q) ||
        s.classBatch.toLowerCase().includes(q)
      );
    });
  }, [students, search, filter, nowMs]);

  const inRegularHours = isWithinRegularHours(
    nowMs,
    schedule.allowedStartMinutes,
    schedule.allowedEndMinutes
  );

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-slate-500">Total Students · ആകെ</p>
          <p className="text-2xl font-bold font-mono-tabular text-slate-900 mt-1">{stats.total}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-emerald-700 font-medium">Phones IN · ഉള്ളിൽ</p>
          <p className="text-2xl font-bold font-mono-tabular text-emerald-700 mt-1">
            {stats.inCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-amber-700 font-medium">Phones OUT · പുറത്ത്</p>
          <p className="text-2xl font-bold font-mono-tabular text-amber-700 mt-1">
            {stats.outCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-teal-700 font-medium">Special Perm · അനുമതി</p>
          <p className="text-2xl font-bold font-mono-tabular text-teal-700 mt-1">
            {stats.permCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4 col-span-2 sm:col-span-1">
          <p className="text-xs text-red-700 font-medium">Active Bans · ബാൻ</p>
          <p className="text-2xl font-bold font-mono-tabular text-red-700 mt-1">{stats.banCount}</p>
        </div>
      </div>

      {/* Regular Hours Notice */}
      <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-slate-500 shrink-0" />
          <span>
            Allowed Hours:{' '}
            <strong className="font-mono-tabular text-slate-900">
              {formatMinutesTo12h(schedule.allowedStartMinutes)} –{' '}
              {formatMinutesTo12h(schedule.allowedEndMinutes)}
            </strong>
          </span>
        </div>
        <span
          className={`font-semibold ${inRegularHours ? 'text-emerald-700' : 'text-amber-700'}`}
        >
          {inRegularHours
            ? 'Open for Regular Release · സാധാരണ സമയം'
            : 'Outside Regular Hours — Teacher Permission Required'}
        </span>
      </div>

      {/* Search & Filter Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Name, Admission No, Box No..."
            className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
          {(
            [
              { id: 'ALL', label: `All (${stats.total})` },
              { id: 'OUT', label: `OUT (${stats.outCount})` },
              { id: 'IN', label: `IN (${stats.inCount})` },
              { id: 'PERMITTED', label: `Permitted (${stats.permCount})` },
              { id: 'BANNED', label: `Banned (${stats.banCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                filter === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Student Roster List */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {filteredStudents.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-900">No students match this filter</p>
            <p className="text-xs text-slate-500">
              Add students in the Devices / Students tab or clear your search filter.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredStudents.map((student) => {
              const banned = isStudentCurrentlyBanned(student, nowMs);
              const permitted = hasActiveSpecialPermission(student, nowMs) && !banned;
              const parentPhone = contactsMap[student.admissionNo] || '';
              const isBusy = busyAdmissionNo === student.admissionNo;

              return (
                <div
                  key={student.admissionNo}
                  className={`p-4 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors ${
                    banned ? 'bg-red-50/40' : permitted ? 'bg-teal-50/30' : 'hover:bg-slate-50/60'
                  }`}
                >
                  {/* Student Identity & Active Directives */}
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-sm sm:text-base font-bold text-slate-900">
                        {student.name}
                      </span>
                      <span
                        className={`text-xs font-bold ${
                          student.status === 'OUT' ? 'text-amber-700' : 'text-emerald-700'
                        }`}
                      >
                        {student.status === 'OUT' ? 'OUT / പുറത്ത്' : 'IN / ഉള്ളിൽ'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                      <span className="font-mono-tabular font-medium text-slate-700">
                        {student.admissionNo}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Box {student.boxNo || '—'}</span>
                      {student.classBatch && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{student.classBatch}</span>
                        </>
                      )}
                      {student.lastActionAt > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular">
                            Last: {formatShortDateTime(student.lastActionAt)}
                          </span>
                        </>
                      )}
                    </div>

                    {/* Active Ban Alert Line */}
                    {banned && (
                      <div className="flex items-start gap-1.5 text-xs text-red-700 font-medium pt-0.5">
                        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          <strong>PHONE BANNED</strong> until{' '}
                          <span className="font-mono-tabular">
                            {formatShortDateTime(student.activeBanUntil)}
                          </span>{' '}
                          · {student.activeBanReason} (By {student.activeBanBy})
                        </span>
                      </div>
                    )}

                    {/* Active Special Permission Line */}
                    {permitted && (
                      <div className="flex items-start gap-1.5 text-xs text-teal-800 font-medium pt-0.5">
                        <UserCheck className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          <strong>SPECIAL PERMISSION</strong> until{' '}
                          <span className="font-mono-tabular">
                            {formatTimeOnly(student.activePermUntil)}
                          </span>{' '}
                          · Approved by <strong>{student.activePermBy}</strong> (
                          {student.activePermReason})
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Row Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void onManualToggle(student)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-60 ${
                        student.status === 'IN'
                          ? banned
                            ? 'bg-red-100 text-red-800 border border-red-300 hover:bg-red-200'
                            : 'bg-slate-900 text-white hover:bg-slate-800'
                          : 'bg-emerald-700 text-white hover:bg-emerald-800'
                      }`}
                    >
                      {isBusy
                        ? 'Saving...'
                        : student.status === 'IN'
                          ? banned
                            ? 'Blocked (Banned)'
                            : 'Mark OUT / പുറത്ത്'
                          : 'Mark IN / ഉള്ളിൽ'}
                    </button>

                    <button
                      type="button"
                      onClick={() => onQuickGrantPermission(student)}
                      title="Grant Special Permission"
                      className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-teal-50 hover:border-teal-300 text-slate-700 hover:text-teal-800 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      Permission
                    </button>

                    <button
                      type="button"
                      onClick={() => onQuickBanStudent(student)}
                      title="Ban Phone"
                      className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-red-50 hover:border-red-300 text-slate-700 hover:text-red-700 text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      Ban
                    </button>

                    {parentPhone && (
                      <a
                        href={buildParentWhatsappUrl(parentPhone, student, banned)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Send Parent WhatsApp Alert"
                        className="min-h-[40px] min-w-[40px] px-3 py-2 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
