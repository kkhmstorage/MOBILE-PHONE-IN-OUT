import React, { useMemo, useState } from 'react';
import { Download, Search, ShieldAlert } from 'lucide-react';
import { LogAction, PhoneLog } from '../../types/models';
import { formatShortDateTime, triggerCsvDownload } from '../../utils/time';

interface LogsSecurityTabProps {
  logs: PhoneLog[];
}

type LogFilter = 'ALL' | LogAction;

export const LogsSecurityTab: React.FC<LogsSecurityTabProps> = ({ logs }) => {
  const [filter, setFilter] = useState<LogFilter>('ALL');
  const [search, setSearch] = useState('');

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (filter !== 'ALL' && log.action !== filter) return false;
      if (!q) return true;
      return (
        log.studentName.toLowerCase().includes(q) ||
        log.admissionNo.toLowerCase().includes(q) ||
        log.boxNo.toLowerCase().includes(q) ||
        log.note.toLowerCase().includes(q)
      );
    });
  }, [logs, filter, search]);

  const handleExportCsv = () => {
    const escapeCell = (val: string) => `"${(val || '').replace(/"/g, '""')}"`;
    const header = 'Timestamp,Action,Admission No,Student Name,Box No,Device ID,Note';
    const rows = filteredLogs.map((log) => {
      const ts = log.createdAt ? new Date(log.createdAt.toMillis()).toISOString() : '';
      return [
        escapeCell(ts),
        escapeCell(log.action),
        escapeCell(log.admissionNo),
        escapeCell(log.studentName),
        escapeCell(log.boxNo),
        escapeCell(log.deviceId),
        escapeCell(log.note),
      ].join(',');
    });
    const stamp = new Date().toISOString().slice(0, 10);
    triggerCsvDownload(`phone_register_logs_${stamp}.csv`, [header, ...rows].join('\n'));
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search logs by student, admission no, or note..."
            className="w-full min-h-[44px] pl-10 pr-4 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 focus:outline-none focus:border-teal-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
            {(
              [
                { id: 'ALL', label: 'All' },
                { id: 'IN', label: 'IN' },
                { id: 'OUT', label: 'OUT' },
                { id: 'BLOCKED', label: 'Blocked' },
                { id: 'BAN_ALARM', label: 'Ban Alarms' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  filter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={filteredLogs.length === 0}
            onClick={handleExportCsv}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-45"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        {filteredLogs.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No log entries match this filter.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredLogs.map((log) => {
              const tone =
                log.action === 'IN'
                  ? 'text-emerald-700'
                  : log.action === 'OUT'
                    ? 'text-amber-700'
                    : 'text-red-700';

              return (
                <div
                  key={log.id}
                  className={`p-4 sm:px-5 flex flex-col sm:flex-row sm:items-start justify-between gap-2 ${
                    log.action === 'BAN_ALARM' ? 'bg-red-50/50' : ''
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <span className={`text-xs font-bold inline-flex items-center gap-1 ${tone}`}>
                        {log.action === 'BAN_ALARM' && <ShieldAlert className="w-3.5 h-3.5" />}
                        {log.action}
                      </span>
                      <span className="text-sm font-semibold text-slate-900">
                        {log.studentName || log.admissionNo}
                      </span>
                      <span className="text-xs font-mono-tabular text-slate-500">
                        {log.admissionNo}
                        {log.boxNo ? ` · Box ${log.boxNo}` : ''}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{log.note}</p>
                  </div>

                  <div className="sm:text-right shrink-0 text-xs text-slate-500">
                    <p className="font-mono-tabular text-slate-700">
                      {log.createdAt ? formatShortDateTime(log.createdAt.toMillis()) : 'Just now'}
                    </p>
                    {log.deviceId && (
                      <p className="font-mono-tabular text-[11px] text-slate-400">{log.deviceId}</p>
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
