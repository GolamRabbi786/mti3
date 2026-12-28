import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Code2,
  Compass,
  Copy,
  CreditCard,
  Download,
  FileCheck2,
  FileDown,
  FileText,
  Gift,
  Globe,
  HardDrive,
  Headphones,
  Hotel,
  Layers,
  Link2,
  Monitor,
  Plane,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  Ticket,
  Users,
  Wallet,
  Wifi,
} from 'lucide-react';

interface ApkInfoResponse {
  ok: boolean;
  available: boolean;
  appName: string;
  fileName: string;
  packageName: string;
  versionName: string;
  versionCode: number;
  minAndroid: string;
  targetAndroid: string;
  language: string;
  signature: string;
  sizeBytes: number;
  sizeFormatted: string;
  sha256: string;
  builtAt: string;
  liveAppUrl?: string;
  downloadUrl: string;
  staticUrl: string;
  sourcePath: string;
  kotlinFiles: string[];
  error?: string;
}

interface DesktopInfoResponse {
  ok: boolean;
  available: boolean;
  appName: string;
  fileName: string;
  versionName: string;
  versionCode: number;
  platform: string;
  architecture: string;
  language: string;
  installMode: string;
  sizeBytes: number;
  sizeFormatted: string;
  sha256: string;
  builtAt: string;
  liveAppUrl?: string;
  downloadUrl: string;
  staticUrl: string;
  sourcePath: string;
  error?: string;
}

const DEFAULT_LIVE_APP_URL =
  'https://ais-pre-peb3lzmfnlmry6k7akp6ry-1023098703070.asia-southeast1.run.app/';

const KOTLIN_FILE_DESCRIPTIONS: Record<string, string> = {
  'MainActivity.kt': 'In-app WebView host, draggable auto-hiding Arrow bar (Desktop Mode + Refresh), cookie bootstrap & menu.',
  'MtiBridge.kt': 'JavaScript bridge for Desktop Mode, downloads, printing, sharing, clipboard & toasts.',
  'MtiConfig.kt': 'App constants, Desktop UA builder, saved Arrow coordinates & SharedPreferences persistence.',
  'MtiDownloadHelper.kt': 'DownloadManager, MediaStore PDF/CSV saving & Android PrintManager A4 export.',
  'MtiNetworkHelper.kt': 'Fast connectivity check via ConnectivityManager & NetworkCapabilities.',
  'MtiOfflineView.kt': 'Offline & error recovery view with Retry, Server Switcher, Call & WhatsApp actions.',
  'MtiSplashView.kt': 'Animated navy & gold launch splash overlay featuring the official MTI emblem.',
  'MtiWebClients.kt': 'Desktop/Mobile viewport lock, auth redirects & keeps all links inside the APK.',
};

const INCLUDED_MODULES = [
  { label: 'Flight Search & Booking', sub: 'Multi-class, Explore Fares, Duffel ZZ filtered', icon: Plane, tone: 'from-sky-500 to-blue-600' },
  { label: 'Hotels & Stays', sub: 'Room selection, taxes & agent pricing', icon: Hotel, tone: 'from-indigo-500 to-violet-600' },
  { label: 'Tours & Holiday Packages', sub: 'Curated itineraries & custom requests', icon: Compass, tone: 'from-amber-500 to-orange-600' },
  { label: 'Visa Directory & KYC', sub: 'Document upload via Camera & Gallery', icon: FileCheck2, tone: 'from-purple-500 to-fuchsia-600' },
  { label: 'Gift Cards & Club Limitless', sub: 'Vouchers, loyalty tiers & redemptions', icon: Gift, tone: 'from-pink-500 to-rose-600' },
  { label: 'Wallet & Advance Deposits', sub: 'Top-up requests, slip uploads & history', icon: Wallet, tone: 'from-teal-500 to-emerald-600' },
  { label: 'Manual Payment Gateways', sub: 'Admin-added bank accounts & mobile wallets', icon: CreditCard, tone: 'from-violet-600 to-pink-600' },
  { label: 'Base-Only Agent Pricing', sub: 'Consistent flight & hotel totals everywhere', icon: Users, tone: 'from-cyan-600 to-blue-600' },
  { label: 'E-Ticket & Receipt PDFs', sub: 'MTI-branded native save & A4 print export', icon: FileText, tone: 'from-emerald-600 to-teal-600' },
  { label: 'Full Business Admin Panel', sub: 'Live catalog, users, approvals & APK center', icon: ShieldCheck, tone: 'from-[#00026E] to-indigo-700' },
  { label: 'Ops & Ticketing Desks', sub: 'PNR issuance, void/refund & queue control', icon: Ticket, tone: 'from-orange-500 to-rose-600' },
  { label: 'Live Support & Inquiries', sub: 'Real-time chat, Call & WhatsApp handoff', icon: Headphones, tone: 'from-blue-600 to-cyan-500' },
];

export const AdminApkPanel: React.FC = () => {
  const [info, setInfo] = useState<ApkInfoResponse | null>(null);
  const [desktopInfo, setDesktopInfo] = useState<DesktopInfoResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<
    'link' | 'appUrl' | 'sha' | 'cmd' | 'winLink' | 'winAppUrl' | 'winSha' | 'winCmd' | null
  >(null);

  const loadInfo = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [apkRes, winRes] = await Promise.allSettled([
        fetch('/api/app/apk/info', { cache: 'no-store' }),
        fetch('/api/app/desktop/info', { cache: 'no-store' }),
      ]);

      if (apkRes.status === 'fulfilled') {
        const data = (await apkRes.value.json()) as ApkInfoResponse;
        if (!apkRes.value.ok || !data.ok) {
          setInfo(null);
          setError(data.error || 'Unable to load Android APK metadata.');
        } else {
          setInfo(data);
        }
      } else {
        setInfo(null);
        setError('Failed to reach the APK metadata endpoint.');
      }

      if (winRes.status === 'fulfilled' && winRes.value.ok) {
        const winData = (await winRes.value.json()) as DesktopInfoResponse;
        if (winData.ok) setDesktopInfo(winData);
      } else {
        setDesktopInfo(null);
      }
    } catch {
      setInfo(null);
      setError('Failed to reach the app download metadata endpoints.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInfo();
  }, [loadInfo]);

  const liveAppUrl = info?.liveAppUrl || desktopInfo?.liveAppUrl || DEFAULT_LIVE_APP_URL;

  const fullDownloadUrl = useMemo(() => {
    const path = info?.downloadUrl || '/api/app/apk/download';
    if (typeof window === 'undefined') return path;
    return `${window.location.origin}${path}`;
  }, [info?.downloadUrl]);

  const fullDesktopDownloadUrl = useMemo(() => {
    const path = desktopInfo?.downloadUrl || '/api/app/desktop/download';
    if (typeof window === 'undefined') return path;
    return `${window.location.origin}${path}`;
  }, [desktopInfo?.downloadUrl]);

  const copyText = useCallback(
    async (
      text: string,
      field: 'link' | 'appUrl' | 'sha' | 'cmd' | 'winLink' | 'winAppUrl' | 'winSha' | 'winCmd',
    ) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedField(field);
        window.setTimeout(() => {
          setCopiedField((prev) => (prev === field ? null : prev));
        }, 2000);
      } catch {
        setCopiedField(null);
      }
    },
    [],
  );

  const formattedBuiltAt = useMemo(() => {
    if (!info?.builtAt) return '—';
    const d = new Date(info.builtAt);
    if (Number.isNaN(d.getTime())) return info.builtAt;
    return d.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }, [info?.builtAt]);

  return (
    <div className="space-y-5 w-full">
      {/* Hero Banner */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="mti-gw-hero rounded-2xl bg-gradient-to-br from-[#00026E] via-indigo-900 to-emerald-900 text-white shadow-xl border border-emerald-300/30"
      >
        <div className="mti-gw-rainbow-line h-1.5 w-full" aria-hidden="true" />
        <div className="p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0">
            <motion.div
              whileHover={{ rotate: -4, scale: 1.04 }}
              transition={{ type: 'spring', stiffness: 320, damping: 18 }}
              className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-white p-2 shadow-lg ring-2 ring-[#FCCD03]/80 flex items-center justify-center shrink-0"
            >
              <img
                src="/assets/aistudio/file_0000000061f08208baf928e3d3de02f1_0a1a4fb9.png"
                alt="Maliha Travels International"
                className="h-full w-full object-contain"
              />
            </motion.div>
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 border border-emerald-300/40 px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide text-emerald-200">
                  <span className="mti-gw-chip-pulse h-2 w-2 rounded-full bg-emerald-400" />
                  Kotlin Native APK
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FCCD03]/20 border border-[#FCCD03]/45 px-2.5 py-0.5 text-[11px] font-extrabold text-[#FCCD03]">
                  <Sparkles className="h-3 w-3" />
                  {info ? `v${info.versionName} (Build ${info.versionCode})` : 'v2.5.1 (Build 251)'}
                </span>
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                Maliha Travels (MTI) Android App Center
              </h2>
              <p className="text-xs sm:text-sm text-blue-100/90 max-w-2xl leading-relaxed">
                Install the signed pure-Kotlin (<code className="font-mono text-[#FCCD03]">.kt</code>) Android APK featuring persistent login (stays signed in on refresh, exit &amp; relaunch), direct nearby-country flight prioritization worldwide, and the draggable auto-hiding <strong>Arrow control bar</strong>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <motion.a
              whileHover={{ y: -2, scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              href={info?.downloadUrl || '/api/app/apk/download'}
              download={info?.fileName || 'Maliha-Travels-MTI-v2.5.1.apk'}
              aria-disabled={!info?.available && !loading}
              className={`mti-btn-colorful mti-cta-sheen inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#FCCD03] via-amber-300 to-yellow-400 px-5 py-3 text-sm font-extrabold text-[#00026E] shadow-lg whitespace-nowrap ${
                !info?.available && !loading ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
              }`}
            >
              <Download className="h-4 w-4" />
              <span>Download APK {info?.sizeFormatted ? `(${info.sizeFormatted})` : ''}</span>
            </motion.a>
            <motion.button
              type="button"
              whileHover={{ y: -2, scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => void copyText(fullDownloadUrl, 'link')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/40 px-4 py-3 text-xs sm:text-sm font-bold text-white whitespace-nowrap cursor-pointer shadow-md backdrop-blur-xs transition-colors"
            >
              {copiedField === 'link' ? (
                <>
                  <Check className="h-4 w-4 text-emerald-300" />
                  <span>APK Link Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>Copy APK Link</span>
                </>
              )}
            </motion.button>
            <motion.button
              type="button"
              whileHover={{ y: -2, scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => void copyText(liveAppUrl, 'appUrl')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/85 hover:bg-emerald-400 border border-emerald-200/50 px-4 py-3 text-xs sm:text-sm font-bold text-white whitespace-nowrap cursor-pointer shadow-md transition-colors"
            >
              {copiedField === 'appUrl' ? (
                <>
                  <Check className="h-4 w-4 text-white" />
                  <span>App Link Copied</span>
                </>
              ) : (
                <>
                  <Globe className="h-4 w-4" />
                  <span>Copy App Link</span>
                </>
              )}
            </motion.button>
            <motion.button
              type="button"
              whileHover={{ y: -2, scale: 1.04 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => void loadInfo()}
              disabled={loading}
              aria-label="Refresh APK details"
              className="inline-flex items-center justify-center rounded-xl bg-cyan-500 hover:bg-cyan-400 border border-cyan-200/50 p-3 text-white cursor-pointer shadow-md transition-colors disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </motion.button>
          </div>
        </div>
      </motion.section>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadInfo()}
            className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-bold text-white cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          {
            label: 'Release Version',
            value: loading ? '…' : info ? `v${info.versionName}` : '—',
            hint: info ? `Version Code ${info.versionCode}` : 'Not available',
            icon: Smartphone,
            bg: 'from-indigo-50 via-white to-blue-50 border-indigo-200',
            iconBg: 'from-indigo-600 to-blue-600',
          },
          {
            label: 'Signed APK Size',
            value: loading ? '…' : info?.sizeFormatted || '—',
            hint: info ? `${info.sizeBytes.toLocaleString()} bytes` : 'Awaiting build',
            icon: FileDown,
            bg: 'from-emerald-50 via-white to-teal-50 border-emerald-200',
            iconBg: 'from-emerald-600 to-teal-500',
          },
          {
            label: 'Android Support',
            value: loading ? '…' : info ? 'Android 7.0 – 15' : '—',
            hint: info ? 'API 24 → API 35' : '—',
            icon: Layers,
            bg: 'from-cyan-50 via-white to-sky-50 border-cyan-200',
            iconBg: 'from-cyan-600 to-sky-500',
          },
          {
            label: 'Signature Status',
            value: loading ? '…' : info?.available ? 'v2 + v3 Signed' : 'Missing',
            hint: info?.language || 'Kotlin (.kt)',
            icon: ShieldCheck,
            bg: 'from-amber-50 via-white to-yellow-50 border-amber-200',
            iconBg: 'from-amber-500 to-orange-500',
          },
        ].map((stat, idx) => {
          const Icon = stat.icon;
          return (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: idx * 0.04 }}
              className={`mti-gw-card rounded-2xl border bg-gradient-to-br ${stat.bg} p-4 shadow-xs`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                    {stat.label}
                  </p>
                  <p className="mt-1 text-lg sm:text-xl font-extrabold text-[#00026E] truncate">
                    {stat.value}
                  </p>
                  <p className="mt-0.5 text-[11px] font-semibold text-slate-600 truncate">
                    {stat.hint}
                  </p>
                </div>
                <span
                  className={`h-10 w-10 rounded-xl bg-gradient-to-br ${stat.iconBg} text-white flex items-center justify-center shrink-0 shadow-sm`}
                >
                  <Icon className="h-5 w-5" />
                </span>
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Shareable Direct APK Download Link & Live App URL Side-by-Side */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, delay: 0.05 }}
        className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/50 via-white to-emerald-50/50 p-4 sm:p-5 shadow-xs"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Direct APK Download URL */}
          <div className="space-y-1.5 min-w-0">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[#00026E]">
                <Link2 className="h-3.5 w-3.5 text-indigo-600" />
                Direct APK Download Link
              </span>
              <button
                type="button"
                onClick={() => void copyText(fullDownloadUrl, 'link')}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-2.5 py-1 text-[11px] font-extrabold text-white cursor-pointer normal-case transition-colors shrink-0"
              >
                {copiedField === 'link' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedField === 'link' ? 'Copied' : 'Copy'}</span>
              </button>
            </label>
            <div className="mti-gw-input-shell">
              <div className="mti-gw-input-inner">
                <input
                  type="text"
                  readOnly
                  value={fullDownloadUrl}
                  aria-label="Direct APK download link"
                  className="w-full font-mono text-[11px] font-bold text-[#00026E] truncate"
                />
              </div>
            </div>
          </div>

          {/* Live App URL beside Direct Download Link */}
          <div className="space-y-1.5 min-w-0">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[#00026E]">
                <Globe className="h-3.5 w-3.5 text-emerald-600" />
                Live MTI App Link (APK Server URL)
              </span>
              <button
                type="button"
                onClick={() => void copyText(liveAppUrl, 'appUrl')}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-extrabold text-white cursor-pointer normal-case transition-colors shrink-0"
              >
                {copiedField === 'appUrl' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedField === 'appUrl' ? 'Copied' : 'Copy'}</span>
              </button>
            </label>
            <div className="mti-gw-input-shell">
              <div className="mti-gw-input-inner">
                <input
                  type="text"
                  readOnly
                  value={liveAppUrl}
                  aria-label="Live MTI App Link"
                  className="w-full font-mono text-[11px] font-bold text-emerald-900 truncate"
                />
              </div>
            </div>
          </div>
        </div>
      </motion.section>

      {/* Main Content Grid: Included Modules + Build Verification */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Included Web + Mobile Modules */}
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, delay: 0.06 }}
          className="lg:col-span-7 rounded-2xl border border-indigo-200/80 bg-white/95 p-5 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-[#00026E] flex items-center gap-2">
                <Wifi className="h-4.5 w-4.5 text-emerald-600" />
                Everything Included in Web &amp; APK
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                All 12 MTI modules stay live-synced between desktop web and the Kotlin Android app.
              </p>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-extrabold text-emerald-700">
              <CheckCircle2 className="h-3.5 w-3.5" />
              100% Live Sync
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {INCLUDED_MODULES.map((mod) => {
              const Icon = mod.icon;
              return (
                <div
                  key={mod.label}
                  className="mti-gw-card flex items-start gap-3 rounded-xl border border-slate-200/90 bg-gradient-to-br from-slate-50/70 via-white to-indigo-50/30 p-3"
                >
                  <span
                    className={`h-9 w-9 rounded-lg bg-gradient-to-br ${mod.tone} text-white flex items-center justify-center shrink-0 shadow-xs`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-[#00026E] leading-snug">
                      {mod.label}
                    </p>
                    <p className="text-[11px] text-slate-600 leading-snug mt-0.5">
                      {mod.sub}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </motion.section>

        {/* Technical Metadata & Verification */}
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, delay: 0.1 }}
          className="lg:col-span-5 rounded-2xl border border-emerald-200/80 bg-gradient-to-br from-white via-slate-50/70 to-emerald-50/40 p-5 shadow-xs space-y-4"
        >
          <div>
            <h3 className="text-base font-extrabold text-[#00026E] flex items-center gap-2">
              <ShieldCheck className="h-4.5 w-4.5 text-indigo-600" />
              APK Build &amp; Integrity Details
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Verified release metadata read live from the signed binary.
            </p>
          </div>

          <dl className="divide-y divide-slate-200/80 rounded-xl border border-slate-200 bg-white text-xs">
            {[
              { label: 'App Name', value: info?.appName || 'Maliha Travels (MTI)' },
              { label: 'Package ID', value: info?.packageName || 'com.malihatravels.app', mono: true },
              { label: 'Language', value: info?.language || 'Kotlin (.kt)' },
              { label: 'Signature', value: info?.signature || 'APK Signature Scheme v2 + v3' },
              { label: 'Min / Target SDK', value: info ? `${info.minAndroid} · ${info.targetAndroid}` : 'API 24 · API 35' },
              { label: 'Built At', value: formattedBuiltAt },
              { label: 'Binary Path', value: info?.sourcePath || 'android/app/build/outputs/apk/release/maliha-travels-mti.apk', mono: true, stack: true },
            ].map((row) => (
              <div
                key={row.label}
                className={
                  row.stack
                    ? 'flex flex-col gap-1 px-3.5 py-2.5'
                    : 'flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 px-3.5 py-2.5'
                }
              >
                <dt className="font-bold text-slate-500 shrink-0">{row.label}</dt>
                <dd
                  className={`font-extrabold text-[#00026E] ${
                    row.stack ? 'font-mono text-[10.5px] leading-relaxed break-words' : row.mono ? 'font-mono text-[11px] sm:text-right break-all' : 'sm:text-right'
                  }`}
                >
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>

          {/* SHA-256 Copy Box */}
          <div className="space-y-1.5">
            <label className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600 flex items-center justify-between">
              <span>SHA-256 Checksum</span>
              <button
                type="button"
                disabled={!info?.sha256}
                onClick={() => info?.sha256 && void copyText(info.sha256, 'sha')}
                className="inline-flex items-center gap-1 text-indigo-700 hover:text-indigo-900 font-bold cursor-pointer disabled:opacity-50 normal-case"
              >
                {copiedField === 'sha' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedField === 'sha' ? 'Copied' : 'Copy'}</span>
              </button>
            </label>
            <div className="mti-gw-input-shell">
              <div className="mti-gw-input-inner">
                <input
                  type="text"
                  readOnly
                  value={info?.sha256 || (loading ? 'Calculating checksum...' : 'Unavailable')}
                  aria-label="APK SHA-256 checksum"
                  className="w-full font-mono text-[11px] font-bold text-slate-700 truncate"
                />
              </div>
            </div>
          </div>
        </motion.section>
      </div>

      {/* Bottom Row: Kotlin (.kt) Source Files + Phone Install Guide */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, delay: 0.14 }}
          className="lg:col-span-7 rounded-2xl border border-violet-200/80 bg-white/95 p-5 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-[#00026E] flex items-center gap-2">
                <Code2 className="h-4.5 w-4.5 text-violet-600" />
                Kotlin (<code className="font-mono text-violet-700">.kt</code>) Source Files in <code className="font-mono text-xs text-slate-600">android/app/</code>
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Native Android source package <code className="font-mono text-[11px] text-slate-700">com.malihatravels.app</code> compiled cleanly with <code className="font-mono text-[11px] text-slate-700">kotlinc</code>.
              </p>
            </div>
            <span className="rounded-full bg-violet-50 border border-violet-200 px-2.5 py-1 text-[11px] font-extrabold text-violet-700">
              {info?.kotlinFiles?.length ?? 8} .kt Files
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(info?.kotlinFiles?.length ? info.kotlinFiles : Object.keys(KOTLIN_FILE_DESCRIPTIONS)).map((fileName) => (
              <div
                key={fileName}
                className="rounded-xl border border-violet-100 bg-gradient-to-br from-violet-50/50 via-white to-indigo-50/30 p-3 flex flex-col gap-1"
              >
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center rounded-md bg-violet-600 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-white">
                    KT
                  </span>
                  <span className="font-mono text-xs font-extrabold text-[#00026E] truncate">
                    {fileName}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 leading-snug">
                  {KOTLIN_FILE_DESCRIPTIONS[fileName] || 'Compiled native Kotlin module.'}
                </p>
              </div>
            ))}
          </div>
        </motion.section>

        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, delay: 0.18 }}
          className="lg:col-span-5 rounded-2xl border border-amber-200/80 bg-gradient-to-br from-amber-50/50 via-white to-orange-50/40 p-5 shadow-xs space-y-4"
        >
          <div>
            <h3 className="text-base font-extrabold text-[#00026E] flex items-center gap-2">
              <Smartphone className="h-4.5 w-4.5 text-amber-600" />
              How to Install on Android
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Ready for direct installation on Android 7.0 through Android 15 devices.
            </p>
          </div>

          <ol className="space-y-2.5">
            {[
              {
                step: '1',
                title: 'Download the APK',
                desc: 'Tap the gold Download APK button above or share the direct link to your Android phone.',
                badge: 'from-indigo-600 to-blue-600',
              },
              {
                step: '2',
                title: 'Allow Unknown Sources',
                desc: 'Open the downloaded file and allow your browser or file manager to install apps from this source.',
                badge: 'from-emerald-600 to-teal-500',
              },
              {
                step: '3',
                title: 'Launch & Sign In',
                desc: 'Open Maliha Travels and log in with your Customer, Agent, Operations, or Admin account.',
                badge: 'from-amber-500 to-orange-600',
              },
            ].map((item) => (
              <li
                key={item.step}
                className="flex items-start gap-3 rounded-xl border border-amber-200/70 bg-white p-3"
              >
                <span
                  className={`h-7 w-7 rounded-lg bg-gradient-to-br ${item.badge} text-white text-xs font-extrabold flex items-center justify-center shrink-0 shadow-xs`}
                >
                  {item.step}
                </span>
                <div>
                  <p className="text-xs font-extrabold text-[#00026E]">{item.title}</p>
                  <p className="text-[11px] text-slate-600 leading-snug mt-0.5">{item.desc}</p>
                </div>
              </li>
            ))}
          </ol>

          <div className="rounded-xl border border-indigo-200/70 bg-indigo-50/70 p-3 text-[11px] text-indigo-950 leading-relaxed space-y-1.5">
            <p>
              <strong className="font-extrabold">Movable Auto-Hiding Arrow Bar:</strong> Both <span className="font-mono font-bold">Desktop</span> Mode and Refresh (<span className="font-mono font-bold">↻</span>) stay neatly tucked inside the floating navy/gold Arrow (<span className="font-mono font-bold">‹</span>) button. Tap the Arrow to show both buttons—they automatically tuck back after <strong>3 seconds</strong> (or tap Arrow again to hide immediately). Drag the Arrow anywhere on screen and its position is saved automatically.
            </p>
            <p>
              <strong className="font-extrabold">What&apos;s New in v2.5.1 (Build 251):</strong> Adds native <span className="font-mono font-bold">pdf.js</span> high-DPI canvas rendering inside the <strong>PDF Frame</strong> viewer so e-tickets, vouchers, and slips render reliably inside the Android APK WebView; adds the colorful animated <strong>Maliha Travels International - MTI</strong> header &amp; logo; fixes first-time login &amp; Staff/Manager creation; and adds the Domestic vs International flight booking form toggle.
            </p>
            <p>
              <strong className="font-extrabold">Direct Update Notice:</strong> Uses package ID <span className="font-mono font-bold">com.malihatravels.app</span> and higher version code (<span className="font-mono font-bold">251</span>). If Android reports a signing-key conflict with an older build whose keystore is no longer stored, uninstall the older APK once before installing <span className="font-mono font-bold">v2.5.1</span>.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-600">
              <span className="inline-flex items-center gap-1">
                <Terminal className="h-3.5 w-3.5 text-slate-700" />
                Rebuild Command
              </span>
              <button
                type="button"
                onClick={() => void copyText('bash android/build-apk.sh', 'cmd')}
                className="inline-flex items-center gap-1 text-indigo-700 hover:text-indigo-900 font-bold cursor-pointer"
              >
                {copiedField === 'cmd' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedField === 'cmd' ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <div className="rounded-xl bg-[#00026E] px-3.5 py-2.5 font-mono text-[11px] font-bold text-[#FCCD03]">
              bash android/build-apk.sh
            </div>
          </div>
        </motion.section>
      </div>

      {/* Dedicated Windows Desktop App (.exe) Download & Installer Section */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, delay: 0.06 }}
        className="rounded-2xl border border-sky-200/90 bg-white shadow-lg overflow-hidden"
      >
        <div className="bg-gradient-to-br from-slate-900 via-sky-950 to-blue-900 text-white p-5 sm:p-7">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 min-w-0">
              <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-sky-400/25 to-blue-500/30 border border-sky-300/40 flex items-center justify-center shrink-0 shadow-lg p-1.5 overflow-hidden">
                <img src="/icon-192.png" alt="Maliha Travels MTI Logo" className="h-full w-full object-contain rounded-xl" />
              </div>
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-400/20 border border-sky-300/40 px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide text-sky-100">
                    <HardDrive className="h-3 w-3" />
                    Windows Desktop App (.exe)
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#FCCD03]/20 border border-[#FCCD03]/45 px-2.5 py-0.5 text-[11px] font-extrabold text-[#FCCD03]">
                    <Sparkles className="h-3 w-3" />
                    {desktopInfo ? `v${desktopInfo.versionName} (Build ${desktopInfo.versionCode})` : 'v2.5.2 (Build 252)'}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/15 border border-emerald-300/35 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
                    Windows 10 / 11 · 64-bit
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                  Maliha Travels International — MTI (.exe)
                </h2>
                <p className="text-xs sm:text-sm text-sky-100/90 max-w-2xl leading-relaxed">
                  Install the standalone Windows desktop executable (<code className="font-mono text-[#FCCD03]">.exe</code>) on any PC or laptop. Features the official multi-resolution MTI shield logo, animated Royal Navy &amp; Gold Windows 10/11 titlebar, animated splash screen, Desktop &amp; Start Menu shortcuts, and permanent login profile.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <motion.a
                whileHover={{ y: -2, scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                href={desktopInfo?.downloadUrl || '/api/app/desktop/download'}
                download={desktopInfo?.fileName || 'Maliha-Travels-MTI-Setup-v2.5.2.exe'}
                aria-disabled={!desktopInfo?.available && !loading}
                className={`mti-btn-colorful mti-cta-sheen inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-sky-300 via-cyan-300 to-teal-300 px-5 py-3 text-sm font-extrabold text-slate-950 shadow-lg whitespace-nowrap ${
                  !desktopInfo?.available && !loading ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
                }`}
              >
                <Download className="h-4 w-4" />
                <span>Download .exe {desktopInfo?.sizeFormatted ? `(${desktopInfo.sizeFormatted})` : ''}</span>
              </motion.a>
              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => void copyText(fullDesktopDownloadUrl, 'winLink')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200/40 bg-white/10 hover:bg-white/20 px-4 py-3 text-xs font-extrabold text-white cursor-pointer whitespace-nowrap"
              >
                {copiedField === 'winLink' ? <Check className="h-4 w-4 text-emerald-300" /> : <Link2 className="h-4 w-4" />}
                <span>{copiedField === 'winLink' ? 'Copied .exe Link!' : 'Copy .exe Link'}</span>
              </motion.button>
              <motion.button
                type="button"
                whileHover={{ y: -2, scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => void copyText(liveAppUrl, 'winAppUrl')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#FCCD03]/45 bg-[#FCCD03]/15 hover:bg-[#FCCD03]/25 px-4 py-3 text-xs font-extrabold text-[#FCCD03] cursor-pointer whitespace-nowrap"
              >
                {copiedField === 'winAppUrl' ? <Check className="h-4 w-4 text-emerald-300" /> : <Globe className="h-4 w-4" />}
                <span>{copiedField === 'winAppUrl' ? 'Copied App URL!' : 'Copy App URL'}</span>
              </motion.button>
            </div>
          </div>
        </div>

        <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { label: 'Installer File', value: desktopInfo?.fileName || 'Maliha-Travels-MTI-Setup-v2.5.2.exe' },
                { label: 'Architecture', value: desktopInfo?.architecture || '64-bit (x86-64 PE32+ GUI)' },
                { label: 'Target OS', value: desktopInfo?.platform || 'Windows 10 / 11' },
                { label: 'Binary Size', value: desktopInfo?.sizeFormatted || '—' },
                { label: 'Engine / Language', value: desktopInfo?.language || 'Go + Win32 + DWM Animated Titlebar' },
                { label: 'Session Storage', value: 'Dedicated DesktopProfile (Never Auto-Logout)' },
              ].map((item) => (
                <div key={item.label} className="rounded-xl border border-slate-200/80 bg-slate-50/75 px-3.5 py-2.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{item.label}</p>
                  <p className="text-xs font-extrabold text-[#00026E] mt-0.5 break-all">{item.value}</p>
                </div>
              ))}
            </div>

            {desktopInfo?.sha256 && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">SHA-256 Checksum (.exe)</p>
                  <p className="font-mono text-[11px] text-slate-800 break-all mt-0.5">{desktopInfo.sha256}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void copyText(desktopInfo.sha256, 'winSha')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-3 py-1.5 text-[11px] font-bold text-[#00026E] shrink-0 cursor-pointer"
                >
                  {copiedField === 'winSha' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedField === 'winSha' ? 'Copied' : 'Copy SHA'}</span>
                </button>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-extrabold text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <Terminal className="h-3.5 w-3.5 text-slate-700" />
                  Rebuild Windows .exe Command
                </span>
                <button
                  type="button"
                  onClick={() => void copyText('bash desktop/windows/build-win-exe.sh', 'winCmd')}
                  className="inline-flex items-center gap-1 text-sky-700 hover:text-sky-900 font-bold cursor-pointer"
                >
                  {copiedField === 'winCmd' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedField === 'winCmd' ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <div className="rounded-xl bg-slate-900 px-3.5 py-2.5 font-mono text-[11px] font-bold text-sky-300">
                bash desktop/windows/build-win-exe.sh
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 space-y-3">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
              How to Install on Windows PC / Laptop
            </h3>
            <ol className="space-y-2.5">
              {[
                {
                  step: '1',
                  title: 'Download the .exe file',
                  desc: 'Click "Download .exe" above (or copy & share the direct .exe link with your staff or clients).',
                },
                {
                  step: '2',
                  title: 'Run Maliha-Travels-MTI-Setup-v2.5.2.exe',
                  desc: 'Double-click the file on Windows 10 or 11. If SmartScreen shows a notice for an unsigned installer, click "More info" → "Run anyway".',
                },
                {
                  step: '3',
                  title: 'Click "Yes" to Install & Launch',
                  desc: 'Adds Desktop & Start Menu shortcuts, permanent login storage, and an Uninstall entry in Windows Apps & Features. Click "No" to run directly in portable mode.',
                },
              ].map((item) => (
                <li key={item.step} className="flex items-start gap-3 rounded-xl border border-slate-200/80 bg-sky-50/40 p-3">
                  <span className="h-6 w-6 rounded-full bg-gradient-to-br from-sky-600 to-blue-800 text-white text-[11px] font-black flex items-center justify-center shrink-0">
                    {item.step}
                  </span>
                  <div>
                    <p className="text-xs font-extrabold text-[#00026E]">{item.title}</p>
                    <p className="text-[11px] text-slate-600 leading-snug mt-0.5">{item.desc}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </motion.section>
    </div>
  );
};
