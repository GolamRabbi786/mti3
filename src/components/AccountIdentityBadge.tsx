import React, { useState } from 'react';
import { Briefcase, Check, Copy, ShieldCheck, UserCheck, Users } from 'lucide-react';
import { motion } from 'motion/react';
import { resolveAccountAttribution } from '../lib/businessLogic.ts';
import type { UserProfile, UserRole } from '../lib/types.ts';

interface AccountIdentityBadgeProps {
  userId?: string;
  usersByUid?: ReadonlyMap<string, UserProfile> | Record<string, UserProfile>;
  fallbackName?: string;
  fallbackEmail?: string;
  fallbackPhone?: string;
  compact?: boolean;
}

const ROLE_BADGE_STYLES: Record<UserRole | 'guest', {
  gradient: string;
  pill: string;
  border: string;
}> = {
  admin: {
    gradient: 'from-[#00026E] via-indigo-700 to-blue-700 text-[#FCCD03]',
    pill: 'bg-indigo-100 text-[#00026E] border-indigo-200',
    border: 'border-indigo-200/80 bg-gradient-to-br from-indigo-50/80 via-white to-blue-50/70',
  },
  manager: {
    gradient: 'from-violet-600 via-purple-600 to-indigo-700 text-white',
    pill: 'bg-violet-100 text-violet-900 border-violet-200',
    border: 'border-violet-200/80 bg-gradient-to-br from-violet-50/80 via-white to-indigo-50/70',
  },
  staff: {
    gradient: 'from-sky-600 via-blue-600 to-cyan-600 text-white',
    pill: 'bg-sky-100 text-sky-900 border-sky-200',
    border: 'border-sky-200/80 bg-gradient-to-br from-sky-50/80 via-white to-cyan-50/70',
  },
  agent: {
    gradient: 'from-amber-500 via-orange-500 to-rose-500 text-white',
    pill: 'bg-amber-100 text-amber-900 border-amber-200',
    border: 'border-amber-200/80 bg-gradient-to-br from-amber-50/85 via-white to-orange-50/75',
  },
  customer: {
    gradient: 'from-emerald-500 via-teal-600 to-cyan-600 text-white',
    pill: 'bg-emerald-100 text-emerald-900 border-emerald-200',
    border: 'border-emerald-200/80 bg-gradient-to-br from-emerald-50/75 via-white to-cyan-50/70',
  },
  guest: {
    gradient: 'from-slate-500 to-slate-700 text-white',
    pill: 'bg-slate-100 text-slate-700 border-slate-200',
    border: 'border-slate-200 bg-slate-50/80',
  },
};

export function AccountIdentityBadge({
  userId,
  usersByUid,
  fallbackName,
  fallbackEmail,
  fallbackPhone,
  compact = false,
}: AccountIdentityBadgeProps) {
  const [copied, setCopied] = useState(false);
  const info = resolveAccountAttribution(userId, usersByUid, fallbackName, fallbackEmail);
  const style = ROLE_BADGE_STYLES[info.accountRole] ?? ROLE_BADGE_STYLES.customer;

  const showTravelerLine = Boolean(
    fallbackName &&
      fallbackName.trim() &&
      fallbackName.trim().toLowerCase() !== info.accountName.trim().toLowerCase(),
  );

  const handleCopyUid = () => {
    if (!info.accountUid || info.accountUid === 'unassigned') return;
    void navigator.clipboard?.writeText(info.accountUid);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const RoleIcon =
    info.accountRole === 'agent'
      ? Briefcase
      : info.accountRole === 'admin' || info.accountRole === 'manager'
        ? ShieldCheck
        : info.accountRole === 'staff'
          ? UserCheck
          : Users;

  return (
    <motion.div
      initial={{ opacity: 0.9, y: 2 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className={`rounded-xl border ${style.border} ${
        compact ? 'p-2 space-y-1' : 'p-2.5 space-y-1.5'
      } text-left shadow-[0_1px_4px_rgba(0,2,110,0.05)]`}
    >
      <div className="flex items-center justify-between gap-1.5 flex-wrap">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`h-5 w-5 rounded-md bg-gradient-to-br ${style.gradient} inline-flex items-center justify-center shrink-0 shadow-xs`}
          >
            <RoleIcon className="h-3 w-3" />
          </span>
          <span className="font-extrabold text-[#00026E] truncate max-w-[160px]" title={info.accountName}>
            {info.accountName}
          </span>
        </div>
        <span
          className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide ${style.pill}`}
        >
          {info.roleLabel}
        </span>
      </div>

      {info.agencyName && (
        <p className="text-[10px] font-bold text-amber-800 truncate" title={info.agencyName}>
          Agency: {info.agencyName}
        </p>
      )}

      {showTravelerLine && (
        <p className="text-[10px] font-semibold text-slate-600 truncate" title={fallbackName}>
          Traveler: {fallbackName}
        </p>
      )}

      <div className="flex items-center gap-1.5 flex-wrap">
        <button
          type="button"
          onClick={handleCopyUid}
          title={`Full Account ID: ${info.accountUid} (click to copy)`}
          aria-label={`Copy Account ID ${info.accountUid}`}
          className="inline-flex items-center gap-1 rounded-md bg-white/90 hover:bg-blue-50 border border-blue-200/80 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#00026E] cursor-pointer transition-colors"
        >
          <span>ID: {info.shortAccountUid}</span>
          {copied ? (
            <Check className="h-2.5 w-2.5 text-emerald-600" />
          ) : (
            <Copy className="h-2.5 w-2.5 text-blue-600" />
          )}
        </button>
        {!info.isRegisteredAccount && !info.isDeskCreated && (
          <span className="text-[9px] font-bold text-slate-400 uppercase">External / Snapshot</span>
        )}
      </div>

      {info.accountEmail && (
        <p className="text-[10px] text-slate-500 truncate" title={info.accountEmail}>
          {info.accountEmail}
        </p>
      )}
      {fallbackPhone && (
        <p className="text-[10px] text-slate-400 truncate">{fallbackPhone}</p>
      )}
    </motion.div>
  );
}
