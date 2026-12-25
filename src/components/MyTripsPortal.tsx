import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowRight,
  BedDouble,
  Briefcase,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Gift,
  LayoutGrid,
  List,
  Lock,
  Luggage,
  MapPin,
  Plane,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Ticket,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../context/AuthContext.tsx';
import { resolveAirlineOfficialLinks } from '../lib/airlineLinks.ts';
import {
  canCancelBooking,
  canRequestTicketService,
  extractPaymentReference,
  extractPaymentTransactionRef,
  filterAndPaginate,
  formatUserFacingError,
  getCustomerTicketDisplay,
  getPaymentVerificationStatusMeta,
  getTicketServiceSummaryMeta,
  hasActiveTicketService,
  isBookingTicketProcessing,
  resolvePassengerTicketNumber,
  resolvePaymentBrandKey,
  WALLET_PAYMENT_LABEL,
} from '../lib/businessLogic.ts';
import { downloadETicketPdf, parseItineraryMeta } from '../lib/eticketPdf.ts';
import { parseHotelItineraryMeta } from '../lib/hotelVoucherPdf.ts';
import { triggerSmartPrint } from '../lib/pdfDelivery.ts';
import { downloadPaymentReceiptPdf } from '../lib/receiptPdf.ts';
import {
  fetchUserBookings,
  payBookingWithMainBalance,
  syncCustomerLocalBookings,
  updateOwnProfile,
} from '../lib/firestoreService.ts';
import {
  loadLocalBookingsForUser,
  mergeRemoteAndLocalBookings,
} from '../lib/localBookings.ts';
import {
  resolveAirlineCodeForBooking,
  resolveAirportTerminalAndRoad,
} from '../lib/iataDirectory.ts';
import type { Booking, BookingType } from '../lib/types.ts';
import { AirlineLogo } from './AirlineLogo.tsx';
import { AirlineVerificationPanel } from './AirlineVerificationPanel.tsx';
import { AnimatedSelectField } from './AnimatedFormControls.tsx';
import { AviationLoader, InlineSpinner } from './BrandEmblems.tsx';
import { PaymentLogo } from './PaymentLogos.tsx';
import { PaymentReceiptModal } from './PaymentReceiptModal.tsx';
import { PaymentSlipViewerModal, type PaymentSlipModalData } from './PaymentSlipViewerModal.tsx';
import { CancelPendingBookingModal, TicketAfterSalesModal } from './TicketAfterSalesModal.tsx';

interface MyTripsPortalProps {
  onOpenAuth: () => void;
  onGoToBook: () => void;
  onPayBooking?: (booking: Booking) => void;
  onGoToPayments?: () => void;
  onOpenProfile?: (section?: 'personal' | 'wallet' | 'travelers' | 'settings') => void;
}

const STATUS_LABELS: Record<Booking['status'], string> = {
  pending: 'Pending Review',
  confirmed: 'Confirmed',
  checked_in: 'Checked In',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const STATUS_BADGE_CLASS: Record<Booking['status'], string> = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  confirmed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  checked_in: 'bg-blue-50 text-blue-800 border-blue-200',
  completed: 'bg-slate-100 text-slate-700 border-slate-300',
  cancelled: 'bg-rose-50 text-rose-800 border-rose-200',
};

const BOOKING_TYPE_ICON: Record<BookingType, typeof Plane> = {
  flight: Plane,
  hotel: BedDouble,
  tour: Compass,
  package: Briefcase,
  giftcard: Gift,
};

function formatDurationHm(mins: number): string {
  const m = Math.max(0, Math.round(mins || 0));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return h > 0 ? `${h}h ${rem}m` : `${rem}m`;
}

function getTripProgressStep(b: Booking, ticketReady: boolean): number {
  if (b.status === 'cancelled') return 0;
  if (b.bookingType !== 'flight') {
    if (b.status === 'completed' || b.status === 'checked_in') return 4;
    if (b.paymentStatus === 'paid' && b.status === 'confirmed') return 4;
    if (b.paymentStatus === 'paid') return 3;
    return 1;
  }
  if (b.ticketDeliveryStatus === 'delivered' && ticketReady) return 4;
  if (ticketReady) return 3;
  if (b.paymentStatus === 'paid') return 2;
  return 1;
}

export function MyTripsPortal({
  onOpenAuth,
  onGoToBook,
  onPayBooking,
  onGoToPayments,
  onOpenProfile,
}: MyTripsPortalProps) {
  const {
    authReady,
    firebaseUser,
    userProfile,
    walletBalance,
    settings,
    currency,
    formatPrice,
    refreshProfile,
  } = useAuth();
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [walletPayingId, setWalletPayingId] = useState<string | null>(null);

  // Filters & View Mode
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [page, setPage] = useState(1);

  // Detail / Itinerary, Cancel, After-Sales & Payment Receipt Modals
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [afterSalesTarget, setAfterSalesTarget] = useState<Booking | null>(null);
  const [receiptTarget, setReceiptTarget] = useState<Booking | null>(null);
  const [slipViewerData, setSlipViewerData] = useState<PaymentSlipModalData | null>(null);
  const [copiedKey, setCopiedKey] = useState('');

  // Profile Edit State
  const [profileOpen, setProfileOpen] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [company, setCompany] = useState('');
  const [profession, setProfession] = useState('');
  const [homeAirport, setHomeAirport] = useState('');
  const [passportNumber, setPassportNumber] = useState('');
  const [seatPreference, setSeatPreference] = useState('Window');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);

  useEffect(() => {
    setBookings([]);
    setSelectedBooking(null);
    setCancelTarget(null);
    setAfterSalesTarget(null);
    setReceiptTarget(null);
    setSlipViewerData(null);
    setPage(1);
    setError(null);
  }, [firebaseUser?.uid]);

  const loadBookings = useCallback(async () => {
    const activeUid = firebaseUser?.uid ?? '';
    if (!activeUid) {
      setBookings([]);
      return;
    }
    const localForAccount = loadLocalBookingsForUser(activeUid);
    setBookings(localForAccount);
    setLoading(true);
    setError(null);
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
      setError(formatUserFacingError(err, 'Unable to load bookings.'));
    } finally {
      setLoading(false);
    }
  }, [firebaseUser?.uid, firebaseUser?.email]);

  useEffect(() => {
    if (authReady) {
      void loadBookings();
    }
  }, [authReady, loadBookings]);

  useEffect(() => {
    if (userProfile) {
      setDisplayName(userProfile.displayName || '');
      setPhone(userProfile.phone || '');
      setWhatsapp(userProfile.whatsapp || '');
      setCompany(userProfile.company || '');
      setProfession(userProfile.profession || '');
      setHomeAirport(userProfile.homeAirport || '');
      setPassportNumber(userProfile.passportNumber || '');
      setSeatPreference(userProfile.seatPreference || 'Window');
    }
  }, [userProfile]);

  useEffect(() => {
    if (!selectedBooking) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !cancelTarget && !afterSalesTarget && !receiptTarget) {
        setSelectedBooking(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedBooking, cancelTarget, afterSalesTarget, receiptTarget]);

  const stats = useMemo(() => {
    const total = bookings.length;
    const confirmed = bookings.filter((b) =>
      b.status === 'confirmed' || b.status === 'checked_in' || b.status === 'completed',
    ).length;
    const delivered = bookings.filter((b) => getCustomerTicketDisplay(b).isReady).length;
    const processing = bookings.filter((b) => isBookingTicketProcessing(b)).length;
    const unpaid = bookings.filter((b) => b.paymentStatus === 'unpaid' && b.status !== 'cancelled').length;
    return { total, confirmed, delivered, processing, unpaid };
  }, [bookings]);

  const paginated = useMemo(
    () =>
      filterAndPaginate({
        items: bookings,
        search,
        searchFields: (b) => [
          b.bookingRef,
          b.reservationPnr ?? '',
          b.airlinePnr ?? '',
          b.ticketNumber ?? '',
          b.externalRef ?? '',
          b.title,
          b.subtitle ?? '',
          b.origin ?? '',
          b.destination,
          b.customerName,
          b.provider,
          b.paymentMethod ?? '',
          b.paymentTrxId ?? '',
          b.ticketServiceType ?? '',
        ],
        filterFn: (b) => {
          if (typeFilter !== 'all' && b.bookingType !== typeFilter) return false;
          if (statusFilter === 'unpaid') {
            return b.paymentStatus === 'unpaid' && b.status !== 'cancelled';
          }
          if (statusFilter === 'processing') {
            return isBookingTicketProcessing(b);
          }
          if (statusFilter === 'after_sales') {
            return hasActiveTicketService(b);
          }
          if (statusFilter !== 'all' && b.status !== statusFilter) return false;
          return true;
        },
        page,
        pageSize: 6,
      }),
    [bookings, search, statusFilter, typeFilter, page],
  );

  const handleCopy = (key: string, val: string) => {
    void navigator.clipboard?.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const applyBookingUpdate = (updated: Booking) => {
    setBookings((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    setSelectedBooking((prev) => (prev?.id === updated.id ? updated : prev));
    void loadBookings();
  };

  const handlePayWithMainBalance = async (target: Booking) => {
    if (!firebaseUser) {
      onOpenAuth();
      return;
    }
    setError(null);
    setWalletPayingId(target.id);
    try {
      const res = await payBookingWithMainBalance({
        userId: firebaseUser.uid,
        userEmail: userProfile?.email || firebaseUser.email || target.customerEmail,
        userName: userProfile?.displayName || target.customerName,
        payableUsd: target.totalAmount,
        existingBooking: target,
      });
      await refreshProfile().catch(() => undefined);
      const updated: Booking = {
        ...target,
        id: res.bookingId,
        status: 'confirmed',
        paymentStatus: 'paid',
        paymentMethod: WALLET_PAYMENT_LABEL,
        walletTxId: res.walletTxId,
        notes: [target.notes, `Paid via Main Balance (Tx: ${res.walletTxId.toUpperCase()})`].filter(Boolean).join('\n'),
        updatedAt: new Date().toISOString(),
      };
      applyBookingUpdate(updated);
      setSelectedBooking(updated);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to pay using Main Balance.'));
    } finally {
      setWalletPayingId(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || displayName.trim().length < 2) return;
    setSavingProfile(true);
    setProfileMessage(null);
    try {
      await updateOwnProfile(firebaseUser.uid, {
        displayName,
        phone,
        whatsapp,
        company,
        profession,
        homeAirport: homeAirport.toUpperCase().slice(0, 6),
        passportNumber: passportNumber.toUpperCase(),
        seatPreference,
      });
      await refreshProfile();
      setProfileMessage('Traveler profile updated.');
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to update profile.'));
    } finally {
      setSavingProfile(false);
    }
  };

  if (!firebaseUser) {
    return (
      <section className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
        <div className="mti-fare-list-bg mti-panel-enter border border-indigo-200/80 rounded-2xl p-10 text-center space-y-4 shadow-sm">
          <span className="h-14 w-14 rounded-2xl bg-gradient-to-br from-[#00026E] to-[#1D4ED8] text-[#FCCD03] mx-auto flex items-center justify-center shadow-sm">
            <Plane className="h-7 w-7" />
          </span>
          <h1 className="text-2xl font-extrabold text-[#00026E]">Sign in to view your My Trips Hub</h1>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Access live flight &amp; hotel itineraries, terminal &amp; gate approach directions, official airline PNR links, and downloadable e-ticket PDFs.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onOpenAuth}
              className="mti-btn-colorful mti-cta-sheen px-6 py-2.5 text-[#00026E] text-sm font-extrabold rounded-xl cursor-pointer"
            >
              Sign In or Register
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <div className="mti-stage-animated bg-[#F5F7FA] min-h-screen py-8">
      <section className="max-w-[1220px] mx-auto px-4 sm:px-6 space-y-6">
        {/* Hero Header */}
        <div className="mti-drawer-header-colorful mti-panel-enter rounded-2xl text-white p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-md">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#FCCD03]">
                Account Hub · {userProfile?.displayName || firebaseUser.displayName || 'Traveler'}
              </p>
              <span className="inline-flex items-center gap-1 rounded-lg bg-white/15 border border-white/25 px-2 py-0.5 text-[10px] font-mono font-bold text-cyan-100">
                ID: {firebaseUser.uid.slice(0, 8)}…{firebaseUser.uid.slice(-4)} · {userProfile?.email || firebaseUser.email}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold mt-1">
              My Trips &amp; Detailed Itineraries
            </h1>
            <p className="text-xs text-blue-100/85 mt-1">
              Showing bookings exclusively for this account ({userProfile?.email || firebaseUser.email}). Inspect segment terminals, official airline PNRs, and e-tickets.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {onGoToPayments && (
              <button
                type="button"
                onClick={onGoToPayments}
                className="px-3.5 py-2 text-xs font-bold bg-white/15 hover:bg-white/25 text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <Receipt className="w-3.5 h-3.5" />
                Payment History
              </button>
            )}
            <button
              type="button"
              onClick={() => setProfileOpen((p) => !p)}
              className="px-3.5 py-2 text-xs font-bold bg-white/15 hover:bg-white/25 text-white rounded-lg cursor-pointer"
            >
              {profileOpen ? 'Close Profile' : 'Edit Profile'}
            </button>
            <button
              type="button"
              onClick={() => void loadBookings()}
              className="px-3.5 py-2 text-xs font-bold bg-white/15 hover:bg-white/25 text-white rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              {loading ? <InlineSpinner size="xs" tone="gold" /> : <RefreshCw className="w-3.5 h-3.5" />}
              <span>{loading ? 'Syncing...' : 'Refresh'}</span>
            </button>
            <button
              type="button"
              onClick={onGoToBook}
              className="mti-btn-colorful mti-cta-sheen px-4 py-2 text-xs font-extrabold text-[#00026E] rounded-xl cursor-pointer whitespace-nowrap shrink-0"
            >
              New Booking
            </button>
          </div>
        </div>

        {/* 4 Animated Trip Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.02 }}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.985 }}
            onClick={() => {
              setStatusFilter('all');
              setPage(1);
            }}
            className={`mti-fare-list-bg mti-card-interactive text-left rounded-2xl border p-4 sm:p-5 cursor-pointer transition-shadow ${
              statusFilter === 'all'
                ? 'border-[#00026E] ring-2 ring-[#00026E]/15 shadow-md'
                : 'border-indigo-200/70'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Trips</span>
              <span className="h-8 w-8 rounded-lg bg-blue-50 text-[#00026E] flex items-center justify-center">
                <Briefcase className="h-4 w-4" />
              </span>
            </div>
            <p className="text-2xl font-extrabold text-[#00026E] mt-2 tabular-nums">{stats.total}</p>
            <span className="text-[11px] text-slate-500 font-medium">All flights, stays &amp; tours</span>
          </motion.button>

          <motion.button
            type="button"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.07 }}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.985 }}
            onClick={() => {
              setStatusFilter('confirmed');
              setPage(1);
            }}
            className={`mti-fare-list-bg mti-card-interactive text-left rounded-2xl border p-4 sm:p-5 cursor-pointer transition-shadow ${
              statusFilter === 'confirmed'
                ? 'border-emerald-500 ring-2 ring-emerald-400/20 shadow-md'
                : 'border-indigo-200/70'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Confirmed</span>
              <span className="h-8 w-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 className="h-4 w-4" />
              </span>
            </div>
            <p className="text-2xl font-extrabold text-emerald-700 mt-2 tabular-nums">{stats.confirmed}</p>
            <span className="text-[11px] text-slate-500 font-medium">Ready for departure</span>
          </motion.button>

          <motion.button
            type="button"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.12 }}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.985 }}
            onClick={() => {
              setStatusFilter((prev) => (prev === 'processing' ? 'all' : 'processing'));
              setPage(1);
            }}
            className={`mti-fare-list-bg mti-card-interactive text-left rounded-2xl border p-4 sm:p-5 cursor-pointer transition-shadow ${
              statusFilter === 'processing'
                ? 'border-amber-500 ring-2 ring-amber-400/25 shadow-md'
                : 'border-indigo-200/70'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">PNR / E-Tickets</span>
              <span className="h-8 w-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
                <Ticket className="h-4 w-4" />
              </span>
            </div>
            <p className="text-2xl font-extrabold text-[#00026E] mt-2 tabular-nums">
              {stats.delivered}
              {stats.processing > 0 && (
                <span className="ml-2 text-xs font-extrabold text-amber-700">· {stats.processing} Processing</span>
              )}
            </p>
            <span className="text-[11px] text-slate-500 font-medium">
              {stats.processing > 0 ? 'Click to filter processing Ticket # & PNR' : 'Issued & carrier verifiable'}
            </span>
          </motion.button>

          <motion.button
            type="button"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 0.17 }}
            whileHover={{ y: -3 }}
            whileTap={{ scale: 0.985 }}
            onClick={() => {
              setStatusFilter('unpaid');
              setPage(1);
            }}
            className={`mti-fare-list-bg mti-card-interactive text-left rounded-2xl border p-4 sm:p-5 cursor-pointer transition-shadow ${
              statusFilter === 'unpaid'
                ? 'border-amber-500 ring-2 ring-amber-400/25 shadow-md'
                : 'border-indigo-200/70'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Pending Payment</span>
              <span className="h-8 w-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                <Clock className="h-4 w-4" />
              </span>
            </div>
            <p className="text-2xl font-extrabold text-amber-700 mt-2 tabular-nums">{stats.unpaid}</p>
            <span className="text-[11px] text-slate-500 font-medium">Awaiting checkout completion</span>
          </motion.button>
        </div>

        {/* Traveler Profile Editor */}
        <AnimatePresence>
          {profileOpen && (
            <motion.form
              key="profile-editor"
              initial={{ opacity: 0, y: -10, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.985 }}
              transition={{ type: 'spring', stiffness: 320, damping: 26 }}
              onSubmit={(e) => void handleSaveProfile(e)}
              className="mti-profile-card-colorful rounded-2xl border border-indigo-200/80 p-6 space-y-4 shadow-sm"
            >
              <div className="mti-colorful-top-ribbon" aria-hidden="true" />
              <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pt-1">
                <div>
                  <h2 className="text-base font-extrabold text-[#00026E]">Quick Traveler Profile &amp; Aviation Details</h2>
                  <p className="text-[11px] text-slate-500">
                    Update primary traveler details or open the Custom Profiles Studio for multi-traveler presets.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {profileMessage && (
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                      {profileMessage}
                    </span>
                  )}
                  {onOpenProfile && (
                    <button
                      type="button"
                      onClick={() => onOpenProfile('travelers')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FCCD03] hover:bg-[#eab308] text-[#00026E] text-xs font-extrabold cursor-pointer shadow-xs"
                    >
                      <Users className="w-3.5 h-3.5" />
                      Open Full &amp; Custom Profiles Studio
                    </button>
                  )}
                </div>
              </div>
              <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label htmlFor="prof-name" className="block text-xs font-bold text-slate-700 mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="mti-field-box mti-input-colorful w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl"
                  />
                </div>
                <div>
                  <label htmlFor="prof-phone" className="block text-xs font-bold text-slate-700 mb-1.5">
                    Phone Number
                  </label>
                  <input
                    id="prof-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+880 1700 000000"
                    className="mti-field-box mti-input-colorful w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl"
                  />
                </div>
                <div>
                  <label htmlFor="prof-whatsapp" className="block text-xs font-bold text-slate-700 mb-1.5">
                    WhatsApp Number
                  </label>
                  <input
                    id="prof-whatsapp"
                    type="tel"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="+880 1700 000000"
                    className="mti-field-box mti-input-colorful w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl"
                  />
                </div>
                <div>
                  <label htmlFor="prof-comp" className="block text-xs font-bold text-slate-700 mb-1.5">
                    Organization / Company
                  </label>
                  <input
                    id="prof-comp"
                    type="text"
                    value={company}
                    onChange={(e) => setCompany(e.target.value)}
                    placeholder="Company Ltd."
                    className="mti-field-box mti-input-colorful w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl"
                  />
                </div>
                <div>
                  <label htmlFor="prof-prof" className="block text-xs font-bold text-slate-700 mb-1.5">
                    Profession / Designation
                  </label>
                  <input
                    id="prof-prof"
                    type="text"
                    value={profession}
                    onChange={(e) => setProfession(e.target.value)}
                    placeholder="e.g. Managing Director"
                    className="mti-field-box mti-input-colorful w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl"
                  />
                </div>
                <div>
                  <label htmlFor="prof-airport" className="block text-xs font-bold text-slate-700 mb-1.5">
                    Home Airport (IATA)
                  </label>
                  <input
                    id="prof-airport"
                    type="text"
                    maxLength={6}
                    value={homeAirport}
                    onChange={(e) => setHomeAirport(e.target.value.toUpperCase())}
                    placeholder="DAC"
                    className="mti-field-box mti-input-colorful w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm font-semibold font-mono rounded-xl uppercase"
                  />
                </div>
                <div>
                  <label htmlFor="prof-passport" className="block text-xs font-bold text-slate-700 mb-1.5">
                    Passport Number
                  </label>
                  <input
                    id="prof-passport"
                    type="text"
                    value={passportNumber}
                    onChange={(e) => setPassportNumber(e.target.value.toUpperCase())}
                    placeholder="A00112233"
                    className="mti-field-box mti-input-colorful w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm font-semibold font-mono rounded-xl uppercase"
                  />
                </div>
                <div>
                  <label htmlFor="prof-seat" className="block text-xs font-bold text-slate-700 mb-1.5">
                    Seat Preference
                  </label>
                  <AnimatedSelectField
                    ariaLabel="Seat Preference"
                    value={seatPreference}
                    onChange={(val) => setSeatPreference(val)}
                    size="sm"
                    options={[
                      { value: 'Window', label: 'Window' },
                      { value: 'Aisle', label: 'Aisle' },
                      { value: 'Front Cabin', label: 'Front Cabin' },
                      { value: 'Extra Legroom', label: 'Extra Legroom' },
                    ]}
                  />
                </div>
              </div>
              <div className="relative z-10 flex flex-wrap items-center justify-end gap-2">
                {!firebaseUser && onOpenProfile && (
                  <button
                    type="button"
                    onClick={() => onOpenProfile('personal')}
                    className="px-3.5 py-2 rounded-lg border border-indigo-200 bg-white text-xs font-bold text-[#00026E] cursor-pointer"
                  >
                    Edit Guest Profile in Studio
                  </button>
                )}
                {firebaseUser && (
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#00026E] hover:bg-[#0B1D8F] text-white text-xs font-bold rounded-lg cursor-pointer disabled:opacity-60"
                  >
                    {savingProfile && <InlineSpinner size="xs" tone="gold" />}
                    <span>{savingProfile ? 'Saving Profile...' : 'Save Profile'}</span>
                  </button>
                )}
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        {error && (
          <div role="alert" className="p-4 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
            {error}
          </div>
        )}

        {/* Search, Animated Filter Options & View Toggle */}
        <div className="mti-fare-list-bg rounded-2xl border border-slate-200 p-4 space-y-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[240px] max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search bookings by reference or destination"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search reference, PNR, ticket #, airline, or destination..."
                className="mti-field-box mti-input-colorful w-full min-h-[42px] pl-9 pr-9 py-2 text-xs font-medium rounded-xl"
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
              <div className="w-52">
                <AnimatedSelectField
                  ariaLabel="Filter bookings by status"
                  align="right"
                  size="sm"
                  hideBadgeInTrigger
                  showDescriptionInTrigger={false}
                  dropdownMinWidth={240}
                  value={statusFilter}
                  onChange={(val) => {
                    setStatusFilter(val);
                    setPage(1);
                  }}
                  options={[
                    { value: 'all', label: 'All Statuses', description: 'Show every trip state' },
                    { value: 'processing', label: 'Processing Ticket / PNR', description: 'Payment accepted · awaiting Ticket # & PNR' },
                    { value: 'pending', label: 'Pending Review', description: 'Awaiting desk confirmation' },
                    { value: 'confirmed', label: 'Confirmed', description: 'Approved reservations' },
                    { value: 'checked_in', label: 'Checked In', description: 'Ready at terminal' },
                    { value: 'completed', label: 'Completed', description: 'Past completed trips' },
                    { value: 'unpaid', label: 'Unpaid Only', description: 'Awaiting payment checkout' },
                    { value: 'after_sales', label: 'Void / Refund / Reissue', description: 'Post-issue ticket requests' },
                    { value: 'cancelled', label: 'Cancelled', description: 'Cancelled bookings' },
                  ]}
                />
              </div>

              {(search || statusFilter !== 'all' || typeFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('all');
                    setTypeFilter('all');
                    setPage(1);
                  }}
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 hover:border-[#00026E] text-xs font-bold text-[#00026E] bg-slate-50 hover:bg-white inline-flex items-center gap-1 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" /> Reset
                </button>
              )}

              <div className="inline-flex rounded-xl border border-indigo-200/80 bg-white/80 p-1 min-h-[42px] items-center">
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
                          layoutId="mytrips-view-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#00026E] to-[#1D4ED8]"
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

          {/* Animated Booking Type Option Pills */}
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
            {([
              { id: 'all', label: 'All Trips' },
              { id: 'flight', label: 'Flights' },
              { id: 'hotel', label: 'Hotels' },
              { id: 'tour', label: 'Tours' },
              { id: 'package', label: 'Packages' },
              { id: 'giftcard', label: 'Gift Cards' },
            ]).map((opt) => {
              const active = typeFilter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setTypeFilter(opt.id);
                    setPage(1);
                  }}
                  className={`relative px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    active ? 'text-[#00026E]' : 'text-slate-600 hover:text-[#00026E] hover:bg-slate-50'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="mytrips-type-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#FCCD03] to-[#F59E0B]"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Content */}
        {loading ? (
          <AviationLoader
            mode="general"
            title="Loading your travel reservations & e-tickets..."
            subtitle="Syncing live itinerary segments, PNR codes, and issued tickets."
            compact
          />
        ) : paginated.items.length === 0 ? (
          <div className="mti-fare-list-bg mti-panel-enter border border-indigo-200/80 rounded-2xl p-12 text-center space-y-3">
            <Plane className="h-12 w-12 text-slate-300 mx-auto" />
            <h2 className="text-lg font-extrabold text-[#00026E]">No reservations found</h2>
            <p className="text-xs text-slate-600">
              {bookings.length === 0
                ? 'You have not placed any flight, hotel, or package bookings yet.'
                : 'No bookings match your current search or filter settings.'}
            </p>
            <button
              type="button"
              onClick={onGoToBook}
              className="mti-btn-colorful mti-cta-sheen px-5 py-2.5 text-[#00026E] text-xs font-extrabold rounded-xl cursor-pointer"
            >
              Search Live Flights &amp; Hotels
            </button>
          </div>
        ) : viewMode === 'cards' ? (
          <div className="space-y-4">
            {paginated.items.map((bk, idx) => {
              const ticketInfo = getCustomerTicketDisplay(bk);
              const hotelMeta = bk.bookingType === 'hotel' ? parseHotelItineraryMeta(bk.itineraryMeta) : null;
              const parsedMeta = bk.bookingType === 'hotel' ? null : parseItineraryMeta(bk.itineraryMeta);
              const firstLeg = parsedMeta?.legs[0];
              const lastLeg = parsedMeta?.legs[parsedMeta.legs.length - 1];
              const airlineCode =
                firstLeg?.airlineCode ||
                resolveAirlineCodeForBooking({
                  airlineName: firstLeg?.airline,
                  flightNumber: firstLeg?.flightNumber,
                  title: bk.title,
                  subtitle: bk.subtitle,
                  provider: bk.provider,
                });
              const step = getTripProgressStep(bk, ticketInfo.isReady);
              const showCarrierQuickLinks =
                bk.bookingType === 'flight' &&
                (ticketInfo.isReady ||
                  bk.status === 'confirmed' ||
                  bk.status === 'checked_in' ||
                  bk.status === 'completed');
              const carrierLinks = showCarrierQuickLinks ? resolveAirlineOfficialLinks(bk) : null;
              const TypeIcon = BOOKING_TYPE_ICON[bk.bookingType] || Plane;
              const brandKey = resolvePaymentBrandKey(bk.paymentMethod);
              const isProcessingTicket = isBookingTicketProcessing(bk);
              const ticketServiceUnlocked = canRequestTicketService(bk);
              const showAfterSalesControl =
                bk.paymentStatus === 'paid' && bk.status !== 'cancelled' && bk.status !== 'completed';

              return (
                <motion.article
                  key={bk.id}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.26, delay: Math.min(idx, 5) * 0.045 }}
                  whileHover={{ y: -2 }}
                  className="mti-feature-card mti-fare-list-bg rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 transition-shadow hover:shadow-md"
                >
                  {/* Top Row: Carrier/Type, Title, Status & Total */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      {bk.bookingType === 'flight' ? (
                        <AirlineLogo
                          code={airlineCode}
                          name={firstLeg?.airline || bk.title}
                          size="md"
                          className="shrink-0 mt-0.5"
                        />
                      ) : (
                        <span className="h-11 w-11 rounded-xl bg-[#00026E]/10 text-[#00026E] flex items-center justify-center shrink-0">
                          <TypeIcon className="h-5 w-5" />
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleCopy(`trip-ref-${bk.id}`, bk.bookingRef)}
                            className="inline-flex items-center gap-1 font-mono text-xs font-extrabold text-[#00026E] hover:underline cursor-pointer"
                            title="Copy Booking Ref"
                          >
                            {bk.bookingRef}
                            {copiedKey === `trip-ref-${bk.id}` ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3 text-slate-400" />
                            )}
                          </button>
                          <span className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase ${STATUS_BADGE_CLASS[bk.status]}`}>
                            {STATUS_LABELS[bk.status]}
                          </span>
                          {(() => {
                            const verifyMeta = getPaymentVerificationStatusMeta(bk);
                            if (verifyMeta.isProcessing || verifyMeta.isRejected) {
                              return (
                                <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[10px] font-extrabold uppercase ${verifyMeta.badgeClass}`}>
                                  {verifyMeta.isProcessing && <span className="mti-processing-dot h-2 w-2 rounded-full bg-amber-500" />}
                                  {verifyMeta.label}
                                </span>
                              );
                            }
                            return null;
                          })()}
                          {isProcessingTicket && (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border border-amber-300 bg-amber-50 text-amber-900 text-[10px] font-extrabold uppercase">
                              <span className="mti-processing-dot h-2 w-2 rounded-full bg-amber-500" />
                              Processing · Payment Accepted
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                            {bk.bookingType}
                          </span>
                        </div>

                        <h2 className="text-base sm:text-lg font-extrabold text-slate-900 mt-1">
                          {bk.title}
                        </h2>
                        {bk.subtitle && (
                          <p className="text-xs text-slate-600 mt-0.5">{bk.subtitle}</p>
                        )}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 mt-1.5">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-[#00026E]" />
                            <strong className="text-slate-800">
                              {bk.origin ? `${bk.origin} → ${bk.destination}` : bk.destination}
                            </strong>
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Calendar className="h-3.5 w-3.5 text-slate-400" />
                            {bk.checkInDate}
                            {bk.checkOutDate ? ` → ${bk.checkOutDate}` : ''}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3.5 w-3.5 text-slate-400" />
                            {bk.travelersCount} Traveler{bk.travelersCount > 1 ? 's' : ''}
                          </span>
                          {parsedMeta && (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                              <Luggage className="h-3.5 w-3.5" />
                              {parsedMeta.checkedBaggage} · {parsedMeta.cabinLabel}
                            </span>
                          )}
                          {hotelMeta && (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                              <BedDouble className="h-3.5 w-3.5" />
                              {hotelMeta.roomCategory} · {hotelMeta.mealPlanCode || hotelMeta.mealPlan || 'RO'} · In {hotelMeta.checkInTimeText || '02:00 PM'} / Out {hotelMeta.checkOutTimeText || '11:00 AM'}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-2 border-t lg:border-t-0 border-slate-100 pt-3 lg:pt-0 shrink-0">
                      <div className="lg:text-right">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          Total ({bk.paymentStatus.toUpperCase()})
                        </span>
                        <p className="text-xl font-extrabold text-[#00026E] tabular-nums">
                          {formatPrice(bk.totalAmount, bk.currency)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <PaymentLogo id={brandKey} size="sm" />
                        <span className="text-[11px] font-semibold text-slate-500">
                          {bk.paymentMethod || 'Pending'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {(() => {
                    const verifyMeta = getPaymentVerificationStatusMeta(bk);
                    const cardTrx = bk.paymentTrxId || extractPaymentTransactionRef(bk.notes);
                    if (verifyMeta.isProcessing) {
                      return (
                        <div className="mti-processing-banner rounded-xl border border-amber-300 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
                          <div className="flex items-start sm:items-center gap-2.5">
                            <Clock className="h-4 w-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
                            <div>
                              <p className="font-extrabold">
                                Processing Review — Awaiting Desk Payment Confirmation
                              </p>
                              <p className="text-[11px] text-amber-900/90">
                                {cardTrx ? `Submitted TrxID: ${cardTrx}. ` : ''}
                                Admin, Manager, or Staff Desk is verifying your payment slip &amp; TrxID before marking this booking Paid &amp; Confirmed.
                              </p>
                            </div>
                          </div>
                          {(bk.paymentSlipDataUrl || bk.paymentTrxId) && (
                            <button
                              type="button"
                              onClick={() =>
                                setSlipViewerData({
                                  title: `Payment Proof · ${bk.bookingRef}`,
                                  subtitle: bk.title,
                                  referenceCode: bk.bookingRef,
                                  paymentMethod: bk.paymentMethod,
                                  paymentTrxId: cardTrx || extractPaymentReference(bk.paymentMethod, bk.paymentTrxId),
                                  slipDataUrl: bk.paymentSlipDataUrl,
                                  slipName: bk.paymentSlipName,
                                  amountLabel: formatPrice(bk.totalAmount, bk.currency),
                                  verificationStatus: verifyMeta.status,
                                  submittedBy: bk.customerEmail,
                                  submittedAt: bk.paymentSubmittedAt,
                                  verifiedByEmail: bk.paymentVerifiedByEmail,
                                  verifiedAt: bk.paymentVerifiedAt,
                                  verificationNote: bk.paymentVerificationNote,
                                })
                              }
                              className="rounded-lg bg-white border border-amber-300 px-2.5 py-1 text-[10px] font-extrabold uppercase text-amber-900 cursor-pointer inline-flex items-center gap-1"
                            >
                              <Eye className="h-3 w-3" /> View Slip
                            </button>
                          )}
                        </div>
                      );
                    }
                    if (verifyMeta.isRejected) {
                      return (
                        <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-950">
                          <div>
                            <p className="font-extrabold">Payment Proof Rejected — Action Required</p>
                            <p className="text-[11px] text-rose-900/90">
                              {bk.paymentVerificationNote || 'Desk could not confirm your TrxID/slip. Please upload a valid payment slip.'}
                            </p>
                          </div>
                          {bk.paymentStatus === 'unpaid' && bk.status !== 'cancelled' && onPayBooking && (
                            <button
                              type="button"
                              onClick={() => onPayBooking(bk)}
                              className="rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-3 py-1.5 text-[11px] font-extrabold cursor-pointer"
                            >
                              Resubmit Payment Proof
                            </button>
                          )}
                        </div>
                      );
                    }
                    return null;
                  })()}

                  {/* Animated Processing Banner: Payment Accepted -> Wait for Ticket # & PNR */}
                  {isProcessingTicket && (
                    <div className="mti-processing-banner rounded-xl border border-amber-300 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
                      <div className="flex items-start sm:items-center gap-2.5">
                        <Clock className="h-4 w-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
                        <div>
                          <p className="font-extrabold">
                            Processing — Payment Accepted, Awaiting Ticket # &amp; PNR Issuance
                          </p>
                          <p className="text-[11px] text-amber-900/90">
                            Please wait while MTI Desk issues your Reservation PNR, Airline PNR &amp; E-Ticket Number. Void, Refund &amp; Reissue options unlock automatically once delivered.
                          </p>
                        </div>
                      </div>
                      <span className="font-mono text-[10px] font-extrabold uppercase px-2 py-1 rounded-md bg-white/80 border border-amber-300 text-amber-900">
                        Processing
                      </span>
                    </div>
                  )}

                  {/* Quick Flight Segment Strip if parsedMeta exists */}
                  {firstLeg && (
                    <div className="rounded-xl bg-[#F5F7FA] border border-slate-200 p-3.5 grid grid-cols-1 md:grid-cols-3 gap-3 items-center text-xs">
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          Departure · {firstLeg.origin}
                        </span>
                        <p className="font-extrabold text-[#00026E] font-mono">
                          {firstLeg.departureTime}
                        </p>
                        <p className="text-[11px] text-slate-600 truncate">
                          {firstLeg.originTerminal || 'Main Terminal'}
                        </p>
                      </div>
                      <div className="flex flex-col items-start md:items-center text-center">
                        <span className="text-[10px] font-bold uppercase text-slate-500">
                          {parsedMeta!.legs.length > 1
                            ? `${parsedMeta!.legs.length} Flight Segments`
                            : firstLeg.stops === 0
                              ? 'Direct Flight'
                              : `${firstLeg.stops} Stop`}
                          {' · '}
                          {formatDurationHm(firstLeg.durationMinutes)}
                        </span>
                        <div className="w-full max-w-[180px] flex items-center gap-1 my-1">
                          <span className="h-2 w-2 rounded-full bg-[#00026E]" />
                          <span className="h-0.5 flex-1 bg-[#00026E]/30" />
                          <Plane className="h-3.5 w-3.5 text-[#00026E]" />
                          <span className="h-0.5 flex-1 bg-[#00026E]/30" />
                          <span className="h-2 w-2 rounded-full bg-[#FCCD03] border border-[#00026E]" />
                        </div>
                        <span className="text-[10px] font-semibold text-slate-500">
                          {firstLeg.flightNumber} {firstLeg.aircraft ? `· ${firstLeg.aircraft}` : ''}
                        </span>
                      </div>
                      <div className="md:text-right">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">
                          Arrival · {lastLeg?.destination || bk.destination}
                        </span>
                        <p className="font-extrabold text-[#00026E] font-mono">
                          {lastLeg?.arrivalTime || 'Scheduled'}
                        </p>
                        <p className="text-[11px] text-slate-600 truncate">
                          {lastLeg?.destinationTerminal || 'International / Domestic Terminal'}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Animated 4-Step Milestone Bar */}
                  {bk.status !== 'cancelled' && (
                    <div className="space-y-1.5">
                      <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                        <motion.div
                          className="h-full bg-[#00026E] rounded-full"
                          initial={{ width: 0 }}
                          animate={{ width: `${(step / 4) * 100}%` }}
                          transition={{ duration: 0.5, ease: 'easeOut' }}
                        />
                      </div>
                      <div className="grid grid-cols-4 gap-2 text-[10px] font-bold">
                        {[
                          ['1. Reserved', step >= 1],
                          ['2. Payment Confirmed', step >= 2],
                          ['3. PNR Issued', step >= 3],
                          [bk.bookingType === 'flight' ? '4. E-Ticket Ready' : '4. Voucher Confirmed', step >= 4],
                        ].map(([label, done]) => (
                          <span key={String(label)} className={done ? 'text-[#00026E]' : 'text-slate-400'}>
                            {String(label)}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* PNR & Actions Bar */}
                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {bk.bookingType === 'hotel' ? (
                        ticketInfo.isReady ? (
                          <>
                            <span className="px-2 py-1 rounded-md bg-emerald-50 border border-emerald-200 font-mono text-[11px] font-bold text-emerald-900">
                              Hotel Conf ID: {ticketInfo.reservationPnr}
                            </span>
                            {hotelMeta && (
                              <span className="px-2 py-1 rounded-md bg-indigo-50 border border-indigo-200 font-mono text-[11px] font-bold text-indigo-900">
                                {hotelMeta.roomsCount} Room{hotelMeta.roomsCount > 1 ? 's' : ''} · {hotelMeta.nights} Night{hotelMeta.nights > 1 ? 's' : ''} · {hotelMeta.mealPlanCode || hotelMeta.mealPlan || 'RO'}
                              </span>
                            )}
                          </>
                        ) : bk.status !== 'cancelled' ? (
                          <span className="text-[11px] font-semibold text-amber-700">
                            Hotel Confirmation ID pending property &amp; MTI Desk release
                          </span>
                        ) : null
                      ) : ticketInfo.isReady ? (
                        <>
                          <span className="px-2 py-1 rounded-md bg-indigo-50 border border-indigo-200 font-mono text-[11px] font-bold text-indigo-900">
                            Res PNR: {ticketInfo.reservationPnr}
                          </span>
                          <span className="px-2 py-1 rounded-md bg-blue-50 border border-blue-200 font-mono text-[11px] font-bold text-blue-900">
                            Air PNR: {ticketInfo.airlinePnr}
                          </span>
                          <span className="px-2 py-1 rounded-md bg-emerald-50 border border-emerald-200 font-mono text-[11px] font-bold text-emerald-800 break-all">
                            {bk.passengers && bk.passengers.length > 1
                              ? `Tickets (${bk.passengers.length}): ${ticketInfo.ticketNumber}`
                              : `Ticket: ${ticketInfo.ticketNumber}`}
                          </span>
                        </>
                      ) : bk.bookingType === 'flight' && bk.status !== 'cancelled' ? (
                        <span className="text-[11px] font-semibold text-amber-700">
                          PNR &amp; E-Ticket # pending MTI Desk issuance
                        </span>
                      ) : null}

                      {carrierLinks && (
                        <>
                          <a
                            href={carrierLinks.manageBookingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1 text-[11px] font-bold text-[#00026E]"
                          >
                            Verify {carrierLinks.airlineCode} PNR <ExternalLink className="h-3 w-3" />
                          </a>
                          <a
                            href={carrierLinks.ticketReceiptUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-800"
                          >
                            Official Airline PDF <ExternalLink className="h-3 w-3" />
                          </a>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(bk.paymentSlipDataUrl || bk.paymentTrxId) && (
                        <button
                          type="button"
                          onClick={() => {
                            const verifyMeta = getPaymentVerificationStatusMeta(bk);
                            const cardTrx = bk.paymentTrxId || extractPaymentTransactionRef(bk.notes);
                            setSlipViewerData({
                              title: `Payment Proof · ${bk.bookingRef}`,
                              subtitle: bk.title,
                              referenceCode: bk.bookingRef,
                              paymentMethod: bk.paymentMethod,
                              paymentTrxId: cardTrx || extractPaymentReference(bk.paymentMethod, bk.paymentTrxId),
                              slipDataUrl: bk.paymentSlipDataUrl,
                              slipName: bk.paymentSlipName,
                              amountLabel: formatPrice(bk.totalAmount, bk.currency),
                              verificationStatus: verifyMeta.status,
                              submittedBy: bk.customerEmail,
                              submittedAt: bk.paymentSubmittedAt,
                              verifiedByEmail: bk.paymentVerifiedByEmail,
                              verifiedAt: bk.paymentVerifiedAt,
                              verificationNote: bk.paymentVerificationNote,
                            });
                          }}
                          className="rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 text-xs font-bold text-[#00026E] cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          <Eye className="h-3.5 w-3.5" /> View Slip
                        </button>
                      )}
                      {bk.paymentStatus === 'unpaid' && bk.status !== 'cancelled' && onPayBooking && (() => {
                        const verifyMeta = getPaymentVerificationStatusMeta(bk);
                        return (
                          <button
                            type="button"
                            onClick={() => onPayBooking(bk)}
                            className="mti-btn-colorful mti-cta-sheen rounded-xl px-3.5 py-1.5 text-xs font-extrabold text-[#00026E] cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                          >
                            <CreditCard className="h-3.5 w-3.5" /> {verifyMeta.isRejected ? 'Resubmit Proof' : verifyMeta.isProcessing ? 'Update Proof' : 'Pay Now'}
                          </button>
                        );
                      })()}
                      <button
                        type="button"
                        onClick={() => setReceiptTarget(bk)}
                        className="mti-option-card rounded-xl border border-indigo-200 bg-white hover:border-[#00026E] px-3 py-1.5 text-xs font-bold text-[#00026E] cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <Receipt className="h-3.5 w-3.5" /> Receipt
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void downloadPaymentReceiptPdf(bk, settings, {
                            displayCurrency: currency,
                            exchangeRateBdt: settings.exchangeRateBdt || 120,
                          })
                        }
                        className="mti-btn-colorful rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white px-3 py-1.5 text-xs font-bold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <Download className="h-3.5 w-3.5" /> E-Receipt PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedBooking(bk)}
                        className="rounded-xl bg-gradient-to-r from-[#00026E] via-[#1338B8] to-[#0284C7] hover:brightness-110 text-white px-3.5 py-1.5 text-xs font-bold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        Full Details &amp; Itinerary <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void downloadETicketPdf(bk, settings, {
                            withPrice: true,
                            displayCurrency: currency,
                            exchangeRateBdt: settings.exchangeRateBdt || 120,
                          })
                        }
                        className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer inline-flex items-center gap-1"
                      >
                        <Download className="h-3.5 w-3.5" />{' '}
                        {bk.bookingType === 'hotel'
                          ? ticketInfo.isReady
                            ? 'Hotel Voucher PDF'
                            : 'Voucher Preview PDF'
                          : ticketInfo.isReady
                            ? 'E-Ticket PDF'
                            : 'Booking PDF'}
                      </button>
                      {canCancelBooking(bk) && (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(bk)}
                          className="rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 px-3 py-1.5 text-xs font-bold cursor-pointer"
                        >
                          Cancel
                        </button>
                      )}
                      {showAfterSalesControl && (
                        <button
                          type="button"
                          disabled={!ticketServiceUnlocked}
                          title={
                            ticketServiceUnlocked
                              ? 'Request Ticket Void, Refund, or Reissue'
                              : 'Unlocks once Ticket Number & PNR are issued'
                          }
                          onClick={() => ticketServiceUnlocked && setAfterSalesTarget(bk)}
                          className={`mti-option-card rounded-lg border px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 ${
                            ticketServiceUnlocked
                              ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 cursor-pointer'
                              : 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          {ticketServiceUnlocked ? (
                            <RotateCcw className="h-3.5 w-3.5" />
                          ) : (
                            <Lock className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {ticketServiceUnlocked ? 'Void / Refund / Reissue' : 'Void / Refund / Reissue (Awaiting Ticket #)'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                  {(() => {
                    const afterSales = getTicketServiceSummaryMeta(bk);
                    if (!afterSales) return null;
                    return (
                      <div className={`rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${afterSales.badgeClass}`}>
                        <div>
                          <span className="font-extrabold">{afterSales.headline}</span>
                          {bk.ticketServiceDeskNote && (
                            <span className="ml-2 opacity-90">· Desk: {bk.ticketServiceDeskNote}</span>
                          )}
                        </div>
                        {typeof bk.ticketServiceFee === 'number' && bk.ticketServiceFee > 0 && (
                          <span className="font-mono font-extrabold">
                            Fee: {formatPrice(bk.ticketServiceFee, bk.currency)}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                </motion.article>
              );
            })}
          </div>
        ) : (
          <div className="mti-fare-list-bg border border-indigo-200/80 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-4">Reference</th>
                    <th className="py-3 px-4">Itinerary</th>
                    <th className="py-3 px-4">Travel Date</th>
                    <th className="py-3 px-4">Status &amp; Payment</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {paginated.items.map((bk) => {
                    const ticketInfo = getCustomerTicketDisplay(bk);
                    const isProcessingTicket = isBookingTicketProcessing(bk);
                    const ticketServiceUnlocked = canRequestTicketService(bk);
                    const showAfterSalesControl =
                      bk.paymentStatus === 'paid' && bk.status !== 'cancelled' && bk.status !== 'completed';
                    const showCarrierQuickLinks =
                      bk.bookingType === 'flight' &&
                      (ticketInfo.isReady ||
                        bk.status === 'confirmed' ||
                        bk.status === 'checked_in' ||
                        bk.status === 'completed');
                    const carrierLinks = showCarrierQuickLinks ? resolveAirlineOfficialLinks(bk) : null;
                    return (
                      <tr key={bk.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-900 whitespace-nowrap">
                          <div className="font-semibold">{bk.bookingRef}</div>
                          {ticketInfo.isReady ? (
                            <>
                              <div className="text-[11px] text-indigo-700">Res: {ticketInfo.reservationPnr}</div>
                              <div className="text-[11px] text-slate-600">Air: {ticketInfo.airlinePnr}</div>
                              <div className="text-[11px] text-emerald-700 font-semibold max-w-[220px] whitespace-normal break-all">
                                {bk.passengers && bk.passengers.length > 1
                                  ? `${bk.passengers.length} Tickets: ${ticketInfo.ticketNumber}`
                                  : `Tkt: ${ticketInfo.ticketNumber}`}
                              </div>
                            </>
                          ) : (
                            bk.bookingType === 'flight' &&
                            bk.status !== 'cancelled' && (
                              <div className="text-[11px] text-amber-700 font-medium">
                                {isProcessingTicket ? 'Processing Ticket # & PNR' : 'PNR: Pending Desk Issuance'}
                              </div>
                            )
                          )}
                          {carrierLinks && (
                            <div className="mt-1.5 flex flex-wrap gap-1 font-sans">
                              <a
                                href={carrierLinks.manageBookingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 rounded bg-blue-50 hover:bg-blue-100 border border-blue-200 px-1.5 py-0.5 text-[10px] font-bold text-[#00026E]"
                              >
                                Verify {carrierLinks.airlineCode} PNR <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                              <a
                                href={carrierLinks.ticketReceiptUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 rounded bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800"
                              >
                                Airline PDF <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">{bk.title}</div>
                          {bk.subtitle && <div className="text-xs text-slate-600">{bk.subtitle}</div>}
                          <div className="text-xs text-slate-500">
                            {bk.bookingType.toUpperCase()} · {bk.origin ? `${bk.origin} → ${bk.destination}` : bk.destination} · {bk.travelersCount} pax
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          {bk.checkInDate}{bk.checkOutDate ? ` → ${bk.checkOutDate}` : ''}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-bold uppercase ${STATUS_BADGE_CLASS[bk.status]}`}>
                              {STATUS_LABELS[bk.status]}
                            </span>
                            {(() => {
                              const verifyMeta = getPaymentVerificationStatusMeta(bk);
                              if (verifyMeta.isProcessing || verifyMeta.isRejected) {
                                return (
                                  <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-extrabold uppercase ${verifyMeta.badgeClass}`}>
                                    {verifyMeta.isProcessing && <span className="mti-processing-dot h-1.5 w-1.5 rounded-full bg-amber-500" />}
                                    {verifyMeta.label}
                                  </span>
                                );
                              }
                              return null;
                            })()}
                            {isProcessingTicket && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-300 bg-amber-50 text-amber-900 text-[10px] font-extrabold uppercase">
                                <span className="mti-processing-dot h-1.5 w-1.5 rounded-full bg-amber-500" />
                                Processing
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 capitalize mt-0.5">
                            {bk.paymentStatus} {bk.paymentMethod ? `· ${bk.paymentMethod}` : ''}
                            {(bk.paymentTrxId || extractPaymentTransactionRef(bk.notes)) ? ` · TrxID: ${bk.paymentTrxId || extractPaymentTransactionRef(bk.notes)}` : ''}
                          </div>
                          {(() => {
                            const meta = getTicketServiceSummaryMeta(bk);
                            if (!meta) return null;
                            return (
                              <div className={`mt-1 inline-block px-2 py-0.5 rounded border text-[10px] font-extrabold ${meta.badgeClass}`}>
                                {meta.shortTypeLabel} · {meta.statusLabel}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatPrice(bk.totalAmount, bk.currency)}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                            {(bk.paymentSlipDataUrl || bk.paymentTrxId) && (
                              <button
                                type="button"
                                onClick={() => {
                                  const verifyMeta = getPaymentVerificationStatusMeta(bk);
                                  const rowTrx = bk.paymentTrxId || extractPaymentTransactionRef(bk.notes);
                                  setSlipViewerData({
                                    title: `Payment Proof · ${bk.bookingRef}`,
                                    subtitle: bk.title,
                                    referenceCode: bk.bookingRef,
                                    paymentMethod: bk.paymentMethod,
                                    paymentTrxId: rowTrx || extractPaymentReference(bk.paymentMethod, bk.paymentTrxId),
                                    slipDataUrl: bk.paymentSlipDataUrl,
                                    slipName: bk.paymentSlipName,
                                    amountLabel: formatPrice(bk.totalAmount, bk.currency),
                                    verificationStatus: verifyMeta.status,
                                    submittedBy: bk.customerEmail,
                                    submittedAt: bk.paymentSubmittedAt,
                                    verifiedByEmail: bk.paymentVerifiedByEmail,
                                    verifiedAt: bk.paymentVerifiedAt,
                                    verificationNote: bk.paymentVerificationNote,
                                  });
                                }}
                                className="px-2 py-1.5 text-xs font-bold border border-indigo-200 bg-indigo-50 text-[#00026E] rounded-md cursor-pointer inline-flex items-center gap-1"
                              >
                                <Eye className="h-3 w-3" /> Slip
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setReceiptTarget(bk)}
                              className="px-2.5 py-1.5 text-xs font-bold border border-slate-200 text-[#00026E] hover:border-[#00026E] rounded-md cursor-pointer"
                            >
                              Receipt
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedBooking(bk)}
                              className="px-3 py-1.5 text-xs font-bold bg-[#00026E] text-white rounded-md cursor-pointer"
                            >
                              Details
                            </button>
                            {bk.paymentStatus === 'unpaid' && bk.status !== 'cancelled' && onPayBooking && (() => {
                              const verifyMeta = getPaymentVerificationStatusMeta(bk);
                              return (
                                <button
                                  type="button"
                                  onClick={() => onPayBooking(bk)}
                                  className="px-3 py-1.5 text-xs font-extrabold bg-[#FCCD03] text-[#00026E] rounded-md cursor-pointer"
                                >
                                  {verifyMeta.isRejected ? 'Resubmit Proof' : verifyMeta.isProcessing ? 'Update' : 'Pay'}
                                </button>
                              );
                            })()}
                            {canCancelBooking(bk) && (
                              <button
                                type="button"
                                onClick={() => setCancelTarget(bk)}
                                className="px-2.5 py-1.5 text-xs font-bold border border-rose-200 text-rose-700 rounded-md cursor-pointer"
                              >
                                Cancel
                              </button>
                            )}
                            {showAfterSalesControl && (
                              <button
                                type="button"
                                disabled={!ticketServiceUnlocked}
                                title={
                                  ticketServiceUnlocked
                                    ? 'Void / Refund / Reissue'
                                    : 'Locked until Ticket # & PNR are issued'
                                }
                                onClick={() => ticketServiceUnlocked && setAfterSalesTarget(bk)}
                                className={`px-2.5 py-1.5 text-xs font-bold border rounded-md inline-flex items-center gap-1 ${
                                  ticketServiceUnlocked
                                    ? 'border-amber-300 bg-amber-50 text-amber-900 cursor-pointer'
                                    : 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                                }`}
                              >
                                {!ticketServiceUnlocked && <Lock className="h-3 w-3" />}
                                <span>{ticketServiceUnlocked ? 'Void/Refund/Reissue' : 'Processing Ticket'}</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {paginated.totalPages > 1 && (
          <div className="px-4 py-3 rounded-xl bg-white border border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>
              Showing page {paginated.currentPage} of {paginated.totalPages} ({paginated.totalItems} total)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={paginated.currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 border border-slate-200 rounded-md font-bold disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={paginated.currentPage >= paginated.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1.5 border border-slate-200 rounded-md font-bold disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>

      {/* FULL TRIP DETAILS & ITINERARY MODAL (Viewport Portal Fixed) */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {selectedBooking && (() => {
            const modalTicket = getCustomerTicketDisplay(selectedBooking);
            const modalHotelMeta = selectedBooking.bookingType === 'hotel' ? parseHotelItineraryMeta(selectedBooking.itineraryMeta) : null;
            const parsedMeta = selectedBooking.bookingType === 'hotel' ? null : parseItineraryMeta(selectedBooking.itineraryMeta);
            const trxRef = extractPaymentTransactionRef(selectedBooking.notes);
            const brandKey = resolvePaymentBrandKey(selectedBooking.paymentMethod);

            return (
              <motion.div
                key="trip-details-backdrop"
                role="dialog"
                aria-modal="true"
                aria-labelledby="receipt-title"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/65 backdrop-blur-[3px] p-3 sm:p-5 overflow-hidden"
                onClick={() => setSelectedBooking(null)}
              >
                <motion.div
                  key={`trip-details-${selectedBooking.id}`}
                  initial={{ opacity: 0, scale: 0.94, y: 18 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 14 }}
                  transition={{ type: 'spring', stiffness: 330, damping: 26 }}
                  data-mti-printable="true"
                  className="mti-modal-colorful w-full max-w-3xl max-h-[90dvh] rounded-2xl flex flex-col overflow-hidden shadow-2xl"
                  onClick={(e) => e.stopPropagation()}
                >
                <div className="mti-colorful-top-ribbon shrink-0" aria-hidden="true" />
                <div className="mti-drawer-header-colorful text-white px-6 sm:px-8 py-4 flex items-start justify-between gap-4 shrink-0">
                  <div className="min-w-0 relative z-10">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopy('modal-trip-ref', selectedBooking.bookingRef)}
                        className="inline-flex items-center gap-1 font-mono text-xs font-extrabold text-[#FCCD03] hover:underline cursor-pointer"
                      >
                        {selectedBooking.bookingRef}
                        {copiedKey === 'modal-trip-ref' ? (
                          <Check className="h-3 w-3 text-emerald-300" />
                        ) : (
                          <Copy className="h-3 w-3 text-blue-200" />
                        )}
                      </button>
                      <span className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase ${STATUS_BADGE_CLASS[selectedBooking.status]}`}>
                        {STATUS_LABELS[selectedBooking.status]}
                      </span>
                    </div>
                    <h2 id="receipt-title" className="text-lg sm:text-xl font-extrabold text-white mt-1 truncate">
                      {selectedBooking.title}
                    </h2>
                    <p className="text-xs text-blue-100 mt-0.5 tabular-nums truncate">
                      {selectedBooking.origin ? `${selectedBooking.origin} → ${selectedBooking.destination}` : selectedBooking.destination} · {selectedBooking.checkInDate}
                      {selectedBooking.checkOutDate ? ` → ${selectedBooking.checkOutDate}` : ''} · {selectedBooking.travelersCount} Traveler(s)
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close trip details"
                    onClick={() => setSelectedBooking(null)}
                    className="relative z-10 p-2 text-blue-100 hover:bg-white/15 hover:text-white rounded-xl cursor-pointer shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-7 space-y-5">
              {selectedBooking.status !== 'cancelled' && (() => {
                const modalStep = getTripProgressStep(selectedBooking, modalTicket.isReady);
                return (
                  <div className="rounded-xl bg-[#F5F7FA] border border-slate-200 p-4 space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-bold text-[#00026E]">
                      <span>Itinerary Milestone Progress</span>
                      <span className="tabular-nums">Step {modalStep} of 4</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                      <motion.div
                        className="h-full bg-[#00026E] rounded-full"
                        initial={{ width: 0 }}
                        animate={{ width: `${(modalStep / 4) * 100}%` }}
                        transition={{ duration: 0.45, ease: 'easeOut' }}
                      />
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] font-bold">
                      {[
                        ['1. Reserved', modalStep >= 1],
                        ['2. Payment Confirmed', modalStep >= 2],
                        ['3. PNR Issued', modalStep >= 3],
                        [selectedBooking.bookingType === 'flight' ? '4. E-Ticket Ready' : '4. Voucher Confirmed', modalStep >= 4],
                      ].map(([lbl, active]) => (
                        <span
                          key={String(lbl)}
                          className={`flex items-center gap-1 ${active ? 'text-[#00026E]' : 'text-slate-400'}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${active ? 'bg-[#00026E]' : 'bg-slate-300'}`} />
                          <span>{String(lbl)}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Parsed Flight Legs with Terminals & Approach Roads */}
              {parsedMeta && parsedMeta.legs.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#00026E]">
                    Flight Segments, Terminals &amp; Baggage ({parsedMeta.cabinLabel}
                    {parsedMeta.rbd ? ` · Class ${parsedMeta.rbd}` : ''})
                  </h3>
                  {parsedMeta.legs.map((leg, i) => {
                    const origInfo = resolveAirportTerminalAndRoad({
                      airportCode: leg.origin,
                      airlineCode: leg.airlineCode,
                      liveTerminal: leg.originTerminal,
                    });
                    const destInfo = resolveAirportTerminalAndRoad({
                      airportCode: leg.destination,
                      airlineCode: leg.airlineCode,
                      liveTerminal: leg.destinationTerminal,
                    });
                    return (
                      <div key={i} className="rounded-xl border border-slate-200 bg-[#F5F7FA] p-4 space-y-2.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <AirlineLogo code={leg.airlineCode} name={leg.airline} size="sm" />
                            <div>
                              <strong className="text-[#00026E]">{leg.airline}</strong>{' '}
                              <span className="font-mono font-bold text-slate-600">{leg.flightNumber}</span>
                              {leg.aircraft && <span className="text-slate-500"> · {leg.aircraft}</span>}
                            </div>
                          </div>
                          <span className="font-bold text-slate-600 tabular-nums">
                            {formatDurationHm(leg.durationMinutes)}
                            {leg.distanceKm ? ` · ${leg.distanceKm.toLocaleString()} km` : ''}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">
                              Departure ({leg.origin}{leg.originCity ? ` · ${leg.originCity}` : ''})
                            </span>
                            <p className="font-mono font-extrabold text-[#00026E] mt-0.5">{leg.departureTime}</p>
                            <p className="text-[11px] font-semibold text-slate-700 mt-0.5">
                              {leg.originTerminal || origInfo.terminal}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {leg.originTerminalRoad || origInfo.road}
                            </p>
                          </div>
                          <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                            <span className="text-[10px] font-bold uppercase text-slate-400 block">
                              Arrival ({leg.destination}{leg.destinationCity ? ` · ${leg.destinationCity}` : ''})
                            </span>
                            <p className="font-mono font-extrabold text-[#00026E] mt-0.5">{leg.arrivalTime}</p>
                            <p className="text-[11px] font-semibold text-slate-700 mt-0.5">
                              {leg.destinationTerminal || destInfo.terminal}
                            </p>
                            <p className="text-[10px] text-slate-500">
                              {leg.destinationTerminalRoad || destInfo.road}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                          <span>Baggage: {leg.baggage || parsedMeta.checkedBaggage} · Carry-on: {parsedMeta.carryOn}</span>
                          {leg.layoverNote && <span className="font-semibold text-amber-700">{leg.layoverNote}</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Hotel Property & Room Allocation Details */}
              {modalHotelMeta && (
                <div className="rounded-xl border border-indigo-200/80 bg-[#F5F7FA] p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-700 block">
                        Hotel Property &amp; Room Allocation
                      </span>
                      <h3 className="text-sm sm:text-base font-extrabold text-[#00026E] mt-0.5">
                        {modalHotelMeta.hotelName || selectedBooking.title}
                        {modalHotelMeta.starRating ? ` · ${modalHotelMeta.starRating} ★` : ''}
                      </h3>
                      <p className="text-[11px] text-slate-600 mt-0.5">
                        {modalHotelMeta.hotelAddress || selectedBooking.destination}
                        {modalHotelMeta.propertyPhone ? ` · Tel: ${modalHotelMeta.propertyPhone}` : ''}
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-900 font-bold text-[11px] shrink-0">
                      {modalHotelMeta.mealPlan || 'Room Only (RO)'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Check-In</span>
                      <p className="font-mono font-extrabold text-[#00026E] mt-0.5">
                        {selectedBooking.checkInDate}
                      </p>
                      <p className="text-[10px] text-slate-500">From {modalHotelMeta.checkInTimeText || '02:00 PM'}</p>
                    </div>
                    <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Check-Out</span>
                      <p className="font-mono font-extrabold text-[#00026E] mt-0.5">
                        {selectedBooking.checkOutDate || selectedBooking.checkInDate}
                      </p>
                      <p className="text-[10px] text-slate-500">Until {modalHotelMeta.checkOutTimeText || '11:00 AM'}</p>
                    </div>
                    <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Stay</span>
                      <p className="font-extrabold text-[#00026E] mt-0.5 tabular-nums">
                        {modalHotelMeta.roomsCount} Room{modalHotelMeta.roomsCount > 1 ? 's' : ''} · {modalHotelMeta.nights} Night{modalHotelMeta.nights > 1 ? 's' : ''}
                      </p>
                      <p className="text-[10px] text-slate-500 truncate">{modalHotelMeta.roomCategory}</p>
                    </div>
                    <div className="rounded-lg bg-white border border-slate-200 p-2.5">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Cancellation</span>
                      <p className="font-semibold text-slate-700 mt-0.5 line-clamp-2">
                        {modalHotelMeta.freeCancellationDeadline || 'Standard Property Policy'}
                      </p>
                    </div>
                  </div>

                  {modalHotelMeta.rb && modalHotelMeta.rb.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block">
                        Booked Room Breakdown
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {modalHotelMeta.rb.map((rmRow, rIdx) => (
                          <div
                            key={`modal_hotel_room_${rIdx}`}
                            className="rounded-lg bg-white border border-slate-200 px-3 py-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="font-bold text-[#00026E] truncate">
                                {rmRow.q > 1 ? `${rmRow.q}x ` : ''}{rmRow.n}
                              </p>
                              <p className="text-[10px] text-slate-500">
                                Plan: {rmRow.m} · Up to {rmRow.g * rmRow.q} Guest{rmRow.g * rmRow.q > 1 ? 's' : ''} · {modalHotelMeta.nights} Night{modalHotelMeta.nights > 1 ? 's' : ''}
                              </p>
                            </div>
                            <span className="font-mono font-extrabold text-emerald-700 shrink-0 tabular-nums">
                              {formatPrice(rmRow.r * rmRow.q * modalHotelMeta.nights, selectedBooking.currency)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Passenger Manifest */}
              {selectedBooking.passengers && selectedBooking.passengers.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#00026E]">
                    Passenger Manifest ({selectedBooking.passengers.length})
                  </h3>
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr>
                          <th className="p-2.5">Traveler</th>
                          <th className="p-2.5">Type / Gender</th>
                          <th className="p-2.5">Passport / ID</th>
                          <th className="p-2.5">DOB / Nationality</th>
                          <th className="p-2.5">{selectedBooking.bookingType === 'hotel' ? 'Guest Status' : 'E-Ticket #'}</th>
                          <th className="p-2.5">Preferences</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedBooking.passengers.map((p, idx) => {
                          const paxTkt = resolvePassengerTicketNumber(selectedBooking, idx, { fallback: '' });
                          return (
                            <tr key={idx}>
                              <td className="p-2.5 font-bold text-[#00026E]">
                                {p.title} {p.firstName} {p.lastName}
                              </td>
                              <td className="p-2.5 font-semibold text-slate-600">
                                {p.paxType}{p.gender ? ` · ${p.gender}` : ''}
                              </td>
                              <td className="p-2.5 font-mono text-slate-700">
                                {p.passportNumber || 'N/A'}
                                {p.passportExpiry ? ` (Exp: ${p.passportExpiry})` : ''}
                              </td>
                              <td className="p-2.5 text-slate-600 tabular-nums">
                                {p.dob || 'N/A'} · {p.nationality || 'Bangladesh'}
                              </td>
                              <td className="p-2.5 font-mono tabular-nums whitespace-nowrap">
                                {selectedBooking.bookingType === 'hotel' ? (
                                  <span
                                    className={`font-bold ${
                                      selectedBooking.status === 'cancelled'
                                        ? 'text-rose-700'
                                        : modalTicket.isReady
                                          ? 'text-emerald-700'
                                          : 'text-[#00026E]'
                                    }`}
                                  >
                                    {selectedBooking.status === 'cancelled'
                                      ? 'Cancelled'
                                      : modalTicket.isReady
                                        ? 'Confirmed Guest'
                                        : 'Registered Guest'}
                                  </span>
                                ) : modalTicket.isReady && paxTkt ? (
                                  <span className="font-extrabold text-emerald-700">{paxTkt}</span>
                                ) : (
                                  <span className="text-[11px] font-semibold text-amber-700">Pending Desk Issuance</span>
                                )}
                              </td>
                              <td className="p-2.5 text-slate-600">
                                {[p.seatPreference, p.mealPreference, p.frequentFlyer].filter(Boolean).join(' · ') || 'Standard'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Payment Accepted -> Processing Ticket / PNR Alert in Modal */}
              {isBookingTicketProcessing(selectedBooking) && (
                <div className="mti-processing-banner rounded-xl border border-amber-300 p-4 text-xs text-amber-950 flex items-start gap-3">
                  <Clock className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-extrabold">
                      Processing — Payment Accepted, Wait for Ticket Number &amp; PNR
                    </p>
                    <p className="text-[11px] text-amber-900/90 mt-0.5">
                      Your payment has been received. Ticket Void, Refund &amp; Reissue options remain locked until MTI Desk assigns your Ticket Number and Reservation / Airline PNR.
                    </p>
                  </div>
                </div>
              )}

              {/* Hotel Voucher Confirmation Credentials OR Flight PNR & Official Carrier Verification */}
              {selectedBooking.bookingType === 'hotel' ? (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-900">
                      Hotel Voucher &amp; Property Confirmation
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        modalTicket.isReady
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {modalTicket.isReady ? 'Property Confirmed' : 'Pending Property Confirmation'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <div>
                      <span className="text-slate-500 block">MTI Booking ID</span>
                      <span className="font-mono font-bold text-slate-900">{selectedBooking.bookingRef}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Hotel Confirmation ID</span>
                      <span className={`font-mono font-bold ${modalTicket.isReady ? 'text-emerald-700' : 'text-amber-700'}`}>
                        {modalTicket.isReady ? modalTicket.reservationPnr : 'Pending property confirmation'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">10% Next-Stay E-Coupon</span>
                      <span className="font-mono font-extrabold text-[#991B1B]">{selectedBooking.bookingRef}</span>
                    </div>
                  </div>
                </div>
              ) : (selectedBooking.bookingType === 'flight' || modalTicket.isReady) && (
                <>
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-900">
                        Flight PNR &amp; Ticket Credentials
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          modalTicket.deliveryStatus === 'delivered'
                            ? 'bg-emerald-100 text-emerald-800'
                            : modalTicket.deliveryStatus === 'issued'
                              ? 'bg-indigo-100 text-indigo-800'
                              : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {modalTicket.deliveryStatus === 'delivered'
                          ? 'Ticket Delivered'
                          : modalTicket.deliveryStatus === 'issued'
                            ? 'PNR Issued'
                            : isBookingTicketProcessing(selectedBooking)
                              ? 'Processing Ticket / PNR'
                              : 'Pending Issuance'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="text-slate-500 block">Reservation PNR</span>
                        <span className="font-mono font-bold text-slate-900">{modalTicket.reservationPnr}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Airline PNR</span>
                        <span className="font-mono font-bold text-slate-900">{modalTicket.airlinePnr}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">
                          {selectedBooking.passengers && selectedBooking.passengers.length > 1 ? 'Combined E-Tickets #' : 'E-Ticket #'}
                        </span>
                        <span className={`font-mono font-bold break-all ${modalTicket.isReady ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {modalTicket.ticketNumber}
                        </span>
                      </div>
                    </div>
                    {selectedBooking.passengers && selectedBooking.passengers.length > 1 && modalTicket.isReady && (
                      <div className="pt-2 border-t border-indigo-200/70 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        {selectedBooking.passengers.map((p, idx) => (
                          <div
                            key={`modal_pax_${idx}`}
                            className="rounded-lg bg-white/90 border border-indigo-100 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="font-bold text-[#00026E] truncate">
                              {idx + 1}. {[p.title, p.firstName, p.lastName].filter(Boolean).join(' ')}
                            </span>
                            <span className="font-mono font-extrabold text-emerald-700 shrink-0">
                              {resolvePassengerTicketNumber(selectedBooking, idx, { fallback: 'Pending' })}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <AirlineVerificationPanel
                    booking={selectedBooking}
                    compact
                    onDownloadPdf={(withPrice) =>
                      void downloadETicketPdf(selectedBooking, settings, {
                        withPrice,
                        displayCurrency: currency,
                        exchangeRateBdt: settings.exchangeRateBdt || 120,
                      })
                    }
                  />
                </>
              )}

              {/* Payment & Add-ons Summary */}
              <div className="rounded-xl border border-slate-200 p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2.5">
                    <PaymentLogo id={brandKey} size="md" />
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Payment Channel</span>
                      <p className="font-extrabold text-[#00026E]">
                        {selectedBooking.paymentMethod || 'Pending Gateway Selection'}
                        {(selectedBooking.paymentTrxId || trxRef) ? ` · TrxID: ${selectedBooking.paymentTrxId || trxRef}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(() => {
                      const verifyMeta = getPaymentVerificationStatusMeta(selectedBooking);
                      if (verifyMeta.isProcessing || verifyMeta.isRejected) {
                        return (
                          <span className={`px-2.5 py-1 rounded-md border font-extrabold uppercase text-[10px] ${verifyMeta.badgeClass}`}>
                            {verifyMeta.label}
                          </span>
                        );
                      }
                      return null;
                    })()}
                    <span className="px-2.5 py-1 rounded-md bg-slate-100 font-bold uppercase text-[10px] text-slate-800">
                      {selectedBooking.paymentStatus}
                    </span>
                  </div>
                </div>

                {(selectedBooking.paymentSlipDataUrl || selectedBooking.paymentTrxId) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-indigo-50/70 border border-indigo-200 px-3 py-2">
                    <div className="text-[11px] text-indigo-950">
                      <strong>Submitted Proof:</strong> {selectedBooking.paymentSlipName || 'Transaction Slip / TrxID'}{' '}
                      {selectedBooking.paymentVerificationNote ? `· Desk Note: ${selectedBooking.paymentVerificationNote}` : ''}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const verifyMeta = getPaymentVerificationStatusMeta(selectedBooking);
                        setSlipViewerData({
                          title: `Payment Proof · ${selectedBooking.bookingRef}`,
                          subtitle: selectedBooking.title,
                          referenceCode: selectedBooking.bookingRef,
                          paymentMethod: selectedBooking.paymentMethod,
                          paymentTrxId: selectedBooking.paymentTrxId || trxRef || extractPaymentReference(selectedBooking.paymentMethod, selectedBooking.paymentTrxId),
                          slipDataUrl: selectedBooking.paymentSlipDataUrl,
                          slipName: selectedBooking.paymentSlipName,
                          amountLabel: formatPrice(selectedBooking.totalAmount, selectedBooking.currency),
                          verificationStatus: verifyMeta.status,
                          submittedBy: selectedBooking.customerEmail,
                          submittedAt: selectedBooking.paymentSubmittedAt,
                          verifiedByEmail: selectedBooking.paymentVerifiedByEmail,
                          verifiedAt: selectedBooking.paymentVerifiedAt,
                          verificationNote: selectedBooking.paymentVerificationNote,
                        });
                      }}
                      className="rounded-lg bg-white border border-indigo-300 px-2.5 py-1 text-[11px] font-extrabold text-[#00026E] cursor-pointer inline-flex items-center gap-1"
                    >
                      <Eye className="h-3.5 w-3.5" /> View Payment Slip
                    </button>
                  </div>
                )}

                {selectedBooking.addonsSummary && (
                  <div className="flex justify-between gap-4">
                    <span className="text-slate-500">Protection &amp; Add-ons</span>
                    <span className="text-slate-800 font-semibold text-right">{selectedBooking.addonsSummary}</span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <div className="flex justify-between text-slate-600">
                    <span>Base Fare / Rate</span>
                    <span className="font-mono tabular-nums">{formatPrice(selectedBooking.baseAmount, selectedBooking.currency)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Service &amp; Markup</span>
                    <span className="font-mono tabular-nums">{formatPrice(selectedBooking.markupAmount, selectedBooking.currency)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Taxes &amp; Airport Surcharges</span>
                    <span className="font-mono tabular-nums">{formatPrice(selectedBooking.taxAmount, selectedBooking.currency)}</span>
                  </div>
                  {(selectedBooking.discountAmount ?? 0) > 0 && (
                    <div className="flex justify-between text-emerald-700 font-bold">
                      <span>Promo Discount {selectedBooking.promoCode ? `(${selectedBooking.promoCode})` : ''}</span>
                      <span className="font-mono tabular-nums">-{formatPrice(selectedBooking.discountAmount ?? 0, selectedBooking.currency)}</span>
                    </div>
                  )}
                  <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-extrabold text-[#00026E]">
                    <span>Total Amount</span>
                    <span className="font-mono tabular-nums">{formatPrice(selectedBooking.totalAmount, selectedBooking.currency)}</span>
                  </div>
                </div>
              </div>

              {(() => {
                const afterSales = getTicketServiceSummaryMeta(selectedBooking);
                if (!afterSales) return null;
                return (
                  <div className={`rounded-xl border p-4 text-xs space-y-1.5 ${afterSales.badgeClass}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold uppercase tracking-wider text-[11px]">
                        Ticket After-Sales Request: {afterSales.headline}
                      </span>
                      {typeof selectedBooking.ticketServiceFee === 'number' && selectedBooking.ticketServiceFee > 0 && (
                        <span className="font-mono font-extrabold">
                          Fee: {formatPrice(selectedBooking.ticketServiceFee, selectedBooking.currency)}
                        </span>
                      )}
                    </div>
                    {selectedBooking.ticketServiceReason && (
                      <p>
                        <strong>Traveler Reason:</strong> {selectedBooking.ticketServiceReason}
                      </p>
                    )}
                    {selectedBooking.ticketServiceReissueDate && (
                      <p className="font-bold">
                        Preferred New Schedule: {selectedBooking.ticketServiceReissueDate}
                        {selectedBooking.ticketServiceReissueReturnDate
                          ? ` → ${selectedBooking.ticketServiceReissueReturnDate}`
                          : ''}
                      </p>
                    )}
                    {selectedBooking.ticketServiceDeskNote && (
                      <p className="font-semibold">
                        <strong>Desk Reply:</strong> {selectedBooking.ticketServiceDeskNote}
                      </p>
                    )}
                  </div>
                );
              })()}

              {selectedBooking.notes && (
                <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600">
                  <span className="font-bold text-slate-800 block mb-0.5">Remarks &amp; Gateway Notes</span>
                  {selectedBooking.notes}
                </div>
              )}

              </div>

              {/* Pinned Action Footer */}
              <div className="mti-drawer-footer-colorful shrink-0 border-t border-blue-200 px-5 sm:px-7 py-3.5 flex flex-wrap items-center justify-end gap-2">
                {selectedBooking.paymentStatus === 'unpaid' && selectedBooking.status !== 'cancelled' && firebaseUser && walletBalance + 0.01 >= selectedBooking.totalAmount && (
                  <button
                    type="button"
                    disabled={walletPayingId === selectedBooking.id}
                    onClick={() => void handlePayWithMainBalance(selectedBooking)}
                    className="mti-btn-colorful mti-cta-sheen relative z-10 px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-xs font-extrabold rounded-xl inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {walletPayingId === selectedBooking.id ? <InlineSpinner size="xs" tone="gold" /> : <Wallet className="w-3.5 h-3.5 text-[#FCCD03]" />}
                    <span>Pay with Main Balance</span>
                  </button>
                )}
                {selectedBooking.paymentStatus === 'unpaid' && selectedBooking.status !== 'cancelled' && onPayBooking && (
                  <button
                    type="button"
                    onClick={() => {
                      const bk = selectedBooking;
                      setSelectedBooking(null);
                      onPayBooking(bk);
                    }}
                    className="mti-cta-sheen mti-btn-colorful relative z-10 px-4 py-2 bg-[#FCCD03] hover:bg-[#eab308] text-[#00026E] text-xs font-extrabold rounded-xl flex items-center gap-1.5 cursor-pointer"
                  >
                    <CreditCard className="w-3.5 h-3.5" /> Pay Now
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setReceiptTarget(selectedBooking)}
                  className="relative z-10 px-3.5 py-2 border border-[#00026E] bg-white text-[#00026E] hover:bg-blue-50 text-xs font-extrabold rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <Receipt className="w-3.5 h-3.5" /> Payment Receipt
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void downloadPaymentReceiptPdf(selectedBooking, settings, {
                      displayCurrency: currency,
                      exchangeRateBdt: settings.exchangeRateBdt || 120,
                    })
                  }
                  className="mti-btn-colorful relative z-10 px-3.5 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-xs font-extrabold rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> E-Receipt PDF
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void downloadETicketPdf(selectedBooking, settings, {
                      withPrice: true,
                      displayCurrency: currency,
                      exchangeRateBdt: settings.exchangeRateBdt || 120,
                    })
                  }
                  className="relative z-10 px-3.5 py-2 bg-[#FCCD03] hover:bg-[#eab308] text-[#00026E] text-xs font-extrabold rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />{' '}
                  {selectedBooking.bookingType === 'hotel'
                    ? modalTicket.isReady
                      ? 'Hotel Voucher PDF (Price)'
                      : 'Voucher Preview (Price)'
                    : `${modalTicket.isReady ? 'E-Ticket PDF' : 'Booking PDF'} (Price)`}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void downloadETicketPdf(selectedBooking, settings, {
                      withPrice: false,
                      displayCurrency: currency,
                      exchangeRateBdt: settings.exchangeRateBdt || 120,
                    })
                  }
                  className="relative z-10 px-3.5 py-2 border border-[#00026E] bg-white text-[#00026E] text-xs font-bold rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />{' '}
                  {selectedBooking.bookingType === 'hotel'
                    ? modalTicket.isReady
                      ? 'Hotel Voucher (No Price)'
                      : 'Voucher (No Price)'
                    : `${modalTicket.isReady ? 'E-Ticket' : 'Booking'} (No Price)`}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void triggerSmartPrint({
                      title: `Booking Voucher (${selectedBooking.bookingRef})`,
                      booking: selectedBooking,
                      settings,
                      currency,
                      mode: 'ticket',
                      withPrice: true,
                    })
                  }
                  className="relative z-10 px-3.5 py-2 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer print:hidden"
                >
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
                {canCancelBooking(selectedBooking) && (
                  <button
                    type="button"
                    onClick={() => setCancelTarget(selectedBooking)}
                    className="relative z-10 px-3.5 py-2 border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 text-xs font-bold rounded-xl cursor-pointer"
                  >
                    Cancel Booking
                  </button>
                )}
                {selectedBooking.paymentStatus === 'paid' &&
                  selectedBooking.status !== 'cancelled' &&
                  selectedBooking.status !== 'completed' && (
                  <button
                    type="button"
                    disabled={!canRequestTicketService(selectedBooking)}
                    title={
                      canRequestTicketService(selectedBooking)
                        ? 'Ticket Void / Refund / Reissue'
                        : 'Unlocks once Ticket Number & PNR are issued'
                    }
                    onClick={() => canRequestTicketService(selectedBooking) && setAfterSalesTarget(selectedBooking)}
                    className={`mti-option-card relative z-10 px-3.5 py-2 border text-xs font-extrabold rounded-xl flex items-center gap-1.5 ${
                      canRequestTicketService(selectedBooking)
                        ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 cursor-pointer'
                        : 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                    }`}
                  >
                    {canRequestTicketService(selectedBooking) ? (
                      <RotateCcw className="w-3.5 h-3.5" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {canRequestTicketService(selectedBooking)
                        ? 'Ticket Void / Refund / Reissue'
                        : 'Void / Refund / Reissue'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedBooking(null)}
                  className="mti-btn-colorful relative z-10 px-4 py-2 bg-[#00026E] text-white text-xs font-bold rounded-xl cursor-pointer"
                >
                  Done
                </button>
              </div>
              </motion.div>
            </motion.div>
            );
          })()}
        </AnimatePresence>,
        document.body,
      )}

      {/* PENDING-ONLY CANCELLATION MODAL */}
      <CancelPendingBookingModal
        booking={cancelTarget}
        onClose={() => setCancelTarget(null)}
        onCancelled={(updated) => {
          setCancelTarget(null);
          setSelectedBooking(null);
          applyBookingUpdate(updated);
        }}
      />

      {/* POST-CONFIRMATION TICKET VOID / REFUND / REISSUE MODAL */}
      <TicketAfterSalesModal
        booking={afterSalesTarget}
        onClose={() => setAfterSalesTarget(null)}
        onUpdated={(updated) => {
          applyBookingUpdate(updated);
        }}
      />

      {/* ANIMATED PAYMENT SLIP & SETTLEMENT RECEIPT MODAL */}
      <PaymentReceiptModal
        booking={receiptTarget}
        settings={settings}
        currency={currency}
        formatPrice={formatPrice}
        onClose={() => setReceiptTarget(null)}
        onPayNow={(bk) => onPayBooking?.(bk)}
      />

      <PaymentSlipViewerModal
        slip={slipViewerData}
        onClose={() => setSlipViewerData(null)}
      />
    </div>
  );
}
