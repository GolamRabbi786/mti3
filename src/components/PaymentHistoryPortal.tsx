import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BedDouble,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  Gift,
  LayoutGrid,
  List,
  Plane,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../context/AuthContext.tsx';
import { resolveAirlineOfficialLinks } from '../lib/airlineLinks.ts';
import {
  computePaymentLedgerSummary,
  extractPaymentReference,
  extractPaymentTransactionRef,
  filterAndPaginate,
  formatUserFacingError,
  getCustomerTicketDisplay,
  getPaymentVerificationStatusMeta,
  getTicketServiceSummaryMeta,
  resolvePaymentBrandKey,
} from '../lib/businessLogic.ts';
import { downloadETicketPdf } from '../lib/eticketPdf.ts';
import { downloadPaymentReceiptPdf } from '../lib/receiptPdf.ts';
import { fetchUserBookings, syncCustomerLocalBookings } from '../lib/firestoreService.ts';
import { loadLocalBookingsForUser, mergeRemoteAndLocalBookings } from '../lib/localBookings.ts';
import type { Booking, BookingType } from '../lib/types.ts';
import { AnimatedSelectField } from './AnimatedFormControls.tsx';
import { AviationLoader, InlineSpinner } from './BrandEmblems.tsx';
import { PaymentLogo } from './PaymentLogos.tsx';
import { PaymentReceiptModal } from './PaymentReceiptModal.tsx';
import { PaymentSlipViewerModal, type PaymentSlipModalData } from './PaymentSlipViewerModal.tsx';

interface PaymentHistoryPortalProps {
  onOpenAuth: () => void;
  onPayBooking: (booking: Booking) => void;
  onGoToTrips: () => void;
  onGoToBook: () => void;
}

const BOOKING_TYPE_ICON: Record<BookingType, typeof Plane> = {
  flight: Plane,
  hotel: BedDouble,
  tour: Compass,
  package: Compass,
  giftcard: Gift,
};

function formatTimestampDisplay(raw: string | number | undefined): string {
  if (!raw) return 'Recent';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getPaymentStatusBadge(booking: Booking) {
  if (booking.paymentStatus === 'paid') {
    return {
      label: 'Paid & Settled',
      cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }
  if (booking.paymentStatus === 'refunded') {
    return {
      label: 'Refunded',
      cls: 'bg-slate-100 text-slate-700 border-slate-300',
    };
  }
  if (booking.status === 'cancelled') {
    return {
      label: 'Cancelled',
      cls: 'bg-rose-50 text-rose-800 border-rose-200',
    };
  }
  const verifyMeta = getPaymentVerificationStatusMeta(booking);
  if (verifyMeta.isProcessing) {
    return {
      label: 'Processing Review',
      cls: 'bg-amber-50 text-amber-800 border-amber-300',
    };
  }
  if (verifyMeta.isRejected) {
    return {
      label: 'Proof Rejected',
      cls: 'bg-rose-50 text-rose-700 border-rose-300',
    };
  }
  return {
    label: 'Pending Payment',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  };
}

export function PaymentHistoryPortal({
  onOpenAuth,
  onPayBooking,
  onGoToTrips,
  onGoToBook,
}: PaymentHistoryPortalProps) {
  const { authReady, firebaseUser, userProfile, settings, currency, formatPrice } = useAuth();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'unpaid' | 'refunded'>('all');
  const [channelFilter, setChannelFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [page, setPage] = useState(1);

  const [selectedReceipt, setSelectedReceipt] = useState<Booking | null>(null);
  const [slipViewerData, setSlipViewerData] = useState<PaymentSlipModalData | null>(null);
  const [copiedKey, setCopiedKey] = useState('');

  useEffect(() => {
    setBookings([]);
    setSelectedReceipt(null);
    setSlipViewerData(null);
    setPage(1);
    setError('');
  }, [firebaseUser?.uid]);

  const loadPayments = useCallback(async () => {
    const activeUid = firebaseUser?.uid ?? '';
    if (!activeUid) {
      setBookings([]);
      return;
    }
    const localForAccount = loadLocalBookingsForUser(activeUid);
    setBookings(localForAccount);
    setLoading(true);
    setError('');
    try {
      await syncCustomerLocalBookings(activeUid, firebaseUser?.email).catch(() => undefined);
      const remote = await fetchUserBookings(activeUid, firebaseUser?.email).catch(() => []);
      setBookings(
        mergeRemoteAndLocalBookings(remote, loadLocalBookingsForUser(activeUid), {
          accountUid: activeUid,
        }),
      );
    } catch (err) {
      setBookings(loadLocalBookingsForUser(activeUid));
      setError(formatUserFacingError(err, 'Unable to load payment history.'));
    } finally {
      setLoading(false);
    }
  }, [firebaseUser?.uid, firebaseUser?.email]);

  useEffect(() => {
    if (authReady) {
      void loadPayments();
    }
  }, [authReady, loadPayments]);

  useEffect(() => {
    if (!selectedReceipt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedReceipt(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedReceipt]);

  const summary = useMemo(() => computePaymentLedgerSummary(bookings), [bookings]);

  const maxChannelCount = useMemo(
    () => Math.max(1, ...summary.channelBreakdown.map((c) => c.count)),
    [summary.channelBreakdown],
  );

  const paginated = useMemo(
    () =>
      filterAndPaginate({
        items: bookings,
        search,
        searchFields: (b) => [
          b.bookingRef,
          b.title,
          b.destination,
          b.paymentMethod ?? '',
          b.paymentTrxId ?? '',
          b.promoCode ?? '',
          b.notes ?? '',
          b.reservationPnr ?? '',
          b.airlinePnr ?? '',
          b.ticketNumber ?? '',
        ],
        filterFn: (b) => {
          if (statusFilter !== 'all' && b.paymentStatus !== statusFilter) return false;
          if (channelFilter !== 'all') {
            const brand = resolvePaymentBrandKey(b.paymentMethod);
            if (channelFilter === 'card') {
              if (!['visa', 'mastercard', 'amex', 'nexus', 'other', 'card'].includes(brand)) return false;
            } else if (channelFilter === 'bank') {
              if (!['npsb', 'netbanking', 'brac', 'ebl'].includes(brand)) return false;
            } else if (channelFilter === 'mfs') {
              if (!['bkash', 'nagad', 'rocket', 'upay', 'tap'].includes(brand)) return false;
            } else if (brand !== channelFilter) {
              return false;
            }
          }
          return true;
        },
        page,
        pageSize: 6,
      }),
    [bookings, search, statusFilter, channelFilter, page],
  );

  const handleCopy = (key: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const handleExportCsv = () => {
    const header = [
      'BookingRef',
      'Date',
      'Service',
      'Route',
      'PaymentMethod',
      'TransactionRef',
      'PaymentStatus',
      'BaseAmount',
      'MarkupAndFees',
      'Tax',
      'Discount',
      'PromoCode',
      'TotalAmount',
      'Currency',
    ];
    const rows = bookings.map((b) => [
      b.bookingRef,
      b.updatedAt || b.createdAt,
      b.title,
      b.origin ? `${b.origin} -> ${b.destination}` : b.destination,
      b.paymentMethod || 'Pending',
      b.paymentTrxId || extractPaymentTransactionRef(b.notes) || '-',
      b.paymentStatus,
      b.baseAmount,
      b.markupAmount,
      b.taxAmount,
      b.discountAmount ?? 0,
      b.promoCode || '-',
      b.totalAmount,
      b.currency,
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mti-payment-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!firebaseUser) {
    return (
      <section className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
        <div className="mti-panel-enter bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-4 shadow-sm">
          <span className="h-14 w-14 rounded-2xl bg-[#00026E] text-[#FCCD03] mx-auto flex items-center justify-center">
            <Receipt className="h-7 w-7" />
          </span>
          <h1 className="text-2xl font-extrabold text-[#00026E]">Sign in to view your Payment History</h1>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Access itemized payment receipts, mobile wallet &amp; card transaction references, promo savings, and official e-ticket invoices.
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={onOpenAuth}
              className="mti-cta-sheen px-6 py-2.5 bg-[#00026E] hover:bg-[#0B1D8F] text-white text-sm font-extrabold rounded-xl cursor-pointer"
            >
              Sign In or Register
            </button>
            <button
              type="button"
              onClick={onGoToBook}
              className="px-5 py-2.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-bold rounded-xl cursor-pointer"
            >
              Explore Flights &amp; Hotels
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="mti-stage-animated bg-[#F5F7FA] min-h-screen py-8">
      <section className="max-w-[1220px] mx-auto px-4 sm:px-6 space-y-6">
        {/* Header */}
        <div className="mti-panel-enter mti-drawer-header-colorful rounded-2xl text-white p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-md border border-white/15">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#FCCD03]">
                <ShieldCheck className="h-3.5 w-3.5" /> Account Billing Ledger ·{' '}
                {userProfile?.displayName || firebaseUser.displayName || 'Traveler'}
              </span>
              <span className="inline-flex items-center gap-1 rounded-lg bg-white/15 border border-white/25 px-2 py-0.5 text-[10px] font-mono font-bold text-cyan-100">
                ID: {firebaseUser.uid.slice(0, 8)}…{firebaseUser.uid.slice(-4)} · {userProfile?.email || firebaseUser.email}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold mt-1">
              Payment History &amp; Digital Receipts
            </h1>
            <p className="text-xs text-blue-100/85 mt-1">
              Showing payment records exclusively for this account ({userProfile?.email || firebaseUser.email}). Download itemized tax invoices and verify airline PNR issuance.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onGoToTrips}
              className="px-3.5 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold text-white cursor-pointer inline-flex items-center gap-1.5"
            >
              <Plane className="h-3.5 w-3.5" /> My Trips
            </button>
            {bookings.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3.5 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold text-white cursor-pointer inline-flex items-center gap-1.5"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadPayments()}
              className="px-3.5 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-bold text-white cursor-pointer inline-flex items-center gap-1.5"
            >
              {loading ? <InlineSpinner size="xs" tone="gold" /> : <RefreshCw className="h-3.5 w-3.5" />}
              <span>{loading ? 'Syncing...' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              onClick={onGoToBook}
              className="mti-btn-colorful mti-cta-sheen px-4 py-2 rounded-lg bg-gradient-to-r from-[#FCCD03] to-amber-400 hover:from-[#eec100] hover:to-amber-500 text-xs font-extrabold text-[#00026E] cursor-pointer shadow-sm"
            >
              New Booking
            </button>
          </div>
        </div>

        {/* 4 Staggered KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.02 }}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.985 }}
            onClick={() => {
              setStatusFilter('paid');
              setPage(1);
            }}
            className={`mti-card-interactive mti-fare-list-bg text-left rounded-2xl border p-5 cursor-pointer transition-shadow ${
              statusFilter === 'paid'
                ? 'border-blue-600 ring-2 ring-blue-500/20 shadow-md'
                : 'border-indigo-200/75'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Total Settled
              </span>
              <span className="h-9 w-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 className="h-4 w-4" />
              </span>
            </div>
            <p className="text-2xl font-extrabold text-[#00026E] mt-2 tabular-nums">
              {formatPrice(summary.paidRevenue, 'USD')}
            </p>
            <p className="text-[11px] text-emerald-700 font-semibold mt-1">
              {summary.paidCount} completed payment{summary.paidCount === 1 ? '' : 's'}
            </p>
          </motion.button>

          <motion.button
            type="button"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.07 }}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.985 }}
            onClick={() => {
              setStatusFilter('unpaid');
              setPage(1);
            }}
            className={`mti-card-interactive mti-fare-list-bg text-left rounded-2xl border p-5 cursor-pointer transition-shadow ${
              statusFilter === 'unpaid'
                ? 'border-amber-500 ring-2 ring-amber-400/25 shadow-md'
                : 'border-indigo-200/75'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Pending Payment
              </span>
              <span className="h-9 w-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center">
                <Clock className="h-4 w-4" />
              </span>
            </div>
            <p className="text-2xl font-extrabold text-amber-700 mt-2 tabular-nums">
              {formatPrice(summary.unpaidDue, 'USD')}
            </p>
            <p className="text-[11px] text-slate-500 font-semibold mt-1">
              {summary.unpaidCount} awaiting checkout
            </p>
          </motion.button>

          <motion.button
            type="button"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.12 }}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.985 }}
            onClick={() => {
              setStatusFilter('all');
              setPage(1);
            }}
            className={`mti-card-interactive mti-fare-list-bg text-left rounded-2xl border p-5 cursor-pointer transition-shadow ${
              statusFilter === 'all'
                ? 'border-blue-600 ring-2 ring-blue-500/20 shadow-md'
                : 'border-indigo-200/75'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                All Transactions
              </span>
              <span className="h-9 w-9 rounded-xl bg-blue-50 text-[#00026E] flex items-center justify-center">
                <CreditCard className="h-4 w-4" />
              </span>
            </div>
            <p className="text-2xl font-extrabold text-[#00026E] mt-2 tabular-nums">
              {summary.totalTransactions}
            </p>
            <p className="text-[11px] text-slate-500 font-semibold mt-1">
              {summary.refundedCount} refunded · {formatPrice(summary.refundedAmount, 'USD')}
            </p>
          </motion.button>

          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.17 }}
            whileHover={{ y: -3 }}
            className="mti-card-interactive mti-fare-list-bg rounded-2xl border border-indigo-200/75 p-5"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Promo Savings
              </span>
              <span className="h-9 w-9 rounded-xl bg-[#FCCD03]/25 text-[#00026E] flex items-center justify-center">
                <Sparkles className="h-4 w-4" />
              </span>
            </div>
            <p className="text-2xl font-extrabold text-emerald-700 mt-2 tabular-nums">
              {formatPrice(summary.totalDiscountsSaved, 'USD')}
            </p>
            <p className="text-[11px] text-slate-500 font-semibold mt-1">
              Coupon &amp; VIP instant discounts
            </p>
          </motion.div>
        </div>

        {/* Payment Channel Breakdown Strip */}
        {summary.channelBreakdown.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.14 }}
            className="mti-fare-list-bg rounded-2xl border border-indigo-200/75 p-5 shadow-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-sm font-extrabold text-[#00026E]">Payment Channels Used</h2>
                <p className="text-[11px] text-slate-500">
                  Click any channel below to filter transactions across Cards, bKash, Nagad, 0% EMI, and Bank / NPSB gateways
                </p>
              </div>
              {channelFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => {
                    setChannelFilter('all');
                    setPage(1);
                  }}
                  className="text-xs font-bold text-[#00026E] hover:underline cursor-pointer"
                >
                  Clear Channel Filter
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {summary.channelBreakdown.map((ch, idx) => {
                const pct = Math.max(12, Math.round((ch.count / maxChannelCount) * 100));
                const isSelectedChannel = channelFilter === ch.brandKey;
                return (
                  <motion.button
                    key={ch.channel}
                    type="button"
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: 0.22, delay: idx * 0.04 }}
                    whileHover={{ y: -2, scale: 1.01 }}
                    whileTap={{ scale: 0.98 }}
                    data-selected={isSelectedChannel ? 'true' : 'false'}
                    onClick={() => {
                      setChannelFilter((prev) => (prev === ch.brandKey ? 'all' : ch.brandKey));
                      setPage(1);
                    }}
                    className={`mti-option-card rounded-xl border p-3 text-left flex flex-col justify-between gap-2 cursor-pointer transition-colors ${
                      isSelectedChannel
                        ? 'bg-gradient-to-br from-blue-50 via-cyan-50 to-amber-50 border-blue-600 ring-2 ring-blue-500/20'
                        : 'bg-white/85 border-indigo-200/75 hover:border-blue-500/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <PaymentLogo id={ch.brandKey} size="sm" />
                      <span className="text-[11px] font-extrabold text-[#00026E] tabular-nums">
                        {ch.count}x
                      </span>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-800">{ch.channel}</p>
                      <p className="text-[11px] font-extrabold text-[#00026E] tabular-nums">
                        {formatPrice(ch.amount, 'USD')}
                      </p>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                      <motion.div
                        className="h-full bg-[#00026E] rounded-full"
                        initial={{ width: 0 }}
                        animate={{ width: `${pct}%` }}
                        transition={{ duration: 0.45, delay: 0.1 + idx * 0.05, ease: 'easeOut' }}
                      />
                    </div>
                  </motion.button>
                );
              })}
            </div>
          </motion.div>
        )}

        {error && (
          <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-xs font-semibold text-rose-800">
            {error}
          </div>
        )}

        {/* Filter Bar */}
        <div className="mti-fare-list-bg rounded-2xl border border-indigo-200/75 p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div className="relative flex-1 min-w-[240px] max-w-md">
            <Search className="w-4 h-4 text-blue-600/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search ref, TrxID, card, bKash, promo code, route..."
              className="mti-field-box mti-input-colorful w-full min-h-[42px] pl-9 pr-9 py-2 text-xs font-semibold rounded-xl"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearch('');
                  setPage(1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 h-5 w-5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 p-1 min-h-[42px]">
              {(['all', 'paid', 'unpaid', 'refunded'] as const).map((st) => {
                const active = statusFilter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => {
                      setStatusFilter(st);
                      setPage(1);
                    }}
                    className={`relative px-3 py-1.5 rounded-lg text-xs font-bold capitalize cursor-pointer transition-colors ${
                      active ? 'text-white' : 'text-slate-600 hover:text-[#00026E]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="payment-status-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#00026E] to-blue-700"
                      />
                    )}
                    <span className="relative z-10">{st === 'all' ? 'All Status' : st}</span>
                  </button>
                );
              })}
            </div>
            <div className="w-56">
              <AnimatedSelectField
                ariaLabel="Filter by payment channel"
                align="right"
                size="sm"
                hideBadgeInTrigger
                showDescriptionInTrigger={false}
                dropdownMinWidth={260}
                leadingIcon={<CreditCard className="h-3.5 w-3.5 text-[#00026E]" />}
                value={channelFilter}
                onChange={(val) => {
                  setChannelFilter(val);
                  setPage(1);
                }}
                options={[
                  { value: 'all', label: 'All Gateways', description: 'Show every payment method' },
                  { value: 'card', label: 'Cards (VISA / MC / AMEX)', description: 'Credit, debit & Nexus cards' },
                  { value: 'bkash', label: 'bKash Wallet', description: 'Merchant & TrxID checkouts' },
                  { value: 'nagad', label: 'Nagad Wallet', description: 'Instant MFS payments' },
                  { value: 'mfs', label: 'All Mobile Wallets', description: 'bKash, Nagad, upay, Rocket, Tap' },
                  { value: 'emi', label: '0% EMI Plans', description: 'Installment settlements' },
                  { value: 'bank', label: 'Bank / NPSB Transfer', description: 'RTGS & Net Banking' },
                ]}
              />
            </div>
            {(search || statusFilter !== 'all' || channelFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('all');
                  setChannelFilter('all');
                  setPage(1);
                }}
                className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 hover:border-[#00026E] text-xs font-bold text-[#00026E] bg-slate-50 hover:bg-white inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" /> Reset
              </button>
            )}
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 min-h-[42px] items-center">
              {([
                { id: 'cards' as const, label: 'Cards', Icon: LayoutGrid },
                { id: 'table' as const, label: 'Table', Icon: List },
              ]).map(({ id, label, Icon }) => {
                const active = viewMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setViewMode(id)}
                    className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      active ? 'text-white' : 'text-slate-600 hover:text-[#00026E]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="payments-view-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#00026E] to-blue-700"
                      />
                    )}
                    <Icon className="h-3.5 w-3.5 relative z-10" />
                    <span className="relative z-10">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Payment Transaction List */}
        {loading ? (
          <AviationLoader
            mode="general"
            title="Syncing your payment ledger & digital receipts..."
            subtitle="Checking gateway confirmations, promo discounts, and issued airline PNRs."
            compact
          />
        ) : paginated.items.length === 0 ? (
          <div className="mti-panel-enter mti-fare-list-bg rounded-2xl border border-indigo-200/75 p-12 text-center space-y-3">
            <Wallet className="h-12 w-12 text-slate-300 mx-auto" />
            <h2 className="text-lg font-extrabold text-[#00026E]">No matching payment transactions</h2>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {bookings.length === 0
                ? 'Once you book a flight, hotel, tour, or gift card, every receipt and gateway reference appears here.'
                : 'Try clearing your search or status filters to inspect other transactions.'}
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={bookings.length === 0 ? onGoToBook : () => { setSearch(''); setStatusFilter('all'); setChannelFilter('all'); }}
                className="mti-btn-colorful mti-cta-sheen px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#00026E] to-blue-700 text-white text-xs font-extrabold cursor-pointer shadow-sm"
              >
                {bookings.length === 0 ? 'Search Flights & Hotels' : 'Reset Filters'}
              </button>
            </div>
          </div>
        ) : viewMode === 'table' ? (
          <div className="space-y-4">
            <div className="mti-fare-list-bg rounded-2xl border border-indigo-200/75 overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-bold">
                      <th className="py-3 px-4">Reference &amp; Method</th>
                      <th className="py-3 px-4">Service &amp; Schedule</th>
                      <th className="py-3 px-4">Settlement &amp; Ticket Care</th>
                      <th className="py-3 px-4 text-right">Total</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {paginated.items.map((b) => {
                      const brandKey = resolvePaymentBrandKey(b.paymentMethod);
                      const trxRef = b.paymentTrxId || extractPaymentTransactionRef(b.notes);
                      const verifyMeta = getPaymentVerificationStatusMeta(b);
                      const badge = getPaymentStatusBadge(b);
                      const afterSales = getTicketServiceSummaryMeta(b);
                      return (
                        <tr key={b.id} className="hover:bg-slate-50/70">
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="flex items-center gap-2.5">
                              <PaymentLogo id={brandKey} size="sm" />
                              <div>
                                <div className="font-mono font-extrabold text-[#00026E]">{b.bookingRef}</div>
                                <div className="text-[11px] text-slate-500">
                                  {b.paymentMethod || 'Pending'}{trxRef ? ` · TrxID: ${trxRef}` : ''}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-bold text-slate-900">{b.title}</div>
                            <div className="text-slate-500">
                              {b.origin ? `${b.origin} → ${b.destination}` : b.destination} · {b.checkInDate}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-extrabold uppercase ${badge.cls}`}>
                              {badge.label}
                            </span>
                            {afterSales && (
                              <div className={`mt-1 inline-block px-2 py-0.5 rounded border text-[10px] font-extrabold ${afterSales.badgeClass}`}>
                                {afterSales.shortTypeLabel}: {afterSales.statusLabel}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono font-extrabold text-[#00026E] whitespace-nowrap">
                            {formatPrice(b.totalAmount, b.currency)}
                          </td>
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {(b.paymentSlipDataUrl || b.paymentTrxId) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSlipViewerData({
                                      title: `Payment Proof · ${b.bookingRef}`,
                                      subtitle: b.title,
                                      referenceCode: b.bookingRef,
                                      paymentMethod: b.paymentMethod,
                                      paymentTrxId: b.paymentTrxId || extractPaymentReference(b.paymentMethod, b.paymentTrxId) || trxRef,
                                      slipDataUrl: b.paymentSlipDataUrl,
                                      slipName: b.paymentSlipName,
                                      amountLabel: formatPrice(b.totalAmount, b.currency),
                                      verificationStatus: verifyMeta.status,
                                      submittedBy: b.customerEmail,
                                      submittedAt: b.paymentSubmittedAt,
                                      verifiedByEmail: b.paymentVerifiedByEmail,
                                      verifiedAt: b.paymentVerifiedAt,
                                      verificationNote: b.paymentVerificationNote,
                                    })
                                  }
                                  className="px-2.5 py-1.5 rounded-md border border-indigo-200 bg-indigo-50 text-[#00026E] font-bold cursor-pointer inline-flex items-center gap-1"
                                >
                                  <Eye className="h-3 w-3" /> View Slip
                                </button>
                              )}
                              {b.paymentStatus === 'unpaid' && b.status !== 'cancelled' && (
                                <button
                                  type="button"
                                  onClick={() => onPayBooking(b)}
                                  className="px-2.5 py-1.5 rounded-md bg-[#FCCD03] text-[#00026E] font-extrabold cursor-pointer"
                                >
                                  {verifyMeta.isRejected ? 'Resubmit Proof' : verifyMeta.isProcessing ? 'Update Proof' : 'Pay Now'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setSelectedReceipt(b)}
                                className="px-3 py-1.5 rounded-md bg-[#00026E] text-white font-bold cursor-pointer inline-flex items-center gap-1"
                              >
                                <Receipt className="h-3 w-3" /> Receipt
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void downloadPaymentReceiptPdf(b, settings, {
                                    displayCurrency: currency,
                                    exchangeRateBdt: settings.exchangeRateBdt || 120,
                                  })
                                }
                                className="px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white font-bold cursor-pointer inline-flex items-center gap-1"
                              >
                                <Download className="h-3 w-3" /> E-Receipt PDF
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {paginated.totalPages > 1 && (
              <div className="flex items-center justify-between rounded-xl bg-white border border-slate-200 px-4 py-3 text-xs text-slate-600">
                <span>
                  Page {paginated.currentPage} of {paginated.totalPages} ({paginated.totalItems} transactions)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={paginated.currentPage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={paginated.currentPage >= paginated.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {paginated.items.map((b, index) => {
              const brandKey = resolvePaymentBrandKey(b.paymentMethod);
              const trxRef = b.paymentTrxId || extractPaymentTransactionRef(b.notes);
              const verifyMeta = getPaymentVerificationStatusMeta(b);
              const badge = getPaymentStatusBadge(b);
              const TypeIcon = BOOKING_TYPE_ICON[b.bookingType] || Plane;
              const ticketInfo = getCustomerTicketDisplay(b);
              const afterSales = getTicketServiceSummaryMeta(b);
              const carrierLinks =
                b.bookingType === 'flight' &&
                (ticketInfo.isReady || b.status === 'confirmed' || b.status === 'checked_in' || b.status === 'completed')
                  ? resolveAirlineOfficialLinks(b)
                  : null;

              return (
                <motion.article
                  key={b.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.26, delay: Math.min(index, 5) * 0.045 }}
                  whileHover={{ y: -2 }}
                  className="mti-feature-card mti-fare-list-bg rounded-2xl border border-indigo-200/75 p-5 sm:p-6 space-y-4 transition-shadow hover:shadow-md"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className="shrink-0">
                        <PaymentLogo id={brandKey} size="md" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopy(`ref-${b.id}`, b.bookingRef)}
                            className="inline-flex items-center gap-1 font-mono text-xs font-extrabold text-[#00026E] hover:underline cursor-pointer"
                            title="Copy Booking Reference"
                          >
                            {b.bookingRef}
                            {copiedKey === `ref-${b.id}` ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3 text-slate-400" />
                            )}
                          </button>
                          <span className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase ${badge.cls}`}>
                            {badge.label}
                          </span>
                          {afterSales && (
                            <span className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase ${afterSales.badgeClass}`}>
                              {afterSales.shortTypeLabel} · {afterSales.statusLabel}
                            </span>
                          )}
                          {b.promoCode && (
                            <span className="px-2 py-0.5 rounded-md bg-[#FCCD03]/25 text-[#00026E] text-[10px] font-extrabold uppercase">
                              Promo: {b.promoCode}
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm sm:text-base font-extrabold text-slate-900 mt-1 flex items-center gap-1.5">
                          <TypeIcon className="h-4 w-4 text-[#00026E] shrink-0" />
                          <span className="truncate">{b.title}</span>
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {b.origin ? `${b.origin} → ${b.destination}` : b.destination} · Travel Date {b.checkInDate} ·{' '}
                          {b.paymentMethod || 'Gateway Selected at Checkout'}
                          {trxRef ? ` · TrxID: ${trxRef}` : ''}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Updated {formatTimestampDisplay(b.updatedAt || b.createdAt)}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row lg:flex-col sm:items-center lg:items-end justify-between gap-2 shrink-0 border-t lg:border-t-0 border-slate-100 pt-3 lg:pt-0">
                      <div className="lg:text-right">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          {b.paymentStatus === 'paid' ? 'Net Amount Paid' : b.paymentStatus === 'refunded' ? 'Refunded Amount' : 'Amount Due'}
                        </span>
                        <p className="text-xl font-extrabold text-[#00026E] tabular-nums">
                          {formatPrice(b.totalAmount, b.currency)}
                        </p>
                        {(b.discountAmount ?? 0) > 0 && (
                          <span className="text-[11px] font-bold text-emerald-700 tabular-nums">
                            Saved {formatPrice(b.discountAmount ?? 0, b.currency)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {verifyMeta.isProcessing && (
                    <div className="mti-processing-banner rounded-xl border border-amber-300 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 text-amber-950">
                      <span>
                        <strong>Processing — Awaiting Desk Confirmation:</strong> Your TrxID &amp; payment slip are queued for Admin/Manager/Staff review before payment is marked completed.
                      </span>
                      {(b.paymentSlipDataUrl || b.paymentTrxId) && (
                        <button
                          type="button"
                          onClick={() =>
                            setSlipViewerData({
                              title: `Payment Proof · ${b.bookingRef}`,
                              subtitle: b.title,
                              referenceCode: b.bookingRef,
                              paymentMethod: b.paymentMethod,
                              paymentTrxId: b.paymentTrxId || extractPaymentReference(b.paymentMethod, b.paymentTrxId) || trxRef,
                              slipDataUrl: b.paymentSlipDataUrl,
                              slipName: b.paymentSlipName,
                              amountLabel: formatPrice(b.totalAmount, b.currency),
                              verificationStatus: verifyMeta.status,
                              submittedBy: b.customerEmail,
                              submittedAt: b.paymentSubmittedAt,
                              verifiedByEmail: b.paymentVerifiedByEmail,
                              verifiedAt: b.paymentVerifiedAt,
                              verificationNote: b.paymentVerificationNote,
                            })
                          }
                          className="rounded-lg bg-white border border-amber-300 px-2.5 py-1 text-[11px] font-extrabold text-amber-950 cursor-pointer inline-flex items-center gap-1"
                        >
                          <Eye className="h-3.5 w-3.5" /> View Submitted Slip
                        </button>
                      )}
                    </div>
                  )}

                  {verifyMeta.isRejected && (
                    <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 text-rose-950">
                      <span>
                        <strong>Payment Proof Rejected:</strong> {b.paymentVerificationNote || 'Please verify your TrxID / payment slip and resubmit.'}
                      </span>
                      {b.paymentStatus === 'unpaid' && b.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => onPayBooking(b)}
                          className="rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-3 py-1 text-[11px] font-extrabold cursor-pointer"
                        >
                          Resubmit Payment Proof
                        </button>
                      )}
                    </div>
                  )}

                  {afterSales && (b.ticketServiceDeskNote || (b.ticketServiceFee ?? 0) > 0) && (
                    <div className={`rounded-xl border px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${afterSales.badgeClass}`}>
                      <span>
                        <strong>{afterSales.headline}</strong>
                        {b.ticketServiceDeskNote ? ` · Desk: ${b.ticketServiceDeskNote}` : ''}
                      </span>
                      {(b.ticketServiceFee ?? 0) > 0 && (
                        <span className="font-mono font-extrabold">
                          Fee: {formatPrice(b.ticketServiceFee ?? 0, b.currency)}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Financial & Action Strip */}
                  <div className="rounded-xl bg-[#F5F7FA] border border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-slate-600">
                      <span>
                        Base <strong className="text-slate-900 tabular-nums">{formatPrice(b.baseAmount, b.currency)}</strong>
                      </span>
                      <span>
                        Fee/Markup <strong className="text-slate-900 tabular-nums">{formatPrice(b.markupAmount, b.currency)}</strong>
                      </span>
                      <span>
                        Tax <strong className="text-slate-900 tabular-nums">{formatPrice(b.taxAmount, b.currency)}</strong>
                      </span>
                      {(b.discountAmount ?? 0) > 0 && (
                        <span className="text-emerald-700">
                          Discount <strong>-{formatPrice(b.discountAmount ?? 0, b.currency)}</strong>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(b.paymentSlipDataUrl || b.paymentTrxId) && (
                        <button
                          type="button"
                          onClick={() =>
                            setSlipViewerData({
                              title: `Payment Proof · ${b.bookingRef}`,
                              subtitle: b.title,
                              referenceCode: b.bookingRef,
                              paymentMethod: b.paymentMethod,
                              paymentTrxId: b.paymentTrxId || extractPaymentReference(b.paymentMethod, b.paymentTrxId) || trxRef,
                              slipDataUrl: b.paymentSlipDataUrl,
                              slipName: b.paymentSlipName,
                              amountLabel: formatPrice(b.totalAmount, b.currency),
                              verificationStatus: verifyMeta.status,
                              submittedBy: b.customerEmail,
                              submittedAt: b.paymentSubmittedAt,
                              verifiedByEmail: b.paymentVerifiedByEmail,
                              verifiedAt: b.paymentVerifiedAt,
                              verificationNote: b.paymentVerificationNote,
                            })
                          }
                          className="rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 text-xs font-bold text-[#00026E] cursor-pointer inline-flex items-center gap-1"
                        >
                          <Eye className="h-3.5 w-3.5" /> View Slip
                        </button>
                      )}
                      {b.paymentStatus === 'unpaid' && b.status !== 'cancelled' && (
                        <button
                          type="button"
                          onClick={() => onPayBooking(b)}
                          className="mti-btn-colorful mti-cta-sheen rounded-lg bg-gradient-to-r from-[#FCCD03] to-amber-400 hover:from-[#eec100] hover:to-amber-500 px-3.5 py-1.5 text-xs font-extrabold text-[#00026E] cursor-pointer inline-flex items-center gap-1 shadow-sm"
                        >
                          {verifyMeta.isRejected ? 'Resubmit Proof' : verifyMeta.isProcessing ? 'Update Proof' : 'Pay Now'} <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {carrierLinks && (
                        <a
                          href={carrierLinks.manageBookingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 px-2.5 py-1.5 text-[11px] font-bold text-[#00026E] inline-flex items-center gap-1"
                        >
                          Verify {carrierLinks.airlineCode} PNR <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedReceipt(b)}
                        className="mti-btn-colorful rounded-lg bg-gradient-to-r from-[#00026E] to-blue-700 hover:from-[#0B1D8F] hover:to-blue-800 text-white px-3.5 py-1.5 text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 shadow-sm"
                      >
                        <Receipt className="h-3.5 w-3.5" /> View Receipt
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void downloadPaymentReceiptPdf(b, settings, {
                            displayCurrency: currency,
                            exchangeRateBdt: settings.exchangeRateBdt || 120,
                          })
                        }
                        className="mti-btn-colorful rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 hover:brightness-110 text-white px-3.5 py-1.5 text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5 shadow-sm"
                      >
                        <Download className="h-3.5 w-3.5" /> E-Receipt PDF
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void downloadETicketPdf(b, settings, {
                            withPrice: true,
                            displayCurrency: currency,
                            exchangeRateBdt: settings.exchangeRateBdt || 120,
                          })
                        }
                        className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer inline-flex items-center gap-1"
                      >
                        <Download className="h-3.5 w-3.5" /> {ticketInfo.isReady ? 'E-Ticket PDF' : 'Booking PDF'}
                      </button>
                    </div>
                  </div>
                </motion.article>
              );
            })}

            {paginated.totalPages > 1 && (
              <div className="flex items-center justify-between rounded-xl bg-white border border-slate-200 px-4 py-3 text-xs text-slate-600">
                <span>
                  Page {paginated.currentPage} of {paginated.totalPages} ({paginated.totalItems} transactions)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={paginated.currentPage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={paginated.currentPage >= paginated.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 font-bold disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* ANIMATED ILLUSTRATED PAYMENT SLIP & SETTLEMENT RECEIPT MODAL */}
      <PaymentReceiptModal
        booking={selectedReceipt}
        settings={settings}
        currency={currency}
        formatPrice={formatPrice}
        onClose={() => setSelectedReceipt(null)}
        onPayNow={(bk) => onPayBooking(bk)}
      />

      <PaymentSlipViewerModal
        slip={slipViewerData}
        onClose={() => setSlipViewerData(null)}
      />
    </div>
  );
}
