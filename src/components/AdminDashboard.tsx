import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowUpCircle,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Cpu,
  CreditCard,
  Database,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  Globe,
  Globe2,
  Image as ImageIcon,
  Inbox,
  KeyRound,
  Layers,
  Lock,
  Map as MapIcon,
  Pause,
  Plane,
  Play,
  Plus,
  Printer,
  Radio,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sparkles,
  Star,
  Tag,
  Ticket,
  Trash2,
  Users,
  Wallet,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AirlineVerificationPanel } from './AirlineVerificationPanel.tsx';
import {
  AnimatedSelectField,
  FieldDatePicker,
  ViewModeToggle,
  type PortalViewMode,
} from './AnimatedFormControls.tsx';
import { AccountIdentityBadge } from './AccountIdentityBadge.tsx';
import { DeskTicketServiceModal } from './DeskTicketServiceModal.tsx';
import { DeskWalletAdjustModal, DeskWalletPanel } from './DeskWalletPanel.tsx';
import { PassengerTicketsEditor } from './PassengerTicketsEditor.tsx';
import { PaymentSlipViewerModal, type PaymentSlipModalData } from './PaymentSlipViewerModal.tsx';
import { MTILogo } from './TopNav.tsx';
import { AirlineLogo, CountryFlag } from './AirlineLogo.tsx';
import {
  applyMotionMode,
  AviationLoader,
  getMotionMode,
  InlineSpinner,
  type MotionMode,
} from './BrandEmblems.tsx';
import { PaymentLogo } from './PaymentLogos.tsx';
import { CARD_NETWORK_OPTIONS, PAYMENT_METHODS } from './PaymentGatewayView.tsx';
import { AdminPaymentGatewaysPanel } from './AdminPaymentGatewaysPanel.tsx';
import { AdminApkPanel } from './AdminApkPanel.tsx';
import { resolveAirlineOfficialLinks } from '../lib/airlineLinks.ts';
import { AirlineCombobox, FlightLocationCombobox } from './SearchControls.tsx';
import {
  ensureGlobalAirportsLoaded,
  findAirportByCode,
  getGlobalAirportsCount,
  IATA_AIRLINES,
  searchIataAirlines,
  searchIataAirportsAndAirlines,
  subscribeGlobalAirports,
} from '../lib/iataDirectory.ts';
import { buildGdsClassesForFlight } from '../lib/travelNormalizers.ts';
import { useAuth } from '../context/AuthContext.tsx';
import {
  buildNormalizedPassengerTicketRows,
  canAdminRefundBooking,
  computeAdminMetrics,
  computePaymentLedgerSummary,
  computeTicketServiceAnalytics,
  DEFAULT_BUSINESS_SETTINGS,
  extractPaymentReference,
  extractPaymentTransactionRef,
  filterAndPaginate,
  getEffectiveManualPaymentGateways,
  formatCombinedPassengerTickets,
  formatUserFacingError,
  generateBookingRef,
  generateSequentialPassengerTickets,
  getPaymentVerificationStatusMeta,
  getTicketServiceSummaryMeta,
  hasActiveTicketService,
  isBookingTicketProcessing,
  resolveAccountAttribution,
  resolvePassengerTicketNumber,
  resolvePaymentBrandKey,
  sanitizeBookingPassengers,
  validateBookingInput,
  validateManualFlightInput,
  validatePackageInput,
  validateSettingsInput,
} from '../lib/businessLogic.ts';
import { encodeSlotPreferences } from '../lib/apiPool.ts';
import { downloadETicketPdf } from '../lib/eticketPdf.ts';
import { triggerSmartPrint } from '../lib/pdfDelivery.ts';
import { getActiveClientUser } from '../lib/serverAuthSession.ts';
import { upsertLocalBooking } from '../lib/localBookings.ts';
import {
  createBookingDoc,
  createManualFlightDoc,
  createPackageDoc,
  createPromotionDoc,
  deleteBookingAdmin,
  deleteInquiryAdmin,
  deleteManualFlightDoc,
  deletePackageDoc,
  deletePromotionDoc,
  deleteReviewDoc,
  deleteStaffInviteAdmin,
  deleteVisaCountryDoc,
  fetchAllBookingsAdmin,
  fetchAllInquiriesAdmin,
  fetchAllManualFlightsAdmin,
  fetchAllPackagesAdmin,
  fetchAllPromotionsAdmin,
  fetchAllReviewsAdmin,
  fetchAllUsersAdmin,
  fetchAllVisaCountriesAdmin,
  fetchAllWalletTransactionsAdmin,
  fetchAuditLogsAdmin,
  fetchStaffInvitesAdmin,
  findRegisteredUserUidByEmail,
  persistDeskBookingUpdate,
  reviewAgentApplicationAdmin,
  saveGlobalSettings,
  saveStaffInviteAdmin,
  saveStaffInviteAdminDetails,
  saveVisaCountryDoc,
  seedStarterCatalogAndSettings,
  syncBdDomesticManualFlightsAdmin,
  syncLocalBookingsWithDesk,
  updateInquiryAdmin,
  updateManualFlightDoc,
  updatePackageDoc,
  updatePromotionDoc,
  updateReviewStatusAdmin,
  updateUserRoleAndStatusAdmin,
  verifyDeskBookingPayment,
} from '../lib/firestoreService.ts';
import type {
  AgentApprovalStatus,
  ApiHiverAdminReport,
  ApiKeySlotSnapshot,
  ApiPoolSummary,
  ApiPreferProvider,
  ApiRoutingMode,
  AuditLog,
  Booking,
  BookingPassenger,
  BookingStatus,
  BusinessSettings,
  FlightScope,
  Inquiry,
  LoyaltyTier,
  ManualFlight,
  PackageCategory,
  Promotion,
  Review,
  StaffInvite,
  TravelPackage,
  UserProfile,
  ManualPaymentGateway,
  UserRole,
  VisaCountry,
  WalletTransaction,
} from '../lib/types.ts';

type AdminTab =
  | 'overview'
  | 'bookings'
  | 'payments'
  | 'wallet'
  | 'gateways'
  | 'flights'
  | 'packages'
  | 'promotions'
  | 'visa'
  | 'inquiries'
  | 'reviews'
  | 'users'
  | 'settings'
  | 'apk';

const PRESET_GALLERY_IMAGES = [
  { label: 'Luxury Resort Hotel Deal', url: '/src/assets/images/promo_hotel_resort_deal_1796684998662.jpg' },
  { label: 'Boutique Hotel Suite Offer', url: '/src/assets/images/promo_boutique_hotel_stay_1796684998788.jpg' },
  { label: 'App-Exclusive Flight Promo', url: '/src/assets/images/promo_flight_mobile_deal_1796684997999.jpg' },
  { label: 'Europe Business Class Deal', url: '/src/assets/images/promo_europe_airline_offer_1796684998588.jpg' },
  { label: 'Singapore Transit & Changi Offer', url: '/src/assets/images/promo_singapore_transit_offer_1796684998328.jpg' },
  { label: 'Student Travel Special Offer', url: '/src/assets/images/promo_student_travel_offer_1796684998063.jpg' },
  { label: 'Dubai Skyline & Luxury Stay', url: '/src/assets/images/dest_dubai_hotel_1796657924950.jpg' },
  { label: 'London Mayfair Heritage Suite', url: '/src/assets/images/dest_london_suite_1796657926337.jpg' },
  { label: 'Tokyo Skyline & Shibuya View', url: '/src/assets/images/dest_tokyo_skyline_1796657926199.jpg' },
  { label: 'Ocean Horizon Resort Showcase', url: '/src/assets/images/hero_gozayaan_ocean_1796659113329.jpg' },
  { label: 'Aviation First-Class Lounge', url: '/src/assets/images/hero_aviation_lounge_1796657925060.jpg' },
  { label: 'Honeymoon Villa Escape', url: '/src/assets/images/giftcard_honeymoon_retreat_1796662527231.jpg' },
];

export function AdminDashboard() {
  const {
    isAdmin,
    firebaseUser,
    userProfile,
    settings,
    currency,
    refreshProfile,
    refreshSettings,
    refreshCatalog,
    formatPrice,
  } = useAuth();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [motionMode, setMotionModeState] = useState<MotionMode>(() => getMotionMode());
  const [airportCount, setAirportCount] = useState(() => getGlobalAirportsCount());
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [manualFlights, setManualFlights] = useState<ManualFlight[]>([]);
  const [packages, setPackages] = useState<TravelPackage[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [visaList, setVisaList] = useState<VisaCountry[]>([]);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [staffInvites, setStaffInvites] = useState<StaffInvite[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [walletTxs, setWalletTxs] = useState<WalletTransaction[]>([]);
  const [adjustWalletUser, setAdjustWalletUser] = useState<UserProfile | null>(null);
  const [inviteForm, setInviteForm] = useState({
    email: '',
    displayName: '',
    role: 'staff' as 'staff' | 'manager',
    department: '',
    password: '',
    active: true,
  });
  const [showInvitePass, setShowInvitePass] = useState(false);
  const [staffViewMode, setStaffViewMode] = useState<PortalViewMode>('grid');
  const [inviteSaving, setInviteSaving] = useState(false);
  const [inviteError, setInviteError] = useState('');
  const [inviteNotice, setInviteNotice] = useState('');

  const [apiReport, setApiReport] = useState<ApiHiverAdminReport | null>(null);
  const [apiPoolSummary, setApiPoolSummary] = useState<ApiPoolSummary | null>(null);
  const [loadingPoolStatus, setLoadingPoolStatus] = useState(false);
  const [slotActionBusy, setSlotActionBusy] = useState<string | null>(null);
  const [probingApis, setProbingApis] = useState(false);
  const [probeAirportCode, setProbeAirportCode] = useState('DAC');
  const [probeAirlineCode, setProbeAirlineCode] = useState('BG');
  const [probeStage, setProbeStage] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [clearingApiCache, setClearingApiCache] = useState(false);

  // Filters & Pagination
  const [bkSearch, setBkSearch] = useState('');
  const [bkStatus, setBkStatus] = useState<string>('all');
  const [bkType, setBkType] = useState<string>('all');
  const [bkPayStatus, setBkPayStatus] = useState<string>('all');
  const [bkTicketDelivery, setBkTicketDelivery] = useState<string>('all');
  const [bkPage, setBkPage] = useState(1);
  const [bkViewMode, setBkViewMode] = useState<PortalViewMode>('grid');

  const [paySearch, setPaySearch] = useState('');
  const [payStatusFilter, setPayStatusFilter] = useState<'all' | 'paid' | 'unpaid' | 'refunded' | 'processing'>('all');
  const [payChannelFilter, setPayChannelFilter] = useState<string>('all');
  const [payPage, setPayPage] = useState(1);
  const [payViewMode, setPayViewMode] = useState<PortalViewMode>('grid');

  const [fltSearch, setFltSearch] = useState('');
  const [fltScope, setFltScope] = useState<'all' | FlightScope>('all');
  const [fltAirline, setFltAirline] = useState('all');
  const [fltCabin, setFltCabin] = useState('all');
  const [fltPage, setFltPage] = useState(1);
  const [fltViewMode, setFltViewMode] = useState<PortalViewMode>('grid');

  const [pkgSearch, setPkgSearch] = useState('');
  const [pkgCategory, setPkgCategory] = useState<string>('all');
  const [pkgStatusFilter, setPkgStatusFilter] = useState<string>('all');
  const [pkgPage, setPkgPage] = useState(1);

  const [promoSearch, setPromoSearch] = useState('');
  const [promoSection, setPromoSection] = useState<string>('all');
  const [promoCategory, setPromoCategory] = useState<string>('all');
  const [promoVisibility, setPromoVisibility] = useState<'all' | 'public' | 'secret'>('all');
  const [promoPage, setPromoPage] = useState(1);

  const [visaSearch, setVisaSearch] = useState('');
  const [visaStatusFilter, setVisaStatusFilter] = useState<string>('all');
  const [visaPage, setVisaPage] = useState(1);

  const [inqSearch, setInqSearch] = useState('');
  const [inqStatus, setInqStatus] = useState('all');
  const [inqPage, setInqPage] = useState(1);

  const [revSearch, setRevSearch] = useState('');
  const [revStatus, setRevStatus] = useState('all');
  const [revPage, setRevPage] = useState(1);

  const [usrSearch, setUsrSearch] = useState('');
  const [usrRoleFilter, setUsrRoleFilter] = useState('all');
  const [usrStatusFilter, setUsrStatusFilter] = useState('all');
  const [usrPage, setUsrPage] = useState(1);
  const [pointsDrafts, setPointsDrafts] = useState<Record<string, number>>({});
  const [agentQueueFilter, setAgentQueueFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [agentCommissionDrafts, setAgentCommissionDrafts] = useState<Record<string, number>>({});
  const [agentNoteDrafts, setAgentNoteDrafts] = useState<Record<string, string>>({});
  const [reviewingAgentUid, setReviewingAgentUid] = useState<string | null>(null);
  const [userRowDrafts, setUserRowDrafts] = useState<
    Record<
      string,
      {
        role: UserRole;
        accountStatus: 'active' | 'suspended';
        loyaltyTier: LoyaltyTier;
        agentCommissionPercent?: number;
      }
    >
  >({});
  const [agentRoleDrafts, setAgentRoleDrafts] = useState<Record<string, UserRole>>({});
  const [savingUserUid, setSavingUserUid] = useState<string | null>(null);
  const [justSavedUserUid, setJustSavedUserUid] = useState<string | null>(null);

  // Modals & Forms
  const [showNewBooking, setShowNewBooking] = useState(false);
  const [newBk, setNewBk] = useState({
    targetUserId: '',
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

  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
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
  const [inquiryNotesDraft, setInquiryNotesDraft] = useState('');
  const [inquiryStatusDraft, setInquiryStatusDraft] = useState<Inquiry['status']>('new');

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
  const [showPkgForm, setShowPkgForm] = useState(false);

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
  const [showFlightForm, setShowFlightForm] = useState(false);
  const [showIataExplorer, setShowIataExplorer] = useState(false);
  const [iataExplorerQuery, setIataExplorerQuery] = useState('');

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
  const [showPromoForm, setShowPromoForm] = useState(false);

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
  const [showVisaForm, setShowVisaForm] = useState(false);

  const [settingsDraft, setSettingsDraft] = useState<BusinessSettings>({
    ...DEFAULT_BUSINESS_SETTINGS,
    ...settings,
  });

  useEffect(() => {
    setSettingsDraft({
      ...DEFAULT_BUSINESS_SETTINGS,
      ...settings,
    });
  }, [settings]);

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
      let firstErr: unknown = null;
      const trackErr = (err: unknown) => {
        if (!firstErr) firstErr = err;
        return [];
      };
      const [bks, flts, pkgs, promos, visas, inqs, revs, usrs, invites, logs, wTxs] = await Promise.all([
        fetchAllBookingsAdmin().catch(trackErr),
        fetchAllManualFlightsAdmin().catch(trackErr),
        fetchAllPackagesAdmin().catch(trackErr),
        fetchAllPromotionsAdmin().catch(trackErr),
        fetchAllVisaCountriesAdmin().catch(trackErr),
        fetchAllInquiriesAdmin().catch(trackErr),
        fetchAllReviewsAdmin().catch(trackErr),
        fetchAllUsersAdmin().catch(trackErr),
        isAdmin ? fetchStaffInvitesAdmin().catch(() => []) : Promise.resolve([]),
        isAdmin ? fetchAuditLogsAdmin().catch(() => []) : Promise.resolve([]),
        fetchAllWalletTransactionsAdmin().catch(() => []),
      ]);
      const syncedBookings = await syncLocalBookingsWithDesk(bks, isAdmin).catch(() => bks);
      setBookings(syncedBookings);
      setManualFlights(flts);
      setPackages(pkgs);
      setPromotions(promos);
      setVisaList(visas);
      setInquiries(inqs);
      setReviews(revs);
      setUsers(usrs);
      setStaffInvites(invites);
      setAuditLogs(logs);
      setWalletTxs(wTxs);
      const pts: Record<string, number> = {};
      for (const u of usrs) {
        pts[u.uid] = u.loyaltyPoints ?? 120;
      }
      setPointsDrafts(pts);
      if (firstErr) {
        setError(formatUserFacingError(firstErr, 'Some admin records could not be loaded.'));
      }
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to load MTI admin console data.'));
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  const getAdminAuthHeaders = useCallback(
    async (withJson = false): Promise<Record<string, string>> => {
      const headers: Record<string, string> = {};
      if (withJson) {
        headers['Content-Type'] = 'application/json';
      }
      const activeUser = firebaseUser ?? getActiveClientUser();
      if (activeUser) {
        const token = await activeUser.getIdToken();
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
      }
      return headers;
    },
    [firebaseUser],
  );

  const loadApiPoolStatus = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingPoolStatus(true);
    try {
      const headers = await getAdminAuthHeaders(false);
      if (!headers.Authorization) return;
      const res = await fetch('/api/admin/api-pool/status', { headers });
      if (!res.ok) return;
      const data = (await res.json()) as { pool?: ApiPoolSummary };
      if (data?.pool) {
        setApiPoolSummary(data.pool);
        setApiReport((prev) => (prev ? { ...prev, pool: data.pool! } : prev));
      }
    } catch {
      // ignore background telemetry fetch failures
    } finally {
      setLoadingPoolStatus(false);
    }
  }, [getAdminAuthHeaders, isAdmin]);

  useEffect(() => {
    if (isAdmin) void loadAll();
  }, [isAdmin, loadAll]);

  useEffect(() => {
    if (isAdmin && (firebaseUser || getActiveClientUser())) {
      void loadApiPoolStatus();
    }
  }, [isAdmin, firebaseUser, tab, loadApiPoolStatus]);

  const metrics = useMemo(
    () => computeAdminMetrics(bookings, users, packages),
    [bookings, users, packages],
  );

  const paymentSummary = useMemo(
    () => computePaymentLedgerSummary(bookings),
    [bookings],
  );

  const afterSalesStats = useMemo(
    () => computeTicketServiceAnalytics(bookings),
    [bookings],
  );

  const usersByUid = useMemo(() => new Map(users.map((u) => [u.uid, u])), [users]);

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
      await loadAll();
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to verify booking payment proof.'));
    } finally {
      setVerifyingBookingId(null);
    }
  };

  const pagedPayments = useMemo(
    () =>
      filterAndPaginate({
        items: bookings,
        search: paySearch,
        searchFields: (b) => {
          const owner = resolveAccountAttribution(b.userId, usersByUid, b.customerName, b.customerEmail);
          return [
            b.bookingRef,
            b.userId,
            owner.accountName,
            owner.accountEmail,
            owner.roleLabel,
            owner.agencyName,
            b.customerName,
            b.customerEmail,
            b.paymentMethod ?? '',
            b.paymentTrxId ?? '',
            b.promoCode ?? '',
            extractPaymentTransactionRef(b.notes),
            b.notes ?? '',
          ];
        },
        filterFn: (b) => {
          const matchesStatus =
            payStatusFilter === 'all'
              ? true
              : payStatusFilter === 'processing'
                ? getPaymentVerificationStatusMeta(b).isProcessing
                : b.paymentStatus === payStatusFilter;
          if (!matchesStatus) return false;
          if (payChannelFilter === 'all') return true;
          const brand = resolvePaymentBrandKey(b.paymentMethod);
          if (payChannelFilter === 'card') {
            return ['visa', 'mastercard', 'amex', 'nexus', 'other', 'card'].includes(brand);
          }
          if (payChannelFilter === 'bank') {
            return ['npsb', 'netbanking', 'brac', 'ebl'].includes(brand);
          }
          if (payChannelFilter === 'other_mfs') {
            return ['rocket', 'upay', 'tap'].includes(brand);
          }
          return brand === payChannelFilter;
        },
        page: payPage,
        pageSize: 10,
      }),
    [bookings, usersByUid, paySearch, payStatusFilter, payChannelFilter, payPage],
  );

  const pagedBookings = useMemo(
    () =>
      filterAndPaginate({
        items: bookings,
        search: bkSearch,
        searchFields: (b) => {
          const owner = resolveAccountAttribution(b.userId, usersByUid, b.customerName, b.customerEmail);
          return [
            b.bookingRef,
            b.userId,
            owner.accountName,
            owner.accountEmail,
            owner.roleLabel,
            owner.agencyName,
            b.customerName,
            b.customerEmail,
            b.customerPhone ?? '',
            b.title,
            b.subtitle ?? '',
            b.destination,
            b.externalRef ?? '',
            b.reservationPnr ?? '',
            b.airlinePnr ?? '',
            b.ticketNumber ?? '',
            b.paymentTrxId ?? '',
            extractPaymentTransactionRef(b.notes),
            b.ticketServiceReason ?? '',
            b.ticketServiceDeskNote ?? '',
          ];
        },
        filterFn: (b) =>
          (bkStatus === 'all'
            ? true
            : bkStatus === 'after_sales'
              ? hasActiveTicketService(b)
              : bkStatus === 'payment_processing'
                ? getPaymentVerificationStatusMeta(b).isProcessing
                : b.status === bkStatus) &&
          (bkType === 'all' || b.bookingType === bkType) &&
          (bkPayStatus === 'all' || b.paymentStatus === bkPayStatus) &&
          (bkTicketDelivery === 'all' || (b.ticketDeliveryStatus ?? 'pending') === bkTicketDelivery),
        page: bkPage,
        pageSize: 8,
      }),
    [bookings, usersByUid, bkSearch, bkStatus, bkType, bkPayStatus, bkTicketDelivery, bkPage],
  );

  const pagedPackages = useMemo(
    () =>
      filterAndPaginate({
        items: packages,
        search: pkgSearch,
        searchFields: (p) => [p.code, p.title, p.destination, p.origin ?? ''],
        filterFn: (p) =>
          (pkgCategory === 'all' || p.category === pkgCategory) &&
          (pkgStatusFilter === 'all' ||
            (pkgStatusFilter === 'active' ? p.active : !p.active)),
        page: pkgPage,
        pageSize: 8,
      }),
    [packages, pkgSearch, pkgCategory, pkgStatusFilter, pkgPage],
  );

  const airlineOptions = useMemo(() => {
    const relevant = manualFlights.filter(
      (f) => fltScope === 'all' || f.flightScope === fltScope,
    );
    return Array.from(new Set(relevant.map((f) => f.airline))).sort();
  }, [manualFlights, fltScope]);

  const pagedFlights = useMemo(
    () =>
      filterAndPaginate({
        items: manualFlights,
        search: fltSearch,
        searchFields: (f) => [
          f.flightNumber,
          f.airline,
          f.airlineCode,
          f.origin,
          f.originCity ?? '',
          f.destination,
          f.destinationCity ?? '',
        ],
        filterFn: (f) =>
          (fltScope === 'all' || f.flightScope === fltScope) &&
          (fltAirline === 'all' || f.airline === fltAirline) &&
          (fltCabin === 'all' || f.cabinClass === fltCabin),
        page: fltPage,
        pageSize: 8,
      }),
    [manualFlights, fltSearch, fltScope, fltAirline, fltCabin, fltPage],
  );

  const pagedPromotions = useMemo(
    () =>
      filterAndPaginate({
        items: promotions,
        search: promoSearch,
        searchFields: (p) => [p.code, p.title, p.subtitle ?? '', p.badgeText ?? ''],
        filterFn: (p) =>
          (promoSection === 'all' || p.section === promoSection) &&
          (promoCategory === 'all' || p.category === promoCategory) &&
          (promoVisibility === 'all' ||
            (promoVisibility === 'secret' ? Boolean(p.secret) : !p.secret)),
        page: promoPage,
        pageSize: 8,
      }),
    [promotions, promoSearch, promoSection, promoCategory, promoVisibility, promoPage],
  );

  const pagedVisa = useMemo(
    () =>
      filterAndPaginate({
        items: visaList,
        search: visaSearch,
        searchFields: (v) => [v.countryCode, v.countryName, v.visaType],
        filterFn: (v) =>
          visaStatusFilter === 'all' ||
          (visaStatusFilter === 'active' ? v.active : !v.active),
        page: visaPage,
        pageSize: 8,
      }),
    [visaList, visaSearch, visaStatusFilter, visaPage],
  );

  const pagedInquiries = useMemo(
    () =>
      filterAndPaginate({
        items: inquiries,
        search: inqSearch,
        searchFields: (i) => [i.name, i.email, i.phone ?? '', i.countryOrDestination ?? '', i.message ?? ''],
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
        searchFields: (r) => [r.authorName, r.targetTitle, r.targetType, r.comment],
        filterFn: (r) => revStatus === 'all' || r.status === revStatus,
        page: revPage,
        pageSize: 8,
      }),
    [reviews, revSearch, revStatus, revPage],
  );

  const agentApplications = useMemo(
    () =>
      users.filter(
        (u) =>
          u.role === 'agent' ||
          (!u.roleLockedByAdmin &&
            u.agentStatus !== 'none' &&
            Boolean((u.agencyName || '').trim() || (u.tradeLicenseNumber || '').trim())),
      ),
    [users],
  );

  const pendingAgentCount = useMemo(
    () => agentApplications.filter((u) => u.agentStatus !== 'approved' && u.agentStatus !== 'rejected').length,
    [agentApplications],
  );

  const pagedUsers = useMemo(
    () =>
      filterAndPaginate({
        items: users,
        search: usrSearch,
        searchFields: (u) => [
          u.displayName,
          u.email,
          u.role,
          u.loyaltyTier ?? '',
          u.agencyName ?? '',
          u.tradeLicenseNumber ?? '',
        ],
        filterFn: (u) =>
          (usrRoleFilter === 'all' || u.role === usrRoleFilter) &&
          (usrStatusFilter === 'all' || u.accountStatus === usrStatusFilter),
        page: usrPage,
        pageSize: 8,
      }),
    [users, usrSearch, usrRoleFilter, usrStatusFilter, usrPage],
  );

  if (!isAdmin) {
    return (
      <div className="max-w-xl mx-auto my-16 rounded-2xl bg-white border border-slate-200 p-8 text-center shadow-sm">
        <ShieldCheck className="h-12 w-12 text-rose-500 mx-auto" />
        <h2 className="text-xl font-extrabold text-[#00026E] mt-3">Administrator Access Required</h2>
        <p className="text-xs text-slate-500 mt-1">
          Sign in with an authorized Maliha Travels International (MTI) Super Administrator account to manage team accounts, pricing, and system settings.
        </p>
      </div>
    );
  }

  const syncPoolConfigToServer = async (config: {
    routingMode?: ApiRoutingMode;
    autoFailover?: boolean;
    preferProvider?: ApiPreferProvider;
    slotOverrides?: string[];
  }) => {
    setSlotActionBusy('config');
    setError('');
    try {
      const headers = await getAdminAuthHeaders(true);
      const res = await fetch('/api/admin/api-pool/config', {
        method: 'POST',
        headers,
        body: JSON.stringify(config),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; pool?: ApiPoolSummary };
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      if (data?.pool) {
        setApiPoolSummary(data.pool);
        setApiReport((prev) => (prev ? { ...prev, pool: data.pool! } : prev));
      }
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to update API routing policy.'));
    } finally {
      setSlotActionBusy(null);
    }
  };

  const runSlotAction = async (
    action: 'make_primary' | 'toggle_enabled' | 'simulate_exhaustion' | 'restore_slot' | 'restore_all' | 'probe_slot',
    slotId?: string,
  ) => {
    const busyKey = slotId ? `${action}_${slotId}` : action;
    setSlotActionBusy(busyKey);
    setError('');
    setNotice('');
    try {
      const headers = await getAdminAuthHeaders(true);
      const res = await fetch('/api/admin/api-pool/slot-action', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action, slotId }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        message?: string;
        pool?: ApiPoolSummary;
      };
      if (!res.ok && !data?.pool) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      if (data?.pool) {
        setApiPoolSummary(data.pool);
        setApiReport((prev) => (prev ? { ...prev, pool: data.pool! } : prev));
        setSettingsDraft((prev) => ({
          ...prev,
          apiSlotOverrides: encodeSlotPreferences(data.pool!.slots),
        }));
      }
      if (data?.message) {
        setNotice(data.message);
      }
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to execute API slot action.'));
    } finally {
      setSlotActionBusy(null);
    }
  };

  const runApiProbe = async (opts?: { airportCode?: string; airlineCode?: string; fresh?: boolean }) => {
    const cleanAirport =
      (opts?.airportCode ?? probeAirportCode ?? 'DAC')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z]/g, '')
        .slice(0, 3) || 'DAC';
    const cleanAirline =
      (opts?.airlineCode ?? probeAirlineCode ?? 'BG')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 3) || 'BG';

    setProbeAirportCode(cleanAirport);
    setProbeAirlineCode(cleanAirline);
    setError('');
    setNotice('');
    setProbingApis(true);
    setProbeStage(1);

    const t1 = setTimeout(() => setProbeStage(2), 180);
    const t2 = setTimeout(() => setProbeStage(3), 420);

    try {
      const headers = await getAdminAuthHeaders(true);
      const res = await fetch('/api/admin/test-apis', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          airportCode: cleanAirport,
          airlineCode: cleanAirline,
          fresh: Boolean(opts?.fresh),
        }),
      });
      const data = (await res.json()) as ApiHiverAdminReport & { error?: string };
      if (!res.ok) {
        throw new Error(data?.error || `API probe rejected (HTTP ${res.status}).`);
      }
      setApiReport(data);
      if (data?.pool) {
        setApiPoolSummary(data.pool);
      }
      setProbeStage(4);
      if (data?.apihiver?.reachable) {
        setNotice(
          `APIHiver verified ${cleanAirport} & ${cleanAirline} in ${data.apihiver.latencyMs ?? 0}ms via ${data.apihiver.activeSlotLabel || 'Primary Key'} · Sabre GDS, NDC Direct & Global GDS active.`,
        );
      } else if (data?.apihiver?.configured) {
        setNotice(`APIHiver engine probed (HTTP ${data.apihiver.status ?? 'ERR'}).`);
      } else {
        setNotice('Probe completed · MTI GDS standby catalog engine active.');
      }
    } catch (err) {
      setProbeStage(0);
      setError(formatUserFacingError(err, 'Unable to probe APIHiver aviation engine.'));
    } finally {
      clearTimeout(t1);
      clearTimeout(t2);
      setProbingApis(false);
    }
  };

  const clearApiHiverCache = async () => {
    setClearingApiCache(true);
    setError('');
    try {
      const headers = await getAdminAuthHeaders(false);
      const res = await fetch('/api/admin/apihiver/clear-cache', {
        method: 'POST',
        headers,
      });
      const data = (await res.json()) as { cleared?: number; error?: string };
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setNotice(`Cleared ${data?.cleared ?? 0} cached APIHiver telemetry entries.`);
      if (apiReport) {
        setApiReport({
          ...apiReport,
          apihiver: { ...apiReport.apihiver, cacheEntries: 0 },
        });
      }
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to clear APIHiver cache.'));
    } finally {
      setClearingApiCache(false);
    }
  };

  const handleSeedStarter = async () => {
    setNotice('');
    setError('');
    setSaving(true);
    try {
      await seedStarterCatalogAndSettings();
      await Promise.all([loadAll(), refreshSettings(), refreshCatalog()]);
      setNotice('Seeded Maliha Travels International (MTI) tours, Hot Deals, Special Offers, Visa Directory, and Global Settings.');
    } catch (err) {
      setError(formatUserFacingError(err, 'Seed failed.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSyncBdDomesticFlights = async () => {
    setNotice('');
    setError('');
    setSaving(true);
    try {
      const result = await syncBdDomesticManualFlightsAdmin();
      await Promise.all([loadAll(), refreshCatalog()]);
      setFltScope('domestic');
      setFltAirline('all');
      setFltPage(1);
      setNotice(
        result.added > 0
          ? `Added ${result.added} Bangladesh domestic flights (${result.domesticTotal} domestic schedules across Biman BG, US-Bangla BS, Air Astra 2A, and NOVOAIR VQ covering DAC, CXB, CGP, ZYL, RJH, JSR, SPD & BZL).`
          : `All ${result.domesticTotal} Bangladesh domestic flight schedules (BG, BS, 2A, VQ) are already synced and active in Flight Inventory.`,
      );
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to sync Bangladesh domestic schedules.'));
    } finally {
      setSaving(false);
    }
  };

  const handleExportBookingsCsv = () => {
    const header = [
      'BookingRef',
      'Type',
      'CustomerName',
      'CustomerEmail',
      'Phone',
      'Title',
      'Origin',
      'Destination',
      'CheckIn',
      'Travelers',
      'TotalAmount',
      'Currency',
      'Status',
      'PaymentStatus',
      'PaymentMethod',
      'ReservationPNR',
      'AirlinePNR',
      'TicketNumber',
      'TicketDeliveryStatus',
      'TicketDeliveredAt',
      'ExternalPNR',
    ];
    const escapeCsv = (val: unknown) => {
      const str = String(val ?? '').replace(/"/g, '""');
      return `"${str}"`;
    };
    const rows = bookings.map((b) =>
      [
        b.bookingRef,
        b.bookingType,
        b.customerName,
        b.customerEmail,
        b.customerPhone ?? '',
        b.title,
        b.origin ?? '',
        b.destination,
        b.checkInDate,
        b.travelersCount,
        b.totalAmount,
        b.currency,
        b.status,
        b.paymentStatus,
        b.paymentMethod ?? '',
        b.reservationPnr ?? '',
        b.airlinePnr ?? '',
        b.ticketNumber ?? '',
        b.ticketDeliveryStatus ?? 'pending',
        b.ticketDeliveredAt ?? '',
        b.externalRef ?? '',
      ]
        .map(escapeCsv)
        .join(','),
    );
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mti-bookings-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setNotice(`Exported ${bookings.length} booking records to CSV.`);
  };

  const handleExportPaymentsCsv = () => {
    const header = [
      'BookingRef',
      'Date',
      'CustomerName',
      'CustomerEmail',
      'ServiceType',
      'PaymentMethod',
      'TransactionRef',
      'PaymentStatus',
      'BaseUSD',
      'MarkupUSD',
      'TaxUSD',
      'PromoCode',
      'DiscountUSD',
      'TotalUSD',
      'Currency',
    ];
    const escapeCsv = (val: unknown) => {
      const str = String(val ?? '').replace(/"/g, '""');
      return `"${str}"`;
    };
    const rows = bookings.map((b) =>
      [
        b.bookingRef,
        b.updatedAt || b.createdAt || b.checkInDate,
        b.customerName,
        b.customerEmail,
        b.bookingType,
        b.paymentMethod ?? 'Unassigned',
        extractPaymentTransactionRef(b.notes) || '',
        b.paymentStatus,
        b.baseAmount ?? 0,
        b.markupAmount ?? 0,
        b.taxAmount ?? 0,
        b.promoCode ?? '',
        b.discountAmount ?? 0,
        b.totalAmount ?? 0,
        b.currency || 'USD',
      ]
        .map(escapeCsv)
        .join(','),
    );
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mti-payments-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setNotice(`Exported ${bookings.length} payment ledger entries to CSV.`);
  };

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
      const bkRef = deliveringBooking.bookingRef;
      const wasPaid = deliveringBooking.paymentStatus === 'paid';
      setDeliveringBooking(null);
      await loadAll();
      setNotice(
        wasPaid && deliveryForm.paymentStatus === 'refunded'
          ? `Refund settled for ${bkRef} and automatically credited to traveler's Main Balance.`
          : `Ticket & PNR credentials saved (${[resPnr && `Res PNR: ${resPnr}`, airPnr && `Airline PNR: ${airPnr}`, tktNum && `Ticket: ${tktNum}`].filter(Boolean).join(' · ')}) and delivered for ${bkRef}.`,
      );
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to deliver ticket credentials.'));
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
      const prevBooking = bookings.find((x) => x.id === editingBooking.id) ?? editingBooking;
      const resPnr = (editingBooking.reservationPnr ?? '').trim().toUpperCase();
      const airPnr = (editingBooking.airlinePnr ?? '').trim().toUpperCase();
      const cleanedPax = sanitizeBookingPassengers(editingBooking.passengers);
      const tktNum = formatCombinedPassengerTickets(cleanedPax, editingBooking.ticketNumber ?? '', 400);
      const deliverySts = editingBooking.ticketDeliveryStatus ?? 'pending';
      const deliveredAt =
        deliverySts === 'delivered' || deliverySts === 'issued'
          ? editingBooking.ticketDeliveredAt || new Date().toISOString()
          : editingBooking.ticketDeliveredAt ?? '';
      await persistDeskBookingUpdate(prevBooking, {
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
        travelersCount: Math.max(Number(editingBooking.travelersCount) || 1, cleanedPax.length || 1),
        passengers: cleanedPax,
        baseAmount: Number(editingBooking.baseAmount) || 0,
        markupAmount: Number(editingBooking.markupAmount) || 0,
        taxAmount: Number(editingBooking.taxAmount) || 0,
        discountAmount: Number(editingBooking.discountAmount ?? 0),
        totalAmount: Number(editingBooking.totalAmount) || 0,
        provider: editingBooking.provider,
        externalRef: editingBooking.externalRef || [resPnr, airPnr].filter(Boolean).join(' / '),
        reservationPnr: resPnr,
        airlinePnr: airPnr,
        ticketNumber: tktNum,
        ticketDeliveryStatus: deliverySts,
        ticketDeliveredAt: deliveredAt,
        airlineManageUrl: (editingBooking.airlineManageUrl ?? '').trim(),
        airlineTicketUrl: (editingBooking.airlineTicketUrl ?? '').trim(),
        promoCode: editingBooking.promoCode ?? '',
        paymentMethod: editingBooking.paymentMethod ?? '',
        addonsSummary: editingBooking.addonsSummary ?? '',
        status: editingBooking.status,
        paymentStatus: editingBooking.paymentStatus,
        notes: editingBooking.notes ?? '',
      });
      const editedRef = editingBooking.bookingRef;
      const refundedToWallet =
        prevBooking.paymentStatus === 'paid' && editingBooking.paymentStatus === 'refunded';
      setEditingBooking(null);
      await loadAll();
      setNotice(
        refundedToWallet
          ? `Booking ${editedRef} refunded and automatically credited to traveler's Main Balance.`
          : `Updated booking ${editedRef}.`,
      );
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to update booking.'));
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
      const payload = {
        code: pkgForm.code,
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
        await updatePackageDoc(pkgForm.id, payload);
      } else {
        await createPackageDoc(payload);
      }
      setShowPkgForm(false);
      await Promise.all([loadAll(), refreshCatalog()]);
      setNotice('Tour/package saved.');
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to save package.'));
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
      setNotice(`Manual ${flightForm.flightScope} flight ${payload.flightNumber} saved.`);
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to save manual flight.'));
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
      setNotice('Promotion saved.');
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
      setNotice('Visa country record updated.');
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to save visa country.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveInquiryModal = async (e: React.FormEvent) => {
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
      setNotice('Lead response & status saved.');
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to update lead.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const check = validateSettingsInput(settingsDraft);
    if (!check.valid) {
      setError(check.errors.join(' '));
      return;
    }
    setSaving(true);
    try {
      await saveGlobalSettings(settingsDraft);
      await syncPoolConfigToServer({
        routingMode: settingsDraft.apiRoutingMode ?? 'priority_cascade',
        autoFailover: settingsDraft.apiAutoFailover !== false,
        preferProvider: settingsDraft.apiPreferProvider ?? 'auto',
        slotOverrides: settingsDraft.apiSlotOverrides ?? [],
      });
      await refreshSettings();
      await loadAll();
      setNotice('Global brand, storefront CMS, Multi-API pool routing & pricing saved.');
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to save settings.'));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveManualGateways = async (
    nextGateways: ManualPaymentGateway[],
    noticeMessage: string,
  ) => {
    setError('');
    setNotice('');
    setSaving(true);
    const updatedDraft: BusinessSettings = {
      ...settingsDraft,
      manualPaymentGateways: nextGateways,
    };
    try {
      await saveGlobalSettings(updatedDraft);
      setSettingsDraft(updatedDraft);
      await refreshSettings();
      setNotice(noticeMessage);
    } catch (err) {
      setError(formatUserFacingError(err, 'Failed to save payment gateways.'));
    } finally {
      setSaving(false);
    }
  };

  const manualGatewaysCount = getEffectiveManualPaymentGateways(settingsDraft).length;

  const tabs: {
    id: AdminTab;
    label: string;
    icon: typeof Activity;
    idleBg: string;
    activeGrad: string;
    iconGrad: string;
  }[] = [
    {
      id: 'overview',
      label: 'Overview',
      icon: Activity,
      idleBg: 'from-indigo-50 via-white to-blue-50 border-indigo-200',
      activeGrad: 'from-[#00026E] via-indigo-700 to-blue-600 border-indigo-500',
      iconGrad: 'from-indigo-600 to-blue-600',
    },
    {
      id: 'bookings',
      label: `Bookings (${bookings.length})`,
      icon: Briefcase,
      idleBg: 'from-blue-50 via-white to-sky-50 border-blue-200',
      activeGrad: 'from-blue-700 via-blue-600 to-cyan-600 border-blue-500',
      iconGrad: 'from-blue-600 to-cyan-500',
    },
    {
      id: 'payments',
      label: `Payments & Ledger (${bookings.length})`,
      icon: Receipt,
      idleBg: 'from-emerald-50 via-white to-teal-50 border-emerald-200',
      activeGrad: 'from-emerald-700 via-teal-600 to-cyan-600 border-emerald-500',
      iconGrad: 'from-emerald-600 to-teal-500',
    },
    {
      id: 'wallet',
      label: `Wallet & Deposits (${walletTxs.length})`,
      icon: Wallet,
      idleBg: 'from-cyan-50 via-white to-emerald-50 border-cyan-200',
      activeGrad: 'from-cyan-700 via-teal-600 to-emerald-600 border-cyan-500',
      iconGrad: 'from-cyan-600 to-emerald-500',
    },
    {
      id: 'gateways',
      label: `Payment Gateways (${manualGatewaysCount})`,
      icon: CreditCard,
      idleBg: 'from-violet-50 via-white to-pink-50 border-violet-200',
      activeGrad: 'from-indigo-700 via-violet-600 to-fuchsia-600 border-fuchsia-400',
      iconGrad: 'from-violet-600 to-pink-600',
    },
    {
      id: 'flights',
      label: `Flight Inventory (${manualFlights.length})`,
      icon: Plane,
      idleBg: 'from-sky-50 via-white to-indigo-50 border-sky-200',
      activeGrad: 'from-sky-600 via-blue-600 to-indigo-700 border-sky-500',
      iconGrad: 'from-sky-500 to-indigo-600',
    },
    {
      id: 'packages',
      label: `Tours & Packages (${packages.length})`,
      icon: MapIcon,
      idleBg: 'from-amber-50 via-white to-orange-50 border-amber-200',
      activeGrad: 'from-amber-600 via-orange-600 to-rose-600 border-amber-500',
      iconGrad: 'from-amber-500 to-orange-600',
    },
    {
      id: 'promotions',
      label: `Deals & Coupons (${promotions.length})`,
      icon: Tag,
      idleBg: 'from-rose-50 via-white to-pink-50 border-rose-200',
      activeGrad: 'from-rose-600 via-pink-600 to-fuchsia-600 border-rose-500',
      iconGrad: 'from-rose-500 to-pink-600',
    },
    {
      id: 'visa',
      label: `Visa Directory (${visaList.length})`,
      icon: FileCheck2,
      idleBg: 'from-violet-50 via-white to-purple-50 border-violet-200',
      activeGrad: 'from-violet-700 via-purple-600 to-fuchsia-600 border-violet-500',
      iconGrad: 'from-violet-600 to-purple-600',
    },
    {
      id: 'inquiries',
      label: `Leads & Chat (${inquiries.length})`,
      icon: Inbox,
      idleBg: 'from-fuchsia-50 via-white to-rose-50 border-fuchsia-200',
      activeGrad: 'from-fuchsia-700 via-pink-600 to-rose-600 border-fuchsia-500',
      iconGrad: 'from-fuchsia-600 to-rose-500',
    },
    {
      id: 'reviews',
      label: `Reviews (${reviews.length})`,
      icon: Star,
      idleBg: 'from-yellow-50 via-white to-amber-50 border-yellow-200',
      activeGrad: 'from-amber-500 via-orange-500 to-yellow-600 border-amber-400',
      iconGrad: 'from-amber-500 to-yellow-500',
    },
    {
      id: 'users',
      label: pendingAgentCount > 0 ? `Users & Agents (${users.length} · ${pendingAgentCount} Pending)` : `Users & Agents (${users.length})`,
      icon: Users,
      idleBg: 'from-teal-50 via-white to-blue-50 border-teal-200',
      activeGrad: 'from-teal-700 via-cyan-600 to-blue-700 border-teal-500',
      iconGrad: 'from-teal-600 to-blue-600',
    },
    {
      id: 'settings',
      label: 'CMS & Settings',
      icon: Settings,
      idleBg: 'from-indigo-50 via-fuchsia-50/50 to-amber-50 border-fuchsia-200',
      activeGrad: 'from-[#00026E] via-indigo-700 to-fuchsia-700 border-fuchsia-500',
      iconGrad: 'from-[#00026E] to-fuchsia-600',
    },
    {
      id: 'apk',
      label: 'Android APK',
      icon: Smartphone,
      idleBg: 'from-emerald-50 via-cyan-50/60 to-indigo-50 border-emerald-200',
      activeGrad: 'from-emerald-700 via-teal-600 to-indigo-700 border-emerald-400',
      iconGrad: 'from-emerald-600 to-cyan-600',
    },
  ];

  const maxTypeRev = Math.max(
    1,
    metrics.revenueByType.flight,
    metrics.revenueByType.hotel,
    metrics.revenueByType.tour,
    metrics.revenueByType.package,
    metrics.revenueByType.giftcard,
  );

  const newLeadsCount = inquiries.filter((i) => i.status === 'new').length;
  const activeServicesCount = [
    settings.enableFlights !== false,
    settings.enableHotels !== false,
    settings.enableTours !== false,
    settings.enableVisa !== false,
    settings.enableGiftCards !== false,
  ].filter(Boolean).length;

  return (
    <div className="mti-admin-stage min-h-screen py-6">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 space-y-5">
        {/* Top Command Header */}
        <div className="relative overflow-hidden rounded-2xl mti-drawer-header-colorful text-white shadow-lg">
          <div className="mti-colorful-top-ribbon w-full" aria-hidden="true" />
          <div className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <MTILogo light compact brandShortName={settings.brandShortName || 'MTI'} />
              <div className="border-l border-white/25 pl-4">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#FCCD03] block">
                  {settings.companyName || 'Maliha Travels International (MTI)'} · Command Center
                </span>
                <h1 className="text-lg sm:text-2xl font-extrabold mt-0.5">
                  Full-Control Business Admin Panel
                </h1>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={handleSeedStarter}
                className="mti-btn-colorful mti-cta-sheen inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FCCD03] via-amber-300 to-yellow-400 hover:brightness-105 px-4 py-2.5 text-xs font-extrabold text-[#00026E] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 shadow-md"
              >
                {saving ? <InlineSpinner size="xs" tone="navy" /> : <Database className="h-3.5 w-3.5" />}
                <span>{saving ? 'Working...' : 'Seed Starter Catalog'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportBookingsCsv}
                className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 hover:brightness-110 border border-emerald-300/40 px-4 py-2.5 text-xs font-extrabold text-white whitespace-nowrap shrink-0 cursor-pointer shadow-md"
              >
                <Download className="h-3.5 w-3.5" /> Export Bookings CSV
              </button>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-sky-500 via-blue-500 to-indigo-500 hover:brightness-110 border border-sky-300/40 px-4 py-2.5 text-xs font-extrabold text-white whitespace-nowrap shrink-0 cursor-pointer shadow-md"
              >
                {loading ? <InlineSpinner size="xs" tone="gold" /> : <RefreshCw className="h-3.5 w-3.5" />}
                <span>{loading ? 'Syncing...' : 'Refresh'}</span>
              </button>
              <a
                href="/api/app/apk/download"
                download="Maliha-Travels-MTI-v2.5.1.apk"
                onClick={(e) => {
                  if (tab !== 'apk') {
                    e.preventDefault();
                    setTab('apk');
                  }
                }}
                className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-teal-500 via-emerald-500 to-green-500 hover:brightness-110 border border-emerald-300/50 px-4 py-2.5 text-xs font-extrabold text-white whitespace-nowrap shrink-0 cursor-pointer shadow-md"
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>Android APK</span>
              </a>
            </div>
          </div>
        </div>

        {/* Navigation Strip — Clean 4x3 Serial Grid with Colorful Animated Module Buttons */}
        <nav
          aria-label="Admin panel sections"
          className="mti-fare-list-bg rounded-2xl border border-indigo-200/80 p-3 shadow-sm"
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {tabs.map((t, idx) => {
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
                  transition={{ duration: 0.18, delay: Math.min(idx * 0.02, 0.2) }}
                  whileHover={{ y: -2, scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  className={`group mti-btn-colorful mti-option-card w-full flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                    idx >= 12 ? 'lg:col-span-2 justify-center' : ''
                  } ${
                    active
                      ? `mti-cta-sheen bg-gradient-to-r ${t.activeGrad} text-white shadow-md ring-2 ring-[#FCCD03]/80`
                      : `bg-gradient-to-br ${t.idleBg} text-[#00026E] hover:shadow-md`
                  }`}
                >
                  <span
                    className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-110 ${
                      active
                        ? 'bg-white/20 text-[#FCCD03] shadow-inner'
                        : `bg-gradient-to-br ${t.iconGrad} text-white shadow-xs`
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span
                    className={`text-[11px] sm:text-xs font-extrabold leading-tight truncate ${
                      active ? 'text-white' : 'text-[#00026E]'
                    }`}
                  >
                    {t.label}
                  </span>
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
            <button type="button" onClick={() => setNotice('')} className="text-emerald-700 hover:text-emerald-950 cursor-pointer">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs text-rose-800 flex items-center justify-between gap-2">
            <span>{error}</span>
            <button type="button" onClick={() => setError('')} className="text-rose-700 hover:text-rose-950 cursor-pointer">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {loading && bookings.length === 0 && manualFlights.length === 0 && (
          <AviationLoader
            mode="admin"
            title="Loading MTI Operations & Live Inventory Command Center..."
            subtitle="Syncing flight schedules, PNR delivery queues, tours, promotions, and audit logs."
            compact
            showSkeletons={false}
          />
        )}

        {/* TAB 1: OVERVIEW */}
        {tab === 'overview' && (
          <div className="mti-panel-enter space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <button
                type="button"
                onClick={() => setTab('bookings')}
                className="mti-fare-list-bg mti-feature-card mti-stagger-1 text-left rounded-xl border border-slate-200 p-5 cursor-pointer"
              >
                <span className="text-xs font-bold text-slate-400">Gross Bookings</span>
                <p className="text-2xl font-extrabold text-[#00026E] mt-1 tabular-nums">{formatPrice(metrics.totalRevenue)}</p>
                <span className="text-[11px] text-slate-500">{metrics.totalBookings} total orders · Avg {formatPrice(metrics.avgBookingValue)}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPayStatusFilter('paid');
                  setTab('payments');
                }}
                className="mti-fare-list-bg mti-feature-card mti-stagger-2 text-left rounded-xl border border-slate-200 p-5 cursor-pointer"
              >
                <span className="text-xs font-bold text-slate-400">Settled Paid Volume</span>
                <p className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">{formatPrice(paymentSummary.paidRevenue)}</p>
                <span className="text-[11px] text-slate-500">{paymentSummary.paidCount} paid · {paymentSummary.unpaidCount} due ({formatPrice(paymentSummary.unpaidDue)})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setInqStatus('new');
                  setTab('inquiries');
                }}
                className="mti-fare-list-bg mti-feature-card mti-stagger-3 text-left rounded-xl border border-slate-200 p-5 cursor-pointer"
              >
                <span className="text-xs font-bold text-slate-400">Platform Markup &amp; Leads</span>
                <p className="text-2xl font-extrabold text-[#00026E] mt-1 tabular-nums">{formatPrice(metrics.markupRevenue)}</p>
                <span className="text-[11px] text-slate-500">{newLeadsCount} unread leads · {reviews.length} customer reviews</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('settings')}
                className="mti-fare-list-bg mti-feature-card mti-stagger-4 text-left rounded-xl border border-slate-200 p-5 cursor-pointer"
              >
                <span className="text-xs font-bold text-slate-400">Storefront &amp; Users</span>
                <p className="text-2xl font-extrabold text-[#00026E] mt-1 tabular-nums">{metrics.activeUsersCount} Users</p>
                <span className="text-[11px] text-slate-500">
                  {activeServicesCount}/5 services live · {settings.maintenanceMode ? 'Maintenance ON' : 'Storefront Live'}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Revenue by Service Type Bar Chart */}
              <div className="mti-fare-list-bg lg:col-span-7 rounded-xl border border-slate-200 p-5">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h2 className="text-sm font-extrabold text-[#00026E]">Revenue Breakdown by Service</h2>
                  <button
                    type="button"
                    onClick={() => setTab('payments')}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#00026E] hover:underline cursor-pointer"
                  >
                    <span>Open Payments Ledger</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="h-48 flex items-end justify-between gap-4 border-b border-slate-200 pb-2 px-2">
                  {(
                    [
                      ['Flight', metrics.revenueByType.flight],
                      ['Hotel', metrics.revenueByType.hotel],
                      ['Tour', metrics.revenueByType.tour],
                      ['Package', metrics.revenueByType.package],
                      ['Gift Card', metrics.revenueByType.giftcard],
                    ] as const
                  ).map(([label, val]) => {
                    const hPct = Math.max(8, Math.round((val / maxTypeRev) * 100));
                    return (
                      <div key={label} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                        <span className="text-[10px] font-bold text-[#00026E] tabular-nums">{formatPrice(val)}</span>
                        <div className="w-full max-w-[44px] h-full flex items-end">
                          <div className="mti-bar-grow w-full rounded-t-md bg-[#00026E]" style={{ height: `${hPct}%` }} />
                        </div>
                        <span className="text-xs font-bold text-slate-600">{label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Animated APIHiver Unified Aviation & Multi-Key Failover Engine Console */}
              <div className="mti-fare-list-bg lg:col-span-5 rounded-xl border border-slate-200 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="h-9 w-9 rounded-lg bg-[#00026E] text-[#FCCD03] flex items-center justify-center shrink-0">
                      <Cpu className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-sm font-extrabold text-[#00026E] truncate">APIHiver &amp; Multi-Key Pool</h2>
                      <p className="text-[11px] text-slate-500 truncate">
                        Auto-Failover · Sabre · NDC · Global GDS
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={clearingApiCache}
                      onClick={clearApiHiverCache}
                      title="Reset APIHiver lookup cache"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 px-2.5 py-1.5 text-[11px] font-bold text-[#00026E] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className={`h-3 w-3 ${clearingApiCache ? 'animate-spin' : ''}`} />
                      <span>Clear</span>
                    </button>
                    <button
                      type="button"
                      disabled={probingApis}
                      onClick={() => void runApiProbe({ fresh: true })}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#00026E] hover:bg-[#05088f] px-3 py-1.5 text-xs font-extrabold text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 shadow-xs"
                    >
                      {probingApis ? <InlineSpinner size="xs" tone="gold" /> : <Zap className="h-3.5 w-3.5 text-[#FCCD03]" />}
                      <span>{probingApis ? 'Running APIHiver...' : 'Run APIHiver'}</span>
                    </button>
                  </div>
                </div>

                {/* Live Pool Summary Strip (unboxed clean telemetry) */}
                {(() => {
                  const pool = apiReport?.pool ?? apiPoolSummary;
                  const activeApiSlot =
                    pool?.slots.find((s) => s.slotId === pool.activeApiHiverSlotId) ??
                    pool?.slots.find((s) => s.provider === 'apihiver' && s.configured);
                  return (
                    <div className="rounded-lg border border-slate-200/80 bg-[#F5F7FA] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
                      <span className="font-bold text-[#00026E]">
                        {activeApiSlot
                          ? `${activeApiSlot.label} (${activeApiSlot.maskedFingerprint})`
                          : 'APIHiver Key Pool'}
                      </span>
                      <span className="text-slate-600 font-semibold">
                        {pool
                          ? `${pool.healthySlots}/${pool.configuredSlots} Healthy · ${pool.exhaustedSlots} Exhausted · ${pool.totalFailovers} Failovers`
                          : loadingPoolStatus
                            ? 'Syncing pool...'
                            : 'Ready · Bearer Protected'}
                      </span>
                    </div>
                  );
                })()}

                {/* Click-to-Run IATA Presets & Probe Codes */}
                <div className="rounded-lg bg-[#F5F7FA] border border-slate-200/80 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                      Quick Click-to-Run Probes
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {(
                        [
                          ['DAC', 'BG'],
                          ['DXB', 'EK'],
                          ['DOH', 'QR'],
                          ['LHR', 'BA'],
                        ] as const
                      ).map(([apt, air]) => {
                        const activePreset = probeAirportCode === apt && probeAirlineCode === air;
                        return (
                          <button
                            key={`${apt}_${air}`}
                            type="button"
                            disabled={probingApis}
                            onClick={() => void runApiProbe({ airportCode: apt, airlineCode: air, fresh: true })}
                            className={`rounded-md px-2 py-0.5 text-[10px] font-mono font-extrabold border cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                              activePreset
                                ? 'bg-[#00026E] text-[#FCCD03] border-[#00026E]'
                                : 'bg-white text-[#00026E] border-slate-200 hover:border-[#00026E]'
                            }`}
                          >
                            {apt}/{air}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <div className="col-span-5">
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Airport IATA</label>
                      <input
                        type="text"
                        maxLength={3}
                        value={probeAirportCode}
                        onChange={(e) => setProbeAirportCode(e.target.value.toUpperCase())}
                        placeholder="DAC"
                        className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-mono font-bold uppercase text-[#00026E]"
                      />
                    </div>
                    <div className="col-span-5">
                      <label className="block text-[10px] font-bold text-slate-500 mb-0.5">Airline IATA</label>
                      <input
                        type="text"
                        maxLength={3}
                        value={probeAirlineCode}
                        onChange={(e) => setProbeAirlineCode(e.target.value.toUpperCase())}
                        placeholder="BG"
                        className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-mono font-bold uppercase text-[#00026E]"
                      />
                    </div>
                    <div className="col-span-2 pt-4">
                      <button
                        type="button"
                        disabled={probingApis}
                        onClick={() => void runApiProbe({ fresh: true })}
                        className="w-full rounded-md bg-[#FCCD03] hover:bg-[#eec100] py-1.5 text-[11px] font-extrabold text-[#00026E] whitespace-nowrap cursor-pointer"
                      >
                        Go
                      </button>
                    </div>
                  </div>
                </div>

                {/* Animated Execution Pipeline */}
                <div className="grid grid-cols-4 gap-1.5 text-center">
                  {(
                    [
                      [1, 'Key Pool'],
                      [2, 'Airport ICAO'],
                      [3, 'Carrier Spec'],
                      [4, 'Sabre/NDC/GDS'],
                    ] as const
                  ).map(([stepNum, stepLabel]) => {
                    const reached = probeStage >= stepNum;
                    const activeNow = probingApis && probeStage === stepNum;
                    return (
                      <motion.div
                        key={stepNum}
                        animate={{
                          scale: activeNow ? 1.03 : 1,
                          opacity: reached || probingApis ? 1 : 0.72,
                        }}
                        transition={{ duration: 0.2 }}
                        className={`rounded-lg border px-1.5 py-1.5 text-[10px] font-bold transition-colors ${
                          reached
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                            : 'border-slate-200 bg-slate-50 text-slate-500'
                        }`}
                      >
                        <span className="block font-mono font-extrabold">0{stepNum}</span>
                        <span className="block truncate">{stepLabel}</span>
                      </motion.div>
                    );
                  })}
                </div>

                {/* Live APIHiver Status, Latency & Quota Progress */}
                <div className="rounded-lg border border-indigo-100 bg-[#F5F7FA] p-3 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <strong className="text-[#00026E] block truncate">airport-airline-lookup.p.apihiver.com</strong>
                      <span className="text-[11px] text-slate-500">
                        {apiReport?.apihiver.rateLimit?.perSecondLimit
                          ? `Rate: ${apiReport.apihiver.rateLimit.perSecondLimit} req/s · Cache: ${apiReport.apihiver.cacheEntries ?? 0}`
                          : 'Paced Queue · 6h Telemetry Cache'}
                      </span>
                    </div>
                    <span
                      className={`font-mono font-extrabold whitespace-nowrap tabular-nums ${
                        apiReport?.apihiver?.reachable
                          ? 'text-emerald-700'
                          : apiReport?.apihiver?.configured
                            ? 'text-amber-700'
                            : 'text-[#00026E]'
                      }`}
                    >
                      {apiReport?.apihiver
                        ? apiReport.apihiver.reachable
                          ? `LIVE · ${apiReport.apihiver.latencyMs ?? 0}ms`
                          : apiReport.apihiver.configured
                            ? `HTTP ${apiReport.apihiver.status ?? 'ERR'}`
                            : 'Fallback'
                        : 'Click Run'}
                    </span>
                  </div>

                  {typeof apiReport?.apihiver.rateLimit?.quotaLimit === 'number' &&
                    apiReport.apihiver.rateLimit.quotaLimit > 0 && (
                      <div className="space-y-1 pt-1">
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-600 tabular-nums">
                          <span>Active Slot Quota Remaining</span>
                          <span className="text-[#00026E]">
                            {apiReport.apihiver.rateLimit.quotaRemaining ?? 0} / {apiReport.apihiver.rateLimit.quotaLimit}
                          </span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{
                              width: `${Math.max(
                                4,
                                Math.min(
                                  100,
                                  Math.round(
                                    ((apiReport.apihiver.rateLimit.quotaRemaining ?? 0) /
                                      apiReport.apihiver.rateLimit.quotaLimit) *
                                      100,
                                  ),
                                ),
                              )}%`,
                            }}
                            transition={{ duration: 0.45, ease: 'easeOut' }}
                            className="h-full rounded-full bg-[#00026E]"
                          />
                        </div>
                      </div>
                    )}
                </div>

                {/* Live Verified Airport & Airline Payloads */}
                <AnimatePresence mode="wait">
                  {(apiReport?.apihiver.sampleAirport || apiReport?.apihiver.sampleAirline) && (
                    <motion.div
                      key={`${apiReport.checkedAt}_${apiReport.apihiver.sampleAirport?.iata || ''}`}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.22 }}
                      className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]"
                    >
                      {apiReport.apihiver.sampleAirport && (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5 space-y-0.5 tabular-nums">
                          <p className="text-[10px] font-extrabold uppercase text-emerald-800 flex items-center gap-1">
                            <Compass className="h-3 w-3" /> {apiReport.apihiver.sampleAirport.iata} / {apiReport.apihiver.sampleAirport.icao || 'ICAO'}
                          </p>
                          <p className="font-bold text-[#00026E] truncate">{apiReport.apihiver.sampleAirport.name}</p>
                          <p className="text-[10px] text-slate-600 truncate">
                            {apiReport.apihiver.sampleAirport.city}, {apiReport.apihiver.sampleAirport.country}
                          </p>
                          {typeof apiReport.apihiver.sampleAirport.lat === 'number' &&
                            typeof apiReport.apihiver.sampleAirport.lon === 'number' && (
                              <p className="text-[10px] font-mono text-slate-500">
                                {apiReport.apihiver.sampleAirport.lat.toFixed(2)}, {apiReport.apihiver.sampleAirport.lon.toFixed(2)}
                                {typeof apiReport.apihiver.sampleAirport.elevationFt === 'number'
                                  ? ` · ${apiReport.apihiver.sampleAirport.elevationFt}ft`
                                  : ''}
                              </p>
                            )}
                        </div>
                      )}
                      {apiReport.apihiver.sampleAirline && (
                        <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-2.5 space-y-0.5">
                          <p className="text-[10px] font-extrabold uppercase text-blue-800 flex items-center gap-1">
                            <Plane className="h-3 w-3" /> {apiReport.apihiver.sampleAirline.iata} / {apiReport.apihiver.sampleAirline.icao || 'ICAO'}
                          </p>
                          <p className="font-bold text-[#00026E] truncate">{apiReport.apihiver.sampleAirline.name}</p>
                          <p className="text-[10px] font-mono text-slate-600 truncate">
                            Callsign: {apiReport.apihiver.sampleAirline.callsign || 'N/A'}
                          </p>
                          <p className="text-[10px] text-slate-500 truncate">
                            {apiReport.apihiver.sampleAirline.country || 'International'} · {apiReport.apihiver.sampleAirline.active ? 'Active' : 'Inactive'}
                          </p>
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Active Sabre GDS, NDC Direct & Global GDS + Checkout Gateways Summary */}
                <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                  {(
                    apiReport?.apihiver.channels ?? [
                      { channelKey: 'sabre', name: 'Sabre GDS', protocol: 'Red 360', status: 'active' },
                      { channelKey: 'ndc', name: 'NDC Direct', protocol: 'NDC 21.3', status: 'active' },
                      { channelKey: 'gds', name: 'Global GDS', protocol: 'BSP Net', status: 'active' },
                    ]
                  ).map((ch) => (
                    <div
                      key={ch.channelKey}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 flex flex-col justify-between"
                    >
                      <span className="font-extrabold text-[#00026E] truncate flex items-center gap-1">
                        {ch.channelKey === 'sabre' ? (
                          <Radio className="h-3 w-3 text-[#00026E] shrink-0" />
                        ) : ch.channelKey === 'ndc' ? (
                          <Zap className="h-3 w-3 text-emerald-600 shrink-0" />
                        ) : (
                          <Globe className="h-3 w-3 text-blue-700 shrink-0" />
                        )}
                        <span className="truncate">{ch.name}</span>
                      </span>
                      <span className="text-[9px] font-mono text-slate-500 truncate mt-0.5">{ch.protocol}</span>
                    </div>
                  ))}
                </div>

                <div className="rounded-lg bg-blue-50/60 border border-blue-100 p-3 flex flex-wrap justify-between items-center gap-2 text-xs">
                  <div>
                    <strong className="text-[#00026E] block">Multi-Key Failover &amp; Checkout</strong>
                    <span className="text-slate-500 tabular-nums">
                      {(settings.enabledPaymentMethods ?? DEFAULT_BUSINESS_SETTINGS.enabledPaymentMethods ?? []).length} payment channels ·{' '}
                      {(apiReport?.pool ?? apiPoolSummary)?.configuredSlots ?? 0} key slots mapped
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('settings')}
                    className="rounded-md bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-[#00026E] hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Manage Keys &amp; Failover
                  </button>
                </div>
              </div>
            </div>

            {/* Quick-Maintenance Hub — Larger operational options with CMS & Settings cleanly at the bottom */}
            <div className="mti-fare-list-bg rounded-2xl border border-indigo-200/80 p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-extrabold text-[#00026E]">
                    Quick Maintenance &amp; Operations Shortcuts
                  </h2>
                  <p className="text-xs text-slate-500">
                    Jump directly into any inventory editor, pricing rule, booking issuance desk, or CMS panel.
                  </p>
                </div>
                <span className="rounded-lg bg-gradient-to-r from-[#00026E] to-indigo-700 px-3 py-1.5 text-xs font-extrabold text-[#FCCD03]">
                  All 12 Modules Live
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {(
                  [
                    {
                      id: 'flights' as AdminTab,
                      title: 'Manage Flights',
                      meta: `${manualFlights.length} Schedules · Add / Edit`,
                      tone: 'from-sky-50 via-white to-indigo-50 border-sky-200',
                      icon: Plane,
                      iconColor: 'text-sky-700 bg-sky-100',
                    },
                    {
                      id: 'packages' as AdminTab,
                      title: 'Tours & Packages',
                      meta: `${packages.length} Packages · Edit Pricing`,
                      tone: 'from-amber-50 via-white to-rose-50 border-amber-200',
                      icon: MapIcon,
                      iconColor: 'text-amber-700 bg-amber-100',
                    },
                    {
                      id: 'promotions' as AdminTab,
                      title: 'Deals & Coupons',
                      meta: `${promotions.length} Active Offers`,
                      tone: 'from-emerald-50 via-white to-teal-50 border-emerald-200',
                      icon: Tag,
                      iconColor: 'text-emerald-700 bg-emerald-100',
                    },
                    {
                      id: 'visa' as AdminTab,
                      title: 'Visa Directory',
                      meta: `${visaList.length} Countries · Edit Fees`,
                      tone: 'from-violet-50 via-white to-fuchsia-50 border-violet-200',
                      icon: FileCheck2,
                      iconColor: 'text-violet-700 bg-violet-100',
                    },
                    {
                      id: 'bookings' as AdminTab,
                      title: 'Issue PNR & Tickets',
                      meta: `${bookings.length} Orders · Desk Edit`,
                      tone: 'from-indigo-50 via-white to-blue-50 border-indigo-200',
                      icon: Ticket,
                      iconColor: 'text-indigo-700 bg-indigo-100',
                    },
                    {
                      id: 'payments' as AdminTab,
                      title: 'Payments & Ledger',
                      meta: `${paymentSummary.paidCount} Settled · Export`,
                      tone: 'from-teal-50 via-white to-emerald-50 border-teal-200',
                      icon: Receipt,
                      iconColor: 'text-teal-700 bg-teal-100',
                    },
                    {
                      id: 'wallet' as AdminTab,
                      title: 'Wallet & Deposits',
                      meta: `${walletTxs.length} Ledger Entries`,
                      tone: 'from-cyan-50 via-white to-emerald-50 border-cyan-200',
                      icon: Wallet,
                      iconColor: 'text-cyan-700 bg-cyan-100',
                    },
                    {
                      id: 'inquiries' as AdminTab,
                      title: 'Leads & Visa Desk',
                      meta: `${inquiries.length} Leads (${newLeadsCount} New)`,
                      tone: 'from-rose-50 via-white to-orange-50 border-rose-200',
                      icon: Inbox,
                      iconColor: 'text-rose-700 bg-rose-100',
                    },
                    {
                      id: 'reviews' as AdminTab,
                      title: 'Reviews Moderation',
                      meta: `${reviews.length} Customer Reviews`,
                      tone: 'from-yellow-50 via-white to-amber-50 border-yellow-200',
                      icon: Star,
                      iconColor: 'text-amber-700 bg-amber-100',
                    },
                    {
                      id: 'users' as AdminTab,
                      title: 'Users, Staff & RBAC',
                      meta: `${users.length} Accounts · ${staffInvites.length} Invites`,
                      tone: 'from-blue-50 via-white to-cyan-50 border-blue-200',
                      icon: Users,
                      iconColor: 'text-blue-700 bg-blue-100',
                    },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id)}
                      className={`mti-option-card rounded-2xl border bg-gradient-to-br ${item.tone} p-4 sm:p-5 text-left flex items-center gap-3.5 cursor-pointer`}
                    >
                      <span className={`h-11 w-11 rounded-xl ${item.iconColor} flex items-center justify-center shrink-0 shadow-xs`}>
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <strong className="block text-sm font-extrabold text-[#00026E] truncate">{item.title}</strong>
                        <span className="block text-xs font-semibold text-slate-600 truncate mt-0.5">{item.meta}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* CMS & Settings + Audit Log Shortcut placed at the very bottom */}
              <div className="pt-2 border-t border-indigo-100">
                <button
                  type="button"
                  onClick={() => setTab('settings')}
                  className="mti-option-card w-full rounded-xl border border-fuchsia-200 bg-gradient-to-r from-fuchsia-50 via-white to-indigo-50 px-4 py-3 text-left flex items-center justify-between gap-3 cursor-pointer"
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <span className="h-9 w-9 rounded-xl text-fuchsia-700 bg-fuchsia-100 flex items-center justify-center shrink-0">
                      <Sliders className="h-4 w-4" />
                    </span>
                    <span className="min-w-0">
                      <strong className="block text-xs sm:text-sm font-extrabold text-[#00026E] truncate">
                        CMS &amp; Settings · Immutable Audit Logs
                      </strong>
                      <span className="block text-[11px] font-semibold text-slate-600 truncate">
                        Markup {settings.flightMarkupPercent}% · API Pool · System Settings &amp; {auditLogs.length} Audit Logs
                      </span>
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 text-[#00026E] shrink-0" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: BOOKINGS */}
        {tab === 'bookings' && (
          <div className="mti-panel-enter mti-fare-list-bg rounded-2xl border border-indigo-200/80 p-5 space-y-4 shadow-sm">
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
                      <div key={`adm-q-${b.id}`} className="rounded-xl bg-white border border-amber-200 p-3 space-y-2 text-xs">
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
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={bkSearch}
                    onChange={(e) => { setBkSearch(e.target.value); setBkPage(1); }}
                    placeholder="Search INVWE ref, PNR, TrxID, Account..."
                    className="mti-search-box rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-xs w-64"
                  />
                </div>
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Filter booking status"
                  value={bkStatus}
                  onChange={(val) => { setBkStatus(val); setBkPage(1); }}
                  options={[
                    { value: 'all', label: 'All Statuses' },
                    { value: 'payment_processing', label: `Processing Payment Proofs (${processingProofBookings.length})` },
                    { value: 'after_sales', label: `Void / Refund / Reissue (${afterSalesStats.totalRequests})` },
                    { value: 'pending', label: 'Pending' },
                    { value: 'confirmed', label: 'Confirmed' },
                    { value: 'checked_in', label: 'Checked In' },
                    { value: 'completed', label: 'Completed' },
                    { value: 'cancelled', label: 'Cancelled' },
                  ]}
                />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Filter service type"
                  value={bkType}
                  onChange={(val) => { setBkType(val); setBkPage(1); }}
                  options={[
                    { value: 'all', label: 'All Services' },
                    { value: 'flight', label: 'Flight' },
                    { value: 'hotel', label: 'Hotel' },
                    { value: 'tour', label: 'Tour' },
                    { value: 'package', label: 'Package' },
                    { value: 'giftcard', label: 'Gift Card' },
                  ]}
                />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Filter payment status"
                  value={bkPayStatus}
                  onChange={(val) => { setBkPayStatus(val); setBkPage(1); }}
                  options={[
                    { value: 'all', label: 'All Payments' },
                    { value: 'unpaid', label: 'Unpaid' },
                    { value: 'paid', label: 'Paid' },
                    { value: 'refunded', label: 'Refunded' },
                  ]}
                />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Filter ticket delivery"
                  value={bkTicketDelivery}
                  onChange={(val) => { setBkTicketDelivery(val); setBkPage(1); }}
                  options={[
                    { value: 'all', label: 'All Ticket Delivery' },
                    { value: 'pending', label: 'Pending Delivery' },
                    { value: 'issued', label: 'PNR Issued' },
                    { value: 'delivered', label: 'Ticket Delivered' },
                  ]}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ViewModeToggle
                  value={bkViewMode}
                  onChange={setBkViewMode}
                  layoutId="admin_bk_view_mode"
                />
                <button
                  type="button"
                  onClick={() => setShowNewBooking((v) => !v)}
                  className="mti-cta-sheen inline-flex items-center gap-1 rounded-lg bg-[#FCCD03] px-3.5 py-2 text-xs font-extrabold text-[#00026E] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Manual Booking
                </button>
              </div>
            </div>

            {typeof document !== 'undefined' &&
              createPortal(
                <AnimatePresence>
                  {showNewBooking && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.18 }}
                      className="fixed inset-0 z-[80] bg-slate-950/65 backdrop-blur-[3px] flex items-center justify-center p-4 overflow-y-auto"
                      onClick={() => !saving && setShowNewBooking(false)}
                    >
                      <motion.form
                        initial={{ opacity: 0, scale: 0.94, y: 16 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 12 }}
                        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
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
                    const matchedUser = users.find((u) => u.email.trim().toLowerCase() === cleanEmail);
                    const resolvedUid =
                      newBk.targetUserId.trim() ||
                      matchedUser?.uid ||
                      (await findRegisteredUserUidByEmail(cleanEmail)) ||
                      actorUid;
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
                      provider: 'MTI Admin Desk',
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
                      targetUserId: '',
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
                    await loadAll();
                    setNotice(`Manual booking ${ref} saved and synced to My Trips & Payment History.`);
                  } catch (err) {
                    setError(formatUserFacingError(err, 'Failed to create booking.'));
                  } finally {
                    setSaving(false);
                  }
                }}
                className="mti-modal-colorful w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs my-6"
              >
                <div className="sm:col-span-4 flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-indigo-200/70">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 block">Admin Desk Booking Creator</span>
                    <span className="text-base font-extrabold text-[#00026E]">Create Manual Booking (Auto-Links My Trips &amp; Ledger)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <AnimatedSelectField
                      size="sm"
                      ariaLabel="Link booking to user account"
                      value={newBk.targetUserId}
                      dropdownMinWidth={300}
                      align="right"
                      onChange={(uid) => {
                        const picked = users.find((u) => u.uid === uid);
                        setNewBk((prev) => ({
                          ...prev,
                          targetUserId: uid,
                          customerName: picked ? picked.displayName : prev.customerName,
                          customerEmail: picked ? picked.email : prev.customerEmail,
                          customerPhone: picked?.phone || prev.customerPhone,
                        }));
                      }}
                      options={[
                        { value: '', label: `Auto-match Email (${userProfile?.email || 'Admin'})` },
                        ...users.map((u) => ({ value: u.uid, label: `${u.displayName} (${u.email})` })),
                      ]}
                    />
                    <button type="button" onClick={() => setShowNewBooking(false)} className="rounded-xl p-1.5 text-slate-500 hover:bg-indigo-50 cursor-pointer" aria-label="Close manual booking modal">
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <input required placeholder="Customer Name" value={newBk.customerName} onChange={(e) => setNewBk({ ...newBk, customerName: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
                <input required type="email" placeholder="Customer Email" value={newBk.customerEmail} onChange={(e) => setNewBk({ ...newBk, customerEmail: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
                <input placeholder="Phone (+880...)" value={newBk.customerPhone} onChange={(e) => setNewBk({ ...newBk, customerPhone: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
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
                <input required placeholder="Booking Title" value={newBk.title} onChange={(e) => setNewBk({ ...newBk, title: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white sm:col-span-2" />
                <input placeholder="Origin (e.g. DAC)" value={newBk.origin} onChange={(e) => setNewBk({ ...newBk, origin: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
                <input required placeholder="Destination" value={newBk.destination} onChange={(e) => setNewBk({ ...newBk, destination: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
                <FieldDatePicker
                  variant="travel"
                  required
                  ariaLabel="Departure or check-in date"
                  value={newBk.checkInDate}
                  onChange={(iso) => setNewBk({ ...newBk, checkInDate: iso })}
                />
                <input required type="number" min={1} max={20} placeholder="Travelers" value={newBk.travelersCount} onChange={(e) => setNewBk({ ...newBk, travelersCount: Number(e.target.value) })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
                <input required type="number" min={1} placeholder="USD Amount" value={newBk.baseAmount} onChange={(e) => setNewBk({ ...newBk, baseAmount: Number(e.target.value) })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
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
                <input placeholder="Reservation PNR (optional)" value={newBk.reservationPnr} onChange={(e) => setNewBk({ ...newBk, reservationPnr: e.target.value.toUpperCase() })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white font-mono uppercase" />
                <input placeholder="Airline PNR (optional)" value={newBk.airlinePnr} onChange={(e) => setNewBk({ ...newBk, airlinePnr: e.target.value.toUpperCase() })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white font-mono uppercase" />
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
                  className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white font-mono"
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
                <input placeholder="Internal Notes / TrxID" value={newBk.notes} onChange={(e) => setNewBk({ ...newBk, notes: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white sm:col-span-4" />
                <div className="sm:col-span-4 flex justify-end gap-2 pt-2 border-t border-indigo-200/70">
                  <button type="button" onClick={() => setShowNewBooking(false)} className="rounded-xl border border-slate-300 px-4 py-2 cursor-pointer bg-white font-semibold hover:bg-slate-50">Cancel</button>
                  <button type="submit" disabled={saving} className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00026E] via-indigo-800 to-blue-700 text-white font-bold px-5 py-2 cursor-pointer disabled:opacity-60">
                    {saving && <InlineSpinner size="xs" tone="gold" />}
                    <span>{saving ? 'Saving...' : 'Save Booking'}</span>
                  </button>
                </div>
              </motion.form>
              </motion.div>
                  )}
                </AnimatePresence>,
                document.body,
              )}

            <AnimatePresence mode="wait">
            {bkViewMode === 'table' ? (
            <motion.div
              key="admin-bookings-table"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="overflow-x-auto"
            >
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F5F7FA] text-slate-500">
                  <tr>
                    <th className="p-2.5">Ref / PNR &amp; E-Ticket</th>
                    <th className="p-2.5">Account ID &amp; Owner</th>
                    <th className="p-2.5">Service, Route &amp; Details</th>
                    <th className="p-2.5">Amount</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5">Payment</th>
                    <th className="p-2.5 text-right">Actions &amp; Delivery</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedBookings.items.map((b) => {
                    const deliveryState = b.ticketDeliveryStatus ?? 'pending';
                    const afterSalesMeta = getTicketServiceSummaryMeta(b);
                    const ticketProcessing = isBookingTicketProcessing(b);
                    const refundAllowed = canAdminRefundBooking(b);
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
                        {!b.reservationPnr && !b.airlinePnr && b.externalRef && (
                          <span className="block text-[10px] font-mono text-emerald-700">PNR: {b.externalRef}</span>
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
                          {deliveryState === 'delivered' ? 'Ticket Delivered' : deliveryState === 'issued' ? 'PNR Issued' : 'Ticket Pending'}
                        </span>
                        {(verifyMeta.isProcessing || verifyMeta.isRejected) && (
                          <span className={`inline-block ml-1 mt-1 px-1.5 py-0.5 rounded border text-[9px] font-extrabold uppercase ${verifyMeta.badgeClass}`}>
                            {verifyMeta.label}
                          </span>
                        )}
                        {ticketProcessing && (
                          <span className="inline-flex items-center gap-1 ml-1 mt-1 px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 border border-sky-200 text-[9px] font-extrabold uppercase">
                            <span className="mti-processing-dot" aria-hidden="true" />
                            Processing Ticket
                          </span>
                        )}
                        {(b.airlineManageUrl || b.airlineTicketUrl) && (
                          <span className="inline-block ml-1 mt-1 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[9px] font-extrabold uppercase">
                            Carrier Links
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
                      <td className="p-2.5 align-top max-w-[235px]">
                        <AccountIdentityBadge
                          userId={b.userId}
                          usersByUid={usersByUid}
                          fallbackName={b.customerName}
                          fallbackEmail={b.customerEmail}
                          fallbackPhone={b.customerPhone}
                          compact
                        />
                      </td>
                      <td className="p-2.5 align-top max-w-xs">
                        <p className="font-semibold text-[#00026E]">{b.title}</p>
                        {b.subtitle && <p className="text-[11px] text-slate-600 mt-0.5">{b.subtitle}</p>}
                        <p className="text-[10px] text-slate-500 uppercase mt-0.5">
                          {b.bookingType} · {b.origin ? `${b.origin} → ` : ''}{b.destination} · {b.checkInDate}{b.checkOutDate ? ` → ${b.checkOutDate}` : ''} · {b.travelersCount} Pax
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
                      <td className="p-2.5 align-top">
                        <AnimatedSelectField
                          size="sm"
                          ariaLabel={`Status for ${b.bookingRef}`}
                          value={b.status}
                          onChange={(val) =>
                            void persistDeskBookingUpdate(b, { status: val as BookingStatus })
                              .then(loadAll)
                              .catch((err) => setError(formatUserFacingError(err, 'Failed to update booking status.')))
                          }
                          options={[
                            { value: 'pending', label: 'pending' },
                            { value: 'confirmed', label: 'confirmed' },
                            { value: 'checked_in', label: 'checked_in' },
                            { value: 'completed', label: 'completed' },
                            { value: 'cancelled', label: 'cancelled' },
                          ]}
                        />
                      </td>
                      <td className="p-2.5 align-top space-y-1.5">
                        <AnimatedSelectField
                          size="sm"
                          ariaLabel={`Payment status for ${b.bookingRef}`}
                          value={b.paymentStatus}
                          onChange={(val) =>
                            void persistDeskBookingUpdate(b, { paymentStatus: val as Booking['paymentStatus'] })
                              .then(() => {
                                if (val === 'refunded' && b.paymentStatus === 'paid') {
                                  setNotice(
                                    `Refund settled for ${b.bookingRef} and credited automatically to traveler's Main Balance.`,
                                  );
                                }
                                return loadAll();
                              })
                              .catch((err) => setError(formatUserFacingError(err, 'Failed to update payment status.')))
                          }
                          options={[
                            { value: 'unpaid', label: 'unpaid' },
                            { value: 'paid', label: 'paid' },
                            {
                              value: 'refunded',
                              label: 'refunded',
                              disabled: b.paymentStatus !== 'refunded' && !refundAllowed,
                              disabledReason: 'Requires Paid + Ticket # & PNR',
                            },
                          ]}
                        />
                        <div className="flex items-center gap-1.5">
                          <PaymentLogo id={resolvePaymentBrandKey(b.paymentMethod)} size="sm" />
                        </div>
                        {b.paymentMethod && (
                          <span className="block text-[10px] font-semibold text-slate-600 max-w-[140px] truncate" title={b.paymentMethod}>
                            {b.paymentMethod}
                          </span>
                        )}
                        {trxText && (
                          <span className="block text-[10px] font-mono text-indigo-700 font-bold">
                            TrxID: {trxText}
                          </span>
                        )}
                        {b.promoCode && (
                          <span className="inline-block rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-900 uppercase">
                            Promo: {b.promoCode}
                          </span>
                        )}
                      </td>
                      <td className="p-2.5 text-right space-x-2 whitespace-nowrap align-top">
                        {(b.paymentSlipDataUrl || b.paymentTrxId) && (
                          <button
                            type="button"
                            onClick={() => setInspectingBookingSlip(b)}
                            className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-bold text-[#00026E] cursor-pointer inline-flex items-center gap-1"
                          >
                            <Eye className="h-3 w-3" /> Slip
                          </button>
                        )}
                        {verifyMeta.isProcessing ? (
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
                        ) : b.paymentStatus === 'unpaid' && (
                          <button
                            type="button"
                            onClick={() =>
                              void persistDeskBookingUpdate(b, { status: 'confirmed', paymentStatus: 'paid' })
                                .then(loadAll)
                                .catch((err) => setError(formatUserFacingError(err, 'Failed to approve booking.')))
                            }
                            className="text-emerald-700 font-bold hover:underline cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openDeliveryModal(b)}
                          className="rounded-md bg-[#00026E] hover:bg-[#0B1D8F] text-white px-2.5 py-1 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                          title="Enter Reservation PNR, Airline PNR & Ticket Number and Deliver"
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
                          title="Analyze & Process Void / Refund / Reissue"
                        >
                          <RotateCcw className="h-3 w-3" /> {afterSalesMeta ? 'Review Service' : 'Void / Refund / Reissue'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingBooking({ ...b, passengers: buildNormalizedPassengerTicketRows(b) })}
                          className="text-blue-700 font-bold hover:underline cursor-pointer inline-flex items-center gap-0.5"
                          title="Edit Booking"
                        >
                          <Edit3 className="h-3.5 w-3.5" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setTicketBooking(b)}
                          className="text-slate-700 font-bold hover:underline cursor-pointer inline-flex items-center gap-0.5"
                          title="Print E-Ticket"
                        >
                          <Printer className="h-3.5 w-3.5" /> Ticket
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void downloadETicketPdf(b, settings, {
                              withPrice: true,
                              forceShowUnmasked: true,
                              displayCurrency: currency,
                              exchangeRateBdt: settings.exchangeRateBdt || 120,
                            })
                          }
                          className="rounded bg-[#FCCD03]/30 hover:bg-[#FCCD03]/55 px-2 py-0.5 text-[10px] font-bold text-[#00026E] cursor-pointer"
                          title="Download PDF With Price"
                        >
                          PDF Price
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void downloadETicketPdf(b, settings, {
                              withPrice: false,
                              forceShowUnmasked: true,
                              displayCurrency: currency,
                              exchangeRateBdt: settings.exchangeRateBdt || 120,
                            })
                          }
                          className="rounded border border-slate-200 hover:bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-600 cursor-pointer"
                          title="Download PDF Without Price"
                        >
                          PDF No-Price
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() =>
                              void deleteBookingAdmin(b.id)
                                .then(loadAll)
                                .catch((err) => setError(formatUserFacingError(err, 'Failed to delete booking.')))
                            }
                            className="text-rose-600 cursor-pointer"
                            aria-label="Delete booking"
                          >
                            <Trash2 className="h-3.5 w-3.5 inline" />
                          </button>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </motion.div>
            ) : (
            <motion.div
              key="admin-bookings-grid"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
            >
              {pagedBookings.items.map((b, idx) => {
                const deliveryState = b.ticketDeliveryStatus ?? 'pending';
                const afterSalesMeta = getTicketServiceSummaryMeta(b);
                const ticketProcessing = isBookingTicketProcessing(b);
                const refundAllowed = canAdminRefundBooking(b);
                const verifyMeta = getPaymentVerificationStatusMeta(b);
                const trxText = b.paymentTrxId || extractPaymentTransactionRef(b.notes);
                const isBusyVerify = verifyingBookingId === b.id;
                return (
                  <motion.div
                    key={b.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18, delay: Math.min(idx * 0.03, 0.22) }}
                    className="mti-fare-list-bg mti-card-interactive rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3 text-xs"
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
                              {deliveryState === 'delivered' ? 'Ticket Delivered' : deliveryState === 'issued' ? 'PNR Issued' : 'Ticket Pending'}
                            </span>
                            {(verifyMeta.isProcessing || verifyMeta.isRejected) && (
                              <span className={`px-1.5 py-0.5 rounded border text-[9px] font-extrabold uppercase ${verifyMeta.badgeClass}`}>
                                {verifyMeta.label}
                              </span>
                            )}
                            {ticketProcessing && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-100 text-sky-900 border border-sky-200 text-[9px] font-extrabold uppercase">
                                <span className="mti-processing-dot" aria-hidden="true" />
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
                          {(b.ticketServiceFee ?? 0) > 0 && (
                            <span className="block text-[10px] font-bold text-amber-700">
                              Fee: {formatPrice(b.ticketServiceFee ?? 0, b.currency)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div>
                        <p className="font-bold text-[#00026E] truncate">{b.title}</p>
                        <p className="text-[11px] text-slate-500 uppercase mt-0.5">
                          {b.bookingType} · {b.origin ? `${b.origin} → ` : ''}{b.destination} · {b.checkInDate} · {b.travelersCount} Pax
                        </p>
                      </div>

                      <div className="space-y-1.5">
                        <AccountIdentityBadge
                          userId={b.userId}
                          usersByUid={usersByUid}
                          fallbackName={b.customerName}
                          fallbackEmail={b.customerEmail}
                          fallbackPhone={b.customerPhone}
                          compact
                        />
                        {(b.reservationPnr || b.airlinePnr || b.ticketNumber || b.externalRef) && (
                          <div className="rounded-lg bg-[#F5F7FA] px-2.5 py-1.5 flex flex-wrap gap-1.5 font-mono text-[10px] font-bold">
                            {b.reservationPnr && <span className="text-indigo-700">Res: {b.reservationPnr}</span>}
                            {b.airlinePnr && <span className="text-blue-700">Air: {b.airlinePnr}</span>}
                            {b.ticketNumber && <span className="text-emerald-700">TKT: {b.ticketNumber}</span>}
                            {!b.reservationPnr && !b.airlinePnr && b.externalRef && <span className="text-emerald-700">PNR: {b.externalRef}</span>}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <AnimatedSelectField
                          size="sm"
                          ariaLabel={`Grid status for ${b.bookingRef}`}
                          value={b.status}
                          onChange={(val) =>
                            void persistDeskBookingUpdate(b, { status: val as BookingStatus })
                              .then(loadAll)
                              .catch((err) => setError(formatUserFacingError(err, 'Failed to update booking status.')))
                          }
                          options={[
                            { value: 'pending', label: 'pending' },
                            { value: 'confirmed', label: 'confirmed' },
                            { value: 'checked_in', label: 'checked_in' },
                            { value: 'completed', label: 'completed' },
                            { value: 'cancelled', label: 'cancelled' },
                          ]}
                        />
                        <AnimatedSelectField
                          size="sm"
                          ariaLabel={`Grid payment for ${b.bookingRef}`}
                          value={b.paymentStatus}
                          onChange={(val) =>
                            void persistDeskBookingUpdate(b, { paymentStatus: val as Booking['paymentStatus'] })
                              .then(() => {
                                if (val === 'refunded' && b.paymentStatus === 'paid') {
                                  setNotice(
                                    `Refund settled for ${b.bookingRef} and credited automatically to traveler's Main Balance.`,
                                  );
                                }
                                return loadAll();
                              })
                              .catch((err) => setError(formatUserFacingError(err, 'Failed to update payment status.')))
                          }
                          options={[
                            { value: 'unpaid', label: 'unpaid' },
                            { value: 'paid', label: 'paid' },
                            {
                              value: 'refunded',
                              label: 'refunded',
                              disabled: b.paymentStatus !== 'refunded' && !refundAllowed,
                              disabledReason: 'Requires Paid + Ticket # & PNR',
                            },
                          ]}
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <PaymentLogo id={resolvePaymentBrandKey(b.paymentMethod)} size="sm" />
                          <span className="text-[11px] font-semibold text-slate-600 truncate">{b.paymentMethod || 'Pending'}</span>
                        </div>
                        {trxText && (
                          <span className="font-mono text-[10px] font-bold text-indigo-700 shrink-0">
                            TrxID: {trxText}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 flex flex-wrap gap-1.5">
                      {(b.paymentSlipDataUrl || b.paymentTrxId) && (
                        <button
                          type="button"
                          onClick={() => setInspectingBookingSlip(b)}
                          className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-bold text-[#00026E] cursor-pointer inline-flex items-center gap-1"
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
                            className="rounded-md bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[10px] font-bold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3 w-3" /> Confirm Pay
                          </button>
                          <button
                            type="button"
                            disabled={isBusyVerify}
                            onClick={() => void handleVerifyBookingProof(b, 'reject')}
                            className="rounded-md bg-rose-600 hover:bg-rose-700 text-white px-2 py-1 text-[10px] font-bold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <XCircle className="h-3 w-3" /> Reject
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => openDeliveryModal(b)}
                        className="rounded-md bg-[#00026E] hover:bg-[#0B1D8F] text-white px-2.5 py-1 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1"
                      >
                        <Send className="h-3 w-3" /> {b.ticketNumber || b.reservationPnr ? 'Update PNR' : 'Deliver'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAfterSalesBooking(b)}
                        className={`rounded-md px-2 py-1 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                          afterSalesMeta
                            ? 'bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300'
                            : 'border border-indigo-200 text-[#00026E] hover:bg-indigo-50'
                        }`}
                      >
                        <RotateCcw className="h-3 w-3" /> {afterSalesMeta ? 'Review' : 'Void/Refund'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingBooking({ ...b, passengers: buildNormalizedPassengerTicketRows(b) })}
                        className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-bold text-blue-700 hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1"
                      >
                        <Edit3 className="h-3 w-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setTicketBooking(b)}
                        className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1"
                      >
                        <Printer className="h-3 w-3" /> Ticket
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void downloadETicketPdf(b, settings, {
                            withPrice: true,
                            forceShowUnmasked: true,
                            displayCurrency: currency,
                            exchangeRateBdt: settings.exchangeRateBdt || 120,
                          })
                        }
                        className="rounded bg-[#FCCD03]/30 hover:bg-[#FCCD03]/55 px-2 py-1 text-[10px] font-bold text-[#00026E] cursor-pointer"
                      >
                        PDF Price
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            void deleteBookingAdmin(b.id)
                              .then(loadAll)
                              .catch((err) => setError(formatUserFacingError(err, 'Failed to delete booking.')))
                          }
                          className="ml-auto rounded border border-rose-200 px-2 py-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                          aria-label="Delete booking"
                        >
                          <Trash2 className="h-3.5 w-3.5 inline" />
                        </button>
                      )}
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

        {/* TAB 2C: PAYMENTS, TRANSACTIONS LEDGER & GATEWAY RECONCILIATION */}
        {tab === 'payments' && (
          <div className="mti-panel-enter space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <button
                type="button"
                onClick={() => { setPayStatusFilter('paid'); setPayPage(1); }}
                className={`mti-fare-list-bg mti-feature-card mti-stagger-1 text-left rounded-xl border p-5 cursor-pointer ${
                  payStatusFilter === 'paid' ? 'border-[#00026E] ring-2 ring-[#00026E]/10' : 'border-blue-200/75'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-400">Settled Revenue</span>
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                </div>
                <p className="text-2xl font-extrabold text-emerald-700 mt-1 tabular-nums">{formatPrice(paymentSummary.paidRevenue)}</p>
                <span className="text-[11px] text-slate-500">{paymentSummary.paidCount} paid settlements</span>
              </button>
              <button
                type="button"
                onClick={() => { setPayStatusFilter('unpaid'); setPayPage(1); }}
                className={`mti-fare-list-bg mti-feature-card mti-stagger-2 text-left rounded-xl border p-5 cursor-pointer ${
                  payStatusFilter === 'unpaid' ? 'border-[#00026E] ring-2 ring-[#00026E]/10' : 'border-blue-200/75'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-400">Pending Receivables</span>
                  <Wallet className="h-4 w-4 text-amber-600" />
                </div>
                <p className="text-2xl font-extrabold text-amber-700 mt-1 tabular-nums">{formatPrice(paymentSummary.unpaidDue)}</p>
                <span className="text-[11px] text-slate-500">{paymentSummary.unpaidCount} awaiting payment</span>
              </button>
              <button
                type="button"
                onClick={() => { setPayStatusFilter('refunded'); setPayPage(1); }}
                className={`mti-fare-list-bg mti-feature-card mti-stagger-3 text-left rounded-xl border p-5 cursor-pointer ${
                  payStatusFilter === 'refunded' ? 'border-[#00026E] ring-2 ring-[#00026E]/10' : 'border-blue-200/75'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-400">Refunded Volume</span>
                  <RotateCcw className="h-4 w-4 text-rose-600" />
                </div>
                <p className="text-2xl font-extrabold text-rose-700 mt-1 tabular-nums">{formatPrice(paymentSummary.refundedAmount)}</p>
                <span className="text-[11px] text-slate-500">{paymentSummary.refundedCount} refunded orders</span>
              </button>
              <button
                type="button"
                onClick={() => { setPayStatusFilter('all'); setPayPage(1); }}
                className={`mti-fare-list-bg mti-feature-card mti-stagger-4 text-left rounded-xl border p-5 cursor-pointer ${
                  payStatusFilter === 'all' ? 'border-[#00026E] ring-2 ring-[#00026E]/10' : 'border-blue-200/75'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-400">Promo Savings Granted</span>
                  <Tag className="h-4 w-4 text-[#00026E]" />
                </div>
                <p className="text-2xl font-extrabold text-[#00026E] mt-1 tabular-nums">{formatPrice(paymentSummary.totalDiscountsSaved)}</p>
                <span className="text-[11px] text-slate-500">{paymentSummary.totalTransactions} total ledger records</span>
              </button>
            </div>

            {/* Channel Analytics & Quick Gateway Control */}
            <div className="mti-fare-list-bg rounded-xl border border-blue-200/75 p-5 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-extrabold text-[#00026E]">Payment Channel Performance &amp; Gateway Controls</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Real-time settlement distribution across Cards, bKash, Nagad, Bank/NPSB, and 0% EMI.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleExportPaymentsCsv}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-[#00026E] cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" /> Export Payments CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('settings')}
                    className="mti-cta-sheen inline-flex items-center gap-1.5 rounded-lg bg-[#00026E] hover:bg-[#0B1D8F] px-3.5 py-1.5 text-xs font-extrabold text-white cursor-pointer"
                  >
                    <CreditCard className="h-3.5 w-3.5 text-[#FCCD03]" /> Configure Gateways &amp; Card Networks
                  </button>
                </div>
              </div>

              {paymentSummary.channelBreakdown.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">No payment records recorded yet.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {paymentSummary.channelBreakdown.map((ch) => {
                    const sharePct = paymentSummary.paidRevenue > 0
                      ? Math.min(100, Math.max(8, Math.round((ch.amount / paymentSummary.paidRevenue) * 100)))
                      : 12;
                    return (
                      <div key={ch.channel} className="rounded-xl bg-[#F5F7FA] border border-slate-200 p-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <PaymentLogo id={ch.brandKey} size="sm" />
                            <div className="min-w-0">
                              <strong className="text-xs font-extrabold text-[#00026E] block truncate">{ch.channel}</strong>
                              <span className="text-[10px] text-slate-500">{ch.count} transaction{ch.count === 1 ? '' : 's'}</span>
                            </div>
                          </div>
                          <span className="text-xs font-extrabold text-[#00026E] tabular-nums">{formatPrice(ch.amount)}</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className="mti-step-fill h-full rounded-full bg-gradient-to-r from-[#00026E] to-blue-600"
                            style={{ width: `${sharePct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Searchable Ledger Table */}
            <div className="mti-fare-list-bg rounded-xl border border-blue-200/75 p-5 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="h-4 w-4 text-blue-600 absolute left-3 top-2.5 z-10" />
                    <input
                      type="text"
                      value={paySearch}
                      onChange={(e) => { setPaySearch(e.target.value); setPayPage(1); }}
                      placeholder="Search TrxID, ref, Account ID, name..."
                      className="mti-field-box mti-input-colorful rounded-xl pl-9 pr-3 py-1.5 text-xs w-64"
                    />
                  </div>
                  <AnimatedSelectField
                    size="sm"
                    ariaLabel="Filter payment ledger status"
                    value={payStatusFilter}
                    onChange={(val) => { setPayStatusFilter(val as 'all' | 'paid' | 'unpaid' | 'refunded' | 'processing'); setPayPage(1); }}
                    options={[
                      { value: 'all', label: 'All Payment Statuses' },
                      { value: 'processing', label: `Processing Review (${processingProofBookings.length})` },
                      { value: 'paid', label: 'Paid' },
                      { value: 'unpaid', label: 'Unpaid' },
                      { value: 'refunded', label: 'Refunded' },
                    ]}
                  />
                  <AnimatedSelectField
                    size="sm"
                    ariaLabel="Filter payment channel"
                    value={payChannelFilter}
                    onChange={(val) => { setPayChannelFilter(val); setPayPage(1); }}
                    options={[
                      { value: 'all', label: 'All Channels' },
                      { value: 'card', label: 'Cards (VISA / MC / AMEX / Any Card)' },
                      { value: 'bkash', label: 'bKash' },
                      { value: 'nagad', label: 'Nagad' },
                      { value: 'other_mfs', label: 'Other MFS (Rocket / Upay / Tap)' },
                      { value: 'bank', label: 'Bank / NPSB / Net Banking' },
                      { value: 'emi', label: '0% EMI' },
                    ]}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-[11px] font-semibold text-slate-500">
                    {pagedPayments.totalItems} matching transaction{pagedPayments.totalItems === 1 ? '' : 's'}
                  </span>
                  <ViewModeToggle
                    value={payViewMode}
                    onChange={setPayViewMode}
                    layoutId="admin_pay_view_mode"
                  />
                </div>
              </div>

              <AnimatePresence mode="wait">
              {payViewMode === 'table' ? (
              <motion.div
                key="admin-pay-table"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
                className="overflow-x-auto"
              >
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#F5F7FA] text-slate-500">
                    <tr>
                      <th className="p-2.5">Ref &amp; Date</th>
                      <th className="p-2.5">Account ID &amp; Payer</th>
                      <th className="p-2.5">Gateway &amp; Trx Reference</th>
                      <th className="p-2.5">Fare &amp; Promo</th>
                      <th className="p-2.5">Settlement</th>
                      <th className="p-2.5 text-right">Ledger Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedPayments.items.map((b) => {
                      const brandKey = resolvePaymentBrandKey(b.paymentMethod);
                      const trxRef = b.paymentTrxId || extractPaymentTransactionRef(b.notes);
                      const verifyMeta = getPaymentVerificationStatusMeta(b);
                      const isBusyVerify = verifyingBookingId === b.id;
                      return (
                        <tr key={b.id}>
                          <td className="p-2.5 align-top">
                            <span className="font-mono font-bold text-[#00026E] block">{b.bookingRef}</span>
                            <span className="text-[10px] text-slate-500 block mt-0.5">{b.checkInDate}</span>
                            <span className="text-[10px] uppercase font-bold text-slate-400">{b.bookingType}</span>
                          </td>
                          <td className="p-2.5 align-top max-w-[235px]">
                            <AccountIdentityBadge
                              userId={b.userId}
                              usersByUid={usersByUid}
                              fallbackName={b.customerName}
                              fallbackEmail={b.customerEmail}
                              compact
                            />
                          </td>
                          <td className="p-2.5 align-top">
                            <div className="flex items-center gap-2">
                              <PaymentLogo id={brandKey} size="sm" />
                              <div>
                                <p className="font-bold text-[#00026E]">{b.paymentMethod || 'Pending Selection'}</p>
                                {trxRef && <p className="font-mono text-[10px] font-bold text-indigo-700">TrxID: {trxRef}</p>}
                              </div>
                            </div>
                          </td>
                          <td className="p-2.5 align-top tabular-nums">
                            <p className="font-extrabold text-[#00026E]">{formatPrice(b.totalAmount, b.currency)}</p>
                            <p className="text-[10px] text-slate-500">
                              Base {formatPrice(b.baseAmount, b.currency)} · Tax {formatPrice(b.taxAmount, b.currency)}
                            </p>
                            {(b.discountAmount ?? 0) > 0 && (
                              <p className="text-[10px] font-bold text-emerald-700">
                                -{formatPrice(b.discountAmount ?? 0, b.currency)} {b.promoCode ? `(${b.promoCode})` : ''}
                              </p>
                            )}
                          </td>
                          <td className="p-2.5 align-top space-y-1">
                            <span
                              className={`inline-block px-2 py-0.5 rounded font-extrabold uppercase text-[10px] ${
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
                              <span className={`block w-fit px-1.5 py-0.5 rounded border text-[9px] font-extrabold uppercase ${verifyMeta.badgeClass}`}>
                                {verifyMeta.label}
                              </span>
                            )}
                          </td>
                          <td className="p-2.5 text-right space-x-2 whitespace-nowrap align-top">
                            {(b.paymentSlipDataUrl || b.paymentTrxId) && (
                              <button
                                type="button"
                                onClick={() => setInspectingBookingSlip(b)}
                                className="rounded border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-bold text-[#00026E] cursor-pointer inline-flex items-center gap-1"
                              >
                                <Eye className="h-3 w-3" /> Slip
                              </button>
                            )}
                            {verifyMeta.isProcessing ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusyVerify}
                                  onClick={() => void handleVerifyBookingProof(b, 'confirm')}
                                  className="rounded bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                                >
                                  <CheckCircle2 className="h-3 w-3" /> Confirm Pay
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusyVerify}
                                  onClick={() => void handleVerifyBookingProof(b, 'reject')}
                                  className="rounded bg-rose-600 hover:bg-rose-700 text-white px-2 py-1 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                                >
                                  <XCircle className="h-3 w-3" /> Reject
                                </button>
                              </>
                            ) : b.paymentStatus === 'unpaid' && (
                              <button
                                type="button"
                                onClick={() =>
                                  void persistDeskBookingUpdate(b, {
                                    paymentStatus: 'paid',
                                    status: b.status === 'pending' ? 'confirmed' : b.status,
                                  })
                                    .then(() => {
                                      setNotice(`Marked ${b.bookingRef} as Paid & Confirmed.`);
                                      return loadAll();
                                    })
                                    .catch((err) => setError(formatUserFacingError(err, 'Failed to mark booking paid.')))
                                }
                                className="rounded bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                              >
                                Mark Paid
                              </button>
                            )}
                            {b.paymentStatus === 'paid' && (() => {
                              const refundAllowed = canAdminRefundBooking(b);
                              return (
                                <button
                                  type="button"
                                  disabled={!refundAllowed}
                                  title={refundAllowed ? 'Mark booking as Refunded' : 'Refund unlocks once Paid status, Ticket #, and PNR are entered'}
                                  onClick={() => {
                                    if (!refundAllowed) return;
                                    void persistDeskBookingUpdate(b, { paymentStatus: 'refunded' })
                                      .then(() => {
                                        setNotice(`Marked ${b.bookingRef} as Refunded.`);
                                        return loadAll();
                                      })
                                      .catch((err) => setError(formatUserFacingError(err, 'Failed to refund booking.')));
                                  }}
                                  className={`rounded border px-2 py-1 text-[11px] font-bold inline-flex items-center gap-1 ${
                                    refundAllowed
                                      ? 'border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer'
                                      : 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                                  }`}
                                >
                                  {!refundAllowed && <Lock className="h-3 w-3" />}
                                  <span>Refund</span>
                                </button>
                              );
                            })()}
                            <button
                              type="button"
                              onClick={() => setEditingBooking({ ...b })}
                              className="text-blue-700 font-bold hover:underline cursor-pointer inline-flex items-center gap-0.5"
                            >
                              <Edit3 className="h-3.5 w-3.5" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setTicketBooking(b)}
                              className="text-slate-700 font-bold hover:underline cursor-pointer inline-flex items-center gap-0.5"
                            >
                              <Printer className="h-3.5 w-3.5" /> Receipt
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
                key="admin-pay-grid"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16 }}
                className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
              >
                {pagedPayments.items.map((b, idx) => {
                  const brandKey = resolvePaymentBrandKey(b.paymentMethod);
                  const trxRef = b.paymentTrxId || extractPaymentTransactionRef(b.notes);
                  const verifyMeta = getPaymentVerificationStatusMeta(b);
                  const isBusyVerify = verifyingBookingId === b.id;
                  return (
                    <motion.div
                      key={b.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.18, delay: Math.min(idx * 0.03, 0.22) }}
                      className="mti-fare-list-bg mti-card-interactive rounded-2xl border border-slate-200 p-4 flex flex-col justify-between gap-3 text-xs"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                          <div>
                            <span className="font-mono text-sm font-extrabold text-[#00026E] block">{b.bookingRef}</span>
                            <span className="text-[10px] text-slate-500 uppercase font-bold">{b.bookingType} · {b.checkInDate}</span>
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            <span
                              className={`px-2 py-0.5 rounded font-extrabold uppercase text-[10px] ${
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
                              <span className={`px-1.5 py-0.5 rounded border text-[9px] font-extrabold uppercase ${verifyMeta.badgeClass}`}>
                                {verifyMeta.label}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <PaymentLogo id={brandKey} size="sm" />
                            <div className="min-w-0">
                              <p className="font-bold text-[#00026E] truncate">{b.paymentMethod || 'Pending Selection'}</p>
                              {trxRef && <p className="font-mono text-[10px] font-bold text-indigo-700">TrxID: {trxRef}</p>}
                            </div>
                          </div>
                          <div className="text-right tabular-nums shrink-0">
                            <p className="text-sm font-extrabold text-[#00026E]">{formatPrice(b.totalAmount, b.currency)}</p>
                            <p className="text-[10px] text-slate-500">Base {formatPrice(b.baseAmount, b.currency)}</p>
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <AccountIdentityBadge
                            userId={b.userId}
                            usersByUid={usersByUid}
                            fallbackName={b.customerName}
                            fallbackEmail={b.customerEmail}
                            compact
                          />
                          {(b.discountAmount ?? 0) > 0 && (
                            <p className="text-[10px] font-bold text-emerald-700 px-1">
                              Promo Savings: -{formatPrice(b.discountAmount ?? 0, b.currency)} {b.promoCode ? `(${b.promoCode})` : ''}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-slate-100 flex flex-wrap gap-1.5">
                        {(b.paymentSlipDataUrl || b.paymentTrxId) && (
                          <button
                            type="button"
                            onClick={() => setInspectingBookingSlip(b)}
                            className="rounded border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-bold text-[#00026E] cursor-pointer inline-flex items-center gap-1"
                          >
                            <Eye className="h-3 w-3" /> View Slip
                          </button>
                        )}
                        {verifyMeta.isProcessing ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusyVerify}
                              onClick={() => void handleVerifyBookingProof(b, 'confirm')}
                              className="rounded bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[10px] font-bold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Confirm Pay
                            </button>
                            <button
                              type="button"
                              disabled={isBusyVerify}
                              onClick={() => void handleVerifyBookingProof(b, 'reject')}
                              className="rounded bg-rose-600 hover:bg-rose-700 text-white px-2 py-1 text-[10px] font-bold cursor-pointer inline-flex items-center gap-1 disabled:opacity-50"
                            >
                              <XCircle className="h-3 w-3" /> Reject
                            </button>
                          </>
                        ) : b.paymentStatus === 'unpaid' && (
                          <button
                            type="button"
                            onClick={() =>
                              void persistDeskBookingUpdate(b, {
                                paymentStatus: 'paid',
                                status: b.status === 'pending' ? 'confirmed' : b.status,
                              })
                                .then(() => {
                                  setNotice(`Marked ${b.bookingRef} as Paid & Confirmed.`);
                                  return loadAll();
                                })
                                .catch((err) => setError(formatUserFacingError(err, 'Failed to mark booking paid.')))
                            }
                            className="rounded bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-bold cursor-pointer"
                          >
                            Mark Paid
                          </button>
                        )}
                        {b.paymentStatus === 'paid' && (() => {
                          const refundAllowed = canAdminRefundBooking(b);
                          return (
                            <button
                              type="button"
                              disabled={!refundAllowed}
                              title={refundAllowed ? 'Mark booking as Refunded' : 'Refund unlocks once Paid status, Ticket #, and PNR are entered'}
                              onClick={() => {
                                if (!refundAllowed) return;
                                void persistDeskBookingUpdate(b, { paymentStatus: 'refunded' })
                                  .then(() => {
                                    setNotice(`Marked ${b.bookingRef} as Refunded.`);
                                    return loadAll();
                                  })
                                  .catch((err) => setError(formatUserFacingError(err, 'Failed to refund booking.')));
                              }}
                              className={`rounded border px-2 py-1 text-[11px] font-bold inline-flex items-center gap-1 ${
                                refundAllowed
                                  ? 'border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer'
                                  : 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                              }`}
                            >
                              {!refundAllowed && <Lock className="h-3 w-3" />}
                              <span>Refund</span>
                            </button>
                          );
                        })()}
                        <button
                          type="button"
                          onClick={() => setEditingBooking({ ...b })}
                          className="rounded border border-slate-200 px-2 py-1 text-[11px] font-bold text-blue-700 hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1"
                        >
                          <Edit3 className="h-3 w-3" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setTicketBooking(b)}
                          className="rounded border border-slate-200 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1"
                        >
                          <Printer className="h-3 w-3" /> Receipt
                        </button>
                      </div>
                    </motion.div>
                  );
                })}
              </motion.div>
              )}
              </AnimatePresence>

              <div className="flex items-center justify-between text-xs text-slate-500 pt-2">
                <span>Showing page {pagedPayments.currentPage} of {pagedPayments.totalPages} ({pagedPayments.totalItems} total)</span>
                <div className="flex gap-1.5">
                  <button type="button" disabled={pagedPayments.currentPage <= 1} onClick={() => setPayPage((p) => p - 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Prev</button>
                  <button type="button" disabled={pagedPayments.currentPage >= pagedPayments.totalPages} onClick={() => setPayPage((p) => p + 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Next</button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2B: MANUAL FLIGHT INVENTORY (DOMESTIC & INTERNATIONAL, FILTER BY AIRLINE) */}
        {tab === 'flights' && (
          <div className="mti-panel-enter mti-fare-list-bg rounded-2xl border border-indigo-200/80 p-5 space-y-4 shadow-sm">
            <div className="rounded-xl bg-[#F5F7FA] border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-extrabold text-[#00026E]">
                  Multi-City Search: {settings.enableMultiCityFlights !== false ? `Enabled (Max ${settings.multiCityMaxLegs ?? 4} Legs)` : 'Disabled'}
                </span>
                <span className="text-slate-300">|</span>
                <span className="font-bold text-slate-700">
                  GDS RBD Matrix: {settings.enableGdsClassMatrix !== false ? `Active (${settings.gdsDefaultSortOrder === 'cabin_order' ? 'Cabin Order' : 'Lowest Fare First'})` : 'Hidden'}
                </span>
                <span className="text-slate-300">|</span>
                <span className="text-slate-600">
                  Active Schedules: <strong>{manualFlights.filter((f) => f.active).length}</strong> / {manualFlights.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setTab('settings')}
                className="rounded-lg bg-white border border-slate-200 hover:border-[#00026E] px-3 py-1.5 text-[11px] font-bold text-[#00026E] cursor-pointer"
              >
                Configure Multi-City &amp; GDS Settings →
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg bg-[#F5F7FA] p-1 border border-slate-200">
                  {(
                    [
                      ['all', 'All Routes'],
                      ['domestic', 'Domestic'],
                      ['international', 'International'],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setFltScope(val);
                        setFltAirline('all');
                        setFltPage(1);
                      }}
                      className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${
                        fltScope === val ? 'bg-[#00026E] text-white' : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Filter airline"
                  value={fltAirline}
                  onChange={(val) => {
                    setFltAirline(val);
                    setFltPage(1);
                  }}
                  options={[
                    { value: 'all', label: 'All Airlines' },
                    ...airlineOptions.map((air) => ({ value: air, label: air })),
                  ]}
                />

                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Filter cabin class"
                  value={fltCabin}
                  onChange={(val) => {
                    setFltCabin(val);
                    setFltPage(1);
                  }}
                  options={[
                    { value: 'all', label: 'All Cabins' },
                    { value: 'ECO', label: 'Economy (ECO)' },
                    { value: 'PEC', label: 'Premium Economy (PEC)' },
                    { value: 'BUS', label: 'Business (BUS)' },
                    { value: 'FST', label: 'First Class (FST)' },
                  ]}
                />

                <input
                  type="text"
                  value={fltSearch}
                  onChange={(e) => {
                    setFltSearch(e.target.value);
                    setFltPage(1);
                  }}
                  placeholder="Search flight #, route, city..."
                  className="mti-search-box rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <ViewModeToggle
                  value={fltViewMode}
                  onChange={setFltViewMode}
                  layoutId="admin_flt_view_mode"
                />
                <button
                  type="button"
                  onClick={() => setShowIataExplorer((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-bold text-[#00026E] cursor-pointer"
                >
                  <Globe className="h-3.5 w-3.5" />
                  IATA Directory ({IATA_AIRLINES.length} Airlines · {airportCount.toLocaleString()} Airports)
                  {showIataExplorer ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSyncBdDomesticFlights}
                  className="mti-cta-sheen inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#00026E] via-indigo-700 to-cyan-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm hover:brightness-110 disabled:opacity-60 cursor-pointer"
                >
                  <Plane className="h-3.5 w-3.5" />
                  Sync BD Domestic Schedules
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFlightForm({
                      id: '',
                      flightScope: fltScope === 'international' ? 'international' : 'domestic',
                      airline: fltScope === 'international' ? 'Emirates' : 'US-Bangla Airlines',
                      airlineCode: fltScope === 'international' ? 'EK' : 'BS',
                      flightNumber: '',
                      aircraft: fltScope === 'international' ? 'Boeing 777-300ER' : 'Boeing 737-800',
                      origin: 'DAC',
                      originCity: 'Dhaka',
                      originAirport: 'Hazrat Shahjalal International Airport',
                      destination: fltScope === 'international' ? 'DXB' : 'CXB',
                      destinationCity: fltScope === 'international' ? 'Dubai' : "Cox's Bazar",
                      destinationAirport: fltScope === 'international' ? 'Dubai International Airport' : "Cox's Bazar Airport",
                      departureTime: '09:30',
                      arrivalTime: fltScope === 'international' ? '13:00' : '10:35',
                      durationMinutes: fltScope === 'international' ? 330 : 65,
                      stops: 0,
                      cabinClass: 'ECO',
                      basePrice: fltScope === 'international' ? 460 : 42,
                      baggageAllowance: fltScope === 'international' ? '30kg Checked + 7kg Cabin' : '20kg Checked + 7kg Cabin',
                      availableSeats: 30,
                      refundable: true,
                      active: true,
                    });
                    setShowFlightForm(true);
                  }}
                  className="mti-cta-sheen inline-flex items-center gap-1 rounded-lg bg-[#FCCD03] px-3.5 py-2 text-xs font-extrabold text-[#00026E] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Manual Flight
                </button>
              </div>
            </div>

            {showIataExplorer && (
              <div className="mti-dropdown-enter rounded-xl bg-[#F5F7FA] border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-extrabold text-[#00026E]">
                      Global IATA Airlines &amp; Member Airports Reference
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Click any airline or airport below when adding flights to pre-populate official codes, flags, and logos.
                    </p>
                  </div>
                  <div className="relative w-full sm:w-72">
                    <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 z-10" />
                    <input
                      type="text"
                      value={iataExplorerQuery}
                      onChange={(e) => setIataExplorerQuery(e.target.value)}
                      placeholder="Filter airline code (EK), city, country..."
                      className="mti-search-box w-full rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="rounded-lg bg-white border border-slate-200 p-3">
                    <p className="text-[11px] font-extrabold text-[#00026E] uppercase mb-2">
                      IATA Airlines ({searchIataAirlines(iataExplorerQuery, 1000).length})
                    </p>
                    <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                      {searchIataAirlines(iataExplorerQuery, 150).map((al) => (
                        <div key={`${al.code}-${al.icao}-${al.name}`} className="py-1.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <AirlineLogo code={al.code} name={al.name} size="sm" />
                            <div className="min-w-0">
                              <p className="font-bold text-slate-800 truncate">{al.name}</p>
                              <p className="text-[10px] text-slate-500 flex items-center gap-1">
                                <CountryFlag countryCode={al.countryCode} countryName={al.country} size="sm" />
                                <span>{al.country} · ICAO {al.icao}{al.prefix3 ? ` · #${al.prefix3}` : ''}</span>
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setFlightForm((prev) => ({
                                ...prev,
                                airline: al.name,
                                airlineCode: al.code,
                                flightNumber: prev.flightNumber || `${al.code}-`,
                              }));
                              setShowFlightForm(true);
                            }}
                            className="rounded bg-slate-100 hover:bg-[#FCCD03] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#00026E] cursor-pointer shrink-0"
                          >
                            Use {al.code}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-lg bg-white border border-slate-200 p-3">
                    <p className="text-[11px] font-extrabold text-[#00026E] uppercase mb-2">
                      IATA Airports ({searchIataAirportsAndAirlines(iataExplorerQuery, 1000).airports.length})
                    </p>
                    <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
                      {searchIataAirportsAndAirlines(iataExplorerQuery, 150).airports.map((ap) => (
                        <div key={ap.code} className="py-1.5 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <CountryFlag countryCode={ap.countryCode} countryName={ap.country} size="md" />
                            <div className="min-w-0">
                              <p className="font-bold text-slate-800 truncate">{ap.city}, {ap.country}</p>
                              <p className="text-[10px] text-slate-500 truncate">{ap.name}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setFlightForm((prev) => ({
                                  ...prev,
                                  origin: ap.code,
                                  originCity: ap.city,
                                  originAirport: ap.name,
                                  flightScope: ap.countryCode === 'BD' && prev.destinationCity ? prev.flightScope : ap.countryCode === 'BD' ? prev.flightScope : 'international',
                                }));
                                setShowFlightForm(true);
                              }}
                              className="rounded bg-slate-100 hover:bg-[#00026E] hover:text-white px-2 py-0.5 font-mono text-[10px] font-bold text-[#00026E] cursor-pointer"
                            >
                              From {ap.code}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setFlightForm((prev) => ({
                                  ...prev,
                                  destination: ap.code,
                                  destinationCity: ap.city,
                                  destinationAirport: ap.name,
                                  flightScope: prev.origin === 'DAC' && ap.countryCode === 'BD' ? 'domestic' : 'international',
                                }));
                                setShowFlightForm(true);
                              }}
                              className="rounded bg-[#FCCD03]/40 hover:bg-[#FCCD03] px-2 py-0.5 font-mono text-[10px] font-bold text-[#00026E] cursor-pointer"
                            >
                              To {ap.code}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {typeof document !== 'undefined' &&
              createPortal(
                <AnimatePresence>
                  {showFlightForm && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.18 }}
                      className="fixed inset-0 z-[80] bg-slate-950/65 backdrop-blur-[3px] flex items-center justify-center p-4 overflow-y-auto"
                      onClick={() => !saving && setShowFlightForm(false)}
                    >
                      <motion.form
                        initial={{ opacity: 0, scale: 0.94, y: 16 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 12 }}
                        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
                        onClick={(e) => e.stopPropagation()}
                        onSubmit={handleSaveFlight}
                        className="mti-modal-colorful w-full max-w-4xl max-h-[90dvh] overflow-y-auto p-6 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs my-6"
                      >
                <div className="sm:col-span-4 flex items-center justify-between gap-2 pb-3 border-b border-indigo-200/70">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 block">
                      Manual Flight &amp; GDS RBD Editor
                    </span>
                    <h3 className="text-base font-extrabold text-[#00026E]">
                      {flightForm.id ? `Edit Flight ${flightForm.flightNumber}` : 'Add New Manual Flight Schedule'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowFlightForm(false)}
                    className="rounded-xl p-1.5 text-slate-500 hover:bg-indigo-50 cursor-pointer"
                    aria-label="Close flight editor modal"
                  >
                    <X className="h-5 w-5" />
                  </button>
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
                  <label className="block font-semibold text-slate-600 mb-1">IATA Airline (Official Logo &amp; Code)</label>
                  <AirlineCombobox
                    airlineCode={flightForm.airlineCode}
                    airlineName={flightForm.airline}
                    onSelect={(al) =>
                      setFlightForm((prev) => ({
                        ...prev,
                        airline: al.name,
                        airlineCode: al.code,
                        flightNumber: prev.flightNumber || `${al.code}-`,
                      }))
                    }
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Flight Number</label>
                  <input required placeholder="BS-157" value={flightForm.flightNumber} onChange={(e) => setFlightForm({ ...flightForm, flightNumber: e.target.value.toUpperCase() })} className="mti-field-box mti-input-colorful w-full rounded-xl border px-3 py-2.5 bg-white font-mono uppercase" />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Origin IATA Airport</label>
                  <FlightLocationCombobox
                    value={flightForm.origin}
                    excludeCode={flightForm.destination}
                    variant="compact"
                    placeholder="Search origin airport, city, country or airline..."
                    onChange={(code, ap) =>
                      setFlightForm((prev) => {
                        const destAp = findAirportByCode(prev.destination);
                        const bothBd = ap?.countryCode === 'BD' && destAp?.countryCode === 'BD';
                        return {
                          ...prev,
                          origin: code,
                          originCity: ap?.city || prev.originCity,
                          originAirport: ap?.name || prev.originAirport,
                          flightScope: bothBd ? 'domestic' : 'international',
                        };
                      })
                    }
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Destination IATA Airport</label>
                  <FlightLocationCombobox
                    value={flightForm.destination}
                    excludeCode={flightForm.origin}
                    variant="compact"
                    placeholder="Search destination airport, city, country or airline..."
                    onChange={(code, ap) =>
                      setFlightForm((prev) => {
                        const origAp = findAirportByCode(prev.origin);
                        const bothBd = origAp?.countryCode === 'BD' && ap?.countryCode === 'BD';
                        return {
                          ...prev,
                          destination: code,
                          destinationCity: ap?.city || prev.destinationCity,
                          destinationAirport: ap?.name || prev.destinationAirport,
                          flightScope: bothBd ? 'domestic' : 'international',
                        };
                      })
                    }
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Departure Time</label>
                  <input required placeholder="09:30" value={flightForm.departureTime} onChange={(e) => setFlightForm({ ...flightForm, departureTime: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl border px-3 py-2 bg-white font-mono" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Arrival Time</label>
                  <input required placeholder="10:35" value={flightForm.arrivalTime} onChange={(e) => setFlightForm({ ...flightForm, arrivalTime: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl border px-3 py-2 bg-white font-mono" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Duration (mins)</label>
                  <input required type="number" min={20} max={2400} value={flightForm.durationMinutes} onChange={(e) => setFlightForm({ ...flightForm, durationMinutes: Number(e.target.value) })} className="mti-field-box mti-input-colorful w-full rounded-xl border px-3 py-2 bg-white" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Stops</label>
                  <input required type="number" min={0} max={5} value={flightForm.stops} onChange={(e) => setFlightForm({ ...flightForm, stops: Number(e.target.value) })} className="mti-field-box mti-input-colorful w-full rounded-xl border px-3 py-2 bg-white" />
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Cabin Class</label>
                  <AnimatedSelectField
                    size="sm"
                    ariaLabel="Flight cabin class"
                    value={flightForm.cabinClass}
                    onChange={(val) => setFlightForm({ ...flightForm, cabinClass: val })}
                    options={[
                      { value: 'ECO', label: 'Economy (ECO)' },
                      { value: 'PEC', label: 'Premium Economy (PEC)' },
                      { value: 'BUS', label: 'Business (BUS)' },
                      { value: 'FST', label: 'First Class (FST)' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Base Fare (USD)</label>
                  <input required type="number" min={5} step="0.5" value={flightForm.basePrice} onChange={(e) => setFlightForm({ ...flightForm, basePrice: Number(e.target.value) })} className="mti-field-box mti-input-colorful w-full rounded-xl border px-3 py-2 bg-white font-bold text-[#00026E]" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Aircraft Model</label>
                  <input placeholder="Boeing 737-800" value={flightForm.aircraft} onChange={(e) => setFlightForm({ ...flightForm, aircraft: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl border px-3 py-2 bg-white" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Available Seats</label>
                  <input required type="number" min={0} max={600} value={flightForm.availableSeats} onChange={(e) => setFlightForm({ ...flightForm, availableSeats: Number(e.target.value) })} className="mti-field-box mti-input-colorful w-full rounded-xl border px-3 py-2 bg-white" />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Baggage Allowance</label>
                  <input placeholder="20kg Checked + 7kg Cabin" value={flightForm.baggageAllowance} onChange={(e) => setFlightForm({ ...flightForm, baggageAllowance: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl border px-3 py-2 bg-white" />
                </div>
                <div className="sm:col-span-2 flex flex-wrap items-end justify-between gap-3">
                  <div className="flex flex-wrap gap-3 pb-1">
                    <label className="mti-option-card inline-flex items-center gap-2 font-bold rounded-lg bg-white border border-slate-200 px-3 py-1.5 cursor-pointer">
                      <input type="checkbox" checked={flightForm.refundable} onChange={(e) => setFlightForm({ ...flightForm, refundable: e.target.checked })} /> Refundable Fare
                    </label>
                    <label className="mti-option-card inline-flex items-center gap-2 font-bold rounded-lg bg-white border border-slate-200 px-3 py-1.5 cursor-pointer">
                      <input type="checkbox" checked={flightForm.active} onChange={(e) => setFlightForm({ ...flightForm, active: e.target.checked })} /> Live in Search
                    </label>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setShowFlightForm(false)} className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-semibold cursor-pointer hover:bg-slate-50">Cancel</button>
                    <button type="submit" disabled={saving} className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00026E] via-indigo-800 to-blue-700 px-5 py-2 font-bold text-white cursor-pointer disabled:opacity-60">
                      {saving && <InlineSpinner size="xs" tone="gold" />}
                      <span>{saving ? 'Saving...' : 'Save Manual Flight'}</span>
                    </button>
                  </div>
                </div>
                <div className="sm:col-span-4 mti-fare-list-bg rounded-xl border border-indigo-200/70 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#00026E]">
                      Live GDS Booking-Class (RBD) &amp; Multi-City Fare Preview
                    </span>
                    <span className="text-[11px] text-slate-600">
                      Automatically generated for One-Way, Round-Trip &amp; Multi-City search results
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                    {buildGdsClassesForFlight({
                      aircraft: flightForm.aircraft || 'Boeing 737-800',
                      airlineCode: (flightForm.airlineCode || 'BS').toUpperCase(),
                      searchedCabin: flightForm.cabinClass || 'ECO',
                      searchedPrice: Math.max(5, Number(flightForm.basePrice) || 45),
                      searchedSeats: Math.max(1, Number(flightForm.availableSeats) || 36),
                      isDomestic: flightForm.flightScope === 'domestic',
                      isRoundWay: false,
                      refundable: flightForm.refundable,
                      baggage: {
                        carryOn: '7kg Cabin',
                        checked: flightForm.baggageAllowance || '20kg Checked',
                      },
                    })
                      .slice(0, 6)
                      .map((gds) => (
                        <div key={gds.rbd} className="mti-option-card rounded-lg bg-white border border-indigo-200/70 px-2.5 py-1.5 tabular-nums">
                          <div className="flex items-center justify-between font-mono text-[11px] font-extrabold text-[#00026E]">
                            <span>{gds.rbd}{gds.seatsAvailable}</span>
                            <span className="text-[9px] text-slate-500">{gds.cabinCode}</span>
                          </div>
                          <div className="text-[11px] font-bold text-emerald-700 mt-0.5">
                            {formatPrice(gds.totalPrice, 'USD')}
                          </div>
                          <div className="text-[9px] font-mono text-slate-400 truncate">{gds.fareBasis}</div>
                        </div>
                      ))}
                  </div>
                </div>
              </motion.form>
              </motion.div>
                  )}
                </AnimatePresence>,
                document.body,
              )}

            <AnimatePresence mode="wait">
            {fltViewMode === 'table' ? (
            <motion.div
              key="admin-flights-table"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="overflow-x-auto"
            >
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F5F7FA] text-slate-500">
                  <tr>
                    <th className="p-2.5">Flight #</th>
                    <th className="p-2.5">Airline</th>
                    <th className="p-2.5">Scope</th>
                    <th className="p-2.5">Route</th>
                    <th className="p-2.5">Schedule</th>
                    <th className="p-2.5">Cabin &amp; Base</th>
                    <th className="p-2.5">Seats</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedFlights.items.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-6 text-center text-slate-500">
                        No manual flights match the selected airline or route filters.
                      </td>
                    </tr>
                  ) : (
                    pagedFlights.items.map((f) => (
                      <tr key={f.id}>
                        <td className="p-2.5 font-mono font-bold text-[#00026E]">{f.flightNumber}</td>
                        <td className="p-2.5">
                          <div className="flex items-center gap-2">
                            <AirlineLogo code={f.airlineCode} name={f.airline} size="sm" />
                            <div>
                              <p className="font-bold">{f.airline}</p>
                              <p className="text-[11px] text-slate-500">{f.airlineCode} · {f.aircraft || 'Jet'}</p>
                            </div>
                          </div>
                        </td>
                        <td className="p-2.5">
                          <span className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                            f.flightScope === 'domestic'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-blue-100 text-[#00026E]'
                          }`}>
                            {f.flightScope}
                          </span>
                        </td>
                        <td className="p-2.5 font-bold">
                          {f.origin} → {f.destination}
                          <span className="block text-[11px] font-normal text-slate-500">
                            {f.originCity || f.origin} to {f.destinationCity || f.destination}
                          </span>
                        </td>
                        <td className="p-2.5 font-mono">
                          {f.departureTime} → {f.arrivalTime}
                          <span className="block font-sans text-[11px] text-slate-500">
                            {f.durationMinutes}m · {f.stops === 0 ? 'Non-Stop' : `${f.stops} Stop`}
                          </span>
                        </td>
                        <td className="p-2.5">
                          <span className="font-extrabold text-[#00026E] tabular-nums">{formatPrice(f.basePrice, f.currency)}</span>
                          <span className="block text-[11px] text-slate-500">{f.cabinClass}</span>
                        </td>
                        <td className="p-2.5 font-bold tabular-nums">{f.availableSeats}</td>
                        <td className="p-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              void updateManualFlightDoc(f.id, { active: !f.active })
                                .then(() => Promise.all([loadAll(), refreshCatalog()]))
                                .catch((err) => setError(formatUserFacingError(err, 'Failed to toggle flight status.')))
                            }
                            className={`px-2 py-0.5 rounded font-bold cursor-pointer ${f.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}
                          >
                            {f.active ? 'Active' : 'Paused'}
                          </button>
                        </td>
                        <td className="p-2.5 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setFlightForm({
                                id: f.id,
                                flightScope: f.flightScope,
                                airline: f.airline,
                                airlineCode: f.airlineCode,
                                flightNumber: f.flightNumber,
                                aircraft: f.aircraft || '',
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
                                baggageAllowance: f.baggageAllowance || '',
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
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() =>
                                void deleteManualFlightDoc(f.id)
                                  .then(() => Promise.all([loadAll(), refreshCatalog()]))
                                  .catch((err) => setError(formatUserFacingError(err, 'Failed to delete manual flight.')))
                              }
                              className="text-rose-600 cursor-pointer"
                              aria-label="Delete manual flight"
                            >
                              <Trash2 className="h-3.5 w-3.5 inline" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </motion.div>
            ) : (
            <motion.div
              key="admin-flights-grid"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
            >
              {pagedFlights.items.length === 0 ? (
                <div className="col-span-full rounded-xl border border-dashed border-slate-200 p-8 text-center text-xs text-slate-500">
                  No manual flights match the selected airline or route filters.
                </div>
              ) : (
                pagedFlights.items.map((f, idx) => (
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
                          <AirlineLogo code={f.airlineCode} name={f.airline} size="sm" />
                          <div className="min-w-0">
                            <p className="font-bold text-[#00026E] truncate">{f.airline}</p>
                            <p className="font-mono text-[11px] font-bold text-slate-600">{f.flightNumber} · {f.aircraft || 'Jet'}</p>
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] shrink-0 ${
                          f.flightScope === 'domestic'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-blue-100 text-[#00026E]'
                        }`}>
                          {f.flightScope}
                        </span>
                      </div>

                      <div className="rounded-xl bg-[#F5F7FA] p-3 flex items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-extrabold text-[#00026E]">{f.origin} → {f.destination}</p>
                          <p className="text-[11px] text-slate-500">{f.originCity || f.origin} to {f.destinationCity || f.destination}</p>
                        </div>
                        <div className="text-right font-mono">
                          <p className="font-bold text-[#00026E]">{f.departureTime} → {f.arrivalTime}</p>
                          <p className="font-sans text-[10px] text-slate-500">
                            {f.durationMinutes}m · {f.stops === 0 ? 'Non-Stop' : `${f.stops} Stop`}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="text-sm font-extrabold text-[#00026E] tabular-nums">{formatPrice(f.basePrice, f.currency)}</span>
                          <span className="ml-1.5 text-[11px] text-slate-500">{f.cabinClass} · {f.availableSeats} seats</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void updateManualFlightDoc(f.id, { active: !f.active })
                              .then(() => Promise.all([loadAll(), refreshCatalog()]))
                              .catch((err) => setError(formatUserFacingError(err, 'Failed to toggle flight status.')))
                          }
                          className={`px-2 py-0.5 rounded font-bold cursor-pointer ${f.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}
                        >
                          {f.active ? 'Active' : 'Paused'}
                        </button>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setFlightForm({
                            id: f.id,
                            flightScope: f.flightScope,
                            airline: f.airline,
                            airlineCode: f.airlineCode,
                            flightNumber: f.flightNumber,
                            aircraft: f.aircraft || '',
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
                            baggageAllowance: f.baggageAllowance || '',
                            availableSeats: f.availableSeats,
                            refundable: f.refundable,
                            active: f.active,
                          });
                          setShowFlightForm(true);
                        }}
                        className="rounded border border-slate-200 px-2.5 py-1 text-blue-700 font-bold hover:bg-slate-50 cursor-pointer inline-flex items-center gap-1"
                      >
                        <Edit3 className="h-3 w-3" /> Edit Flight
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() =>
                            void deleteManualFlightDoc(f.id)
                              .then(() => Promise.all([loadAll(), refreshCatalog()]))
                              .catch((err) => setError(formatUserFacingError(err, 'Failed to delete manual flight.')))
                          }
                          className="rounded border border-rose-200 px-2 py-1 text-rose-600 hover:bg-rose-50 cursor-pointer"
                          aria-label="Delete manual flight"
                        >
                          <Trash2 className="h-3.5 w-3.5 inline" />
                        </button>
                      )}
                    </div>
                  </motion.div>
                ))
              )}
            </motion.div>
            )}
            </AnimatePresence>

            <div className="flex items-center justify-between text-xs text-slate-500 pt-2">
              <span>Showing page {pagedFlights.currentPage} of {pagedFlights.totalPages} ({pagedFlights.totalItems} total)</span>
              <div className="flex gap-1.5">
                <button type="button" disabled={pagedFlights.currentPage <= 1} onClick={() => setFltPage((p) => p - 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Prev</button>
                <button type="button" disabled={pagedFlights.currentPage >= pagedFlights.totalPages} onClick={() => setFltPage((p) => p + 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Next</button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: TOURS & PACKAGES */}
        {tab === 'packages' && (
          <div className="mti-panel-enter mti-fare-list-bg rounded-2xl border border-indigo-200/80 p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={pkgSearch}
                  onChange={(e) => { setPkgSearch(e.target.value); setPkgPage(1); }}
                  placeholder="Search tours & packages..."
                  className="mti-search-box rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Filter package category"
                  value={pkgCategory}
                  onChange={(val) => { setPkgCategory(val); setPkgPage(1); }}
                  options={[
                    { value: 'all', label: 'All Categories' },
                    { value: 'honeymoon', label: 'Honeymoon' },
                    { value: 'tour_attraction', label: 'Tour Attraction' },
                    { value: 'tour_adventure', label: 'Tour Adventure' },
                    { value: 'tour_dayout', label: 'Tour Day Out' },
                    { value: 'corporate_retreat', label: 'Corporate Retreat' },
                    { value: 'flight_bundle', label: 'Flight Bundle' },
                    { value: 'hotel_stay', label: 'Hotel Stay' },
                  ]}
                />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Filter package visibility"
                  value={pkgStatusFilter}
                  onChange={(val) => { setPkgStatusFilter(val); setPkgPage(1); }}
                  options={[
                    { value: 'all', label: 'All Visibility' },
                    { value: 'active', label: 'Active Only' },
                    { value: 'hidden', label: 'Hidden Only' },
                  ]}
                />
              </div>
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
                className="mti-btn-colorful inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#FCCD03] to-amber-300 px-3.5 py-2 text-xs font-extrabold text-[#00026E] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add Tour / Package
              </button>
            </div>

            {typeof document !== 'undefined' &&
              createPortal(
                <AnimatePresence>
                  {showPkgForm && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.18 }}
                      className="fixed inset-0 z-[80] bg-slate-950/65 backdrop-blur-[3px] flex items-center justify-center p-4 overflow-y-auto"
                      onClick={() => !saving && setShowPkgForm(false)}
                    >
                      <motion.form
                        initial={{ opacity: 0, scale: 0.94, y: 16 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 12 }}
                        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
                        onClick={(e) => e.stopPropagation()}
                        onSubmit={handleSavePackage}
                        className="mti-modal-colorful w-full max-w-3xl max-h-[90dvh] overflow-y-auto p-6 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs my-6"
                      >
                <div className="sm:col-span-3 flex items-center justify-between gap-2 pb-3 border-b border-indigo-200/70">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 block">Tours &amp; Packages Catalog</span>
                    <h3 className="text-base font-extrabold text-[#00026E]">
                      {pkgForm.id ? `Edit Package · ${pkgForm.code}` : 'Create Tour / Holiday Package'}
                    </h3>
                  </div>
                  <button type="button" onClick={() => setShowPkgForm(false)} className="rounded-xl p-1.5 text-slate-500 hover:bg-indigo-50 cursor-pointer" aria-label="Close package editor modal">
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <input required placeholder="Code (e.g. CXB-3D)" value={pkgForm.code} onChange={(e) => setPkgForm({ ...pkgForm, code: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white uppercase font-mono" />
                <input required placeholder="Title" value={pkgForm.title} onChange={(e) => setPkgForm({ ...pkgForm, title: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white sm:col-span-2" />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Package category"
                  value={pkgForm.category}
                  onChange={(val) => setPkgForm({ ...pkgForm, category: val as PackageCategory })}
                  options={[
                    { value: 'honeymoon', label: 'Honeymoon' },
                    { value: 'tour_attraction', label: 'Tour Attraction' },
                    { value: 'tour_adventure', label: 'Tour Adventure' },
                    { value: 'tour_dayout', label: 'Tour Day Out' },
                    { value: 'corporate_retreat', label: 'Corporate Retreat' },
                    { value: 'flight_bundle', label: 'Flight Bundle' },
                    { value: 'hotel_stay', label: 'Hotel Stay' },
                  ]}
                />
                <input placeholder="Origin (e.g. DAC)" value={pkgForm.origin} onChange={(e) => setPkgForm({ ...pkgForm, origin: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
                <input required placeholder="Destination" value={pkgForm.destination} onChange={(e) => setPkgForm({ ...pkgForm, destination: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
                <input required type="number" min={1} placeholder="Duration Days" value={pkgForm.durationDays} onChange={(e) => setPkgForm({ ...pkgForm, durationDays: Number(e.target.value) })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
                <input required type="number" min={0} placeholder="USD Base Price" value={pkgForm.basePrice} onChange={(e) => setPkgForm({ ...pkgForm, basePrice: Number(e.target.value) })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white font-bold text-[#00026E]" />
                <input required type="number" min={0} placeholder="Available Slots" value={pkgForm.availableSlots} onChange={(e) => setPkgForm({ ...pkgForm, availableSlots: Number(e.target.value) })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
                <input placeholder="Timing Info (e.g. 9:00 AM - 6:00 PM)" value={pkgForm.timingInfo} onChange={(e) => setPkgForm({ ...pkgForm, timingInfo: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Preset gallery image"
                  value={PRESET_GALLERY_IMAGES.some((g) => g.url === pkgForm.imageUrl) ? pkgForm.imageUrl : ''}
                  onChange={(val) => {
                    if (val) setPkgForm({ ...pkgForm, imageUrl: val });
                  }}
                  placeholder="Choose Preset Gallery Image..."
                  options={[
                    { value: '', label: 'Choose Preset Gallery Image...' },
                    ...PRESET_GALLERY_IMAGES.map((g) => ({ value: g.url, label: g.label })),
                  ]}
                />
                <input placeholder="Custom Image URL" value={pkgForm.imageUrl} onChange={(e) => setPkgForm({ ...pkgForm, imageUrl: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
                <textarea rows={2} placeholder="Description" value={pkgForm.description} onChange={(e) => setPkgForm({ ...pkgForm, description: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white sm:col-span-3" />
                <input placeholder="Inclusions (comma-separated)" value={pkgForm.inclusions} onChange={(e) => setPkgForm({ ...pkgForm, inclusions: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white sm:col-span-3" />
                <input placeholder="Exclusions (comma-separated)" value={pkgForm.exclusions} onChange={(e) => setPkgForm({ ...pkgForm, exclusions: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white sm:col-span-3" />
                <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-indigo-200/70">
                  <div className="flex flex-wrap gap-3">
                    <label className="mti-option-card inline-flex items-center gap-2 font-bold rounded-lg bg-white border border-slate-200 px-3 py-1.5 cursor-pointer">
                      <input type="checkbox" checked={pkgForm.active} onChange={(e) => setPkgForm({ ...pkgForm, active: e.target.checked })} /> Active on Storefront
                    </label>
                    <label className="mti-option-card inline-flex items-center gap-2 font-bold rounded-lg bg-white border border-slate-200 px-3 py-1.5 cursor-pointer">
                      <input type="checkbox" checked={pkgForm.featured} onChange={(e) => setPkgForm({ ...pkgForm, featured: e.target.checked })} /> Featured Package
                    </label>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setShowPkgForm(false)} className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-semibold cursor-pointer hover:bg-slate-50">Cancel</button>
                    <button type="submit" disabled={saving} className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00026E] via-indigo-800 to-blue-700 px-5 py-2 font-bold text-white cursor-pointer disabled:opacity-60">
                      {saving && <InlineSpinner size="xs" tone="gold" />}
                      <span>{saving ? 'Saving...' : 'Save Tour'}</span>
                    </button>
                  </div>
                </div>
              </motion.form>
              </motion.div>
                  )}
                </AnimatePresence>,
                document.body,
              )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F5F7FA] text-slate-500">
                  <tr>
                    <th className="p-2.5">Code</th>
                    <th className="p-2.5">Tour / Package</th>
                    <th className="p-2.5">Destination</th>
                    <th className="p-2.5">Price</th>
                    <th className="p-2.5">Featured</th>
                    <th className="p-2.5">Active</th>
                    <th className="p-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedPackages.items.map((p) => (
                    <tr key={p.id}>
                      <td className="p-2.5 font-mono font-bold text-[#00026E]">{p.code}</td>
                      <td className="p-2.5">
                        <p className="font-bold">{p.title}</p>
                        <p className="text-[11px] text-slate-500">{p.category} · {p.availableSlots} slots</p>
                      </td>
                      <td className="p-2.5">{p.destination} ({p.durationDays}d)</td>
                      <td className="p-2.5 font-extrabold tabular-nums">{formatPrice(p.basePrice, p.currency)}</td>
                      <td className="p-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            void updatePackageDoc(p.id, { featured: !p.featured })
                              .then(() => Promise.all([loadAll(), refreshCatalog()]))
                              .catch((err) => setError(formatUserFacingError(err, 'Failed to toggle featured state.')))
                          }
                          className={`px-2 py-0.5 rounded font-bold cursor-pointer ${p.featured ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-500'}`}
                        >
                          {p.featured ? 'Featured' : 'Standard'}
                        </button>
                      </td>
                      <td className="p-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            void updatePackageDoc(p.id, { active: !p.active })
                              .then(() => Promise.all([loadAll(), refreshCatalog()]))
                              .catch((err) => setError(formatUserFacingError(err, 'Failed to toggle package visibility.')))
                          }
                          className={`px-2 py-0.5 rounded font-bold cursor-pointer ${p.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}
                        >
                          {p.active ? 'Active' : 'Hidden'}
                        </button>
                      </td>
                      <td className="p-2.5 text-right space-x-2 whitespace-nowrap">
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
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() =>
                              void deletePackageDoc(p.id)
                                .then(() => Promise.all([loadAll(), refreshCatalog()]))
                                .catch((err) => setError(formatUserFacingError(err, 'Failed to delete package.')))
                            }
                            className="text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5 inline" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 pt-2">
              <span>Showing page {pagedPackages.currentPage} of {pagedPackages.totalPages} ({pagedPackages.totalItems} total)</span>
              <div className="flex gap-1.5">
                <button type="button" disabled={pagedPackages.currentPage <= 1} onClick={() => setPkgPage((p) => p - 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Prev</button>
                <button type="button" disabled={pagedPackages.currentPage >= pagedPackages.totalPages} onClick={() => setPkgPage((p) => p + 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Next</button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: DEALS & COUPONS */}
        {tab === 'promotions' && (
          <div className="mti-panel-enter mti-fare-list-bg rounded-2xl border border-indigo-200/80 p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={promoSearch}
                  onChange={(e) => { setPromoSearch(e.target.value); setPromoPage(1); }}
                  placeholder="Search promo code or title..."
                  className="mti-search-box rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Filter promo section"
                  value={promoSection}
                  onChange={(val) => { setPromoSection(val); setPromoPage(1); }}
                  options={[
                    { value: 'all', label: 'All Sections' },
                    { value: 'hot_deal', label: 'Hot Deal' },
                    { value: 'special_offer', label: 'Special Offer' },
                  ]}
                />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Filter promo category"
                  value={promoCategory}
                  onChange={(val) => { setPromoCategory(val); setPromoPage(1); }}
                  options={[
                    { value: 'all', label: 'All Categories' },
                    { value: 'flight', label: 'Flight' },
                    { value: 'hotel', label: 'Hotel' },
                    { value: 'tour', label: 'Tour' },
                    { value: 'visa', label: 'Visa' },
                    { value: 'other', label: 'Other' },
                  ]}
                />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Filter promo visibility"
                  value={promoVisibility}
                  onChange={(val) => { setPromoVisibility(val as 'all' | 'public' | 'secret'); setPromoPage(1); }}
                  options={[
                    { value: 'all', label: 'All Visibility' },
                    { value: 'public', label: 'Public Storefront' },
                    { value: 'secret', label: 'Secret VIP Only' },
                  ]}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setPromoForm({
                    id: '',
                    code: '',
                    title: '',
                    subtitle: '',
                    badgeText: '7% Discount',
                    category: 'flight',
                    section: 'hot_deal',
                    discountType: 'percent',
                    discountValue: 7,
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
                className="mti-btn-colorful inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#FCCD03] to-amber-300 px-3.5 py-2 text-xs font-extrabold text-[#00026E] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add Deal / Coupon
              </button>
            </div>

            {typeof document !== 'undefined' &&
              createPortal(
                <AnimatePresence>
                  {showPromoForm && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.18 }}
                      className="fixed inset-0 z-[80] bg-slate-950/65 backdrop-blur-[3px] flex items-center justify-center p-4 overflow-y-auto"
                      onClick={() => !saving && setShowPromoForm(false)}
                    >
                      <motion.form
                        initial={{ opacity: 0, scale: 0.94, y: 16 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 12 }}
                        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
                        onClick={(e) => e.stopPropagation()}
                        onSubmit={handleSavePromo}
                        className="mti-modal-colorful w-full max-w-3xl max-h-[90dvh] overflow-y-auto p-6 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs my-6"
                      >
                <div className="sm:col-span-3 flex items-center justify-between gap-2 pb-3 border-b border-indigo-200/70">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 block">Promotions &amp; VIP Coupon Rules</span>
                    <h3 className="text-base font-extrabold text-[#00026E]">
                      {promoForm.id ? `Edit Deal / Coupon · ${promoForm.code}` : 'Create Deal / Coupon'}
                    </h3>
                  </div>
                  <button type="button" onClick={() => setShowPromoForm(false)} className="rounded-xl p-1.5 text-slate-500 hover:bg-indigo-50 cursor-pointer" aria-label="Close promo editor modal">
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <input required placeholder="Promo Code (MTIINTL)" value={promoForm.code} onChange={(e) => setPromoForm({ ...promoForm, code: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white font-mono uppercase" />
                <input required placeholder="Title" value={promoForm.title} onChange={(e) => setPromoForm({ ...promoForm, title: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white sm:col-span-2" />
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
                  ariaLabel="Promo category"
                  value={promoForm.category}
                  onChange={(val) => setPromoForm({ ...promoForm, category: val as Promotion['category'] })}
                  options={[
                    { value: 'flight', label: 'Flight' },
                    { value: 'hotel', label: 'Hotel' },
                    { value: 'tour', label: 'Tour' },
                    { value: 'visa', label: 'Visa' },
                    { value: 'other', label: 'Other' },
                  ]}
                />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Promo discount type"
                  value={promoForm.discountType}
                  onChange={(val) => setPromoForm({ ...promoForm, discountType: val as Promotion['discountType'] })}
                  options={[
                    { value: 'percent', label: 'Percent (%)' },
                    { value: 'flat', label: 'Flat (USD)' },
                  ]}
                />
                <input required type="number" step="0.1" placeholder="Discount Value" value={promoForm.discountValue} onChange={(e) => setPromoForm({ ...promoForm, discountValue: Number(e.target.value) })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
                <input type="number" placeholder="Min Spend USD" value={promoForm.minSpend} onChange={(e) => setPromoForm({ ...promoForm, minSpend: Number(e.target.value) })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
                <input type="number" placeholder="Max Discount USD" value={promoForm.maxDiscount} onChange={(e) => setPromoForm({ ...promoForm, maxDiscount: Number(e.target.value) })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
                <input placeholder="Badge Label" value={promoForm.badgeText} onChange={(e) => setPromoForm({ ...promoForm, badgeText: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
                <input placeholder="Valid Until (e.g. 31 Dec 2026)" value={promoForm.validUntil} onChange={(e) => setPromoForm({ ...promoForm, validUntil: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
                <div className="flex flex-col gap-1.5 justify-center px-2">
                  <label className="mti-option-card inline-flex items-center gap-2 font-bold rounded-lg bg-white border border-slate-200 px-2.5 py-1 cursor-pointer">
                    <input type="checkbox" checked={promoForm.active} onChange={(e) => setPromoForm({ ...promoForm, active: e.target.checked })} /> Active Coupon
                  </label>
                  <label className="mti-option-card inline-flex items-center gap-2 font-bold text-[#00026E] rounded-lg bg-white border border-slate-200 px-2.5 py-1 cursor-pointer">
                    <input type="checkbox" checked={promoForm.secret} onChange={(e) => setPromoForm({ ...promoForm, secret: e.target.checked })} /> Secret VIP (Coupon input only)
                  </label>
                </div>
                <input placeholder="Subtitle" value={promoForm.subtitle} onChange={(e) => setPromoForm({ ...promoForm, subtitle: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white sm:col-span-3" />

                {/* Offer Card Visual Photo URL + Preset Picker */}
                <div className="sm:col-span-3 mti-fare-list-bg rounded-xl border border-indigo-200/70 p-3 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-extrabold text-[#00026E]">
                      <ImageIcon className="h-3.5 w-3.5" /> Deal / Special Offer Card Photo
                    </span>
                    {promoForm.imageUrl && (
                      <span className="text-[10px] font-semibold text-emerald-700">Visual card active on storefront</span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                    <div className="sm:col-span-4 aspect-[16/9] rounded-lg overflow-hidden bg-slate-100 border border-slate-200">
                      {promoForm.imageUrl ? (
                        <img
                          src={promoForm.imageUrl}
                          alt={promoForm.title || 'Offer preview'}
                          className="h-full w-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="h-full w-full flex items-center justify-center text-slate-400">No Image</div>
                      )}
                    </div>
                    <div className="sm:col-span-8 space-y-2">
                      <input
                        placeholder="Image URL (e.g. /src/assets/images/... or https://...)"
                        value={promoForm.imageUrl}
                        onChange={(e) => setPromoForm({ ...promoForm, imageUrl: e.target.value })}
                        className="mti-field-box mti-input-colorful w-full rounded-xl border px-3 py-2 bg-white"
                      />
                      <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
                        {PRESET_GALLERY_IMAGES.map((img) => {
                          const selected = promoForm.imageUrl === img.url;
                          return (
                            <button
                              key={img.url}
                              type="button"
                              title={img.label}
                              onClick={() => setPromoForm({ ...promoForm, imageUrl: img.url })}
                              className={`group relative aspect-[16/10] rounded-md overflow-hidden border-2 cursor-pointer transition-all ${
                                selected ? 'border-[#00026E] ring-2 ring-[#FCCD03]' : 'border-slate-200 hover:border-[#00026E]/50'
                              }`}
                            >
                              <img
                                src={img.url}
                                alt={img.label}
                                className="h-full w-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                <textarea rows={2} placeholder="Terms & Conditions" value={promoForm.terms} onChange={(e) => setPromoForm({ ...promoForm, terms: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white sm:col-span-3" />
                <div className="sm:col-span-3 flex justify-end gap-2 pt-2 border-t border-indigo-200/70">
                  <button type="button" onClick={() => setShowPromoForm(false)} className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-semibold cursor-pointer hover:bg-slate-50">Cancel</button>
                  <button type="submit" disabled={saving} className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00026E] via-indigo-800 to-blue-700 px-5 py-2 font-bold text-white cursor-pointer disabled:opacity-60">
                    {saving && <InlineSpinner size="xs" tone="gold" />}
                    <span>{saving ? 'Saving...' : 'Save Promo'}</span>
                  </button>
                </div>
              </motion.form>
              </motion.div>
                  )}
                </AnimatePresence>,
                document.body,
              )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F5F7FA] text-slate-500">
                  <tr>
                    <th className="p-2.5">Code</th>
                    <th className="p-2.5">Offer Photo &amp; Title</th>
                    <th className="p-2.5">Section / Category</th>
                    <th className="p-2.5">Visibility</th>
                    <th className="p-2.5">Discount</th>
                    <th className="p-2.5">Valid Until</th>
                    <th className="p-2.5">Active</th>
                    <th className="p-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedPromotions.items.map((p) => (
                    <tr key={p.id}>
                      <td className="p-2.5 font-mono font-bold text-[#00026E]">{p.code}</td>
                      <td className="p-2.5">
                        <div className="flex items-center gap-2.5">
                          {p.imageUrl ? (
                            <img
                              src={p.imageUrl}
                              alt={p.title}
                              className="h-10 w-16 rounded-md object-cover border border-slate-200 shrink-0"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="h-10 w-16 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center text-[10px] text-slate-400 shrink-0">
                              No Photo
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-bold">{p.title}</p>
                            <p className="text-[11px] text-slate-500 truncate max-w-xs">{p.subtitle}</p>
                          </div>
                        </div>
                      </td>
                      <td className="p-2.5 uppercase">{p.section.replace('_', ' ')} · {p.category}</td>
                      <td className="p-2.5">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          p.secret ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {p.secret ? 'Secret VIP' : 'Public'}
                        </span>
                      </td>
                      <td className="p-2.5 font-bold">
                        {p.discountValue}{p.discountType === 'percent' ? '%' : ' USD'}
                        {p.maxDiscount ? ` (cap $${p.maxDiscount})` : ''}
                      </td>
                      <td className="p-2.5 text-slate-500">{p.validUntil || 'Ongoing'}</td>
                      <td className="p-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            void updatePromotionDoc(p.id, { active: !p.active })
                              .then(() => Promise.all([loadAll(), refreshCatalog()]))
                              .catch((err) => setError(formatUserFacingError(err, 'Failed to toggle promotion status.')))
                          }
                          className={`px-2 py-0.5 rounded font-bold cursor-pointer ${p.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}
                        >
                          {p.active ? 'Active' : 'Paused'}
                        </button>
                      </td>
                      <td className="p-2.5 text-right space-x-2 whitespace-nowrap">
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
                              minSpend: p.minSpend ?? 0,
                              maxDiscount: p.maxDiscount ?? 0,
                              validUntil: p.validUntil || '',
                              imageUrl: p.imageUrl || PRESET_GALLERY_IMAGES[0].url,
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
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() =>
                              void deletePromotionDoc(p.id)
                                .then(() => Promise.all([loadAll(), refreshCatalog()]))
                                .catch((err) => setError(formatUserFacingError(err, 'Failed to delete promotion.')))
                            }
                            className="text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5 inline" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 pt-2">
              <span>Showing page {pagedPromotions.currentPage} of {pagedPromotions.totalPages} ({pagedPromotions.totalItems} total)</span>
              <div className="flex gap-1.5">
                <button type="button" disabled={pagedPromotions.currentPage <= 1} onClick={() => setPromoPage((p) => p - 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Prev</button>
                <button type="button" disabled={pagedPromotions.currentPage >= pagedPromotions.totalPages} onClick={() => setPromoPage((p) => p + 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Next</button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: VISA DIRECTORY */}
        {tab === 'visa' && (
          <div className="mti-panel-enter mti-fare-list-bg rounded-2xl border border-indigo-200/80 p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={visaSearch}
                  onChange={(e) => { setVisaSearch(e.target.value); setVisaPage(1); }}
                  placeholder="Search country or visa type..."
                  className="mti-search-box rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Filter visa country status"
                  value={visaStatusFilter}
                  onChange={(val) => { setVisaStatusFilter(val); setVisaPage(1); }}
                  options={[
                    { value: 'all', label: 'All Countries' },
                    { value: 'active', label: 'Active Only' },
                    { value: 'paused', label: 'Paused Only' },
                  ]}
                />
              </div>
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
                className="mti-btn-colorful inline-flex items-center gap-1 rounded-xl bg-gradient-to-r from-[#FCCD03] to-amber-300 px-3.5 py-2 text-xs font-extrabold text-[#00026E] whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add Visa Country
              </button>
            </div>

            {typeof document !== 'undefined' &&
              createPortal(
                <AnimatePresence>
                  {showVisaForm && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.18 }}
                      className="fixed inset-0 z-[80] bg-slate-950/65 backdrop-blur-[3px] flex items-center justify-center p-4 overflow-y-auto"
                      onClick={() => !saving && setShowVisaForm(false)}
                    >
                      <motion.form
                        initial={{ opacity: 0, scale: 0.94, y: 16 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 12 }}
                        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
                        onClick={(e) => e.stopPropagation()}
                        onSubmit={handleSaveVisa}
                        className="mti-modal-colorful w-full max-w-3xl max-h-[90dvh] overflow-y-auto p-6 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs my-6"
                      >
                <div className="sm:col-span-3 flex items-center justify-between gap-2 pb-3 border-b border-indigo-200/70">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-600 block">Visa Directory &amp; Requirements</span>
                    <h3 className="text-base font-extrabold text-[#00026E]">
                      {visaForm.id ? `Edit Visa Country · ${visaForm.countryName || visaForm.countryCode}` : 'Add Visa Country'}
                    </h3>
                  </div>
                  <button type="button" onClick={() => setShowVisaForm(false)} className="rounded-xl p-1.5 text-slate-500 hover:bg-indigo-50 cursor-pointer" aria-label="Close visa editor modal">
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <input required placeholder="Code (e.g. MY)" maxLength={4} value={visaForm.countryCode} onChange={(e) => setVisaForm({ ...visaForm, countryCode: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white uppercase font-mono" />
                <input required placeholder="Country Name" value={visaForm.countryName} onChange={(e) => setVisaForm({ ...visaForm, countryName: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
                <input required placeholder="Visa Type" value={visaForm.visaType} onChange={(e) => setVisaForm({ ...visaForm, visaType: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white" />
                <input required placeholder="Processing Time" value={visaForm.processingTime} onChange={(e) => setVisaForm({ ...visaForm, processingTime: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white sm:col-span-2" />
                <input required type="number" min={0} placeholder="Fee USD" value={visaForm.processingFee} onChange={(e) => setVisaForm({ ...visaForm, processingFee: Number(e.target.value) })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white font-bold text-[#00026E]" />
                <textarea rows={3} placeholder="Requirements Summary (one section per line)" value={visaForm.requirementsSummary} onChange={(e) => setVisaForm({ ...visaForm, requirementsSummary: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white sm:col-span-3" />
                <textarea rows={2} placeholder="Important Embassy & Processing Notes" value={visaForm.importantNotes} onChange={(e) => setVisaForm({ ...visaForm, importantNotes: e.target.value })} className="mti-field-box mti-input-colorful rounded-xl border px-3 py-2 bg-white sm:col-span-3" />
                <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-indigo-200/70">
                  <label className="mti-option-card inline-flex items-center gap-2 font-bold rounded-lg bg-white border border-slate-200 px-3 py-1.5 cursor-pointer">
                    <input type="checkbox" checked={visaForm.active} onChange={(e) => setVisaForm({ ...visaForm, active: e.target.checked })} /> Active in Storefront Directory
                  </label>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setShowVisaForm(false)} className="rounded-xl border border-slate-300 bg-white px-4 py-2 font-semibold cursor-pointer hover:bg-slate-50">Cancel</button>
                    <button type="submit" disabled={saving} className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00026E] via-indigo-800 to-blue-700 px-5 py-2 font-bold text-white cursor-pointer disabled:opacity-60">
                      {saving && <InlineSpinner size="xs" tone="gold" />}
                      <span>{saving ? 'Saving...' : 'Save Country'}</span>
                    </button>
                  </div>
                </div>
              </motion.form>
              </motion.div>
                  )}
                </AnimatePresence>,
                document.body,
              )}

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F5F7FA] text-slate-500">
                  <tr>
                    <th className="p-2.5">Code</th>
                    <th className="p-2.5">Country</th>
                    <th className="p-2.5">Visa Type</th>
                    <th className="p-2.5">Processing</th>
                    <th className="p-2.5">Fee</th>
                    <th className="p-2.5">Active</th>
                    <th className="p-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedVisa.items.map((v) => (
                    <tr key={v.id}>
                      <td className="p-2.5 font-mono font-bold text-[#00026E]">{v.countryCode}</td>
                      <td className="p-2.5 font-bold">{v.countryName}</td>
                      <td className="p-2.5">{v.visaType}</td>
                      <td className="p-2.5">{v.processingTime}</td>
                      <td className="p-2.5 font-extrabold tabular-nums">{formatPrice(v.processingFee, v.currency)}</td>
                      <td className="p-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            void saveVisaCountryDoc({ ...v, active: !v.active })
                              .then(() => Promise.all([loadAll(), refreshCatalog()]))
                              .catch((err) => setError(formatUserFacingError(err, 'Failed to toggle visa country.')))
                          }
                          className={`px-2 py-0.5 rounded font-bold cursor-pointer ${v.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}
                        >
                          {v.active ? 'Active' : 'Paused'}
                        </button>
                      </td>
                      <td className="p-2.5 text-right space-x-2 whitespace-nowrap">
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
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() =>
                              void deleteVisaCountryDoc(v.id)
                                .then(() => Promise.all([loadAll(), refreshCatalog()]))
                                .catch((err) => setError(formatUserFacingError(err, 'Failed to delete visa country.')))
                            }
                            className="text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5 inline" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 pt-2">
              <span>Showing page {pagedVisa.currentPage} of {pagedVisa.totalPages} ({pagedVisa.totalItems} total)</span>
              <div className="flex gap-1.5">
                <button type="button" disabled={pagedVisa.currentPage <= 1} onClick={() => setVisaPage((p) => p - 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Prev</button>
                <button type="button" disabled={pagedVisa.currentPage >= pagedVisa.totalPages} onClick={() => setVisaPage((p) => p + 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Next</button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: INQUIRIES & SUPPORT LEADS */}
        {tab === 'inquiries' && (
          <div className="mti-panel-enter mti-fare-list-bg rounded-2xl border border-indigo-200/80 p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={inqSearch}
                onChange={(e) => { setInqSearch(e.target.value); setInqPage(1); }}
                placeholder="Search customer, phone, country, or message..."
                className="mti-search-box rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
              />
              <AnimatedSelectField
                size="sm"
                ariaLabel="Filter inquiries"
                value={inqStatus}
                onChange={(val) => { setInqStatus(val); setInqPage(1); }}
                options={[
                  { value: 'all', label: 'All Leads' },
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
                    <th className="p-2.5">Applicant / Customer</th>
                    <th className="p-2.5">Target &amp; Date</th>
                    <th className="p-2.5">Message</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedInquiries.items.map((inq) => (
                    <tr key={inq.id}>
                      <td className="p-2.5 uppercase font-bold text-[#00026E]">{inq.inquiryType.replace(/_/g, ' ')}</td>
                      <td className="p-2.5">
                        <p className="font-bold">{inq.name}</p>
                        <p className="text-[11px] text-slate-500">{inq.email} {inq.phone ? `· ${inq.phone}` : ''}</p>
                      </td>
                      <td className="p-2.5">
                        <p className="font-semibold">{inq.countryOrDestination || 'General'}</p>
                        {inq.preferredDate && <p className="text-[11px] text-slate-500">{inq.preferredDate}</p>}
                      </td>
                      <td className="p-2.5 max-w-xs">
                        <p className="truncate">{inq.message}</p>
                        {inq.adminNotes && <p className="text-[10px] text-emerald-700 truncate">Staff Note: {inq.adminNotes}</p>}
                      </td>
                      <td className="p-2.5">
                        <AnimatedSelectField
                          size="sm"
                          ariaLabel={`Status for inquiry ${inq.name}`}
                          value={inq.status}
                          onChange={(val) =>
                            void updateInquiryAdmin(inq.id, { status: val as Inquiry['status'] })
                              .then(loadAll)
                              .catch((err) => setError(formatUserFacingError(err, 'Failed to update lead status.')))
                          }
                          options={[
                            { value: 'new', label: 'new' },
                            { value: 'contacted', label: 'contacted' },
                            { value: 'in_progress', label: 'in_progress' },
                            { value: 'resolved', label: 'resolved' },
                          ]}
                        />
                      </td>
                      <td className="p-2.5 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setInspectingInquiry(inq);
                            setInquiryStatusDraft(inq.status);
                            setInquiryNotesDraft(inq.adminNotes || '');
                          }}
                          className="text-blue-700 font-bold hover:underline cursor-pointer inline-flex items-center gap-0.5"
                        >
                          <Eye className="h-3.5 w-3.5" /> Inspect
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() =>
                              void deleteInquiryAdmin(inq.id)
                                .then(loadAll)
                                .catch((err) => setError(formatUserFacingError(err, 'Failed to delete lead.')))
                            }
                            className="text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5 inline" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 pt-2">
              <span>Showing page {pagedInquiries.currentPage} of {pagedInquiries.totalPages} ({pagedInquiries.totalItems} total)</span>
              <div className="flex gap-1.5">
                <button type="button" disabled={pagedInquiries.currentPage <= 1} onClick={() => setInqPage((p) => p - 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Prev</button>
                <button type="button" disabled={pagedInquiries.currentPage >= pagedInquiries.totalPages} onClick={() => setInqPage((p) => p + 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Next</button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 7: REVIEWS MODERATION */}
        {tab === 'reviews' && (
          <div className="mti-panel-enter mti-fare-list-bg rounded-2xl border border-indigo-200/80 p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap gap-2 justify-between items-center">
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={revSearch}
                  onChange={(e) => { setRevSearch(e.target.value); setRevPage(1); }}
                  placeholder="Search reviewer, property, comment..."
                  className="mti-search-box rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                />
                <AnimatedSelectField
                  size="sm"
                  ariaLabel="Filter reviews"
                  value={revStatus}
                  onChange={(val) => { setRevStatus(val); setRevPage(1); }}
                  options={[
                    { value: 'all', label: 'All Reviews' },
                    { value: 'published', label: 'Published' },
                    { value: 'hidden', label: 'Hidden' },
                  ]}
                />
              </div>
              <span className="text-xs font-bold text-slate-500">Customer Review Moderation Queue</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F5F7FA] text-slate-500">
                  <tr>
                    <th className="p-2.5">Traveler</th>
                    <th className="p-2.5">Service Target</th>
                    <th className="p-2.5">Rating</th>
                    <th className="p-2.5">Comment</th>
                    <th className="p-2.5">Visibility</th>
                    <th className="p-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pagedReviews.items.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-slate-500">No traveler reviews submitted yet.</td>
                    </tr>
                  ) : (
                    pagedReviews.items.map((r) => (
                      <tr key={r.id}>
                        <td className="p-2.5 font-bold text-[#00026E]">{r.authorName}</td>
                        <td className="p-2.5">
                          <span className="uppercase text-[10px] font-bold text-slate-400 mr-1">{r.targetType}</span>
                          <span className="font-semibold">{r.targetTitle}</span>
                        </td>
                        <td className="p-2.5 font-bold text-amber-600">{r.rating} / 5 ★</td>
                        <td className="p-2.5 max-w-md text-slate-600">{r.comment}</td>
                        <td className="p-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              void updateReviewStatusAdmin(r.id, r.status === 'published' ? 'hidden' : 'published')
                                .then(loadAll)
                                .catch((err) => setError(formatUserFacingError(err, 'Failed to moderate review.')))
                            }
                            className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                              r.status === 'published' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {r.status}
                          </button>
                        </td>
                        <td className="p-2.5 text-right">
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() =>
                                void deleteReviewDoc(r.id)
                                  .then(loadAll)
                                  .catch((err) => setError(formatUserFacingError(err, 'Failed to delete review.')))
                              }
                              className="text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5 inline" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 pt-2">
              <span>Showing page {pagedReviews.currentPage} of {pagedReviews.totalPages} ({pagedReviews.totalItems} total)</span>
              <div className="flex gap-1.5">
                <button type="button" disabled={pagedReviews.currentPage <= 1} onClick={() => setRevPage((p) => p - 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Prev</button>
                <button type="button" disabled={pagedReviews.currentPage >= pagedReviews.totalPages} onClick={() => setRevPage((p) => p + 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Next</button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 8: USERS, TRAVEL AGENT KYC APPROVALS & RBAC */}
        {tab === 'users' && (
          <div className="space-y-5">
            <AnimatePresence>
              {(notice || error) && (
                <motion.div
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className={`rounded-2xl border px-4 py-3 text-xs font-bold flex items-center justify-between gap-3 shadow-xs ${
                    error
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : 'bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 border-emerald-200 text-emerald-900'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    {error ? (
                      <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    )}
                    <span>{error || notice}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setNotice('');
                      setError('');
                    }}
                    className="rounded-lg p-1 hover:bg-black/5 cursor-pointer"
                    aria-label="Dismiss status message"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Pending Travel Agent Applications & B2B Trade License Verification Queue */}
            <div className="mti-profile-card-colorful rounded-2xl border border-emerald-200/85 overflow-hidden shadow-xs">
              <div className="mti-colorful-top-ribbon" aria-hidden="true" />
              <div className="relative z-10 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-100 pb-3">
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold text-[#00026E] flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-emerald-600" />
                      <span>Account Approvals &amp; Travel Agent KYC Queue</span>
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Review agency credentials, assign Customer / Agent / Staff / Manager / Admin roles, and lock approval permanently.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold">
                    {(
                      [
                        ['pending', `Pending (${pendingAgentCount})`],
                        ['approved', `Approved (${agentApplications.filter((a) => a.agentStatus === 'approved').length})`],
                        ['rejected', `Declined (${agentApplications.filter((a) => a.agentStatus === 'rejected').length})`],
                        ['all', `All Agents (${agentApplications.length})`],
                      ] as const
                    ).map(([qKey, qLabel]) => (
                      <button
                        key={qKey}
                        type="button"
                        onClick={() => setAgentQueueFilter(qKey)}
                        className={`mti-option-card rounded-lg border px-2.5 py-1 cursor-pointer ${
                          agentQueueFilter === qKey
                            ? 'bg-[#00026E] text-[#FCCD03] border-[#00026E]'
                            : 'bg-white/90 text-slate-700 border-slate-200'
                        }`}
                      >
                        {qLabel}
                      </button>
                    ))}
                  </div>
                </div>

                {(() => {
                  const filteredAgents = agentApplications.filter((a) => {
                    const st: AgentApprovalStatus = a.agentStatus || 'pending';
                    if (agentQueueFilter === 'all') return true;
                    if (agentQueueFilter === 'pending') return st !== 'approved' && st !== 'rejected';
                    return st === agentQueueFilter;
                  });
                  if (filteredAgents.length === 0) {
                    return (
                      <div className="rounded-xl bg-white/80 border border-emerald-100 p-5 text-center text-xs text-slate-500">
                        No travel agent applications in the <strong>{agentQueueFilter}</strong> queue.
                      </div>
                    );
                  }
                  return (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                      {filteredAgents.map((ag) => {
                        const st: AgentApprovalStatus = ag.agentStatus || 'pending';
                        const commDraft =
                          agentCommissionDrafts[ag.uid] ??
                          ag.agentCommissionPercent ??
                          settings.agentDiscountPercent ??
                          6;
                        const noteDraft = agentNoteDrafts[ag.uid] ?? ag.agentReviewNote ?? '';
                        const roleDraft: UserRole = agentRoleDrafts[ag.uid] ?? ag.role ?? 'agent';
                        const isBusy = reviewingAgentUid === ag.uid;
                        const wasJustSaved = justSavedUserUid === ag.uid;
                        return (
                          <div
                            key={`agent_kyc_${ag.uid}`}
                            className={`rounded-xl bg-white/95 border p-4 space-y-3 shadow-2xs text-xs transition-all ${
                              wasJustSaved
                                ? 'border-emerald-400 ring-2 ring-emerald-300/70'
                                : 'border-emerald-200/80'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#00026E] to-blue-600 text-white font-extrabold flex items-center justify-center shrink-0 overflow-hidden">
                                  {ag.avatarUrl ? (
                                    <img src={ag.avatarUrl} alt={ag.displayName} className="h-full w-full object-cover" />
                                  ) : (
                                    <span>{(ag.agencyName || ag.displayName || 'AG').slice(0, 2).toUpperCase()}</span>
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <p className="font-extrabold text-sm text-[#00026E] truncate flex items-center gap-1.5">
                                    <span className="truncate">{ag.agencyName || ag.displayName}</span>
                                    {ag.roleLockedByAdmin && (
                                      <span className="inline-flex items-center gap-0.5 rounded bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700 shrink-0">
                                        <Lock className="h-2.5 w-2.5" /> Locked
                                      </span>
                                    )}
                                  </p>
                                  <p className="text-[11px] text-slate-500 truncate">
                                    {ag.ownerName || ag.displayName} · {ag.email}
                                  </p>
                                </div>
                              </div>
                              <span
                                className={`rounded-lg px-2.5 py-0.5 text-[10px] font-extrabold uppercase shrink-0 ${
                                  st === 'approved'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : st === 'rejected'
                                      ? 'bg-rose-100 text-rose-800'
                                      : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {st}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-[11px]">
                              <div className="rounded-lg bg-slate-50 border border-slate-200/70 px-2.5 py-1.5">
                                <span className="text-[10px] text-slate-400 block">Trade License #</span>
                                <strong className="font-mono text-[#00026E] break-all">
                                  {ag.tradeLicenseNumber || 'Not provided'}
                                </strong>
                              </div>
                              <div className="rounded-lg bg-slate-50 border border-slate-200/70 px-2.5 py-1.5">
                                <span className="text-[10px] text-slate-400 block">Mobile / WhatsApp</span>
                                <strong className="text-slate-800">
                                  {ag.phone || ag.whatsapp || 'Not provided'}
                                </strong>
                              </div>
                              <div className="rounded-lg bg-slate-50 border border-slate-200/70 px-2.5 py-1.5 col-span-2">
                                <span className="text-[10px] text-slate-400 block">Office Location</span>
                                <strong className="text-slate-800">
                                  {ag.businessCity ? `${ag.businessCity} — ` : ''}
                                  {ag.businessAddress || 'Not provided'}
                                </strong>
                              </div>
                              {(ag.civilAviationLicense || ag.atabNumber || ag.iataCode || ag.tinNumber) && (
                                <div className="rounded-lg bg-blue-50/70 border border-blue-200/70 px-2.5 py-1.5 col-span-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] font-semibold text-[#00026E]">
                                  {ag.civilAviationLicense && <span>CAAB: {ag.civilAviationLicense}</span>}
                                  {ag.atabNumber && <span>ATAB: {ag.atabNumber}</span>}
                                  {ag.iataCode && <span>IATA: {ag.iataCode}</span>}
                                  {ag.tinNumber && <span>TIN: {ag.tinNumber}</span>}
                                </div>
                              )}
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                              <div>
                                <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                  Assign Role
                                </label>
                                <AnimatedSelectField
                                  size="sm"
                                  ariaLabel={`Assign role for ${ag.agencyName || ag.displayName}`}
                                  value={roleDraft}
                                  onChange={(val) =>
                                    setAgentRoleDrafts((prev) => ({
                                      ...prev,
                                      [ag.uid]: val as UserRole,
                                    }))
                                  }
                                  options={[
                                    { value: 'agent', label: 'Agent (B2B)' },
                                    { value: 'customer', label: 'Customer' },
                                    { value: 'staff', label: 'Staff' },
                                    { value: 'manager', label: 'Manager' },
                                    { value: 'admin', label: 'Admin' },
                                  ]}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                  Agent Discount (%)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  max={50}
                                  step={0.5}
                                  value={commDraft}
                                  onChange={(e) =>
                                    setAgentCommissionDrafts((prev) => ({
                                      ...prev,
                                      [ag.uid]: Number(e.target.value),
                                    }))
                                  }
                                  className="mti-field-box mti-input-colorful w-full rounded-lg px-2.5 py-1.5 text-xs font-bold tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                  Verification Note
                                </label>
                                <input
                                  type="text"
                                  maxLength={240}
                                  placeholder="e.g., Trade license verified"
                                  value={noteDraft}
                                  onChange={(e) =>
                                    setAgentNoteDrafts((prev) => ({ ...prev, [ag.uid]: e.target.value }))
                                  }
                                  className="mti-field-box mti-input-colorful w-full rounded-lg px-2.5 py-1.5 text-xs"
                                />
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-2 pt-1 border-t border-slate-100">
                              <button
                                type="button"
                                disabled={!isAdmin || isBusy}
                                onClick={async () => {
                                  setError('');
                                  setNotice('');
                                  setReviewingAgentUid(ag.uid);
                                  try {
                                    const savedProfile = await reviewAgentApplicationAdmin(ag, 'rejected', {
                                      commissionPercent: commDraft,
                                      note: noteDraft || 'Please verify trade license & contact MTI desk.',
                                      role: roleDraft,
                                    });
                                    setUsers((prev) => prev.map((row) => (row.uid === ag.uid ? savedProfile : row)));
                                    setAgentRoleDrafts((prev) => {
                                      const next = { ...prev };
                                      delete next[ag.uid];
                                      return next;
                                    });
                                    setJustSavedUserUid(ag.uid);
                                    window.setTimeout(() => {
                                      setJustSavedUserUid((cur) => (cur === ag.uid ? null : cur));
                                    }, 3500);
                                    if (ag.uid === firebaseUser?.uid) {
                                      await refreshProfile();
                                    }
                                    if (ag.uid !== firebaseUser?.uid || savedProfile.role === 'admin') {
                                      void fetchAllUsersAdmin().then(setUsers).catch(() => undefined);
                                    }
                                    setNotice(`Declined & locked ${ag.agencyName || ag.email} (${savedProfile.role}).`);
                                  } catch (err) {
                                    setError(formatUserFacingError(err, 'Failed to decline agent application.'));
                                  } finally {
                                    setReviewingAgentUid(null);
                                  }
                                }}
                                className="rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 px-3 py-1.5 text-xs font-bold text-rose-700 cursor-pointer disabled:opacity-50"
                              >
                                Decline
                              </button>
                              <motion.button
                                type="button"
                                whileHover={{ scale: isBusy ? 1 : 1.03 }}
                                whileTap={{ scale: isBusy ? 1 : 0.97 }}
                                disabled={!isAdmin || isBusy}
                                onClick={async () => {
                                  setError('');
                                  setNotice('');
                                  setReviewingAgentUid(ag.uid);
                                  try {
                                    const savedProfile = await reviewAgentApplicationAdmin(ag, 'approved', {
                                      commissionPercent: commDraft,
                                      note: noteDraft || 'Approved & locked by MTI Admin Desk.',
                                      role: roleDraft,
                                    });
                                    setUsers((prev) => prev.map((row) => (row.uid === ag.uid ? savedProfile : row)));
                                    setAgentRoleDrafts((prev) => {
                                      const next = { ...prev };
                                      delete next[ag.uid];
                                      return next;
                                    });
                                    setJustSavedUserUid(ag.uid);
                                    window.setTimeout(() => {
                                      setJustSavedUserUid((cur) => (cur === ag.uid ? null : cur));
                                    }, 3500);
                                    if (ag.uid === firebaseUser?.uid) {
                                      await refreshProfile();
                                    }
                                    if (ag.uid !== firebaseUser?.uid || savedProfile.role === 'admin') {
                                      void fetchAllUsersAdmin().then(setUsers).catch(() => undefined);
                                    }
                                    setNotice(
                                      roleDraft === 'agent'
                                        ? `Approved & locked Travel Agent ${ag.agencyName || ag.email} (${commDraft}% net flight discount).`
                                        : `Saved & locked ${ag.email} as ${savedProfile.role}.`,
                                    );
                                  } catch (err) {
                                    setError(formatUserFacingError(err, 'Failed to save account approval.'));
                                  } finally {
                                    setReviewingAgentUid(null);
                                  }
                                }}
                                className={`mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-extrabold text-white cursor-pointer shadow-xs disabled:opacity-60 ${
                                  wasJustSaved
                                    ? 'bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 ring-2 ring-emerald-200'
                                    : 'bg-gradient-to-r from-[#00026E] via-indigo-600 to-cyan-600'
                                }`}
                              >
                                {isBusy ? (
                                  <InlineSpinner size="xs" tone="gold" />
                                ) : wasJustSaved ? (
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-100" />
                                ) : (
                                  <Check className="h-3.5 w-3.5 text-[#FCCD03]" />
                                )}
                                <span>
                                  {isBusy
                                    ? 'Saving...'
                                    : wasJustSaved
                                      ? 'Saved & Locked ✓'
                                      : roleDraft === 'agent'
                                        ? st === 'approved'
                                          ? 'Save & Update Approval'
                                          : 'Approve & Lock Agent'
                                        : `Save & Lock (${roleDraft})`}
                                </span>
                              </motion.button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            </div>

            <div className="mti-fare-list-bg rounded-2xl border border-blue-200/75 p-5 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-[#00026E]">
                    Admin-Only Staff &amp; Manager Account Provisioning
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Create Staff Desk or Operations Manager accounts with a direct login password so they can sign in immediately from the normal Login screen.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {staffInvites.length > 0 && (
                    <ViewModeToggle
                      value={staffViewMode}
                      onChange={setStaffViewMode}
                      layoutId="adm_staff_view_mode"
                    />
                  )}
                  <span className="rounded-full bg-[#00026E]/8 px-3 py-1 text-[11px] font-bold text-[#00026E]">
                    {staffInvites.length} Provisioned Accounts
                  </span>
                </div>
              </div>

              {(() => {
                const normalizedFormEmail = inviteForm.email.trim().toLowerCase();
                const isEditingExistingStaff = Boolean(
                  normalizedFormEmail &&
                    (staffInvites.some((s) => s.email.toLowerCase() === normalizedFormEmail) ||
                      users.some((u) => u.email.toLowerCase() === normalizedFormEmail)),
                );
                return (
                  <div className="space-y-3">
                    {inviteError && (
                      <div
                        role="alert"
                        className="mti-panel-enter flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-800 shadow-2xs"
                      >
                        <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
                        <span>{inviteError}</span>
                      </div>
                    )}
                    {inviteNotice && (
                      <div
                        role="status"
                        className="mti-panel-enter flex items-start gap-2 rounded-xl border border-emerald-300 bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900 shadow-2xs"
                      >
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{inviteNotice}</span>
                      </div>
                    )}
                    <form
                      noValidate
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setInviteError('');
                        setInviteNotice('');
                        setError('');
                        setNotice('');
                        const cleanEmail = inviteForm.email.trim().toLowerCase();
                        const cleanName = inviteForm.displayName.trim();
                        const submittedRole = inviteForm.role;
                        const trimmedPassword = inviteForm.password.trim();

                        if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
                          setInviteError('Please enter a valid work email address (e.g. desk@malihatravels.com).');
                          return;
                        }
                        if (!cleanName || cleanName.length < 2) {
                          setInviteError('Please enter the full name of the Staff or Manager account.');
                          return;
                        }
                        if (!isEditingExistingStaff && trimmedPassword.length < 6) {
                          setInviteError('Please set a direct login password of at least 6 characters for the new Staff or Manager account.');
                          return;
                        }
                        if (trimmedPassword.length > 0 && trimmedPassword.length < 6) {
                          setInviteError('Password must be at least 6 characters long.');
                          return;
                        }
                        setInviteSaving(true);
                        try {
                          const res = await saveStaffInviteAdminDetails({
                            ...inviteForm,
                            email: cleanEmail,
                            displayName: cleanName,
                            password: trimmedPassword,
                          });
                          setStaffInvites((prev) => {
                            const next = prev.filter(
                              (item) =>
                                item.id.toLowerCase() !== res.invite.id.toLowerCase() &&
                                item.email.toLowerCase() !== res.invite.email.toLowerCase(),
                            );
                            return [res.invite, ...next];
                          });
                          if (res.user) {
                            const createdUser = res.user;
                            setUsers((prev) => {
                              const next = prev.filter(
                                (u) =>
                                  u.uid !== createdUser.uid &&
                                  u.email.toLowerCase() !== createdUser.email.toLowerCase(),
                              );
                              return [createdUser, ...next];
                            });
                          }
                          setInviteForm({
                            email: '',
                            displayName: '',
                            role: 'staff',
                            department: '',
                            password: '',
                            active: true,
                          });
                          setShowInvitePass(false);
                          const msg =
                            trimmedPassword.length >= 6 || res.accountProvisioned
                              ? `Created ${submittedRole} account for ${res.invite.email} and added it to the list! They can now sign in immediately with Email & Password.`
                              : `Updated ${submittedRole} account settings for ${res.invite.email}.`;
                          setInviteNotice(msg);
                          setNotice(msg);
                          void loadAll().catch(() => {});
                        } catch (err) {
                          const errMsg = formatUserFacingError(err, 'Failed to create staff/manager account.');
                          setInviteError(errMsg);
                          setError(errMsg);
                        } finally {
                          setInviteSaving(false);
                        }
                      }}
                      className="rounded-xl bg-white/90 border border-blue-200/75 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 text-xs shadow-2xs"
                    >
                      <div className="lg:col-span-3">
                        <label className="block font-semibold text-slate-600 mb-1">Work Email *</label>
                        <input
                          type="email"
                          value={inviteForm.email}
                          onChange={(e) => {
                            if (inviteError) setInviteError('');
                            setInviteForm({ ...inviteForm, email: e.target.value });
                          }}
                          placeholder="desk@malihatravels.com"
                          className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2"
                        />
                      </div>
                      <div className="lg:col-span-2">
                        <label className="block font-semibold text-slate-600 mb-1">Full Name *</label>
                        <input
                          type="text"
                          value={inviteForm.displayName}
                          onChange={(e) => {
                            if (inviteError) setInviteError('');
                            setInviteForm({ ...inviteForm, displayName: e.target.value });
                          }}
                          placeholder="Ayesha Rahman"
                          className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2"
                        />
                      </div>
                      <div className="lg:col-span-2">
                        <label className="block font-semibold text-slate-600 mb-1">Assigned Role</label>
                        <AnimatedSelectField
                          size="sm"
                          ariaLabel="Assigned staff or manager role"
                          value={inviteForm.role}
                          onChange={(val) => setInviteForm({ ...inviteForm, role: val as 'staff' | 'manager' })}
                          options={[
                            { value: 'staff', label: 'Staff (Ticketing Desk)' },
                            { value: 'manager', label: 'Manager (Operations)' },
                          ]}
                        />
                      </div>
                      <div className="lg:col-span-1">
                        <label className="block font-semibold text-slate-600 mb-1">Dept</label>
                        <input
                          type="text"
                          maxLength={80}
                          value={inviteForm.department}
                          onChange={(e) => setInviteForm({ ...inviteForm, department: e.target.value })}
                          placeholder="Dhaka GDS"
                          className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-2"
                        />
                      </div>
                      <div className="lg:col-span-2">
                        <label className="block font-semibold text-slate-600 mb-1">
                          {isEditingExistingStaff ? 'New Password (Optional)' : 'Login Password *'}
                        </label>
                        <div className="relative">
                          <input
                            type={showInvitePass ? 'text' : 'password'}
                            autoComplete="new-password"
                            value={inviteForm.password}
                            onChange={(e) => {
                              if (inviteError) setInviteError('');
                              setInviteForm({ ...inviteForm, password: e.target.value });
                            }}
                            placeholder={isEditingExistingStaff ? 'Leave blank to keep' : 'Min 6 characters'}
                            className="mti-field-box mti-input-colorful w-full rounded-xl pl-3 pr-8 py-2"
                          />
                          <button
                            type="button"
                            onClick={() => setShowInvitePass((v) => !v)}
                            aria-label={showInvitePass ? 'Hide password' : 'Show password'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#00026E] cursor-pointer"
                          >
                            {showInvitePass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      </div>
                      <div className="sm:col-span-2 lg:col-span-2 flex items-end gap-1.5">
                        <button
                          type="submit"
                          disabled={inviteSaving}
                          className="mti-btn-colorful mti-cta-sheen w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00026E] via-indigo-700 to-cyan-600 px-3.5 py-2.5 font-extrabold text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 shadow-xs"
                        >
                          {inviteSaving ? (
                            <InlineSpinner size="xs" tone="gold" />
                          ) : (
                            <Plus className="h-3.5 w-3.5 text-[#FCCD03]" />
                          )}
                          <span>
                            {inviteSaving
                              ? 'Creating...'
                              : isEditingExistingStaff
                                ? 'Save Changes'
                                : 'Create Account'}
                          </span>
                        </button>
                      </div>
                    </form>
                  </div>
                );
              })()}

              {staffInvites.length > 0 && (
                <AnimatePresence mode="wait">
                  {staffViewMode === 'table' ? (
                    <motion.div
                      key="adm-staff-table"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.16 }}
                      className="overflow-x-auto"
                    >
                      <table className="w-full text-xs text-left">
                        <thead className="bg-[#F5F7FA] text-slate-500">
                          <tr>
                            <th className="p-2.5">Account Email</th>
                            <th className="p-2.5">Name &amp; Department</th>
                            <th className="p-2.5">Role &amp; Login</th>
                            <th className="p-2.5">Status</th>
                            <th className="p-2.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {staffInvites.map((inv) => {
                            const matchedUser = users.find((u) => u.email.toLowerCase() === inv.email.toLowerCase());
                            return (
                              <tr key={inv.id}>
                                <td className="p-2.5 font-mono font-bold text-[#00026E]">{inv.email}</td>
                                <td className="p-2.5">
                                  <p className="font-bold text-slate-900">{inv.displayName}</p>
                                  {inv.department && <p className="text-[11px] text-slate-500">{inv.department}</p>}
                                </td>
                                <td className="p-2.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className={`px-2 py-0.5 rounded font-bold uppercase text-[10px] ${
                                      inv.role === 'manager' ? 'bg-indigo-100 text-indigo-800' : 'bg-blue-100 text-blue-800'
                                    }`}>
                                      {inv.role}
                                    </span>
                                    {matchedUser && (
                                      <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-[10px]">
                                        Direct Login Ready
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="p-2.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void saveStaffInviteAdmin({
                                        email: inv.email,
                                        displayName: inv.displayName,
                                        role: inv.role,
                                        department: inv.department,
                                        active: !inv.active,
                                      }).then(loadAll)
                                    }
                                    className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                                      inv.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                                    }`}
                                  >
                                    {inv.active ? 'Active' : 'Paused'}
                                  </button>
                                </td>
                                <td className="p-2.5 text-right whitespace-nowrap space-x-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setInviteForm({
                                        email: inv.email,
                                        displayName: inv.displayName,
                                        role: inv.role,
                                        department: inv.department || '',
                                        password: '',
                                        active: inv.active,
                                      })
                                    }
                                    className="text-blue-700 font-bold hover:underline cursor-pointer"
                                  >
                                    Edit / Password
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void deleteStaffInviteAdmin(inv.id)
                                        .then(() => {
                                          setStaffInvites((prev) => prev.filter((item) => item.id !== inv.id));
                                          setInviteNotice(`Revoked account access for ${inv.email}.`);
                                          setNotice(`Revoked account access for ${inv.email}.`);
                                          return loadAll();
                                        })
                                        .catch((err) => {
                                          const errMsg = formatUserFacingError(err, 'Failed to revoke account.');
                                          setInviteError(errMsg);
                                          setError(errMsg);
                                        })
                                    }
                                    className="text-rose-600 font-bold hover:underline cursor-pointer"
                                  >
                                    Revoke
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
                      key="adm-staff-grid"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      transition={{ duration: 0.16 }}
                      className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5"
                    >
                      {staffInvites.map((inv, idx) => {
                        const matchedUser = users.find((u) => u.email.toLowerCase() === inv.email.toLowerCase());
                        return (
                          <motion.div
                            key={inv.id}
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.18, delay: Math.min(idx * 0.03, 0.2) }}
                            className={`mti-card-interactive rounded-2xl border p-4 flex flex-col justify-between gap-3 text-xs bg-gradient-to-br ${
                              inv.role === 'manager'
                                ? 'from-indigo-50/75 via-white to-violet-50/75 border-indigo-200/80'
                                : 'from-sky-50/75 via-white to-cyan-50/75 border-sky-200/80'
                            }`}
                          >
                            <div className="space-y-2">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="font-extrabold text-[#00026E] text-sm truncate">{inv.displayName}</p>
                                  <p className="font-mono text-[11px] text-slate-600 truncate">{inv.email}</p>
                                </div>
                                <span className={`px-2 py-0.5 rounded-lg font-extrabold uppercase text-[10px] shrink-0 ${
                                  inv.role === 'manager'
                                    ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white'
                                    : 'bg-gradient-to-r from-blue-600 to-cyan-600 text-white'
                                }`}>
                                  {inv.role}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {inv.department && (
                                  <span className="rounded-md bg-white/90 border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                    {inv.department}
                                  </span>
                                )}
                                {matchedUser && (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                    <KeyRound className="h-2.5 w-2.5" /> Direct Login Ready
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="pt-2.5 border-t border-slate-200/70 flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  void saveStaffInviteAdmin({
                                    email: inv.email,
                                    displayName: inv.displayName,
                                    role: inv.role,
                                    department: inv.department,
                                    active: !inv.active,
                                  }).then(loadAll)
                                }
                                className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${
                                  inv.active ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                                }`}
                              >
                                {inv.active ? 'Active' : 'Paused'}
                              </button>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setInviteForm({
                                      email: inv.email,
                                      displayName: inv.displayName,
                                      role: inv.role,
                                      department: inv.department || '',
                                      password: '',
                                      active: inv.active,
                                    })
                                  }
                                  className="rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 px-2.5 py-1 font-bold text-blue-700 cursor-pointer whitespace-nowrap"
                                >
                                  Set Password
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void deleteStaffInviteAdmin(inv.id)
                                      .then(() => {
                                        setStaffInvites((prev) => prev.filter((item) => item.id !== inv.id));
                                        setInviteNotice(`Revoked account access for ${inv.email}.`);
                                        setNotice(`Revoked account access for ${inv.email}.`);
                                        return loadAll();
                                      })
                                      .catch((err) => {
                                        const errMsg = formatUserFacingError(err, 'Failed to revoke account.');
                                        setInviteError(errMsg);
                                        setError(errMsg);
                                      })
                                  }
                                  className="rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 px-2.5 py-1 font-bold text-rose-600 cursor-pointer whitespace-nowrap"
                                >
                                  Revoke
                                </button>
                              </div>
                            </div>
                          </motion.div>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              )}
            </div>

            <div className="mti-fare-list-bg rounded-2xl border border-blue-200/75 p-5 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={usrSearch}
                    onChange={(e) => { setUsrSearch(e.target.value); setUsrPage(1); }}
                    placeholder="Search name, email, agency, license..."
                    className="mti-field-box mti-input-colorful rounded-xl px-3 py-1.5 text-xs min-w-[230px]"
                  />
                  <AnimatedSelectField
                    size="sm"
                    ariaLabel="Filter user roles"
                    value={usrRoleFilter}
                    onChange={(val) => { setUsrRoleFilter(val); setUsrPage(1); }}
                    options={[
                      { value: 'all', label: 'All Roles' },
                      { value: 'customer', label: 'Customer' },
                      { value: 'agent', label: 'Travel Agent (B2B)' },
                      { value: 'staff', label: 'Staff' },
                      { value: 'manager', label: 'Manager' },
                      { value: 'admin', label: 'Admin' },
                    ]}
                  />
                  <AnimatedSelectField
                    size="sm"
                    ariaLabel="Filter user status"
                    value={usrStatusFilter}
                    onChange={(val) => { setUsrStatusFilter(val); setUsrPage(1); }}
                    options={[
                      { value: 'all', label: 'All Statuses' },
                      { value: 'active', label: 'Active' },
                      { value: 'suspended', label: 'Suspended' },
                    ]}
                  />
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 border border-indigo-200/80 px-3 py-1 text-[11px] font-bold text-[#00026E]">
                  <Lock className="h-3 w-3 text-indigo-600" />
                  <span>Select Role, Tier or Status &amp; click <strong>Save &amp; Lock</strong> — locked permanently until edited again.</span>
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-[#F5F7FA] text-slate-500">
                    <tr>
                      <th className="p-2.5">User / Agency</th>
                      <th className="p-2.5">Club Tier</th>
                      <th className="p-2.5">Loyalty Pts</th>
                      <th className="p-2.5">Role</th>
                      <th className="p-2.5">Main Balance</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5 text-right">Save &amp; Wallet</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pagedUsers.items.map((u) => {
                      const baseTier: LoyaltyTier = u.loyaltyTier || 'Bronze';
                      const basePoints = u.loyaltyPoints ?? 120;
                      const baseDraft = {
                        role: u.role,
                        accountStatus: u.accountStatus,
                        loyaltyTier: baseTier,
                        agentCommissionPercent: u.agentCommissionPercent,
                      };
                      const draft = userRowDrafts[u.uid] ?? baseDraft;
                      const draftPoints = pointsDrafts[u.uid] ?? basePoints;
                      const isRowDirty =
                        draft.role !== u.role ||
                        draft.accountStatus !== u.accountStatus ||
                        draft.loyaltyTier !== baseTier ||
                        draftPoints !== basePoints;
                      const isSavingRow = savingUserUid === u.uid;
                      const isJustSavedRow = justSavedUserUid === u.uid;

                      return (
                      <tr
                        key={u.uid}
                        className={
                          isJustSavedRow
                            ? 'bg-emerald-50/70 transition-colors'
                            : isRowDirty
                              ? 'bg-amber-50/70 transition-colors'
                              : undefined
                        }
                      >
                        <td className="p-2.5">
                          <div className="flex items-center gap-2">
                            {u.avatarUrl ? (
                              <img src={u.avatarUrl} alt={u.displayName} className="h-8 w-8 rounded-lg object-cover shrink-0 border border-slate-200" />
                            ) : (
                              <div className="h-8 w-8 rounded-lg bg-[#00026E]/10 text-[#00026E] font-extrabold text-[11px] flex items-center justify-center shrink-0">
                                {(u.displayName || u.email || 'U').slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-bold text-[#00026E] truncate flex items-center gap-1.5">
                                <span className="truncate">{u.displayName}</span>
                                {u.role === 'agent' && (
                                  <span className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase shrink-0 ${
                                    u.agentStatus === 'approved'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : u.agentStatus === 'rejected'
                                        ? 'bg-rose-100 text-rose-800'
                                        : 'bg-amber-100 text-amber-800'
                                  }`}>
                                    {u.agentStatus || 'pending'}
                                  </span>
                                )}
                                {u.roleLockedByAdmin && (
                                  <span
                                    title="Role permanently locked by Admin"
                                    className="inline-flex items-center gap-0.5 rounded bg-indigo-50 border border-indigo-200/80 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700 shrink-0"
                                  >
                                    <Lock className="h-2.5 w-2.5" /> Locked
                                  </span>
                                )}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">{u.email}</p>
                              {u.agencyName && (
                                <p className="text-[10px] font-semibold text-emerald-700 truncate">
                                  {u.agencyName}{u.tradeLicenseNumber ? ` · TL: ${u.tradeLicenseNumber}` : ''}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="p-2.5">
                          <AnimatedSelectField
                            size="sm"
                            ariaLabel={`Loyalty tier for ${u.displayName}`}
                            value={draft.loyaltyTier}
                            onChange={(val) =>
                              setUserRowDrafts((prev) => {
                                const current = prev[u.uid] ?? baseDraft;
                                return {
                                  ...prev,
                                  [u.uid]: { ...current, loyaltyTier: val as LoyaltyTier },
                                };
                              })
                            }
                            options={[
                              { value: 'Bronze', label: 'Bronze' },
                              { value: 'Silver', label: 'Silver' },
                              { value: 'Gold', label: 'Gold' },
                              { value: 'Platinum', label: 'Platinum' },
                            ]}
                          />
                        </td>
                        <td className="p-2.5">
                          <input
                            type="number"
                            min={0}
                            disabled={!isAdmin}
                            value={draftPoints}
                            onChange={(e) =>
                              setPointsDrafts((prev) => ({
                                ...prev,
                                [u.uid]: Number(e.target.value),
                              }))
                            }
                            className="mti-field-box mti-input-colorful w-20 rounded-lg px-2 py-1 text-xs font-bold tabular-nums"
                          />
                        </td>
                        <td className="p-2.5">
                          <AnimatedSelectField
                            size="sm"
                            ariaLabel={`Role for ${u.displayName}`}
                            value={draft.role}
                            onChange={(val) =>
                              setUserRowDrafts((prev) => {
                                const current = prev[u.uid] ?? baseDraft;
                                return {
                                  ...prev,
                                  [u.uid]: { ...current, role: val as UserRole },
                                };
                              })
                            }
                            options={[
                              { value: 'customer', label: 'Customer' },
                              { value: 'agent', label: 'Agent (B2B)' },
                              { value: 'staff', label: 'Staff' },
                              { value: 'manager', label: 'Manager' },
                              { value: 'admin', label: 'Admin' },
                            ]}
                          />
                        </td>
                        <td className="p-2.5 font-extrabold text-emerald-700 tabular-nums whitespace-nowrap">
                          {formatPrice(Number(u.walletBalance ?? 0), 'USD')}
                        </td>
                        <td className="p-2.5">
                          <button
                            type="button"
                            disabled={!isAdmin}
                            onClick={() =>
                              setUserRowDrafts((prev) => {
                                const current = prev[u.uid] ?? baseDraft;
                                return {
                                  ...prev,
                                  [u.uid]: {
                                    ...current,
                                    accountStatus: current.accountStatus === 'active' ? 'suspended' : 'active',
                                  },
                                };
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer transition-colors ${
                              draft.accountStatus === 'active'
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                : 'bg-rose-100 text-rose-800 hover:bg-rose-200'
                            }`}
                          >
                            {draft.accountStatus}
                          </button>
                        </td>
                        <td className="p-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {isAdmin && (
                              <motion.button
                                type="button"
                                whileHover={{ scale: isSavingRow ? 1 : 1.04 }}
                                whileTap={{ scale: isSavingRow ? 1 : 0.96 }}
                                disabled={isSavingRow}
                                onClick={async () => {
                                  setError('');
                                  setNotice('');
                                  setSavingUserUid(u.uid);
                                  try {
                                    const savedProfile = await updateUserRoleAndStatusAdmin(u, {
                                      role: draft.role,
                                      accountStatus: draft.accountStatus,
                                      loyaltyTier: draft.loyaltyTier,
                                      loyaltyPoints: draftPoints,
                                      ...(draft.role === 'agent'
                                        ? {
                                            agentStatus: 'approved',
                                            agentCommissionPercent:
                                              draft.agentCommissionPercent ?? settings.agentDiscountPercent ?? 6,
                                          }
                                        : {}),
                                    });
                                    setUsers((prev) =>
                                      prev.map((row) => (row.uid === u.uid ? savedProfile : row)),
                                    );
                                    setPointsDrafts((prev) => ({
                                      ...prev,
                                      [u.uid]: savedProfile.loyaltyPoints ?? draftPoints,
                                    }));
                                    setUserRowDrafts((prev) => {
                                      const next = { ...prev };
                                      delete next[u.uid];
                                      return next;
                                    });
                                    setJustSavedUserUid(u.uid);
                                    window.setTimeout(() => {
                                      setJustSavedUserUid((cur) => (cur === u.uid ? null : cur));
                                    }, 3500);
                                    if (u.uid === firebaseUser?.uid) {
                                      await refreshProfile();
                                    }
                                    if (u.uid !== firebaseUser?.uid || savedProfile.role === 'admin') {
                                      void fetchAllUsersAdmin().then(setUsers).catch(() => undefined);
                                      void fetchAuditLogsAdmin().then(setAuditLogs).catch(() => undefined);
                                    }
                                    setNotice(
                                      `Saved & locked ${u.email} as ${savedProfile.role} (${savedProfile.accountStatus}).`,
                                    );
                                  } catch (err) {
                                    setError(formatUserFacingError(err, 'Failed to save user changes.'));
                                  } finally {
                                    setSavingUserUid(null);
                                  }
                                }}
                                className={`mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[11px] font-extrabold text-white cursor-pointer transition-all shadow-xs ${
                                  isJustSavedRow
                                    ? 'bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-500 shadow-sm ring-2 ring-emerald-200'
                                    : isRowDirty
                                      ? 'bg-gradient-to-r from-[#00026E] via-indigo-600 to-violet-600 shadow-sm ring-2 ring-[#FCCD03]'
                                      : 'bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-600 opacity-95 hover:opacity-100'
                                } disabled:opacity-60`}
                              >
                                {isSavingRow ? (
                                  <InlineSpinner size="xs" tone="gold" />
                                ) : isJustSavedRow ? (
                                  <CheckCircle2 className="h-3.5 w-3.5 text-white" />
                                ) : isRowDirty ? (
                                  <Sparkles className="h-3.5 w-3.5 text-[#FCCD03]" />
                                ) : (
                                  <Lock className="h-3 w-3 text-[#FCCD03]" />
                                )}
                                <span>
                                  {isSavingRow
                                    ? 'Saving...'
                                    : isJustSavedRow
                                      ? 'Saved ✓'
                                      : 'Save'}
                                </span>
                              </motion.button>
                            )}
                            <button
                              type="button"
                              onClick={() => setAdjustWalletUser(u)}
                              className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1.5 text-[11px] font-bold text-emerald-800 cursor-pointer"
                            >
                              <Wallet className="h-3 w-3" /> Wallet
                            </button>
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500 pt-2">
                <span>Showing page {pagedUsers.currentPage} of {pagedUsers.totalPages} ({pagedUsers.totalItems} total)</span>
                <div className="flex gap-1.5">
                  <button type="button" disabled={pagedUsers.currentPage <= 1} onClick={() => setUsrPage((p) => p - 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Prev</button>
                  <button type="button" disabled={pagedUsers.currentPage >= pagedUsers.totalPages} onClick={() => setUsrPage((p) => p + 1)} className="rounded border px-2.5 py-1 disabled:opacity-40 cursor-pointer">Next</button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* DEDICATED TAB: MANUAL PAYMENT GATEWAYS & BANK ACCOUNTS */}
        {tab === 'gateways' && (
          <div className="mti-panel-enter w-full">
            <AdminPaymentGatewaysPanel
              settings={settingsDraft}
              saving={saving}
              onSaveGateways={handleSaveManualGateways}
            />
          </div>
        )}

        {/* DEDICATED TAB: ANDROID KOTLIN APK DOWNLOAD CENTER */}
        {tab === 'apk' && (
          <div className="mti-panel-enter w-full">
            <AdminApkPanel />
          </div>
        )}

        {/* TAB 9: SETTINGS, STOREFRONT CMS & IMMUTABLE AUDIT LOGS (Audit Logs at bottom, all other options full-width & larger) */}
        {tab === 'settings' && (
          <div className="mti-panel-enter space-y-6 w-full">
            <form onSubmit={handleSaveSettings} className="w-full space-y-6 text-sm">
              {/* Brand & Contact */}
              <div className="mti-fare-list-bg rounded-2xl border border-blue-200/75 p-6 sm:p-7 space-y-4 shadow-xs">
                <div className="flex items-center gap-2.5 text-[#00026E]">
                  <Globe className="h-5 w-5" />
                  <h2 className="text-base sm:text-lg font-extrabold">Brand Identity, Contact &amp; Bank Details</h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Company Full Name</label>
                    <input type="text" value={settingsDraft.companyName} onChange={(e) => setSettingsDraft({ ...settingsDraft, companyName: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Short Brand Name (Logo Lockup)</label>
                    <input type="text" maxLength={24} value={settingsDraft.brandShortName || 'MTI'} onChange={(e) => setSettingsDraft({ ...settingsDraft, brandShortName: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Support Email</label>
                    <input type="email" value={settingsDraft.supportEmail} onChange={(e) => setSettingsDraft({ ...settingsDraft, supportEmail: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Support Hotline</label>
                    <input type="text" value={settingsDraft.supportPhone || ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, supportPhone: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">WhatsApp Desk Number</label>
                    <input type="text" value={settingsDraft.whatsappNumber || ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, whatsappNumber: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Experience Center 1</label>
                    <input type="text" value={settingsDraft.officeAddress1 || ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, officeAddress1: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Experience Center 2</label>
                    <input type="text" value={settingsDraft.officeAddress2 || ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, officeAddress2: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Experience Center 3</label>
                    <input type="text" value={settingsDraft.officeAddress3 || ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, officeAddress3: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">NPSB / Bank Transfer Account Details</label>
                    <textarea rows={3} value={settingsDraft.bankAccountInfo || ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, bankAccountInfo: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                </div>
              </div>

              {/* Storefront CMS */}
              <div className="mti-fare-list-bg rounded-2xl border border-blue-200/75 p-6 sm:p-7 space-y-4 shadow-xs">
                <div className="flex items-center gap-2.5 text-[#00026E]">
                  <Sliders className="h-5 w-5" />
                  <h2 className="text-base sm:text-lg font-extrabold">Storefront CMS Copy &amp; Feature Toggles</h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Top Announcement Banner</label>
                    <input type="text" value={settingsDraft.announcementBanner || ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, announcementBanner: e.target.value })} placeholder="Optional alert strip across storefront..." className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Hero Headline</label>
                    <input type="text" value={settingsDraft.heroHeadline || ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, heroHeadline: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Hero Subtitle</label>
                    <textarea rows={2} value={settingsDraft.heroSubtitle || ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, heroSubtitle: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Story Tag</label>
                    <input type="text" value={settingsDraft.storyTag || ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, storyTag: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Story Showcase Title</label>
                    <input type="text" value={settingsDraft.storyTitle || ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, storyTitle: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Story Showcase Subtitle</label>
                    <input type="text" value={settingsDraft.storySubtitle || ''} onChange={(e) => setSettingsDraft({ ...settingsDraft, storySubtitle: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100">
                  <p className="text-sm font-extrabold text-slate-700 mb-2.5">Active Storefront Service Modules</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    {(
                      [
                        ['enableFlights', 'Flights Engine'],
                        ['enableHotels', 'Hotels Engine'],
                        ['enableTours', 'Tours & Packages'],
                        ['enableVisa', 'Visa Assistance'],
                        ['enableGiftCards', 'Gift Cards'],
                      ] as const
                    ).map(([key, label]) => (
                      <label key={key} className="inline-flex items-center gap-2.5 rounded-xl border border-indigo-100 bg-[#F5F7FA] px-4 py-3 text-xs sm:text-sm font-bold text-[#00026E] cursor-pointer hover:border-indigo-300">
                        <input
                          type="checkbox"
                          className="h-4 w-4"
                          checked={settingsDraft[key] !== false}
                          onChange={(e) => setSettingsDraft({ ...settingsDraft, [key]: e.target.checked })}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              {/* Multi-API Key Pool, Auto-Failover & Credit Exhaustion Control Console */}
              <div className="mti-fare-list-bg rounded-2xl border border-blue-200/75 p-6 sm:p-7 space-y-5 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="h-11 w-11 rounded-xl bg-[#00026E] text-[#FCCD03] flex items-center justify-center shrink-0">
                      <KeyRound className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-base sm:text-lg font-extrabold text-[#00026E]">
                        Multi-API Key Pool &amp; Credit-Exhaustion Auto-Failover Console
                      </h2>
                      <p className="text-xs text-slate-500">
                        Manage server-secured credential slots across Duffel API v2, APIHiver, and Booking with zero-downtime failover.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={loadingPoolStatus || slotActionBusy !== null}
                      onClick={() => void loadApiPoolStatus()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-[#00026E] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className={`h-4 w-4 ${loadingPoolStatus ? 'animate-spin' : ''}`} />
                      <span>Sync Pool</span>
                    </button>
                    <button
                      type="button"
                      disabled={slotActionBusy !== null}
                      onClick={() => void runSlotAction('restore_all')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-emerald-800 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      <RotateCcw className="h-4 w-4" />
                      <span>Restore All Keys</span>
                    </button>
                    <button
                      type="button"
                      disabled={clearingApiCache}
                      onClick={clearApiHiverCache}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-[#00026E] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                    >
                      <RefreshCw className={`h-4 w-4 ${clearingApiCache ? 'animate-spin' : ''}`} />
                      <span>Clear Cache</span>
                    </button>
                    <button
                      type="button"
                      disabled={probingApis}
                      onClick={() => void runApiProbe({ fresh: true })}
                      className="mti-btn-colorful mti-cta-sheen inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00026E] via-indigo-700 to-cyan-600 px-4 py-2.5 text-xs sm:text-sm font-extrabold text-white whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 shadow-xs"
                    >
                      {probingApis ? <InlineSpinner size="xs" tone="gold" /> : <Zap className="h-4 w-4 text-[#FCCD03]" />}
                      <span>{probingApis ? 'Running Engine...' : 'Run Live Test'}</span>
                    </button>
                  </div>
                </div>

                {/* Routing Policy Controls */}
                <div className="rounded-xl border border-slate-200/80 bg-[#F5F7FA] p-4 space-y-3.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block mb-2">
                        Multi-Key Routing Strategy
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {(
                          [
                            ['priority_cascade', 'Priority Cascade'],
                            ['quota_balanced', 'Quota-Balanced'],
                            ['round_robin', 'Round-Robin'],
                          ] as Array<[ApiRoutingMode, string]>
                        ).map(([modeId, modeLabel]) => {
                          const selected = (settingsDraft.apiRoutingMode ?? 'priority_cascade') === modeId;
                          return (
                            <button
                              key={modeId}
                              type="button"
                              onClick={() => {
                                setSettingsDraft({ ...settingsDraft, apiRoutingMode: modeId });
                                void syncPoolConfigToServer({ routingMode: modeId });
                              }}
                              className={`rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                                selected
                                  ? 'bg-[#00026E] text-[#FCCD03] border-[#00026E]'
                                  : 'bg-white text-[#00026E] border-slate-200 hover:border-[#00026E]'
                              }`}
                            >
                              {modeLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 block mb-2">
                        Primary Search Engine Preference
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {(
                          [
                            ['auto', 'Auto Cascade'],
                            ['duffel', 'Duffel Flight API v2'],
                            ['apihiver', 'APIHiver Telemetry'],
                          ] as Array<[ApiPreferProvider, string]>
                        ).map(([provId, provLabel]) => {
                          const selected = (settingsDraft.apiPreferProvider ?? 'auto') === provId;
                          return (
                            <button
                              key={provId}
                              type="button"
                              onClick={() => {
                                setSettingsDraft({ ...settingsDraft, apiPreferProvider: provId });
                                void syncPoolConfigToServer({ preferProvider: provId });
                              }}
                              className={`rounded-xl px-3.5 py-2 text-xs sm:text-sm font-bold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                                selected
                                  ? 'bg-[#00026E] text-[#FCCD03] border-[#00026E]'
                                  : 'bg-white text-[#00026E] border-slate-200 hover:border-[#00026E]'
                              }`}
                            >
                              {provLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-200/80 text-xs sm:text-sm">
                    <label className="inline-flex items-center gap-2.5 font-bold text-[#00026E] cursor-pointer">
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={settingsDraft.apiAutoFailover !== false}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setSettingsDraft({ ...settingsDraft, apiAutoFailover: checked });
                          void syncPoolConfigToServer({ autoFailover: checked });
                        }}
                      />
                      <span>Auto-Failover immediately when credit/quota reaches 0 (HTTP 402 / 429 / 403)</span>
                    </label>
                    <span className="text-xs font-semibold text-slate-600 tabular-nums">
                      {(apiPoolSummary ?? apiReport?.pool)?.configuredSlots ?? 0} Configured ·{' '}
                      {(apiPoolSummary ?? apiReport?.pool)?.healthySlots ?? 0} Healthy ·{' '}
                      {(apiPoolSummary ?? apiReport?.pool)?.totalFailovers ?? 0} Failovers
                    </span>
                  </div>
                </div>

                {/* Live Server Key Slots Inventory */}
                <div className="space-y-2.5">
                  <AnimatePresence initial={false}>
                    {((apiPoolSummary ?? apiReport?.pool)?.slots ?? []).map((slot: ApiKeySlotSnapshot) => {
                      const statusColor =
                        slot.status === 'active'
                          ? 'text-emerald-700'
                          : slot.status === 'standby'
                            ? 'text-[#00026E]'
                            : slot.status === 'exhausted'
                              ? 'text-rose-700'
                              : slot.status === 'cooldown'
                                ? 'text-amber-700'
                                : 'text-slate-400';
                      const quotaPct =
                        typeof slot.quotaLimit === 'number' && slot.quotaLimit > 0
                          ? Math.max(
                              2,
                              Math.min(100, Math.round(((slot.quotaRemaining ?? 0) / slot.quotaLimit) * 100)),
                            )
                          : null;
                      return (
                        <motion.div
                          key={slot.slotId}
                          layout="position"
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -4 }}
                          transition={{ duration: 0.18 }}
                          className={`rounded-xl border p-4 transition-colors ${
                            slot.status === 'exhausted'
                              ? 'border-rose-200 bg-rose-50/40'
                              : slot.status === 'active'
                                ? 'border-emerald-200 bg-emerald-50/35'
                                : 'border-slate-200 bg-white'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2 text-sm">
                                <span className="font-mono font-extrabold text-[#00026E] tabular-nums">
                                  #{slot.priority}
                                </span>
                                <strong className="text-[#00026E]">{slot.label}</strong>
                                <span className={`font-extrabold uppercase text-[11px] tracking-wider ${statusColor}`}>
                                  {slot.status}
                                </span>
                              </div>
                              <p className="text-xs font-mono text-slate-600 tabular-nums truncate">
                                {slot.envVarName} · Key {slot.maskedFingerprint} · {slot.requestsServed} req ·{' '}
                                {slot.failoverCount} failovers
                                {typeof slot.latencyMs === 'number' ? ` · ${slot.latencyMs}ms` : ''}
                                {typeof slot.lastStatus === 'number' ? ` · HTTP ${slot.lastStatus}` : ''}
                              </p>
                              {slot.exhaustedReason && (
                                <p className="text-xs font-bold text-rose-700 flex items-center gap-1">
                                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                  <span>{slot.exhaustedReason}</span>
                                </p>
                              )}
                            </div>

                            {/* Per-Slot Controls */}
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <button
                                type="button"
                                disabled={!slot.configured || slotActionBusy !== null}
                                onClick={() => void runSlotAction('probe_slot', slot.slotId)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-[#00026E] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
                              >
                                <Zap className="h-3.5 w-3.5 text-[#FCCD03]" />
                                <span>Probe</span>
                              </button>
                              <button
                                type="button"
                                disabled={!slot.configured || slot.priority === 1 || slotActionBusy !== null}
                                onClick={() => void runSlotAction('make_primary', slot.slotId)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-[#00026E] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
                              >
                                <ArrowUpCircle className="h-3.5 w-3.5" />
                                <span>Make #1</span>
                              </button>
                              <button
                                type="button"
                                disabled={!slot.configured || slotActionBusy !== null}
                                onClick={() => void runSlotAction('toggle_enabled', slot.slotId)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
                              >
                                {slot.enabled ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                                <span>{slot.enabled ? 'Pause' : 'Enable'}</span>
                              </button>
                              {slot.status === 'exhausted' || slot.status === 'cooldown' ? (
                                <button
                                  type="button"
                                  disabled={!slot.configured || slotActionBusy !== null}
                                  onClick={() => void runSlotAction('restore_slot', slot.slotId)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-800 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  <span>Restore</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!slot.configured || slotActionBusy !== null}
                                  onClick={() => void runSlotAction('simulate_exhaustion', slot.slotId)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-800 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45"
                                >
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  <span>Test Failover</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {quotaPct !== null && slot.quotaLimit && (
                            <div className="mt-2.5 space-y-1">
                              <div className="flex items-center justify-between text-[11px] font-bold text-slate-600 tabular-nums">
                                <span>Monthly Quota Balance</span>
                                <span className="text-[#00026E]">
                                  {slot.quotaRemaining ?? 0} / {slot.quotaLimit}
                                </span>
                              </div>
                              <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all duration-300 ${
                                    quotaPct < 15 ? 'bg-rose-600' : 'bg-[#00026E]'
                                  }`}
                                  style={{ width: `${quotaPct}%` }}
                                />
                              </div>
                            </div>
                          )}
                        </motion.div>
                      );
                    })}
                  </AnimatePresence>

                  {((apiPoolSummary ?? apiReport?.pool)?.slots ?? []).length === 0 && (
                    <div className="rounded-xl bg-[#F5F7FA] border border-slate-200/80 p-3.5 text-xs text-slate-600 flex items-center justify-between">
                      <span>Loading server credential slots via Firebase Admin Bearer token...</span>
                      <button
                        type="button"
                        onClick={() => void loadApiPoolStatus()}
                        className="font-bold text-[#00026E] underline cursor-pointer"
                      >
                        Retry
                      </button>
                    </div>
                  )}
                </div>

                <p className="text-xs text-slate-500">
                  Security note: Raw API secrets are read exclusively on the backend from environment variables (for example{' '}
                  <code className="font-mono text-[#00026E]">DUFFEL_ACCESS_TOKEN</code>,{' '}
                  <code className="font-mono text-[#00026E]">DUFFEL_ACCESS_TOKEN_2</code>,{' '}
                  <code className="font-mono text-[#00026E]">APIHIVER_API_KEY</code>,{' '}
                  <code className="font-mono text-[#00026E]">BOOKING_RAPIDAPI_KEY_2</code>) and never enter browser storage.
                </p>
              </div>

              {/* Flight Search, Multi-City & GDS Controls */}
              <div className="mti-fare-list-bg rounded-2xl border border-blue-200/75 p-6 sm:p-7 space-y-4 shadow-xs">
                <div className="flex items-center gap-2.5 text-[#00026E]">
                  <Plane className="h-5 w-5" />
                  <h2 className="text-base sm:text-lg font-extrabold">Flight Search, Multi-City &amp; GDS Engine Controls</h2>
                </div>
                <p className="text-xs text-slate-500">
                  Maintain Multi-City search availability, maximum flight legs, and GDS booking-class (RBD) matrix display across the storefront.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="inline-flex items-center gap-2.5 rounded-xl border border-indigo-100 bg-[#F5F7FA] px-4 py-3 text-xs sm:text-sm font-bold text-[#00026E] cursor-pointer">
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      checked={settingsDraft.enableMultiCityFlights !== false}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, enableMultiCityFlights: e.target.checked })}
                    />
                    Enable Multi-City Flight Search
                  </label>
                  <label className="inline-flex items-center gap-2.5 rounded-xl border border-indigo-100 bg-[#F5F7FA] px-4 py-3 text-xs sm:text-sm font-bold text-[#00026E] cursor-pointer">
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      checked={settingsDraft.enableGdsClassMatrix !== false}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, enableGdsClassMatrix: e.target.checked })}
                    />
                    Show GDS Booking-Class (RBD) Matrix
                  </label>
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Max Multi-City Flight Legs</label>
                    <AnimatedSelectField
                      size="md"
                      ariaLabel="Max multi-city flight legs"
                      value={String(settingsDraft.multiCityMaxLegs ?? 4)}
                      onChange={(val) => setSettingsDraft({ ...settingsDraft, multiCityMaxLegs: Number(val) })}
                      options={[
                        { value: '2', label: '2 Legs (1 Extra City)' },
                        { value: '3', label: '3 Legs (2 Extra Cities)' },
                        { value: '4', label: '4 Legs (3 Extra Cities)' },
                      ]}
                    />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Default GDS RBD Sort Order</label>
                    <AnimatedSelectField
                      size="md"
                      ariaLabel="Default GDS sort order"
                      value={settingsDraft.gdsDefaultSortOrder ?? 'lowest_first'}
                      onChange={(val) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          gdsDefaultSortOrder: val as 'lowest_first' | 'cabin_order',
                        })
                      }
                      options={[
                        { value: 'lowest_first', label: 'Lowest Fare First (Recommended)' },
                        { value: 'cabin_order', label: 'Cabin Order (ECO → PEC → BUS → FST)' },
                      ]}
                    />
                  </div>
                </div>
              </div>

              {/* Payment Gateway & Checkout Methods Control */}
              <div className="mti-fare-list-bg rounded-2xl border border-blue-200/75 p-6 sm:p-7 space-y-4 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-[#00026E]">
                    <CreditCard className="h-5 w-5" />
                    <h2 className="text-base sm:text-lg font-extrabold">Payment Gateways &amp; Checkout Channels</h2>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="text-xs font-bold text-slate-500">
                      {(settingsDraft.enabledPaymentMethods ?? DEFAULT_BUSINESS_SETTINGS.enabledPaymentMethods ?? []).length} / {PAYMENT_METHODS.length} Active
                    </span>
                    <button
                      type="button"
                      onClick={() => setTab('gateways')}
                      className="mti-btn-colorful mti-cta-sheen rounded-xl px-3.5 py-1.5 text-xs font-extrabold text-[#00026E] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Add / Edit Bank Accounts ({manualGatewaysCount})
                    </button>
                  </div>
                </div>
                <p className="text-xs text-slate-500">
                  Choose which live payment channels appear at MTI Checkout, or click <strong>Add / Edit Bank Accounts</strong> to manually add custom bank accounts, MFS wallets, and agent/user gateways.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {PAYMENT_METHODS.map((pm) => {
                    const currentEnabled =
                      settingsDraft.enabledPaymentMethods ??
                      DEFAULT_BUSINESS_SETTINGS.enabledPaymentMethods ??
                      [];
                    const checked = currentEnabled.includes(pm.id);
                    return (
                      <label
                        key={pm.id}
                        className={`flex items-center gap-3 rounded-xl border p-3.5 cursor-pointer transition-colors ${
                          checked
                            ? 'border-[#00026E] bg-blue-50/45 shadow-xs'
                            : 'border-slate-200 bg-[#F5F7FA] opacity-75'
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="h-4 w-4"
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? Array.from(new Set([...currentEnabled, pm.id]))
                              : currentEnabled.filter((id) => id !== pm.id);
                            setSettingsDraft({
                              ...settingsDraft,
                              enabledPaymentMethods: next.length > 0 ? next : [pm.id],
                            });
                          }}
                        />
                        <PaymentLogo id={pm.brandId} size="md" />
                        <div className="min-w-0">
                          <span className="block text-xs sm:text-sm font-bold text-[#00026E] truncate">{pm.label}</span>
                          <span className="block text-[11px] text-slate-500 truncate">{pm.sub}</span>
                        </div>
                      </label>
                    );
                  })}
                </div>
                <div className="rounded-xl border border-slate-200 bg-[#F5F7FA] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs sm:text-sm font-extrabold text-[#00026E]">Accepted Card Networks (Card &amp; 0% EMI Checkout)</h3>
                      <p className="text-[11px] text-slate-500">
                        Allow Visa, Mastercard, American Express, DBBL Nexus, or Any Bank / International Card at checkout.
                      </p>
                    </div>
                    <span className="text-xs font-bold text-[#00026E]">
                      {(settingsDraft.enabledCardNetworks ?? DEFAULT_BUSINESS_SETTINGS.enabledCardNetworks ?? []).length} / {CARD_NETWORK_OPTIONS.length} Enabled
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                    {CARD_NETWORK_OPTIONS.map((cn) => {
                      const currentCards =
                        settingsDraft.enabledCardNetworks ??
                        DEFAULT_BUSINESS_SETTINGS.enabledCardNetworks ??
                        [];
                      const checked = currentCards.includes(cn.id);
                      return (
                        <label
                          key={cn.id}
                          className={`flex items-center gap-2 rounded-xl border p-3 cursor-pointer transition-colors ${
                            checked
                              ? 'border-[#00026E] bg-white shadow-xs'
                              : 'border-slate-200 bg-slate-100/70 opacity-70'
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="h-4 w-4"
                            checked={checked}
                            onChange={(e) => {
                              const next = e.target.checked
                                ? Array.from(new Set([...currentCards, cn.id]))
                                : currentCards.filter((id) => id !== cn.id);
                              setSettingsDraft({
                                ...settingsDraft,
                                enabledCardNetworks: next.length > 0 ? next : [cn.id],
                              });
                            }}
                          />
                          <PaymentLogo id={cn.id} size="sm" />
                          <span className="text-xs font-bold text-[#00026E] truncate">{cn.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Checkout Payment Gateway Note</label>
                  <input
                    type="text"
                    maxLength={350}
                    value={settingsDraft.paymentGatewayNote || ''}
                    onChange={(e) => setSettingsDraft({ ...settingsDraft, paymentGatewayNote: e.target.value })}
                    placeholder="Instant SSLCommerz / MFS / NPSB verification banner note..."
                    className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm"
                  />
                </div>
              </div>

              {/* Pricing, Currency & System Controls */}
              <div className="mti-fare-list-bg rounded-2xl border border-blue-200/75 p-6 sm:p-7 space-y-4 shadow-xs">
                <h2 className="text-base sm:text-lg font-extrabold text-[#00026E]">Pricing, Currency, Markups &amp; System Access</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Default Currency</label>
                    <AnimatedSelectField
                      size="md"
                      ariaLabel="Default platform currency"
                      value={settingsDraft.defaultCurrency}
                      onChange={(val) => setSettingsDraft({ ...settingsDraft, defaultCurrency: val })}
                      options={[
                        { value: 'BDT', label: 'BDT (৳)' },
                        { value: 'USD', label: 'USD ($)' },
                      ]}
                    />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">1 USD = ? BDT</label>
                    <input type="number" min={1} value={settingsDraft.exchangeRateBdt ?? 120} onChange={(e) => setSettingsDraft({ ...settingsDraft, exchangeRateBdt: Number(e.target.value) })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Tax Rate (%)</label>
                    <input type="number" step="0.1" min={0} value={settingsDraft.taxPercent} onChange={(e) => setSettingsDraft({ ...settingsDraft, taxPercent: Number(e.target.value) })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Flight Markup (%)</label>
                    <input type="number" step="0.1" min={0} value={settingsDraft.flightMarkupPercent} onChange={(e) => setSettingsDraft({ ...settingsDraft, flightMarkupPercent: Number(e.target.value) })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Hotel Markup (%)</label>
                    <input type="number" step="0.1" min={0} value={settingsDraft.hotelMarkupPercent} onChange={(e) => setSettingsDraft({ ...settingsDraft, hotelMarkupPercent: Number(e.target.value) })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-slate-700 mb-1.5">Flat Service Fee (USD)</label>
                    <input type="number" step="0.5" min={0} value={settingsDraft.serviceFeeFlat} onChange={(e) => setSettingsDraft({ ...settingsDraft, serviceFeeFlat: Number(e.target.value) })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs sm:text-sm font-bold text-emerald-800 mb-1.5">Default Agent Base Discount (% — Flights &amp; Hotels)</label>
                    <input type="number" step="0.5" min={0} max={50} value={settingsDraft.agentDiscountPercent ?? 6} onChange={(e) => setSettingsDraft({ ...settingsDraft, agentDiscountPercent: Number(e.target.value) })} className="mti-field-box mti-input-colorful w-full rounded-xl px-4 py-3 text-sm font-bold" />
                    <p className="mt-1 text-[11px] font-medium text-emerald-700">Applies to Base Fare / Room Rate only. Taxes &amp; Fees remain unchanged.</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-6 pt-2 text-sm">
                  <label className="inline-flex items-center gap-2.5 font-bold text-rose-700 cursor-pointer">
                    <input type="checkbox" className="h-4 w-4" checked={settingsDraft.maintenanceMode} onChange={(e) => setSettingsDraft({ ...settingsDraft, maintenanceMode: e.target.checked })} /> Maintenance Mode
                  </label>
                  <label className="inline-flex items-center gap-2.5 font-bold text-[#00026E] cursor-pointer">
                    <input type="checkbox" className="h-4 w-4" checked={settingsDraft.allowNewRegistrations} onChange={(e) => setSettingsDraft({ ...settingsDraft, allowNewRegistrations: e.target.checked })} /> Allow New Traveler Signups
                  </label>
                  <label className="inline-flex items-center gap-2.5 font-bold text-emerald-800 cursor-pointer">
                    <input type="checkbox" className="h-4 w-4 accent-emerald-600" checked={settingsDraft.enableAgentProgram !== false} onChange={(e) => setSettingsDraft({ ...settingsDraft, enableAgentProgram: e.target.checked })} /> Enable B2B Travel Agent Program &amp; Net Fares
                  </label>
                </div>
                <div className="rounded-xl bg-[#F5F7FA] border border-slate-200 p-4 sm:p-5 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-[#00026E]">
                        UI Animation &amp; Motion Engine (Search Boxes, Airlines, Flags &amp; Loaders)
                      </h3>
                      <p className="text-xs text-slate-500">
                        Control live animation energy across airline emblems, silk flags, search inputs, CTA sheen, and loaders.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg px-3 py-1.5">
                      <AirlineLogo code="EK" name="Emirates" size="xs" />
                      <CountryFlag countryCode="BD" countryName="Bangladesh" size="sm" />
                      <InlineSpinner size="xs" tone="navy" />
                      <span className="text-[11px] font-bold text-[#00026E]">Live Preview</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {(
                      [
                        ['dynamic', 'Dynamic Aviation', 'Full airline sheen, flag wave, radar loader & CTA sweep'],
                        ['balanced', 'Balanced Studio', 'Gentle cadence with subtle hover lift & crisp transitions'],
                        ['calm', 'Calm / Accessible', 'Static crests & badges, keeps progress spinners active'],
                      ] as const
                    ).map(([modeVal, modeTitle, modeDesc]) => {
                      const activeMode = motionMode === modeVal;
                      return (
                        <button
                          key={modeVal}
                          type="button"
                          onClick={() => {
                            setMotionModeState(modeVal);
                            applyMotionMode(modeVal);
                            setNotice(`UI Motion preset updated to "${modeTitle}".`);
                          }}
                          className={`mti-card-interactive text-left rounded-xl border p-3.5 sm:p-4 cursor-pointer ${
                            activeMode
                              ? 'bg-[#00026E] text-white border-[#00026E]'
                              : 'bg-white text-slate-700 border-slate-200'
                          }`}
                        >
                          <span className={`block text-sm font-extrabold ${activeMode ? 'text-[#FCCD03]' : 'text-[#00026E]'}`}>
                            {modeTitle}
                          </span>
                          <span className={`block text-xs mt-1 ${activeMode ? 'text-blue-100' : 'text-slate-500'}`}>
                            {modeDesc}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {isAdmin && (
                  <button
                    type="submit"
                    disabled={saving}
                    className="mti-btn-colorful w-full rounded-2xl py-4 text-sm sm:text-base font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {saving && <InlineSpinner size="sm" tone="navy" />}
                    <span>{saving ? 'Saving Controls...' : 'Save Brand, CMS, Service Toggles & Pricing'}</span>
                  </button>
                )}
              </div>
            </form>

            {/* Immutable Audit Logs — Moved cleanly to the very bottom */}
            <div className="w-full mti-fare-list-bg rounded-2xl border border-blue-200/75 p-5 sm:p-6 space-y-3 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm sm:text-base font-extrabold text-[#00026E]">Immutable Audit Logs</h2>
                <span className="text-[11px] font-bold text-slate-500">
                  {auditLogs.length} recorded event{auditLogs.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-100 text-xs">
                {auditLogs.length === 0 ? (
                  <p className="text-slate-500 py-4">No audit events recorded yet.</p>
                ) : (
                  auditLogs.map((log) => (
                    <div key={log.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                      <div>
                        <span className="font-bold text-[#00026E]">{log.action}</span>
                        <p className="text-slate-600 mt-0.5">{log.summary}</p>
                        <p className="text-[11px] text-slate-400">By {log.actorEmail}</p>
                      </div>
                      <span className="text-[11px] font-normal text-slate-400 shrink-0">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB: WALLET & ADVANCE DEPOSITS DESK */}
        {tab === 'wallet' && (
          <DeskWalletPanel
            roleLabel="MTI Super Admin Desk"
            canConfirmDeposits={true}
            users={users}
            bookings={bookings}
            walletTxs={walletTxs}
            formatPrice={formatPrice}
            onReload={loadAll}
            onNotice={setNotice}
            onError={setError}
          />
        )}

        {/* MODAL: ISSUE & DELIVER PNR / E-TICKET NUMBER */}
        {deliveringBooking &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              className="fixed inset-0 z-[80] bg-slate-950/65 backdrop-blur-[3px] flex items-center justify-center p-4"
              onClick={() => !saving && setDeliveringBooking(null)}
            >
              <form
                onSubmit={handleDeliverTicket}
                onClick={(e) => e.stopPropagation()}
                className="mti-modal-colorful w-full max-w-2xl max-h-[90dvh] overflow-hidden flex flex-col text-xs"
              >
                <div className="mti-colorful-top-ribbon shrink-0" aria-hidden="true" />
                <div className="mti-drawer-header-colorful px-6 py-4 text-white flex items-center justify-between shrink-0">
                  <div className="flex items-center gap-2.5">
                    <span className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#FCCD03] to-amber-300 text-[#00026E] flex items-center justify-center shadow-xs">
                      <Ticket className="h-5 w-5" />
                    </span>
                    <div>
                      <span className="text-[11px] font-bold text-[#FCCD03] uppercase tracking-wider">Flight Ticket Issuance &amp; Delivery</span>
                      <h3 className="text-base font-extrabold text-white">
                        {deliveringBooking.bookingRef} · {deliveringBooking.customerName}
                      </h3>
                    </div>
                  </div>
                  <button type="button" onClick={() => setDeliveringBooking(null)} className="rounded-lg bg-white/15 hover:bg-white/25 p-1.5 text-white cursor-pointer" aria-label="Close delivery modal">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">

              <div className="rounded-xl bg-[#F5F7FA] border border-slate-200 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Itinerary &amp; Segment Details</span>
                  <p className="font-extrabold text-[#00026E] text-sm mt-0.5">{deliveringBooking.title}</p>
                  {deliveringBooking.subtitle && <p className="text-slate-600 mt-0.5">{deliveringBooking.subtitle}</p>}
                  <p className="text-slate-600 mt-0.5">
                    {deliveringBooking.origin ? `${deliveringBooking.origin} → ` : ''}{deliveringBooking.destination} · Date: {deliveringBooking.checkInDate}{deliveringBooking.checkOutDate ? ` → ${deliveringBooking.checkOutDate}` : ''}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Traveler &amp; Billing</span>
                  <p className="font-bold text-slate-900 mt-0.5">{deliveringBooking.customerEmail}</p>
                  {deliveringBooking.customerPhone && <p className="text-slate-600">{deliveringBooking.customerPhone}</p>}
                  <p className="text-slate-700 mt-0.5">
                    {deliveringBooking.travelersCount} Traveler(s) · <strong>{formatPrice(deliveringBooking.totalAmount, deliveringBooking.currency)}</strong> ({deliveringBooking.paymentStatus.toUpperCase()})
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#00026E]">Enter GDS / Airline Credentials to Deliver</span>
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
                    className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 font-mono font-bold uppercase text-[#00026E]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Airline PNR</label>
                  <input
                    required
                    value={deliveryForm.airlinePnr}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, airlinePnr: e.target.value.toUpperCase() })}
                    placeholder="e.g. EK4B8P"
                    className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 font-mono font-bold uppercase text-[#00026E]"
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
                    className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 font-mono font-bold text-emerald-700"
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
                      { value: 'pending', label: 'pending' },
                      { value: 'issued', label: 'issued' },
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
                        onChange={(val) =>
                          setDeliveryForm({ ...deliveryForm, paymentStatus: val as Booking['paymentStatus'] })
                        }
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
                      className="mti-btn-colorful rounded-lg bg-gradient-to-r from-[#00026E] via-blue-700 to-indigo-700 text-white px-2.5 py-1 text-[10px] font-bold cursor-pointer shadow-2xs"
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
                        className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5 font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-600">Airline E-Ticket / PDF Link</label>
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
                        className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5 font-mono text-[11px]"
                      />
                    </div>
                  </div>
                </div>
                <div className="sm:col-span-3">
                  <label className="block font-semibold text-slate-600 mb-1">Delivery Remarks / Check-in Instructions</label>
                  <textarea
                    rows={2}
                    value={deliveryForm.notes}
                    onChange={(e) => setDeliveryForm({ ...deliveryForm, notes: e.target.value })}
                    placeholder="Baggage allowance, terminal gate instructions, or reissue policy..."
                    className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setDeliveringBooking(null)} className="mti-option-card rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl px-5 py-2 font-extrabold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60">
                  {saving ? <InlineSpinner size="xs" tone="navy" /> : <Send className="h-3.5 w-3.5" />}
                  <span>{saving ? 'Delivering Ticket...' : 'Save & Deliver Ticket'}</span>
                </button>
              </div>
              </div>
            </form>
          </div>,
            document.body,
          )}

        {/* MODAL: FULL EDIT BOOKING */}
        {editingBooking &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              className="fixed inset-0 z-[80] bg-slate-950/65 backdrop-blur-[3px] flex items-center justify-center p-4"
              onClick={() => !saving && setEditingBooking(null)}
            >
              <form
                onSubmit={handleSaveBookingEdit}
                onClick={(e) => e.stopPropagation()}
                className="mti-modal-colorful w-full max-w-2xl max-h-[90dvh] overflow-hidden flex flex-col text-xs"
              >
                <div className="mti-colorful-top-ribbon shrink-0" aria-hidden="true" />
                <div className="mti-drawer-header-colorful px-6 py-4 text-white flex items-center justify-between shrink-0">
                  <div>
                    <span className="text-[11px] font-bold text-[#FCCD03] uppercase tracking-wider">Edit Booking Record</span>
                    <h3 className="text-base font-extrabold text-white">{editingBooking.bookingRef}</h3>
                  </div>
                  <button type="button" onClick={() => setEditingBooking(null)} className="rounded-lg bg-white/15 hover:bg-white/25 p-1.5 text-white cursor-pointer" aria-label="Close edit booking modal">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Traveler Name</label>
                  <input required value={editingBooking.customerName} onChange={(e) => setEditingBooking({ ...editingBooking, customerName: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Email</label>
                  <input required type="email" value={editingBooking.customerEmail} onChange={(e) => setEditingBooking({ ...editingBooking, customerEmail: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Phone</label>
                  <input value={editingBooking.customerPhone || ''} onChange={(e) => setEditingBooking({ ...editingBooking, customerPhone: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Booking Title</label>
                  <input required value={editingBooking.title} onChange={(e) => setEditingBooking({ ...editingBooking, title: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Combined External Ref</label>
                  <input value={editingBooking.externalRef || ''} placeholder="e.g. Q7K9LM / EK4B8P" onChange={(e) => setEditingBooking({ ...editingBooking, externalRef: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Reservation PNR</label>
                  <input value={editingBooking.reservationPnr || ''} placeholder="e.g. Q7K9LM" onChange={(e) => setEditingBooking({ ...editingBooking, reservationPnr: e.target.value.toUpperCase() })} className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5 font-mono uppercase" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Airline PNR</label>
                  <input value={editingBooking.airlinePnr || ''} placeholder="e.g. EK4B8P" onChange={(e) => setEditingBooking({ ...editingBooking, airlinePnr: e.target.value.toUpperCase() })} className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5 font-mono uppercase" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Combined E-Ticket #(s)</label>
                  <input
                    value={editingBooking.ticketNumber || ''}
                    placeholder="e.g. 176-2489103452"
                    onChange={(e) => {
                      const val = e.target.value;
                      setEditingBooking((prev) =>
                        prev
                          ? {
                              ...prev,
                              ticketNumber: val,
                              passengers:
                                prev.passengers && prev.passengers.length === 1
                                  ? [{ ...prev.passengers[0], ticketNumber: val.toUpperCase() }]
                                  : prev.passengers,
                            }
                          : prev,
                      );
                    }}
                    className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5 font-mono"
                  />
                </div>
                {(editingBooking.bookingType === 'flight' ||
                  editingBooking.travelersCount > 1 ||
                  (editingBooking.passengers?.length ?? 0) > 1) && (
                  <div className="sm:col-span-3">
                    <PassengerTicketsEditor
                      compact
                      allowEditNames
                      travelersCount={editingBooking.travelersCount}
                      passengers={editingBooking.passengers}
                      customerName={editingBooking.customerName}
                      sharedTicketNumber={editingBooking.ticketNumber}
                      airlineHint={editingBooking.title}
                      onChange={(nextPax, combined) =>
                        setEditingBooking((prev) =>
                          prev ? { ...prev, passengers: nextPax, ticketNumber: combined } : prev,
                        )
                      }
                    />
                  </div>
                )}
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">Flight / Fare Subtitle</label>
                  <input value={editingBooking.subtitle || ''} onChange={(e) => setEditingBooking({ ...editingBooking, subtitle: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Delivery Status</label>
                  <AnimatedSelectField
                    size="sm"
                    ariaLabel="Edit ticket delivery status"
                    value={editingBooking.ticketDeliveryStatus || 'pending'}
                    onChange={(val) =>
                      setEditingBooking({
                        ...editingBooking,
                        ticketDeliveryStatus: val as NonNullable<Booking['ticketDeliveryStatus']>,
                      })
                    }
                    options={[
                      { value: 'pending', label: 'pending' },
                      { value: 'issued', label: 'issued' },
                      { value: 'delivered', label: 'delivered' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Origin</label>
                  <input value={editingBooking.origin || ''} onChange={(e) => setEditingBooking({ ...editingBooking, origin: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Destination</label>
                  <input required value={editingBooking.destination} onChange={(e) => setEditingBooking({ ...editingBooking, destination: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Check-in / Departure</label>
                  <FieldDatePicker
                    variant="travel"
                    required
                    ariaLabel="Check-in or departure date"
                    value={editingBooking.checkInDate.slice(0, 10)}
                    onChange={(iso) => setEditingBooking({ ...editingBooking, checkInDate: iso })}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Travelers</label>
                  <input type="number" min={1} max={20} value={editingBooking.travelersCount} onChange={(e) => setEditingBooking({ ...editingBooking, travelersCount: Number(e.target.value) })} className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Base (USD)</label>
                  <input type="number" step="0.01" min={0} value={editingBooking.baseAmount} onChange={(e) => setEditingBooking({ ...editingBooking, baseAmount: Number(e.target.value) })} className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Markup (USD)</label>
                  <input type="number" step="0.01" min={0} value={editingBooking.markupAmount} onChange={(e) => setEditingBooking({ ...editingBooking, markupAmount: Number(e.target.value) })} className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Tax (USD)</label>
                  <input type="number" step="0.01" min={0} value={editingBooking.taxAmount} onChange={(e) => setEditingBooking({ ...editingBooking, taxAmount: Number(e.target.value) })} className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Discount (USD)</label>
                  <input type="number" step="0.01" min={0} value={editingBooking.discountAmount ?? 0} onChange={(e) => setEditingBooking({ ...editingBooking, discountAmount: Number(e.target.value) })} className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Total Amount (USD)</label>
                  <input type="number" step="0.01" min={0} value={editingBooking.totalAmount} onChange={(e) => setEditingBooking({ ...editingBooking, totalAmount: Number(e.target.value) })} className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5 font-bold text-[#00026E]" />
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
                        disabled: editingBooking.paymentStatus !== 'refunded' && !canAdminRefundBooking(editingBooking),
                        disabledReason: 'Requires Paid + Ticket # & PNR',
                      },
                    ]}
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Payment Method</label>
                  <input value={editingBooking.paymentMethod || ''} onChange={(e) => setEditingBooking({ ...editingBooking, paymentMethod: e.target.value })} placeholder="e.g. bKash, Cards (Visa)" className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Promo Code</label>
                  <input value={editingBooking.promoCode || ''} onChange={(e) => setEditingBooking({ ...editingBooking, promoCode: e.target.value.toUpperCase() })} placeholder="e.g. MTI10" className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5 font-mono uppercase" />
                </div>
                <div className="sm:col-span-3 rounded-xl border border-blue-200 bg-blue-50/40 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-extrabold text-[#00026E]">
                      <Globe2 className="h-3.5 w-3.5 text-blue-700" /> Official Airline PNR Check &amp; E-Ticket PDF Links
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
                      className="mti-btn-colorful rounded-lg bg-gradient-to-r from-[#00026E] via-blue-700 to-indigo-700 text-white px-2.5 py-1 text-[10px] font-bold cursor-pointer shadow-2xs"
                    >
                      Auto-Fill Official Carrier Links
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-600">Official PNR Check URL</label>
                        {editingBooking.airlineManageUrl && (
                          <a href={editingBooking.airlineManageUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-[10px] font-bold text-blue-700 hover:underline">
                            Test <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        )}
                      </div>
                      <input
                        type="url"
                        value={editingBooking.airlineManageUrl || ''}
                        onChange={(e) => setEditingBooking({ ...editingBooking, airlineManageUrl: e.target.value })}
                        placeholder="https://airline.com/manage-booking"
                        className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5 font-mono text-[11px]"
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-600">Airline E-Ticket / PDF Link</label>
                        {editingBooking.airlineTicketUrl && (
                          <a href={editingBooking.airlineTicketUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-[10px] font-bold text-emerald-700 hover:underline">
                            Test <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        )}
                      </div>
                      <input
                        type="url"
                        value={editingBooking.airlineTicketUrl || ''}
                        onChange={(e) => setEditingBooking({ ...editingBooking, airlineTicketUrl: e.target.value })}
                        placeholder="https://airline.com/e-ticket-receipt"
                        className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5 font-mono text-[11px]"
                      />
                    </div>
                  </div>
                </div>
                <div className="sm:col-span-3">
                  <label className="block font-semibold text-slate-600 mb-1">Admin / Ticket Notes</label>
                  <textarea rows={2} value={editingBooking.notes || ''} onChange={(e) => setEditingBooking({ ...editingBooking, notes: e.target.value })} className="mti-field-box mti-input-colorful w-full rounded-xl px-2.5 py-1.5" />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setEditingBooking(null)} className="mti-option-card rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl px-5 py-2 font-extrabold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60">
                  {saving && <InlineSpinner size="xs" tone="navy" />}
                  <span>{saving ? 'Saving...' : 'Save Booking Changes'}</span>
                </button>
              </div>
              </div>
            </form>
          </div>,
            document.body,
          )}

        {/* MODAL: PRINTABLE E-TICKET / INVOICE */}
        {ticketBooking &&
          typeof document !== 'undefined' &&
          createPortal(
            <div
              className="fixed inset-0 z-[80] bg-slate-950/65 backdrop-blur-[3px] flex items-center justify-center p-4"
              onClick={() => setTicketBooking(null)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                data-mti-printable="true"
                className="mti-modal-colorful w-full max-w-2xl max-h-[90dvh] overflow-hidden flex flex-col text-xs"
              >
                <div className="mti-colorful-top-ribbon shrink-0" aria-hidden="true" />
                <div className="mti-drawer-header-colorful px-6 py-4 text-white flex items-center justify-between shrink-0">
                  <MTILogo brandShortName={settings.brandShortName || 'MTI'} light />
                  <div className="text-right">
                    <p className="font-mono text-sm font-extrabold text-[#FCCD03]">{ticketBooking.bookingRef}</p>
                    <p className="text-[11px] text-blue-100 uppercase">
                      {ticketBooking.status} · {ticketBooking.paymentStatus} · {ticketBooking.ticketDeliveryStatus || 'pending'}
                    </p>
                  </div>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">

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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-[#F5F7FA] rounded-xl p-4">
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Traveler Details</span>
                  <strong className="text-[#00026E] text-sm block">{ticketBooking.customerName}</strong>
                  <p className="text-slate-600">{ticketBooking.customerEmail}</p>
                  {ticketBooking.customerPhone && <p className="text-slate-600">{ticketBooking.customerPhone}</p>}
                  <p className="text-slate-600">Travelers: {ticketBooking.travelersCount}</p>
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Itinerary &amp; Schedule</span>
                  <strong className="text-[#00026E] text-sm block">{ticketBooking.title}</strong>
                  {ticketBooking.subtitle && <p className="text-slate-700 font-medium">{ticketBooking.subtitle}</p>}
                  <p className="text-slate-600">{ticketBooking.origin ? `${ticketBooking.origin} → ` : ''}{ticketBooking.destination}</p>
                  <p className="text-slate-600">Dates: {ticketBooking.checkInDate}{ticketBooking.checkOutDate ? ` → ${ticketBooking.checkOutDate}` : ''}</p>
                </div>
              </div>

              {(ticketBooking.addonsSummary || ticketBooking.notes) && (
                <div className="rounded-xl border border-slate-200 p-3.5 space-y-1 text-slate-700">
                  {ticketBooking.addonsSummary && (
                    <p><strong>Add-ons:</strong> {ticketBooking.addonsSummary}</p>
                  )}
                  {ticketBooking.notes && (
                    <p><strong>Remarks &amp; Flight Timing:</strong> {ticketBooking.notes}</p>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-slate-200 p-4 space-y-1.5">
                <div className="flex justify-between text-slate-600">
                  <span>Base Fare</span>
                  <span className="font-bold tabular-nums">{formatPrice(ticketBooking.baseAmount, ticketBooking.currency)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Service &amp; Markup</span>
                  <span className="font-bold tabular-nums">{formatPrice(ticketBooking.markupAmount, ticketBooking.currency)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Airport &amp; Gov. Taxes</span>
                  <span className="font-bold tabular-nums">{formatPrice(ticketBooking.taxAmount, ticketBooking.currency)}</span>
                </div>
                {(ticketBooking.discountAmount ?? 0) > 0 && (
                  <div className="flex justify-between text-emerald-700 font-bold">
                    <span>Promo Discount {ticketBooking.promoCode ? `(${ticketBooking.promoCode})` : ''}</span>
                    <span className="tabular-nums">-{formatPrice(ticketBooking.discountAmount ?? 0, ticketBooking.currency)}</span>
                  </div>
                )}
                <div className="border-t border-slate-200 pt-2 flex items-center justify-between">
                  <div>
                    <span className="text-slate-400 block">Supplier / Payment</span>
                    <strong className="font-mono text-[#00026E]">{ticketBooking.provider} · {ticketBooking.paymentMethod || ticketBooking.paymentStatus}</strong>
                  </div>
                  <div className="text-right">
                    <span className="text-slate-400 block">Total Billed</span>
                    <strong className="text-lg font-extrabold text-[#00026E] tabular-nums">{formatPrice(ticketBooking.totalAmount, ticketBooking.currency)}</strong>
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-slate-500 border-t border-slate-100 pt-3">
                Issued by {settings.companyName || 'Maliha Travels International (MTI)'} · Hotline: {settings.supportPhone} · {settings.supportEmail}
              </p>
              <div className="flex flex-wrap justify-end gap-2 print:hidden">
                <button type="button" onClick={() => setTicketBooking(null)} className="mti-option-card rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold cursor-pointer">Close</button>
                <button
                  type="button"
                  onClick={() =>
                    void downloadETicketPdf(ticketBooking, settings, {
                      withPrice: false,
                      forceShowUnmasked: true,
                      displayCurrency: currency,
                      exchangeRateBdt: settings.exchangeRateBdt || 120,
                    })
                  }
                  className="mti-option-card inline-flex items-center gap-1.5 rounded-xl border border-[#00026E] bg-white text-[#00026E] px-3.5 py-2 font-bold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5" /> PDF (Without Price)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void downloadETicketPdf(ticketBooking, settings, {
                      withPrice: true,
                      forceShowUnmasked: true,
                      displayCurrency: currency,
                      exchangeRateBdt: settings.exchangeRateBdt || 120,
                    })
                  }
                  className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-extrabold whitespace-nowrap shrink-0 cursor-pointer"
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
                  className="mti-cta-sheen inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00026E] to-blue-700 px-4 py-2 font-extrabold text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Printer className="h-3.5 w-3.5" /> Print E-Ticket
                </button>
              </div>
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
              className="fixed inset-0 z-[80] bg-slate-950/65 backdrop-blur-[3px] flex items-center justify-center p-4"
              onClick={() => !saving && setInspectingInquiry(null)}
            >
              <form
                onSubmit={handleSaveInquiryModal}
                onClick={(e) => e.stopPropagation()}
                className="mti-modal-colorful w-full max-w-lg max-h-[90dvh] overflow-hidden flex flex-col text-xs"
              >
                <div className="mti-colorful-top-ribbon shrink-0" aria-hidden="true" />
                <div className="mti-drawer-header-colorful px-6 py-4 text-white flex items-center justify-between shrink-0">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#FCCD03]">{inspectingInquiry.inquiryType.replace(/_/g, ' ')}</span>
                    <h3 className="text-base font-extrabold text-white">{inspectingInquiry.name}</h3>
                  </div>
                  <button type="button" onClick={() => setInspectingInquiry(null)} className="rounded-lg bg-white/15 hover:bg-white/25 p-1.5 text-white cursor-pointer" aria-label="Close inquiry modal">
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto p-6 space-y-4">
              <div className="mti-fare-list-bg rounded-xl border border-blue-200/75 p-3.5 space-y-1.5">
                <p><strong>Email:</strong> {inspectingInquiry.email}</p>
                {inspectingInquiry.phone && <p><strong>Phone:</strong> {inspectingInquiry.phone}</p>}
                {inspectingInquiry.countryOrDestination && <p><strong>Destination / Country:</strong> {inspectingInquiry.countryOrDestination}</p>}
                {inspectingInquiry.preferredDate && <p><strong>Preferred Date:</strong> {inspectingInquiry.preferredDate}</p>}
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
                <label className="block font-semibold text-slate-600 mb-1">Staff Response / Internal Handling Notes</label>
                <textarea rows={3} value={inquiryNotesDraft} onChange={(e) => setInquiryNotesDraft(e.target.value)} placeholder="Log quotation sent, visa document verification, or call notes..." className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2" />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setInspectingInquiry(null)} className="mti-option-card rounded-xl border border-slate-300 bg-white px-4 py-2 font-bold cursor-pointer">Cancel</button>
                <button type="submit" disabled={saving} className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl px-5 py-2 font-extrabold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60">
                  {saving && <InlineSpinner size="xs" tone="navy" />}
                  <span>{saving ? 'Saving...' : 'Save Response'}</span>
                </button>
              </div>
              </div>
            </form>
          </div>,
            document.body,
          )}

        <DeskTicketServiceModal
          booking={afterSalesBooking}
          roleLabel="MTI Super Admin Desk"
          formatPrice={(amt, cur) => formatPrice(amt, cur)}
          onClose={() => setAfterSalesBooking(null)}
          onSaved={(updated) => {
            setBookings((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
            setAfterSalesBooking(null);
            setNotice(
              updated.paymentStatus === 'refunded'
                ? `Refund settled for ${updated.bookingRef} and net refund credited automatically to traveler's Main Balance.`
                : `After-sales ticket service updated for ${updated.bookingRef}.`,
            );
            void loadAll();
          }}
        />

        <DeskWalletAdjustModal
          targetUser={adjustWalletUser}
          roleLabel="MTI Super Admin Desk"
          formatPrice={(amt, cur) => formatPrice(amt, cur)}
          onClose={() => setAdjustWalletUser(null)}
          onCompleted={(msg) => {
            setAdjustWalletUser(null);
            setNotice(msg);
            void loadAll();
          }}
          onError={setError}
        />

        <PaymentSlipViewerModal
          slip={
            inspectingBookingSlip
              ? ({
                  title: `Booking Payment Slip (${inspectingBookingSlip.bookingRef})`,
                  subtitle: `${inspectingBookingSlip.customerName} · ${inspectingBookingSlip.title}`,
                  referenceCode: inspectingBookingSlip.bookingRef,
                  paymentMethod: inspectingBookingSlip.paymentMethod || 'Gateway',
                  paymentTrxId:
                    inspectingBookingSlip.paymentTrxId ||
                    extractPaymentTransactionRef(inspectingBookingSlip.notes) ||
                    extractPaymentReference(inspectingBookingSlip.paymentMethod, inspectingBookingSlip.paymentTrxId),
                  slipDataUrl: inspectingBookingSlip.paymentSlipDataUrl,
                  slipName: inspectingBookingSlip.paymentSlipName,
                  amountLabel: formatPrice(inspectingBookingSlip.totalAmount, inspectingBookingSlip.currency),
                  verificationStatus: getPaymentVerificationStatusMeta(inspectingBookingSlip).status,
                  submittedBy: inspectingBookingSlip.customerEmail,
                  submittedAt: inspectingBookingSlip.paymentSubmittedAt,
                  verifiedByEmail: inspectingBookingSlip.paymentVerifiedByEmail,
                  verifiedAt: inspectingBookingSlip.paymentVerifiedAt,
                  verificationNote: inspectingBookingSlip.paymentVerificationNote,
                } as PaymentSlipModalData)
              : null
          }
          onClose={() => setInspectingBookingSlip(null)}
          actionLoading={Boolean(inspectingBookingSlip && verifyingBookingId === inspectingBookingSlip.id)}
          confirmLabel="Confirm Payment & Mark Paid"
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
