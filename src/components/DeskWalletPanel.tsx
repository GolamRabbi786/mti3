import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AccountIdentityBadge } from './AccountIdentityBadge.tsx';
import { AnimatedSelectField } from './AnimatedFormControls.tsx';
import { InlineSpinner } from './BrandEmblems.tsx';
import { PaymentSlipViewerModal, type PaymentSlipModalData } from './PaymentSlipViewerModal.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { filterAndPaginate, formatUserFacingError } from '../lib/businessLogic.ts';
import { adjustUserWalletAdmin, reviewDeskWalletDeposit } from '../lib/firestoreService.ts';
import type {
  Booking,
  CurrencyCode,
  UserProfile,
  WalletTransaction,
} from '../lib/types.ts';

interface DeskWalletAdjustModalProps {
  targetUser: UserProfile | null;
  roleLabel: string;
  formatPrice: (amount: number, sourceCurrency?: CurrencyCode) => string;
  onClose: () => void;
  onCompleted: (msg: string) => void;
  onError: (msg: string) => void;
}

const DEPOSIT_CHANNEL_OPTIONS = [
  { value: 'Cash / Desk', label: 'Cash / Desk Counter' },
  { value: 'bKash', label: 'bKash Merchant Deposit' },
  { value: 'Nagad', label: 'Nagad Merchant Deposit' },
  { value: 'Bank Transfer (NPSB/RTGS)', label: 'Bank Transfer (NPSB / RTGS)' },
  { value: 'Card Settlement', label: 'Card (VISA / Mastercard / AMEX)' },
  { value: 'Ticket Refund Credit', label: 'Ticket Refund Adjustment' },
];

export function DeskWalletAdjustModal({
  targetUser,
  roleLabel,
  formatPrice,
  onClose,
  onCompleted,
  onError,
}: DeskWalletAdjustModalProps) {
  const [direction, setDirection] = useState<'credit' | 'debit'>('credit');
  const [amountUsd, setAmountUsd] = useState<string>('100');
  const [txType, setTxType] = useState<'deposit' | 'refund_credit' | 'admin_adjustment'>('deposit');
  const [paymentMethod, setPaymentMethod] = useState('Cash / Desk');
  const [paymentRef, setPaymentRef] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [localErr, setLocalErr] = useState('');

  useEffect(() => {
    if (!targetUser) return;
    setDirection('credit');
    setAmountUsd('100');
    setTxType('deposit');
    setPaymentMethod('Cash / Desk');
    setPaymentRef('');
    setNote('');
    setLocalErr('');
  }, [targetUser]);

  if (typeof document === 'undefined') return null;

  const currentBalance = Number(targetUser?.walletBalance ?? 0);
  const numericAmount = Number(amountUsd);
  const validAmount = Number.isFinite(numericAmount) && numericAmount > 0;
  const signedDelta = direction === 'credit' ? numericAmount : -numericAmount;
  const projectedBalance = validAmount ? Math.max(0, currentBalance + signedDelta) : currentBalance;
  const overDebit = direction === 'debit' && validAmount && numericAmount > currentBalance + 0.01;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUser) return;
    setLocalErr('');
    if (!validAmount) {
      setLocalErr('Enter a valid amount greater than zero.');
      return;
    }
    if (overDebit) {
      setLocalErr('Debit amount cannot exceed current Main Balance.');
      return;
    }
    if (!note.trim()) {
      setLocalErr('Enter a verification or audit note for this wallet entry.');
      return;
    }

    setSaving(true);
    try {
      const res = await adjustUserWalletAdmin({
        targetUser,
        deltaUsd: signedDelta,
        txType: direction === 'debit' ? 'admin_adjustment' : txType,
        paymentMethod,
        paymentRef: paymentRef.trim() || undefined,
        note: note.trim(),
      });
      onCompleted(
        `${direction === 'credit' ? 'Credited' : 'Debited'} ${formatPrice(numericAmount, 'USD')} for ${targetUser.displayName}. New Main Balance: ${formatPrice(res.balanceAfter, 'USD')}.`,
      );
    } catch (err) {
      const msg = formatUserFacingError(err, 'Failed to update customer Main Balance.');
      setLocalErr(msg);
      onError(msg);
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <AnimatePresence>
      {targetUser && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-[85] bg-slate-950/65 backdrop-blur-[3px] flex items-center justify-center p-4"
          onClick={() => !saving && onClose()}
        >
          <motion.form
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmit}
            className="mti-modal-colorful w-full max-w-xl max-h-[90dvh] flex flex-col overflow-hidden text-xs"
          >
            <div className="mti-colorful-top-ribbon shrink-0" aria-hidden="true" />
            <div className="mti-drawer-header-colorful px-6 py-4 text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <span className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#FCCD03] to-amber-300 text-[#00026E] flex items-center justify-center shrink-0 shadow-xs">
                  <Wallet className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#FCCD03] block truncate">
                    {roleLabel} · Main Balance &amp; Advance Deposit
                  </span>
                  <h3 className="text-base font-extrabold text-white truncate">
                    {targetUser.displayName} · {targetUser.email}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="rounded-lg bg-white/15 hover:bg-white/25 p-1.5 text-white cursor-pointer shrink-0"
                aria-label="Close wallet adjustment modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <div className="rounded-xl border border-indigo-200 bg-gradient-to-r from-[#00026E]/6 via-sky-50/70 to-emerald-50/70 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">
                    Current Main Balance
                  </span>
                  <strong className="text-xl font-extrabold text-[#00026E] tabular-nums">
                    {formatPrice(currentBalance, 'USD')}
                  </strong>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">
                    Projected New Balance
                  </span>
                  <strong
                    className={`text-xl font-extrabold tabular-nums ${
                      overDebit
                        ? 'text-rose-600'
                        : direction === 'credit'
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                    }`}
                  >
                    {formatPrice(projectedBalance, 'USD')}
                  </strong>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-selected={direction === 'credit' ? 'true' : 'false'}
                  onClick={() => {
                    setDirection('credit');
                    if (txType === 'admin_adjustment') setTxType('deposit');
                  }}
                  className={`mti-option-card rounded-xl border px-3 py-2.5 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
                    direction === 'credit'
                      ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  <ArrowDownLeft className="h-4 w-4" /> Credit (+ Advance Deposit)
                </button>
                <button
                  type="button"
                  data-selected={direction === 'debit' ? 'true' : 'false'}
                  onClick={() => {
                    setDirection('debit');
                    setTxType('admin_adjustment');
                  }}
                  className={`mti-option-card rounded-xl border px-3 py-2.5 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
                    direction === 'debit'
                      ? 'bg-gradient-to-r from-rose-600 to-amber-600 text-white border-rose-600'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  <ArrowUpRight className="h-4 w-4" /> Debit (- Deduct Balance)
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="font-bold text-[#00026E]">Amount (USD Base)</label>
                  {validAmount && (
                    <span className="text-[11px] font-bold text-emerald-700 tabular-nums">
                      Display Eqv: {formatPrice(numericAmount, 'USD')}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {[50, 100, 250, 500].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setAmountUsd(String(preset))}
                      className={`mti-option-card rounded-lg border px-3 py-1 text-[11px] font-extrabold cursor-pointer ${
                        Number(amountUsd) === preset
                          ? 'bg-[#00026E] text-[#FCCD03] border-[#00026E]'
                          : 'bg-white text-[#00026E] border-blue-200'
                      }`}
                    >
                      ${preset} ({formatPrice(preset, 'USD')})
                    </button>
                  ))}
                </div>
                <input
                  type="number"
                  min={0.01}
                  step="0.01"
                  required
                  value={amountUsd}
                  onChange={(e) => setAmountUsd(e.target.value)}
                  className="mti-field-box mti-input-colorful w-full rounded-xl px-3.5 py-2.5 text-sm font-extrabold text-[#00026E] tabular-nums"
                  placeholder="Enter USD amount..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Ledger Entry Type</label>
                  <AnimatedSelectField
                    size="sm"
                    ariaLabel="Wallet ledger entry type"
                    value={direction === 'debit' ? 'admin_adjustment' : txType}
                    onChange={(val) =>
                      setTxType(val as 'deposit' | 'refund_credit' | 'admin_adjustment')
                    }
                    options={
                      direction === 'debit'
                        ? [{ value: 'admin_adjustment', label: 'Desk Debit Adjustment' }]
                        : [
                            { value: 'deposit', label: 'Advance Balance Deposit' },
                            { value: 'refund_credit', label: 'Ticket Refund Wallet Credit' },
                            { value: 'admin_adjustment', label: 'Desk Credit Adjustment' },
                          ]
                    }
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Settlement Channel</label>
                  <AnimatedSelectField
                    size="sm"
                    ariaLabel="Settlement payment channel"
                    value={paymentMethod}
                    onChange={setPaymentMethod}
                    options={DEPOSIT_CHANNEL_OPTIONS}
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Bank / MFS TrxID or Reference (Optional)
                </label>
                <input
                  type="text"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  placeholder="e.g. BKASH-9X21L / NPSB-88412"
                  className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 font-mono uppercase"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Verification / Audit Note *
                </label>
                <textarea
                  rows={2}
                  required
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Received cash advance deposit at Dhaka desk or manual refund credit settlement..."
                  className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2"
                />
              </div>

              {localErr && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800 font-semibold">
                  {localErr}
                </div>
              )}
            </div>

            <div className="px-6 py-4 bg-slate-50/90 border-t border-slate-200 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="mti-option-card rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || overDebit}
                className="mti-btn-colorful mti-cta-sheen inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00026E] via-[#1d4ed8] to-[#0891b2] px-5 py-2 font-extrabold text-white cursor-pointer disabled:opacity-50"
              >
                {saving ? <InlineSpinner size="xs" tone="gold" /> : <CheckCircle2 className="h-3.5 w-3.5 text-[#FCCD03]" />}
                <span>
                  {saving
                    ? 'Posting Ledger...'
                    : direction === 'credit'
                      ? 'Confirm Credit & Update Balance'
                      : 'Confirm Debit Adjustment'}
                </span>
              </button>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

interface DeskWalletPanelProps {
  roleLabel: string;
  canConfirmDeposits?: boolean;
  users: UserProfile[];
  bookings: Booking[];
  walletTxs: WalletTransaction[];
  formatPrice: (amount: number, sourceCurrency?: CurrencyCode) => string;
  onReload: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export function DeskWalletPanel({
  roleLabel,
  canConfirmDeposits = true,
  users,
  bookings,
  walletTxs,
  formatPrice,
  onReload,
  onNotice,
  onError,
}: DeskWalletPanelProps) {
  const { refreshProfile } = useAuth();
  const [userSearch, setUserSearch] = useState('');
  const [userPage, setUserPage] = useState(1);

  const [txSearch, setTxSearch] = useState('');
  const [txTypeFilter, setTxTypeFilter] = useState<string>('all');
  const [txPage, setTxPage] = useState(1);

  const [adjustTarget, setAdjustTarget] = useState<UserProfile | null>(null);
  const [reviewingTxId, setReviewingTxId] = useState<string | null>(null);
  const [inspectingTx, setInspectingTx] = useState<WalletTransaction | null>(null);

  const metrics = useMemo(() => {
    const totalFloatUsd = users.reduce((s, u) => s + Math.max(0, Number(u.walletBalance ?? 0)), 0);
    const totalDepositsUsd = walletTxs
      .filter((t) => t.type === 'deposit' && t.status === 'completed')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const totalRefundCreditsUsd = walletTxs
      .filter((t) => t.type === 'refund_credit' && t.status === 'completed')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const walletBookedOrders = bookings.filter(
      (b) =>
        b.paymentStatus === 'paid' &&
        ((b.paymentMethod || '').toLowerCase().includes('main balance') || Boolean(b.walletTxId)),
    );
    const totalWalletOrdersUsd = walletBookedOrders.reduce(
      (s, b) => s + Number(b.totalAmount || 0),
      0,
    );
    return {
      totalFloatUsd,
      totalDepositsUsd,
      totalRefundCreditsUsd,
      walletOrdersCount: walletBookedOrders.length,
      totalWalletOrdersUsd,
      activeWalletHolders: users.filter((u) => Number(u.walletBalance ?? 0) > 0).length,
    };
  }, [users, walletTxs, bookings]);

  const usersByUid = useMemo(() => new Map(users.map((u) => [u.uid, u])), [users]);

  const pendingDeposits = useMemo(
    () => walletTxs.filter((t) => t.type === 'deposit' && t.status === 'pending'),
    [walletTxs],
  );

  const pendingDepositsUsd = useMemo(
    () => pendingDeposits.reduce((sum, t) => sum + Number(t.amount || 0), 0),
    [pendingDeposits],
  );

  const handleReviewDeposit = async (tx: WalletTransaction, decision: 'confirm' | 'reject') => {
    if (!canConfirmDeposits) {
      onError('Only Super Admin or Operations Manager can confirm or reject Advance Deposits.');
      return;
    }
    setReviewingTxId(tx.id);
    try {
      const res = await reviewDeskWalletDeposit({ tx, decision });
      onNotice(
        decision === 'confirm'
          ? `Confirmed ${formatPrice(tx.amount, 'USD')} deposit (${tx.paymentTrxId || tx.id.toUpperCase()}) for ${tx.userEmail}. New Main Balance: ${formatPrice(res.balanceAfter, 'USD')}.`
          : `Rejected deposit proof ${tx.paymentTrxId || tx.id.toUpperCase()} for ${tx.userEmail}. Main Balance remains unchanged.`,
      );
      if (inspectingTx?.id === tx.id) {
        setInspectingTx(null);
      }
      await onReload();
      if (decision === 'confirm') {
        void refreshProfile();
      }
    } catch (err) {
      onError(formatUserFacingError(err, 'Failed to process deposit verification.'));
    } finally {
      setReviewingTxId(null);
    }
  };

  const pagedUsers = useMemo(
    () =>
      filterAndPaginate({
        items: [...users].sort(
          (a, b) => Number(b.walletBalance ?? 0) - Number(a.walletBalance ?? 0),
        ),
        search: userSearch,
        searchFields: (u) => [u.uid, u.displayName, u.email, u.role, u.agencyName ?? '', u.phone ?? ''],
        page: userPage,
        pageSize: 8,
      }),
    [users, userSearch, userPage],
  );

  const pagedTxs = useMemo(
    () =>
      filterAndPaginate({
        items: walletTxs,
        search: txSearch,
        searchFields: (t) => {
          const owner = usersByUid.get(t.userId);
          return [
            t.id,
            t.userId,
            owner?.displayName ?? '',
            owner?.email ?? '',
            t.userName ?? '',
            t.userEmail,
            t.paymentMethod ?? '',
            t.paymentRef ?? '',
            t.paymentTrxId ?? '',
            t.bookingRef ?? '',
            t.note ?? '',
          ];
        },
        filterFn: (t) => {
          if (txTypeFilter === 'pending_deposits') {
            return t.type === 'deposit' && t.status === 'pending';
          }
          return txTypeFilter === 'all' || t.type === t.type && (txTypeFilter === 'all' || t.type === txTypeFilter);
        },
        page: txPage,
        pageSize: 10,
      }),
    [walletTxs, usersByUid, txSearch, txTypeFilter, txPage],
  );

  return (
    <div className="mti-panel-enter space-y-5">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="mti-feature-card mti-fare-list-bg mti-stagger-1 rounded-xl border border-indigo-200/80 p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase text-slate-500">Customer Balance Float</p>
            <p className="text-2xl font-extrabold text-[#00026E] mt-1 tabular-nums">
              {formatPrice(metrics.totalFloatUsd, 'USD')}
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">
              {metrics.activeWalletHolders} funded accounts
            </p>
          </div>
          <span className="h-11 w-11 rounded-xl bg-gradient-to-br from-[#00026E] to-blue-700 text-[#FCCD03] flex items-center justify-center shrink-0">
            <Wallet className="h-5 w-5" />
          </span>
        </div>

        <div className="mti-feature-card mti-fare-list-bg mti-stagger-2 rounded-xl border border-emerald-200/80 p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase text-slate-500">Advance Deposits Credited</p>
            <p className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
              {formatPrice(metrics.totalDepositsUsd, 'USD')}
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">Direct top-ups &amp; desk deposits</p>
          </div>
          <span className="h-11 w-11 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <Plus className="h-5 w-5" />
          </span>
        </div>

        <div className="mti-feature-card mti-fare-list-bg mti-stagger-3 rounded-xl border border-amber-200/80 p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase text-slate-500">Refunds Credited to Wallet</p>
            <p className="text-2xl font-extrabold text-amber-700 mt-1 tabular-nums">
              {formatPrice(metrics.totalRefundCreditsUsd, 'USD')}
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">Auto-settled ticket refunds</p>
          </div>
          <span className="h-11 w-11 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
            <RotateCcw className="h-5 w-5" />
          </span>
        </div>

        <div className="mti-feature-card mti-fare-list-bg mti-stagger-4 rounded-xl border border-cyan-200/80 p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase text-slate-500">Main Balance Ticket Volume</p>
            <p className="text-2xl font-extrabold text-cyan-800 mt-1 tabular-nums">
              {formatPrice(metrics.totalWalletOrdersUsd, 'USD')}
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5">
              {metrics.walletOrdersCount} booking{metrics.walletOrdersCount === 1 ? '' : 's'} settled via balance
            </p>
          </div>
          <span className="h-11 w-11 rounded-xl bg-cyan-100 text-cyan-700 flex items-center justify-center shrink-0">
            <CreditCard className="h-5 w-5" />
          </span>
        </div>
      </div>

      {/* Pending Advance Deposit Verification Queue */}
      {pendingDeposits.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border-2 border-amber-300 bg-gradient-to-br from-amber-50/90 via-white to-rose-50/60 p-5 space-y-4 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200/80 pb-3">
            <div className="flex items-center gap-3">
              <span className="h-10 w-10 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <Clock className="h-5 w-5" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-extrabold text-[#00026E]">
                    Pending Advance Deposit Verification Queue ({pendingDeposits.length})
                  </h2>
                  <span className="rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-amber-900 whitespace-nowrap shrink-0">
                    {formatPrice(pendingDepositsUsd, 'USD')} Held in Processing
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Verify customer / agent TrxID and Transaction Slip before funds are added to Main Balance.
                </p>
              </div>
            </div>
            {!canConfirmDeposits && (
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 border border-slate-300 px-3 py-1.5 text-[11px] font-extrabold text-slate-700">
                <Lock className="h-3.5 w-3.5 text-amber-600" />
                Admin / Operations Manager confirmation required for balance additions
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {pendingDeposits.map((tx) => {
              const isBusy = reviewingTxId === tx.id;
              return (
                <div
                  key={tx.id}
                  className="mti-feature-card rounded-2xl border border-amber-200 bg-white p-4 flex flex-col justify-between gap-3 text-xs shadow-xs"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                      <div className="min-w-0">
                        <span className="font-mono font-extrabold text-[#00026E] block truncate">
                          {tx.id.toUpperCase()}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          {tx.createdAt ? new Date(String(tx.createdAt)).toLocaleString() : 'Just now'}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-base font-extrabold text-amber-800 tabular-nums block">
                          +{formatPrice(tx.amount, 'USD')}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-200 px-2 py-0.5 text-[9px] font-extrabold uppercase text-amber-900">
                          Processing
                        </span>
                      </div>
                    </div>

                    <AccountIdentityBadge
                      userId={tx.userId}
                      usersByUid={usersByUid}
                      fallbackName={tx.userName}
                      fallbackEmail={tx.userEmail}
                      compact
                    />

                    <div className="rounded-xl bg-indigo-50/70 border border-indigo-100 p-2.5 space-y-1">
                      <p className="text-[11px] font-bold text-[#00026E] truncate">
                        Channel: {tx.paymentMethod || 'Gateway'}
                      </p>
                      <p className="text-[11px] font-mono font-extrabold text-indigo-800 break-all">
                        TrxID: {tx.paymentTrxId || tx.paymentRef || '—'}
                      </p>
                      {tx.paymentSlipName && (
                        <p className="text-[10px] text-slate-600 truncate">
                          Slip: {tx.paymentSlipName}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setInspectingTx(tx)}
                      className="mti-option-card rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-[11px] font-extrabold text-[#00026E] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Eye className="h-3.5 w-3.5 text-indigo-600" /> View Slip
                    </button>
                    {canConfirmDeposits ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleReviewDeposit(tx, 'confirm')}
                          className="mti-btn-colorful flex-1 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-600 px-3 py-1.5 text-[11px] font-extrabold text-white inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          {isBusy ? <InlineSpinner size="xs" tone="gold" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                          Confirm &amp; Add Balance
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleReviewDeposit(tx, 'reject')}
                          className="rounded-xl bg-gradient-to-r from-rose-500 to-red-600 px-3 py-1.5 text-[11px] font-extrabold text-white inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          <XCircle className="h-3.5 w-3.5" /> Reject
                        </button>
                      </>
                    ) : (
                      <span className="text-[10px] font-bold text-slate-500 flex items-center gap-1 ml-auto">
                        <ShieldCheck className="h-3.5 w-3.5 text-slate-400" /> Mgr/Admin Approval Only
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </motion.div>
      )}

      {/* Customer Main Balance Directory */}
      <div className="mti-fare-list-bg rounded-2xl border border-blue-200/80 p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-[#00026E]">
              Customer Advance Deposit &amp; Main Balance Control
            </h2>
            <p className="text-xs text-slate-500">
              Credit advance cash/bank deposits, issue ticket refund credits, or adjust customer Main Balance with full audit trail.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => {
                  setUserSearch(e.target.value);
                  setUserPage(1);
                }}
                placeholder="Search traveler name or email..."
                className="mti-search-box rounded-xl border border-slate-200 pl-8 pr-3 py-1.5 text-xs w-64"
              />
            </div>
            <button
              type="button"
              onClick={() => void onReload()}
              className="mti-option-card inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-white px-3 py-1.5 text-xs font-bold text-[#00026E] cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" /> Sync Balances
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F5F7FA] text-slate-500">
              <tr>
                <th className="p-2.5">Customer / Account</th>
                <th className="p-2.5">Role &amp; Tier</th>
                <th className="p-2.5">Status</th>
                <th className="p-2.5">Main Balance (Advance Deposit)</th>
                <th className="p-2.5 text-right">Desk Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedUsers.items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-500">
                    No customer profiles match your search.
                  </td>
                </tr>
              ) : (
                pagedUsers.items.map((u) => (
                  <tr key={u.uid}>
                    <td className="p-2.5 max-w-[235px]">
                      <AccountIdentityBadge
                        userId={u.uid}
                        usersByUid={usersByUid}
                        fallbackName={u.displayName}
                        fallbackEmail={u.email}
                        compact
                      />
                    </td>
                    <td className="p-2.5">
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-[#00026E] font-bold uppercase text-[10px]">
                        {u.role}
                      </span>
                      <span className="ml-1.5 text-[11px] font-semibold text-slate-500">
                        {u.loyaltyTier || 'Bronze'}
                      </span>
                    </td>
                    <td className="p-2.5">
                      <span
                        className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                          u.accountStatus === 'active'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {u.accountStatus}
                      </span>
                    </td>
                    <td className="p-2.5 font-extrabold text-sm text-emerald-700 tabular-nums">
                      {formatPrice(Number(u.walletBalance ?? 0), 'USD')}
                    </td>
                    <td className="p-2.5 text-right">
                      {canConfirmDeposits ? (
                        <button
                          type="button"
                          onClick={() => setAdjustTarget(u)}
                          className="mti-btn-colorful inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#00026E] via-blue-700 to-cyan-600 px-3 py-1.5 text-[11px] font-extrabold text-white cursor-pointer whitespace-nowrap"
                        >
                          <Wallet className="h-3.5 w-3.5 text-[#FCCD03]" /> Deposit / Adjust Balance
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-bold text-slate-500 whitespace-nowrap">
                          <Lock className="h-3 w-3" /> Mgr/Admin Adjust Only
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing page {pagedUsers.currentPage} of {pagedUsers.totalPages} ({pagedUsers.totalItems} accounts)
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={pagedUsers.currentPage <= 1}
              onClick={() => setUserPage((p) => p - 1)}
              className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={pagedUsers.currentPage >= pagedUsers.totalPages}
              onClick={() => setUserPage((p) => p + 1)}
              className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      {/* Wallet Ledger Table */}
      <div className="mti-fare-list-bg rounded-2xl border border-blue-200/80 p-5 space-y-4 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-extrabold text-[#00026E]">
              Advance Deposit, Ticket Payment &amp; Refund Credit Ledger ({walletTxs.length})
            </h3>
            <p className="text-xs text-slate-500">
              Real-time audit ledger of customer deposits, Main Balance ticket settlements, and auto-credited refunds.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={txSearch}
                onChange={(e) => {
                  setTxSearch(e.target.value);
                  setTxPage(1);
                }}
                placeholder="Search Tx ID, traveler, booking ref..."
                className="mti-search-box rounded-xl border border-slate-200 pl-8 pr-3 py-1.5 text-xs w-64"
              />
            </div>
            <AnimatedSelectField
              size="sm"
              ariaLabel="Filter wallet transaction type"
              value={txTypeFilter}
              onChange={(val) => {
                setTxTypeFilter(val);
                setTxPage(1);
              }}
              options={[
                { value: 'all', label: 'All Wallet Entries' },
                { value: 'pending_deposits', label: `Pending Deposits (${pendingDeposits.length})` },
                { value: 'deposit', label: 'Advance Deposits' },
                { value: 'booking_payment', label: 'Booking Payments' },
                { value: 'refund_credit', label: 'Ticket Refund Credits' },
                { value: 'admin_adjustment', label: 'Desk Adjustments' },
              ]}
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F5F7FA] text-slate-500">
              <tr>
                <th className="p-2.5">Tx ID &amp; Date</th>
                <th className="p-2.5">Type</th>
                <th className="p-2.5">Account ID &amp; Owner</th>
                <th className="p-2.5">Channel &amp; Ref</th>
                <th className="p-2.5">Balance Move</th>
                <th className="p-2.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pagedTxs.items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-slate-500">
                    No wallet ledger transactions recorded yet.
                  </td>
                </tr>
              ) : (
                pagedTxs.items.map((tx) => {
                  const isDebit =
                    tx.type === 'booking_payment' ||
                    (tx.type === 'admin_adjustment' && tx.balanceAfter < tx.balanceBefore);
                  const isPendingDeposit = tx.type === 'deposit' && tx.status === 'pending';
                  const isBusy = reviewingTxId === tx.id;
                  return (
                    <tr key={tx.id}>
                      <td className="p-2.5 align-top">
                        <span className="font-mono font-bold text-[#00026E] block">{tx.id.toUpperCase()}</span>
                        <span className="text-[10px] text-slate-500 block">
                          {tx.createdAt ? new Date(String(tx.createdAt)).toLocaleString() : 'Just now'}
                        </span>
                        <span
                          className={`inline-block mt-1 px-1.5 py-0.5 rounded font-extrabold uppercase text-[9px] ${
                            tx.status === 'completed'
                              ? 'bg-emerald-100 text-emerald-800'
                              : tx.status === 'rejected'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {tx.status === 'pending' ? 'PROCESSING' : tx.status}
                        </span>
                      </td>
                      <td className="p-2.5 align-top">
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-extrabold uppercase text-[9px] ${
                            tx.type === 'deposit'
                              ? 'bg-emerald-100 text-emerald-800'
                              : tx.type === 'refund_credit'
                                ? 'bg-amber-100 text-amber-900'
                                : tx.type === 'booking_payment'
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-violet-100 text-violet-800'
                          }`}
                        >
                          {tx.type.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="p-2.5 align-top max-w-[235px]">
                        <AccountIdentityBadge
                          userId={tx.userId}
                          usersByUid={usersByUid}
                          fallbackName={tx.userName}
                          fallbackEmail={tx.userEmail}
                          compact
                        />
                        {tx.note && <p className="text-[10px] text-slate-500 mt-1 line-clamp-2">{tx.note}</p>}
                      </td>
                      <td className="p-2.5 align-top">
                        <span className="font-semibold text-[#00026E] block">{tx.paymentMethod || 'Main Balance'}</span>
                        {(tx.paymentTrxId || tx.paymentRef) && (
                          <span className="font-mono text-[10px] text-indigo-700 font-bold block">
                            TrxID: {tx.paymentTrxId || tx.paymentRef}
                          </span>
                        )}
                        {tx.bookingRef && (
                          <span className="font-mono text-[10px] text-emerald-700 font-bold block">
                            Order: {tx.bookingRef}
                          </span>
                        )}
                        {(tx.paymentSlipDataUrl || tx.paymentTrxId) && (
                          <button
                            type="button"
                            onClick={() => setInspectingTx(tx)}
                            className="mt-1 inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-extrabold text-[#00026E] hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer"
                          >
                            <Eye className="h-3 w-3" /> View Slip
                          </button>
                        )}
                      </td>
                      <td className="p-2.5 align-top font-mono text-[11px] tabular-nums">
                        {isPendingDeposit ? (
                          <span className="text-amber-800 font-bold">Held ({formatPrice(tx.balanceBefore, 'USD')})</span>
                        ) : (
                          <>
                            {formatPrice(tx.balanceBefore, 'USD')} →{' '}
                            <strong className="text-[#00026E]">{formatPrice(tx.balanceAfter, 'USD')}</strong>
                          </>
                        )}
                        {isPendingDeposit && canConfirmDeposits && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleReviewDeposit(tx, 'confirm')}
                              className="rounded bg-emerald-600 hover:bg-emerald-700 px-2 py-0.5 text-[10px] font-extrabold text-white cursor-pointer disabled:opacity-50"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleReviewDeposit(tx, 'reject')}
                              className="rounded bg-rose-600 hover:bg-rose-700 px-2 py-0.5 text-[10px] font-extrabold text-white cursor-pointer disabled:opacity-50"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </td>
                      <td
                        className={`p-2.5 align-top text-right font-extrabold text-sm tabular-nums ${
                          isDebit
                            ? 'text-rose-600'
                            : tx.status === 'rejected'
                              ? 'text-slate-400 line-through'
                              : isPendingDeposit
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                        }`}
                      >
                        {isDebit ? '-' : '+'}
                        {formatPrice(tx.amount, 'USD')}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing page {pagedTxs.currentPage} of {pagedTxs.totalPages} ({pagedTxs.totalItems} transactions)
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={pagedTxs.currentPage <= 1}
              onClick={() => setTxPage((p) => p - 1)}
              className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={pagedTxs.currentPage >= pagedTxs.totalPages}
              onClick={() => setTxPage((p) => p + 1)}
              className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      <DeskWalletAdjustModal
        targetUser={canConfirmDeposits ? adjustTarget : null}
        roleLabel={roleLabel}
        formatPrice={formatPrice}
        onClose={() => setAdjustTarget(null)}
        onCompleted={(msg) => {
          setAdjustTarget(null);
          onNotice(msg);
          void onReload();
        }}
        onError={onError}
      />

      <PaymentSlipViewerModal
        slip={
          inspectingTx
            ? ({
                title: `Deposit Transaction Slip (${inspectingTx.id.toUpperCase()})`,
                subtitle: `${inspectingTx.userName || inspectingTx.userEmail}`,
                referenceCode: inspectingTx.id.toUpperCase(),
                paymentMethod: inspectingTx.paymentMethod,
                paymentTrxId: inspectingTx.paymentTrxId || inspectingTx.paymentRef,
                slipDataUrl: inspectingTx.paymentSlipDataUrl,
                slipName: inspectingTx.paymentSlipName,
                amountLabel: formatPrice(inspectingTx.amount, 'USD'),
                verificationStatus: inspectingTx.status,
                submittedBy: `${inspectingTx.userName || ''} (${inspectingTx.userEmail})`.trim(),
                submittedAt: inspectingTx.createdAt ? String(inspectingTx.createdAt) : undefined,
                verifiedByEmail: inspectingTx.reviewedByEmail,
                verifiedAt: inspectingTx.reviewedAt,
                verificationNote: inspectingTx.reviewNote,
              } satisfies PaymentSlipModalData)
            : null
        }
        onClose={() => setInspectingTx(null)}
        actionLoading={reviewingTxId === inspectingTx?.id}
        confirmLabel="Confirm & Add Balance"
        rejectLabel="Reject Deposit"
        onConfirm={
          canConfirmDeposits && inspectingTx?.type === 'deposit' && inspectingTx.status === 'pending'
            ? () => void handleReviewDeposit(inspectingTx, 'confirm')
            : undefined
        }
        onReject={
          canConfirmDeposits && inspectingTx?.type === 'deposit' && inspectingTx.status === 'pending'
            ? () => void handleReviewDeposit(inspectingTx, 'reject')
            : undefined
        }
      />
    </div>
  );
}
