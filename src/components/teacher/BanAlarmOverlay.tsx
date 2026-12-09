import React, { useEffect } from 'react';
import { BellOff, ShieldAlert, Volume2 } from 'lucide-react';
import { BanAlert } from '../../types/models';
import {
  sendBrowserBanNotification,
  startBanAlarmSiren,
  stopBanAlarmSiren,
} from '../../utils/audio';
import { formatShortDateTime } from '../../utils/time';

interface BanAlarmOverlayProps {
  alert: BanAlert | null;
  acknowledging: boolean;
  onAcknowledge: (alertId: string) => void;
}

export const BanAlarmOverlay: React.FC<BanAlarmOverlayProps> = ({
  alert,
  acknowledging,
  onAcknowledge,
}) => {
  useEffect(() => {
    if (!alert) {
      stopBanAlarmSiren();
      return;
    }

    startBanAlarmSiren();
    sendBrowserBanNotification(
      `PHONE BAN ALARM: ${alert.studentName} (${alert.admissionNo})`,
      `DO NOT HAND OVER PHONE! Box ${alert.boxNo || '-'} is BANNED until ${formatShortDateTime(alert.bannedUntil)}. Reason: ${alert.banReason}`
    );

    return () => {
      stopBanAlarmSiren();
    };
  }, [alert?.id]);

  if (!alert) return null;

  return (
    <div
      className="fixed inset-0 z-[100] animate-ban-alarm flex items-center justify-center p-4 sm:p-6"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="ban-alarm-title"
    >
      <div className="max-w-lg w-full bg-white rounded-3xl p-6 sm:p-8 shadow-2xl border-2 border-red-300 space-y-6">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-red-600 text-white flex items-center justify-center shrink-0">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <div>
            <p className="text-xs font-semibold text-red-600 tracking-wide">
              STRICT BAN ENFORCEMENT ALARM · അലാറം മുന്നറിയിപ്പ്
            </p>
            <h2
              id="ban-alarm-title"
              className="text-xl sm:text-2xl font-bold text-slate-900 leading-tight mt-0.5"
            >
              Phone Banned — Do Not Hand Over
            </h2>
            <p className="text-sm font-semibold text-red-700 mt-0.5">
              ഫോൺ ബാൻ ചെയ്തിരിക്കുന്നു — ഫോൺ എടുക്കാൻ അനുവദിക്കരുത്!
            </p>
          </div>
        </div>

        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-baseline justify-between gap-4 border-b border-red-200/70 pb-3">
            <div>
              <p className="text-xs text-red-700 font-medium">Student / വിദ്യാർത്ഥി</p>
              <p className="text-lg font-bold text-slate-900">{alert.studentName}</p>
            </div>
            <div className="text-right">
              <p className="text-xs text-red-700 font-medium">Box / Slot</p>
              <p className="text-lg font-bold font-mono-tabular text-red-800">
                {alert.boxNo || '—'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-xs text-slate-500">Admission No</p>
              <p className="font-semibold font-mono-tabular text-slate-900">{alert.admissionNo}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Attempt Source / ശ്രമം</p>
              <p className="font-semibold text-slate-900">
                {alert.source === 'QR_SCAN' ? 'Student QR Scan OUT' : 'Teacher Desk Manual OUT'}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Banned By / ബാൻ ചെയ്തത്</p>
              <p className="font-semibold text-slate-900">{alert.bannedBy}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Ban Valid Until / അവസാന സമയം</p>
              <p className="font-semibold font-mono-tabular text-red-700">
                {formatShortDateTime(alert.bannedUntil)}
              </p>
            </div>
          </div>

          <div className="pt-2 border-t border-red-200/70">
            <p className="text-xs text-slate-500">Ban Reason / കാരണം</p>
            <p className="text-sm font-medium text-slate-900 mt-0.5">{alert.banReason}</p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3">
          <div className="flex items-center gap-2 text-xs text-red-700 font-medium flex-1">
            <Volume2 className="w-4 h-4 shrink-0" />
            <span>Status kept locked IN. Alarm active until acknowledged.</span>
          </div>
          <button
            type="button"
            disabled={acknowledging}
            onClick={() => {
              stopBanAlarmSiren();
              onAcknowledge(alert.id);
            }}
            className="w-full sm:w-auto min-h-[48px] px-6 py-3 rounded-xl bg-red-600 hover:bg-red-700 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <BellOff className="w-4 h-4" />
            {acknowledging ? 'Silencing...' : 'Silence Alarm & Confirm / അലാറം നിർത്തുക'}
          </button>
        </div>
      </div>
    </div>
  );
};
