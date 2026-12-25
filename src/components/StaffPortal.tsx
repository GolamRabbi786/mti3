import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Globe2,
  Headphones,
  Inbox,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Ticket,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AirlineVerificationPanel } from './AirlineVerificationPanel.tsx';
import {
  AnimatedSelectField,
  FieldDatePicker,
  ViewModeToggle,
  type PortalViewMode,
} from './AnimatedFormControls.tsx';
import { DeskTicketServiceModal } from './DeskTicketServiceModal.tsx';
import { DeskWalletPanel } from './DeskWalletPanel.tsx';
import { PassengerTicketsEditor } from './PassengerTicketsEditor.tsx';
import { PaymentSlipViewerModal, type PaymentSlipModalData } from './PaymentSlipViewerModal.tsx';
import { MTILogo } from './TopNav.tsx';
import { AviationLoader, InlineSpinner } from './BrandEmblems.tsx';
import { PaymentLogo } from './PaymentLogos.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { resolveAirlineOfficialLinks } from '../lib/airlineLinks.ts';
import {
  buildNormalizedPassengerTicketRows,
  canAdminRefundBooking,
  computeTicketServiceAnalytics,
  extractPaymentReference,
  extractPaymentTransactionRef,
  filterAndPaginate,
  formatCombinedPassengerTickets,
  formatUserFacingError,
  generateBookingRef,
  generateSequentialPassengerTickets,
  getPaymentVerificationStatusMeta,
  getTicketServiceSummaryMeta,
  hasActiveTicketService,
  isBookingTicketProcessing,
  resolvePassengerTicketNumber,
  resolvePaymentBrandKey,
  sanitizeBookingPassengers,
  validateBookingInput,
} from '../lib/businessLogic.ts';
import { downloadETicketPdf, parseItineraryMeta } from '../lib/eticketPdf.ts';
import { triggerSmartPrint } from '../lib/pdfDelivery.ts';
import { getActiveClientUser } from '../lib/serverAuthSession.ts';
import { upsertLocalBooking } from '../lib/localBookings.ts';
import {
  createBookingDoc,
  fetchAllBookingsAdmin,
  fetchAllInquiriesAdmin,
  fetchAllUsersAdmin,
  fetchAllWalletTransactionsAdmin,
  findRegisteredUserUidByEmail,
  persistDeskBookingUpdate,
  syncLocalBookingsWithDesk,
  updateInquiryAdmin,
  verifyDeskBookingPayment,
} from '../lib/firestoreService.ts';
import type {
  Booking,
  BookingPassenger,
  BookingStatus,
  Inquiry,
  UserProfile,
  WalletTransaction,
} from '../lib/types.ts';

type StaffTab = 'bookings' | 'inquiries' | 'wallet';

export function StaffPortal() {
  const { isStaff, isManager, firebaseUser, userProfile, settings, currency, formatPrice } = useAuth();
  const [tab, setTab] = useState<StaffTab>('bookings');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [walletTxs, setWalletTxs] = useState<WalletTransaction[]>([]);

  const [bkSearch, setBkSearch] = useState('');
  const [bkStatus, setBkStatus] = useState('all');
  const [bkDelivery, setBkDelivery] = useState('all');
  const [bkPayStatus, setBkPayStatus] = useState('all');
  const [bkPage, setBkPage] = useState(1);
  const [bkViewMode, setBkViewMode] = useState<PortalViewMode>('grid');

  const [inqSearch, setInqSearch] = useState('');
  const [inqStatus, setInqStatus] = useState('all');
  const [inqPage, setInqPage] = useState(1);
  const [inqViewMode, setInqViewMode] = useState<PortalViewMode>('grid');

  const [deliveringBooking, setDeliveringBooking] = useState<Booking | null>(null);
  const [deliveryForm, setDeliveryForm] = useState({
    reservationPnr: '',
    airlinePnr: '',
    ticketNumber: '',
    passengers: [] as BookingPassenger[],
    ticketDeliveryStatus: 'delivered' as NonNullable<Booking['ticketDeliveryStatus']>,
    status: 'confirmed' as BookingStatus,
    paymentStatus: 'paid' as Booking['paymentStatus'],
    airlineManageUrl: '',
    airlineTicketUrl: '',
    notes: '',
  });
  const [ticketBooking, setTicketBooking] = useState<Booking | null>(null);
  const [afterSalesBooking, setAfterSalesBooking] = useState<Booking | null>(null);
  const [inspectingBookingSlip, setInspectingBookingSlip] = useState<Booking | null>(null);
  const [verifyingBookingId, setVerifyingBookingId] = useState<string | null>(null);

  const [inspectingInquiry, setInspectingInquiry] = useState<Inquiry | null>(null);
  const [inquiryStatusDraft, setInquiryStatusDraft] = useState<Inquiry['status']>('new');
  const [inquiryNotesDraft, setInquiryNotesDraft] = useState('');
  const [showNewBooking, setShowNewBooking] = useState(false);
  const [newBk, setNewBk] = useState({
    customerName: '',
    customerEmail: '',
    customerPhone: '',
    bookingType: 'flight' as Booking['bookingType'],
    title: '',
    origin: 'DAC',
    destination: '',
    checkInDate: new Date().toISOString().slice(0, 10),
    travelersCount: 1,
    baseAmount: 100,
    paymentMethod: 'Cash / Desk',
    paymentStatus: 'paid' as Booking['paymentStatus'],
    reservationPnr: '',
    airlinePnr: '',
    ticketNumber: '',
    passengers: [] as BookingPassenger[],
    notes: '',
  });

  const loadDeskData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [bks, inqs, usrs, txs] = await Promise.all([
        fetchAllBookingsAdmin(),
        fetchAllInquiriesAdmin(),
        fetchAllUsersAdmin().catch(() => []),
        fetchAllWalletTransactionsAdmin().catch(() => []),
      ]);
      const syncedBookings = await syncLocalBookingsWithDesk(bks, isStaff, isManager).catch(() => bks);
      setBookings(syncedBookings);
      setInquiries(inqs);
      setUsers(usrs);
      setWalletTxs(txs);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to load Staff Desk queues.'));
    } finally {
      setLoading(false);
    }
  }, [isStaff, isManager]);

  useEffect(() => {
    if (isStaff) {
      void loadDeskData();
    }
  }, [isStaff, loadDeskData]);

  const afterSalesStats = useMemo(
    () => computeTicketServiceAnalytics(bookings),
    [bookings],
  );

  const processingProofBookings = useMemo(
    () => bookings.filter((b) => getPaymentVerificationStatusMeta(b).isProcessing),
    [bookings],
  );

  const handleVerifyBookingProof = async (booking: Booking, decision: 'confirm' | 'reject') => {
    setVerifyingBookingId(booking.id);
    setError('');
    try {
      const updated = await verifyDeskBookingPayment({ booking, decision });
      setBookings((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      if (inspectingBookingSlip?.id === booking.id) {
        setInspectingBookingSlip(null);
      }
      setNotice(
        decision === 'confirm'
          ? `Confirmed payment proof for ${booking.bookingRef} (${booking.paymentTrxId || 'Gateway'}). Booking is now Confirmed & Paid.`
          : `Rejected payment proof for ${booking.bookingRef}. Customer must resubmit a valid TrxID & slip.`,
      );
      await loadDeskData();
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to process payment proof verification.'));
    } finally {
      setVerifyingBookingId(null);
    }
  };

  const pagedBookings = useMemo(
    () =>
      filterAndPaginate({
        items: bookings,
        search: bkSearch,
        searchFields: (b) => [
          b.bookingRef,
          b.customerName,
          b.customerEmail,
          b.customerPhone ?? '',
          b.title,
          b.destination,
          b.reservationPnr ?? '',
          b.airlinePnr ?? '',
          b.ticketNumber ?? '',
          b.paymentMethod ?? '',
          b.paymentTrxId ?? '',
          b.ticketServiceReason ?? '',
          b.ticketServiceDeskNote ?? '',
          extractPaymentTransactionRef(b.notes),
        ],
        filterFn: (b) =>
          (bkStatus === 'all'
            ? true
            : bkStatus === 'after_sales'
              ? hasActiveTicketService(b)
              : bkStatus === 'payment_processing'
                ? getPaymentVerificationStatusMeta(b).isProcessing
                : b.status === bkStatus) &&
          (bkDelivery === 'all' || (b.ticketDeliveryStatus ?? 'pending') === bkDelivery) &&
          (bkPayStatus === 'all' || b.paymentStatus === bkPayStatus),
        page: bkPage,
        pageSize: 10,
      }),
    [bookings, bkSearch, bkStatus, bkDelivery, bkPayStatus, bkPage],
  );

  const pagedInquiries = useMemo(
    () =>
      filterAndPaginate({
        items: inquiries,
        search: inqSearch,
        searchFields: (i) => [
          i.name,
          i.email,
          i.phone ?? '',
          i.countryOrDestination ?? '',
          i.inquiryType,
          i.message ?? '',
        ],
        filterFn: (i) => inqStatus === 'all' || i.status === inqStatus,
        page: inqPage,
        pageSize: 10,
      }),
    [inquiries, inqSearch, inqStatus, inqPage],
  );

  if (!isStaff) {
    return (
      <div className="max-w-xl mx-auto my-16 rounded-2xl bg-white border border-slate-200 p-8 text-center shadow-sm mti-modal-enter">
        <ShieldCheck className="h-12 w-12 text-rose-500 mx-auto" />
        <h2 className="text-xl font-extrabold text-[#00026E] mt-3">Staff Desk Access Required</h2>
        <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
          Staff Desk accounts are provisioned strictly by the Administrator. Sign in with an Admin-approved Staff account to issue PNRs, deliver E-Tickets, and handle customer support queues.
        </p>
      </div>
    );
  }

  const pendingDeliveryCount = bookings.filter(
    (b) => (b.ticketDeliveryStatus ?? 'pending') === 'pending' && b.status !== 'cancelled',
  ).length;
  const deliveredCount = bookings.filter(
    (b) => b.ticketDeliveryStatus === 'delivered' || b.ticketDeliveryStatus === 'issued',
  ).length;
  const openInquiriesCount = inquiries.filter((i) => i.status === 'new' || i.status === 'in_progress').length;

  const openDeliveryModal = (b: Booking) => {
    const normalizedPax = buildNormalizedPassengerTicketRows(b);
    setDeliveringBooking(b);
    setDeliveryForm({
      reservationPnr: b.reservationPnr || '',
      airlinePnr: b.airlinePnr || '',
      ticketNumber: formatCombinedPassengerTickets(normalizedPax, b.ticketNumber || '', 400),
      passengers: normalizedPax,
      ticketDeliveryStatus:
        b.ticketDeliveryStatus === 'issued' || b.ticketDeliveryStatus === 'delivered'
          ? b.ticketDeliveryStatus
          : 'delivered',
      status: b.status === 'pending' ? 'confirmed' : b.status,
      paymentStatus: b.paymentStatus,
      airlineManageUrl: b.airlineManageUrl || '',
      airlineTicketUrl: b.airlineTicketUrl || '',
      notes: b.notes || '',
    });
  };

  const handleDeliverTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliveringBooking) return;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const resPnr = deliveryForm.reservationPnr.trim().toUpperCase();
      const airPnr = deliveryForm.airlinePnr.trim().toUpperCase();
      const cleanedPax = sanitizeBookingPassengers(deliveryForm.passengers);
      const tktNum = formatCombinedPassengerTickets(cleanedPax, deliveryForm.ticketNumber, 400);
      const deliveredAt =
        deliveryForm.ticketDeliveryStatus === 'delivered' || deliveryForm.ticketDeliveryStatus === 'issued'
          ? deliveringBooking.ticketDeliveredAt || new Date().toISOString()
          : '';
      const combinedRef = [resPnr, airPnr].filter(Boolean).join(' / ') || deliveringBooking.externalRef || '';

      await persistDeskBookingUpdate(deliveringBooking, {
        reservationPnr: resPnr,
        airlinePnr: airPnr,
        ticketNumber: tktNum,
        passengers: cleanedPax,
        ticketDeliveryStatus: deliveryForm.ticketDeliveryStatus,
        ticketDeliveredAt: deliveredAt,
        externalRef: combinedRef,
        status: deliveryForm.status,
        paymentStatus: deliveryForm.paymentStatus,
        airlineManageUrl: deliveryForm.airlineManageUrl.trim(),
        airlineTicketUrl: deliveryForm.airlineTicketUrl.trim(),
        notes: deliveryForm.notes,
      });

      const wasPaid = deliveringBooking.paymentStatus === 'paid';
      const bkRef = deliveringBooking.bookingRef;
      setDeliveringBooking(null);
      await loadDeskData();
      setNotice(
        wasPaid && deliveryForm.paymentStatus === 'refunded'
          ? `Refund settled for ${bkRef} and net amount automatically credited to traveler's Main Balance wallet.`
          : `E-Ticket credentials saved & delivered for ${bkRef}.`,
      );
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to update ticket credentials.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectingInquiry) return;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await updateInquiryAdmin(inspectingInquiry.id, {
        status: inquiryStatusDraft,
        adminNotes: inquiryNotesDraft,
      });
      setInspectingInquiry(null);
      await loadDeskData();
      setNotice('Inquiry response & handling status saved.');
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to save inquiry update.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async (booking: Booking, withPrice: boolean) => {
    try {
      await downloadETicketPdf(booking, settings, {
        withPrice,
        forceShowUnmasked: true,
        displayCurrency: currency,
        exchangeRateBdt: settings.exchangeRateBdt || 120,
      });
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to generate E-Ticket PDF.'));
    }
  };

  const staffTabs: {
    id: StaffTab;
    label: string;
    subtitle: string;
    icon: typeof Ticket;
    idleBg: string;
    activeGrad: string;
    iconGrad: string;
  }[] = [
    {
      id: 'bookings',
      label: `Bookings & PNR Issuance (${bookings.length})`,
      subtitle: `${pendingDeliveryCount} pending · ${deliveredCount} issued`,
      icon: Ticket,
      idleBg: 'from-blue-50 via-white to-sky-50 border-blue-200',
      activeGrad: 'from-[#00026E] via-blue-700 to-cyan-600 border-blue-500',
      iconGrad: 'from-blue-600 to-cyan-500',
    },
    {
      id: 'inquiries',
      label: `Customer Inquiries (${inquiries.length})`,
      subtitle: `${openInquiriesCount} open support leads`,
      icon: Inbox,
      idleBg: 'from-rose-50 via-white to-amber-50 border-rose-200',
      activeGrad: 'from-rose-600 via-pink-600 to-fuchsia-600 border-rose-500',
      iconGrad: 'from-rose-500 to-amber-500',
    },
    {
      id: 'wallet',
      label: `Wallet & Deposits (${walletTxs.length})`,
      subtitle: 'Advance deposits & refund credits',
      icon: Wallet,
      idleBg: 'from-emerald-50 via-white to-teal-50 border-emerald-200',
      activeGrad: 'from-emerald-700 via-teal-600 to-cyan-600 border-emerald-500',
      iconGrad: 'from-emerald-600 to-teal-500',
    },
  ];

  return (
    <div className="mti-admin-stage min-h-screen py-6">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6 space-y-5">
        <div className="relative mti-drawer-header-colorful rounded-2xl text-white shadow-lg overflow-hidden">
          <div className="mti-colorful-top-ribbon w-full" aria-hidden="true" />
          <div className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 relative z-10">
            <div className="flex items-center gap-4">
              <MTILogo light compact brandShortName={settings.brandShortName || 'MTI'} />
              <div className="border-l border-white/25 pl-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#FCCD03] flex items-center gap-1.5">
                  <Headphones className="h-3.5 w-3.5" />
                  Ticketing &amp; Support Staff Desk · {userProfile?.displayName || 'Staff Member'}
                </span>
                <h1 className="text-lg sm:text-2xl font-extrabold mt-0.5">
                  Reservation PNR Issuance &amp; Traveler Support
                </h1>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setTab('bookings');
                  setShowNewBooking(true);
                }}
                className="mti-btn-colorful mti-cta-sheen inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FCCD03] via-amber-300 to-yellow-400 hover:brightness-105 px-4 py-2.5 text-xs font-extrabold text-[#00026E] cursor-pointer whitespace-nowrap shrink-0 shadow-md"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New Desk Booking</span>
              </button>
              <button
                type="button"
                onClick={() => void loadDeskData()}
                className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 via-blue-500 to-indigo-500 hover:brightness-110 border border-sky-300/40 px-4 py-2.5 text-xs font-extrabold text-white cursor-pointer whitespace-nowrap shrink-0 shadow-md"
              >
                {loading ? <InlineSpinner size="xs" tone="gold" /> : <RefreshCw className="h-3.5 w-3.5" />}
                <span>{loading ? 'Syncing...' : 'Refresh Queue'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Summary Cards — Colorful Interactive Quick Filters matching Admin */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <motion.button
            type="button"
            whileHover={{ y: -2, scale: 1.01 }}
            whileTap={{ scale: 0.99 }}
            onClick={() => {
              setTab('bookings');
              setBkDelivery('pending');
              setBkPage(1);
            }}
            className="mti-option-card mti-stagger-1 text-left rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 via-white to-orange-50 p-4 sm:p-5 flex items-center justify-between gap-3 cursor-pointer shadow-xs"
          >
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-amber-800">Pending PNR / Ticket</p>
              <p className="text-2xl font-extrabold text-amber-700 mt-1 tabular-nums">{pendingDeliveryCount}</p>
              <p className="text-[11px] font-semibold text-slate-500 mt-0.5">Click to filter pending issuance</p>
            </div>
            <span className="h-11 w-11 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Ticket className="h-5 w-5" />
            </span>
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ y: -2, scale: 1.01 }}
            whileTap={{ scale: 0.99 }}
            onClick={() => {
              setTab('bookings');
              setBkDelivery('delivered');
              setBkPage(1);
            }}
            className="mti-option-card mti-stagger-2 text-left rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 via-white to-teal-50 p-4 sm:p-5 flex items-center justify-between gap-3 cursor-pointer shadow-xs"
          >
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-emerald-800">Delivered E-Tickets</p>
              <p className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">{deliveredCount}</p>
              <p className="text-[11px] font-semibold text-slate-500 mt-0.5">Issued &amp; carrier verified</p>
            </div>
            <span className="h-11 w-11 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Send className="h-5 w-5" />
            </span>
          </motion.button>
          <motion.button
            type="button"
            whileHover={{ y: -2, scale: 1.01 }}
            whileTap={{ scale: 0.99 }}
            onClick={() => setTab('inquiries')}
            className="mti-option-card mti-stagger-3 text-left rounded-2xl border border-indigo-200 bg-gradient-to-br from-indigo-50 via-white to-blue-50 p-4 sm:p-5 flex items-center justify-between gap-3 cursor-pointer shadow-xs"
          >
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-indigo-800">Open Support Inquiries</p>
              <p className="text-2xl font-extrabold text-[#00026E] mt-1 tabular-nums">{openInquiriesCount}</p>
              <p className="text-[11px] font-semibold text-slate-500 mt-0.5">Jump to live traveler leads</p>
            </div>
            <span className="h-11 w-11 rounded-xl bg-gradient-to-br from-[#00026E] to-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Inbox className="h-5 w-5" />
            </span>
          </motion.button>
        </div>

        {/* Staff Tabs — Colorful Animated Module Grid matching Admin */}
        <nav
          aria-label="Staff desk modules"
          className="mti-fare-list-bg rounded-2xl border border-indigo-200/80 p-3 shadow-sm"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {staffTabs.map((t, idx) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <motion.button
                  key={t.id}
                  type="button"
                  data-selected={active ? 'true' : 'false'}
                  onClick={() => setTab(t.id)}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18, delay: Math.min(idx * 0.03, 0.16) }}
                  whileHover={{ y: -2, scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  className={`group mti-btn-colorful mti-option-card w-full flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-all cursor-pointer ${
                    active
                      ? `mti-cta-sheen bg-gradient-to-r ${t.activeGrad} text-white shadow-md ring-2 ring-[#FCCD03]/80`
                      : `bg-gradient-to-br ${t.idleBg} text-[#00026E] hover:shadow-md`
                  }`}
                >
                  <span
                    className={`h-9 w-9 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                      active
                        ? 'bg-white/20 text-[#FCCD03] shadow-inner'
                        : `bg-gradient-to-br ${t.iconGrad} text-white shadow-xs`
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <span className={`block text-xs font-extrabold leading-tight truncate ${active ? 'text-white' : 'text-[#00026E]'}`}>
                      {t.label}
                    </span>
                    <span className={`block text-[10px] font-semibold truncate mt-0.5 ${active ? 'text-white/80' : 'text-slate-500'}`}>
                      {t.subtitle}
                    </span>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </nav>

        {notice && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs text-emerald-900 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" /> {notice}
            </span>
            <button type="button" onClick={() => setNotice('')} className="text-emerald-700 cursor-pointer">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-800 flex items-center justify-between gap-2">
            <span>{error}</span>
            <button type="button" onClick={() => setError('')} className="text-rose-700 cursor-pointer">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {loading && bookings.length === 0 ? (
          <AviationLoader
            title="Loading Staff Issuance Desk"
            subtitle="Syncing active flight reservations, PNR queues, and traveler support tickets."
          />
        ) : null}

        {tab === 'bookings' && (
          <div className="mti-panel-enter mti-fare-list-bg rounded-2xl border border-blue-200/75 p-5 space-y-4">
            {/* Animated Void / Refund / Reissue Analysis Strip */}
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className="rounded-xl border border-indigo-200 bg-gradient-to-r from-[#00026E]/5 via-amber-50/40 to-emerald-50/40 p-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5">
                <span className="h-9 w-9 rounded-xl bg-[#00026E] text-[#FCCD03] flex items-center justify-center shrink-0">
                  <RotateCcw className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-xs font-extrabold text-[#00026E]">Ticket Void, Refund &amp; Reissue Analysis</p>
                  <p className="text-[11px] text-slate-600">
                    Open queue: <strong>{afterSalesStats.openQueueCount}</strong> · Void: <strong>{afterSalesStats.voidCount}</strong> · Refund: <strong>{afterSalesStats.refundCount}</strong> · Reissue: <strong>{afterSalesStats.reissueCount}</strong> · Completed: <strong>{afterSalesStats.completedCount}</strong> · Fees: <strong>{formatPrice(afterSalesStats.totalServiceFeesCollected, 'USD')}</strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setBkStatus((prev) => (prev === 'after_sales' ? 'all' : 'after_sales'));
                  setBkPage(1);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-extrabold cursor-pointer transition-colors ${
                  bkStatus === 'after_sales'
                    ? 'bg-[#00026E] text-white'
                    : 'bg-white border border-indigo-200 text-[#00026E] hover:bg-indigo-50'
                }`}
              >
                {bkStatus === 'after_sales'
                  ? 'Show All Bookings'
                  : `Filter After-Sales (${afterSalesStats.totalRequests})`}
              </button>
            </motion.div>

            {/* Pending Booking Payment Proof Verification Queue */}
            {processingProofBookings.length > 0 && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-2xl border-2 border-amber-300 bg-gradient-to-br from-amber-50/90 via-white to-orange-50/60 p-4 space-y-3 shadow-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="h-9 w-9 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 text-white flex items-center justify-center shrink-0">
                      <Clock className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-xs font-extrabold text-[#00026E]">
                        Booking Payment Proof Queue ({processingProofBookings.length} Processing)
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Verify TrxID &amp; uploaded Transaction Slip before confirming booking payment.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setBkStatus((prev) => (prev === 'payment_processing' ? 'all' : 'payment_processing'));
                      setBkPage(1);
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-extrabold cursor-pointer transition-colors ${
                      bkStatus === 'payment_processing'
                        ? 'bg-[#00026E] text-white'
                        : 'bg-white border border-amber-300 text-amber-900 hover:bg-amber-50'
                    }`}
                  >
                    {bkStatus === 'payment_processing'
                      ? 'Show All Bookings'
                      : `Filter Payment Proofs (${processingProofBookings.length})`}
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                  {processingProofBookings.slice(0, 6).map((b) => {
                    const isBusy = verifyingBookingId === b.id;
                    return (
                      <div key={`staff-q-${b.id}`} className="rounded-xl bg-white border border-amber-200 p-3 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-extrabold text-[#00026E]">{b.bookingRef}</span>
                          <span className="font-extrabold text-amber-800 tabular-nums">{formatPrice(b.totalAmount, b.currency)}</span>
                        </div>
                        <p className="font-semibold text-slate-800 truncate">{b.customerName} · {b.title}</p>
                        <p className="font-mono text-[11px] font-bold text-indigo-800 truncate">
                          {b.paymentMethod || 'Gateway'} · TrxID: {b.paymentTrxId || extractPaymentReference(b.paymentMethod, b.paymentTrxId) || 'Submitted'}
                        </p>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => setInspectingBookingSlip(b)}
                            className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[10px] font-extrabold text-[#00026E] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="h-3 w-3" /> View Slip
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleVerifyBookingProof(b, 'confirm')}
                            className="mti-btn-colorful flex-1 rounded-lg bg-gradient-to-r from-emerald-500 to-teal-600 px-2.5 py-1 text-[10px] font-extrabold text-white inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3 w-3" /> Confirm Pay
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleVerifyBookingProof(b, 'reject')}
                            className="rounded-lg bg-rose-600 hover:bg-rose-700 px-2.5 py-1 text-[10px] font-extrabold text-white inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="h-3 w-3" /> Reject
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={bkSearch}
                    onChange={(e) => {
                      setBkSearch(e.target.value);
                      setBkPage(1);
                    }}
                    placeholder="Search ref, traveler, PNR, TrxID..."
                    className="mti-search-box mti-input-colorful rounded-xl pl-8 pr-3 py-2 text-xs w-64"
                  />
                </div>
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Filter delivery status"
                  value={bkDelivery}
                  onChange={(val) => {
                    setBkDelivery(val);
                    setBkPage(1);
                  }}
                  options={[
                    { value: 'all', label: 'All Delivery States' },
                    { value: 'pending', label: 'Ticket Pending' },
                    { value: 'issued', label: 'PNR Issued' },
                    { value: 'delivered', label: 'Delivered to Customer' },
                  ]}
                />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Filter booking status"
                  value={bkStatus}
                  onChange={(val) => {
                    setBkStatus(val);
                    setBkPage(1);
                  }}
                  options={[
                    { value: 'all', label: 'All Statuses' },
                    { value: 'payment_processing', label: `Processing Payment Proofs (${processingProofBookings.length})` },
                    { value: 'after_sales', label: `Void / Refund / Reissue (${afterSalesStats.totalRequests})` },
                    { value: 'pending', label: 'pending' },
                    { value: 'confirmed', label: 'confirmed' },
                    { value: 'checked_in', label: 'checked_in' },
                    { value: 'completed', label: 'completed' },
                    { value: 'cancelled', label: 'cancelled' },
                  ]}
                />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Filter payment status"
                  value={bkPayStatus}
                  onChange={(val) => {
                    setBkPayStatus(val);
                    setBkPage(1);
                  }}
                  options={[
                    { value: 'all', label: 'All Payments' },
                    { value: 'paid', label: 'Paid' },
                    { value: 'unpaid', label: 'Unpaid' },
                    { value: 'refunded', label: 'Refunded' },
                  ]}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ViewModeToggle
                  value={bkViewMode}
                  onChange={setBkViewMode}
                  layoutId="staff_bk_view_mode"
                />
                <button
                  type="button"
                  onClick={() => setShowNewBooking((v) => !v)}
                  className="mti-btn-colorful mti-cta-sheen inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#FCCD03] via-amber-400 to-yellow-300 px-3.5 py-2 text-xs font-extrabold text-[#00026E] cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
                >
                  <Plus className="h-3.5 w-3.5" /> New Desk Booking
                </button>
              </div>
            </div>

            {typeof document !== 'undefined' &&
              createPortal(
                <AnimatePresence>
                  {showNewBooking && (
                    <div
                      className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[3px] flex items-center justify-center p-4"
                      onClick={() => setShowNewBooking(false)}
                    >
              <motion.form
                initial={{ opacity: 0, scale: 0.96, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                onClick={(e) => e.stopPropagation()}
                onSubmit={async (e) => {
                  e.preventDefault();
                  setError('');
                  const check = validateBookingInput({
                    customerName: newBk.customerName,
                    customerEmail: newBk.customerEmail,
                    checkInDate: newBk.checkInDate,
                    travelersCount: Number(newBk.travelersCount),
                  });
                  if (!check.valid) {
                    setError(check.errors.join(' '));
                    return;
                  }
                  setSaving(true);
                  try {
                    const cleanEmail = newBk.customerEmail.trim().toLowerCase();
                    const actorUid = getActiveClientUser()?.uid ?? firebaseUser?.uid ?? userProfile?.uid ?? 'guest';
                    const resolvedUid = (isManager ? await findRegisteredUserUidByEmail(cleanEmail) : null) || actorUid;
                    const resPnr = newBk.reservationPnr.trim().toUpperCase();
                    const airPnr = newBk.airlinePnr.trim().toUpperCase();
                    const cleanedPax = sanitizeBookingPassengers(newBk.passengers);
                    const tktNum = formatCombinedPassengerTickets(cleanedPax, newBk.ticketNumber, 400);
                    const hasTicketInfo = Boolean(resPnr || airPnr || tktNum);
                    const nowIso = new Date().toISOString();
                    const ref = generateBookingRef();
                    const payload: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'> = {
                      bookingRef: ref,
                      userId: resolvedUid,
                      customerName: newBk.customerName.trim(),
                      customerEmail: cleanEmail,
                      customerPhone: newBk.customerPhone.trim(),
                      bookingType: newBk.bookingType,
                      title: newBk.title.trim(),
                      origin: newBk.origin.trim(),
                      destination: newBk.destination.trim(),
                      checkInDate: newBk.checkInDate,
                      travelersCount: Number(newBk.travelersCount),
                      baseAmount: Number(newBk.baseAmount),
                      markupAmount: 0,
                      taxAmount: 0,
                      totalAmount: Number(newBk.baseAmount),
                      currency: 'USD',
                      provider: 'MTI Staff Desk',
                      externalRef: [resPnr, airPnr].filter(Boolean).join(' / '),
                      ...(resPnr ? { reservationPnr: resPnr } : {}),
                      ...(airPnr ? { airlinePnr: airPnr } : {}),
                      ...(tktNum ? { ticketNumber: tktNum } : {}),
                      ...(cleanedPax.length > 0 ? { passengers: cleanedPax } : {}),
                      ...(hasTicketInfo
                        ? { ticketDeliveryStatus: 'delivered' as const, ticketDeliveredAt: nowIso }
                        : { ticketDeliveryStatus: 'pending' as const }),
                      paymentMethod: newBk.paymentMethod.trim() || 'Cash / Desk',
                      status: newBk.paymentStatus === 'paid' ? 'confirmed' : 'pending',
                      paymentStatus: newBk.paymentStatus,
                      notes: newBk.notes.trim(),
                    };
                    let createdId = `bk_local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
                    try {
                      createdId = await createBookingDoc(payload);
                    } catch {
                      // Fall back cleanly to local storage when offline/unverified
                    }
                    upsertLocalBooking({
                      ...payload,
                      id: createdId,
                      createdAt: nowIso,
                      updatedAt: nowIso,
                    });
                    setShowNewBooking(false);
                    setNewBk({
                      customerName: '',
                      customerEmail: '',
                      customerPhone: '',
                      bookingType: 'flight',
                      title: '',
                      origin: 'DAC',
                      destination: '',
                      checkInDate: new Date().toISOString().slice(0, 10),
                      travelersCount: 1,
                      baseAmount: 100,
                      paymentMethod: 'Cash / Desk',
                      paymentStatus: 'paid',
                      reservationPnr: '',
                      airlinePnr: '',
                      ticketNumber: '',
                      passengers: [],
                      notes: '',
                    });
                    await loadDeskData();
                    setNotice(`Desk booking ${ref} created and synced to My Trips & Payment History.`);
                  } catch (err) {
                    setError(formatUserFacingError(err, 'Failed to create desk booking.'));
                  } finally {
                    setSaving(false);
                  }
                }}
                className="mti-modal-colorful w-full max-w-3xl max-h-[90dvh] overflow-y-auto rounded-2xl p-6 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
              >
                <div className="sm:col-span-4 flex items-center justify-between border-b border-blue-100 pb-3">
                  <h3 className="text-base font-extrabold text-[#00026E]">Create New Staff Desk Booking</h3>
                  <button type="button" onClick={() => setShowNewBooking(false)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer" aria-label="Close"><X className="h-4 w-4" /></button>
                </div>
                <input required placeholder="Customer Name" value={newBk.customerName} onChange={(e) => setNewBk({ ...newBk, customerName: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl px-3 py-2" />
                <input required type="email" placeholder="Customer Email" value={newBk.customerEmail} onChange={(e) => setNewBk({ ...newBk, customerEmail: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl px-3 py-2" />
                <input placeholder="Phone (+880...)" value={newBk.customerPhone} onChange={(e) => setNewBk({ ...newBk, customerPhone: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl px-3 py-2" />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Booking type"
                  value={newBk.bookingType}
                  onChange={(val) => setNewBk({ ...newBk, bookingType: val as Booking['bookingType'] })}
                  options={[
                    { value: 'flight', label: 'Flight' },
                    { value: 'hotel', label: 'Hotel' },
                    { value: 'tour', label: 'Tour' },
                    { value: 'package', label: 'Package' },
                    { value: 'giftcard', label: 'Gift Card' },
                  ]}
                />
                <input required placeholder="Booking Title" value={newBk.title} onChange={(e) => setNewBk({ ...newBk, title: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl px-3 py-2 sm:col-span-2" />
                <input placeholder="Origin (DAC)" value={newBk.origin} onChange={(e) => setNewBk({ ...newBk, origin: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl px-3 py-2" />
                <input required placeholder="Destination" value={newBk.destination} onChange={(e) => setNewBk({ ...newBk, destination: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl px-3 py-2" />
                <FieldDatePicker
                  variant="travel"
                  required
                  ariaLabel="Travel or check-in date"
                  value={newBk.checkInDate}
                  onChange={(iso) => setNewBk({ ...newBk, checkInDate: iso })}
                />
                <input required type="number" min={1} max={20} value={newBk.travelersCount} onChange={(e) => setNewBk({ ...newBk, travelersCount: Number(e.target.value) })} className="mti-field-box mti-input-colorful rounded-xl px-3 py-2" />
                <input required type="number" min={1} value={newBk.baseAmount} onChange={(e) => setNewBk({ ...newBk, baseAmount: Number(e.target.value) })} className="mti-field-box mti-input-colorful rounded-xl px-3 py-2" />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Payment method"
                  value={newBk.paymentMethod}
                  onChange={(val) => setNewBk({ ...newBk, paymentMethod: val })}
                  options={[
                    { value: 'Cash / Desk', label: 'Cash / Desk' },
                    { value: 'bKash', label: 'bKash' },
                    { value: 'Nagad', label: 'Nagad' },
                    { value: 'Card (VISA)', label: 'Card (VISA)' },
                    { value: 'Card (Mastercard)', label: 'Card (Mastercard)' },
                    { value: 'Bank Transfer (NPSB/RTGS)', label: 'Bank Transfer (NPSB/RTGS)' },
                  ]}
                />
                <input placeholder="Reservation PNR (optional)" value={newBk.reservationPnr} onChange={(e) => setNewBk({ ...newBk, reservationPnr: e.target.value.toUpperCase() })} className="mti-field-box mti-input-colorful rounded-xl px-3 py-2 font-mono uppercase" />
                <input placeholder="Airline PNR (optional)" value={newBk.airlinePnr} onChange={(e) => setNewBk({ ...newBk, airlinePnr: e.target.value.toUpperCase() })} className="mti-field-box mti-input-colorful rounded-xl px-3 py-2 font-mono uppercase" />
                <input
                  placeholder="E-Ticket #(s) (optional)"
                  value={newBk.ticketNumber}
                  onChange={(e) => {
                    const val = e.target.value;
                    setNewBk((prev) => ({
                      ...prev,
                      ticketNumber: val,
                      passengers:
                        prev.passengers.length === 1
                          ? [{ ...prev.passengers[0], ticketNumber: val.toUpperCase() }]
                          : prev.passengers,
                    }));
                  }}
                  className="mti-field-box mti-input-colorful rounded-xl px-3 py-2 font-mono"
                />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Payment status"
                  value={newBk.paymentStatus}
                  onChange={(val) => setNewBk({ ...newBk, paymentStatus: val as Booking['paymentStatus'] })}
                  options={[
                    { value: 'paid', label: 'Payment: Paid' },
                    { value: 'unpaid', label: 'Payment: Unpaid' },
                  ]}
                />
                {(newBk.bookingType === 'flight' || newBk.travelersCount > 1) && (
                  <div className="sm:col-span-4">
                    <PassengerTicketsEditor
                      compact
                      allowEditNames
                      travelersCount={newBk.travelersCount}
                      passengers={newBk.passengers}
                      customerName={newBk.customerName}
                      sharedTicketNumber={newBk.ticketNumber}
                      airlineHint={newBk.title}
                      onChange={(nextPax, combined) =>
                        setNewBk((prev) => ({ ...prev, passengers: nextPax, ticketNumber: combined }))
                      }
                    />
                  </div>
                )}
                <input placeholder="Notes / TrxID" value={newBk.notes} onChange={(e) => setNewBk({ ...newBk, notes: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl px-3 py-2 sm:col-span-4" />
                <div className="sm:col-span-4 flex justify-end gap-2 pt-2 border-t border-blue-100">
                  <button type="button" onClick={() => setShowNewBooking(false)} className="mti-option-card rounded-xl border border-slate-300 px-4 py-2 bg-white cursor-pointer font-bold whitespace-nowrap shrink-0">Cancel</button>
                  <button type="submit" disabled={saving} className="mti-btn-colorful mti-cta-sheen rounded-xl bg-gradient-to-r from-[#00026E] via-[#1d4ed8] to-[#0891b2] text-white font-extrabold px-5 py-2 cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0">Save Booking</button>
                </div>
              </motion.form>
                    </div>
                  )}
                </AnimatePresence>,
                document.body,
              )}

            <AnimatePresence mode="wait">
            {bkViewMode === 'table' ? (
            <motion.div
              key="staff-bookings-table"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="overflow-x-auto"
            >
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F5F7FA] text-slate-500">
                  <tr>
                    <th className="p-2.5">Ref &amp; PNR Credentials</th>
                    <th className="p-2.5">Traveler</th>
                    <th className="p-2.5">Itinerary</th>
                    <th className="p-2.5">Total</th>
                    <th className="p-2.5">Booking / Payment</th>
                    <th className="p-2.5 text-right">Issue &amp; E-Ticket PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedBookings.items.map((b) => {
                    const deliveryState = b.ticketDeliveryStatus ?? 'pending';
                    const afterSalesMeta = getTicketServiceSummaryMeta(b);
                    const verifyMeta = getPaymentVerificationStatusMeta(b);
                    const trxText = b.paymentTrxId || extractPaymentTransactionRef(b.notes);
                    const isBusyVerify = verifyingBookingId === b.id;
                    return (
                      <tr key={b.id}>
                        <td className="p-2.5 align-top">
                          <span className="font-mono font-bold text-[#00026E] block">{b.bookingRef}</span>
                          {b.reservationPnr && (
                            <span className="block text-[10px] font-mono font-bold text-indigo-700 mt-0.5">
                              Res PNR: {b.reservationPnr}
                            </span>
                          )}
                          {b.airlinePnr && (
                            <span className="block text-[10px] font-mono font-bold text-blue-700">
                              Air PNR: {b.airlinePnr}
                            </span>
                          )}
                          {b.ticketNumber && (
                            <span className="block text-[10px] font-mono font-bold text-emerald-700">
                              TKT: {b.ticketNumber}
                            </span>
                          )}
                          <span
                            className={`inline-block mt-1 px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                              deliveryState === 'delivered'
                                ? 'bg-emerald-100 text-emerald-800'
                                : deliveryState === 'issued'
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {deliveryState === 'delivered'
                              ? 'Delivered'
                              : deliveryState === 'issued'
                                ? 'Issued'
                                : 'Pending Issuance'}
                          </span>
                          {isBookingTicketProcessing(b) && (
                            <span className="inline-flex items-center gap-1 ml-1 mt-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9px] font-extrabold uppercase">
                              <span className="mti-processing-dot h-1.5 w-1.5 rounded-full bg-amber-600" />
                              Processing Ticket
                            </span>
                          )}
                          {afterSalesMeta && (
                            <span
                              className={`inline-block ml-1 mt-1 px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                                b.ticketServiceStatus === 'completed'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : b.ticketServiceStatus === 'rejected'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-amber-100 text-amber-900'
                              }`}
                            >
                              {afterSalesMeta.typeLabel} · {afterSalesMeta.statusLabel}
                            </span>
                          )}
                        </td>
                        <td className="p-2.5 align-top">
                          <p className="font-bold text-slate-900">{b.customerName}</p>
                          <p className="text-[11px] text-slate-500">{b.customerEmail}</p>
                          {b.customerPhone && <p className="text-[10px] text-slate-400">{b.customerPhone}</p>}
                        </td>
                        <td className="p-2.5 align-top max-w-xs">
                          <p className="font-semibold text-[#00026E]">{b.title}</p>
                          {b.subtitle && <p className="text-[11px] text-slate-600 mt-0.5">{b.subtitle}</p>}
                          <p className="text-[10px] text-slate-500 uppercase mt-0.5">
                            {b.bookingType} · {b.origin ? `${b.origin} → ` : ''}{b.destination} · {b.checkInDate} · {b.travelersCount} Pax
                          </p>
                          {afterSalesMeta && b.ticketServiceReason && (
                            <p className="text-[10px] text-indigo-800 bg-indigo-50 rounded px-1.5 py-0.5 mt-1 line-clamp-2">
                              <strong>Request:</strong> {b.ticketServiceReason}
                            </p>
                          )}
                        </td>
                        <td className="p-2.5 font-extrabold tabular-nums align-top">
                          {formatPrice(b.totalAmount, b.currency)}
                          {(b.ticketServiceFee ?? 0) > 0 && (
                            <span className="block text-[10px] font-bold text-amber-700 mt-0.5">
                              Fee: {formatPrice(b.ticketServiceFee ?? 0, b.currency)}
                            </span>
                          )}
                        </td>
                        <td className="p-2.5 align-top space-y-1">
                          <span className="block px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-bold uppercase w-fit">
                            {b.status}
                          </span>
                          <span
                            className={`block px-2 py-0.5 rounded font-bold uppercase w-fit ${
                              b.paymentStatus === 'paid'
                                ? 'bg-emerald-100 text-emerald-800'
                                : b.paymentStatus === 'refunded'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {b.paymentStatus}
                          </span>
                          {(verifyMeta.isProcessing || verifyMeta.isRejected) && (
                            <span className={`inline-block px-2 py-0.5 rounded border text-[9px] font-extrabold uppercase ${verifyMeta.badgeClass}`}>
                              {verifyMeta.label}
                            </span>
                          )}
                          <div className="pt-0.5">
                            <PaymentLogo id={resolvePaymentBrandKey(b.paymentMethod)} size="sm" />
                          </div>
                          {b.paymentMethod && (
                            <span className="block text-[10px] font-semibold text-slate-600 max-w-[140px] truncate" title={b.paymentMethod}>
                              {b.paymentMethod}
                            </span>
                          )}
                          {trxText && (
                            <span className="block text-[10px] font-mono font-bold text-indigo-700">
                              TrxID: {trxText}
                            </span>
                          )}
                        </td>
                        <td className="p-2.5 text-right whitespace-nowrap align-top space-x-1.5">
                          {(b.paymentSlipDataUrl || b.paymentTrxId) && (
                            <button
                              type="button"
                              onClick={() => setInspectingBookingSlip(b)}
                              className="rounded-md border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-2 py-1 text-[11px] font-bold text-[#00026E] cursor-pointer inline-flex items-center gap-1"
                            >
                              <Eye className="h-3 w-3" /> Slip
                            </button>
                          )}
                          {verifyMeta.isProcessing && (
                            <>
                              <button
                                type="button"
                                disabled={isBusyVerify}
                                onClick={() => void handleVerifyBookingProof(b, 'confirm')}
                                className="rounded-md bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3 w-3" /> Confirm Pay
                              </button>
                              <button
                                type="button"
                                disabled={isBusyVerify}
                                onClick={() => void handleVerifyBookingProof(b, 'reject')}
                                className="rounded-md bg-rose-600 hover:bg-rose-700 text-white px-2 py-1 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                              >
                                <XCircle className="h-3 w-3" /> Reject
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => openDeliveryModal(b)}
                            className="mti-cta-sheen rounded-md bg-[#00026E] hover:bg-[#0B1D8F] text-white px-2.5 py-1 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                          >
                            <Send className="h-3 w-3" /> {b.ticketNumber || b.reservationPnr ? 'Update PNR' : 'Deliver Ticket'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setAfterSalesBooking(b)}
                            className={`rounded-md px-2.5 py-1 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                              afterSalesMeta
                                ? 'bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300'
                                : 'border border-indigo-200 text-[#00026E] hover:bg-indigo-50'
                            }`}
                            title="Analyze & Update Void / Refund / Reissue"
                          >
                            <RotateCcw className="h-3 w-3" /> {afterSalesMeta ? 'Review Request' : 'Void / Refund / Reissue'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setTicketBooking(b)}
                            className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1"
                          >
                            <Eye className="h-3 w-3" /> View
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDownloadPdf(b, true)}
                            className="rounded-md bg-[#FCCD03]/25 hover:bg-[#FCCD03]/50 px-2 py-1 text-[11px] font-bold text-[#00026E] cursor-pointer inline-flex items-center gap-1"
                            title="Download PDF With Price"
                          >
                            <Download className="h-3 w-3" /> PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDownloadPdf(b, false)}
                            className="rounded-md border border-slate-200 hover:bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600 cursor-pointer inline-flex items-center gap-1"
                            title="Download PDF Without Price"
                          >
                            <FileText className="h-3 w-3" /> No Price
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </motion.div>
            ) : (
            <motion.div
              key="staff-bookings-grid"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
            >
              {pagedBookings.items.map((b, idx) => {
                const deliveryState = b.ticketDeliveryStatus ?? 'pending';
                const afterSalesMeta = getTicketServiceSummaryMeta(b);
                const verifyMeta = getPaymentVerificationStatusMeta(b);
                const trxText = b.paymentTrxId || extractPaymentTransactionRef(b.notes);
                const isBusyVerify = verifyingBookingId === b.id;
                return (
                  <motion.div
                    key={b.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18, delay: Math.min(idx * 0.03, 0.22) }}
                    className="mti-card-interactive mti-fare-list-bg rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3 text-xs"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                        <div className="min-w-0">
                          <span className="font-mono text-sm font-extrabold text-[#00026E] block">{b.bookingRef}</span>
                          <div className="mt-1 flex flex-wrap gap-1">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                                deliveryState === 'delivered'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : deliveryState === 'issued'
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {deliveryState === 'delivered' ? 'Delivered' : deliveryState === 'issued' ? 'Issued' : 'Pending'}
                            </span>
                            {isBookingTicketProcessing(b) && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9px] font-extrabold uppercase">
                                <span className="mti-processing-dot h-1.5 w-1.5 rounded-full bg-amber-600" />
                                Processing Ticket
                              </span>
                            )}
                            {(verifyMeta.isProcessing || verifyMeta.isRejected) && (
                              <span className={`px-1.5 py-0.5 rounded border text-[9px] font-extrabold uppercase ${verifyMeta.badgeClass}`}>
                                {verifyMeta.label}
                              </span>
                            )}
                            {afterSalesMeta && (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                                  b.ticketServiceStatus === 'completed'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : b.ticketServiceStatus === 'rejected'
                                      ? 'bg-rose-100 text-rose-800'
                                      : 'bg-amber-100 text-amber-900'
                                }`}
                              >
                                {afterSalesMeta.typeLabel} · {afterSalesMeta.statusLabel}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-right tabular-nums shrink-0">
                          <span className="text-sm font-extrabold text-[#00026E] block">{formatPrice(b.totalAmount, b.currency)}</span>
                          <span
                            className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                              b.paymentStatus === 'paid'
                                ? 'bg-emerald-100 text-emerald-800'
                                : b.paymentStatus === 'refunded'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {b.status} · {b.paymentStatus}
                          </span>
                        </div>
                      </div>

                      <div>
                        <p className="font-bold text-[#00026E] truncate">{b.title}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5 uppercase">
                          {b.bookingType} · {b.origin ? `${b.origin} → ` : ''}{b.destination} · {b.checkInDate} · {b.travelersCount} Pax
                        </p>
                      </div>

                      <div className="rounded-xl bg-[#F5F7FA] p-2.5 space-y-1">
                        <p className="font-bold text-slate-900">{b.customerName}</p>
                        <p className="text-[11px] text-slate-500 truncate">{b.customerEmail}</p>
                        {(b.reservationPnr || b.airlinePnr || b.ticketNumber) && (
                          <div className="pt-1 flex flex-wrap gap-1.5 font-mono text-[10px] font-bold">
                            {b.reservationPnr && <span className="text-indigo-700">Res: {b.reservationPnr}</span>}
                            {b.airlinePnr && <span className="text-blue-700">Air: {b.airlinePnr}</span>}
                            {b.ticketNumber && <span className="text-emerald-700">TKT: {b.ticketNumber}</span>}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <PaymentLogo id={resolvePaymentBrandKey(b.paymentMethod)} size="sm" />
                          <span className="text-[11px] font-semibold text-slate-600 truncate">{b.paymentMethod || 'Pending'}</span>
                        </div>
                        {trxText && (
                          <span className="font-mono text-[10px] font-bold text-indigo-700 shrink-0">
                            {trxText}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 flex flex-wrap gap-1.5">
                      {(b.paymentSlipDataUrl || b.paymentTrxId) && (
                        <button
                          type="button"
                          onClick={() => setInspectingBookingSlip(b)}
                          className="rounded-md border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 text-[11px] font-bold text-[#00026E] cursor-pointer inline-flex items-center gap-1"
                        >
                          <Eye className="h-3 w-3" /> View Slip
                        </button>
                      )}
                      {verifyMeta.isProcessing && (
                        <>
                          <button
                            type="button"
                            disabled={isBusyVerify}
                            onClick={() => void handleVerifyBookingProof(b, 'confirm')}
                            className="rounded-md bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3 w-3" /> Confirm Pay
                          </button>
                          <button
                            type="button"
                            disabled={isBusyVerify}
                            onClick={() => void handleVerifyBookingProof(b, 'reject')}
                            className="rounded-md bg-rose-600 hover:bg-rose-700 text-white px-2.5 py-1 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <XCircle className="h-3 w-3" /> Reject
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => openDeliveryModal(b)}
                        className="mti-cta-sheen rounded-md bg-[#00026E] hover:bg-[#0B1D8F] text-white px-2.5 py-1 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                      >
                        <Send className="h-3 w-3" /> {b.ticketNumber || b.reservationPnr ? 'Update PNR' : 'Deliver Ticket'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAfterSalesBooking(b)}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                          afterSalesMeta
                            ? 'bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300'
                            : 'border border-indigo-200 text-[#00026E] hover:bg-indigo-50'
                        }`}
                      >
                        <RotateCcw className="h-3 w-3" /> {afterSalesMeta ? 'Review Request' : 'Void/Refund'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setTicketBooking(b)}
                        className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1"
                      >
                        <Eye className="h-3 w-3" /> View
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDownloadPdf(b, true)}
                        className="rounded-md bg-[#FCCD03]/25 hover:bg-[#FCCD03]/50 px-2 py-1 text-[11px] font-bold text-[#00026E] cursor-pointer inline-flex items-center gap-1"
                      >
                        <Download className="h-3 w-3" /> PDF
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </motion.div>
            )}
            </AnimatePresence>

            <div className="flex items-center justify-between text-xs text-slate-500 pt-2">
              <span>Showing page {pagedBookings.currentPage} of {pagedBookings.totalPages} ({pagedBookings.totalItems} total)</span>
              <div className="flex gap-1.5">
                <button type="button" disabled={pagedBookings.currentPage <= 1} onClick={() => setBkPage((p) => p - 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Prev</button>
                <button type="button" disabled={pagedBookings.currentPage >= pagedBookings.totalPages} onClick={() => setBkPage((p) => p + 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Next</button>
              </div>
            </div>
          </div>
        )}

        {tab === 'inquiries' && (
          <div className="mti-panel-enter mti-fare-list-bg rounded-2xl border border-indigo-200/80 p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={inqSearch}
                  onChange={(e) => {
                    setInqSearch(e.target.value);
                    setInqPage(1);
                  }}
                  placeholder="Search customer, destination, inquiry..."
                  className="mti-search-box mti-input-colorful rounded-xl px-3 py-1.5 text-xs w-64"
                />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Filter inquiry status"
                  value={inqStatus}
                  onChange={(val) => {
                    setInqStatus(val);
                    setInqPage(1);
                  }}
                  options={[
                    { value: 'all', label: 'All Lead Statuses' },
                    { value: 'new', label: 'New' },
                    { value: 'contacted', label: 'Contacted' },
                    { value: 'in_progress', label: 'In Progress' },
                    { value: 'resolved', label: 'Resolved' },
                  ]}
                />
              </div>
              <ViewModeToggle
                value={inqViewMode}
                onChange={setInqViewMode}
                layoutId="staff_inq_view_mode"
              />
            </div>

            <AnimatePresence mode="wait">
              {inqViewMode === 'table' ? (
                <motion.div
                  key="staff-inquiries-table"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                  className="overflow-x-auto"
                >
                  <table className="w-full text-xs text-left">
                    <thead className="bg-[#F5F7FA] text-slate-500">
                      <tr>
                        <th className="p-2.5">Lead Type</th>
                        <th className="p-2.5">Customer</th>
                        <th className="p-2.5">Destination / Details</th>
                        <th className="p-2.5">Status</th>
                        <th className="p-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {pagedInquiries.items.map((inq) => (
                        <tr key={inq.id}>
                          <td className="p-2.5 font-bold uppercase text-[#00026E]">{inq.inquiryType.replace(/_/g, ' ')}</td>
                          <td className="p-2.5">
                            <p className="font-bold">{inq.name}</p>
                            <p className="text-[11px] text-slate-500">{inq.email} {inq.phone ? `· ${inq.phone}` : ''}</p>
                          </td>
                          <td className="p-2.5 max-w-md">
                            <p className="font-semibold">{inq.countryOrDestination || 'General Desk Inquiry'}</p>
                            <p className="text-[11px] text-slate-600 line-clamp-2">{inq.message}</p>
                          </td>
                          <td className="p-2.5">
                            <span className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                              inq.status === 'resolved' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                            }`}>
                              {inq.status.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="p-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setInspectingInquiry(inq);
                                setInquiryStatusDraft(inq.status);
                                setInquiryNotesDraft(inq.adminNotes || '');
                              }}
                              className="mti-btn-colorful rounded-lg bg-gradient-to-r from-[#00026E] to-blue-700 text-white px-2.5 py-1 font-bold cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Eye className="h-3 w-3" /> Respond
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </motion.div>
              ) : (
                <motion.div
                  key="staff-inquiries-grid"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                  className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
                >
                  {pagedInquiries.items.map((inq, idx) => (
                    <motion.div
                      key={inq.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.18, delay: Math.min(idx * 0.03, 0.2) }}
                      className="mti-card-interactive rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-rose-50/45 via-white to-indigo-50/55 p-4 flex flex-col justify-between gap-3 text-xs"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                          <span className="px-2 py-0.5 rounded-lg bg-indigo-100 text-[#00026E] font-extrabold uppercase text-[10px]">
                            {inq.inquiryType.replace(/_/g, ' ')}
                          </span>
                          <span className={`px-2 py-0.5 rounded-lg font-extrabold uppercase text-[10px] shrink-0 ${
                            inq.status === 'resolved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : inq.status === 'in_progress'
                                ? 'bg-blue-100 text-blue-800'
                                : 'bg-amber-100 text-amber-800'
                          }`}>
                            {inq.status.replace('_', ' ')}
                          </span>
                        </div>
                        <div>
                          <p className="font-extrabold text-sm text-[#00026E] truncate">{inq.name}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {inq.email}{inq.phone ? ` · ${inq.phone}` : ''}
                          </p>
                        </div>
                        <div className="rounded-xl bg-white/80 border border-slate-200/70 p-2.5 space-y-1">
                          <p className="font-bold text-[#00026E] text-[11px]">
                            {inq.countryOrDestination || 'General Desk Inquiry'}
                          </p>
                          <p className="text-[11px] text-slate-600 line-clamp-3">{inq.message}</p>
                        </div>
                      </div>
                      <div className="flex items-center justify-end pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          onClick={() => {
                            setInspectingInquiry(inq);
                            setInquiryStatusDraft(inq.status);
                            setInquiryNotesDraft(inq.adminNotes || '');
                          }}
                          className="mti-btn-colorful mti-cta-sheen rounded-xl bg-gradient-to-r from-[#00026E] via-blue-700 to-cyan-600 text-white px-3.5 py-1.5 font-extrabold cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <Eye className="h-3.5 w-3.5 text-[#FCCD03]" /> Respond / Update
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {tab === 'wallet' && (
          <DeskWalletPanel
            roleLabel="MTI Staff Desk"
            canConfirmDeposits={false}
            users={users}
            bookings={bookings}
            walletTxs={walletTxs}
            formatPrice={formatPrice}
            onReload={loadDeskData}
            onNotice={setNotice}
            onError={setError}
          />
        )}

        {/* MODAL: DELIVER TICKET / UPDATE PNR */}
        {deliveringBooking &&
          typeof document !== 'undefined' &&
          createPortal(
          <div
            className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[3px] flex items-center justify-center p-4"
            onClick={() => !saving && setDeliveringBooking(null)}
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleDeliverTicket}
              className="mti-modal-colorful w-full max-w-2xl rounded-2xl p-6 space-y-4 text-xs max-h-[90dvh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="h-9 w-9 rounded-xl bg-[#00026E] text-[#FCCD03] flex items-center justify-center">
                    <Ticket className="h-5 w-5" />
                  </span>
                  <div>
                    <span className="text-[11px] font-bold text-slate-400 uppercase">Staff Desk · Flight Ticket Delivery</span>
                    <h3 className="text-base font-extrabold text-[#00026E]">
                      {deliveringBooking.bookingRef} · {deliveringBooking.customerName}
                    </h3>
                  </div>
                </div>
                <button type="button" onClick={() => setDeliveringBooking(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="rounded-xl bg-[#F5F7FA] border border-slate-200 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Itinerary</span>
                  <p className="font-extrabold text-[#00026E] text-sm mt-0.5">{deliveringBooking.title}</p>
                  {deliveringBooking.subtitle && <p className="text-slate-600 mt-0.5">{deliveringBooking.subtitle}</p>}
                  <p className="text-slate-600 mt-0.5">
                    {deliveringBooking.origin ? `${deliveringBooking.origin} → ` : ''}{deliveringBooking.destination} · Date: {deliveringBooking.checkInDate}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Traveler Contact &amp; Payment</span>
                  <p className="font-bold text-slate-900 mt-0.5">{deliveringBooking.customerEmail}</p>
                  {deliveringBooking.customerPhone && <p className="text-slate-600">{deliveringBooking.customerPhone}</p>}
                  <p className="text-slate-700 mt-0.5">
                    {deliveringBooking.travelersCount} Traveler(s) · <strong>{formatPrice(deliveringBooking.totalAmount, deliveringBooking.currency)}</strong> ({deliveringBooking.paymentStatus.toUpperCase()})
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    <PaymentLogo id={resolvePaymentBrandKey(deliveringBooking.paymentMethod)} size="sm" />
                    <div className="min-w-0">
                      <span className="block text-[11px] font-bold text-[#00026E] truncate">{deliveringBooking.paymentMethod || 'Pending selection'}</span>
                      {extractPaymentTransactionRef(deliveringBooking.notes) && (
                        <span className="block text-[10px] font-mono font-bold text-emerald-700">
                          {extractPaymentTransactionRef(deliveringBooking.notes)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#00026E]">Reservation PNR, Airline PNR &amp; E-Ticket Number</span>
                <button
                  type="button"
                  onClick={() => {
                    const randCode = (len: number) =>
                      Array.from({ length: len }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');
                    const nextAirPnr = deliveryForm.airlinePnr || randCode(6);
                    const baseRows = buildNormalizedPassengerTicketRows({
                      ...deliveringBooking,
                      passengers:
                        deliveryForm.passengers.length > 0
                          ? deliveryForm.passengers
                          : deliveringBooking.passengers,
                      ticketNumber: deliveryForm.ticketNumber || deliveringBooking.ticketNumber,
                    });
                    const firstSeed =
                      baseRows[0]?.ticketNumber?.trim() ||
                      deliveryForm.ticketNumber.split(',')[0]?.trim() ||
                      '';
                    const generatedList = generateSequentialPassengerTickets(baseRows.length, {
                      seedTicket: firstSeed,
                      airlineHint: deliveringBooking.title,
                    });
                    const updatedRows = baseRows.map((row, idx) => ({
                      ...row,
                      ticketNumber: generatedList[idx] || row.ticketNumber || '',
                    }));
                    const nextTicket = formatCombinedPassengerTickets(updatedRows, deliveryForm.ticketNumber, 400);
                    const resolved = resolveAirlineOfficialLinks({
                      ...deliveringBooking,
                      airlinePnr: nextAirPnr,
                      ticketNumber: nextTicket,
                    });
                    setDeliveryForm((prev) => ({
                      ...prev,
                      reservationPnr: prev.reservationPnr || randCode(6),
                      airlinePnr: nextAirPnr,
                      ticketNumber: nextTicket,
                      passengers: updatedRows,
                      ticketDeliveryStatus: 'delivered',
                      status: 'confirmed',
                      airlineManageUrl: prev.airlineManageUrl || resolved.manageBookingUrl,
                      airlineTicketUrl: prev.airlineTicketUrl || resolved.ticketReceiptUrl,
                    }));
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-[#00026E] cursor-pointer"
                >
                  Auto-Generate Sample PNR &amp; Ticket #
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Reservation PNR (GDS)</label>
                  <input
                    required
                    value={deliveryForm.reservationPnr}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, reservationPnr: e.target.value.toUpperCase() })}
                    placeholder="e.g. Q7K9LM"
                    className="mti-field-box w-full rounded-xl border border-slate-200 px-3 py-2 font-mono font-bold uppercase text-[#00026E]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Airline PNR</label>
                  <input
                    required
                    value={deliveryForm.airlinePnr}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, airlinePnr: e.target.value.toUpperCase() })}
                    placeholder="e.g. EK4B8P"
                    className="mti-field-box w-full rounded-xl border border-slate-200 px-3 py-2 font-mono font-bold uppercase text-[#00026E]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Combined E-Ticket Number(s)</label>
                  <input
                    required
                    value={deliveryForm.ticketNumber}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDeliveryForm((prev) => ({
                        ...prev,
                        ticketNumber: val,
                        passengers:
                          prev.passengers.length === 1
                            ? [{ ...prev.passengers[0], ticketNumber: val.toUpperCase() }]
                            : prev.passengers,
                      }));
                    }}
                    placeholder="e.g. 176-2489103452"
                    className="w-full rounded border border-slate-200 px-3 py-2 font-mono font-bold text-emerald-700"
                  />
                </div>
                {(deliveringBooking.bookingType === 'flight' ||
                  deliveringBooking.travelersCount > 1 ||
                  deliveryForm.passengers.length > 1) && (
                  <div className="sm:col-span-3">
                    <PassengerTicketsEditor
                      compact
                      allowEditNames={!deliveringBooking.passengers || deliveringBooking.passengers.length === 0}
                      travelersCount={deliveringBooking.travelersCount}
                      passengers={deliveryForm.passengers}
                      customerName={deliveringBooking.customerName}
                      sharedTicketNumber={deliveryForm.ticketNumber}
                      airlineHint={deliveringBooking.title}
                      onChange={(nextPax, combined) =>
                        setDeliveryForm((prev) => ({
                          ...prev,
                          passengers: nextPax,
                          ticketNumber: combined,
                        }))
                      }
                    />
                  </div>
                )}
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Ticket Delivery Status</label>
                  <AnimatedSelectField
                    size="sm"
                    ariaLabel="Ticket delivery status"
                    value={deliveryForm.ticketDeliveryStatus}
                    onChange={(val) =>
                      setDeliveryForm({
                        ...deliveryForm,
                        ticketDeliveryStatus: val as NonNullable<Booking['ticketDeliveryStatus']>,
                      })
                    }
                    options={[
                      { value: 'pending', label: 'pending (hidden from traveler)' },
                      { value: 'issued', label: 'issued (visible to traveler)' },
                      { value: 'delivered', label: 'delivered (visible to traveler)' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Booking Status</label>
                  <AnimatedSelectField
                    size="sm"
                    ariaLabel="Booking status"
                    value={deliveryForm.status}
                    onChange={(val) => setDeliveryForm({ ...deliveryForm, status: val as BookingStatus })}
                    options={[
                      { value: 'pending', label: 'pending' },
                      { value: 'confirmed', label: 'confirmed' },
                      { value: 'checked_in', label: 'checked_in' },
                      { value: 'completed', label: 'completed' },
                      { value: 'cancelled', label: 'cancelled' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Payment Status</label>
                  {(() => {
                    const refundOk =
                      deliveringBooking.paymentStatus === 'refunded' ||
                      canAdminRefundBooking({
                        paymentStatus: deliveryForm.paymentStatus,
                        ticketNumber: deliveryForm.ticketNumber || deliveringBooking.ticketNumber,
                        reservationPnr: deliveryForm.reservationPnr || deliveringBooking.reservationPnr,
                        airlinePnr: deliveryForm.airlinePnr || deliveringBooking.airlinePnr,
                      });
                    return (
                      <AnimatedSelectField
                        size="sm"
                        ariaLabel="Payment status"
                        value={deliveryForm.paymentStatus}
                        onChange={(val) => setDeliveryForm({ ...deliveryForm, paymentStatus: val as Booking['paymentStatus'] })}
                        options={[
                          { value: 'unpaid', label: 'unpaid' },
                          { value: 'paid', label: 'paid' },
                          {
                            value: 'refunded',
                            label: 'refunded',
                            disabled: !refundOk,
                            disabledReason: 'Requires Paid + Ticket # & PNR',
                          },
                        ]}
                      />
                    );
                  })()}
                </div>
                <div className="sm:col-span-3 rounded-xl border border-blue-200 bg-blue-50/40 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-extrabold text-[#00026E]">
                      <Globe2 className="h-3.5 w-3.5 text-blue-700" /> Official Airline PNR Check &amp; E-Ticket PDF Links
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const resolved = resolveAirlineOfficialLinks({
                          ...deliveringBooking,
                          reservationPnr: deliveryForm.reservationPnr || deliveringBooking.reservationPnr,
                          airlinePnr: deliveryForm.airlinePnr || deliveringBooking.airlinePnr,
                          ticketNumber: deliveryForm.ticketNumber || deliveringBooking.ticketNumber,
                        });
                        setDeliveryForm((prev) => ({
                          ...prev,
                          airlineManageUrl: resolved.manageBookingUrl,
                          airlineTicketUrl: resolved.ticketReceiptUrl,
                        }));
                      }}
                      className="rounded-lg bg-[#00026E] text-white px-2.5 py-1 text-[10px] font-bold cursor-pointer"
                    >
                      Auto-Fill Official Airline Links
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-600">Official PNR Check URL</label>
                        {deliveryForm.airlineManageUrl && (
                          <a
                            href={deliveryForm.airlineManageUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-[10px] font-bold text-blue-700 hover:underline"
                          >
                            Test <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        )}
                      </div>
                      <input
                        type="url"
                        value={deliveryForm.airlineManageUrl}
                        onChange={(e) => setDeliveryForm({ ...deliveryForm, airlineManageUrl: e.target.value })}
                        placeholder="https://airline.com/manage-booking"
                        className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-600">Airline E-Ticket / PDF Link</label>
                        {deliveryForm.airlineTicketUrl && (
                          <a
                            href={deliveryForm.airlineTicketUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 hover:underline"
                          >
                            Test <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        )}
                      </div>
                      <input
                        type="url"
                        value={deliveryForm.airlineTicketUrl}
                        onChange={(e) => setDeliveryForm({ ...deliveryForm, airlineTicketUrl: e.target.value })}
                        placeholder="https://airline.com/e-ticket-receipt"
                        className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px]"
                      />
                    </div>
                  </div>
                </div>
                <div className="sm:col-span-3">
                  <label className="block font-semibold text-slate-600 mb-1">Delivery Notes &amp; Check-in Guidance</label>
                  <textarea
                    rows={2}
                    value={deliveryForm.notes}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, notes: e.target.value })}
                    className="w-full rounded border border-slate-200 px-3 py-2"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setDeliveringBooking(null)} className="rounded-lg border border-slate-300 px-4 py-2 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="mti-cta-sheen inline-flex items-center gap-1.5 rounded-lg bg-[#00026E] hover:bg-[#0B1D8F] px-5 py-2 font-extrabold text-white cursor-pointer disabled:opacity-60">
                  {saving ? <InlineSpinner size="xs" tone="gold" /> : <Send className="h-3.5 w-3.5" />}
                  <span>{saving ? 'Delivering...' : 'Save & Deliver Ticket'}</span>
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}

        {/* MODAL: E-TICKET PREVIEW + PDF DOWNLOADS */}
        {ticketBooking &&
          typeof document !== 'undefined' &&
          createPortal(
          <div
            className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[3px] flex items-center justify-center p-4"
            onClick={() => setTicketBooking(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              data-mti-printable="true"
              className="mti-modal-colorful w-full max-w-2xl rounded-2xl p-6 space-y-4 text-xs max-h-[90dvh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                <MTILogo brandShortName={settings.brandShortName || 'MTI'} />
                <div className="text-right">
                  <p className="font-mono text-sm font-extrabold text-[#00026E]">{ticketBooking.bookingRef}</p>
                  <p className="text-[11px] text-slate-500 uppercase">
                    {ticketBooking.status} · {ticketBooking.paymentStatus} · {ticketBooking.ticketDeliveryStatus || 'pending'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl border border-[#00026E]/15 bg-blue-50/40 p-3.5">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Reservation PNR</span>
                  <strong className="font-mono text-sm text-[#00026E]">{ticketBooking.reservationPnr || ticketBooking.externalRef || 'Pending'}</strong>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Airline PNR</span>
                  <strong className="font-mono text-sm text-blue-700">{ticketBooking.airlinePnr || 'Pending'}</strong>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">E-Ticket Number(s)</span>
                  <strong className="font-mono text-sm text-emerald-700 break-all">
                    {formatCombinedPassengerTickets(ticketBooking.passengers, ticketBooking.ticketNumber || '', 400) || 'Awaiting Issuance'}
                  </strong>
                </div>
              </div>

              {ticketBooking.passengers && ticketBooking.passengers.length > 0 && (
                <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
                  <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-[#00026E]">
                    Per-Passenger Ticket Manifest (Shared PNR)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px] text-left">
                      <thead className="bg-slate-50/60 text-slate-500">
                        <tr>
                          <th className="py-1.5 px-3">Traveler</th>
                          <th className="py-1.5 px-3">Type</th>
                          <th className="py-1.5 px-3">Passport</th>
                          <th className="py-1.5 px-3">E-Ticket #</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {ticketBooking.passengers.map((p, idx) => (
                          <tr key={idx}>
                            <td className="py-1.5 px-3 font-bold text-[#00026E]">
                              {[p.title, p.firstName, p.lastName].filter(Boolean).join(' ')}
                            </td>
                            <td className="py-1.5 px-3 text-slate-600 font-semibold">{p.paxType}</td>
                            <td className="py-1.5 px-3 font-mono text-slate-600">{p.passportNumber || 'N/A'}</td>
                            <td className="py-1.5 px-3 font-mono font-extrabold text-emerald-700">
                              {resolvePassengerTicketNumber(ticketBooking, idx, { forceShowUnmasked: true, fallback: 'Pending' })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <AirlineVerificationPanel booking={ticketBooking} forceShowUnmasked compact />

              {(() => {
                const meta = parseItineraryMeta(ticketBooking.itineraryMeta);
                return (
                  <div className="rounded-xl bg-[#F5F7FA] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Passenger</span>
                      <strong className="text-[#00026E] text-sm">{ticketBooking.customerName}</strong>
                      <p className="text-slate-600">{ticketBooking.customerEmail}</p>
                      <p className="text-slate-600">Travelers: {ticketBooking.travelersCount}</p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Route &amp; Schedule</span>
                      <strong className="text-[#00026E] text-sm">{ticketBooking.title}</strong>
                      <p className="text-slate-600">
                        {ticketBooking.origin ? `${ticketBooking.origin} → ` : ''}{ticketBooking.destination}
                      </p>
                      <p className="text-slate-600">
                        Date: {ticketBooking.checkInDate}
                        {meta?.checkedBaggage ? ` · Baggage: ${meta.checkedBaggage}` : ''}
                      </p>
                      <div className="mt-2 pt-2 border-t border-slate-200/80 flex items-center gap-2">
                        <PaymentLogo id={resolvePaymentBrandKey(ticketBooking.paymentMethod)} size="sm" />
                        <span className="text-[11px] font-bold text-[#00026E]">
                          {ticketBooking.paymentMethod || 'Pending'} · {formatPrice(ticketBooking.totalAmount, ticketBooking.currency)}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <div className="flex flex-wrap justify-end gap-2 print:hidden pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setTicketBooking(null)} className="rounded-lg border border-slate-300 px-4 py-2 font-bold cursor-pointer">
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadPdf(ticketBooking, false)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#00026E] text-[#00026E] hover:bg-slate-50 px-3.5 py-2 font-bold cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5" /> PDF (Without Price)
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadPdf(ticketBooking, true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#FCCD03] hover:bg-[#eab308] text-[#00026E] px-3.5 py-2 font-extrabold cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" /> PDF (With Price)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void triggerSmartPrint({
                      title: `E-Ticket (${ticketBooking.bookingRef})`,
                      booking: ticketBooking,
                      settings,
                      currency,
                      mode: 'ticket',
                      withPrice: true,
                      forceShowUnmasked: true,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#00026E] px-4 py-2 font-bold text-white cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" /> Print
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}

        {/* MODAL: INSPECT & RESPOND INQUIRY */}
        {inspectingInquiry &&
          typeof document !== 'undefined' &&
          createPortal(
          <div
            className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[3px] flex items-center justify-center p-4"
            onClick={() => !saving && setInspectingInquiry(null)}
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={handleSaveInquiry}
              className="mti-modal-colorful w-full max-w-lg rounded-2xl p-6 space-y-4 text-xs max-h-[90dvh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <span className="text-[11px] font-bold uppercase text-slate-400">{inspectingInquiry.inquiryType.replace(/_/g, ' ')}</span>
                  <h3 className="text-base font-extrabold text-[#00026E]">{inspectingInquiry.name}</h3>
                </div>
                <button type="button" onClick={() => setInspectingInquiry(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                  <X className="h-5 w-5" />
                </button>
              </div>
              <div className="rounded-xl bg-[#F5F7FA] p-3.5 space-y-1.5">
                <p><strong>Email:</strong> {inspectingInquiry.email}</p>
                {inspectingInquiry.phone && <p><strong>Phone:</strong> {inspectingInquiry.phone}</p>}
                {inspectingInquiry.countryOrDestination && <p><strong>Destination / Country:</strong> {inspectingInquiry.countryOrDestination}</p>}
                <p className="pt-1 text-slate-700 whitespace-pre-wrap"><strong>Customer Message:</strong>{'\n'}{inspectingInquiry.message || 'No message body.'}</p>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Lead Status</label>
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Inquiry lead status"
                  value={inquiryStatusDraft}
                  onChange={(val) => setInquiryStatusDraft(val as Inquiry['status'])}
                  options={[
                    { value: 'new', label: 'new' },
                    { value: 'contacted', label: 'contacted' },
                    { value: 'in_progress', label: 'in_progress' },
                    { value: 'resolved', label: 'resolved' },
                  ]}
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Staff Response Notes</label>
                <textarea rows={3} value={inquiryNotesDraft} onChange={(e) => setInquiryNotesDraft(e.target.value)} className="w-full rounded border border-slate-200 px-3 py-2" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setInspectingInquiry(null)} className="rounded-lg border border-slate-300 px-4 py-2 font-bold cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 rounded-lg bg-[#00026E] px-5 py-2 font-bold text-white cursor-pointer disabled:opacity-60">
                  {saving && <InlineSpinner size="xs" tone="gold" />}
                  <span>{saving ? 'Saving...' : 'Save Response'}</span>
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}

        <DeskTicketServiceModal
          booking={afterSalesBooking}
          roleLabel="MTI Staff Desk"
          formatPrice={formatPrice}
          onClose={() => setAfterSalesBooking(null)}
          onSaved={(updated) => {
            setBookings((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
            setAfterSalesBooking(null);
            setNotice(
              updated.paymentStatus === 'refunded'
                ? `After-sales refund completed for ${updated.bookingRef} and net refund credited to traveler's Main Balance.`
                : `After-sales ticket service updated for ${updated.bookingRef}.`,
            );
            void loadDeskData();
          }}
        />

        <PaymentSlipViewerModal
          slip={
            inspectingBookingSlip
              ? ({
                  title: `Booking Payment Slip (${inspectingBookingSlip.bookingRef})`,
                  subtitle: `${inspectingBookingSlip.customerName} · ${inspectingBookingSlip.title}`,
                  referenceCode: inspectingBookingSlip.bookingRef,
                  paymentMethod: inspectingBookingSlip.paymentMethod,
                  paymentTrxId:
                    inspectingBookingSlip.paymentTrxId ||
                    extractPaymentTransactionRef(inspectingBookingSlip.notes),
                  slipDataUrl: inspectingBookingSlip.paymentSlipDataUrl,
                  slipName: inspectingBookingSlip.paymentSlipName,
                  amountLabel: formatPrice(inspectingBookingSlip.totalAmount, inspectingBookingSlip.currency),
                  verificationStatus: getPaymentVerificationStatusMeta(inspectingBookingSlip).status,
                  submittedBy: `${inspectingBookingSlip.customerName} (${inspectingBookingSlip.customerEmail})`,
                  submittedAt: inspectingBookingSlip.paymentSubmittedAt,
                  verifiedByEmail: inspectingBookingSlip.paymentVerifiedByEmail,
                  verifiedAt: inspectingBookingSlip.paymentVerifiedAt,
                  verificationNote: inspectingBookingSlip.paymentVerificationNote,
                } satisfies PaymentSlipModalData)
              : null
          }
          onClose={() => setInspectingBookingSlip(null)}
          actionLoading={verifyingBookingId === inspectingBookingSlip?.id}
          confirmLabel="Confirm Booking Payment"
          rejectLabel="Reject Proof"
          onConfirm={
            inspectingBookingSlip && getPaymentVerificationStatusMeta(inspectingBookingSlip).isProcessing
              ? () => void handleVerifyBookingProof(inspectingBookingSlip, 'confirm')
              : undefined
          }
          onReject={
            inspectingBookingSlip && getPaymentVerificationStatusMeta(inspectingBookingSlip).isProcessing
              ? () => void handleVerifyBookingProof(inspectingBookingSlip, 'reject')
              : undefined
          }
        />
      </div>
    </div>
  );
}
