import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  Briefcase,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileCheck2,
  FileText,
  Globe2,
  Inbox,
  Map as MapIcon,
  Plane,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Star,
  Tag,
  Ticket,
  Wallet,
  X,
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
import { MTILogo } from './TopNav.tsx';
import { AirlineLogo } from './AirlineLogo.tsx';
import { AviationLoader, InlineSpinner } from './BrandEmblems.tsx';
import { PaymentLogo } from './PaymentLogos.tsx';
import { AirlineCombobox, FlightLocationCombobox } from './SearchControls.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { resolveAirlineOfficialLinks } from '../lib/airlineLinks.ts';
import {
  canAdminRefundBooking,
  computeAdminMetrics,
  computePaymentLedgerSummary,
  computeTicketServiceAnalytics,
  extractPaymentTransactionRef,
  filterAndPaginate,
  formatUserFacingError,
  generateBookingRef,
  getTicketServiceSummaryMeta,
  hasActiveTicketService,
  isBookingTicketProcessing,
  resolvePaymentBrandKey,
  validateBookingInput,
  validateManualFlightInput,
  validatePackageInput,
} from '../lib/businessLogic.ts';
import { downloadETicketPdf } from '../lib/eticketPdf.ts';
import { triggerSmartPrint } from '../lib/pdfDelivery.ts';
import {
  ensureGlobalAirportsLoaded,
  findAirportByCode,
  getGlobalAirportsCount,
  IATA_AIRLINES,
  subscribeGlobalAirports,
} from '../lib/iataDirectory.ts';
import { auth } from '../lib/firebase.ts';
import { upsertLocalBooking } from '../lib/localBookings.ts';
import {
  createBookingDoc,
  createManualFlightDoc,
  createPackageDoc,
  createPromotionDoc,
  fetchAllBookingsAdmin,
  fetchAllInquiriesAdmin,
  fetchAllManualFlightsAdmin,
  fetchAllPackagesAdmin,
  fetchAllPromotionsAdmin,
  fetchAllReviewsAdmin,
  fetchAllUsersAdmin,
  fetchAllVisaCountriesAdmin,
  fetchAllWalletTransactionsAdmin,
  findRegisteredUserUidByEmail,
  persistDeskBookingUpdate,
  saveVisaCountryDoc,
  syncLocalBookingsWithDesk,
  updateInquiryAdmin,
  updateManualFlightDoc,
  updatePackageDoc,
  updatePromotionDoc,
  updateReviewStatusAdmin,
} from '../lib/firestoreService.ts';
import type {
  Booking,
  BookingStatus,
  FlightScope,
  Inquiry,
  ManualFlight,
  PackageCategory,
  Promotion,
  Review,
  TravelPackage,
  UserProfile,
  VisaCountry,
  WalletTransaction,
} from '../lib/types.ts';

type ManagerTab =
  | 'overview'
  | 'bookings'
  | 'wallet'
  | 'flights'
  | 'packages'
  | 'promotions'
  | 'visa'
  | 'inquiries'
  | 'reviews';

const PRESET_GALLERY_IMAGES = [
  { label: 'Luxury Resort Hotel Deal', url: '/src/assets/images/promo_hotel_resort_deal_1796684998662.jpg' },
  { label: 'Boutique Hotel Suite Offer', url: '/src/assets/images/promo_boutique_hotel_stay_1796684998788.jpg' },
  { label: 'App-Exclusive Flight Promo', url: '/src/assets/images/promo_flight_mobile_deal_1796684997999.jpg' },
  { label: 'Europe Business Class Deal', url: '/src/assets/images/promo_europe_airline_offer_1796684998588.jpg' },
  { label: 'Dubai Skyline & Luxury Stay', url: '/src/assets/images/dest_dubai_hotel_1796657924950.jpg' },
  { label: 'Honeymoon Villa Escape', url: '/src/assets/images/giftcard_honeymoon_retreat_1796662527231.jpg' },
];

export function ManagerPortal() {
  const { isManager, firebaseUser, userProfile, settings, currency, refreshCatalog, formatPrice } = useAuth();
  const [tab, setTab] = useState<ManagerTab>('overview');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [airportCount, setAirportCount] = useState(() => getGlobalAirportsCount());

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [manualFlights, setManualFlights] = useState<ManualFlight[]>([]);
  const [packages, setPackages] = useState<TravelPackage[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [visaList, setVisaList] = useState<VisaCountry[]>([]);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [walletTxs, setWalletTxs] = useState<WalletTransaction[]>([]);

  const [bkSearch, setBkSearch] = useState('');
  const [bkStatus, setBkStatus] = useState('all');
  const [bkDelivery, setBkDelivery] = useState('all');
  const [bkPayStatus, setBkPayStatus] = useState('all');
  const [bkPayChannel, setBkPayChannel] = useState('all');
  const [bkPage, setBkPage] = useState(1);
  const [bkViewMode, setBkViewMode] = useState<PortalViewMode>('table');

  const [fltSearch, setFltSearch] = useState('');
  const [fltScope, setFltScope] = useState<'all' | FlightScope>('all');
  const [fltPage, setFltPage] = useState(1);
  const [fltViewMode, setFltViewMode] = useState<PortalViewMode>('table');

  const [pkgSearch, setPkgSearch] = useState('');
  const [pkgPage, setPkgPage] = useState(1);

  const [promoSearch, setPromoSearch] = useState('');
  const [promoPage, setPromoPage] = useState(1);

  const [visaSearch, setVisaSearch] = useState('');
  const [visaPage, setVisaPage] = useState(1);

  const [inqSearch, setInqSearch] = useState('');
  const [inqStatus, setInqStatus] = useState('all');
  const [inqPage, setInqPage] = useState(1);

  const [revSearch, setRevSearch] = useState('');
  const [revPage, setRevPage] = useState(1);

  // Modals & forms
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
    notes: '',
  });
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [deliveringBooking, setDeliveringBooking] = useState<Booking | null>(null);
  const [deliveryForm, setDeliveryForm] = useState({
    reservationPnr: '',
    airlinePnr: '',
    ticketNumber: '',
    ticketDeliveryStatus: 'delivered' as NonNullable<Booking['ticketDeliveryStatus']>,
    status: 'confirmed' as BookingStatus,
    paymentStatus: 'paid' as Booking['paymentStatus'],
    airlineManageUrl: '',
    airlineTicketUrl: '',
    notes: '',
  });
  const [ticketBooking, setTicketBooking] = useState<Booking | null>(null);
  const [afterSalesBooking, setAfterSalesBooking] = useState<Booking | null>(null);

  const [showFlightForm, setShowFlightForm] = useState(false);
  const [flightForm, setFlightForm] = useState({
    id: '',
    flightScope: 'domestic' as FlightScope,
    airline: 'US-Bangla Airlines',
    airlineCode: 'BS',
    flightNumber: '',
    aircraft: 'Boeing 737-800',
    origin: 'DAC',
    originCity: 'Dhaka',
    originAirport: 'Hazrat Shahjalal International Airport',
    destination: 'CXB',
    destinationCity: "Cox's Bazar",
    destinationAirport: "Cox's Bazar Airport",
    departureTime: '09:30',
    arrivalTime: '10:35',
    durationMinutes: 65,
    stops: 0,
    cabinClass: 'ECO',
    basePrice: 45,
    baggageAllowance: '20kg Checked + 7kg Cabin',
    availableSeats: 36,
    refundable: true,
    active: true,
  });

  const [showPkgForm, setShowPkgForm] = useState(false);
  const [pkgForm, setPkgForm] = useState({
    id: '',
    code: '',
    title: '',
    category: 'tour_dayout' as PackageCategory,
    origin: 'DAC',
    destination: '',
    durationDays: 3,
    basePrice: 120,
    availableSlots: 20,
    featured: true,
    active: true,
    imageUrl: PRESET_GALLERY_IMAGES[1].url,
    description: '',
    inclusions: '',
    exclusions: '',
    timingInfo: '',
  });

  const [showPromoForm, setShowPromoForm] = useState(false);
  const [promoForm, setPromoForm] = useState({
    id: '',
    code: '',
    title: '',
    subtitle: '',
    badgeText: '10% Discount',
    category: 'flight' as Promotion['category'],
    section: 'hot_deal' as Promotion['section'],
    discountType: 'percent' as Promotion['discountType'],
    discountValue: 10,
    minSpend: 20,
    maxDiscount: 50,
    validUntil: '31 Dec 2026',
    imageUrl: PRESET_GALLERY_IMAGES[0].url,
    terms: '',
    secret: false,
    active: true,
  });

  const [showVisaForm, setShowVisaForm] = useState(false);
  const [visaForm, setVisaForm] = useState({
    id: '',
    countryCode: '',
    countryName: '',
    visaType: 'Tourist Visa (E-Visa)',
    processingTime: '10 to 12 working days',
    processingFee: 45,
    requirementsSummary: '',
    importantNotes: '',
    active: true,
  });

  const [inspectingInquiry, setInspectingInquiry] = useState<Inquiry | null>(null);
  const [inquiryStatusDraft, setInquiryStatusDraft] = useState<Inquiry['status']>('new');
  const [inquiryNotesDraft, setInquiryNotesDraft] = useState('');

  useEffect(() => {
    void ensureGlobalAirportsLoaded();
    return subscribeGlobalAirports(() => {
      setAirportCount(getGlobalAirportsCount());
    });
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [bks, flts, pkgs, promos, visas, inqs, revs, usrs, txs] = await Promise.all([
        fetchAllBookingsAdmin().catch(() => []),
        fetchAllManualFlightsAdmin().catch(() => []),
        fetchAllPackagesAdmin().catch(() => []),
        fetchAllPromotionsAdmin().catch(() => []),
        fetchAllVisaCountriesAdmin().catch(() => []),
        fetchAllInquiriesAdmin().catch(() => []),
        fetchAllReviewsAdmin().catch(() => []),
        fetchAllUsersAdmin().catch(() => []),
        fetchAllWalletTransactionsAdmin().catch(() => []),
      ]);
      const syncedBookings = await syncLocalBookingsWithDesk(bks, isManager).catch(() => bks);
      setBookings(syncedBookings);
      setManualFlights(flts);
      setPackages(pkgs);
      setPromotions(promos);
      setVisaList(visas);
      setInquiries(inqs);
      setReviews(revs);
      setUsers(usrs);
      setWalletTxs(txs);
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to load Manager Operations data.'));
    } finally {
      setLoading(false);
    }
  }, [isManager]);

  useEffect(() => {
    if (isManager) {
      void loadAll();
    }
  }, [isManager, loadAll]);

  const metrics = useMemo(
    () => computeAdminMetrics(bookings, [], packages),
    [bookings, packages],
  );

  const paymentSummary = useMemo(
    () => computePaymentLedgerSummary(bookings),
    [bookings],
  );

  const afterSalesStats = useMemo(
    () => computeTicketServiceAnalytics(bookings),
    [bookings],
  );

  const pagedBookings = useMemo(
    () =>
      filterAndPaginate({
        items: bookings,
        search: bkSearch,
        searchFields: (b) => [
          b.bookingRef,
          b.customerName,
          b.customerEmail,
          b.title,
          b.destination,
          b.reservationPnr ?? '',
          b.airlinePnr ?? '',
          b.ticketNumber ?? '',
          b.paymentMethod ?? '',
          b.ticketServiceReason ?? '',
          b.ticketServiceDeskNote ?? '',
          extractPaymentTransactionRef(b.notes),
        ],
        filterFn: (b) => {
          const baseMatch =
            (bkStatus === 'all'
              ? true
              : bkStatus === 'after_sales'
                ? hasActiveTicketService(b)
                : b.status === bkStatus) &&
            (bkDelivery === 'all' || (b.ticketDeliveryStatus ?? 'pending') === bkDelivery) &&
            (bkPayStatus === 'all' || b.paymentStatus === bkPayStatus);
          if (!baseMatch) return false;
          if (bkPayChannel === 'all') return true;
          const brand = resolvePaymentBrandKey(b.paymentMethod);
          if (bkPayChannel === 'card') {
            return ['visa', 'mastercard', 'amex', 'nexus', 'other', 'card'].includes(brand);
          }
          if (bkPayChannel === 'bank') {
            return ['npsb', 'netbanking', 'brac', 'ebl'].includes(brand);
          }
          if (bkPayChannel === 'other_mfs') {
            return ['rocket', 'upay', 'tap'].includes(brand);
          }
          return brand === bkPayChannel;
        },
        page: bkPage,
        pageSize: 8,
      }),
    [bookings, bkSearch, bkStatus, bkDelivery, bkPayStatus, bkPayChannel, bkPage],
  );

  const pagedFlights = useMemo(
    () =>
      filterAndPaginate({
        items: manualFlights,
        search: fltSearch,
        searchFields: (f) => [f.flightNumber, f.airline, f.airlineCode, f.origin, f.destination],
        filterFn: (f) => fltScope === 'all' || f.flightScope === fltScope,
        page: fltPage,
        pageSize: 8,
      }),
    [manualFlights, fltSearch, fltScope, fltPage],
  );

  const pagedPackages = useMemo(
    () =>
      filterAndPaginate({
        items: packages,
        search: pkgSearch,
        searchFields: (p) => [p.code, p.title, p.destination],
        page: pkgPage,
        pageSize: 8,
      }),
    [packages, pkgSearch, pkgPage],
  );

  const pagedPromotions = useMemo(
    () =>
      filterAndPaginate({
        items: promotions,
        search: promoSearch,
        searchFields: (p) => [p.code, p.title],
        page: promoPage,
        pageSize: 8,
      }),
    [promotions, promoSearch, promoPage],
  );

  const pagedVisa = useMemo(
    () =>
      filterAndPaginate({
        items: visaList,
        search: visaSearch,
        searchFields: (v) => [v.countryCode, v.countryName, v.visaType],
        page: visaPage,
        pageSize: 8,
      }),
    [visaList, visaSearch, visaPage],
  );

  const pagedInquiries = useMemo(
    () =>
      filterAndPaginate({
        items: inquiries,
        search: inqSearch,
        searchFields: (i) => [i.name, i.email, i.countryOrDestination ?? '', i.message ?? ''],
        filterFn: (i) => inqStatus === 'all' || i.status === inqStatus,
        page: inqPage,
        pageSize: 8,
      }),
    [inquiries, inqSearch, inqStatus, inqPage],
  );

  const pagedReviews = useMemo(
    () =>
      filterAndPaginate({
        items: reviews,
        search: revSearch,
        searchFields: (r) => [r.authorName, r.targetTitle, r.comment],
        page: revPage,
        pageSize: 8,
      }),
    [reviews, revSearch, revPage],
  );

  if (!isManager) {
    return (
      <div className="max-w-xl mx-auto my-16 rounded-2xl bg-white border border-slate-200 p-8 text-center shadow-sm mti-modal-enter">
        <ShieldCheck className="h-12 w-12 text-rose-500 mx-auto" />
        <h2 className="text-xl font-extrabold text-[#00026E] mt-3">Manager Access Required</h2>
        <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
          Manager accounts are created exclusively by an Administrator. Sign in with an Admin-approved Manager account to access operations inventory, pricing catalogs, and bookings oversight.
        </p>
      </div>
    );
  }

  const openDeliveryModal = (b: Booking) => {
    setDeliveringBooking(b);
    setDeliveryForm({
      reservationPnr: b.reservationPnr || '',
      airlinePnr: b.airlinePnr || '',
      ticketNumber: b.ticketNumber || '',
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
      const tktNum = deliveryForm.ticketNumber.trim();
      const deliveredAt =
        deliveryForm.ticketDeliveryStatus === 'delivered' || deliveryForm.ticketDeliveryStatus === 'issued'
          ? deliveringBooking.ticketDeliveredAt || new Date().toISOString()
          : '';
      const combinedRef = [resPnr, airPnr].filter(Boolean).join(' / ') || deliveringBooking.externalRef || '';
      await persistDeskBookingUpdate(deliveringBooking, {
        reservationPnr: resPnr,
        airlinePnr: airPnr,
        ticketNumber: tktNum,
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
      await loadAll();
      setNotice(
        wasPaid && deliveryForm.paymentStatus === 'refunded'
          ? `Refund settled for ${bkRef} and net amount automatically credited to traveler's Main Balance wallet.`
          : 'Ticket & PNR credentials saved and delivered.',
      );
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to deliver ticket.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveBookingEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBooking) return;
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const prevTarget = bookings.find((x) => x.id === editingBooking.id) ?? editingBooking;
      const resPnr = (editingBooking.reservationPnr ?? '').trim().toUpperCase();
      const airPnr = (editingBooking.airlinePnr ?? '').trim().toUpperCase();
      const deliverySts = editingBooking.ticketDeliveryStatus ?? 'pending';
      await persistDeskBookingUpdate(prevTarget, {
        customerName: editingBooking.customerName,
        customerEmail: editingBooking.customerEmail,
        customerPhone: editingBooking.customerPhone ?? '',
        bookingType: editingBooking.bookingType,
        title: editingBooking.title,
        subtitle: editingBooking.subtitle ?? '',
        origin: editingBooking.origin ?? '',
        destination: editingBooking.destination,
        checkInDate: editingBooking.checkInDate,
        checkOutDate: editingBooking.checkOutDate ?? '',
        travelersCount: Number(editingBooking.travelersCount) || 1,
        baseAmount: Number(editingBooking.baseAmount) || 0,
        markupAmount: Number(editingBooking.markupAmount) || 0,
        taxAmount: Number(editingBooking.taxAmount) || 0,
        discountAmount: Number(editingBooking.discountAmount ?? 0),
        totalAmount: Number(editingBooking.totalAmount) || 0,
        provider: editingBooking.provider,
        externalRef: editingBooking.externalRef || [resPnr, airPnr].filter(Boolean).join(' / '),
        reservationPnr: resPnr,
        airlinePnr: airPnr,
        ticketNumber: (editingBooking.ticketNumber ?? '').trim(),
        ticketDeliveryStatus: deliverySts,
        ticketDeliveredAt:
          deliverySts === 'delivered' || deliverySts === 'issued'
            ? editingBooking.ticketDeliveredAt || new Date().toISOString()
            : editingBooking.ticketDeliveredAt ?? '',
        airlineManageUrl: (editingBooking.airlineManageUrl ?? '').trim(),
        airlineTicketUrl: (editingBooking.airlineTicketUrl ?? '').trim(),
        paymentMethod: (editingBooking.paymentMethod ?? '').trim(),
        promoCode: (editingBooking.promoCode ?? '').trim().toUpperCase(),
        status: editingBooking.status,
        paymentStatus: editingBooking.paymentStatus,
        notes: editingBooking.notes ?? '',
      });
      const bkRef = editingBooking.bookingRef;
      const refundedNow = prevTarget.paymentStatus === 'paid' && editingBooking.paymentStatus === 'refunded';
      setEditingBooking(null);
      await loadAll();
      setNotice(
        refundedNow
          ? `Booking ${bkRef} refunded and net refund automatically credited to traveler's Main Balance wallet.`
          : 'Booking updated.',
      );
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to update booking.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveFlight = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const check = validateManualFlightInput({
      ...flightForm,
      durationMinutes: Number(flightForm.durationMinutes),
      basePrice: Number(flightForm.basePrice),
      availableSeats: Number(flightForm.availableSeats),
    });
    if (!check.valid) {
      setError(check.errors.join(' '));
      return;
    }
    setSaving(true);
    try {
      const payload = {
        flightScope: flightForm.flightScope,
        airline: flightForm.airline.trim(),
        airlineCode: flightForm.airlineCode.trim().toUpperCase(),
        flightNumber: flightForm.flightNumber.trim().toUpperCase(),
        aircraft: flightForm.aircraft.trim(),
        origin: flightForm.origin.trim().toUpperCase(),
        originCity: flightForm.originCity.trim(),
        originAirport: flightForm.originAirport.trim(),
        destination: flightForm.destination.trim().toUpperCase(),
        destinationCity: flightForm.destinationCity.trim(),
        destinationAirport: flightForm.destinationAirport.trim(),
        departureTime: flightForm.departureTime.trim(),
        arrivalTime: flightForm.arrivalTime.trim(),
        durationMinutes: Number(flightForm.durationMinutes),
        stops: Number(flightForm.stops),
        cabinClass: flightForm.cabinClass,
        basePrice: Number(flightForm.basePrice),
        currency: 'USD',
        refundable: flightForm.refundable,
        baggageAllowance: flightForm.baggageAllowance.trim(),
        availableSeats: Number(flightForm.availableSeats),
        active: flightForm.active,
      };
      if (flightForm.id) {
        await updateManualFlightDoc(flightForm.id, payload);
      } else {
        await createManualFlightDoc(payload);
      }
      setShowFlightForm(false);
      await Promise.all([loadAll(), refreshCatalog()]);
      setNotice(`Flight ${payload.flightNumber} saved.`);
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to save flight schedule.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSavePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const check = validatePackageInput(pkgForm);
    if (!check.valid) {
      setError(check.errors.join(' '));
      return;
    }
    setSaving(true);
    try {
      const common = {
        title: pkgForm.title,
        category: pkgForm.category,
        origin: pkgForm.origin,
        destination: pkgForm.destination,
        durationDays: Number(pkgForm.durationDays),
        basePrice: Number(pkgForm.basePrice),
        currency: 'USD',
        availableSlots: Number(pkgForm.availableSlots),
        featured: pkgForm.featured,
        active: pkgForm.active,
        imageUrl: pkgForm.imageUrl,
        description: pkgForm.description,
        inclusions: pkgForm.inclusions,
        exclusions: pkgForm.exclusions,
        timingInfo: pkgForm.timingInfo,
      };
      if (pkgForm.id) {
        await updatePackageDoc(pkgForm.id, common);
      } else {
        await createPackageDoc({ ...common, code: pkgForm.code });
      }
      setShowPkgForm(false);
      await Promise.all([loadAll(), refreshCatalog()]);
      setNotice('Tour/Package saved.');
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to save package.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const payload = {
        code: promoForm.code,
        title: promoForm.title,
        subtitle: promoForm.subtitle,
        badgeText: promoForm.badgeText,
        category: promoForm.category,
        section: promoForm.section,
        discountType: promoForm.discountType,
        discountValue: Number(promoForm.discountValue),
        minSpend: Number(promoForm.minSpend),
        maxDiscount: Number(promoForm.maxDiscount),
        validUntil: promoForm.validUntil,
        imageUrl: promoForm.imageUrl.trim(),
        terms: promoForm.terms,
        secret: Boolean(promoForm.secret),
        active: promoForm.active,
      };
      if (promoForm.id) {
        await updatePromotionDoc(promoForm.id, payload);
      } else {
        await createPromotionDoc(payload);
      }
      setShowPromoForm(false);
      await Promise.all([loadAll(), refreshCatalog()]);
      setNotice('Deal / Coupon saved.');
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to save promotion.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveVisa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await saveVisaCountryDoc({
        id: visaForm.id,
        countryCode: visaForm.countryCode,
        countryName: visaForm.countryName,
        visaType: visaForm.visaType,
        processingTime: visaForm.processingTime,
        processingFee: Number(visaForm.processingFee),
        currency: 'USD',
        requirementsSummary: visaForm.requirementsSummary,
        importantNotes: visaForm.importantNotes,
        active: visaForm.active,
      });
      setShowVisaForm(false);
      await Promise.all([loadAll(), refreshCatalog()]);
      setNotice('Visa country updated.');
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to save visa entry.'));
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
      await loadAll();
      setNotice('Inquiry response saved.');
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

  const tabs: { id: ManagerTab; label: string; icon: typeof Activity }[] = [
    { id: 'overview', label: 'Overview', icon: Activity },
    { id: 'bookings', label: `Bookings (${bookings.length})`, icon: Briefcase },
    { id: 'wallet', label: `Wallet & Deposits (${walletTxs.length})`, icon: Wallet },
    { id: 'flights', label: `Flight Inventory (${manualFlights.length})`, icon: Plane },
    { id: 'packages', label: `Tours & Packages (${packages.length})`, icon: MapIcon },
    { id: 'promotions', label: `Deals & Coupons (${promotions.length})`, icon: Tag },
    { id: 'visa', label: `Visa Directory (${visaList.length})`, icon: FileCheck2 },
    { id: 'inquiries', label: `Inquiries (${inquiries.length})`, icon: Inbox },
    { id: 'reviews', label: `Reviews (${reviews.length})`, icon: Star },
  ];

  const pendingTicketCount = bookings.filter(
    (b) => (b.ticketDeliveryStatus ?? 'pending') === 'pending' && b.status !== 'cancelled',
  ).length;

  return (
    <div className="mti-admin-stage bg-[#F5F7FA] min-h-screen py-6">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 space-y-5">
        <div className="mti-drawer-header-colorful rounded-2xl text-white shadow-lg overflow-hidden">
          <div className="mti-colorful-top-ribbon" />
          <div className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 relative z-10">
            <div className="flex items-center gap-4">
              <MTILogo light compact brandShortName={settings.brandShortName || 'MTI'} />
              <div className="border-l border-white/20 pl-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#FCCD03] block">
                  Operations Manager Portal · {userProfile?.displayName || 'Manager'}
                </span>
                <h1 className="text-lg sm:text-2xl font-extrabold mt-0.5">
                  Inventory, Pricing &amp; Booking Fulfillment
                </h1>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadAll()}
              className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-white/20 via-cyan-400/20 to-[#FCCD03]/25 border border-white/30 px-4 py-2 text-xs font-extrabold text-white cursor-pointer whitespace-nowrap shrink-0"
            >
              {loading ? <InlineSpinner size="xs" tone="gold" /> : <RefreshCw className="h-3.5 w-3.5 text-[#FCCD03]" />}
              <span>{loading ? 'Syncing...' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        <div className="mti-fare-list-bg flex flex-wrap items-center gap-1.5 rounded-2xl border border-blue-200/80 p-2 shadow-xs">
          {tabs.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                data-selected={active ? 'true' : 'false'}
                onClick={() => setTab(t.id)}
                className={`mti-option-card inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#00026E] via-[#1d4ed8] to-[#0891b2] text-white shadow-sm'
                    : 'bg-white/80 text-slate-700 hover:bg-white hover:text-[#00026E]'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#FCCD03]' : 'text-blue-700'}`} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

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

        {loading && bookings.length === 0 && (
          <AviationLoader
            title="Loading Operations Manager Portal"
            subtitle="Syncing bookings, schedules, packages, visas, and traveler queues."
          />
        )}

        {tab === 'overview' && (
          <div className="mti-panel-enter space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="mti-feature-card mti-stagger-1 rounded-xl bg-white border border-slate-200 p-4">
                <p className="text-[11px] font-bold uppercase text-slate-400">Paid Revenue</p>
                <p className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">
                  {formatPrice(paymentSummary.paidRevenue, 'USD')}
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  {paymentSummary.paidCount} settled · {paymentSummary.unpaidCount} due ({formatPrice(paymentSummary.unpaidDue, 'USD')})
                </p>
              </div>
              <div className="mti-feature-card mti-stagger-2 rounded-xl bg-white border border-slate-200 p-4">
                <p className="text-[11px] font-bold uppercase text-slate-400">Pending PNR Tickets</p>
                <p className="text-2xl font-extrabold text-amber-600 mt-1 tabular-nums">{pendingTicketCount}</p>
                <p className="text-[11px] text-slate-400 mt-1">Awaiting PNR issuance &amp; PDF delivery</p>
              </div>
              <div className="mti-feature-card mti-stagger-3 rounded-xl bg-white border border-slate-200 p-4">
                <p className="text-[11px] font-bold uppercase text-slate-400">Active Flight Routes</p>
                <p className="text-2xl font-extrabold text-[#00026E] mt-1 tabular-nums">
                  {manualFlights.filter((f) => f.active).length}
                </p>
                <p className="text-[11px] text-slate-400 mt-1">{IATA_AIRLINES.length} Airlines · {airportCount.toLocaleString()} Airports</p>
              </div>
              <div className="mti-feature-card mti-stagger-4 rounded-xl bg-white border border-slate-200 p-4">
                <p className="text-[11px] font-bold uppercase text-slate-400">Active Tours &amp; Visas</p>
                <p className="text-2xl font-extrabold text-[#00026E] mt-1 tabular-nums">
                  {packages.filter((p) => p.active).length} / {visaList.filter((v) => v.active).length}
                </p>
                <p className="text-[11px] text-slate-400 mt-1">Promo discounts: {formatPrice(paymentSummary.totalDiscountsSaved, 'USD')}</p>
              </div>
            </div>

            <div className="mti-fare-list-bg rounded-2xl border border-blue-200/75 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-[#00026E]">Operations Payment &amp; Settlement Snapshot</h2>
                  <p className="text-xs text-slate-500">Live payment channel breakdown across customer orders.</p>
                </div>
                {paymentSummary.unpaidCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setBkPayStatus('unpaid');
                      setBkPage(1);
                      setTab('bookings');
                    }}
                    className="mti-btn-colorful rounded-xl bg-gradient-to-r from-amber-300 to-[#FCCD03] text-[#00026E] px-3.5 py-1.5 text-xs font-extrabold cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Review {paymentSummary.unpaidCount} Unpaid Booking{paymentSummary.unpaidCount === 1 ? '' : 's'}
                  </button>
                )}
              </div>
              {paymentSummary.channelBreakdown.length === 0 ? (
                <p className="text-xs text-slate-500">No payment channel records yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {paymentSummary.channelBreakdown.map((ch) => {
                    const sharePct = paymentSummary.paidRevenue > 0
                      ? Math.min(100, Math.max(8, Math.round((ch.amount / paymentSummary.paidRevenue) * 100)))
                      : 12;
                    return (
                      <div key={ch.channel} className="mti-card-interactive rounded-xl bg-white/90 border border-blue-100 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <PaymentLogo id={ch.brandKey} size="sm" />
                            <div className="min-w-0">
                              <strong className="text-xs font-extrabold text-[#00026E] block truncate">{ch.channel}</strong>
                              <span className="text-[10px] text-slate-500">{ch.count} order{ch.count === 1 ? '' : 's'}</span>
                            </div>
                          </div>
                          <span className="text-xs font-extrabold text-[#00026E] tabular-nums">{formatPrice(ch.amount, 'USD')}</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                          <div className="mti-step-fill h-full rounded-full bg-gradient-to-r from-[#00026E] via-blue-600 to-cyan-500" style={{ width: `${sharePct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === 'bookings' && (
          <div className="mti-panel-enter mti-fare-list-bg rounded-2xl border border-blue-200/75 p-5 space-y-4">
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
                    Open Queue: <strong>{afterSalesStats.openQueueCount}</strong> · Void: <strong>{afterSalesStats.voidCount}</strong> · Refund: <strong>{afterSalesStats.refundCount}</strong> · Reissue: <strong>{afterSalesStats.reissueCount}</strong> · Completed: <strong>{afterSalesStats.completedCount}</strong> · Fees: <strong>{formatPrice(afterSalesStats.totalServiceFeesCollected, 'USD')}</strong>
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
                  : `Review After-Sales (${afterSalesStats.totalRequests})`}
              </button>
            </motion.div>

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
                    className="mti-search-box rounded-lg border border-slate-200 pl-8 pr-3 py-2 text-xs w-60"
                  />
                </div>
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
                  ariaLabel="Filter ticket delivery status"
                  value={bkDelivery}
                  onChange={(val) => {
                    setBkDelivery(val);
                    setBkPage(1);
                  }}
                  options={[
                    { value: 'all', label: 'All Ticket States' },
                    { value: 'pending', label: 'Pending Issuance' },
                    { value: 'issued', label: 'PNR Issued' },
                    { value: 'delivered', label: 'Delivered' },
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
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Filter payment gateway"
                  value={bkPayChannel}
                  onChange={(val) => {
                    setBkPayChannel(val);
                    setBkPage(1);
                  }}
                  options={[
                    { value: 'all', label: 'All Gateways' },
                    { value: 'card', label: 'Cards' },
                    { value: 'bkash', label: 'bKash' },
                    { value: 'nagad', label: 'Nagad' },
                    { value: 'other_mfs', label: 'Other MFS' },
                    { value: 'bank', label: 'Bank / NPSB' },
                    { value: 'emi', label: '0% EMI' },
                  ]}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ViewModeToggle
                  value={bkViewMode}
                  onChange={setBkViewMode}
                  layoutId="mgr_bk_view_mode"
                />
                <button
                  type="button"
                  onClick={() => setShowNewBooking((v) => !v)}
                  className="mti-cta-sheen inline-flex items-center gap-1 rounded-lg bg-[#FCCD03] px-3.5 py-2 text-xs font-extrabold text-[#00026E] cursor-pointer"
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
                    const actorUid = auth.currentUser?.uid ?? firebaseUser?.uid ?? userProfile?.uid ?? 'guest';
                    const resolvedUid = (await findRegisteredUserUidByEmail(cleanEmail)) || actorUid;
                    const resPnr = newBk.reservationPnr.trim().toUpperCase();
                    const airPnr = newBk.airlinePnr.trim().toUpperCase();
                    const tktNum = newBk.ticketNumber.trim();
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
                      provider: 'MTI Manager Desk',
                      externalRef: [resPnr, airPnr].filter(Boolean).join(' / '),
                      ...(resPnr ? { reservationPnr: resPnr } : {}),
                      ...(airPnr ? { airlinePnr: airPnr } : {}),
                      ...(tktNum ? { ticketNumber: tktNum } : {}),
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
                      notes: '',
                    });
                    await loadAll();
                    setNotice(`Desk booking ${ref} created and synced to My Trips & Payment History.`);
                  } catch (err) {
                    setError(formatUserFacingError(err, 'Failed to create booking.'));
                  } finally {
                    setSaving(false);
                  }
                }}
                className="mti-modal-colorful w-full max-w-3xl max-h-[90dvh] overflow-y-auto rounded-2xl p-6 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
              >
                <div className="sm:col-span-4 flex items-center justify-between border-b border-blue-100 pb-3">
                  <h3 className="text-base font-extrabold text-[#00026E]">Create New Desk Booking</h3>
                  <button type="button" onClick={() => setShowNewBooking(false)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer" aria-label="Close"><X className="h-4 w-4" /></button>
                </div>
                <input required placeholder="Customer Name" value={newBk.customerName} onChange={(e) => setNewBk({ ...newBk, customerName: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl px-3 py-2" />
                <input required type="email" placeholder="Customer Email" value={newBk.customerEmail} onChange={(e) => setNewBk({ ...newBk, customerEmail: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl px-3 py-2" />
                <input placeholder="Phone (+880...)" value={newBk.customerPhone} onChange={(e) => setNewBk({ ...newBk, customerPhone: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl px-3 py-2" />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="New booking type"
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
                  ariaLabel="Check-in or departure date"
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
                <input placeholder="E-Ticket # (optional)" value={newBk.ticketNumber} onChange={(e) => setNewBk({ ...newBk, ticketNumber: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl px-3 py-2 font-mono" />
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
              key="mgr-bookings-table"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="overflow-x-auto"
            >
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F5F7FA] text-slate-500">
                  <tr>
                    <th className="p-2.5">Ref &amp; PNR</th>
                    <th className="p-2.5">Traveler</th>
                    <th className="p-2.5">Itinerary</th>
                    <th className="p-2.5">Total</th>
                    <th className="p-2.5">Status / Pay</th>
                    <th className="p-2.5 text-right">Actions &amp; PDF</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedBookings.items.map((b) => {
                    const deliveryState = b.ticketDeliveryStatus ?? 'pending';
                    const afterSalesMeta = getTicketServiceSummaryMeta(b);
                    return (
                      <tr key={b.id}>
                        <td className="p-2.5 align-top">
                          <span className="font-mono font-bold text-[#00026E] block">{b.bookingRef}</span>
                          {b.reservationPnr && <span className="block text-[10px] font-mono text-indigo-700">Res: {b.reservationPnr}</span>}
                          {b.airlinePnr && <span className="block text-[10px] font-mono text-blue-700">Air: {b.airlinePnr}</span>}
                          {b.ticketNumber && <span className="block text-[10px] font-mono text-emerald-700">TKT: {b.ticketNumber}</span>}
                          <span className={`inline-block mt-1 px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                            deliveryState === 'delivered' ? 'bg-emerald-100 text-emerald-800' : deliveryState === 'issued' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800'
                          }`}>
                            {deliveryState}
                          </span>
                          {isBookingTicketProcessing(b) && (
                            <span className="inline-flex items-center gap-1 ml-1 mt-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9px] font-extrabold uppercase">
                              <span className="mti-processing-dot h-1.5 w-1.5 rounded-full bg-amber-600" />
                              Processing Ticket
                            </span>
                          )}
                          {(b.airlineManageUrl || b.airlineTicketUrl) && (
                            <span className="inline-block ml-1 mt-1 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[9px] font-extrabold uppercase">
                              Carrier Linked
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
                          <p className="font-bold">{b.customerName}</p>
                          <p className="text-[11px] text-slate-500">{b.customerEmail}</p>
                        </td>
                        <td className="p-2.5 align-top max-w-xs">
                          <p className="font-semibold text-[#00026E]">{b.title}</p>
                          <p className="text-[10px] text-slate-500 uppercase">
                            {b.origin ? `${b.origin} → ` : ''}{b.destination} · {b.checkInDate}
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
                          <p className="font-bold uppercase text-[11px]">{b.status}</p>
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                              b.paymentStatus === 'paid'
                                ? 'bg-emerald-100 text-emerald-800'
                                : b.paymentStatus === 'refunded'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {b.paymentStatus}
                          </span>
                          <div className="pt-0.5">
                            <PaymentLogo id={resolvePaymentBrandKey(b.paymentMethod)} size="sm" />
                          </div>
                          {b.paymentMethod && (
                            <p className="text-[10px] font-semibold text-slate-600 max-w-[140px] truncate" title={b.paymentMethod}>
                              {b.paymentMethod}
                            </p>
                          )}
                          {extractPaymentTransactionRef(b.notes) && (
                            <p className="text-[10px] font-mono font-bold text-emerald-700">
                              {extractPaymentTransactionRef(b.notes)}
                            </p>
                          )}
                        </td>
                        <td className="p-2.5 text-right whitespace-nowrap align-top space-x-1.5">
                          <button type="button" onClick={() => openDeliveryModal(b)} className="rounded bg-[#00026E] text-white px-2 py-1 font-bold cursor-pointer inline-flex items-center gap-1">
                            <Send className="h-3 w-3" /> PNR
                          </button>
                          <button
                            type="button"
                            onClick={() => setAfterSalesBooking(b)}
                            className={`rounded px-2 py-1 text-[10px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                              afterSalesMeta
                                ? 'bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300'
                                : 'border border-indigo-200 text-[#00026E] hover:bg-indigo-50'
                            }`}
                            title="Analyze & Process Void / Refund / Reissue"
                          >
                            <RotateCcw className="h-3 w-3" /> {afterSalesMeta ? 'Review Service' : 'Void / Refund / Reissue'}
                          </button>
                          {b.paymentStatus === 'unpaid' && (
                            <button
                              type="button"
                              onClick={() =>
                                void persistDeskBookingUpdate(b, {
                                  paymentStatus: 'paid',
                                  status: b.status === 'pending' ? 'confirmed' : b.status,
                                })
                                  .then(() => {
                                    setNotice(`Marked ${b.bookingRef} as Paid.`);
                                    return loadAll();
                                  })
                                  .catch((err) => setError(formatUserFacingError(err, 'Failed to mark paid.')))
                              }
                              className="rounded bg-emerald-600 hover:bg-emerald-700 text-white px-2 py-1 text-[10px] font-bold cursor-pointer"
                            >
                              Mark Paid
                            </button>
                          )}
                          <button type="button" onClick={() => setEditingBooking({ ...b })} className="text-blue-700 font-bold hover:underline cursor-pointer inline-flex items-center gap-0.5">
                            <Edit3 className="h-3 w-3" /> Edit
                          </button>
                          <button type="button" onClick={() => setTicketBooking(b)} className="text-slate-700 font-bold hover:underline cursor-pointer inline-flex items-center gap-0.5">
                            <Printer className="h-3 w-3" /> View
                          </button>
                          <button type="button" onClick={() => void handleDownloadPdf(b, true)} className="rounded bg-[#FCCD03]/30 px-2 py-1 text-[10px] font-bold text-[#00026E] cursor-pointer">
                            PDF Price
                          </button>
                          <button type="button" onClick={() => void handleDownloadPdf(b, false)} className="rounded border border-slate-200 px-2 py-1 text-[10px] font-bold text-slate-600 cursor-pointer">
                            PDF No-Price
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
              key="mgr-bookings-grid"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
            >
              {pagedBookings.items.map((b, idx) => {
                const deliveryState = b.ticketDeliveryStatus ?? 'pending';
                const afterSalesMeta = getTicketServiceSummaryMeta(b);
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
                              {deliveryState}
                            </span>
                            {isBookingTicketProcessing(b) && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[9px] font-extrabold uppercase">
                                <span className="mti-processing-dot h-1.5 w-1.5 rounded-full bg-amber-600" />
                                Processing Ticket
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
                          {b.origin ? `${b.origin} → ` : ''}{b.destination} · {b.checkInDate}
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
                        {extractPaymentTransactionRef(b.notes) && (
                          <span className="font-mono text-[10px] font-bold text-emerald-700 shrink-0">
                            {extractPaymentTransactionRef(b.notes)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 flex flex-wrap gap-1.5">
                      <button type="button" onClick={() => openDeliveryModal(b)} className="rounded bg-[#00026E] text-white px-2.5 py-1 font-bold cursor-pointer inline-flex items-center gap-1">
                        <Send className="h-3 w-3" /> PNR
                      </button>
                      <button
                        type="button"
                        onClick={() => setAfterSalesBooking(b)}
                        className={`rounded px-2 py-1 text-[10px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                          afterSalesMeta
                            ? 'bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300'
                            : 'border border-indigo-200 text-[#00026E] hover:bg-indigo-50'
                        }`}
                      >
                        <RotateCcw className="h-3 w-3" /> {afterSalesMeta ? 'Review Service' : 'Void/Refund'}
                      </button>
                      <button type="button" onClick={() => setEditingBooking({ ...b })} className="rounded border border-slate-200 px-2 py-1 text-blue-700 font-bold hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1">
                        <Edit3 className="h-3 w-3" /> Edit
                      </button>
                      <button type="button" onClick={() => setTicketBooking(b)} className="rounded border border-slate-200 px-2 py-1 text-slate-700 font-bold hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1">
                        <Printer className="h-3 w-3" /> View
                      </button>
                      <button type="button" onClick={() => void handleDownloadPdf(b, true)} className="rounded bg-[#FCCD03]/30 px-2 py-1 text-[10px] font-bold text-[#00026E] cursor-pointer">
                        PDF Price
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </motion.div>
            )}
            </AnimatePresence>

            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Page {pagedBookings.currentPage} of {pagedBookings.totalPages}</span>
              <div className="flex gap-1.5">
                <button type="button" disabled={pagedBookings.currentPage <= 1} onClick={() => setBkPage((p) => p - 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Prev</button>
                <button type="button" disabled={pagedBookings.currentPage >= pagedBookings.totalPages} onClick={() => setBkPage((p) => p + 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Next</button>
              </div>
            </div>
          </div>
        )}

        {tab === 'flights' && (
          <div className="mti-panel-enter mti-fare-list-bg rounded-2xl border border-blue-200/75 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <div className="inline-flex rounded-xl bg-white/85 p-1 border border-blue-200/70">
                  {(['all', 'domestic', 'international'] as const).map((sc) => (
                    <button key={sc} type="button" onClick={() => { setFltScope(sc); setFltPage(1); }} className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer uppercase ${fltScope === sc ? 'bg-gradient-to-r from-[#00026E] to-[#1d4ed8] text-white shadow-xs' : 'text-slate-600'}`}>
                      {sc}
                    </button>
                  ))}
                </div>
                <input type="text" value={fltSearch} onChange={(e) => { setFltSearch(e.target.value); setFltPage(1); }} placeholder="Search flight #, route..." className="mti-search-box mti-input-colorful rounded-xl px-3 py-1.5 text-xs" />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ViewModeToggle
                  value={fltViewMode}
                  onChange={setFltViewMode}
                  layoutId="mgr_flt_view_mode"
                />
                <button
                  type="button"
                  onClick={() => {
                    setFlightForm({
                      id: '',
                      flightScope: 'domestic',
                      airline: 'US-Bangla Airlines',
                      airlineCode: 'BS',
                      flightNumber: '',
                      aircraft: 'Boeing 737-800',
                      origin: 'DAC',
                      originCity: 'Dhaka',
                      originAirport: 'Hazrat Shahjalal International Airport',
                      destination: 'CXB',
                      destinationCity: "Cox's Bazar",
                      destinationAirport: "Cox's Bazar Airport",
                      departureTime: '09:30',
                      arrivalTime: '10:35',
                      durationMinutes: 65,
                      stops: 0,
                      cabinClass: 'ECO',
                      basePrice: 45,
                      baggageAllowance: '20kg Checked + 7kg Cabin',
                      availableSeats: 36,
                      refundable: true,
                      active: true,
                    });
                    setShowFlightForm(true);
                  }}
                  className="mti-btn-colorful mti-cta-sheen inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#FCCD03] via-amber-400 to-yellow-300 px-3.5 py-2 text-xs font-extrabold text-[#00026E] cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Manual Flight
                </button>
              </div>
            </div>

            {typeof document !== 'undefined' &&
              createPortal(
                <AnimatePresence>
                  {showFlightForm && (
                    <div
                      className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[3px] flex items-center justify-center p-4"
                      onClick={() => setShowFlightForm(false)}
                    >
              <motion.form
                initial={{ opacity: 0, scale: 0.96, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.2, ease: 'easeOut' }}
                onClick={(e) => e.stopPropagation()}
                onSubmit={handleSaveFlight}
                className="mti-modal-colorful w-full max-w-3xl max-h-[90dvh] overflow-y-auto rounded-2xl p-6 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs"
              >
                <div className="sm:col-span-4 flex items-center justify-between border-b border-blue-100 pb-3">
                  <h3 className="text-base font-extrabold text-[#00026E]">{flightForm.id ? `Edit Flight Schedule · ${flightForm.flightNumber}` : 'Add Manual Flight Schedule'}</h3>
                  <button type="button" onClick={() => setShowFlightForm(false)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer" aria-label="Close"><X className="h-4 w-4" /></button>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Route Scope</label>
                  <AnimatedSelectField
                    size="sm"
                    ariaLabel="Flight route scope"
                    value={flightForm.flightScope}
                    onChange={(val) => setFlightForm({ ...flightForm, flightScope: val as FlightScope })}
                    options={[
                      { value: 'domestic', label: 'Domestic Flight' },
                      { value: 'international', label: 'International Flight' },
                    ]}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">IATA Airline</label>
                  <AirlineCombobox
                    airlineCode={flightForm.airlineCode}
                    airlineName={flightForm.airline}
                    onSelect={(al) => setFlightForm((prev) => ({ ...prev, airline: al.name, airlineCode: al.code, flightNumber: prev.flightNumber || `${al.code}-` }))}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Flight Number</label>
                <input required value={flightForm.flightNumber} onChange={(e) => setFlightForm({ ...flightForm, flightNumber: e.target.value.toUpperCase() })} className="mti-input-colorful w-full rounded-xl px-3 py-2 font-mono uppercase" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Origin Airport</label>
                  <FlightLocationCombobox
                    value={flightForm.origin}
                    excludeCode={flightForm.destination}
                    variant="compact"
                    onChange={(code, ap) => setFlightForm((prev) => {
                      const destAp = findAirportByCode(prev.destination);
                      const bothBd = ap?.countryCode === 'BD' && destAp?.countryCode === 'BD';
                      return { ...prev, origin: code, originCity: ap?.city || prev.originCity, originAirport: ap?.name || prev.originAirport, flightScope: bothBd ? 'domestic' : 'international' };
                    })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Destination Airport</label>
                  <FlightLocationCombobox
                    value={flightForm.destination}
                    excludeCode={flightForm.origin}
                    variant="compact"
                    onChange={(code, ap) => setFlightForm((prev) => {
                      const origAp = findAirportByCode(prev.origin);
                      const bothBd = origAp?.countryCode === 'BD' && ap?.countryCode === 'BD';
                      return { ...prev, destination: code, destinationCity: ap?.city || prev.destinationCity, destinationAirport: ap?.name || prev.destinationAirport, flightScope: bothBd ? 'domestic' : 'international' };
                    })}
                  />
                </div>
                <input required placeholder="Dep 09:30" value={flightForm.departureTime} onChange={(e) => setFlightForm({ ...flightForm, departureTime: e.target.value })} className="mti-input-colorful rounded-xl px-3 py-2 font-mono" />
                <input required placeholder="Arr 10:35" value={flightForm.arrivalTime} onChange={(e) => setFlightForm({ ...flightForm, arrivalTime: e.target.value })} className="mti-input-colorful rounded-xl px-3 py-2 font-mono" />
                <input required type="number" min={20} placeholder="Duration mins" value={flightForm.durationMinutes} onChange={(e) => setFlightForm({ ...flightForm, durationMinutes: Number(e.target.value) })} className="mti-input-colorful rounded-xl px-3 py-2" />
                <input required type="number" min={5} step="0.5" placeholder="Base USD" value={flightForm.basePrice} onChange={(e) => setFlightForm({ ...flightForm, basePrice: Number(e.target.value) })} className="mti-input-colorful rounded-xl px-3 py-2" />
                <div className="sm:col-span-4 flex justify-end gap-2 pt-2 border-t border-blue-100">
                  <button type="button" onClick={() => setShowFlightForm(false)} className="mti-option-card rounded-xl border border-slate-300 bg-white px-4 py-2 cursor-pointer font-bold whitespace-nowrap shrink-0">Cancel</button>
                  <button type="submit" disabled={saving} className="mti-btn-colorful mti-cta-sheen rounded-xl bg-gradient-to-r from-[#00026E] via-[#1d4ed8] to-[#0891b2] px-5 py-2 font-extrabold text-white cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0">Save Flight</button>
                </div>
              </motion.form>
                    </div>
                  )}
                </AnimatePresence>,
                document.body,
              )}

            <AnimatePresence mode="wait">
            {fltViewMode === 'table' ? (
            <motion.div
              key="mgr-flights-table"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="overflow-x-auto"
            >
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F5F7FA] text-slate-500">
                  <tr>
                    <th className="p-2.5">Airline &amp; Flight #</th>
                    <th className="p-2.5">Route</th>
                    <th className="p-2.5">Schedule</th>
                    <th className="p-2.5">Fare</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5 text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedFlights.items.map((f) => (
                    <tr key={f.id}>
                      <td className="p-2.5 flex items-center gap-2">
                        <AirlineLogo code={f.airlineCode} name={f.airline} size="sm" />
                        <div>
                          <p className="font-bold text-[#00026E]">{f.flightNumber}</p>
                          <p className="text-[11px] text-slate-500">{f.airline}</p>
                        </div>
                      </td>
                      <td className="p-2.5 font-mono font-bold">{f.origin} → {f.destination}</td>
                      <td className="p-2.5 font-mono">{f.departureTime} - {f.arrivalTime}</td>
                      <td className="p-2.5 font-extrabold">{formatPrice(f.basePrice, f.currency)}</td>
                      <td className="p-2.5">
                        <span className={`px-2 py-0.5 rounded font-bold ${f.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                          {f.active ? 'Active' : 'Paused'}
                        </span>
                      </td>
                      <td className="p-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setFlightForm({
                              id: f.id,
                              flightScope: f.flightScope,
                              airline: f.airline,
                              airlineCode: f.airlineCode,
                              flightNumber: f.flightNumber,
                              aircraft: f.aircraft || 'Boeing 737-800',
                              origin: f.origin,
                              originCity: f.originCity || '',
                              originAirport: f.originAirport || '',
                              destination: f.destination,
                              destinationCity: f.destinationCity || '',
                              destinationAirport: f.destinationAirport || '',
                              departureTime: f.departureTime,
                              arrivalTime: f.arrivalTime,
                              durationMinutes: f.durationMinutes,
                              stops: f.stops,
                              cabinClass: f.cabinClass,
                              basePrice: f.basePrice,
                              baggageAllowance: f.baggageAllowance || '20kg Checked',
                              availableSeats: f.availableSeats,
                              refundable: f.refundable,
                              active: f.active,
                            });
                            setShowFlightForm(true);
                          }}
                          className="text-blue-700 font-bold hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </motion.div>
            ) : (
            <motion.div
              key="mgr-flights-grid"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
            >
              {pagedFlights.items.map((f, idx) => (
                <motion.div
                  key={f.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18, delay: Math.min(idx * 0.03, 0.22) }}
                  className="mti-card-interactive rounded-2xl border border-slate-200 bg-white p-4 flex flex-col justify-between gap-3 text-xs"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AirlineLogo code={f.airlineCode} name={f.airline} size="md" />
                        <div className="min-w-0">
                          <p className="font-mono font-extrabold text-[#00026E]">{f.flightNumber}</p>
                          <p className="text-[11px] font-semibold text-slate-600 truncate">{f.airline}</p>
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded font-bold text-[10px] uppercase shrink-0 ${f.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                        {f.active ? 'Active' : 'Paused'}
                      </span>
                    </div>

                    <div className="rounded-xl bg-[#F5F7FA] p-3 flex items-center justify-between">
                      <div>
                        <p className="font-mono text-sm font-extrabold text-[#00026E]">{f.origin} → {f.destination}</p>
                        <p className="text-[11px] text-slate-500">{f.originCity || f.origin} to {f.destinationCity || f.destination}</p>
                      </div>
                      <div className="text-right font-mono">
                        <p className="font-bold text-[#00026E]">{f.departureTime} – {f.arrivalTime}</p>
                        <p className="text-[10px] text-slate-500">{f.cabinClass} · {f.availableSeats} Seats</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <span className="text-sm font-extrabold text-[#00026E] tabular-nums">{formatPrice(f.basePrice, f.currency)}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setFlightForm({
                          id: f.id,
                          flightScope: f.flightScope,
                          airline: f.airline,
                          airlineCode: f.airlineCode,
                          flightNumber: f.flightNumber,
                          aircraft: f.aircraft || 'Boeing 737-800',
                          origin: f.origin,
                          originCity: f.originCity || '',
                          originAirport: f.originAirport || '',
                          destination: f.destination,
                          destinationCity: f.destinationCity || '',
                          destinationAirport: f.destinationAirport || '',
                          departureTime: f.departureTime,
                          arrivalTime: f.arrivalTime,
                          durationMinutes: f.durationMinutes,
                          stops: f.stops,
                          cabinClass: f.cabinClass,
                          basePrice: f.basePrice,
                          baggageAllowance: f.baggageAllowance || '20kg Checked',
                          availableSeats: f.availableSeats,
                          refundable: f.refundable,
                          active: f.active,
                        });
                        setShowFlightForm(true);
                      }}
                      className="rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 px-3 py-1.5 font-bold cursor-pointer"
                    >
                      Edit Schedule
                    </button>
                  </div>
                </motion.div>
              ))}
            </motion.div>
            )}
            </AnimatePresence>
          </div>
        )}

        {tab === 'packages' && (
          <div className="mti-panel-enter mti-fare-list-bg rounded-2xl border border-blue-200/75 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input type="text" value={pkgSearch} onChange={(e) => { setPkgSearch(e.target.value); setPkgPage(1); }} placeholder="Search packages..." className="mti-search-box mti-input-colorful rounded-xl px-3 py-1.5 text-xs" />
              <button
                type="button"
                onClick={() => {
                  setPkgForm({
                    id: '',
                    code: '',
                    title: '',
                    category: 'tour_dayout',
                    origin: 'DAC',
                    destination: '',
                    durationDays: 3,
                    basePrice: 120,
                    availableSlots: 20,
                    featured: true,
                    active: true,
                    imageUrl: PRESET_GALLERY_IMAGES[1].url,
                    description: '',
                    inclusions: '',
                    exclusions: '',
                    timingInfo: '',
                  });
                  setShowPkgForm(true);
                }}
                className="mti-btn-colorful mti-cta-sheen inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#FCCD03] via-amber-400 to-yellow-300 px-3.5 py-2 text-xs font-extrabold text-[#00026E] cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
              >
                <Plus className="h-3.5 w-3.5" /> Add Tour / Package
              </button>
            </div>

            {showPkgForm &&
              typeof document !== 'undefined' &&
              createPortal(
              <div
                className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[3px] flex items-center justify-center p-4"
                onClick={() => setShowPkgForm(false)}
              >
              <form onClick={(e) => e.stopPropagation()} onSubmit={handleSavePackage} className="mti-modal-colorful w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl p-6 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="sm:col-span-3 flex items-center justify-between border-b border-blue-100 pb-3">
                  <h3 className="text-base font-extrabold text-[#00026E]">{pkgForm.id ? `Edit Package · ${pkgForm.code}` : 'Add Tour / Package'}</h3>
                  <button type="button" onClick={() => setShowPkgForm(false)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer" aria-label="Close"><X className="h-4 w-4" /></button>
                </div>
                <input required disabled={Boolean(pkgForm.id)} placeholder="Code (MTI-PKG-01)" value={pkgForm.code} onChange={(e) => setPkgForm({ ...pkgForm, code: e.target.value })} className="mti-input-colorful rounded-xl px-3 py-2 font-mono uppercase disabled:bg-slate-100" />
                <input required placeholder="Package Title" value={pkgForm.title} onChange={(e) => setPkgForm({ ...pkgForm, title: e.target.value })} className="mti-input-colorful rounded-xl px-3 py-2 sm:col-span-2" />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Package category"
                  value={pkgForm.category}
                  onChange={(val) => setPkgForm({ ...pkgForm, category: val as PackageCategory })}
                  options={[
                    { value: 'tour_dayout', label: 'Day-out Tour' },
                    { value: 'tour_adventure', label: 'Adventure Tour' },
                    { value: 'tour_attraction', label: 'Attraction' },
                    { value: 'honeymoon', label: 'Honeymoon' },
                    { value: 'hotel_stay', label: 'Hotel Stay' },
                    { value: 'flight_bundle', label: 'Flight Bundle' },
                    { value: 'corporate_retreat', label: 'Corporate' },
                    { value: 'visa_concierge', label: 'Visa Concierge' },
                  ]}
                />
                <input required placeholder="Destination" value={pkgForm.destination} onChange={(e) => setPkgForm({ ...pkgForm, destination: e.target.value })} className="mti-input-colorful rounded-xl px-3 py-2" />
                <input required type="number" min={1} placeholder="Duration Days" value={pkgForm.durationDays} onChange={(e) => setPkgForm({ ...pkgForm, durationDays: Number(e.target.value) })} className="mti-input-colorful rounded-xl px-3 py-2" />
                <input required type="number" min={0} placeholder="Base USD" value={pkgForm.basePrice} onChange={(e) => setPkgForm({ ...pkgForm, basePrice: Number(e.target.value) })} className="mti-input-colorful rounded-xl px-3 py-2" />
                <input required type="number" min={0} placeholder="Slots" value={pkgForm.availableSlots} onChange={(e) => setPkgForm({ ...pkgForm, availableSlots: Number(e.target.value) })} className="mti-input-colorful rounded-xl px-3 py-2" />
                <label className="mti-option-card inline-flex items-center gap-2 font-bold px-3 py-2 rounded-xl border border-blue-100 bg-white/85 cursor-pointer">
                  <input type="checkbox" checked={pkgForm.active} onChange={(e) => setPkgForm({ ...pkgForm, active: e.target.checked })} /> Active
                </label>
                <div className="sm:col-span-3 flex justify-end gap-2 pt-2 border-t border-blue-100">
                  <button type="button" onClick={() => setShowPkgForm(false)} className="mti-option-card rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold cursor-pointer whitespace-nowrap shrink-0">Cancel</button>
                  <button type="submit" disabled={saving} className="mti-btn-colorful mti-cta-sheen rounded-xl bg-gradient-to-r from-[#00026E] via-[#1d4ed8] to-[#0891b2] px-5 py-2 font-extrabold text-white cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0">Save Package</button>
                </div>
              </form>
              </div>,
              document.body,
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F5F7FA] text-slate-500">
                  <tr>
                    <th className="p-2.5">Code</th>
                    <th className="p-2.5">Title</th>
                    <th className="p-2.5">Destination</th>
                    <th className="p-2.5">Price</th>
                    <th className="p-2.5">Active</th>
                    <th className="p-2.5 text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedPackages.items.map((p) => (
                    <tr key={p.id}>
                      <td className="p-2.5 font-mono font-bold">{p.code}</td>
                      <td className="p-2.5 font-bold text-[#00026E]">{p.title}</td>
                      <td className="p-2.5">{p.destination} · {p.durationDays}d</td>
                      <td className="p-2.5 font-extrabold">{formatPrice(p.basePrice, p.currency)}</td>
                      <td className="p-2.5">{p.active ? 'Active' : 'Paused'}</td>
                      <td className="p-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setPkgForm({
                              id: p.id,
                              code: p.code,
                              title: p.title,
                              category: p.category,
                              origin: p.origin || 'DAC',
                              destination: p.destination,
                              durationDays: p.durationDays,
                              basePrice: p.basePrice,
                              availableSlots: p.availableSlots,
                              featured: p.featured,
                              active: p.active,
                              imageUrl: p.imageUrl || PRESET_GALLERY_IMAGES[1].url,
                              description: p.description || '',
                              inclusions: p.inclusions || '',
                              exclusions: p.exclusions || '',
                              timingInfo: p.timingInfo || '',
                            });
                            setShowPkgForm(true);
                          }}
                          className="text-blue-700 font-bold hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'promotions' && (
          <div className="mti-panel-enter mti-fare-list-bg rounded-2xl border border-blue-200/75 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input type="text" value={promoSearch} onChange={(e) => { setPromoSearch(e.target.value); setPromoPage(1); }} placeholder="Search coupon code..." className="mti-search-box mti-input-colorful rounded-xl px-3 py-1.5 text-xs" />
              <button
                type="button"
                onClick={() => {
                  setPromoForm({
                    id: '',
                    code: '',
                    title: '',
                    subtitle: '',
                    badgeText: '10% Discount',
                    category: 'flight',
                    section: 'hot_deal',
                    discountType: 'percent',
                    discountValue: 10,
                    minSpend: 20,
                    maxDiscount: 50,
                    validUntil: '31 Dec 2026',
                    imageUrl: PRESET_GALLERY_IMAGES[0].url,
                    terms: '',
                    secret: false,
                    active: true,
                  });
                  setShowPromoForm(true);
                }}
                className="mti-btn-colorful mti-cta-sheen inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#FCCD03] via-amber-400 to-yellow-300 px-3.5 py-2 text-xs font-extrabold text-[#00026E] cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
              >
                <Plus className="h-3.5 w-3.5" /> Add Deal / Coupon
              </button>
            </div>

            {showPromoForm &&
              typeof document !== 'undefined' &&
              createPortal(
              <div
                className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[3px] flex items-center justify-center p-4"
                onClick={() => setShowPromoForm(false)}
              >
              <form onClick={(e) => e.stopPropagation()} onSubmit={handleSavePromo} className="mti-modal-colorful w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl p-6 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="sm:col-span-3 flex items-center justify-between border-b border-blue-100 pb-3">
                  <h3 className="text-base font-extrabold text-[#00026E]">{promoForm.id ? `Edit Deal · ${promoForm.code}` : 'Add Deal / Coupon'}</h3>
                  <button type="button" onClick={() => setShowPromoForm(false)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer" aria-label="Close"><X className="h-4 w-4" /></button>
                </div>
                <input required placeholder="Promo Code" value={promoForm.code} onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value })} className="mti-input-colorful rounded-xl px-3 py-2 font-mono uppercase" />
                <input required placeholder="Title" value={promoForm.title} onChange={(e) => setPromoForm({ ...promoForm, title: e.target.value })} className="mti-input-colorful rounded-xl px-3 py-2 sm:col-span-2" />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Promo section"
                  value={promoForm.section}
                  onChange={(val) => setPromoForm({ ...promoForm, section: val as Promotion['section'] })}
                  options={[
                    { value: 'hot_deal', label: 'Hot Deal' },
                    { value: 'special_offer', label: 'Special Offer' },
                  ]}
                />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Discount type"
                  value={promoForm.discountType}
                  onChange={(val) => setPromoForm({ ...promoForm, discountType: val as Promotion['discountType'] })}
                  options={[
                    { value: 'percent', label: 'Percent (%)' },
                    { value: 'flat', label: 'Flat (USD)' },
                  ]}
                />
                <input required type="number" step="0.1" value={promoForm.discountValue} onChange={(e) => setPromoForm({ ...promoForm, discountValue: Number(e.target.value) })} className="mti-input-colorful rounded-xl px-3 py-2" />
                <div className="sm:col-span-3 flex justify-end gap-2 pt-2 border-t border-blue-100">
                  <button type="button" onClick={() => setShowPromoForm(false)} className="mti-option-card rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold cursor-pointer whitespace-nowrap shrink-0">Cancel</button>
                  <button type="submit" disabled={saving} className="mti-btn-colorful mti-cta-sheen rounded-xl bg-gradient-to-r from-[#00026E] via-[#1d4ed8] to-[#0891b2] px-5 py-2 font-extrabold text-white cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0">Save Promo</button>
                </div>
              </form>
              </div>,
              document.body,
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F5F7FA] text-slate-500">
                  <tr>
                    <th className="p-2.5">Code</th>
                    <th className="p-2.5">Title</th>
                    <th className="p-2.5">Discount</th>
                    <th className="p-2.5">Active</th>
                    <th className="p-2.5 text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedPromotions.items.map((p) => (
                    <tr key={p.id}>
                      <td className="p-2.5 font-mono font-bold text-[#00026E]">{p.code}</td>
                      <td className="p-2.5 font-bold">{p.title}</td>
                      <td className="p-2.5 font-bold">{p.discountType === 'percent' ? `${p.discountValue}%` : formatPrice(p.discountValue, 'USD')}</td>
                      <td className="p-2.5">{p.active ? 'Active' : 'Paused'}</td>
                      <td className="p-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setPromoForm({
                              id: p.id,
                              code: p.code,
                              title: p.title,
                              subtitle: p.subtitle || '',
                              badgeText: p.badgeText || '',
                              category: p.category,
                              section: p.section,
                              discountType: p.discountType,
                              discountValue: p.discountValue,
                              minSpend: p.minSpend || 0,
                              maxDiscount: p.maxDiscount || 0,
                              validUntil: p.validUntil || '',
                              imageUrl: p.imageUrl || '',
                              terms: p.terms || '',
                              secret: Boolean(p.secret),
                              active: p.active,
                            });
                            setShowPromoForm(true);
                          }}
                          className="text-blue-700 font-bold hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'visa' && (
          <div className="mti-panel-enter mti-fare-list-bg rounded-2xl border border-blue-200/75 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <input type="text" value={visaSearch} onChange={(e) => { setVisaSearch(e.target.value); setVisaPage(1); }} placeholder="Search country..." className="mti-search-box mti-input-colorful rounded-xl px-3 py-1.5 text-xs" />
              <button
                type="button"
                onClick={() => {
                  setVisaForm({
                    id: '',
                    countryCode: '',
                    countryName: '',
                    visaType: 'Tourist Visa (E-Visa)',
                    processingTime: '10 to 12 working days',
                    processingFee: 45,
                    requirementsSummary: '',
                    importantNotes: '',
                    active: true,
                  });
                  setShowVisaForm(true);
                }}
                className="mti-btn-colorful mti-cta-sheen inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#FCCD03] via-amber-400 to-yellow-300 px-3.5 py-2 text-xs font-extrabold text-[#00026E] cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
              >
                <Plus className="h-3.5 w-3.5" /> Add Visa Country
              </button>
            </div>

            {showVisaForm &&
              typeof document !== 'undefined' &&
              createPortal(
              <div
                className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[3px] flex items-center justify-center p-4"
                onClick={() => setShowVisaForm(false)}
              >
              <form onClick={(e) => e.stopPropagation()} onSubmit={handleSaveVisa} className="mti-modal-colorful w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl p-6 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="sm:col-span-3 flex items-center justify-between border-b border-blue-100 pb-3">
                  <h3 className="text-base font-extrabold text-[#00026E]">{visaForm.id ? `Edit Visa · ${visaForm.countryName}` : 'Add Visa Country'}</h3>
                  <button type="button" onClick={() => setShowVisaForm(false)} className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer" aria-label="Close"><X className="h-4 w-4" /></button>
                </div>
                <input required placeholder="ISO Code (AE, TH)" value={visaForm.countryCode} onChange={(e) => setVisaForm({ ...visaForm, countryCode: e.target.value.toUpperCase() })} className="mti-input-colorful rounded-xl px-3 py-2 font-mono uppercase" />
                <input required placeholder="Country Name" value={visaForm.countryName} onChange={(e) => setVisaForm({ ...visaForm, countryName: e.target.value })} className="mti-input-colorful rounded-xl px-3 py-2" />
                <input required placeholder="Visa Type" value={visaForm.visaType} onChange={(e) => setVisaForm({ ...visaForm, visaType: e.target.value })} className="mti-input-colorful rounded-xl px-3 py-2" />
                <input required placeholder="Processing Time" value={visaForm.processingTime} onChange={(e) => setVisaForm({ ...visaForm, processingTime: e.target.value })} className="mti-input-colorful rounded-xl px-3 py-2" />
                <input required type="number" min={0} placeholder="Fee USD" value={visaForm.processingFee} onChange={(e) => setVisaForm({ ...visaForm, processingFee: Number(e.target.value) })} className="mti-input-colorful rounded-xl px-3 py-2" />
                <label className="mti-option-card inline-flex items-center gap-2 font-bold px-3 py-2 rounded-xl border border-blue-100 bg-white/85 cursor-pointer">
                  <input type="checkbox" checked={visaForm.active} onChange={(e) => setVisaForm({ ...visaForm, active: e.target.checked })} /> Active
                </label>
                <div className="sm:col-span-3 flex justify-end gap-2 pt-2 border-t border-blue-100">
                  <button type="button" onClick={() => setShowVisaForm(false)} className="mti-option-card rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold cursor-pointer whitespace-nowrap shrink-0">Cancel</button>
                  <button type="submit" disabled={saving} className="mti-btn-colorful mti-cta-sheen rounded-xl bg-gradient-to-r from-[#00026E] via-[#1d4ed8] to-[#0891b2] px-5 py-2 font-extrabold text-white cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0">Save Visa</button>
                </div>
              </form>
              </div>,
              document.body,
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F5F7FA] text-slate-500">
                  <tr>
                    <th className="p-2.5">Code</th>
                    <th className="p-2.5">Country</th>
                    <th className="p-2.5">Visa Type</th>
                    <th className="p-2.5">Fee</th>
                    <th className="p-2.5 text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedVisa.items.map((v) => (
                    <tr key={v.id}>
                      <td className="p-2.5 font-mono font-bold">{v.countryCode}</td>
                      <td className="p-2.5 font-bold text-[#00026E]">{v.countryName}</td>
                      <td className="p-2.5">{v.visaType}</td>
                      <td className="p-2.5 font-extrabold">{formatPrice(v.processingFee, v.currency)}</td>
                      <td className="p-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setVisaForm({
                              id: v.id,
                              countryCode: v.countryCode,
                              countryName: v.countryName,
                              visaType: v.visaType,
                              processingTime: v.processingTime,
                              processingFee: v.processingFee,
                              requirementsSummary: v.requirementsSummary || '',
                              importantNotes: v.importantNotes || '',
                              active: v.active,
                            });
                            setShowVisaForm(true);
                          }}
                          className="text-blue-700 font-bold hover:underline cursor-pointer"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'inquiries' && (
          <div className="mti-panel-enter mti-fare-list-bg rounded-2xl border border-blue-200/75 p-5 space-y-4">
            <div className="flex flex-wrap gap-2">
              <input type="text" value={inqSearch} onChange={(e) => { setInqSearch(e.target.value); setInqPage(1); }} placeholder="Search lead..." className="mti-search-box mti-input-colorful rounded-xl px-3 py-1.5 text-xs" />
              <AnimatedSelectField
                size="sm"
                ariaLabel="Filter inquiry status"
                value={inqStatus}
                onChange={(val) => {
                  setInqStatus(val);
                  setInqPage(1);
                }}
                options={[
                  { value: 'all', label: 'All Statuses' },
                  { value: 'new', label: 'New' },
                  { value: 'contacted', label: 'Contacted' },
                  { value: 'in_progress', label: 'In Progress' },
                  { value: 'resolved', label: 'Resolved' },
                ]}
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F5F7FA] text-slate-500">
                  <tr>
                    <th className="p-2.5">Type</th>
                    <th className="p-2.5">Customer</th>
                    <th className="p-2.5">Details</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedInquiries.items.map((inq) => (
                    <tr key={inq.id}>
                      <td className="p-2.5 font-bold uppercase text-[#00026E]">{inq.inquiryType.replace(/_/g, ' ')}</td>
                      <td className="p-2.5"><p className="font-bold">{inq.name}</p><p className="text-[11px] text-slate-500">{inq.email}</p></td>
                      <td className="p-2.5 max-w-md">{inq.countryOrDestination} · {inq.message}</td>
                      <td className="p-2.5 uppercase font-bold">{inq.status}</td>
                      <td className="p-2.5 text-right">
                        <button type="button" onClick={() => { setInspectingInquiry(inq); setInquiryStatusDraft(inq.status); setInquiryNotesDraft(inq.adminNotes || ''); }} className="rounded bg-[#00026E] text-white px-2.5 py-1 font-bold cursor-pointer">Inspect</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'reviews' && (
          <div className="mti-panel-enter mti-fare-list-bg rounded-2xl border border-blue-200/75 p-5 space-y-4">
            <input type="text" value={revSearch} onChange={(e) => { setRevSearch(e.target.value); setRevPage(1); }} placeholder="Search reviews..." className="mti-search-box mti-input-colorful rounded-xl px-3 py-1.5 text-xs" />
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F5F7FA] text-slate-500">
                  <tr>
                    <th className="p-2.5">Traveler</th>
                    <th className="p-2.5">Target</th>
                    <th className="p-2.5">Rating</th>
                    <th className="p-2.5">Comment</th>
                    <th className="p-2.5">Visibility</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedReviews.items.map((r) => (
                    <tr key={r.id}>
                      <td className="p-2.5 font-bold text-[#00026E]">{r.authorName}</td>
                      <td className="p-2.5">{r.targetTitle}</td>
                      <td className="p-2.5 font-bold text-amber-600">{r.rating} / 5 ★</td>
                      <td className="p-2.5 max-w-md">{r.comment}</td>
                      <td className="p-2.5">
                        <button
                          type="button"
                          onClick={() => void updateReviewStatusAdmin(r.id, r.status === 'published' ? 'hidden' : 'published').then(loadAll)}
                          className={`px-2 py-0.5 rounded font-bold cursor-pointer ${r.status === 'published' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}
                        >
                          {r.status}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'wallet' && (
          <DeskWalletPanel
            roleLabel="MTI Operations Manager"
            users={users}
            bookings={bookings}
            walletTxs={walletTxs}
            formatPrice={formatPrice}
            onReload={loadAll}
            onNotice={setNotice}
            onError={setError}
          />
        )}

        {/* MODALS */}
        {deliveringBooking &&
          typeof document !== 'undefined' &&
          createPortal(
          <div
            className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[3px] flex items-center justify-center p-4"
            onClick={() => !saving && setDeliveringBooking(null)}
          >
            <form onClick={(e) => e.stopPropagation()} onSubmit={handleDeliverTicket} className="mti-modal-colorful w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl p-6 space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400">Manager Operations · Ticket Issuance</span>
                  <h3 className="text-base font-extrabold text-[#00026E]">Deliver Ticket &amp; PNR · {deliveringBooking.bookingRef}</h3>
                </div>
                <button type="button" onClick={() => setDeliveringBooking(null)} className="text-slate-400 cursor-pointer"><X className="h-5 w-5" /></button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Reservation PNR</label>
                  <input required placeholder="e.g. Q7K9LM" value={deliveryForm.reservationPnr} onChange={(e) => setDeliveryForm({ ...deliveryForm, reservationPnr: e.target.value.toUpperCase() })} className="mti-field-box w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono font-bold uppercase" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Airline PNR</label>
                  <input required placeholder="e.g. EK4B8P" value={deliveryForm.airlinePnr} onChange={(e) => setDeliveryForm({ ...deliveryForm, airlinePnr: e.target.value.toUpperCase() })} className="mti-field-box w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono font-bold uppercase" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">E-Ticket Number</label>
                  <input required placeholder="e.g. 176-2489103452" value={deliveryForm.ticketNumber} onChange={(e) => setDeliveryForm({ ...deliveryForm, ticketNumber: e.target.value })} className="mti-field-box w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono font-bold text-emerald-700" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Ticket Delivery</label>
                  <AnimatedSelectField
                    size="sm"
                    ariaLabel="Ticket delivery status"
                    value={deliveryForm.ticketDeliveryStatus}
                    onChange={(val) => setDeliveryForm({ ...deliveryForm, ticketDeliveryStatus: val as NonNullable<Booking['ticketDeliveryStatus']> })}
                    options={[
                      { value: 'pending', label: 'pending' },
                      { value: 'issued', label: 'issued' },
                      { value: 'delivered', label: 'delivered' },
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
              </div>
              <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-3 space-y-2.5">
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
                    Auto-Fill Official Carrier Links
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-600">Official PNR Check URL</label>
                      {deliveryForm.airlineManageUrl && (
                        <a href={deliveryForm.airlineManageUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-[10px] font-bold text-blue-700 hover:underline">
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
                      <label className="font-semibold text-slate-600">Airline E-Ticket / PDF URL</label>
                      {deliveryForm.airlineTicketUrl && (
                        <a href={deliveryForm.airlineTicketUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 hover:underline">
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
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Check-in / Delivery Remarks</label>
                <textarea rows={2} value={deliveryForm.notes} onChange={(e) => setDeliveryForm({ ...deliveryForm, notes: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setDeliveringBooking(null)} className="rounded-lg border border-slate-300 px-4 py-2 font-bold cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-lg bg-[#00026E] px-5 py-2 font-bold text-white cursor-pointer disabled:opacity-60">Save &amp; Deliver</button>
              </div>
            </form>
          </div>,
          document.body,
        )}

        {editingBooking &&
          typeof document !== 'undefined' &&
          createPortal(
          <div
            className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[3px] flex items-center justify-center p-4"
            onClick={() => !saving && setEditingBooking(null)}
          >
            <form onClick={(e) => e.stopPropagation()} onSubmit={handleSaveBookingEdit} className="mti-modal-colorful w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl p-6 space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-base font-extrabold text-[#00026E]">Edit Booking · {editingBooking.bookingRef}</h3>
                <button type="button" onClick={() => setEditingBooking(null)} className="text-slate-400 cursor-pointer"><X className="h-5 w-5" /></button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Traveler Name</label>
                  <input required value={editingBooking.customerName} onChange={(e) => setEditingBooking({ ...editingBooking, customerName: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Itinerary Title</label>
                  <input required value={editingBooking.title} onChange={(e) => setEditingBooking({ ...editingBooking, title: e.target.value })} className="w-full rounded border border-slate-200 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Reservation PNR</label>
                  <input value={editingBooking.reservationPnr || ''} onChange={(e) => setEditingBooking({ ...editingBooking, reservationPnr: e.target.value.toUpperCase() })} placeholder="Q7K9LM" className="w-full rounded border border-slate-200 px-3 py-2 font-mono uppercase" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Airline PNR</label>
                  <input value={editingBooking.airlinePnr || ''} onChange={(e) => setEditingBooking({ ...editingBooking, airlinePnr: e.target.value.toUpperCase() })} placeholder="EK4B8P" className="w-full rounded border border-slate-200 px-3 py-2 font-mono uppercase" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">E-Ticket #</label>
                  <input value={editingBooking.ticketNumber || ''} onChange={(e) => setEditingBooking({ ...editingBooking, ticketNumber: e.target.value })} placeholder="176-2489103452" className="w-full rounded border border-slate-200 px-3 py-2 font-mono" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Travel / Check-In Date</label>
                  <FieldDatePicker
                    variant="travel"
                    required
                    ariaLabel="Travel or check-in date"
                    value={editingBooking.checkInDate.slice(0, 10)}
                    onChange={(iso) => setEditingBooking({ ...editingBooking, checkInDate: iso })}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Total Amount (USD)</label>
                  <input type="number" step="0.01" value={editingBooking.totalAmount} onChange={(e) => setEditingBooking({ ...editingBooking, totalAmount: Number(e.target.value) })} className="w-full rounded border border-slate-200 px-3 py-2 font-bold" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Booking Status</label>
                  <AnimatedSelectField
                    size="sm"
                    ariaLabel="Edit booking status"
                    value={editingBooking.status}
                    onChange={(val) => setEditingBooking({ ...editingBooking, status: val as BookingStatus })}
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
                      editingBooking.paymentStatus === 'refunded' ||
                      canAdminRefundBooking(editingBooking);
                    return (
                      <AnimatedSelectField
                        size="sm"
                        ariaLabel="Edit payment status"
                        value={editingBooking.paymentStatus}
                        onChange={(val) => setEditingBooking({ ...editingBooking, paymentStatus: val as Booking['paymentStatus'] })}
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
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Payment Method</label>
                  <input value={editingBooking.paymentMethod || ''} onChange={(e) => setEditingBooking({ ...editingBooking, paymentMethod: e.target.value })} placeholder="e.g. bKash, Cards (Visa)" className="w-full rounded border border-slate-200 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Discount (USD)</label>
                  <input type="number" step="0.01" min={0} value={editingBooking.discountAmount ?? 0} onChange={(e) => setEditingBooking({ ...editingBooking, discountAmount: Number(e.target.value) })} className="w-full rounded border border-slate-200 px-3 py-2" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Promo Code</label>
                  <input value={editingBooking.promoCode || ''} onChange={(e) => setEditingBooking({ ...editingBooking, promoCode: e.target.value.toUpperCase() })} placeholder="MTI10" className="w-full rounded border border-slate-200 px-3 py-2 font-mono uppercase" />
                </div>
                <div className="sm:col-span-3 rounded-xl border border-blue-200 bg-blue-50/40 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-[#00026E] inline-flex items-center gap-1.5">
                      <Globe2 className="h-3.5 w-3.5 text-blue-700" /> Official Airline Links
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const resolved = resolveAirlineOfficialLinks(editingBooking);
                        setEditingBooking({
                          ...editingBooking,
                          airlineManageUrl: resolved.manageBookingUrl,
                          airlineTicketUrl: resolved.ticketReceiptUrl,
                        });
                      }}
                      className="rounded-lg bg-[#00026E] text-white px-2.5 py-1 text-[10px] font-bold cursor-pointer"
                    >
                      Auto-Fill Official Carrier Links
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="url"
                      value={editingBooking.airlineManageUrl || ''}
                      onChange={(e) => setEditingBooking({ ...editingBooking, airlineManageUrl: e.target.value })}
                      placeholder="Official PNR Check URL"
                      className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px]"
                    />
                    <input
                      type="url"
                      value={editingBooking.airlineTicketUrl || ''}
                      onChange={(e) => setEditingBooking({ ...editingBooking, airlineTicketUrl: e.target.value })}
                      placeholder="Airline E-Ticket / PDF URL"
                      className="w-full rounded border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[11px]"
                    />
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditingBooking(null)} className="rounded-lg border border-slate-300 px-4 py-2 font-bold cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-lg bg-[#00026E] px-5 py-2 font-bold text-white cursor-pointer disabled:opacity-60">Save Booking</button>
              </div>
            </form>
          </div>,
          document.body,
        )}

        {ticketBooking &&
          typeof document !== 'undefined' &&
          createPortal(
          <div
            className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[3px] flex items-center justify-center p-4"
            onClick={() => setTicketBooking(null)}
          >
            <div data-mti-printable="true" onClick={(e) => e.stopPropagation()} className="mti-modal-colorful w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl p-6 space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                <MTILogo brandShortName={settings.brandShortName || 'MTI'} />
                <span className="font-mono font-extrabold text-[#00026E]">{ticketBooking.bookingRef}</span>
              </div>
              <div className="rounded-xl bg-[#F5F7FA] p-4 grid grid-cols-3 gap-2">
                <div><span className="text-[10px] text-slate-400 block">Reservation PNR</span><strong className="font-mono text-[#00026E]">{ticketBooking.reservationPnr || 'Pending'}</strong></div>
                <div><span className="text-[10px] text-slate-400 block">Airline PNR</span><strong className="font-mono text-blue-700">{ticketBooking.airlinePnr || 'Pending'}</strong></div>
                <div><span className="text-[10px] text-slate-400 block">E-Ticket #</span><strong className="font-mono text-emerald-700">{ticketBooking.ticketNumber || 'Pending'}</strong></div>
              </div>
              <AirlineVerificationPanel booking={ticketBooking} forceShowUnmasked compact />
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={() => setTicketBooking(null)} className="rounded-lg border border-slate-300 px-4 py-2 font-bold cursor-pointer">Close</button>
                <button type="button" onClick={() => void handleDownloadPdf(ticketBooking, false)} className="inline-flex items-center gap-1 rounded-lg border border-[#00026E] px-3.5 py-2 font-bold text-[#00026E] cursor-pointer"><FileText className="h-3.5 w-3.5" /> PDF (Without Price)</button>
                <button type="button" onClick={() => void handleDownloadPdf(ticketBooking, true)} className="inline-flex items-center gap-1 rounded-lg bg-[#FCCD03] px-3.5 py-2 font-extrabold text-[#00026E] cursor-pointer"><Download className="h-3.5 w-3.5" /> PDF (With Price)</button>
                <button type="button" onClick={() => void triggerSmartPrint({ title: `E-Ticket (${ticketBooking.bookingRef})`, booking: ticketBooking, settings, currency, mode: 'ticket', withPrice: true, forceShowUnmasked: true })} className="inline-flex items-center gap-1 rounded-lg bg-[#00026E] px-4 py-2 font-bold text-white cursor-pointer print:hidden"><Printer className="h-3.5 w-3.5" /> Print</button>
              </div>
            </div>
          </div>,
          document.body,
        )}

        {inspectingInquiry &&
          typeof document !== 'undefined' &&
          createPortal(
          <div
            className="fixed inset-0 z-[80] bg-slate-950/60 backdrop-blur-[3px] flex items-center justify-center p-4"
            onClick={() => !saving && setInspectingInquiry(null)}
          >
            <form onClick={(e) => e.stopPropagation()} onSubmit={handleSaveInquiry} className="mti-modal-colorful w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl p-6 space-y-4 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h3 className="text-base font-extrabold text-[#00026E]">{inspectingInquiry.name}</h3>
                <button type="button" onClick={() => setInspectingInquiry(null)} className="text-slate-400 cursor-pointer"><X className="h-5 w-5" /></button>
              </div>
              <p className="rounded-xl bg-[#F5F7FA] p-3 text-slate-700">{inspectingInquiry.message}</p>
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
              <textarea rows={3} value={inquiryNotesDraft} onChange={(e) => setInquiryNotesDraft(e.target.value)} className="w-full rounded border border-slate-200 px-3 py-2" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setInspectingInquiry(null)} className="rounded-lg border border-slate-300 px-4 py-2 font-bold cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-lg bg-[#00026E] px-5 py-2 font-bold text-white cursor-pointer">Save Response</button>
              </div>
            </form>
          </div>,
          document.body,
        )}

        <DeskTicketServiceModal
          booking={afterSalesBooking}
          roleLabel="MTI Manager Operations"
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
            void loadAll();
          }}
        />
      </div>
    </div>
  );
}
