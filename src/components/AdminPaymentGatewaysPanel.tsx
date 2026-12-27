import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Check,
  Copy,
  CreditCard,
  Edit3,
  Eye,
  EyeOff,
  FileCheck2,
  Landmark,
  Layers,
  Plus,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  getEffectiveManualPaymentGateways,
  MANUAL_PAYMENT_GATEWAY_THEMES,
  sanitizeManualPaymentGateway,
  sanitizeManualPaymentGateways,
  validateManualPaymentGatewayInput,
} from '../lib/businessLogic.ts';
import type {
  BusinessSettings,
  ManualPaymentGateway,
  ManualPaymentGatewayAudience,
  ManualPaymentGatewayTheme,
  ManualPaymentGatewayType,
} from '../lib/types.ts';
import { PaymentLogo } from './PaymentLogos.tsx';
import { AnimatedSelectField } from './AnimatedFormControls.tsx';

interface AdminPaymentGatewaysPanelProps {
  settings: BusinessSettings;
  saving?: boolean;
  onSaveGateways: (nextGateways: ManualPaymentGateway[], noticeMessage: string) => Promise<void>;
}

const GATEWAY_TYPE_OPTIONS: ReadonlyArray<{
  value: ManualPaymentGatewayType;
  label: string;
  sub: string;
  icon: typeof Landmark;
  grad: string;
}> = [
  { value: 'bank', label: 'Bank Account', sub: 'NPSB / RTGS / BEFTN', icon: Landmark, grad: 'from-blue-600 to-indigo-700' },
  { value: 'mfs', label: 'MFS Wallet', sub: 'bKash / Nagad / Rocket', icon: Smartphone, grad: 'from-pink-600 to-rose-600' },
  { value: 'card', label: 'Card / Link', sub: 'Manual POS / Pay Link', icon: CreditCard, grad: 'from-amber-500 to-orange-600' },
  { value: 'other', label: 'Other Channel', sub: 'Cash Desk / Cheque / Wire', icon: Layers, grad: 'from-violet-600 to-purple-700' },
];

const AUDIENCE_OPTIONS: ReadonlyArray<{
  value: ManualPaymentGatewayAudience;
  label: string;
  sub: string;
  grad: string;
}> = [
  { value: 'all', label: 'Users & Agents', sub: 'Visible to everyone', grad: 'from-emerald-600 to-teal-600' },
  { value: 'customer', label: 'Users Only', sub: 'Retail travelers only', grad: 'from-sky-600 to-blue-600' },
  { value: 'agent', label: 'Agents Only', sub: 'Approved B2B agents', grad: 'from-fuchsia-600 to-violet-700' },
];

const LOGO_BRAND_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
  description: string;
  badge: string;
}> = [
  { value: 'bank', label: 'Generic Bank', description: 'Corporate bank transfer emblem', badge: 'Bank' },
  { value: 'npsb', label: 'NPSB', description: 'Instant inter-bank switch network', badge: 'Instant' },
  { value: 'brac', label: 'BRAC Bank', description: 'BRAC Bank Astha / corporate', badge: 'Bank' },
  { value: 'ebl', label: 'Eastern Bank', description: 'EBL Skybanking / corporate', badge: 'Bank' },
  { value: 'bkash', label: 'bKash', description: 'bKash merchant / personal MFS', badge: 'MFS' },
  { value: 'nagad', label: 'Nagad', description: 'Nagad merchant / personal MFS', badge: 'MFS' },
  { value: 'rocket', label: 'Rocket', description: 'DBBL Rocket mobile banking', badge: 'MFS' },
  { value: 'upay', label: 'upay', description: 'UCB upay mobile wallet', badge: 'MFS' },
  { value: 'tap', label: 'Tap', description: 'Trust Axiata pay wallet', badge: 'MFS' },
  { value: 'nexus', label: 'DBBL Nexus', description: 'Dutch-Bangla Nexus / NexusPay', badge: 'Card' },
  { value: 'card', label: 'Card / Link', description: 'POS / manual payment link', badge: 'Card' },
];

const QUICK_TEMPLATES: ReadonlyArray<Partial<ManualPaymentGateway> & { templateLabel: string }> = [
  {
    templateLabel: 'City Bank PLC',
    label: 'City Bank PLC (Corporate)',
    type: 'bank',
    providerName: 'The City Bank PLC',
    accountName: 'Maliha Travels International',
    accountNumber: '',
    branch: 'Gulshan Avenue Branch, Dhaka',
    routingNumber: '225261729',
    swiftCode: 'CIBLBDDH',
    instructions: 'Transfer via Citytouch, NPSB or RTGS and attach your deposit slip with reference ID.',
    badge: 'City Bank',
    theme: 'rose',
    audience: 'all',
    logoBrand: 'bank',
  },
  {
    templateLabel: 'Dutch-Bangla Bank',
    label: 'DBBL Corporate Account',
    type: 'bank',
    providerName: 'Dutch-Bangla Bank PLC',
    accountName: 'Maliha Travels International',
    accountNumber: '',
    branch: 'Banani Branch, Dhaka',
    routingNumber: '090260433',
    swiftCode: 'DBBLBDDH',
    instructions: 'Send via NexusPay, NPSB, BEFTN or branch deposit and upload the slip.',
    badge: 'DBBL',
    theme: 'violet',
    audience: 'all',
    logoBrand: 'nexus',
  },
  {
    templateLabel: 'Islami Bank PLC',
    label: 'Islami Bank Bangladesh PLC',
    type: 'bank',
    providerName: 'Islami Bank Bangladesh PLC',
    accountName: 'Maliha Travels International',
    accountNumber: '',
    branch: 'Motijheel Local Office, Dhaka',
    routingNumber: '125275024',
    swiftCode: 'IBBLBDDH',
    instructions: 'Send via CellFin, NPSB or branch transfer, then submit TrxID & deposit slip.',
    badge: 'IBBL',
    theme: 'emerald',
    audience: 'all',
    logoBrand: 'bank',
  },
  {
    templateLabel: 'bKash Agent / Personal',
    label: 'bKash Direct (Send Money / Agent)',
    type: 'mfs',
    providerName: 'bKash',
    accountName: 'Maliha Travels International',
    accountNumber: '',
    instructions: 'Send exact amount to this bKash number, then enter your sender number, TrxID and screenshot.',
    badge: 'bKash',
    theme: 'rose',
    audience: 'all',
    logoBrand: 'bkash',
  },
  {
    templateLabel: 'Nagad Direct',
    label: 'Nagad Direct Transfer',
    type: 'mfs',
    providerName: 'Nagad',
    accountName: 'Maliha Travels International',
    accountNumber: '',
    instructions: 'Complete payment to this Nagad number and attach your TrxID screenshot for verification.',
    badge: 'Nagad',
    theme: 'amber',
    audience: 'all',
    logoBrand: 'nagad',
  },
  {
    templateLabel: 'Agent B2B Bank',
    label: 'Agent Settlement Bank Account',
    type: 'bank',
    providerName: 'Prime Bank PLC',
    accountName: 'Maliha Travels International — B2B',
    accountNumber: '',
    branch: 'Banani Branch, Dhaka',
    routingNumber: '170260437',
    swiftCode: 'PRBLBDDH',
    instructions: 'Dedicated B2B Agent top-up and ticket settlement account. Attach bank slip for instant approval.',
    badge: 'B2B Only',
    theme: 'cyan',
    audience: 'agent',
    logoBrand: 'bank',
  },
];

function buildBlankDraft(order: number, companyName: string): ManualPaymentGateway {
  return {
    id: `gw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    label: '',
    type: 'bank',
    providerName: '',
    accountName: companyName || 'Maliha Travels International',
    accountNumber: '',
    branch: '',
    routingNumber: '',
    swiftCode: '',
    instructions: 'Complete transfer, then enter your reference TrxID and upload your payment slip.',
    badge: 'Bank',
    theme: 'navy',
    audience: 'all',
    requireTrxId: true,
    requireSlip: true,
    active: true,
    displayOrder: order,
    logoBrand: 'bank',
  };
}

function AnimatedToggle({
  checked,
  onChange,
  label,
  sub,
  accentClass = 'from-emerald-500 to-teal-500',
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  sub?: string;
  accentClass?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`group w-full flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
        checked
          ? 'border-emerald-300 bg-gradient-to-r from-emerald-50/90 via-white to-cyan-50/80 shadow-xs'
          : 'border-slate-200 bg-slate-50/80 hover:border-indigo-200'
      }`}
    >
      <div className="min-w-0">
        <span className="block text-xs font-extrabold text-[#00026E]">{label}</span>
        {sub && <span className="block text-[10.5px] text-slate-500">{sub}</span>}
      </div>
      <span
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-all duration-300 ${
          checked ? `bg-gradient-to-r ${accentClass} shadow-inner` : 'bg-slate-300'
        }`}
      >
        <motion.span
          layout
          transition={{ type: 'spring', stiffness: 520, damping: 32 }}
          className={`h-5 w-5 rounded-full bg-white shadow-sm flex items-center justify-center ${
            checked ? 'ml-auto' : 'mr-auto'
          }`}
        >
          {checked && <Check className="h-3 w-3 text-emerald-600" />}
        </motion.span>
      </span>
    </button>
  );
}

export function AdminPaymentGatewaysPanel({
  settings,
  saving = false,
  onSaveGateways,
}: AdminPaymentGatewaysPanelProps) {
  const gateways = useMemo(
    () => getEffectiveManualPaymentGateways(settings),
    [settings],
  );

  const [filterType, setFilterType] = useState<'all' | ManualPaymentGatewayType>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ManualPaymentGateway>(() =>
    buildBlankDraft(gateways.length, settings.companyName),
  );
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState('');

  const filteredGateways = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return gateways.filter((gw) => {
      if (filterType !== 'all' && gw.type !== filterType) return false;
      if (!q) return true;
      return (
        gw.label.toLowerCase().includes(q) ||
        gw.providerName.toLowerCase().includes(q) ||
        gw.accountName.toLowerCase().includes(q) ||
        gw.accountNumber.toLowerCase().includes(q) ||
        (gw.branch ?? '').toLowerCase().includes(q) ||
        (gw.routingNumber ?? '').toLowerCase().includes(q)
      );
    });
  }, [gateways, filterType, searchTerm]);

  const stats = useMemo(() => {
    const active = gateways.filter((g) => g.active);
    return {
      total: gateways.length,
      activeCount: active.length,
      bankCount: active.filter((g) => g.type === 'bank').length,
      mfsCount: active.filter((g) => g.type === 'mfs' || g.type === 'other' || g.type === 'card').length,
      agentVisible: active.filter((g) => g.audience === 'all' || g.audience === 'agent').length,
    };
  }, [gateways]);

  const openCreateForm = (template?: Partial<ManualPaymentGateway>) => {
    const base = buildBlankDraft(gateways.length, settings.companyName);
    setEditingId(null);
    setDraft(
      template
        ? {
            ...base,
            ...template,
            id: base.id,
            accountName: template.accountName || settings.companyName || 'Maliha Travels International',
            active: true,
            requireTrxId: template.requireTrxId !== false,
            requireSlip: template.requireSlip !== false,
            displayOrder: gateways.length,
          }
        : base,
    );
    setFormErrors([]);
    setEditorOpen(true);
  };

  const openEditForm = (gw: ManualPaymentGateway) => {
    setEditingId(gw.id);
    setDraft({ ...gw });
    setFormErrors([]);
    setEditorOpen(true);
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateManualPaymentGatewayInput(draft);
    if (!validation.valid) {
      setFormErrors(validation.errors);
      return;
    }
    const clean = sanitizeManualPaymentGateway(draft, editingId ? draft.displayOrder : gateways.length);
    if (!clean) {
      setFormErrors(['Please fill in valid gateway details before saving.']);
      return;
    }
    const nextList = editingId
      ? gateways.map((g) => (g.id === editingId ? { ...clean, id: editingId } : g))
      : [...gateways, clean];
    await onSaveGateways(
      sanitizeManualPaymentGateways(nextList),
      editingId
        ? `Updated payment gateway "${clean.label}" — live for ${clean.audience === 'all' ? 'Users & Agents' : clean.audience === 'agent' ? 'Agents' : 'Users'}.`
        : `Added new payment gateway "${clean.label}" — now live on checkout & deposit screens.`,
    );
    setEditorOpen(false);
    setEditingId(null);
    setFormErrors([]);
  };

  const handleToggleActive = async (gw: ManualPaymentGateway) => {
    const nextList = gateways.map((item) =>
      item.id === gw.id ? { ...item, active: !item.active } : item,
    );
    await onSaveGateways(
      sanitizeManualPaymentGateways(nextList),
      `"${gw.label}" is now ${!gw.active ? 'ACTIVE and visible' : 'HIDDEN'} at checkout.`,
    );
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= gateways.length) return;
    const copy = [...gateways];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    await onSaveGateways(
      sanitizeManualPaymentGateways(copy.map((g, i) => ({ ...g, displayOrder: i }))),
      `Reordered "${moved.label}".`,
    );
  };

  const handleDuplicate = async (gw: ManualPaymentGateway) => {
    const dup: ManualPaymentGateway = {
      ...gw,
      id: `gw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      label: `${gw.label} (Copy)`.slice(0, 80),
      displayOrder: gateways.length,
    };
    await onSaveGateways(
      sanitizeManualPaymentGateways([...gateways, dup]),
      `Duplicated "${gw.label}". Click Edit to update account details.`,
    );
  };

  const handleDelete = async (gw: ManualPaymentGateway) => {
    const nextList = gateways.filter((item) => item.id !== gw.id);
    setDeleteConfirmId(null);
    await onSaveGateways(
      sanitizeManualPaymentGateways(nextList),
      `Removed payment gateway "${gw.label}".`,
    );
  };

  const handleCopyPreview = (key: string, value: string) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => undefined);
    setCopiedId(key);
    setTimeout(() => setCopiedId((prev) => (prev === key ? '' : prev)), 1500);
  };

  const previewTheme = MANUAL_PAYMENT_GATEWAY_THEMES[draft.theme] ?? MANUAL_PAYMENT_GATEWAY_THEMES.navy;

  return (
    <div className="space-y-6">
      {/* Colourful Animated Hero Header */}
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="mti-gw-hero rounded-3xl bg-gradient-to-br from-[#00026E] via-indigo-900 to-violet-900 text-white shadow-xl border border-indigo-400/40"
      >
        <div className="h-1.5 w-full mti-gw-rainbow-line" />
        <div className="p-5 sm:p-7 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-1.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-lg bg-white/15 border border-white/25 px-3 py-1 text-[10.5px] font-extrabold uppercase tracking-wider text-[#FCCD03]">
              <Sparkles className="h-3.5 w-3.5" />
              Live Manual Gateway &amp; Bank Manager
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight">
              Custom Payment Gateways &amp; Bank Accounts
            </h2>
            <p className="text-xs sm:text-sm text-indigo-100 leading-relaxed">
              Manually add corporate bank accounts, MFS wallets, or payment channels here. Every active gateway syncs instantly to Users and Travel Agents during both Booking Checkout and Wallet Advance Deposits.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <motion.button
              type="button"
              whileHover={{ scale: 1.03, y: -2 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => openCreateForm()}
              className="mti-btn-colorful mti-cta-sheen rounded-2xl px-5 py-3 text-xs sm:text-sm font-extrabold text-[#00026E] shadow-lg inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add Bank / Gateway
            </motion.button>
          </div>
        </div>
      </motion.div>

      {/* Animated KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {[
          {
            label: 'Total Gateways',
            value: stats.total,
            sub: `${stats.activeCount} active live`,
            icon: Layers,
            grad: 'from-indigo-600 to-blue-600',
            bg: 'from-indigo-50 via-white to-blue-50 border-indigo-200/80',
          },
          {
            label: 'Active Bank Accounts',
            value: stats.bankCount,
            sub: 'NPSB / RTGS / BEFTN',
            icon: Landmark,
            grad: 'from-emerald-600 to-teal-500',
            bg: 'from-emerald-50 via-white to-teal-50 border-emerald-200/80',
          },
          {
            label: 'MFS & Custom Channels',
            value: stats.mfsCount,
            sub: 'Direct wallet / manual',
            icon: Smartphone,
            grad: 'from-rose-500 to-pink-600',
            bg: 'from-rose-50 via-white to-pink-50 border-rose-200/80',
          },
          {
            label: 'Visible to Agents',
            value: stats.agentVisible,
            sub: 'B2B checkout & top-up',
            icon: Users,
            grad: 'from-violet-600 to-fuchsia-600',
            bg: 'from-violet-50 via-white to-fuchsia-50 border-violet-200/80',
          },
        ].map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <motion.div
              key={kpi.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.05, duration: 0.24 }}
              className={`mti-gw-card rounded-2xl border bg-gradient-to-br ${kpi.bg} p-4 flex items-center justify-between gap-3 shadow-xs`}
            >
              <div className="min-w-0">
                <p className="text-[10.5px] font-extrabold uppercase tracking-wide text-slate-500">
                  {kpi.label}
                </p>
                <p className="text-2xl font-black text-[#00026E] tabular-nums mt-0.5">
                  {kpi.value}
                </p>
                <p className="text-[11px] font-semibold text-slate-600 truncate">{kpi.sub}</p>
              </div>
              <span
                className={`h-11 w-11 rounded-2xl bg-gradient-to-br ${kpi.grad} text-white flex items-center justify-center shadow-md shrink-0`}
              >
                <Icon className="h-5 w-5" />
              </span>
            </motion.div>
          );
        })}
      </div>

      {/* Quick-Add Templates Strip */}
      <div className="mti-fare-list-bg rounded-2xl border border-indigo-200/80 p-4 sm:p-5 space-y-3 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[#00026E]">
            <Building2 className="h-4 w-4 text-fuchsia-600" />
            <h3 className="text-xs sm:text-sm font-extrabold">Quick-Add Bank &amp; Wallet Templates</h3>
          </div>
          <span className="text-[11px] font-semibold text-slate-500">
            Click any template to prefill &amp; add account number
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {QUICK_TEMPLATES.map((tpl) => {
            const theme = MANUAL_PAYMENT_GATEWAY_THEMES[tpl.theme ?? 'navy'];
            return (
              <motion.button
                key={tpl.templateLabel}
                type="button"
                whileHover={{ y: -2, scale: 1.03 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => openCreateForm(tpl)}
                className={`inline-flex items-center gap-2 rounded-xl border ${theme.border} bg-gradient-to-r ${theme.softBg} px-3.5 py-2 text-xs font-extrabold text-[#00026E] shadow-xs cursor-pointer`}
              >
                <span className={`h-2.5 w-2.5 rounded-full bg-gradient-to-r ${theme.gradient}`} />
                <span>+ {tpl.templateLabel}</span>
              </motion.button>
            );
          })}
        </div>
      </div>

      {/* Add / Edit Animated Form Panel */}
      <AnimatePresence initial={false}>
        {editorOpen && (
          <motion.form
            key="gw-editor"
            onSubmit={handleSaveDraft}
            initial={{ opacity: 0, y: -14, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.985 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="rounded-3xl border-2 border-indigo-300/80 bg-gradient-to-br from-white via-indigo-50/45 to-amber-50/45 shadow-xl overflow-hidden"
          >
            <div className="h-1.5 w-full mti-gw-rainbow-line" />
            <div className="p-5 sm:p-7 space-y-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className={`h-11 w-11 rounded-2xl bg-gradient-to-br ${previewTheme.gradient} text-white flex items-center justify-center shadow-md`}>
                    {editingId ? <Edit3 className="h-5 w-5" /> : <Plus className="h-5 w-5" />}
                  </span>
                  <div>
                    <h3 className="text-base sm:text-lg font-extrabold text-[#00026E]">
                      {editingId ? `Edit Gateway: ${draft.label || 'Gateway'}` : 'Add New Manual Payment Gateway / Bank Account'}
                    </h3>
                    <p className="text-xs text-slate-600">
                      Fill in account details and pick a colour theme — preview updates live below.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditorOpen(false);
                    setEditingId(null);
                    setFormErrors([]);
                  }}
                  className="h-9 w-9 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 flex items-center justify-center text-slate-500 cursor-pointer"
                  aria-label="Close gateway editor"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {formErrors.length > 0 && (
                <div className="rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800 space-y-1">
                  {formErrors.map((err) => (
                    <p key={err}>• {err}</p>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
                {/* Left Form Fields */}
                <div className="xl:col-span-8 space-y-5">
                  {/* Animated Category Option Cards */}
                  <div className="space-y-2">
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-indigo-900">
                      1. Gateway Type
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {GATEWAY_TYPE_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const active = draft.type === opt.value;
                        return (
                          <motion.button
                            key={opt.value}
                            type="button"
                            data-selected={active ? 'true' : 'false'}
                            whileHover={{ y: -2 }}
                            whileTap={{ scale: 0.96 }}
                            onClick={() =>
                              setDraft((prev) => ({
                                ...prev,
                                type: opt.value,
                                logoBrand:
                                  opt.value === 'bank' && prev.logoBrand === 'bkash'
                                    ? 'bank'
                                    : opt.value === 'mfs' && prev.logoBrand === 'bank'
                                      ? 'bkash'
                                      : prev.logoBrand || (opt.value === 'bank' ? 'bank' : 'card'),
                                badge: prev.badge || (opt.value === 'bank' ? 'Bank' : opt.value === 'mfs' ? 'MFS' : 'Manual'),
                              }))
                            }
                            className={`mti-gw-card rounded-2xl border p-3 text-left cursor-pointer ${
                              active
                                ? `bg-gradient-to-br ${opt.grad} text-white border-transparent shadow-md`
                                : 'bg-white border-indigo-200/80 text-[#00026E]'
                            }`}
                          >
                            <Icon className={`h-5 w-5 mb-1.5 ${active ? 'text-[#FCCD03]' : 'text-indigo-600'}`} />
                            <span className="block text-xs font-extrabold leading-tight">{opt.label}</span>
                            <span className={`block text-[10px] mt-0.5 ${active ? 'text-white/85' : 'text-slate-500'}`}>
                              {opt.sub}
                            </span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Animated Audience Option Cards */}
                  <div className="space-y-2">
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-indigo-900">
                      2. Show To (User &amp; Agent Visibility)
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {AUDIENCE_OPTIONS.map((opt) => {
                        const active = draft.audience === opt.value;
                        return (
                          <motion.button
                            key={opt.value}
                            type="button"
                            data-selected={active ? 'true' : 'false'}
                            whileHover={{ y: -2 }}
                            whileTap={{ scale: 0.96 }}
                            onClick={() => setDraft((prev) => ({ ...prev, audience: opt.value }))}
                            className={`mti-gw-card rounded-2xl border px-3.5 py-2.5 text-left flex items-center justify-between gap-2 cursor-pointer ${
                              active
                                ? `bg-gradient-to-r ${opt.grad} text-white border-transparent shadow-md`
                                : 'bg-white border-indigo-200/80 text-[#00026E]'
                            }`}
                          >
                            <div>
                              <span className="block text-xs font-extrabold">{opt.label}</span>
                              <span className={`block text-[10px] ${active ? 'text-white/85' : 'text-slate-500'}`}>
                                {opt.sub}
                              </span>
                            </div>
                            {active && (
                              <span className="mti-check-pop h-5 w-5 rounded-full bg-white/25 flex items-center justify-center shrink-0">
                                <Check className="h-3.5 w-3.5 text-[#FCCD03]" />
                              </span>
                            )}
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Animated Colourful Input Fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                        Display Name (Shown to Users) *
                      </label>
                      <div className="mti-gw-input-shell">
                        <div className="mti-gw-input-inner">
                          <CreditCard className="h-4 w-4 text-indigo-500 shrink-0" />
                          <input
                            type="text"
                            required
                            maxLength={80}
                            value={draft.label}
                            onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                            placeholder="e.g. City Bank PLC — Corporate"
                            className="w-full text-sm font-bold text-[#00026E]"
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                        Bank / Provider Name *
                      </label>
                      <div className="mti-gw-input-shell">
                        <div className="mti-gw-input-inner">
                          <Landmark className="h-4 w-4 text-cyan-600 shrink-0" />
                          <input
                            type="text"
                            required
                            maxLength={80}
                            value={draft.providerName}
                            onChange={(e) => setDraft({ ...draft, providerName: e.target.value })}
                            placeholder="e.g. The City Bank PLC"
                            className="w-full text-sm font-bold text-[#00026E]"
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                        Account Holder / Title {draft.type === 'bank' ? '*' : ''}
                      </label>
                      <div className="mti-gw-input-shell">
                        <div className="mti-gw-input-inner">
                          <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                          <input
                            type="text"
                            required={draft.type === 'bank'}
                            maxLength={100}
                            value={draft.accountName}
                            onChange={(e) => setDraft({ ...draft, accountName: e.target.value })}
                            placeholder="Maliha Travels International"
                            className="w-full text-sm font-semibold text-[#00026E]"
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                        Account / Wallet Number *
                      </label>
                      <div className="mti-gw-input-shell">
                        <div className="mti-gw-input-inner">
                          <Wallet className="h-4 w-4 text-rose-500 shrink-0" />
                          <input
                            type="text"
                            required
                            maxLength={64}
                            value={draft.accountNumber}
                            onChange={(e) => setDraft({ ...draft, accountNumber: e.target.value })}
                            placeholder={draft.type === 'mfs' ? '017XX-XXXXXX' : 'e.g. 1402938471001'}
                            className="w-full text-sm font-mono font-extrabold text-[#00026E]"
                          />
                        </div>
                      </div>
                    </div>

                    {draft.type === 'bank' && (
                      <>
                        <div>
                          <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                            Branch Name
                          </label>
                          <div className="mti-gw-input-shell">
                            <div className="mti-gw-input-inner">
                              <Building2 className="h-4 w-4 text-violet-600 shrink-0" />
                              <input
                                type="text"
                                maxLength={100}
                                value={draft.branch || ''}
                                onChange={(e) => setDraft({ ...draft, branch: e.target.value })}
                                placeholder="e.g. Banani Branch, Dhaka"
                                className="w-full text-sm font-medium text-[#00026E]"
                              />
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                              Routing No
                            </label>
                            <div className="mti-gw-input-shell">
                              <div className="mti-gw-input-inner">
                                <input
                                  type="text"
                                  maxLength={40}
                                  value={draft.routingNumber || ''}
                                  onChange={(e) => setDraft({ ...draft, routingNumber: e.target.value })}
                                  placeholder="225261729"
                                  className="w-full text-xs font-mono font-bold text-[#00026E]"
                                />
                              </div>
                            </div>
                          </div>
                          <div>
                            <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                              SWIFT Code
                            </label>
                            <div className="mti-gw-input-shell">
                              <div className="mti-gw-input-inner">
                                <input
                                  type="text"
                                  maxLength={32}
                                  value={draft.swiftCode || ''}
                                  onChange={(e) =>
                                    setDraft({ ...draft, swiftCode: e.target.value.toUpperCase() })
                                  }
                                  placeholder="CIBLBDDH"
                                  className="w-full text-xs font-mono font-bold uppercase text-[#00026E]"
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      </>
                    )}

                    <div>
                      <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                        Short Badge Text
                      </label>
                      <div className="mti-gw-input-shell">
                        <div className="mti-gw-input-inner">
                          <input
                            type="text"
                            maxLength={24}
                            value={draft.badge || ''}
                            onChange={(e) => setDraft({ ...draft, badge: e.target.value })}
                            placeholder="Corporate / Instant / B2B"
                            className="w-full text-sm font-bold text-[#00026E]"
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                        Logo Style
                      </label>
                      <AnimatedSelectField
                        value={draft.logoBrand || (draft.type === 'bank' ? 'bank' : 'card')}
                        onChange={(val) => setDraft({ ...draft, logoBrand: val })}
                        title="Choose Payment Logo Style"
                        ariaLabel="Logo Style"
                        accent="prism"
                        searchable
                        dropdownMinWidth={290}
                        options={LOGO_BRAND_OPTIONS.map((opt) => ({
                          value: opt.value,
                          label: opt.label,
                          description: opt.description,
                          badge: opt.badge,
                          icon: <PaymentLogo id={opt.value} size="sm" />,
                        }))}
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                        Payment Instructions (Shown to Users &amp; Agents)
                      </label>
                      <div className="mti-gw-input-shell">
                        <div className="mti-gw-input-inner items-start">
                          <textarea
                            rows={2}
                            maxLength={320}
                            value={draft.instructions || ''}
                            onChange={(e) => setDraft({ ...draft, instructions: e.target.value })}
                            placeholder="e.g. Send via NPSB/RTGS/Citytouch, then enter TrxID and attach slip..."
                            className="w-full text-sm text-[#00026E] resize-none"
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Animated Theme Color Swatches */}
                  <div className="space-y-2">
                    <label className="block text-xs font-extrabold uppercase tracking-wider text-indigo-900">
                      3. Card Colour Theme
                    </label>
                    <div className="flex flex-wrap gap-2.5">
                      {(Object.keys(MANUAL_PAYMENT_GATEWAY_THEMES) as ManualPaymentGatewayTheme[]).map(
                        (themeKey) => {
                          const t = MANUAL_PAYMENT_GATEWAY_THEMES[themeKey];
                          const active = draft.theme === themeKey;
                          return (
                            <motion.button
                              key={themeKey}
                              type="button"
                              whileHover={{ scale: 1.07, y: -2 }}
                              whileTap={{ scale: 0.94 }}
                              onClick={() => setDraft({ ...draft, theme: themeKey })}
                              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-extrabold transition-all cursor-pointer ${
                                active
                                  ? `border-[#00026E] bg-white ring-2 ${t.ring} shadow-md text-[#00026E]`
                                  : 'border-slate-200 bg-white/80 text-slate-600'
                              }`}
                            >
                              <span
                                className={`h-5 w-5 rounded-full bg-gradient-to-br ${t.gradient} flex items-center justify-center shadow-xs`}
                              >
                                {active && <Check className="h-3 w-3 text-[#FCCD03]" />}
                              </span>
                              <span>{t.label}</span>
                            </motion.button>
                          );
                        },
                      )}
                    </div>
                  </div>

                  {/* Animated Toggle Switches */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <AnimatedToggle
                      checked={draft.active}
                      onChange={(next) => setDraft({ ...draft, active: next })}
                      label="Active & Visible"
                      sub="Live on checkout"
                      accentClass="from-emerald-500 to-cyan-500"
                    />
                    <AnimatedToggle
                      checked={draft.requireTrxId}
                      onChange={(next) => setDraft({ ...draft, requireTrxId: next })}
                      label="Require TrxID"
                      sub="Mandatory reference"
                      accentClass="from-indigo-600 to-violet-600"
                    />
                    <AnimatedToggle
                      checked={draft.requireSlip}
                      onChange={(next) => setDraft({ ...draft, requireSlip: next })}
                      label="Require Slip"
                      sub="Screenshot / PDF proof"
                      accentClass="from-amber-500 to-rose-500"
                    />
                  </div>
                </div>

                {/* Right Live User/Agent Preview Card */}
                <div className="xl:col-span-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-indigo-900 inline-flex items-center gap-1.5">
                      <Eye className="h-3.5 w-3.5 text-fuchsia-600" />
                      Live Checkout Preview
                    </span>
                    <span className={`rounded-lg px-2 py-0.5 text-[10px] font-extrabold uppercase ${previewTheme.badgeBg}`}>
                      {draft.audience === 'all' ? 'All Users & Agents' : draft.audience === 'agent' ? 'Agents Only' : 'Users Only'}
                    </span>
                  </div>

                  <div className={`mti-gw-card rounded-2xl border-2 ${previewTheme.border} bg-gradient-to-br ${previewTheme.softBg} overflow-hidden shadow-lg`}>
                    <div className={`h-2 w-full bg-gradient-to-r ${previewTheme.gradient}`} />
                    <div className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <PaymentLogo id={draft.logoBrand || (draft.type === 'bank' ? 'bank' : 'card')} size="md" />
                          <div className="min-w-0">
                            <p className="text-sm font-extrabold text-[#00026E] truncate">
                              {draft.label || 'Gateway Display Name'}
                            </p>
                            <p className="text-[11px] font-semibold text-slate-600 truncate">
                              {draft.providerName || 'Bank / Provider Name'}
                            </p>
                          </div>
                        </div>
                        <span className={`rounded-lg bg-gradient-to-r ${previewTheme.gradient} text-white px-2 py-0.5 text-[10px] font-extrabold uppercase shrink-0`}>
                          {draft.badge || draft.type}
                        </span>
                      </div>

                      <div className="rounded-xl bg-white/95 border border-white p-3 space-y-2 text-[11px] shadow-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400 font-semibold">Account Title</span>
                          <strong className="text-[#00026E] text-right truncate">
                            {draft.accountName || 'Account Holder'}
                          </strong>
                        </div>
                        <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5">
                          <span className="text-slate-400 font-semibold">
                            {draft.type === 'mfs' ? 'Wallet No' : 'A/C No'}
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-mono font-extrabold text-[#00026E]">
                            {draft.accountNumber || '0000-0000-0000'}
                            <button
                              type="button"
                              onClick={() => handleCopyPreview('preview', draft.accountNumber)}
                              className="rounded bg-slate-100 p-1 text-slate-600 cursor-pointer"
                            >
                              {copiedId === 'preview' ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </span>
                        </div>
                        {draft.type === 'bank' && (draft.branch || draft.routingNumber || draft.swiftCode) && (
                          <div className="border-t border-slate-100 pt-1.5 text-[10.5px] text-slate-600 space-y-0.5">
                            {draft.branch && <p>Branch: <strong>{draft.branch}</strong></p>}
                            {(draft.routingNumber || draft.swiftCode) && (
                              <p className="font-mono">
                                {draft.routingNumber && `Routing: ${draft.routingNumber}`}
                                {draft.routingNumber && draft.swiftCode ? ' · ' : ''}
                                {draft.swiftCode && `SWIFT: ${draft.swiftCode}`}
                              </p>
                            )}
                          </div>
                        )}
                      </div>

                      {draft.instructions && (
                        <p className="text-[11px] text-slate-700 leading-relaxed bg-white/70 rounded-xl px-3 py-2 border border-white">
                          {draft.instructions}
                        </p>
                      )}

                      <div className="flex flex-wrap gap-1.5 text-[10px] font-bold">
                        {draft.requireTrxId && (
                          <span className="rounded-md bg-indigo-100 text-indigo-900 px-2 py-0.5 inline-flex items-center gap-1">
                            <Check className="h-3 w-3" /> TrxID Required
                          </span>
                        )}
                        {draft.requireSlip && (
                          <span className="rounded-md bg-amber-100 text-amber-900 px-2 py-0.5 inline-flex items-center gap-1">
                            <FileCheck2 className="h-3 w-3" /> Slip Required
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-indigo-200/70">
                <button
                  type="button"
                  onClick={() => {
                    setEditorOpen(false);
                    setEditingId(null);
                    setFormErrors([]);
                  }}
                  className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-xs font-extrabold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <motion.button
                  type="submit"
                  disabled={saving}
                  whileHover={{ scale: 1.02, y: -1 }}
                  whileTap={{ scale: 0.97 }}
                  className="mti-btn-colorful mti-cta-sheen rounded-xl px-6 py-2.5 text-xs sm:text-sm font-extrabold text-[#00026E] shadow-md disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
                >
                  <Check className="h-4 w-4" />
                  {saving ? 'Saving Gateway...' : editingId ? 'Save Gateway Changes' : 'Add & Publish Gateway'}
                </motion.button>
              </div>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Filter & Search Toolbar */}
      <div className="mti-fare-list-bg rounded-2xl border border-indigo-200/80 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'all', label: `All (${gateways.length})` },
              { id: 'bank', label: `Banks (${gateways.filter((g) => g.type === 'bank').length})` },
              { id: 'mfs', label: `MFS (${gateways.filter((g) => g.type === 'mfs').length})` },
              { id: 'other', label: `Other (${gateways.filter((g) => g.type === 'other' || g.type === 'card').length})` },
            ] as const
          ).map((f) => {
            const active = filterType === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterType(f.id)}
                className={`rounded-xl px-3.5 py-2 text-xs font-extrabold border transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#00026E] via-indigo-700 to-cyan-600 text-white border-[#00026E] shadow-sm'
                    : 'bg-white text-[#00026E] border-indigo-200 hover:border-indigo-400'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div className="mti-gw-input-shell md:w-80">
          <div className="mti-gw-input-inner !py-2">
            <Search className="h-4 w-4 text-indigo-500 shrink-0" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search bank, account, routing..."
              className="w-full text-xs font-semibold text-[#00026E]"
            />
          </div>
        </div>
      </div>

      {/* Saved Gateways Grid */}
      {filteredGateways.length === 0 ? (
        <div className="rounded-3xl border-2 border-dashed border-indigo-200 bg-white/80 p-10 text-center space-y-3">
          <Landmark className="h-10 w-10 text-indigo-400 mx-auto" />
          <p className="text-sm font-extrabold text-[#00026E]">No matching payment gateways found.</p>
          <p className="text-xs text-slate-500">
            Click <strong>Add Bank / Gateway</strong> or choose a quick template above to add your first account.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredGateways.map((gw, idx) => {
            const theme = MANUAL_PAYMENT_GATEWAY_THEMES[gw.theme] ?? MANUAL_PAYMENT_GATEWAY_THEMES.navy;
            const globalIndex = gateways.findIndex((g) => g.id === gw.id);
            const isDeleting = deleteConfirmId === gw.id;

            return (
              <motion.div
                key={gw.id}
                layout
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(idx * 0.04, 0.2), duration: 0.24 }}
                className={`mti-gw-card rounded-2xl border ${theme.border} bg-gradient-to-br ${theme.softBg} overflow-hidden shadow-sm ${
                  gw.active ? '' : 'opacity-70 saturate-50'
                }`}
              >
                <div className={`h-1.5 w-full bg-gradient-to-r ${theme.gradient}`} />
                <div className="p-4 sm:p-5 space-y-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <PaymentLogo id={gw.logoBrand || (gw.type === 'bank' ? 'bank' : 'card')} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-extrabold text-[#00026E] truncate">{gw.label}</h4>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase ${
                              gw.active
                                ? 'mti-gw-chip-pulse bg-emerald-500 text-white'
                                : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {gw.active ? 'Live' : 'Hidden'}
                          </span>
                        </div>
                        <p className="text-[11px] font-semibold text-slate-600 truncate">
                          {gw.providerName} ·{' '}
                          <span className="uppercase">{gw.type}</span> ·{' '}
                          <span>
                            {gw.audience === 'all' ? 'Users & Agents' : gw.audience === 'agent' ? 'Agents Only' : 'Users Only'}
                          </span>
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleToggleActive(gw)}
                      title={gw.active ? 'Hide from checkout' : 'Activate on checkout'}
                      className={`h-8 w-8 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                        gw.active
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-700 hover:bg-emerald-100'
                          : 'bg-slate-100 border-slate-300 text-slate-500 hover:bg-white'
                      }`}
                    >
                      {gw.active ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                    </button>
                  </div>

                  <div className="rounded-xl bg-white/95 border border-white p-3 space-y-1.5 text-[11px] shadow-2xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400">Account Name</span>
                      <strong className="text-[#00026E] truncate">{gw.accountName}</strong>
                    </div>
                    <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5">
                      <span className="text-slate-400">{gw.type === 'mfs' ? 'Wallet Number' : 'Account Number'}</span>
                      <span className="inline-flex items-center gap-1.5 font-mono font-extrabold text-[#00026E]">
                        {gw.accountNumber}
                        <button
                          type="button"
                          onClick={() => handleCopyPreview(gw.id, gw.accountNumber)}
                          className="rounded bg-indigo-50 hover:bg-indigo-100 p-1 text-[#00026E] cursor-pointer"
                          title="Copy account number"
                        >
                          {copiedId === gw.id ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </span>
                    </div>
                    {gw.type === 'bank' && (gw.branch || gw.routingNumber || gw.swiftCode) && (
                      <div className="border-t border-slate-100 pt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[10.5px] text-slate-600">
                        {gw.branch && <span>{gw.branch}</span>}
                        {(gw.routingNumber || gw.swiftCode) && (
                          <span className="font-mono font-semibold text-slate-700">
                            {gw.routingNumber && `Routing ${gw.routingNumber}`}
                            {gw.routingNumber && gw.swiftCode ? ' · ' : ''}
                            {gw.swiftCode && `SWIFT ${gw.swiftCode}`}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {gw.instructions && (
                    <p className="text-[11px] text-slate-700 line-clamp-2">{gw.instructions}</p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={saving || globalIndex <= 0}
                        onClick={() => void handleMove(globalIndex, -1)}
                        className="h-8 w-8 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-50 disabled:opacity-35 flex items-center justify-center text-[#00026E] cursor-pointer"
                        title="Move up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={saving || globalIndex >= gateways.length - 1}
                        onClick={() => void handleMove(globalIndex, 1)}
                        className="h-8 w-8 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-50 disabled:opacity-35 flex items-center justify-center text-[#00026E] cursor-pointer"
                        title="Move down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleDuplicate(gw)}
                        className="h-8 px-2.5 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-50 inline-flex items-center gap-1 text-[11px] font-bold text-[#00026E] cursor-pointer"
                        title="Duplicate gateway"
                      >
                        <Copy className="h-3 w-3" /> Copy
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEditForm(gw)}
                        className={`h-8 px-3 rounded-lg bg-gradient-to-r ${theme.gradient} text-white inline-flex items-center gap-1.5 text-[11px] font-extrabold shadow-xs cursor-pointer`}
                      >
                        <Edit3 className="h-3.5 w-3.5" /> Edit
                      </button>
                      {!isDeleting ? (
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmId(gw.id)}
                          className="h-8 px-2.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 inline-flex items-center gap-1 text-[11px] font-bold cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleDelete(gw)}
                            className="h-8 px-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-extrabold cursor-pointer"
                          >
                            Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteConfirmId(null)}
                            className="h-8 px-2 rounded-lg border border-slate-200 bg-white text-slate-600 text-[11px] font-bold cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
