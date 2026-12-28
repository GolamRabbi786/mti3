import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  isBootstrapAdminEmail,
  OperationType,
} from './firebase.ts';
import {
  canAdminRefundBooking,
  canRequestTicketService,
  computeNetRefundUsd,
  DEFAULT_BUSINESS_SETTINGS,
  filterBookingsForAccount,
  filterWalletTransactionsForAccount,
  formatCombinedPassengerTickets,
  getEffectiveManualPaymentGateways,
  isSyntheticGuestOrDeskUserId,
  sanitizeBookingCreatePayload,
  sanitizeBookingPassengers,
  sanitizeCustomProfileTheme,
  sanitizeFirestoreDocId,
  sanitizeGlobalSettingsPayload,
  sanitizeInquiryCreatePayload,
  sanitizeManualFlightPayload,
  sanitizeManualPaymentGateways,
  sanitizePackagePayload,
  sanitizePaymentSlipDataUrl,
  sanitizePromotionPayload,
  sanitizeReviewCreatePayload,
  sanitizeSavedItemPayload,
  sanitizeSavedTravelerPayload,
  sanitizeVisaCountryPayload,
  sanitizeWalletAmount,
  sanitizeWalletTransactionPayload,
  VALID_ACCOUNT_STATUSES,
  VALID_AGENT_STATUSES,
  VALID_BOOKING_STATUSES,
  VALID_BOOKING_TYPES,
  VALID_CABIN_CLASSES,
  VALID_FLIGHT_SCOPES,
  VALID_INQUIRY_STATUSES,
  VALID_LOYALTY_TIERS,
  VALID_PACKAGE_CATEGORIES,
  VALID_PAYMENT_STATUSES,
  VALID_PAYMENT_VERIFICATION_STATUSES,
  VALID_PROMOTION_CATEGORIES,
  VALID_PROMOTION_DISCOUNT_TYPES,
  VALID_PROMOTION_SECTIONS,
  VALID_REVIEW_STATUSES,
  VALID_TICKET_DELIVERY_STATUSES,
  VALID_TICKET_SERVICE_STATUSES,
  VALID_TICKET_SERVICE_TYPES,
  VALID_USER_ROLES,
  WALLET_PAYMENT_LABEL,
} from './businessLogic.ts';
import {
  STARTER_MANUAL_FLIGHTS,
  STARTER_PACKAGES,
  STARTER_PROMOTIONS,
  STARTER_VISA_COUNTRIES,
} from './travelNormalizers.ts';
import type {
  AccountStatus,
  AgentApplicationInput,
  AgentApprovalStatus,
  AuditLog,
  Booking,
  BookingPassenger,
  BookingStatus,
  BusinessSettings,
  Inquiry,
  LoyaltyTier,
  ManualFlight,
  PaymentStatus,
  PaymentVerificationStatus,
  Promotion,
  Review,
  SavedItem,
  SavedTraveler,
  StaffInvite,
  TicketServiceStatus,
  TicketServiceType,
  TravelPackage,
  UserProfile,
  UserRole,
  VisaCountry,
  WalletTransaction,
  WalletTransactionStatus,
  WalletTransactionType,
} from './types.ts';
import {
  loadLocalBookings,
  mergeRemoteAndLocalBookings,
  replaceLocalBooking,
  updateLocalBooking,
  upsertLocalBooking,
} from './localBookings.ts';
import { saveLocalInquiry } from './localInquiries.ts';
import { getActiveClientUser, isServerAuthUid } from './serverAuthSession.ts';
import {
  adjustServerWallet,
  autoRefundServerBooking,
  cancelServerBooking,
  createServerBooking,
  ApiRequestError,
  createServerInquiry,
  createServerReview,
  deleteServerAdminBooking,
  deleteServerAdminInquiry,
  deleteServerAdminReview,
  deleteServerAdminUser,
  deleteServerItem,
  deleteServerManualFlight,
  deleteServerPackage,
  deleteServerPromotion,
  deleteServerReview,
  deleteServerStaffInvite,
  deleteServerTraveler,
  deleteServerVisaCountry,
  fetchServerAdminSnapshot,
  fetchServerBookings,
  fetchServerDeskSnapshot,
  fetchServerPublicBootstrap,
  fetchServerReviews,
  fetchServerSavedItems,
  fetchServerTravelers,
  fetchServerWalletTransactions,
  findServerUserUidByEmail,
  mirrorEntityToServer,
  patchServerProfile,
  payServerBookingWithWallet,
  requestServerTicketService,
  reviewServerAgentApplication,
  reviewServerDeskWalletDeposit,
  saveServerItem,
  saveServerManualFlight,
  saveServerPackage,
  saveServerPromotion,
  saveServerSettings,
  saveServerStaffInvite,
  saveServerStaffInviteResult,
  saveServerTraveler,
  saveServerVisaCountry,
  seedServerDomesticFlights,
  seedServerStarterCatalog,
  submitServerDeposit,
  updateServerAdminUserRole,
  updateServerBookingPaymentMethod,
  updateServerDeskBooking,
  updateServerDeskInquiry,
  updateServerReviewStatus,
  verifyServerDeskBookingPayment,
} from './serverAppApi.ts';

function normalizeTimestamp(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' || typeof val === 'number') {
    return new Date(val).toISOString();
  }
  return new Date().toISOString();
}

function clampStr(value: string | undefined, max: number): string {
  return (value ?? '').trim().slice(0, max);
}

export function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function isUsingServerSession(): boolean {
  const active = getActiveClientUser();
  if (active && isServerAuthUid(active.uid)) return true;
  return !auth.currentUser;
}

function hasServerUid(uid: string | null | undefined): boolean {
  return isServerAuthUid(uid);
}

function tsMs(val: string | number | undefined): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (typeof val === 'string' && val) {
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? ms : 0;
  }
  return 0;
}

function mergeByIdPreferNewer<
  T extends { id: string; updatedAt?: string | number; createdAt?: string | number },
>(primary: T[], secondary: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of [...secondary, ...primary]) {
    if (!item?.id) continue;
    const prev = map.get(item.id);
    if (!prev) {
      map.set(item.id, item);
      continue;
    }
    const prevT = Math.max(tsMs(prev.updatedAt), tsMs(prev.createdAt));
    const nextT = Math.max(tsMs(item.updatedAt), tsMs(item.createdAt));
    if (nextT >= prevT) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values()).sort(
    (a, b) =>
      Math.max(tsMs(b.updatedAt), tsMs(b.createdAt)) -
      Math.max(tsMs(a.updatedAt), tsMs(a.createdAt)),
  );
}

function mergeUsersPreferServerOverrides(
  firestoreUsers: UserProfile[],
  serverUsers: UserProfile[],
): UserProfile[] {
  const map = new Map<string, UserProfile>();
  for (const u of firestoreUsers) {
    if (u?.uid) map.set(u.uid, u);
  }
  for (const su of serverUsers) {
    if (!su?.uid) continue;
    const fu = map.get(su.uid);
    if (!fu) {
      map.set(su.uid, su);
      continue;
    }
    const serverNewer = tsMs(su.updatedAt) >= tsMs(fu.updatedAt);
    const serverLocked = Boolean(su.roleLockedByAdmin);
    map.set(su.uid, {
      ...fu,
      ...(serverNewer ? su : {}),
      ...(serverLocked
        ? {
            role: su.role,
            accountStatus: su.accountStatus,
            agentStatus: su.agentStatus,
            roleLockedByAdmin: true,
            agentCommissionPercent: su.agentCommissionPercent ?? fu.agentCommissionPercent,
            agentReviewNote: su.agentReviewNote ?? fu.agentReviewNote,
          }
        : {}),
      walletBalance: serverNewer ? (su.walletBalance ?? fu.walletBalance ?? 0) : (fu.walletBalance ?? su.walletBalance ?? 0),
    });
  }
  return Array.from(map.values()).sort((a, b) => tsMs(b.createdAt) - tsMs(a.createdAt));
}

function mapUserProfile(uid: string, data: Record<string, unknown>, fallbackEmail = '', fallbackName = 'Traveler'): UserProfile {
  const rawRole = String(data.role ?? 'customer') as UserRole;
  const resolvedRole: UserRole = VALID_USER_ROLES.has(rawRole) ? rawRole : 'customer';
  const rawAgentStatus = String(data.agentStatus ?? 'none') as AgentApprovalStatus;
  const resolvedAgentStatus: AgentApprovalStatus = VALID_AGENT_STATUSES.has(rawAgentStatus)
    ? rawAgentStatus
    : 'none';
  return {
    uid: String(data.uid ?? uid),
    email: String(data.email ?? fallbackEmail),
    displayName: String(data.displayName ?? fallbackName),
    phone: data.phone ? String(data.phone) : '',
    whatsapp: data.whatsapp ? String(data.whatsapp) : '',
    company: data.company ? String(data.company) : '',
    profession: data.profession ? String(data.profession) : '',
    role: resolvedRole,
    accountStatus: (data.accountStatus as AccountStatus) ?? 'active',
    agentStatus: resolvedAgentStatus,
    agencyName: data.agencyName ? String(data.agencyName) : '',
    tradeLicenseNumber: data.tradeLicenseNumber ? String(data.tradeLicenseNumber) : '',
    civilAviationLicense: data.civilAviationLicense ? String(data.civilAviationLicense) : '',
    atabNumber: data.atabNumber ? String(data.atabNumber) : '',
    iataCode: data.iataCode ? String(data.iataCode) : '',
    tinNumber: data.tinNumber ? String(data.tinNumber) : '',
    businessAddress: data.businessAddress ? String(data.businessAddress) : '',
    businessCity: data.businessCity ? String(data.businessCity) : '',
    ownerName: data.ownerName ? String(data.ownerName) : '',
    agentAppliedAt: data.agentAppliedAt ? String(data.agentAppliedAt) : '',
    agentReviewedAt: data.agentReviewedAt ? String(data.agentReviewedAt) : '',
    agentReviewNote: data.agentReviewNote ? String(data.agentReviewNote) : '',
    agentCommissionPercent:
      typeof data.agentCommissionPercent === 'number' && Number.isFinite(data.agentCommissionPercent)
        ? data.agentCommissionPercent
        : undefined,
    roleLockedByAdmin: Boolean(data.roleLockedByAdmin),
    avatarUrl: data.avatarUrl ? String(data.avatarUrl) : '',
    avatarBadge: data.avatarBadge ? String(data.avatarBadge) : '',
    profileTheme: data.profileTheme ? (String(data.profileTheme) as UserProfile['profileTheme']) : 'aurora',
    firstName: data.firstName ? String(data.firstName) : '',
    lastName: data.lastName ? String(data.lastName) : '',
    dob: data.dob ? String(data.dob) : '',
    nid: data.nid ? String(data.nid) : '',
    gender: data.gender ? String(data.gender) : '',
    maritalStatus: data.maritalStatus ? String(data.maritalStatus) : '',
    bloodGroup: data.bloodGroup ? String(data.bloodGroup) : '',
    presentAddress: data.presentAddress ? String(data.presentAddress) : '',
    permanentAddress: data.permanentAddress ? String(data.permanentAddress) : '',
    passportNumber: data.passportNumber ? String(data.passportNumber) : '',
    passportExpiry: data.passportExpiry ? String(data.passportExpiry) : '',
    passportCountry: data.passportCountry ? String(data.passportCountry) : 'Bangladesh',
    emergencyContact: data.emergencyContact ? String(data.emergencyContact) : '',
    nationality: data.nationality ? String(data.nationality) : 'Bangladesh',
    religion: data.religion ? String(data.religion) : '',
    preferredLanguage: data.preferredLanguage ? String(data.preferredLanguage) : 'English',
    homeAirport: data.homeAirport ? String(data.homeAirport) : 'DAC',
    seatPreference: data.seatPreference ? String(data.seatPreference) : 'Window',
    mealPreference: data.mealPreference ? String(data.mealPreference) : 'Standard',
    frequentFlyer: data.frequentFlyer ? String(data.frequentFlyer) : '',
    bio: data.bio ? String(data.bio) : '',
    loyaltyPoints: typeof data.loyaltyPoints === 'number' ? data.loyaltyPoints : 120,
    loyaltyTier: (data.loyaltyTier as LoyaltyTier) ?? 'Bronze',
    walletBalance: typeof data.walletBalance === 'number' ? sanitizeWalletAmount(data.walletBalance) : 0,
    lastWalletTxId: data.lastWalletTxId ? String(data.lastWalletTxId) : '',
    createdAt: normalizeTimestamp(data.createdAt),
    updatedAt: normalizeTimestamp(data.updatedAt),
  };
}

const INVITE_EMAIL_REGEX = /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/;

export function normalizeInviteEmailKey(email: string | null | undefined): string {
  const clean = (email ?? '').trim().toLowerCase().slice(0, 200);
  if (!INVITE_EMAIL_REGEX.test(clean) || clean.includes('/') || clean.includes('\\')) {
    return '';
  }
  return clean;
}

function mapStaffInviteDoc(id: string, data: Record<string, unknown>): StaffInvite {
  return {
    id,
    email: String(data.email ?? id).toLowerCase(),
    displayName: String(data.displayName ?? data.fullName ?? ''),
    role: data.role === 'manager' ? 'manager' : 'staff',
    department: data.department ? String(data.department) : '',
    active: Boolean(data.active ?? true),
    createdBy: String(data.createdBy ?? ''),
    createdAt: normalizeTimestamp(data.createdAt),
    updatedAt: normalizeTimestamp(data.updatedAt),
  };
}

export async function fetchOwnStaffInviteByEmail(
  email: string | null | undefined,
): Promise<StaffInvite | null> {
  const emailKey = normalizeInviteEmailKey(email);
  if (!emailKey) return null;
  try {
    const snap = await getDoc(doc(db, 'staff_invites', emailKey));
    if (!snap.exists()) return null;
    return mapStaffInviteDoc(snap.id, snap.data());
  } catch {
    return null;
  }
}

export async function ensureUserProfile(
  firebaseUser: {
    uid: string;
    email: string | null;
    displayName: string | null;
    photoURL: string | null;
    emailVerified: boolean;
  },
  agentApplication?: AgentApplicationInput,
): Promise<UserProfile> {
  const uid = firebaseUser.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  try {
    const snap = await getDoc(userRef);
    const isBootstrapAdmin =
      firebaseUser.emailVerified && isBootstrapAdminEmail(firebaseUser.email);
    const activeInvite =
      !isBootstrapAdmin && firebaseUser.emailVerified && firebaseUser.email
        ? await fetchOwnStaffInviteByEmail(firebaseUser.email)
        : null;
    const validInvite =
      activeInvite &&
      activeInvite.active &&
      (activeInvite.role === 'staff' || activeInvite.role === 'manager')
        ? activeInvite
        : null;

    const cleanAgencyName = clampStr(agentApplication?.agencyName, 140);
    const cleanTradeLicense = clampStr(agentApplication?.tradeLicenseNumber, 80);
    const hasAgentApp = Boolean(cleanAgencyName.length >= 2 && cleanTradeLicense.length >= 3);
    const nowIso = new Date().toISOString();

    if (snap.exists()) {
      const data = snap.data();
      const roleLocked = Boolean(data.roleLockedByAdmin);
      if (isBootstrapAdmin && !roleLocked && (!data.role || data.role === 'admin')) {
        const adminRef = doc(db, 'admins', uid);
        const adminSnap = await getDoc(adminRef);
        if (!adminSnap.exists()) {
          await setDoc(adminRef, {
            uid,
            email: firebaseUser.email ?? BOOTSTRAP_ADMIN_EMAIL,
            grantedBy: 'bootstrap',
            createdAt: serverTimestamp(),
          });
        }
        // Only seed missing role on initial legacy docs; never overwrite a saved role back to admin
        if (!data.role) {
          await updateDoc(userRef, {
            role: 'admin',
            accountStatus: 'active',
            updatedAt: serverTimestamp(),
          });
          data.role = 'admin';
          data.accountStatus = 'active';
        }
      } else if (
        validInvite &&
        !roleLocked &&
        data.role === 'customer' &&
        data.accountStatus === 'active'
      ) {
        const nextCompany = clampStr(validInvite.department || String(data.company ?? ''), 120);
        const nextDisplayName =
          clampStr(String(data.displayName || validInvite.displayName || 'Team Member'), 100) ||
          'Team Member';
        await updateDoc(userRef, {
          role: validInvite.role,
          company: nextCompany,
          displayName: nextDisplayName,
          updatedAt: serverTimestamp(),
        }).catch(() => undefined);
        data.role = validInvite.role;
        data.company = nextCompany;
        data.displayName = nextDisplayName;
      } else if (
        hasAgentApp &&
        !roleLocked &&
        data.role === 'customer' &&
        data.accountStatus === 'active'
      ) {
        const agentUpdate = {
          role: 'agent',
          agentStatus: 'pending',
          agencyName: cleanAgencyName,
          tradeLicenseNumber: cleanTradeLicense,
          civilAviationLicense: clampStr(agentApplication?.civilAviationLicense, 80),
          atabNumber: clampStr(agentApplication?.atabNumber, 60),
          iataCode: clampStr(agentApplication?.iataCode, 40),
          tinNumber: clampStr(agentApplication?.tinNumber, 60),
          businessAddress: clampStr(agentApplication?.businessAddress, 240),
          businessCity: clampStr(agentApplication?.businessCity, 80),
          ownerName: clampStr(agentApplication?.ownerName || firebaseUser.displayName || '', 100),
          company: clampStr(cleanAgencyName, 120),
          phone: clampStr(agentApplication?.phone || String(data.phone ?? ''), 32),
          whatsapp: clampStr(agentApplication?.whatsapp || String(data.whatsapp ?? ''), 32),
          agentAppliedAt: nowIso.slice(0, 40),
          updatedAt: serverTimestamp(),
        };
        await updateDoc(userRef, agentUpdate);
        Object.assign(data, agentUpdate);
      }

      if (firebaseUser.photoURL && !data.avatarUrl) {
        const cleanAvatar = clampStr(firebaseUser.photoURL, 500);
        if (cleanAvatar) {
          await updateDoc(userRef, {
            avatarUrl: cleanAvatar,
            updatedAt: serverTimestamp(),
          }).catch(() => undefined);
          data.avatarUrl = cleanAvatar;
        }
      }
      return mapUserProfile(
        uid,
        data,
        firebaseUser.email ?? '',
        firebaseUser.displayName ?? 'Traveler',
      );
    }

    const assignedRole: UserRole = isBootstrapAdmin
      ? 'admin'
      : validInvite
        ? validInvite.role
        : hasAgentApp
          ? 'agent'
          : 'customer';
    const rawName =
      clampStr(
        firebaseUser.displayName ||
          agentApplication?.ownerName ||
          validInvite?.displayName ||
          firebaseUser.email?.split('@')[0] ||
          'Traveler',
        100,
      ) || 'Traveler';
    const nameParts = rawName.split(' ').filter(Boolean);
    const firstName = clampStr(nameParts[0] ?? rawName, 80) || 'Traveler';
    const lastName = clampStr(nameParts.slice(1).join(' '), 80);
    const resolvedEmail =
      clampStr(firebaseUser.email ?? `${uid}@malihatravels.local`, 200) || `${uid}@malihatravels.local`;

    const payload: Record<string, unknown> = {
      uid,
      email: resolvedEmail,
      displayName: rawName,
      phone: clampStr(agentApplication?.phone ?? '', 32),
      whatsapp: clampStr(agentApplication?.whatsapp ?? '', 32),
      company: clampStr(hasAgentApp ? cleanAgencyName : validInvite?.department ?? '', 120),
      role: assignedRole,
      accountStatus: 'active' as AccountStatus,
      agentStatus: (assignedRole === 'agent' ? 'pending' : 'none') as AgentApprovalStatus,
      ...(assignedRole === 'agent'
        ? {
            agencyName: cleanAgencyName,
            tradeLicenseNumber: cleanTradeLicense,
            civilAviationLicense: clampStr(agentApplication?.civilAviationLicense, 80),
            atabNumber: clampStr(agentApplication?.atabNumber, 60),
            iataCode: clampStr(agentApplication?.iataCode, 40),
            tinNumber: clampStr(agentApplication?.tinNumber, 60),
            businessAddress: clampStr(agentApplication?.businessAddress, 240),
            businessCity: clampStr(agentApplication?.businessCity, 80),
            ownerName: clampStr(agentApplication?.ownerName || rawName, 100),
            agentAppliedAt: nowIso.slice(0, 40),
          }
        : {}),
      avatarUrl: clampStr(firebaseUser.photoURL ?? '', 500),
      firstName,
      lastName,
      nationality: 'Bangladesh',
      passportCountry: 'Bangladesh',
      preferredLanguage: 'English',
      loyaltyPoints: 120,
      loyaltyTier: 'Bronze' as LoyaltyTier,
      walletBalance: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(userRef, payload);

    if (isBootstrapAdmin) {
      const adminRef = doc(db, 'admins', uid);
      const adminSnap = await getDoc(adminRef).catch(() => null);
      if (!adminSnap || !adminSnap.exists()) {
        await setDoc(adminRef, {
          uid,
          email: resolvedEmail,
          grantedBy: 'bootstrap',
          createdAt: serverTimestamp(),
        });
      }
    }

    return mapUserProfile(uid, payload, resolvedEmail, rawName);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function checkIsAdmin(uid: string): Promise<boolean> {
  if (hasServerUid(uid)) {
    return uid === 'srv_admin_786';
  }
  const path = `admins/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchGlobalSettings(): Promise<BusinessSettings> {
  const path = 'settings/global';
  const [fsSnapResult, serverBootstrap] = await Promise.all([
    getDoc(doc(db, 'settings', 'global')).catch(() => null),
    fetchServerPublicBootstrap(),
  ]);

  const serverSettings = serverBootstrap?.settings ?? null;
  const resolvedServerManualGateways = serverSettings && Array.isArray(serverSettings.manualPaymentGateways)
    ? sanitizeManualPaymentGateways(serverSettings.manualPaymentGateways)
    : readLocalManualGateways();

  if (serverSettings && Array.isArray(serverSettings.manualPaymentGateways)) {
    writeLocalManualGateways(resolvedServerManualGateways);
  }

  try {
    if (!fsSnapResult || !fsSnapResult.exists()) {
      if (serverSettings) {
        return {
          ...serverSettings,
          manualPaymentGateways: resolvedServerManualGateways,
        };
      }
      return {
        ...DEFAULT_BUSINESS_SETTINGS,
        manualPaymentGateways: resolvedServerManualGateways,
      };
    }
    const d = fsSnapResult.data();
    const rawCompany = String(d.companyName ?? '');
    const rawEmail = String(d.supportEmail ?? '');
    const fsSettings: BusinessSettings = {
      id: 'global',
      companyName:
        rawCompany && !/gozayaan/i.test(rawCompany)
          ? rawCompany
          : DEFAULT_BUSINESS_SETTINGS.companyName,
      brandShortName: d.brandShortName ? String(d.brandShortName) : DEFAULT_BUSINESS_SETTINGS.brandShortName,
      supportEmail:
        rawEmail && !/gozayaan/i.test(rawEmail)
          ? rawEmail
          : DEFAULT_BUSINESS_SETTINGS.supportEmail,
      supportPhone: d.supportPhone ? String(d.supportPhone) : DEFAULT_BUSINESS_SETTINGS.supportPhone,
      whatsappNumber: d.whatsappNumber ? String(d.whatsappNumber) : DEFAULT_BUSINESS_SETTINGS.whatsappNumber,
      bankAccountInfo: d.bankAccountInfo ? String(d.bankAccountInfo) : DEFAULT_BUSINESS_SETTINGS.bankAccountInfo,
      officeAddress1: d.officeAddress1 ? String(d.officeAddress1) : DEFAULT_BUSINESS_SETTINGS.officeAddress1,
      officeAddress2: d.officeAddress2 ? String(d.officeAddress2) : DEFAULT_BUSINESS_SETTINGS.officeAddress2,
      officeAddress3: d.officeAddress3 ? String(d.officeAddress3) : DEFAULT_BUSINESS_SETTINGS.officeAddress3,
      heroHeadline: d.heroHeadline ? String(d.heroHeadline) : DEFAULT_BUSINESS_SETTINGS.heroHeadline,
      heroSubtitle: d.heroSubtitle ? String(d.heroSubtitle) : DEFAULT_BUSINESS_SETTINGS.heroSubtitle,
      storyTag: d.storyTag ? String(d.storyTag) : DEFAULT_BUSINESS_SETTINGS.storyTag,
      storyTitle: d.storyTitle ? String(d.storyTitle) : DEFAULT_BUSINESS_SETTINGS.storyTitle,
      storySubtitle: d.storySubtitle ? String(d.storySubtitle) : DEFAULT_BUSINESS_SETTINGS.storySubtitle,
      enableFlights: d.enableFlights !== undefined ? Boolean(d.enableFlights) : true,
      enableMultiCityFlights:
        d.enableMultiCityFlights !== undefined
          ? Boolean(d.enableMultiCityFlights)
          : readLocalFlightEngineCfg().enableMultiCityFlights,
      multiCityMaxLegs:
        typeof d.multiCityMaxLegs === 'number'
          ? Math.max(2, Math.min(4, Math.round(d.multiCityMaxLegs)))
          : readLocalFlightEngineCfg().multiCityMaxLegs,
      enableGdsClassMatrix:
        d.enableGdsClassMatrix !== undefined
          ? Boolean(d.enableGdsClassMatrix)
          : readLocalFlightEngineCfg().enableGdsClassMatrix,
      gdsDefaultSortOrder:
        d.gdsDefaultSortOrder === 'cabin_order' || d.gdsDefaultSortOrder === 'lowest_first'
          ? d.gdsDefaultSortOrder
          : readLocalFlightEngineCfg().gdsDefaultSortOrder,
      enableHotels: d.enableHotels !== undefined ? Boolean(d.enableHotels) : true,
      enableTours: d.enableTours !== undefined ? Boolean(d.enableTours) : true,
      enableVisa: d.enableVisa !== undefined ? Boolean(d.enableVisa) : true,
      enableGiftCards: d.enableGiftCards !== undefined ? Boolean(d.enableGiftCards) : true,
      enabledPaymentMethods: Array.isArray(d.enabledPaymentMethods)
        ? d.enabledPaymentMethods.map((item) => String(item)).slice(0, 20)
        : DEFAULT_BUSINESS_SETTINGS.enabledPaymentMethods,
      enabledCardNetworks: Array.isArray(d.enabledCardNetworks)
        ? d.enabledCardNetworks.map((item) => String(item)).slice(0, 12)
        : DEFAULT_BUSINESS_SETTINGS.enabledCardNetworks,
      paymentGatewayNote: d.paymentGatewayNote
        ? String(d.paymentGatewayNote)
        : DEFAULT_BUSINESS_SETTINGS.paymentGatewayNote,
      manualPaymentGateways: Array.isArray(d.manualPaymentGateways)
        ? sanitizeManualPaymentGateways(d.manualPaymentGateways)
        : resolvedServerManualGateways,
      defaultCurrency: String(d.defaultCurrency ?? 'BDT'),
      exchangeRateBdt: Number(d.exchangeRateBdt ?? 120),
      flightMarkupPercent: Number(d.flightMarkupPercent ?? 4.5),
      hotelMarkupPercent: Number(d.hotelMarkupPercent ?? 6.0),
      serviceFeeFlat: Number(d.serviceFeeFlat ?? 2),
      taxPercent: Number(d.taxPercent ?? 5.0),
      enableAgentProgram: d.enableAgentProgram !== undefined ? Boolean(d.enableAgentProgram) : true,
      agentDiscountPercent:
        typeof d.agentDiscountPercent === 'number' && Number.isFinite(d.agentDiscountPercent)
          ? Math.max(0, Math.min(50, d.agentDiscountPercent))
          : DEFAULT_BUSINESS_SETTINGS.agentDiscountPercent ?? 6,
      announcementBanner: d.announcementBanner ? String(d.announcementBanner) : '',
      maintenanceMode: Boolean(d.maintenanceMode),
      allowNewRegistrations: Boolean(d.allowNewRegistrations ?? true),
      apiRoutingMode:
        d.apiRoutingMode === 'quota_balanced' || d.apiRoutingMode === 'round_robin'
          ? d.apiRoutingMode
          : 'priority_cascade',
      apiAutoFailover: d.apiAutoFailover !== undefined ? Boolean(d.apiAutoFailover) : true,
      apiPreferProvider:
        d.apiPreferProvider === 'apihiver' || d.apiPreferProvider === 'duffel'
          ? d.apiPreferProvider
          : d.apiPreferProvider === 'priceline'
            ? 'duffel'
            : 'auto',
      apiSlotOverrides: Array.isArray(d.apiSlotOverrides)
        ? d.apiSlotOverrides.map((item) => String(item)).slice(0, 16)
        : [],
      updatedBy: String(d.updatedBy ?? 'system'),
      updatedAt: normalizeTimestamp(d.updatedAt),
    };
    if (serverSettings && tsMs(serverSettings.updatedAt) > tsMs(fsSettings.updatedAt)) {
      return {
        ...serverSettings,
        manualPaymentGateways: resolvedServerManualGateways,
      };
    }
    return fsSettings;
  } catch (error) {
    if (serverSettings) {
      return {
        ...serverSettings,
        manualPaymentGateways: resolvedServerManualGateways,
      };
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

const FLIGHT_ENGINE_CFG_KEY = 'mti_flight_engine_cfg';

function readLocalFlightEngineCfg(): {
  enableMultiCityFlights: boolean;
  multiCityMaxLegs: number;
  enableGdsClassMatrix: boolean;
  gdsDefaultSortOrder: 'lowest_first' | 'cabin_order';
} {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(FLIGHT_ENGINE_CFG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        return {
          enableMultiCityFlights:
            parsed.enableMultiCityFlights !== undefined ? Boolean(parsed.enableMultiCityFlights) : true,
          multiCityMaxLegs:
            typeof parsed.multiCityMaxLegs === 'number'
              ? Math.max(2, Math.min(4, Math.round(parsed.multiCityMaxLegs)))
              : 4,
          enableGdsClassMatrix:
            parsed.enableGdsClassMatrix !== undefined ? Boolean(parsed.enableGdsClassMatrix) : true,
          gdsDefaultSortOrder:
            parsed.gdsDefaultSortOrder === 'cabin_order' ? 'cabin_order' : 'lowest_first',
        };
      }
    }
  } catch {
    // ignore storage access issues
  }
  return {
    enableMultiCityFlights: true,
    multiCityMaxLegs: 4,
    enableGdsClassMatrix: true,
    gdsDefaultSortOrder: 'lowest_first',
  };
}

function writeLocalFlightEngineCfg(cfg: {
  enableMultiCityFlights: boolean;
  multiCityMaxLegs: number;
  enableGdsClassMatrix: boolean;
  gdsDefaultSortOrder: 'lowest_first' | 'cabin_order';
}): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(FLIGHT_ENGINE_CFG_KEY, JSON.stringify(cfg));
    }
  } catch {
    // ignore storage access issues
  }
}

const MANUAL_PAYMENT_GATEWAYS_CFG_KEY = 'mti_manual_payment_gateways_cfg';

function readLocalManualGateways(): NonNullable<BusinessSettings['manualPaymentGateways']> {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(MANUAL_PAYMENT_GATEWAYS_CFG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return sanitizeManualPaymentGateways(parsed);
        }
      }
    }
  } catch {
    // ignore storage access issues
  }
  return getEffectiveManualPaymentGateways(DEFAULT_BUSINESS_SETTINGS);
}

function writeLocalManualGateways(gateways: NonNullable<BusinessSettings['manualPaymentGateways']>): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(MANUAL_PAYMENT_GATEWAYS_CFG_KEY, JSON.stringify(gateways));
    }
  } catch {
    // ignore storage access issues
  }
}

export async function saveGlobalSettings(settings: BusinessSettings): Promise<void> {
  const uid = getActiveClientUser()?.uid;
  if (!uid) throw new Error('Authentication required.');
  const path = 'settings/global';
  const { corePayload, flightEngineCfg, paymentGatewaysCfg } = sanitizeGlobalSettingsPayload(settings, uid);
  writeLocalFlightEngineCfg({
    enableMultiCityFlights: Boolean(flightEngineCfg.enableMultiCityFlights),
    multiCityMaxLegs: Number(flightEngineCfg.multiCityMaxLegs ?? 4),
    enableGdsClassMatrix: Boolean(flightEngineCfg.enableGdsClassMatrix),
    gdsDefaultSortOrder:
      flightEngineCfg.gdsDefaultSortOrder === 'cabin_order' ? 'cabin_order' : 'lowest_first',
  });
  writeLocalManualGateways(paymentGatewaysCfg.manualPaymentGateways);
  const fullSettings: BusinessSettings = {
    ...settings,
    manualPaymentGateways: paymentGatewaysCfg.manualPaymentGateways,
  };
  if (isUsingServerSession()) {
    await saveServerSettings(fullSettings);
    return;
  }
  const serverCore = {
    ...corePayload,
    updatedAt: serverTimestamp(),
  };
  try {
    try {
      await setDoc(doc(db, 'settings', 'global'), {
        ...serverCore,
        ...flightEngineCfg,
        ...paymentGatewaysCfg,
      });
    } catch (innerErr) {
      const code = (innerErr as { code?: string })?.code ?? '';
      const msg = innerErr instanceof Error ? innerErr.message.toLowerCase() : '';
      if (code.includes('permission-denied') || msg.includes('permission') || msg.includes('insufficient')) {
        await setDoc(doc(db, 'settings', 'global'), serverCore);
      } else {
        throw innerErr;
      }
    }
    void mirrorEntityToServer({
      entityType: 'settings',
      record: {
        ...DEFAULT_BUSINESS_SETTINGS,
        ...corePayload,
        ...flightEngineCfg,
        ...paymentGatewaysCfg,
        updatedAt: new Date().toISOString(),
      },
    });
    await writeAuditLog('UPDATE_SETTINGS', 'settings', 'global', 'Updated global branding, payment gateways, CMS, pricing, and system controls');
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// --- Packages & Tours ---

export async function fetchActivePackages(): Promise<TravelPackage[]> {
  const path = 'packages';
  const [fsSnap, serverBootstrap] = await Promise.all([
    getDocs(query(collection(db, 'packages'), where('active', '==', true), limit(50))).catch(() => null),
    fetchServerPublicBootstrap(),
  ]);
  const remoteList = fsSnap ? fsSnap.docs.map((docSnap) => mapPackageDoc(docSnap.id, docSnap.data())) : [];
  const serverList = serverBootstrap?.packages ?? [];
  if (!fsSnap && serverBootstrap) return serverList;
  if (!fsSnap && !serverBootstrap) {
    try {
      const retry = await getDocs(query(collection(db, 'packages'), where('active', '==', true), limit(50)));
      return retry.docs.map((d) => mapPackageDoc(d.id, d.data()));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }
  return mergeByIdPreferNewer(remoteList, serverList).filter((p) => p.active);
}

export async function fetchAllPackagesAdmin(): Promise<TravelPackage[]> {
  if (isUsingServerSession()) {
    const [snap, pubFs] = await Promise.all([
      fetchServerAdminSnapshot(),
      getDocs(query(collection(db, 'packages'), limit(100))).catch(() => null),
    ]);
    const fsList = pubFs ? pubFs.docs.map((d) => mapPackageDoc(d.id, d.data())) : [];
    return mergeByIdPreferNewer(snap.packages, fsList);
  }
  const path = 'packages';
  try {
    const [fsSnap, serverSnap] = await Promise.all([
      getDocs(query(collection(db, 'packages'), orderBy('createdAt', 'desc'), limit(100))),
      fetchServerAdminSnapshot().catch(() => null),
    ]);
    const fsList = fsSnap.docs.map((docSnap) => mapPackageDoc(docSnap.id, docSnap.data()));
    return serverSnap ? mergeByIdPreferNewer(fsList, serverSnap.packages) : fsList;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

function mapPackageDoc(id: string, d: Record<string, unknown>): TravelPackage {
  return {
    id,
    code: String(d.code ?? ''),
    title: String(d.title ?? ''),
    category: (d.category as TravelPackage['category']) ?? 'corporate_retreat',
    origin: d.origin ? String(d.origin) : '',
    destination: String(d.destination ?? ''),
    durationDays: Number(d.durationDays ?? 3),
    basePrice: Number(d.basePrice ?? 0),
    currency: String(d.currency ?? 'USD'),
    availableSlots: Number(d.availableSlots ?? 0),
    featured: Boolean(d.featured),
    active: Boolean(d.active),
    imageUrl: d.imageUrl ? String(d.imageUrl) : '',
    description: d.description ? String(d.description).replace(/GoZayaan/gi, 'MTI') : '',
    inclusions: d.inclusions ? String(d.inclusions).replace(/GoZayaan/gi, 'MTI') : '',
    exclusions: d.exclusions ? String(d.exclusions).replace(/GoZayaan/gi, 'MTI') : '',
    timingInfo: d.timingInfo ? String(d.timingInfo) : '',
    createdBy: String(d.createdBy ?? ''),
    createdAt: normalizeTimestamp(d.createdAt),
    updatedAt: normalizeTimestamp(d.updatedAt),
  };
}

export async function createPackageDoc(
  input: Omit<TravelPackage, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const uid = getActiveClientUser()?.uid;
  if (!uid) throw new Error('Authentication required.');
  if (isUsingServerSession()) {
    return saveServerPackage(input);
  }
  const id = makeSafeId('pkg');
  const path = `packages/${id}`;
  try {
    const clean = sanitizePackagePayload(id, input, uid);
    await setDoc(doc(db, 'packages', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const nowIso = new Date().toISOString();
    void mirrorEntityToServer({
      entityType: 'package',
      id,
      record: { ...clean, createdAt: nowIso, updatedAt: nowIso },
    });
    await writeAuditLog('CREATE_PACKAGE', 'package', id, `Created package ${String(clean.code)}`);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePackageDoc(
  id: string,
  updates: Partial<Omit<TravelPackage, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
): Promise<void> {
  const safeId = sanitizeFirestoreDocId(id, 'pkg', 128);
  if (isUsingServerSession()) {
    await saveServerPackage({
      code: updates.code ?? 'MTIPKG',
      title: updates.title ?? 'Travel Package',
      category: updates.category ?? 'corporate_retreat',
      origin: updates.origin ?? '',
      destination: updates.destination ?? 'Dhaka',
      durationDays: updates.durationDays ?? 3,
      basePrice: updates.basePrice ?? 0,
      currency: updates.currency ?? 'USD',
      availableSlots: updates.availableSlots ?? 10,
      featured: Boolean(updates.featured),
      active: updates.active !== false,
      imageUrl: updates.imageUrl ?? '',
      description: updates.description ?? '',
      inclusions: updates.inclusions ?? '',
      exclusions: updates.exclusions ?? '',
      timingInfo: updates.timingInfo ?? '',
      ...updates,
      id: safeId,
    });
    return;
  }
  const path = `packages/${safeId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.code !== undefined) {
      const code = clampStr(updates.code, 32).toUpperCase();
      payload.code = code.length >= 2 ? code : 'MTIPKG';
    }
    if (updates.title !== undefined) {
      const title = clampStr(updates.title, 160);
      payload.title = title.length >= 2 ? title : 'Curated Travel Package';
    }
    if (updates.category !== undefined && VALID_PACKAGE_CATEGORIES.has(updates.category)) {
      payload.category = updates.category;
    }
    if (updates.origin !== undefined) payload.origin = clampStr(updates.origin, 80);
    if (updates.destination !== undefined) {
      const dest = clampStr(updates.destination, 120);
      payload.destination = dest.length >= 2 ? dest : 'Dhaka';
    }
    if (updates.durationDays !== undefined) {
      payload.durationDays = Math.max(1, Math.min(90, Math.round(Number(updates.durationDays) || 3)));
    }
    if (updates.basePrice !== undefined) {
      payload.basePrice = Number.isFinite(Number(updates.basePrice))
        ? Math.max(0, Math.min(100000000, Number(updates.basePrice)))
        : 0;
    }
    if (updates.currency !== undefined) {
      const cur = clampStr(updates.currency, 8).toUpperCase();
      payload.currency = cur.length >= 3 ? cur : 'USD';
    }
    if (updates.availableSlots !== undefined) {
      payload.availableSlots = Math.max(0, Math.min(10000, Math.round(Number(updates.availableSlots) || 0)));
    }
    if (updates.featured !== undefined) payload.featured = Boolean(updates.featured);
    if (updates.active !== undefined) payload.active = Boolean(updates.active);
    if (updates.imageUrl !== undefined) payload.imageUrl = clampStr(updates.imageUrl, 500);
    if (updates.description !== undefined) payload.description = clampStr(updates.description, 1200);
    if (updates.inclusions !== undefined) payload.inclusions = clampStr(updates.inclusions, 600);
    if (updates.exclusions !== undefined) payload.exclusions = clampStr(updates.exclusions, 600);
    if (updates.timingInfo !== undefined) payload.timingInfo = clampStr(updates.timingInfo, 160);

    await updateDoc(doc(db, 'packages', safeId), payload);
    const updatedSnap = await getDoc(doc(db, 'packages', safeId)).catch(() => null);
    if (updatedSnap?.exists()) {
      void mirrorEntityToServer({
        entityType: 'package',
        id: safeId,
        record: mapPackageDoc(updatedSnap.id, updatedSnap.data()),
      });
    }
    await writeAuditLog('UPDATE_PACKAGE', 'package', safeId, `Updated package ${safeId}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePackageDoc(id: string): Promise<void> {
  if (isUsingServerSession()) {
    await deleteServerPackage(id);
    return;
  }
  const path = `packages/${id}`;
  try {
    await deleteDoc(doc(db, 'packages', id));
    void deleteServerPackage(id).catch(() => undefined);
    await writeAuditLog('DELETE_PACKAGE', 'package', id, `Deleted package ${id}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Promotions / Hot Deals / Coupons ---

function mapPromotionDoc(id: string, d: Record<string, unknown>): Promotion {
  return {
    id,
    code: String(d.code ?? ''),
    title: String(d.title ?? '').replace(/GoZayaan/gi, 'MTI'),
    subtitle: d.subtitle ? String(d.subtitle).replace(/GoZayaan/gi, 'MTI') : '',
    badgeText: d.badgeText ? String(d.badgeText) : '',
    imageUrl: d.imageUrl ? String(d.imageUrl) : '',
    category: (d.category as Promotion['category']) ?? 'flight',
    section: (d.section as Promotion['section']) ?? 'hot_deal',
    discountType: (d.discountType as Promotion['discountType']) ?? 'percent',
    discountValue: Number(d.discountValue ?? 0),
    minSpend: typeof d.minSpend === 'number' ? d.minSpend : 0,
    maxDiscount: typeof d.maxDiscount === 'number' ? d.maxDiscount : 0,
    validUntil: d.validUntil ? String(d.validUntil) : '',
    terms: d.terms ? String(d.terms).replace(/GoZayaan/gi, 'MTI') : '',
    secret: Boolean(d.secret),
    active: Boolean(d.active),
    createdBy: String(d.createdBy ?? ''),
    createdAt: normalizeTimestamp(d.createdAt),
    updatedAt: normalizeTimestamp(d.updatedAt),
  };
}

export async function fetchActivePromotions(): Promise<Promotion[]> {
  const path = 'promotions';
  const [fsSnap, serverBootstrap] = await Promise.all([
    getDocs(query(collection(db, 'promotions'), where('active', '==', true), limit(50))).catch(() => null),
    fetchServerPublicBootstrap(),
  ]);
  const remoteList = fsSnap ? fsSnap.docs.map((d) => mapPromotionDoc(d.id, d.data())) : [];
  const serverList = serverBootstrap?.promotions ?? [];
  if (!fsSnap && serverBootstrap) return serverList;
  if (!fsSnap && !serverBootstrap) {
    try {
      const retry = await getDocs(query(collection(db, 'promotions'), where('active', '==', true), limit(50)));
      return retry.docs.map((d) => mapPromotionDoc(d.id, d.data()));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }
  return mergeByIdPreferNewer(remoteList, serverList).filter((p) => p.active);
}

export async function fetchAllPromotionsAdmin(): Promise<Promotion[]> {
  if (isUsingServerSession()) {
    const [snap, pubFs] = await Promise.all([
      fetchServerAdminSnapshot(),
      getDocs(query(collection(db, 'promotions'), limit(100))).catch(() => null),
    ]);
    const fsList = pubFs ? pubFs.docs.map((d) => mapPromotionDoc(d.id, d.data())) : [];
    return mergeByIdPreferNewer(snap.promotions, fsList);
  }
  const path = 'promotions';
  try {
    const [fsSnap, serverSnap] = await Promise.all([
      getDocs(query(collection(db, 'promotions'), orderBy('createdAt', 'desc'), limit(100))),
      fetchServerAdminSnapshot().catch(() => null),
    ]);
    const fsList = fsSnap.docs.map((d) => mapPromotionDoc(d.id, d.data()));
    return serverSnap ? mergeByIdPreferNewer(fsList, serverSnap.promotions) : fsList;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createPromotionDoc(
  input: Omit<Promotion, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const uid = getActiveClientUser()?.uid;
  if (!uid) throw new Error('Authentication required.');
  if (isUsingServerSession()) {
    return saveServerPromotion(input);
  }
  const id = makeSafeId('promo');
  const path = `promotions/${id}`;
  try {
    const clean = sanitizePromotionPayload(id, input, uid);
    await setDoc(doc(db, 'promotions', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const nowIso = new Date().toISOString();
    void mirrorEntityToServer({
      entityType: 'promotion',
      id,
      record: { ...clean, createdAt: nowIso, updatedAt: nowIso },
    });
    await writeAuditLog('CREATE_PROMOTION', 'promotion', id, `Created promo ${String(clean.code)}`);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePromotionDoc(
  id: string,
  updates: Partial<Omit<Promotion, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
): Promise<void> {
  const safeId = sanitizeFirestoreDocId(id, 'promo', 128);
  if (isUsingServerSession()) {
    await saveServerPromotion({
      code: updates.code ?? 'MTIDEAL',
      title: updates.title ?? 'MTI Special Offer',
      category: updates.category ?? 'flight',
      section: updates.section ?? 'hot_deal',
      discountType: updates.discountType ?? 'percent',
      discountValue: updates.discountValue ?? 10,
      active: updates.active !== false,
      ...updates,
      id: safeId,
    });
    return;
  }
  const path = `promotions/${safeId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.code !== undefined) {
      const code = clampStr(updates.code, 40).toUpperCase();
      payload.code = code.length >= 2 ? code : 'MTIDEAL';
    }
    if (updates.title !== undefined) {
      const title = clampStr(updates.title, 160);
      payload.title = title.length >= 2 ? title : 'MTI Special Offer';
    }
    if (updates.subtitle !== undefined) payload.subtitle = clampStr(updates.subtitle, 240);
    if (updates.badgeText !== undefined) payload.badgeText = clampStr(updates.badgeText, 60);
    if (updates.imageUrl !== undefined) payload.imageUrl = clampStr(updates.imageUrl, 500);
    if (updates.category !== undefined && VALID_PROMOTION_CATEGORIES.has(updates.category)) {
      payload.category = updates.category;
    }
    if (updates.section !== undefined && VALID_PROMOTION_SECTIONS.has(updates.section)) {
      payload.section = updates.section;
    }
    if (updates.discountType !== undefined && VALID_PROMOTION_DISCOUNT_TYPES.has(updates.discountType)) {
      payload.discountType = updates.discountType;
    }
    if (updates.discountValue !== undefined) {
      payload.discountValue = Number.isFinite(Number(updates.discountValue))
        ? Math.max(0, Math.min(1000000, Number(updates.discountValue)))
        : 0;
    }
    if (updates.minSpend !== undefined) {
      payload.minSpend = Number.isFinite(Number(updates.minSpend))
        ? Math.max(0, Math.min(10000000, Number(updates.minSpend)))
        : 0;
    }
    if (updates.maxDiscount !== undefined) {
      payload.maxDiscount = Number.isFinite(Number(updates.maxDiscount))
        ? Math.max(0, Math.min(10000000, Number(updates.maxDiscount)))
        : 0;
    }
    if (updates.validUntil !== undefined) payload.validUntil = clampStr(updates.validUntil, 40);
    if (updates.terms !== undefined) payload.terms = clampStr(updates.terms, 600);
    if (updates.secret !== undefined) payload.secret = Boolean(updates.secret);
    if (updates.active !== undefined) payload.active = Boolean(updates.active);

    await updateDoc(doc(db, 'promotions', safeId), payload);
    const updatedSnap = await getDoc(doc(db, 'promotions', safeId)).catch(() => null);
    if (updatedSnap?.exists()) {
      void mirrorEntityToServer({
        entityType: 'promotion',
        id: safeId,
        record: mapPromotionDoc(updatedSnap.id, updatedSnap.data()),
      });
    }
    await writeAuditLog('UPDATE_PROMOTION', 'promotion', safeId, `Updated promotion ${safeId}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePromotionDoc(id: string): Promise<void> {
  if (isUsingServerSession()) {
    await deleteServerPromotion(id);
    return;
  }
  const path = `promotions/${id}`;
  try {
    await deleteDoc(doc(db, 'promotions', id));
    void deleteServerPromotion(id).catch(() => undefined);
    await writeAuditLog('DELETE_PROMOTION', 'promotion', id, `Deleted promotion ${id}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Manual Flight Inventory ---

function mapManualFlightDoc(id: string, d: Record<string, unknown>): ManualFlight {
  return {
    id,
    flightScope: d.flightScope === 'international' ? 'international' : 'domestic',
    airline: String(d.airline ?? ''),
    airlineCode: String(d.airlineCode ?? ''),
    flightNumber: String(d.flightNumber ?? ''),
    aircraft: d.aircraft ? String(d.aircraft) : '',
    origin: String(d.origin ?? 'DAC'),
    originCity: d.originCity ? String(d.originCity) : '',
    originAirport: d.originAirport ? String(d.originAirport) : '',
    destination: String(d.destination ?? 'CXB'),
    destinationCity: d.destinationCity ? String(d.destinationCity) : '',
    destinationAirport: d.destinationAirport ? String(d.destinationAirport) : '',
    departureTime: String(d.departureTime ?? '09:00'),
    arrivalTime: String(d.arrivalTime ?? '10:05'),
    durationMinutes: Number(d.durationMinutes ?? 65),
    stops: Number(d.stops ?? 0),
    cabinClass: String(d.cabinClass ?? 'ECO'),
    basePrice: Number(d.basePrice ?? 0),
    taxAmount: typeof d.taxAmount === 'number' ? d.taxAmount : undefined,
    currency: String(d.currency ?? 'USD'),
    refundable: Boolean(d.refundable),
    baggageAllowance: d.baggageAllowance ? String(d.baggageAllowance) : '',
    availableSeats: Number(d.availableSeats ?? 30),
    active: Boolean(d.active),
    createdBy: String(d.createdBy ?? ''),
    createdAt: normalizeTimestamp(d.createdAt),
    updatedAt: normalizeTimestamp(d.updatedAt),
  };
}

export async function fetchActiveManualFlights(): Promise<ManualFlight[]> {
  const path = 'manual_flights';
  const [fsSnap, serverBootstrap] = await Promise.all([
    getDocs(query(collection(db, 'manual_flights'), where('active', '==', true), limit(300))).catch(() => null),
    fetchServerPublicBootstrap(),
  ]);
  const remoteList = fsSnap ? fsSnap.docs.map((d) => mapManualFlightDoc(d.id, d.data())) : [];
  const serverList = serverBootstrap?.manualFlights ?? [];
  if (!fsSnap && serverBootstrap) return serverList;
  if (!fsSnap && !serverBootstrap) {
    try {
      const retry = await getDocs(query(collection(db, 'manual_flights'), where('active', '==', true), limit(300)));
      return retry.docs.map((d) => mapManualFlightDoc(d.id, d.data()));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }
  return mergeByIdPreferNewer(remoteList, serverList).filter((f) => f.active);
}

export async function fetchAllManualFlightsAdmin(): Promise<ManualFlight[]> {
  if (isUsingServerSession()) {
    const [snap, pubFs] = await Promise.all([
      fetchServerAdminSnapshot(),
      getDocs(query(collection(db, 'manual_flights'), limit(300))).catch(() => null),
    ]);
    const fsList = pubFs ? pubFs.docs.map((d) => mapManualFlightDoc(d.id, d.data())) : [];
    return mergeByIdPreferNewer(snap.manualFlights, fsList);
  }
  const path = 'manual_flights';
  try {
    const [fsSnap, serverSnap] = await Promise.all([
      getDocs(query(collection(db, 'manual_flights'), orderBy('createdAt', 'desc'), limit(300))),
      fetchServerAdminSnapshot().catch(() => null),
    ]);
    const fsList = fsSnap.docs.map((d) => mapManualFlightDoc(d.id, d.data()));
    return serverSnap ? mergeByIdPreferNewer(fsList, serverSnap.manualFlights) : fsList;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createManualFlightDoc(
  input: Omit<ManualFlight, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const uid = getActiveClientUser()?.uid;
  if (!uid) throw new Error('Authentication required.');
  if (isUsingServerSession()) {
    return saveServerManualFlight(input);
  }
  const id = makeSafeId('flt');
  const path = `manual_flights/${id}`;
  try {
    const clean = sanitizeManualFlightPayload(id, input, uid);
    await setDoc(doc(db, 'manual_flights', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const nowIso = new Date().toISOString();
    void mirrorEntityToServer({
      entityType: 'manual_flight',
      id,
      record: { ...clean, createdAt: nowIso, updatedAt: nowIso },
    });
    await writeAuditLog(
      'CREATE_MANUAL_FLIGHT',
      'manual_flight',
      id,
      `Added manual ${String(clean.flightScope)} flight ${String(clean.flightNumber)} (${String(clean.origin)}-${String(clean.destination)})`,
    );
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateManualFlightDoc(
  id: string,
  updates: Partial<Omit<ManualFlight, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
): Promise<void> {
  const safeId = sanitizeFirestoreDocId(id, 'flt', 128);
  if (isUsingServerSession()) {
    await saveServerManualFlight({
      flightScope: updates.flightScope ?? 'domestic',
      airline: updates.airline ?? 'MTI Airways',
      airlineCode: updates.airlineCode ?? 'MT',
      flightNumber: updates.flightNumber ?? 'MT101',
      origin: updates.origin ?? 'DAC',
      destination: updates.destination ?? 'CXB',
      departureTime: updates.departureTime ?? '09:00',
      arrivalTime: updates.arrivalTime ?? '10:05',
      durationMinutes: updates.durationMinutes ?? 65,
      stops: updates.stops ?? 0,
      cabinClass: updates.cabinClass ?? 'ECO',
      basePrice: updates.basePrice ?? 50,
      currency: updates.currency ?? 'USD',
      refundable: Boolean(updates.refundable),
      availableSeats: updates.availableSeats ?? 30,
      active: updates.active !== false,
      ...updates,
      id: safeId,
    });
    return;
  }
  const path = `manual_flights/${safeId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.flightScope !== undefined && VALID_FLIGHT_SCOPES.has(updates.flightScope)) {
      payload.flightScope = updates.flightScope;
    }
    if (updates.airline !== undefined) {
      const al = clampStr(updates.airline, 80);
      payload.airline = al.length >= 2 ? al : 'MTI Airways';
    }
    if (updates.airlineCode !== undefined) {
      const ac = clampStr(updates.airlineCode, 4).toUpperCase();
      payload.airlineCode = ac.length >= 2 ? ac : 'MT';
    }
    if (updates.flightNumber !== undefined) {
      const fn = clampStr(updates.flightNumber, 20).toUpperCase();
      payload.flightNumber = fn.length >= 2 ? fn : 'MT101';
    }
    if (updates.aircraft !== undefined) payload.aircraft = clampStr(updates.aircraft, 60);
    if (updates.origin !== undefined) {
      const org = clampStr(updates.origin, 4).toUpperCase();
      payload.origin = org.length >= 3 ? org : 'DAC';
    }
    if (updates.originCity !== undefined) payload.originCity = clampStr(updates.originCity, 80);
    if (updates.originAirport !== undefined) payload.originAirport = clampStr(updates.originAirport, 140);
    if (updates.destination !== undefined) {
      const dst = clampStr(updates.destination, 4).toUpperCase();
      payload.destination = dst.length >= 3 ? dst : 'CXB';
    }
    if (updates.destinationCity !== undefined) payload.destinationCity = clampStr(updates.destinationCity, 80);
    if (updates.destinationAirport !== undefined) payload.destinationAirport = clampStr(updates.destinationAirport, 140);
    if (updates.departureTime !== undefined) payload.departureTime = clampStr(updates.departureTime, 40) || '09:00';
    if (updates.arrivalTime !== undefined) payload.arrivalTime = clampStr(updates.arrivalTime, 40) || '10:05';
    if (updates.durationMinutes !== undefined) {
      payload.durationMinutes = Math.max(20, Math.min(2400, Math.round(Number(updates.durationMinutes) || 65)));
    }
    if (updates.stops !== undefined) {
      payload.stops = Math.max(0, Math.min(5, Math.round(Number(updates.stops) || 0)));
    }
    if (updates.cabinClass !== undefined) {
      payload.cabinClass = VALID_CABIN_CLASSES.has(updates.cabinClass) ? updates.cabinClass : 'ECO';
    }
    if (updates.basePrice !== undefined) {
      payload.basePrice = Number.isFinite(Number(updates.basePrice))
        ? Math.max(0, Math.min(1000000, Number(updates.basePrice)))
        : 50;
    }
    if (updates.taxAmount !== undefined) {
      payload.taxAmount = Number.isFinite(Number(updates.taxAmount))
        ? Math.max(0, Math.min(1000000, Number(updates.taxAmount)))
        : 0;
    }
    if (updates.currency !== undefined) {
      const cur = clampStr(updates.currency, 8).toUpperCase();
      payload.currency = cur.length >= 3 ? cur : 'USD';
    }
    if (updates.refundable !== undefined) payload.refundable = Boolean(updates.refundable);
    if (updates.baggageAllowance !== undefined) payload.baggageAllowance = clampStr(updates.baggageAllowance, 80);
    if (updates.availableSeats !== undefined) {
      payload.availableSeats = Math.max(0, Math.min(600, Math.round(Number(updates.availableSeats) || 0)));
    }
    if (updates.active !== undefined) payload.active = Boolean(updates.active);

    await updateDoc(doc(db, 'manual_flights', safeId), payload);
    const updatedSnap = await getDoc(doc(db, 'manual_flights', safeId)).catch(() => null);
    if (updatedSnap?.exists()) {
      void mirrorEntityToServer({
        entityType: 'manual_flight',
        id: safeId,
        record: mapManualFlightDoc(updatedSnap.id, updatedSnap.data()),
      });
    }
    await writeAuditLog('UPDATE_MANUAL_FLIGHT', 'manual_flight', safeId, `Updated manual flight ${safeId}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteManualFlightDoc(id: string): Promise<void> {
  if (isUsingServerSession()) {
    await deleteServerManualFlight(id);
    return;
  }
  const path = `manual_flights/${id}`;
  try {
    await deleteDoc(doc(db, 'manual_flights', id));
    void deleteServerManualFlight(id).catch(() => undefined);
    await writeAuditLog('DELETE_MANUAL_FLIGHT', 'manual_flight', id, `Deleted manual flight ${id}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Visa Countries ---

function mapVisaCountryDoc(id: string, d: Record<string, unknown>): VisaCountry {
  return {
    id,
    countryCode: String(d.countryCode ?? ''),
    countryName: String(d.countryName ?? ''),
    visaType: String(d.visaType ?? 'Tourist Visa'),
    processingTime: String(d.processingTime ?? ''),
    processingFee: Number(d.processingFee ?? 0),
    currency: String(d.currency ?? 'USD'),
    requirementsSummary: d.requirementsSummary ? String(d.requirementsSummary).replace(/GoZayaan/gi, 'MTI') : '',
    importantNotes: d.importantNotes ? String(d.importantNotes).replace(/GoZayaan/gi, 'MTI') : '',
    active: Boolean(d.active),
    updatedBy: String(d.updatedBy ?? ''),
    createdAt: normalizeTimestamp(d.createdAt),
    updatedAt: normalizeTimestamp(d.updatedAt),
  };
}

export async function fetchActiveVisaCountries(): Promise<VisaCountry[]> {
  const path = 'visa_countries';
  const [fsSnap, serverBootstrap] = await Promise.all([
    getDocs(query(collection(db, 'visa_countries'), where('active', '==', true), limit(50))).catch(() => null),
    fetchServerPublicBootstrap(),
  ]);
  const remoteList = fsSnap ? fsSnap.docs.map((d) => mapVisaCountryDoc(d.id, d.data())) : [];
  const serverList = serverBootstrap?.visaCountries ?? [];
  if (!fsSnap && serverBootstrap) return serverList;
  if (!fsSnap && !serverBootstrap) {
    try {
      const retry = await getDocs(query(collection(db, 'visa_countries'), where('active', '==', true), limit(50)));
      return retry.docs.map((d) => mapVisaCountryDoc(d.id, d.data()));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  }
  return mergeByIdPreferNewer(remoteList, serverList).filter((v) => v.active);
}

export async function fetchAllVisaCountriesAdmin(): Promise<VisaCountry[]> {
  if (isUsingServerSession()) {
    const [snap, pubFs] = await Promise.all([
      fetchServerAdminSnapshot(),
      getDocs(query(collection(db, 'visa_countries'), limit(100))).catch(() => null),
    ]);
    const fsList = pubFs ? pubFs.docs.map((d) => mapVisaCountryDoc(d.id, d.data())) : [];
    return mergeByIdPreferNewer(snap.visaCountries, fsList);
  }
  const path = 'visa_countries';
  try {
    const [fsSnap, serverSnap] = await Promise.all([
      getDocs(query(collection(db, 'visa_countries'), orderBy('countryName', 'asc'), limit(100))),
      fetchServerAdminSnapshot().catch(() => null),
    ]);
    const fsList = fsSnap.docs.map((d) => mapVisaCountryDoc(d.id, d.data()));
    return serverSnap ? mergeByIdPreferNewer(fsList, serverSnap.visaCountries) : fsList;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveVisaCountryDoc(
  input: Omit<VisaCountry, 'id' | 'createdAt' | 'updatedAt' | 'updatedBy'> & { id?: string },
): Promise<string> {
  const uid = getActiveClientUser()?.uid;
  if (!uid) throw new Error('Authentication required.');
  if (isUsingServerSession()) {
    return saveServerVisaCountry(input);
  }
  const id = input.id && input.id.trim() ? sanitizeFirestoreDocId(input.id, 'visa', 64) : makeSafeId('visa').slice(0, 64);
  const path = `visa_countries/${id}`;
  try {
    const clean = sanitizeVisaCountryPayload(id, input, uid);
    const ref = doc(db, 'visa_countries', id);
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const { id: _id, ...updateFields } = clean;
      await updateDoc(ref, {
        ...updateFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const nowIso = new Date().toISOString();
    void mirrorEntityToServer({
      entityType: 'visa_country',
      id,
      record: { ...clean, createdAt: nowIso, updatedAt: nowIso },
    });
    await writeAuditLog('SAVE_VISA_COUNTRY', 'visa_country', id, `Saved visa config for ${String(clean.countryName)}`);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteVisaCountryDoc(id: string): Promise<void> {
  if (isUsingServerSession()) {
    await deleteServerVisaCountry(id);
    return;
  }
  const path = `visa_countries/${id}`;
  try {
    await deleteDoc(doc(db, 'visa_countries', id));
    void deleteServerVisaCountry(id).catch(() => undefined);
    await writeAuditLog('DELETE_VISA_COUNTRY', 'visa_country', id, `Deleted visa country ${id}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Seed Starter Catalog & Global Settings ---

export async function seedStarterCatalogAndSettings(): Promise<void> {
  const uid = getActiveClientUser()?.uid;
  if (!uid) throw new Error('Authentication required.');
  if (isUsingServerSession()) {
    await seedServerStarterCatalog();
    return;
  }

  const batch = writeBatch(db);
  batch.set(doc(db, 'settings', 'global'), {
    ...DEFAULT_BUSINESS_SETTINGS,
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  });

  for (const pkg of STARTER_PACKAGES) {
    batch.set(doc(db, 'packages', pkg.id), {
      ...pkg,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const promo of STARTER_PROMOTIONS) {
    batch.set(doc(db, 'promotions', promo.id), {
      ...promo,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const visa of STARTER_VISA_COUNTRIES) {
    batch.set(doc(db, 'visa_countries', visa.id), {
      ...visa,
      updatedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const flight of STARTER_MANUAL_FLIGHTS) {
    batch.set(doc(db, 'manual_flights', flight.id), {
      ...flight,
      createdBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    void seedServerStarterCatalog().catch(() => undefined);
    await writeAuditLog(
      'SEED_CATALOG',
      'packages',
      'starter_batch',
      'Seeded Maliha Travels International (MTI) tours, promotions, visa directory, and global settings',
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'packages/starter_batch');
  }
}

export async function syncBdDomesticManualFlightsAdmin(): Promise<{
  added: number;
  total: number;
  domesticTotal: number;
}> {
  const uid = getActiveClientUser()?.uid;
  if (!uid) throw new Error('Authentication required.');
  if (isUsingServerSession()) {
    const res = await seedServerDomesticFlights();
    return {
      added: res.added,
      total: res.total,
      domesticTotal: res.domesticTotal,
    };
  }
  const domesticList = STARTER_MANUAL_FLIGHTS.filter((f) => f.flightScope === 'domestic');
  const existingSnap = await getDocs(query(collection(db, 'manual_flights'), limit(300)));
  const existingIds = new Set(existingSnap.docs.map((d) => d.id));
  const missing = domesticList.filter((f) => !existingIds.has(f.id));
  if (missing.length > 0) {
    const batch = writeBatch(db);
    for (const flight of missing) {
      const clean = sanitizeManualFlightPayload(flight.id, flight, uid);
      batch.set(doc(db, 'manual_flights', flight.id), {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'manual_flights/bd_domestic_batch');
    }
  }
  void seedServerDomesticFlights().catch(() => undefined);
  await writeAuditLog(
    'SEED_DOMESTIC_FLIGHTS',
    'manual_flight',
    'bd_domestic_batch',
    `Synced Bangladesh domestic schedules (+${missing.length} added, ${domesticList.length} domestic ready)`,
  );
  return {
    added: missing.length,
    total: existingIds.size + missing.length,
    domesticTotal: domesticList.length,
  };
}

// --- Bookings ---

export async function fetchUserBookings(uid: string, _email?: string | null): Promise<Booking[]> {
  const targetUid = uid.trim();
  if (!targetUid || isSyntheticGuestOrDeskUserId(targetUid)) {
    return [];
  }
  if (isUsingServerSession() || hasServerUid(targetUid)) {
    const serverRows = await fetchServerBookings().catch(() => []);
    return filterBookingsForAccount(serverRows, targetUid).sort(
      (a, b) => Math.max(tsMs(b.updatedAt), tsMs(b.createdAt)) - Math.max(tsMs(a.updatedAt), tsMs(a.createdAt)),
    );
  }
  const path = 'bookings';
  try {
    const byUidQuery = query(
      collection(db, 'bookings'),
      where('userId', '==', targetUid),
      limit(120),
    );
    const [uidSnap, serverRows] = await Promise.all([
      getDocs(byUidQuery),
      fetchServerBookings().catch(() => []),
    ]);
    const fsItems = uidSnap.docs.map((d) => mapBookingDoc(d.id, d.data()));
    const serverIds = new Set(serverRows.map((s) => s.id));
    for (const item of fsItems) {
      if (!serverIds.has(item.id)) {
        void mirrorEntityToServer({ entityType: 'booking', id: item.id, record: item });
      }
    }
    return filterBookingsForAccount(
      mergeByIdPreferNewer(fsItems, serverRows),
      targetUid,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function findRegisteredUserUidByEmail(email: string): Promise<string | null> {
  const cleanEmail = email.trim().toLowerCase();
  const active = getActiveClientUser();
  if (!cleanEmail || !active?.emailVerified) return null;
  if (isUsingServerSession()) {
    return findServerUserUidByEmail(cleanEmail).catch(() => null);
  }
  try {
    const qLower = query(
      collection(db, 'users'),
      where('email', '==', cleanEmail),
      limit(1),
    );
    const snapLower = await getDocs(qLower).catch(() => null);
    if (snapLower && !snapLower.empty) {
      return snapLower.docs[0].id;
    }
    const rawTrim = email.trim();
    if (rawTrim !== cleanEmail) {
      const snapExact = await getDocs(
        query(collection(db, 'users'), where('email', '==', rawTrim), limit(1)),
      ).catch(() => null);
      if (snapExact && !snapExact.empty) {
        return snapExact.docs[0].id;
      }
    }
    return await findServerUserUidByEmail(cleanEmail).catch(() => null);
  } catch {
    return await findServerUserUidByEmail(cleanEmail).catch(() => null);
  }
}

export async function fetchAllBookingsAdmin(): Promise<Booking[]> {
  if (isUsingServerSession()) {
    const snap = await fetchServerDeskSnapshot();
    return snap.bookings;
  }
  const path = 'bookings';
  try {
    const q = query(collection(db, 'bookings'), orderBy('createdAt', 'desc'), limit(200));
    const [snap, deskSnap] = await Promise.all([
      getDocs(q),
      fetchServerDeskSnapshot().catch(() => null),
    ]);
    const fsBookings = snap.docs.map((d) => mapBookingDoc(d.id, d.data()));
    return deskSnap ? mergeByIdPreferNewer(fsBookings, deskSnap.bookings) : fsBookings;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

const TICKET_META_REGEX = /\n?\[MTI_PNR\|([^\]]*)\]/;

function extractTicketMeta(rawNotes: string): {
  cleanNotes: string;
  reservationPnr?: string;
  airlinePnr?: string;
  ticketNumber?: string;
  ticketDeliveryStatus?: Booking['ticketDeliveryStatus'];
  ticketDeliveredAt?: string;
} {
  const match = rawNotes.match(TICKET_META_REGEX);
  if (!match) {
    return { cleanNotes: rawNotes };
  }
  const cleanNotes = rawNotes.replace(TICKET_META_REGEX, '').trim();
  const [res = '', air = '', tkt = '', sts = '', at = ''] = match[1].split('|');
  return {
    cleanNotes,
    reservationPnr: res || undefined,
    airlinePnr: air || undefined,
    ticketNumber: tkt || undefined,
    ticketDeliveryStatus:
      sts === 'issued' || sts === 'delivered' || sts === 'pending' ? sts : undefined,
    ticketDeliveredAt: at || undefined,
  };
}

export { sanitizeBookingCreatePayload, sanitizeBookingPassengers };

function mapBookingDoc(id: string, d: Record<string, unknown>): Booking {
  const rawNotes = d.notes ? String(d.notes) : '';
  const meta = extractTicketMeta(rawNotes);
  const reservationPnr = d.reservationPnr ? String(d.reservationPnr) : meta.reservationPnr || '';
  const airlinePnr = d.airlinePnr ? String(d.airlinePnr) : meta.airlinePnr || '';
  const ticketNumber = d.ticketNumber ? String(d.ticketNumber) : meta.ticketNumber || '';
  const ticketDeliveryStatus =
    d.ticketDeliveryStatus === 'issued' || d.ticketDeliveryStatus === 'delivered'
      ? d.ticketDeliveryStatus
      : meta.ticketDeliveryStatus ?? 'pending';
  const ticketDeliveredAt = d.ticketDeliveredAt ? String(d.ticketDeliveredAt) : meta.ticketDeliveredAt || '';
  const passengers = Array.isArray(d.passengers)
    ? sanitizeBookingPassengers(d.passengers as BookingPassenger[])
    : undefined;

  return {
    id,
    bookingRef: String(d.bookingRef ?? ''),
    userId: String(d.userId ?? ''),
    customerName: String(d.customerName ?? ''),
    customerEmail: String(d.customerEmail ?? ''),
    customerPhone: d.customerPhone ? String(d.customerPhone) : '',
    bookingType: (d.bookingType as Booking['bookingType']) ?? 'flight',
    title: String(d.title ?? ''),
    subtitle: d.subtitle ? String(d.subtitle) : '',
    origin: d.origin ? String(d.origin) : '',
    destination: String(d.destination ?? ''),
    checkInDate: String(d.checkInDate ?? ''),
    checkOutDate: d.checkOutDate ? String(d.checkOutDate) : '',
    travelersCount: Number(d.travelersCount ?? 1),
    ...(passengers && passengers.length > 0 ? { passengers } : {}),
    baseAmount: Number(d.baseAmount ?? 0),
    markupAmount: Number(d.markupAmount ?? 0),
    taxAmount: Number(d.taxAmount ?? 0),
    discountAmount: typeof d.discountAmount === 'number' ? d.discountAmount : 0,
    totalAmount: Number(d.totalAmount ?? 0),
    currency: String(d.currency ?? 'USD'),
    provider: String(d.provider ?? ''),
    externalRef: d.externalRef ? String(d.externalRef) : '',
    reservationPnr,
    airlinePnr,
    ticketNumber,
    airlineManageUrl: d.airlineManageUrl ? String(d.airlineManageUrl) : '',
    airlineTicketUrl: d.airlineTicketUrl ? String(d.airlineTicketUrl) : '',
    ticketDeliveryStatus,
    ticketDeliveredAt,
    ticketServiceType: VALID_TICKET_SERVICE_TYPES.has(d.ticketServiceType as TicketServiceType)
      ? (d.ticketServiceType as TicketServiceType)
      : 'none',
    ticketServiceStatus: VALID_TICKET_SERVICE_STATUSES.has(d.ticketServiceStatus as TicketServiceStatus)
      ? (d.ticketServiceStatus as TicketServiceStatus)
      : 'none',
    ticketServiceReason: d.ticketServiceReason ? String(d.ticketServiceReason) : '',
    ticketServiceReissueDate: d.ticketServiceReissueDate ? String(d.ticketServiceReissueDate) : '',
    ticketServiceReissueReturnDate: d.ticketServiceReissueReturnDate
      ? String(d.ticketServiceReissueReturnDate)
      : '',
    ticketServiceFee: typeof d.ticketServiceFee === 'number' ? d.ticketServiceFee : 0,
    ticketServiceDeskNote: d.ticketServiceDeskNote ? String(d.ticketServiceDeskNote) : '',
    ticketServiceRequestedAt: d.ticketServiceRequestedAt ? String(d.ticketServiceRequestedAt) : '',
    ticketServiceUpdatedAt: d.ticketServiceUpdatedAt ? String(d.ticketServiceUpdatedAt) : '',
    promoCode: d.promoCode ? String(d.promoCode) : '',
    paymentMethod: d.paymentMethod ? String(d.paymentMethod) : '',
    paymentTrxId: d.paymentTrxId ? String(d.paymentTrxId) : '',
    paymentSlipDataUrl: d.paymentSlipDataUrl ? String(d.paymentSlipDataUrl) : '',
    paymentSlipName: d.paymentSlipName ? String(d.paymentSlipName) : '',
    paymentVerificationStatus: VALID_PAYMENT_VERIFICATION_STATUSES.has(
      d.paymentVerificationStatus as PaymentVerificationStatus,
    )
      ? (d.paymentVerificationStatus as PaymentVerificationStatus)
      : 'none',
    paymentSubmittedAt: d.paymentSubmittedAt ? String(d.paymentSubmittedAt) : '',
    paymentVerifiedAt: d.paymentVerifiedAt ? String(d.paymentVerifiedAt) : '',
    paymentVerifiedByUid: d.paymentVerifiedByUid ? String(d.paymentVerifiedByUid) : '',
    paymentVerifiedByEmail: d.paymentVerifiedByEmail ? String(d.paymentVerifiedByEmail) : '',
    paymentVerificationNote: d.paymentVerificationNote ? String(d.paymentVerificationNote) : '',
    walletTxId: d.walletTxId ? String(d.walletTxId) : '',
    addonsSummary: d.addonsSummary ? String(d.addonsSummary) : '',
    status: (d.status as BookingStatus) ?? 'pending',
    paymentStatus: (d.paymentStatus as PaymentStatus) ?? 'unpaid',
    notes: meta.cleanNotes,
    itineraryMeta: d.itineraryMeta ? String(d.itineraryMeta) : '',
    createdAt: normalizeTimestamp(d.createdAt),
    updatedAt: normalizeTimestamp(d.updatedAt),
  };
}

export async function createBookingDoc(
  input: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const uid = getActiveClientUser()?.uid;
  if (!uid) {
    throw new Error('Authentication required. Please sign in before booking.');
  }
  if (isUsingServerSession()) {
    const res = await createServerBooking(input);
    return res.booking.id;
  }
  const id = makeSafeId('bk');
  const path = `bookings/${id}`;
  try {
    const clean = sanitizeBookingCreatePayload(id, input, uid);
    await setDoc(doc(db, 'bookings', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const nowIso = new Date().toISOString();
    void mirrorEntityToServer({
      entityType: 'booking',
      id,
      record: { ...clean, createdAt: nowIso, updatedAt: nowIso },
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function cancelBookingCustomer(id: string, reason: string): Promise<void> {
  if (isUsingServerSession()) {
    await cancelServerBooking(id, reason);
    return;
  }
  const path = `bookings/${id}`;
  try {
    await updateDoc(doc(db, 'bookings', id), {
      status: 'cancelled',
      notes: clampStr(reason || 'Cancelled by traveler', 500),
      updatedAt: serverTimestamp(),
    });
    void cancelServerBooking(id, reason).catch(() => undefined);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitBookingPaymentCustomer(
  id: string,
  input: {
    paymentMethod: string;
    notes: string;
    paymentTrxId?: string;
    paymentSlipDataUrl?: string;
    paymentSlipName?: string;
    paymentVerificationStatus?: PaymentVerificationStatus;
    paymentSubmittedAt?: string;
  },
): Promise<void> {
  const proofPatch = {
    ...(input.paymentTrxId ? { paymentTrxId: clampStr(input.paymentTrxId, 120) } : {}),
    ...(sanitizePaymentSlipDataUrl(input.paymentSlipDataUrl)
      ? { paymentSlipDataUrl: sanitizePaymentSlipDataUrl(input.paymentSlipDataUrl) }
      : {}),
    ...(input.paymentSlipName ? { paymentSlipName: clampStr(input.paymentSlipName, 120) } : {}),
    ...(input.paymentVerificationStatus && VALID_PAYMENT_VERIFICATION_STATUSES.has(input.paymentVerificationStatus)
      ? { paymentVerificationStatus: input.paymentVerificationStatus }
      : {}),
    ...(input.paymentSubmittedAt ? { paymentSubmittedAt: clampStr(input.paymentSubmittedAt, 40) } : {}),
  };

  if (isUsingServerSession()) {
    await updateServerBookingPaymentMethod(id, input.paymentMethod, input.notes, proofPatch);
    return;
  }
  const path = `bookings/${id}`;
  try {
    await updateDoc(doc(db, 'bookings', id), {
      paymentMethod: clampStr(input.paymentMethod, 120) || 'Online Payment',
      notes: clampStr(input.notes, 500),
      ...proofPatch,
      updatedAt: serverTimestamp(),
    });
    void updateServerBookingPaymentMethod(id, input.paymentMethod, input.notes, proofPatch).catch(() => undefined);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function submitTicketServiceRequestCustomer(
  booking: Booking,
  input: {
    serviceType: Exclude<TicketServiceType, 'none'>;
    reason: string;
    reissueDate?: string;
    reissueReturnDate?: string;
  },
): Promise<Booking> {
  if (!canRequestTicketService(booking)) {
    throw new Error(
      'Ticket Void, Refund & Reissue become active only after payment is confirmed and your PNR & E-Ticket Number are issued.',
    );
  }
  if (isUsingServerSession()) {
    const updated = await requestServerTicketService(booking.id, input);
    updateLocalBooking(booking.id, updated, booking.bookingRef);
    return updated;
  }
  const nowIso = new Date().toISOString();
  const cleanReason = clampStr(input.reason || `Customer requested ${input.serviceType}`, 300);
  const cleanReissueDate = clampStr(input.reissueDate || '', 32);
  const cleanReissueReturn = clampStr(input.reissueReturnDate || '', 32);
  const serviceSummaryTag = `[${input.serviceType.toUpperCase()} REQUESTED${
    cleanReissueDate ? ` · ${cleanReissueDate}` : ''
  }${cleanReissueReturn ? ` -> ${cleanReissueReturn}` : ''}: ${cleanReason}]`;
  const existingCleanNotes = (booking.notes ?? '').replace(/\n?\[(VOID|REFUND|REISSUE) REQUESTED[^\]]*\]/g, '').trim();
  const mergedNotes = clampStr(
    existingCleanNotes ? `${existingCleanNotes}\n${serviceSummaryTag}` : serviceSummaryTag,
    500,
  );

  const patch: Partial<Booking> = {
    ticketServiceType: input.serviceType,
    ticketServiceStatus: 'requested',
    ticketServiceReason: cleanReason,
    ticketServiceReissueDate: cleanReissueDate,
    ticketServiceReissueReturnDate: cleanReissueReturn,
    ticketServiceRequestedAt: nowIso,
    ticketServiceUpdatedAt: nowIso,
    notes: mergedNotes,
    updatedAt: nowIso,
  };

  const activeUser = getActiveClientUser();
  const isRemoteDoc = !booking.id.startsWith('bk_local_');
  if (isRemoteDoc && activeUser && activeUser.emailVerified) {
    const tokenResult = await activeUser.getIdTokenResult().catch(() => null);
    if (tokenResult?.claims?.email_verified === true) {
      const path = `bookings/${booking.id}`;
      try {
        await updateDoc(doc(db, 'bookings', booking.id), {
          ticketServiceType: input.serviceType,
          ticketServiceStatus: 'requested',
          ticketServiceReason: cleanReason,
          ticketServiceReissueDate: cleanReissueDate,
          ticketServiceReissueReturnDate: cleanReissueReturn,
          ticketServiceRequestedAt: nowIso,
          ticketServiceUpdatedAt: nowIso,
          notes: mergedNotes,
          updatedAt: serverTimestamp(),
        });
        void requestServerTicketService(booking.id, input).catch(() => undefined);
      } catch (error) {
        const msg = error instanceof Error ? error.message.toLowerCase() : '';
        if (msg.includes('permission') || msg.includes('insufficient')) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
        throw error;
      }
    }
  }

  updateLocalBooking(booking.id, patch, booking.bookingRef);
  return {
    ...booking,
    ...patch,
  };
}

export async function updateBookingAdmin(
  id: string,
  updates: Partial<{
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    bookingType: Booking['bookingType'];
    title: string;
    subtitle: string;
    origin: string;
    destination: string;
    checkInDate: string;
    checkOutDate: string;
    travelersCount: number;
    passengers: BookingPassenger[];
    baseAmount: number;
    markupAmount: number;
    taxAmount: number;
    discountAmount: number;
    totalAmount: number;
    provider: string;
    externalRef: string;
    reservationPnr: string;
    airlinePnr: string;
    ticketNumber: string;
    airlineManageUrl: string;
    airlineTicketUrl: string;
    ticketDeliveryStatus: Booking['ticketDeliveryStatus'];
    ticketDeliveredAt: string;
    ticketServiceType: TicketServiceType;
    ticketServiceStatus: TicketServiceStatus;
    ticketServiceReason: string;
    ticketServiceReissueDate: string;
    ticketServiceReissueReturnDate: string;
    ticketServiceFee: number;
    ticketServiceDeskNote: string;
    ticketServiceRequestedAt: string;
    ticketServiceUpdatedAt: string;
    promoCode: string;
    paymentMethod: string;
    paymentVerificationStatus: PaymentVerificationStatus;
    paymentVerifiedAt: string;
    paymentVerifiedByUid: string;
    paymentVerifiedByEmail: string;
    paymentVerificationNote: string;
    addonsSummary: string;
    status: BookingStatus;
    paymentStatus: PaymentStatus;
    notes: string;
  }>,
): Promise<void> {
  if (isUsingServerSession()) {
    await updateServerDeskBooking(id, updates);
    return;
  }
  const path = `bookings/${id}`;
  try {
    const corePayload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.customerName !== undefined) corePayload.customerName = clampStr(updates.customerName, 100) || 'Traveler';
    if (updates.customerEmail !== undefined) {
      const em = clampStr(updates.customerEmail, 200).toLowerCase();
      corePayload.customerEmail = em.length >= 3 ? em : 'traveler@malihatravels.com';
    }
    if (updates.customerPhone !== undefined) corePayload.customerPhone = clampStr(updates.customerPhone, 32);
    if (updates.bookingType !== undefined && VALID_BOOKING_TYPES.has(updates.bookingType)) {
      corePayload.bookingType = updates.bookingType;
    }
    if (updates.title !== undefined) {
      const tl = clampStr(updates.title, 180);
      corePayload.title = tl.length >= 2 ? tl : 'Travel Booking';
    }
    if (updates.subtitle !== undefined) corePayload.subtitle = clampStr(updates.subtitle, 220);
    if (updates.origin !== undefined) corePayload.origin = clampStr(updates.origin, 80);
    if (updates.destination !== undefined) corePayload.destination = clampStr(updates.destination, 120) || 'Global';
    if (updates.checkInDate !== undefined) {
      const ci = clampStr(updates.checkInDate, 32);
      corePayload.checkInDate = ci.length >= 4 ? ci : new Date().toISOString().slice(0, 10);
    }
    if (updates.checkOutDate !== undefined) corePayload.checkOutDate = clampStr(updates.checkOutDate, 32);
    if (updates.travelersCount !== undefined) {
      corePayload.travelersCount = Math.max(1, Math.min(20, Math.round(Number(updates.travelersCount) || 1)));
    }
    if (updates.baseAmount !== undefined) {
      corePayload.baseAmount = Number.isFinite(Number(updates.baseAmount))
        ? Math.min(100000000, Math.max(0, Number(updates.baseAmount)))
        : 0;
    }
    if (updates.markupAmount !== undefined) {
      corePayload.markupAmount = Number.isFinite(Number(updates.markupAmount))
        ? Math.min(50000000, Math.max(0, Number(updates.markupAmount)))
        : 0;
    }
    if (updates.taxAmount !== undefined) {
      corePayload.taxAmount = Number.isFinite(Number(updates.taxAmount))
        ? Math.min(50000000, Math.max(0, Number(updates.taxAmount)))
        : 0;
    }
    if (updates.discountAmount !== undefined) {
      corePayload.discountAmount = Number.isFinite(Number(updates.discountAmount))
        ? Math.min(50000000, Math.max(0, Number(updates.discountAmount)))
        : 0;
    }
    if (updates.totalAmount !== undefined) {
      corePayload.totalAmount = Number.isFinite(Number(updates.totalAmount))
        ? Math.min(200000000, Math.max(0, Number(updates.totalAmount)))
        : 0;
    }
    if (updates.provider !== undefined) {
      const pv = clampStr(updates.provider, 60);
      corePayload.provider = pv.length >= 2 ? pv : 'MTI Desk';
    }
    if (updates.externalRef !== undefined) corePayload.externalRef = clampStr(updates.externalRef, 120);
    if (
      updates.externalRef === undefined &&
      (updates.reservationPnr !== undefined || updates.airlinePnr !== undefined)
    ) {
      const combined = [
        updates.reservationPnr ? clampStr(updates.reservationPnr, 40).toUpperCase() : '',
        updates.airlinePnr ? clampStr(updates.airlinePnr, 40).toUpperCase() : '',
      ]
        .filter(Boolean)
        .join(' / ');
      if (combined) {
        corePayload.externalRef = clampStr(combined, 120);
      }
    }
    if (updates.promoCode !== undefined) corePayload.promoCode = clampStr(updates.promoCode, 40);
    if (updates.paymentMethod !== undefined) corePayload.paymentMethod = clampStr(updates.paymentMethod, 120);
    if (
      updates.paymentVerificationStatus !== undefined &&
      VALID_PAYMENT_VERIFICATION_STATUSES.has(updates.paymentVerificationStatus)
    ) {
      corePayload.paymentVerificationStatus = updates.paymentVerificationStatus;
    }
    if (updates.paymentVerifiedAt !== undefined) corePayload.paymentVerifiedAt = clampStr(updates.paymentVerifiedAt, 40);
    if (updates.paymentVerifiedByUid !== undefined) {
      corePayload.paymentVerifiedByUid = sanitizeFirestoreDocId(updates.paymentVerifiedByUid, 'usr', 128);
    }
    if (updates.paymentVerifiedByEmail !== undefined) {
      corePayload.paymentVerifiedByEmail = clampStr(updates.paymentVerifiedByEmail, 200);
    }
    if (updates.paymentVerificationNote !== undefined) {
      corePayload.paymentVerificationNote = clampStr(updates.paymentVerificationNote, 300);
    }
    if (updates.addonsSummary !== undefined) corePayload.addonsSummary = clampStr(updates.addonsSummary, 240);
    if (updates.status !== undefined && VALID_BOOKING_STATUSES.has(updates.status)) {
      corePayload.status = updates.status;
    }
    if (updates.paymentStatus !== undefined && VALID_PAYMENT_STATUSES.has(updates.paymentStatus)) {
      corePayload.paymentStatus = updates.paymentStatus;
    }
    if (updates.notes !== undefined) corePayload.notes = clampStr(updates.notes, 500);

    const extendedPayload: Record<string, unknown> = { ...corePayload };
    if (updates.passengers !== undefined) {
      const cleanPax = sanitizeBookingPassengers(updates.passengers);
      extendedPayload.passengers = cleanPax;
      if (updates.ticketNumber === undefined && cleanPax.some((p) => p.ticketNumber)) {
        extendedPayload.ticketNumber = formatCombinedPassengerTickets(cleanPax, undefined, 400);
      }
    }
    if (updates.reservationPnr !== undefined) {
      extendedPayload.reservationPnr = clampStr(updates.reservationPnr, 40).toUpperCase();
    }
    if (updates.airlinePnr !== undefined) {
      extendedPayload.airlinePnr = clampStr(updates.airlinePnr, 40).toUpperCase();
    }
    if (updates.ticketNumber !== undefined) {
      extendedPayload.ticketNumber = clampStr(updates.ticketNumber, 400);
    }
    if (updates.airlineManageUrl !== undefined) {
      extendedPayload.airlineManageUrl = clampStr(updates.airlineManageUrl, 500);
    }
    if (updates.airlineTicketUrl !== undefined) {
      extendedPayload.airlineTicketUrl = clampStr(updates.airlineTicketUrl, 500);
    }
    if (
      updates.ticketDeliveryStatus !== undefined &&
      VALID_TICKET_DELIVERY_STATUSES.has(updates.ticketDeliveryStatus)
    ) {
      extendedPayload.ticketDeliveryStatus = updates.ticketDeliveryStatus;
    }
    if (updates.ticketDeliveredAt !== undefined) {
      extendedPayload.ticketDeliveredAt = clampStr(updates.ticketDeliveredAt, 40);
    }
    if (
      updates.ticketServiceType !== undefined &&
      VALID_TICKET_SERVICE_TYPES.has(updates.ticketServiceType)
    ) {
      extendedPayload.ticketServiceType = updates.ticketServiceType;
    }
    if (
      updates.ticketServiceStatus !== undefined &&
      VALID_TICKET_SERVICE_STATUSES.has(updates.ticketServiceStatus)
    ) {
      extendedPayload.ticketServiceStatus = updates.ticketServiceStatus;
    }
    if (updates.ticketServiceReason !== undefined) {
      extendedPayload.ticketServiceReason = clampStr(updates.ticketServiceReason, 300);
    }
    if (updates.ticketServiceReissueDate !== undefined) {
      extendedPayload.ticketServiceReissueDate = clampStr(updates.ticketServiceReissueDate, 32);
    }
    if (updates.ticketServiceReissueReturnDate !== undefined) {
      extendedPayload.ticketServiceReissueReturnDate = clampStr(updates.ticketServiceReissueReturnDate, 32);
    }
    if (updates.ticketServiceFee !== undefined) {
      extendedPayload.ticketServiceFee = Number.isFinite(Number(updates.ticketServiceFee))
        ? Math.min(50000000, Math.max(0, Number(updates.ticketServiceFee)))
        : 0;
    }
    if (updates.ticketServiceDeskNote !== undefined) {
      extendedPayload.ticketServiceDeskNote = clampStr(updates.ticketServiceDeskNote, 400);
    }
    if (updates.ticketServiceRequestedAt !== undefined) {
      extendedPayload.ticketServiceRequestedAt = clampStr(updates.ticketServiceRequestedAt, 40);
    }
    if (updates.ticketServiceUpdatedAt !== undefined) {
      extendedPayload.ticketServiceUpdatedAt = clampStr(updates.ticketServiceUpdatedAt, 40);
    }

    try {
      await updateDoc(doc(db, 'bookings', id), extendedPayload);
    } catch (innerErr) {
      const code = (innerErr as { code?: string })?.code ?? '';
      const msg = innerErr instanceof Error ? innerErr.message.toLowerCase() : '';
      if (code.includes('not-found') || msg.includes('no document to update')) {
        await updateServerDeskBooking(id, updates);
        return;
      }
      const isPermDenied =
        code.includes('permission-denied') || msg.includes('permission') || msg.includes('insufficient');
      const hasTicketFields =
        updates.reservationPnr !== undefined ||
        updates.airlinePnr !== undefined ||
        updates.ticketNumber !== undefined ||
        updates.ticketDeliveryStatus !== undefined ||
        updates.ticketDeliveredAt !== undefined;
      if (isPermDenied && hasTicketFields) {
        const res = clampStr(updates.reservationPnr ?? '', 40).replace(/\|/g, '/').toUpperCase();
        const air = clampStr(updates.airlinePnr ?? '', 40).replace(/\|/g, '/').toUpperCase();
        const tkt = clampStr(updates.ticketNumber ?? '', 80).replace(/\|/g, '/');
        const sts = updates.ticketDeliveryStatus ?? 'pending';
        const at = clampStr(updates.ticketDeliveredAt ?? '', 40).replace(/\|/g, '/');
        const tag = `[MTI_PNR|${res}|${air}|${tkt}|${sts}|${at}]`;
        const baseNotes = clampStr((updates.notes ?? '').replace(TICKET_META_REGEX, '').trim(), 280);
        corePayload.notes = clampStr(baseNotes ? `${baseNotes}\n${tag}` : tag, 500);
        await updateDoc(doc(db, 'bookings', id), corePayload);
      } else {
        throw innerErr;
      }
    }
    void updateServerDeskBooking(id, updates).catch(() => undefined);
    const pnrLog =
      updates.ticketServiceType && updates.ticketServiceType !== 'none'
        ? `${updates.ticketServiceType.toUpperCase()} (${updates.ticketServiceStatus ?? 'updated'})`
        : updates.reservationPnr || updates.airlinePnr || updates.ticketNumber
          ? `PNR/Ticket: ${[updates.reservationPnr, updates.airlinePnr, updates.ticketNumber].filter(Boolean).join(' · ')}`
          : updates.status ?? 'edited fields';
    await writeAuditLog('UPDATE_BOOKING', 'booking', id, `Updated booking ${id} (${pnrLog})`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function persistDeskBookingUpdate(
  target: Booking,
  updates: Parameters<typeof updateBookingAdmin>[1],
): Promise<Booking> {
  const nowIso = new Date().toISOString();
  const nextResPnr =
    updates.reservationPnr !== undefined
      ? updates.reservationPnr.trim().toUpperCase()
      : (target.reservationPnr ?? '');
  const nextAirPnr =
    updates.airlinePnr !== undefined
      ? updates.airlinePnr.trim().toUpperCase()
      : (target.airlinePnr ?? '');
  const nextExternalRef =
    updates.externalRef !== undefined
      ? updates.externalRef.trim()
      : [nextResPnr, nextAirPnr].filter(Boolean).join(' / ') || (target.externalRef ?? '');

  const nextPassengers =
    updates.passengers !== undefined ? sanitizeBookingPassengers(updates.passengers) : undefined;
  const nextTicketNumber =
    updates.ticketNumber !== undefined
      ? formatCombinedPassengerTickets(nextPassengers ?? target.passengers, updates.ticketNumber, 400)
      : nextPassengers && nextPassengers.some((p) => p.ticketNumber)
        ? formatCombinedPassengerTickets(nextPassengers, target.ticketNumber, 400)
        : undefined;

  const mergedPatch: Partial<Booking> = {
    ...updates,
    ...(updates.customerEmail !== undefined ? { customerEmail: updates.customerEmail.trim().toLowerCase() } : {}),
    ...(nextPassengers !== undefined ? { passengers: nextPassengers } : {}),
    ...(updates.reservationPnr !== undefined ? { reservationPnr: nextResPnr } : {}),
    ...(updates.airlinePnr !== undefined ? { airlinePnr: nextAirPnr } : {}),
    ...(nextTicketNumber !== undefined ? { ticketNumber: nextTicketNumber } : {}),
    ...(updates.externalRef !== undefined || updates.reservationPnr !== undefined || updates.airlinePnr !== undefined
      ? { externalRef: nextExternalRef }
      : {}),
    updatedAt: nowIso,
  };

  const nextBooking: Booking = {
    ...target,
    ...mergedPatch,
  };

  const isSettingRefunded = updates.paymentStatus === 'refunded' && target.paymentStatus !== 'refunded';
  const isApprovingOrCompletingVoidOrRefund =
    (updates.ticketServiceStatus === 'approved' || updates.ticketServiceStatus === 'completed') &&
    (nextBooking.ticketServiceType === 'void' || nextBooking.ticketServiceType === 'refund');
  if (
    (isSettingRefunded || isApprovingOrCompletingVoidOrRefund) &&
    !canAdminRefundBooking({
      paymentStatus: target.paymentStatus,
      ticketNumber: nextBooking.ticketNumber,
      reservationPnr: nextBooking.reservationPnr,
      airlinePnr: nextBooking.airlinePnr,
    })
  ) {
    throw new Error(
      'Refund & Void actions unlock only after payment is confirmed (Paid) and Ticket Number + PNR are entered.',
    );
  }

  if (target.id.startsWith('bk_local_')) {
    const activeUser = getActiveClientUser();
    if (activeUser && activeUser.emailVerified) {
      const tokenResult = await activeUser.getIdTokenResult(true).catch(() => null);
      if (tokenResult?.claims?.email_verified === true) {
        try {
          const matchedUid =
            target.userId &&
            target.userId !== 'guest' &&
            target.userId !== 'admin_manual' &&
            target.userId !== 'manager_desk'
              ? target.userId
              : (await findRegisteredUserUidByEmail(nextBooking.customerEmail)) || activeUser.uid;
          const { id: _oldId, createdAt: _c, updatedAt: _u, ...rest } = nextBooking;
          const newId = await createBookingDoc({
            ...rest,
            userId: matchedUid,
          });
          const promoted: Booking = {
            ...nextBooking,
            id: newId,
            userId: matchedUid,
          };
          replaceLocalBooking(target.id, promoted);
          if (isSettingRefunded) {
            await creditWalletRefundAuto({
              booking: promoted,
              refundAmountUsd: computeNetRefundUsd(promoted, updates.ticketServiceFee),
              reason: updates.ticketServiceDeskNote || updates.notes || `Refund for booking ${promoted.bookingRef}`,
            }).catch(() => undefined);
          }
          return promoted;
        } catch {
          // Keep updated local booking when remote creation is restricted
        }
      }
    }
    upsertLocalBooking(nextBooking);
    if (isSettingRefunded) {
      creditLocalWalletRefundFallback({
        booking: nextBooking,
        refundAmountUsd: computeNetRefundUsd(nextBooking, updates.ticketServiceFee),
        note: updates.ticketServiceDeskNote || updates.notes || `Refund for booking ${nextBooking.bookingRef}`,
      });
    }
    return nextBooking;
  }

  await updateBookingAdmin(target.id, updates);
  updateLocalBooking(target.id, mergedPatch, target.bookingRef);
  if (isSettingRefunded) {
    await creditWalletRefundAuto({
      booking: nextBooking,
      refundAmountUsd: computeNetRefundUsd(nextBooking, updates.ticketServiceFee),
      reason: updates.ticketServiceDeskNote || updates.notes || `Refund for booking ${nextBooking.bookingRef}`,
    }).catch(() => undefined);
  }
  return nextBooking;
}

export async function syncLocalBookingsWithDesk(
  remote: Booking[],
  isDeskRole: boolean,
  allowUserLookup = true,
): Promise<Booking[]> {
  const local = loadLocalBookings();
  const promotedRemote: Booking[] = [];
  const activeUser = getActiveClientUser();

  if (isDeskRole && activeUser?.emailVerified) {
    const tokenResult = await activeUser.getIdTokenResult().catch(() => null);
    if (tokenResult?.claims?.email_verified === true) {
      const remoteRefs = new Set(remote.map((r) => r.bookingRef));
      for (const l of local) {
        if (l.id.startsWith('bk_local_') && !remoteRefs.has(l.bookingRef)) {
          try {
            const matchedUid =
              l.userId &&
              l.userId !== 'guest' &&
              l.userId !== 'admin_manual' &&
              l.userId !== 'manager_desk'
                ? l.userId
                : (allowUserLookup ? await findRegisteredUserUidByEmail(l.customerEmail) : null) ||
                  activeUser.uid;
            const { id: _oldId, createdAt: _c, updatedAt: _u, ...rest } = l;
            const newId = await createBookingDoc({
              ...rest,
              userId: matchedUid,
            });
            const promoted: Booking = {
              ...l,
              id: newId,
              userId: matchedUid,
            };
            replaceLocalBooking(l.id, promoted);
            promotedRemote.push(promoted);
            remoteRefs.add(l.bookingRef);
          } catch {
            // Keep local booking if promotion is blocked
          }
        }
      }
    }
  }

  return mergeRemoteAndLocalBookings([...promotedRemote, ...remote], loadLocalBookings());
}

export async function syncCustomerLocalBookings(
  uid: string,
  _email?: string | null,
): Promise<void> {
  const activeUser = getActiveClientUser();
  if (!activeUser || activeUser.uid !== uid || !activeUser.emailVerified) return;
  const tokenResult = await activeUser.getIdTokenResult().catch(() => null);
  if (tokenResult?.claims?.email_verified !== true) return;

  const local = loadLocalBookings();
  for (const l of local) {
    if (!l.id.startsWith('bk_local_')) continue;
    // Strict account isolation: only promote local records already created under this exact UID.
    const ownsBooking = (l.userId ?? '').trim() === uid;
    if (!ownsBooking) continue;

    try {
      const {
        id: _oldId,
        createdAt: _c,
        updatedAt: _u,
        reservationPnr: _rp,
        airlinePnr: _ap,
        ticketNumber: _tn,
        airlineManageUrl: _mu,
        airlineTicketUrl: _tu,
        ticketDeliveredAt: _td,
        ticketServiceType: _tst,
        ticketServiceStatus: _tss,
        ticketServiceReason: _tsr,
        ticketServiceReissueDate: _tsrd,
        ticketServiceReissueReturnDate: _tsrrd,
        ticketServiceFee: _tsf,
        ticketServiceDeskNote: _tsdn,
        ticketServiceRequestedAt: _tsra,
        ticketServiceUpdatedAt: _tsua,
        ...rest
      } = l;
      const newId = await createBookingDoc({
        ...rest,
        userId: uid,
        status: 'pending',
        paymentStatus: 'unpaid',
        ticketDeliveryStatus: 'pending',
      });
      replaceLocalBooking(l.id, {
        ...l,
        id: newId,
        userId: uid,
      });
    } catch {
      // Keep local record if remote rejects duplicate/invalid payload
    }
  }
}

export async function deleteBookingAdmin(id: string): Promise<void> {
  if (isUsingServerSession()) {
    await deleteServerAdminBooking(id);
    return;
  }
  const path = `bookings/${id}`;
  try {
    await deleteDoc(doc(db, 'bookings', id)).catch(() => undefined);
    await deleteServerAdminBooking(id).catch(() => undefined);
    await writeAuditLog('DELETE_BOOKING', 'booking', id, `Deleted booking ${id}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Saved Travelers & Wishlist ---

export async function fetchUserTravelers(uid: string): Promise<SavedTraveler[]> {
  if (isUsingServerSession() || hasServerUid(uid)) {
    return fetchServerTravelers().catch(() => []);
  }
  const path = `users/${uid}/travelers`;
  try {
    const q = query(collection(db, 'users', uid, 'travelers'), orderBy('createdAt', 'desc'), limit(50));
    const [snap, serverRows] = await Promise.all([
      getDocs(q),
      fetchServerTravelers().catch(() => []),
    ]);
    const fsRows = snap.docs.map((d) => {
      const data = d.data();
      const rawCustomFields = Array.isArray(data.customFields)
        ? data.customFields
            .filter((item): item is { label: string; value: string } => Boolean(item && typeof item === 'object' && 'label' in item))
            .map((item) => ({
              label: String(item.label ?? '').slice(0, 40),
              value: String(item.value ?? '').slice(0, 120),
            }))
        : [];
      return {
        id: d.id,
        userId: String(data.userId ?? uid),
        profileLabel: data.profileLabel ? String(data.profileLabel) : '',
        profileCategory: data.profileCategory ? String(data.profileCategory) : 'Personal',
        title: (data.title as SavedTraveler['title']) ?? 'MR.',
        firstName: String(data.firstName ?? ''),
        lastName: String(data.lastName ?? ''),
        email: data.email ? String(data.email) : '',
        phone: data.phone ? String(data.phone) : '',
        dob: data.dob ? String(data.dob) : '',
        gender: data.gender ? String(data.gender) : '',
        nid: data.nid ? String(data.nid) : '',
        nationality: String(data.nationality ?? 'Bangladesh'),
        passportNumber: data.passportNumber ? String(data.passportNumber) : '',
        passportExpiry: data.passportExpiry ? String(data.passportExpiry) : '',
        passportCountry: data.passportCountry ? String(data.passportCountry) : 'Bangladesh',
        frequentFlyer: data.frequentFlyer ? String(data.frequentFlyer) : '',
        seatPreference: data.seatPreference ? String(data.seatPreference) : '',
        mealPreference: data.mealPreference ? String(data.mealPreference) : '',
        homeAirport: data.homeAirport ? String(data.homeAirport) : '',
        company: data.company ? String(data.company) : '',
        notes: data.notes ? String(data.notes) : '',
        colorTheme: data.colorTheme ? (String(data.colorTheme) as SavedTraveler['colorTheme']) : 'aurora',
        isDefault: Boolean(data.isDefault),
        customFields: rawCustomFields,
        createdAt: normalizeTimestamp(data.createdAt),
        updatedAt: normalizeTimestamp(data.updatedAt),
      };
    });
    return mergeByIdPreferNewer(fsRows, serverRows);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveTravelerDoc(
  uid: string,
  input: Omit<SavedTraveler, 'id' | 'userId' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<string> {
  if (isUsingServerSession() || hasServerUid(uid)) {
    const saved = await saveServerTraveler(input);
    return saved.id;
  }
  const safeUid = sanitizeFirestoreDocId(uid, 'usr', 128);
  const id = input.id?.trim() ? sanitizeFirestoreDocId(input.id, 'trv', 128) : makeSafeId('trv');
  const path = `users/${safeUid}/travelers/${id}`;
  try {
    const clean = sanitizeSavedTravelerPayload({ ...input, id, userId: safeUid });
    const ref = doc(db, 'users', safeUid, 'travelers', id);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const { id: _id, userId: _userId, ...updateFields } = clean;
      await updateDoc(ref, {
        ...updateFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...clean,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const nowIso = new Date().toISOString();
    void mirrorEntityToServer({
      entityType: 'traveler',
      id,
      uid: safeUid,
      record: { ...clean, createdAt: nowIso, updatedAt: nowIso },
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteTravelerDoc(uid: string, id: string): Promise<void> {
  if (isUsingServerSession() || hasServerUid(uid)) {
    await deleteServerTraveler(id);
    return;
  }
  const path = `users/${uid}/travelers/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'travelers', id));
    void deleteServerTraveler(id).catch(() => undefined);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchSavedItems(uid: string): Promise<SavedItem[]> {
  if (isUsingServerSession() || hasServerUid(uid)) {
    return fetchServerSavedItems().catch(() => []);
  }
  const path = `users/${uid}/saved`;
  try {
    const q = query(collection(db, 'users', uid, 'saved'), orderBy('createdAt', 'desc'), limit(50));
    const [snap, serverRows] = await Promise.all([
      getDocs(q),
      fetchServerSavedItems().catch(() => []),
    ]);
    const fsRows = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        userId: String(data.userId ?? uid),
        itemType: (data.itemType as SavedItem['itemType']) ?? 'hotel',
        title: String(data.title ?? ''),
        subtitle: data.subtitle ? String(data.subtitle) : '',
        price: Number(data.price ?? 0),
        currency: String(data.currency ?? 'USD'),
        imageUrl: data.imageUrl ? String(data.imageUrl) : '',
        createdAt: normalizeTimestamp(data.createdAt),
      };
    });
    return mergeByIdPreferNewer(fsRows, serverRows);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveItemDoc(
  uid: string,
  input: Omit<SavedItem, 'userId' | 'createdAt'>,
): Promise<void> {
  if (isUsingServerSession() || hasServerUid(uid)) {
    await saveServerItem(input);
    return;
  }
  const safeUid = sanitizeFirestoreDocId(uid, 'usr', 128);
  const id = sanitizeFirestoreDocId(input.id, 'sav', 80);
  const path = `users/${safeUid}/saved/${id}`;
  try {
    const clean = sanitizeSavedItemPayload({ ...input, id, userId: safeUid });
    await setDoc(doc(db, 'users', safeUid, 'saved', id), {
      ...clean,
      createdAt: serverTimestamp(),
    });
    void mirrorEntityToServer({
      entityType: 'saved_item',
      id,
      uid: safeUid,
      record: { ...clean, createdAt: new Date().toISOString() },
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteSavedItemDoc(uid: string, id: string): Promise<void> {
  if (isUsingServerSession() || hasServerUid(uid)) {
    await deleteServerItem(id);
    return;
  }
  const path = `users/${uid}/saved/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'saved', id));
    void deleteServerItem(id).catch(() => undefined);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Inquiries (Visa Assistance, Tour Consultation, Custom Tour, Chat) ---

function mapInquiryDoc(id: string, d: Record<string, unknown>): Inquiry {
  return {
    id,
    userId: String(d.userId ?? ''),
    inquiryType: (d.inquiryType as Inquiry['inquiryType']) ?? 'support_chat',
    name: String(d.name ?? ''),
    email: String(d.email ?? ''),
    phone: d.phone ? String(d.phone) : '',
    countryOrDestination: d.countryOrDestination ? String(d.countryOrDestination) : '',
    preferredDate: d.preferredDate ? String(d.preferredDate) : '',
    message: d.message ? String(d.message) : '',
    status: (d.status as Inquiry['status']) ?? 'new',
    adminNotes: d.adminNotes ? String(d.adminNotes) : '',
    createdAt: normalizeTimestamp(d.createdAt),
    updatedAt: normalizeTimestamp(d.updatedAt),
  };
}

export async function createInquiryDoc(
  input: Omit<Inquiry, 'id' | 'status' | 'adminNotes' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const id = makeSafeId('inq');
  const activeUid = getActiveClientUser()?.uid || input.userId;
  if (isUsingServerSession()) {
    const srvRes = await createServerInquiry({ ...input, id, userId: activeUid });
    if (srvRes?.id) return srvRes.id;
    const nowIso = new Date().toISOString();
    saveLocalInquiry(activeUid, {
      ...input,
      id,
      userId: activeUid,
      status: 'new',
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    return id;
  }
  try {
    const clean = sanitizeInquiryCreatePayload(
      id,
      { ...input, userId: activeUid },
      activeUid,
    );
    await setDoc(doc(db, 'inquiries', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    void createServerInquiry({ ...input, id, userId: activeUid });
    return id;
  } catch {
    const srvRes = await createServerInquiry({ ...input, id, userId: activeUid });
    if (srvRes?.id) return srvRes.id;
    const nowIso = new Date().toISOString();
    saveLocalInquiry(activeUid, {
      ...input,
      id,
      userId: activeUid,
      status: 'new',
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    return id;
  }
}

export async function fetchAllInquiriesAdmin(): Promise<Inquiry[]> {
  if (isUsingServerSession()) {
    const snap = await fetchServerDeskSnapshot();
    return snap.inquiries;
  }
  const path = 'inquiries';
  try {
    const q = query(collection(db, 'inquiries'), orderBy('createdAt', 'desc'), limit(200));
    const [snap, deskSnap] = await Promise.all([
      getDocs(q),
      fetchServerDeskSnapshot().catch(() => null),
    ]);
    const fsRows = snap.docs.map((d) => mapInquiryDoc(d.id, d.data()));
    return deskSnap ? mergeByIdPreferNewer(fsRows, deskSnap.inquiries) : fsRows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateInquiryAdmin(
  id: string,
  updates: { status?: Inquiry['status']; adminNotes?: string },
): Promise<void> {
  if (isUsingServerSession()) {
    await updateServerDeskInquiry(
      id,
      updates.status ?? 'in_progress',
      updates.adminNotes ?? '',
    );
    return;
  }
  const safeId = sanitizeFirestoreDocId(id, 'inq', 128);
  const path = `inquiries/${safeId}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.status !== undefined && VALID_INQUIRY_STATUSES.has(updates.status)) {
      payload.status = updates.status;
    }
    if (updates.adminNotes !== undefined) payload.adminNotes = clampStr(updates.adminNotes, 500);
    await updateDoc(doc(db, 'inquiries', safeId), payload).catch(async (err) => {
      const code = (err as { code?: string })?.code ?? '';
      if (code.includes('not-found')) {
        await updateServerDeskInquiry(safeId, updates.status ?? 'in_progress', updates.adminNotes ?? '');
        return;
      }
      throw err;
    });
    void updateServerDeskInquiry(safeId, updates.status ?? 'in_progress', updates.adminNotes ?? '').catch(() => undefined);
    await writeAuditLog('UPDATE_INQUIRY', 'inquiry', safeId, `Updated inquiry ${safeId} -> ${updates.status ?? 'notes'}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteInquiryAdmin(id: string): Promise<void> {
  if (isUsingServerSession()) {
    await deleteServerAdminInquiry(id);
    return;
  }
  const path = `inquiries/${id}`;
  try {
    await deleteDoc(doc(db, 'inquiries', id)).catch(() => undefined);
    await deleteServerAdminInquiry(id).catch(() => undefined);
    await writeAuditLog('DELETE_INQUIRY', 'inquiry', id, `Deleted inquiry ${id}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Reviews ---

function mapReviewDoc(id: string, d: Record<string, unknown>): Review {
  return {
    id,
    userId: String(d.userId ?? ''),
    authorName: String(d.authorName ?? ''),
    targetType: (d.targetType as Review['targetType']) ?? 'hotel',
    targetTitle: String(d.targetTitle ?? ''),
    rating: Number(d.rating ?? 5),
    comment: String(d.comment ?? ''),
    status: (d.status as Review['status']) ?? 'published',
    createdAt: normalizeTimestamp(d.createdAt),
    updatedAt: normalizeTimestamp(d.updatedAt),
  };
}

export async function fetchUserReviews(uid: string): Promise<Review[]> {
  if (isUsingServerSession() || hasServerUid(uid)) {
    const all = await fetchServerReviews().catch(() => []);
    return all.filter((r) => r.userId === uid);
  }
  const path = 'reviews';
  try {
    const q = query(
      collection(db, 'reviews'),
      where('userId', '==', uid),
      limit(50),
    );
    const [snap, serverRows] = await Promise.all([
      getDocs(q),
      fetchServerReviews().catch(() => []),
    ]);
    const fsRows = snap.docs.map((d) => mapReviewDoc(d.id, d.data()));
    return mergeByIdPreferNewer(
      fsRows,
      serverRows.filter((r) => r.userId === uid),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createReviewDoc(
  input: Omit<Review, 'id' | 'status' | 'createdAt' | 'updatedAt'>,
): Promise<string> {
  const activeUid = getActiveClientUser()?.uid || input.userId;
  if (isUsingServerSession()) {
    const created = await createServerReview({ ...input, userId: activeUid });
    return created.id;
  }
  const id = makeSafeId('rev');
  const path = `reviews/${id}`;
  try {
    const clean = sanitizeReviewCreatePayload(
      id,
      { ...input, userId: activeUid },
      activeUid,
    );
    await setDoc(doc(db, 'reviews', id), {
      ...clean,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    void createServerReview({ ...input, id, userId: activeUid }).catch(() => undefined);
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchAllReviewsAdmin(): Promise<Review[]> {
  if (isUsingServerSession()) {
    const snap = await fetchServerDeskSnapshot();
    return snap.reviews;
  }
  const path = 'reviews';
  try {
    const q = query(collection(db, 'reviews'), orderBy('createdAt', 'desc'), limit(200));
    const [snap, deskSnap] = await Promise.all([
      getDocs(q),
      fetchServerDeskSnapshot().catch(() => null),
    ]);
    const fsRows = snap.docs.map((d) => mapReviewDoc(d.id, d.data()));
    return deskSnap ? mergeByIdPreferNewer(fsRows, deskSnap.reviews) : fsRows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateReviewStatusAdmin(
  id: string,
  status: Review['status'],
): Promise<void> {
  if (isUsingServerSession()) {
    await updateServerReviewStatus(id, status);
    return;
  }
  const safeId = sanitizeFirestoreDocId(id, 'rev', 128);
  const path = `reviews/${safeId}`;
  try {
    const nextStatus = VALID_REVIEW_STATUSES.has(status) ? status : 'published';
    await updateDoc(doc(db, 'reviews', safeId), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
    await updateServerReviewStatus(safeId, nextStatus).catch(() => undefined);
    await writeAuditLog('MODERATE_REVIEW', 'review', safeId, `Set review ${safeId} status=${nextStatus}`);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteReviewDoc(id: string): Promise<void> {
  if (isUsingServerSession()) {
    await deleteServerReview(id);
    return;
  }
  const path = `reviews/${id}`;
  try {
    await deleteDoc(doc(db, 'reviews', id)).catch(() => undefined);
    await deleteServerAdminReview(id).catch(() => deleteServerReview(id).catch(() => undefined));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Users & RBAC ---

export async function fetchAllUsersAdmin(): Promise<UserProfile[]> {
  if (isUsingServerSession()) {
    const snap = await fetchServerDeskSnapshot();
    return snap.users;
  }
  const path = 'users';
  try {
    const q = query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(200));
    const [snap, deskSnap] = await Promise.all([
      getDocs(q),
      fetchServerDeskSnapshot().catch(() => null),
    ]);
    const fsUsers = snap.docs.map((d) => mapUserProfile(d.id, d.data()));
    return deskSnap ? mergeUsersPreferServerOverrides(fsUsers, deskSnap.users) : fsUsers;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

const ALLOWED_USER_PROFILE_KEYS = new Set([
  'uid', 'email', 'displayName', 'phone', 'whatsapp', 'company', 'profession', 'role', 'accountStatus',
  'agentStatus', 'agencyName', 'tradeLicenseNumber', 'civilAviationLicense', 'atabNumber', 'iataCode', 'tinNumber',
  'businessAddress', 'businessCity', 'ownerName', 'agentAppliedAt', 'agentReviewedAt', 'agentReviewNote',
  'agentCommissionPercent', 'roleLockedByAdmin',
  'avatarUrl', 'avatarBadge', 'profileTheme',
  'firstName', 'lastName', 'dob', 'nid', 'gender', 'maritalStatus', 'bloodGroup',
  'presentAddress', 'permanentAddress', 'passportNumber', 'passportExpiry', 'passportCountry',
  'emergencyContact', 'nationality', 'religion', 'preferredLanguage',
  'homeAirport', 'seatPreference', 'mealPreference', 'frequentFlyer', 'bio',
  'loyaltyPoints', 'loyaltyTier', 'walletBalance', 'lastWalletTxId', 'createdAt', 'updatedAt',
]);

const VALID_PROFILE_THEMES = new Set(['aurora', 'sunset', 'emerald', 'ocean', 'royal']);

const USER_PROFILE_STR_LIMITS: Record<string, number> = {
  phone: 32,
  whatsapp: 32,
  company: 120,
  profession: 100,
  agencyName: 140,
  tradeLicenseNumber: 80,
  civilAviationLicense: 80,
  atabNumber: 60,
  iataCode: 40,
  tinNumber: 60,
  businessAddress: 240,
  businessCity: 80,
  ownerName: 100,
  agentAppliedAt: 40,
  agentReviewedAt: 40,
  agentReviewNote: 300,
  avatarUrl: 500,
  avatarBadge: 24,
  firstName: 80,
  lastName: 80,
  dob: 32,
  nid: 40,
  gender: 24,
  maritalStatus: 24,
  bloodGroup: 12,
  presentAddress: 240,
  permanentAddress: 240,
  passportNumber: 40,
  passportExpiry: 32,
  passportCountry: 80,
  emergencyContact: 64,
  nationality: 80,
  religion: 40,
  preferredLanguage: 40,
  homeAirport: 16,
  seatPreference: 40,
  mealPreference: 40,
  frequentFlyer: 60,
  bio: 320,
};

function hasLegacyUserProfileAnomalies(data: Record<string, unknown>): boolean {
  for (const key of Object.keys(data)) {
    if (!ALLOWED_USER_PROFILE_KEYS.has(key)) return true;
  }
  if (typeof data.uid !== 'string' || !data.uid) return true;
  if (typeof data.email !== 'string' || data.email.length < 3 || data.email.length > 200) return true;
  if (typeof data.displayName !== 'string' || data.displayName.length < 1 || data.displayName.length > 100) return true;
  if (!(data.createdAt instanceof Timestamp)) return true;
  if ('lastWalletTxId' in data) {
    if (typeof data.lastWalletTxId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(data.lastWalletTxId)) {
      return true;
    }
  }
  if ('loyaltyPoints' in data && (!Number.isInteger(data.loyaltyPoints) || Number(data.loyaltyPoints) < 0)) {
    return true;
  }
  if ('profileTheme' in data && !VALID_PROFILE_THEMES.has(String(data.profileTheme))) {
    return true;
  }
  if ('agentCommissionPercent' in data && (typeof data.agentCommissionPercent !== 'number' || !Number.isFinite(data.agentCommissionPercent) || data.agentCommissionPercent < 0 || data.agentCommissionPercent > 50)) {
    return true;
  }
  for (const [k, maxLen] of Object.entries(USER_PROFILE_STR_LIMITS)) {
    if (k in data && (typeof data[k] !== 'string' || (data[k] as string).length > maxLen)) {
      return true;
    }
  }
  return false;
}

function buildSanitizedFullUserDoc(
  safeTargetUid: string,
  targetUser: UserProfile,
  existingData: Record<string, unknown> | null,
  overrideFields: Record<string, unknown>,
): Record<string, unknown> {
  const source = existingData ?? {};
  const rawEmail = clampStr(String(source.email ?? targetUser.email ?? ''), 200);
  const cleanEmail = rawEmail.length >= 3 ? rawEmail : `${safeTargetUid}@malihatravels.local`;
  const rawDisplayName = clampStr(
    String(source.displayName ?? targetUser.displayName ?? cleanEmail.split('@')[0] ?? 'Traveler'),
    100,
  );
  const cleanDisplayName = rawDisplayName.length >= 1 ? rawDisplayName : 'Traveler';
  const rawTier = String(overrideFields.loyaltyTier ?? source.loyaltyTier ?? targetUser.loyaltyTier ?? 'Bronze') as LoyaltyTier;
  const cleanTier: LoyaltyTier = VALID_LOYALTY_TIERS.has(rawTier) ? rawTier : 'Bronze';
  const rawPoints = Number(overrideFields.loyaltyPoints ?? source.loyaltyPoints ?? targetUser.loyaltyPoints ?? 120);
  const cleanPoints = Math.max(0, Math.min(10000000, Math.round(Number.isFinite(rawPoints) ? rawPoints : 120)));
  const rawWallet = Number(source.walletBalance ?? targetUser.walletBalance ?? 0);
  const cleanWallet = Math.max(0, Math.min(100000000, sanitizeWalletAmount(rawWallet)));

  const docData: Record<string, unknown> = {
    uid: typeof source.uid === 'string' && source.uid ? source.uid : safeTargetUid,
    email: cleanEmail,
    displayName: cleanDisplayName,
    role: overrideFields.role ?? targetUser.role ?? 'customer',
    accountStatus: overrideFields.accountStatus ?? targetUser.accountStatus ?? 'active',
    roleLockedByAdmin: true,
    loyaltyTier: cleanTier,
    loyaltyPoints: cleanPoints,
    walletBalance: cleanWallet,
    createdAt: source.createdAt instanceof Timestamp ? source.createdAt : serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  for (const [k, maxLen] of Object.entries(USER_PROFILE_STR_LIMITS)) {
    const val = source[k];
    if (typeof val === 'string') {
      docData[k] = val.slice(0, maxLen);
    }
  }

  const rawTheme = String(source.profileTheme ?? targetUser.profileTheme ?? '');
  if (VALID_PROFILE_THEMES.has(rawTheme)) {
    docData.profileTheme = rawTheme;
  }

  const rawTxId = typeof source.lastWalletTxId === 'string' ? source.lastWalletTxId.trim() : '';
  if (/^[a-zA-Z0-9_-]{1,128}$/.test(rawTxId)) {
    docData.lastWalletTxId = rawTxId;
  }

  const rawComm = overrideFields.agentCommissionPercent ?? source.agentCommissionPercent;
  if (typeof rawComm === 'number' && Number.isFinite(rawComm)) {
    docData.agentCommissionPercent = Math.max(0, Math.min(50, Math.round(rawComm * 10) / 10));
  }

  const rawAgentStatus = String(overrideFields.agentStatus ?? source.agentStatus ?? targetUser.agentStatus ?? 'none') as AgentApprovalStatus;
  if (VALID_AGENT_STATUSES.has(rawAgentStatus)) {
    docData.agentStatus = rawAgentStatus;
  }

  for (const [k, v] of Object.entries(overrideFields)) {
    if (v !== undefined) {
      docData[k] = v;
    }
  }
  docData.uid = typeof source.uid === 'string' && source.uid ? source.uid : safeTargetUid;
  docData.createdAt = source.createdAt instanceof Timestamp ? source.createdAt : serverTimestamp();
  docData.updatedAt = serverTimestamp();
  return docData;
}

async function syncAdminMembershipForRole(
  actorUid: string,
  safeTargetUid: string,
  email: string,
  nextRole: UserRole,
): Promise<void> {
  const adminRef = doc(db, 'admins', safeTargetUid);
  const adminSnap = await getDoc(adminRef).catch(() => null);
  if (nextRole === 'admin') {
    if (!adminSnap || !adminSnap.exists()) {
      const cleanEmail = clampStr(email, 200);
      await setDoc(adminRef, {
        uid: safeTargetUid,
        email: cleanEmail.length >= 3 ? cleanEmail : `${safeTargetUid}@malihatravels.local`,
        grantedBy: sanitizeFirestoreDocId(actorUid, 'admin', 128),
        createdAt: serverTimestamp(),
      });
    }
  } else if (safeTargetUid !== actorUid && adminSnap && adminSnap.exists()) {
    await deleteDoc(adminRef);
  }
}

export async function updateUserRoleAndStatusAdmin(
  targetUser: UserProfile,
  updates: {
    role?: UserRole;
    accountStatus?: AccountStatus;
    loyaltyTier?: LoyaltyTier;
    loyaltyPoints?: number;
    agentStatus?: AgentApprovalStatus;
    agentCommissionPercent?: number;
    agentReviewNote?: string;
  },
): Promise<UserProfile> {
  const actorUid = getActiveClientUser()?.uid;
  if (!actorUid) throw new Error('Authentication required.');
  const safeTargetUid = sanitizeFirestoreDocId(targetUser.uid, 'usr', 128);
  const rawRole = updates.role ?? targetUser.role;
  const nextRole: UserRole = VALID_USER_ROLES.has(rawRole) ? rawRole : 'customer';
  const rawStatus = updates.accountStatus ?? targetUser.accountStatus;
  const nextStatus: AccountStatus = VALID_ACCOUNT_STATUSES.has(rawStatus) ? rawStatus : 'active';

  const resolvedAgentStatus: AgentApprovalStatus | undefined =
    updates.agentStatus !== undefined && VALID_AGENT_STATUSES.has(updates.agentStatus)
      ? updates.agentStatus
      : nextRole === 'agent' && targetUser.agentStatus !== 'approved'
        ? 'approved'
        : updates.role !== undefined && nextRole !== 'agent' && targetUser.agentStatus && targetUser.agentStatus !== 'none'
          ? 'none'
          : undefined;
  const cleanCommission =
    updates.agentCommissionPercent !== undefined && Number.isFinite(Number(updates.agentCommissionPercent))
      ? Math.max(0, Math.min(50, Math.round(Number(updates.agentCommissionPercent) * 10) / 10))
      : undefined;
  const cleanLoyaltyTier =
    updates.loyaltyTier !== undefined && VALID_LOYALTY_TIERS.has(updates.loyaltyTier)
      ? updates.loyaltyTier
      : undefined;
  const cleanLoyaltyPoints =
    updates.loyaltyPoints !== undefined
      ? Math.max(0, Math.min(10000000, Math.round(Number(updates.loyaltyPoints) || 0)))
      : undefined;
  const cleanReviewNote =
    updates.agentReviewNote !== undefined ? clampStr(updates.agentReviewNote, 300) : undefined;

  const serverExtra = {
    ...(cleanLoyaltyTier !== undefined ? { loyaltyTier: cleanLoyaltyTier } : {}),
    ...(cleanLoyaltyPoints !== undefined ? { loyaltyPoints: cleanLoyaltyPoints } : {}),
    ...(resolvedAgentStatus !== undefined ? { agentStatus: resolvedAgentStatus } : {}),
    ...(cleanCommission !== undefined ? { agentCommissionPercent: cleanCommission } : {}),
    ...(cleanReviewNote !== undefined ? { agentReviewNote: cleanReviewNote } : {}),
  };

  if (isUsingServerSession() || hasServerUid(safeTargetUid)) {
    return updateServerAdminUserRole(safeTargetUid, nextRole, nextStatus, serverExtra);
  }

  const path = `users/${safeTargetUid}`;
  const userRef = doc(db, 'users', safeTargetUid);
  try {
    const existingSnap = await getDoc(userRef);
    if (!existingSnap.exists()) {
      return await updateServerAdminUserRole(safeTargetUid, nextRole, nextStatus, serverExtra);
    }
    const existingData = existingSnap.data() as Record<string, unknown>;

    const payload: Record<string, unknown> = {
      role: nextRole,
      accountStatus: nextStatus,
      roleLockedByAdmin: true,
      updatedAt: serverTimestamp(),
    };
    if (cleanLoyaltyTier !== undefined) payload.loyaltyTier = cleanLoyaltyTier;
    if (cleanLoyaltyPoints !== undefined) payload.loyaltyPoints = cleanLoyaltyPoints;
    if (resolvedAgentStatus !== undefined) {
      payload.agentStatus = resolvedAgentStatus;
      if (updates.agentStatus !== undefined || (nextRole === 'agent' && targetUser.agentStatus !== 'approved')) {
        payload.agentReviewedAt = new Date().toISOString().slice(0, 40);
      }
    }
    if (cleanCommission !== undefined) payload.agentCommissionPercent = cleanCommission;
    if (cleanReviewNote !== undefined) payload.agentReviewNote = cleanReviewNote;

    if (hasLegacyUserProfileAnomalies(existingData)) {
      await setDoc(userRef, buildSanitizedFullUserDoc(safeTargetUid, targetUser, existingData, payload));
    } else {
      try {
        await updateDoc(userRef, payload);
      } catch {
        await setDoc(userRef, buildSanitizedFullUserDoc(safeTargetUid, targetUser, existingData, payload));
      }
    }

    await syncAdminMembershipForRole(actorUid, safeTargetUid, targetUser.email, nextRole);

    await writeAuditLog(
      'UPDATE_USER_RBAC',
      'user',
      safeTargetUid,
      `Set ${targetUser.email} role=${nextRole}, status=${nextStatus} (locked)`,
    ).catch(() => undefined);

    void updateServerAdminUserRole(safeTargetUid, nextRole, nextStatus, serverExtra).catch(() => undefined);

    const verifiedSnap = await getDoc(userRef).catch(() => null);
    if (verifiedSnap && verifiedSnap.exists()) {
      return mapUserProfile(safeTargetUid, verifiedSnap.data(), targetUser.email, targetUser.displayName);
    }
    return {
      ...targetUser,
      role: nextRole,
      accountStatus: nextStatus,
      loyaltyTier: cleanLoyaltyTier ?? targetUser.loyaltyTier,
      loyaltyPoints: cleanLoyaltyPoints ?? targetUser.loyaltyPoints,
      agentStatus: resolvedAgentStatus ?? targetUser.agentStatus,
      agentCommissionPercent: cleanCommission ?? targetUser.agentCommissionPercent,
      roleLockedByAdmin: true,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    const code = (error as { code?: string })?.code ?? '';
    if (code === 'not-found' || code === 'permission-denied') {
      return updateServerAdminUserRole(safeTargetUid, nextRole, nextStatus, serverExtra);
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function reviewAgentApplicationAdmin(
  targetUser: UserProfile,
  decision: 'approved' | 'rejected',
  opts?: { commissionPercent?: number; note?: string; role?: UserRole },
): Promise<UserProfile> {
  const actorUid = getActiveClientUser()?.uid;
  if (!actorUid) throw new Error('Authentication required.');
  const safeTargetUid = sanitizeFirestoreDocId(targetUser.uid, 'usr', 128);
  const nextRole: UserRole =
    opts?.role && VALID_USER_ROLES.has(opts.role) ? opts.role : 'agent';
  const cleanCommission =
    opts?.commissionPercent !== undefined && Number.isFinite(Number(opts.commissionPercent))
      ? Math.max(0, Math.min(50, Math.round(Number(opts.commissionPercent) * 10) / 10))
      : undefined;
  const cleanNote = clampStr(opts?.note ?? '', 300);

  const syncServerDecision = () =>
    nextRole === 'agent'
      ? reviewServerAgentApplication(safeTargetUid, decision, {
          reviewNote: cleanNote,
          commissionPercent: cleanCommission,
        })
      : updateServerAdminUserRole(safeTargetUid, nextRole, 'active', {
          agentStatus: 'none',
          agentCommissionPercent: cleanCommission,
          agentReviewNote: cleanNote,
        });

  if (isUsingServerSession() || hasServerUid(safeTargetUid)) {
    return syncServerDecision();
  }

  const path = `users/${safeTargetUid}`;
  const userRef = doc(db, 'users', safeTargetUid);
  try {
    const existingSnap = await getDoc(userRef);
    if (!existingSnap.exists()) {
      return await syncServerDecision();
    }
    const existingData = existingSnap.data() as Record<string, unknown>;
    const payload: Record<string, unknown> = {
      role: nextRole,
      accountStatus: 'active',
      agentStatus: nextRole === 'agent' ? decision : 'none',
      agentReviewedAt: new Date().toISOString().slice(0, 40),
      agentReviewNote: cleanNote,
      roleLockedByAdmin: true,
      updatedAt: serverTimestamp(),
    };
    if (cleanCommission !== undefined) {
      payload.agentCommissionPercent = cleanCommission;
    }

    if (hasLegacyUserProfileAnomalies(existingData)) {
      await setDoc(userRef, buildSanitizedFullUserDoc(safeTargetUid, targetUser, existingData, payload));
    } else {
      try {
        await updateDoc(userRef, payload);
      } catch {
        await setDoc(userRef, buildSanitizedFullUserDoc(safeTargetUid, targetUser, existingData, payload));
      }
    }

    await syncAdminMembershipForRole(actorUid, safeTargetUid, targetUser.email, nextRole);

    await writeAuditLog(
      'REVIEW_AGENT_APPLICATION',
      'user',
      safeTargetUid,
      `${decision.toUpperCase()} account ${targetUser.agencyName || targetUser.email} role=${nextRole}`,
    ).catch(() => undefined);

    void syncServerDecision().catch(() => undefined);

    const verifiedSnap = await getDoc(userRef).catch(() => null);
    if (verifiedSnap && verifiedSnap.exists()) {
      return mapUserProfile(safeTargetUid, verifiedSnap.data(), targetUser.email, targetUser.displayName);
    }
    return {
      ...targetUser,
      role: nextRole,
      accountStatus: 'active',
      agentStatus: (payload.agentStatus as AgentApprovalStatus) ?? decision,
      agentReviewNote: cleanNote,
      agentCommissionPercent: cleanCommission ?? targetUser.agentCommissionPercent,
      roleLockedByAdmin: true,
      updatedAt: new Date().toISOString(),
    };
  } catch (error) {
    const code = (error as { code?: string })?.code ?? '';
    if (code === 'not-found' || code === 'permission-denied') {
      return syncServerDecision();
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteUserAdmin(uid: string): Promise<void> {
  const safeUid = sanitizeFirestoreDocId(uid, 'usr', 128);
  if (isUsingServerSession() || hasServerUid(safeUid)) {
    await deleteServerAdminUser(safeUid);
    return;
  }
  const path = `users/${safeUid}`;
  try {
    await deleteDoc(doc(db, 'users', safeUid));
    await writeAuditLog('DELETE_USER', 'user', safeUid, `Deleted user profile ${safeUid}`).catch(() => undefined);
    void deleteServerAdminUser(safeUid).catch(() => undefined);
  } catch (error) {
    const code = (error as { code?: string })?.code ?? '';
    if (code === 'not-found' || code === 'permission-denied') {
      await deleteServerAdminUser(safeUid);
      return;
    }
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Admin-Only Staff & Manager Account Provisioning ---

export async function fetchStaffInvitesAdmin(): Promise<StaffInvite[]> {
  if (isUsingServerSession()) {
    const snap = await fetchServerAdminSnapshot();
    return snap.staffInvites;
  }
  const path = 'staff_invites';
  try {
    const [fsSnap, srvSnap] = await Promise.all([
      getDocs(query(collection(db, 'staff_invites'), orderBy('updatedAt', 'desc'), limit(200))),
      fetchServerAdminSnapshot().catch(() => null),
    ]);
    const firestoreInvites = fsSnap.docs.map((d) => mapStaffInviteDoc(d.id, d.data()));
    return mergeByIdPreferNewer(srvSnap?.staffInvites ?? [], firestoreInvites);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveStaffInviteAdminDetails(input: {
  email: string;
  displayName?: string;
  fullName?: string;
  role: 'staff' | 'manager';
  department?: string;
  active: boolean;
  password?: string;
}): Promise<{ emailKey: string; invite: StaffInvite; user?: UserProfile; accountProvisioned?: boolean }> {
  const actorUid = getActiveClientUser()?.uid;
  if (!actorUid) throw new Error('Admin authentication required.');
  const emailKey = normalizeInviteEmailKey(input.email);
  if (!emailKey) {
    throw new Error('Please enter a valid email address for the staff or manager account.');
  }
  const rawPassword = typeof input.password === 'string' ? input.password : '';
  if (rawPassword.length > 0 && rawPassword.length < 6) {
    throw new Error('Direct login password must be at least 6 characters long.');
  }
  const cleanDisplayName =
    clampStr(input.displayName ?? input.fullName ?? '', 100) || emailKey.split('@')[0];
  const assignedRole = input.role === 'manager' ? 'manager' : 'staff';
  const cleanDepartment = clampStr(input.department ?? '', 80);

  // Always provision the authoritative server account first so direct Email & Password login works immediately
  const serverRes = await saveServerStaffInviteResult({
    email: emailKey,
    displayName: cleanDisplayName,
    role: assignedRole,
    department: cleanDepartment,
    active: Boolean(input.active),
    ...(rawPassword.length >= 6 ? { password: rawPassword } : {}),
  });

  // Best-effort mirror to Firestore when admin is signed in via Firebase Auth
  if (!isUsingServerSession()) {
    try {
      const ref = doc(db, 'staff_invites', emailKey);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          displayName: cleanDisplayName,
          role: assignedRole,
          department: cleanDepartment,
          active: Boolean(input.active),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          id: emailKey,
          email: emailKey,
          displayName: cleanDisplayName,
          role: assignedRole,
          department: cleanDepartment,
          active: Boolean(input.active),
          createdBy: actorUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      void writeAuditLog(
        'UPSERT_STAFF_INVITE',
        'staff_invite',
        emailKey,
        `Provisioned ${assignedRole} invite for ${emailKey} (active=${Boolean(input.active)})`,
      ).catch(() => undefined);
    } catch {
      // Server account is already provisioned and ready to log in
    }
  }

  return {
    emailKey,
    invite: serverRes.invite,
    user: serverRes.user,
    accountProvisioned: serverRes.accountProvisioned,
  };
}

export async function saveStaffInviteAdmin(input: {
  email: string;
  displayName?: string;
  fullName?: string;
  role: 'staff' | 'manager';
  department?: string;
  active: boolean;
  password?: string;
}): Promise<string> {
  const res = await saveStaffInviteAdminDetails(input);
  return res.emailKey;
}

export async function deleteStaffInviteAdmin(emailKey: string): Promise<void> {
  const cleanKey = normalizeInviteEmailKey(emailKey);
  if (!cleanKey) return;
  if (isUsingServerSession()) {
    await deleteServerStaffInvite(cleanKey);
    return;
  }
  const path = `staff_invites/${cleanKey}`;
  try {
    await deleteDoc(doc(db, 'staff_invites', cleanKey));
    await writeAuditLog('DELETE_STAFF_INVITE', 'staff_invite', cleanKey, `Revoked staff invite ${cleanKey}`);
    void deleteServerStaffInvite(cleanKey).catch(() => undefined);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateOwnProfile(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      | 'displayName'
      | 'phone'
      | 'whatsapp'
      | 'company'
      | 'profession'
      | 'avatarUrl'
      | 'avatarBadge'
      | 'profileTheme'
      | 'firstName'
      | 'lastName'
      | 'dob'
      | 'nid'
      | 'gender'
      | 'maritalStatus'
      | 'bloodGroup'
      | 'presentAddress'
      | 'permanentAddress'
      | 'passportNumber'
      | 'passportExpiry'
      | 'passportCountry'
      | 'emergencyContact'
      | 'nationality'
      | 'religion'
      | 'preferredLanguage'
      | 'homeAirport'
      | 'seatPreference'
      | 'mealPreference'
      | 'frequentFlyer'
      | 'bio'
    >
  >,
): Promise<void> {
  const safeUid = sanitizeFirestoreDocId(uid, 'usr', 128);
  if (isUsingServerSession() || hasServerUid(safeUid)) {
    await patchServerProfile(updates);
    return;
  }
  const path = `users/${safeUid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) {
      const cleanName = clampStr(updates.displayName, 100);
      if (cleanName) payload.displayName = cleanName;
    }
    if (updates.phone !== undefined) payload.phone = clampStr(updates.phone, 32);
    if (updates.whatsapp !== undefined) payload.whatsapp = clampStr(updates.whatsapp, 32);
    if (updates.company !== undefined) payload.company = clampStr(updates.company, 120);
    if (updates.profession !== undefined) payload.profession = clampStr(updates.profession, 100);
    if (updates.avatarUrl !== undefined) payload.avatarUrl = clampStr(updates.avatarUrl, 500);
    if (updates.avatarBadge !== undefined) payload.avatarBadge = clampStr(updates.avatarBadge, 24);
    if (updates.profileTheme !== undefined) {
      payload.profileTheme = sanitizeCustomProfileTheme(updates.profileTheme);
    }
    if (updates.firstName !== undefined) payload.firstName = clampStr(updates.firstName, 80);
    if (updates.lastName !== undefined) payload.lastName = clampStr(updates.lastName, 80);
    if (updates.dob !== undefined) payload.dob = clampStr(updates.dob, 32);
    if (updates.nid !== undefined) payload.nid = clampStr(updates.nid, 40);
    if (updates.gender !== undefined) payload.gender = clampStr(updates.gender, 24);
    if (updates.maritalStatus !== undefined) payload.maritalStatus = clampStr(updates.maritalStatus, 24);
    if (updates.bloodGroup !== undefined) payload.bloodGroup = clampStr(updates.bloodGroup, 12);
    if (updates.presentAddress !== undefined) payload.presentAddress = clampStr(updates.presentAddress, 240);
    if (updates.permanentAddress !== undefined) payload.permanentAddress = clampStr(updates.permanentAddress, 240);
    if (updates.passportNumber !== undefined) payload.passportNumber = clampStr(updates.passportNumber, 40).toUpperCase();
    if (updates.passportExpiry !== undefined) payload.passportExpiry = clampStr(updates.passportExpiry, 32);
    if (updates.passportCountry !== undefined) payload.passportCountry = clampStr(updates.passportCountry, 80);
    if (updates.emergencyContact !== undefined) payload.emergencyContact = clampStr(updates.emergencyContact, 64);
    if (updates.nationality !== undefined) payload.nationality = clampStr(updates.nationality, 80);
    if (updates.religion !== undefined) payload.religion = clampStr(updates.religion, 40);
    if (updates.preferredLanguage !== undefined) payload.preferredLanguage = clampStr(updates.preferredLanguage, 40);
    if (updates.homeAirport !== undefined) payload.homeAirport = clampStr(updates.homeAirport, 16).toUpperCase();
    if (updates.seatPreference !== undefined) payload.seatPreference = clampStr(updates.seatPreference, 40);
    if (updates.mealPreference !== undefined) payload.mealPreference = clampStr(updates.mealPreference, 40);
    if (updates.frequentFlyer !== undefined) payload.frequentFlyer = clampStr(updates.frequentFlyer, 60);
    if (updates.bio !== undefined) payload.bio = clampStr(updates.bio, 320);

    await updateDoc(doc(db, 'users', safeUid), payload);
    void patchServerProfile(updates).catch(() => undefined);
  } catch (error) {
    const code = (error as { code?: string })?.code ?? '';
    if (code === 'not-found' || code === 'permission-denied') {
      await patchServerProfile(updates);
      return;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchAuditLogsAdmin(): Promise<AuditLog[]> {
  if (isUsingServerSession()) {
    const snap = await fetchServerAdminSnapshot();
    return snap.auditLogs;
  }
  const path = 'audit_logs';
  try {
    const [fsSnap, srvSnap] = await Promise.all([
      getDocs(query(collection(db, 'audit_logs'), orderBy('createdAt', 'desc'), limit(100))),
      fetchServerAdminSnapshot().catch(() => null),
    ]);
    const firestoreLogs: AuditLog[] = fsSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        actorUid: String(data.actorUid ?? ''),
        actorEmail: String(data.actorEmail ?? ''),
        action: String(data.action ?? ''),
        targetType: String(data.targetType ?? ''),
        targetId: String(data.targetId ?? ''),
        summary: String(data.summary ?? ''),
        createdAt: normalizeTimestamp(data.createdAt),
      };
    });
    return mergeByIdPreferNewer(srvSnap?.auditLogs ?? [], firestoreLogs).slice(0, 150);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function writeAuditLog(
  action: string,
  targetType: string,
  targetId: string,
  summary: string,
): Promise<void> {
  const user = getActiveClientUser();
  if (!user || isServerAuthUid(user.uid)) return;
  const id = makeSafeId('log');
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      id,
      actorUid: user.uid,
      actorEmail: clampStr(user.email ?? user.uid, 200),
      action: clampStr(action, 80),
      targetType: clampStr(targetType, 40),
      targetId: clampStr(targetId, 128),
      summary: clampStr(summary, 300),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking if staff/admin log fails silently; primary operation already succeeded
  }
}

// --- Advance Deposit & Main Balance Wallet System ---

const LOCAL_WALLET_TX_KEY = 'mti_local_wallet_transactions_v1';

function loadLocalWalletTransactions(): WalletTransaction[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(LOCAL_WALLET_TX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WalletTransaction[]) : [];
  } catch {
    return [];
  }
}

function saveLocalWalletTransaction(tx: WalletTransaction): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const targetLower = tx.id.toLowerCase();
    const existing = loadLocalWalletTransactions().filter(
      (item) => item.id.toLowerCase() !== targetLower,
    );
    existing.unshift(tx);
    window.localStorage.setItem(LOCAL_WALLET_TX_KEY, JSON.stringify(existing.slice(0, 200)));
  } catch {
    // Ignore storage quota issues
  }
}

export function getLocalWalletBalanceForUser(uid: string): number {
  const txs = loadLocalWalletTransactions().filter((t) => t.userId === uid && t.status === 'completed');
  if (txs.length === 0) return 0;
  return sanitizeWalletAmount(txs[0]?.balanceAfter ?? 0);
}

function creditLocalWalletRefundFallback(input: {
  booking: Booking;
  refundAmountUsd: number;
  note?: string;
}): WalletTransaction | null {
  const uid = input.booking.userId || 'guest';
  const amount = sanitizeWalletAmount(input.refundAmountUsd, 0);
  if (amount <= 0) return null;
  const existing = loadLocalWalletTransactions().find(
    (t) => t.type === 'refund_credit' && t.bookingId === input.booking.id && t.status === 'completed',
  );
  if (existing) return existing;
  const prev = getLocalWalletBalanceForUser(uid);
  const next = sanitizeWalletAmount(prev + amount);
  const nowIso = new Date().toISOString();
  const tx: WalletTransaction = {
    id: makeSafeId('wtx_local'),
    userId: uid,
    userEmail: input.booking.customerEmail,
    userName: input.booking.customerName,
    type: 'refund_credit',
    status: 'completed',
    amount,
    currency: 'USD',
    balanceBefore: prev,
    balanceAfter: next,
    paymentMethod: WALLET_PAYMENT_LABEL,
    paymentRef: `RFND-${input.booking.bookingRef}`,
    bookingId: input.booking.id,
    bookingRef: input.booking.bookingRef,
    note: input.note || `Auto refund credit for ${input.booking.bookingRef}`,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  saveLocalWalletTransaction(tx);
  return tx;
}

function mapWalletTxDoc(id: string, d: Record<string, unknown>): WalletTransaction {
  const rawType = String(d.type ?? 'deposit');
  const type: WalletTransactionType =
    rawType === 'booking_payment' || rawType === 'refund_credit' || rawType === 'admin_adjustment'
      ? rawType
      : 'deposit';
  const rawStatus = String(d.status ?? 'completed');
  const status: WalletTransactionStatus =
    rawStatus === 'pending' || rawStatus === 'rejected' ? rawStatus : 'completed';

  return {
    id,
    userId: String(d.userId ?? ''),
    userEmail: String(d.userEmail ?? ''),
    userName: d.userName ? String(d.userName) : '',
    type,
    status,
    amount: sanitizeWalletAmount(d.amount, 0),
    currency: String(d.currency ?? 'USD'),
    displayCurrency: d.displayCurrency ? String(d.displayCurrency) : undefined,
    displayAmount: typeof d.displayAmount === 'number' ? d.displayAmount : undefined,
    balanceBefore: sanitizeWalletAmount(d.balanceBefore, 0),
    balanceAfter: sanitizeWalletAmount(d.balanceAfter, 0),
    paymentMethod: d.paymentMethod ? String(d.paymentMethod) : '',
    paymentRef: d.paymentRef ? String(d.paymentRef) : '',
    paymentTrxId: d.paymentTrxId ? String(d.paymentTrxId) : '',
    paymentSlipDataUrl: d.paymentSlipDataUrl ? String(d.paymentSlipDataUrl) : '',
    paymentSlipName: d.paymentSlipName ? String(d.paymentSlipName) : '',
    reviewedByUid: d.reviewedByUid ? String(d.reviewedByUid) : '',
    reviewedByEmail: d.reviewedByEmail ? String(d.reviewedByEmail) : '',
    reviewedAt: d.reviewedAt ? String(d.reviewedAt) : '',
    reviewNote: d.reviewNote ? String(d.reviewNote) : '',
    bookingId: d.bookingId ? String(d.bookingId) : '',
    bookingRef: d.bookingRef ? String(d.bookingRef) : '',
    note: d.note ? String(d.note) : '',
    actorUid: d.actorUid ? String(d.actorUid) : '',
    actorEmail: d.actorEmail ? String(d.actorEmail) : '',
    createdAt: normalizeTimestamp(d.createdAt),
    updatedAt: normalizeTimestamp(d.updatedAt),
  };
}

export async function fetchUserWalletTransactions(uid: string): Promise<WalletTransaction[]> {
  const targetUid = uid.trim();
  if (!targetUid || isSyntheticGuestOrDeskUserId(targetUid)) {
    return [];
  }
  const localForUser = filterWalletTransactionsForAccount(loadLocalWalletTransactions(), targetUid);
  const activeUser = getActiveClientUser();
  if (!activeUser || (!activeUser.emailVerified && !isServerAuthUid(activeUser.uid))) {
    return localForUser;
  }
  if (isUsingServerSession() || hasServerUid(targetUid)) {
    try {
      const srvTxs = filterWalletTransactionsForAccount(
        await fetchServerWalletTransactions(),
        targetUid,
      );
      return mergeByIdPreferNewer(srvTxs, localForUser);
    } catch {
      return localForUser;
    }
  }
  const path = 'wallet_transactions';
  try {
    const q = query(
      collection(db, 'wallet_transactions'),
      where('userId', '==', targetUid),
      limit(100),
    );
    const [snap, srvTxsRaw] = await Promise.all([
      getDocs(q),
      fetchServerWalletTransactions().catch(() => [] as WalletTransaction[]),
    ]);
    const remote = filterWalletTransactionsForAccount(
      snap.docs.map((d) => mapWalletTxDoc(d.id, d.data())),
      targetUid,
    );
    const srvTxs = filterWalletTransactionsForAccount(srvTxsRaw, targetUid);
    const srvIds = new Set(srvTxs.map((t) => t.id));
    for (const r of remote) {
      if (!srvIds.has(r.id)) {
        void mirrorEntityToServer({ entityType: 'wallet_transaction', id: r.id, record: r });
      }
    }
    return mergeByIdPreferNewer(mergeByIdPreferNewer(srvTxs, remote), localForUser);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchAllWalletTransactionsAdmin(): Promise<WalletTransaction[]> {
  if (isUsingServerSession()) {
    const snap = await fetchServerDeskSnapshot();
    return mergeByIdPreferNewer(snap.walletTransactions, loadLocalWalletTransactions());
  }
  const path = 'wallet_transactions';
  try {
    const q = query(collection(db, 'wallet_transactions'), orderBy('createdAt', 'desc'), limit(250));
    const [snap, srvDesk] = await Promise.all([
      getDocs(q),
      fetchServerDeskSnapshot().catch(() => null),
    ]);
    const remote = snap.docs.map((d) => mapWalletTxDoc(d.id, d.data()));
    const combined = mergeByIdPreferNewer(srvDesk?.walletTransactions ?? [], remote);
    return mergeByIdPreferNewer(combined, loadLocalWalletTransactions());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitAdvanceDeposit(input: {
  userId: string;
  userEmail: string;
  userName?: string;
  amountUsd: number;
  displayCurrency?: string;
  displayAmount?: number;
  paymentMethod: string;
  paymentRef?: string;
  paymentTrxId?: string;
  paymentSlipDataUrl?: string;
  paymentSlipName?: string;
  note?: string;
}): Promise<{ txId: string; balanceBefore: number; balanceAfter: number; pendingVerification?: boolean }> {
  const safeUid = sanitizeFirestoreDocId(input.userId, 'usr', 128);
  const amountUsd = sanitizeWalletAmount(input.amountUsd, 0.01, 10000000);
  if (amountUsd <= 0) {
    throw new Error('Deposit amount must be greater than zero.');
  }
  const cleanTrxId = clampStr(input.paymentTrxId ?? input.paymentRef, 120);
  const cleanSlipUrl = sanitizePaymentSlipDataUrl(input.paymentSlipDataUrl);
  const cleanSlipName = clampStr(input.paymentSlipName, 120);

  const activeUser = getActiveClientUser();
  if (activeUser && (isUsingServerSession() || isServerAuthUid(activeUser.uid) || hasServerUid(safeUid))) {
    const res = await submitServerDeposit({
      amountUsd,
      displayCurrency: input.displayCurrency,
      displayAmount: input.displayAmount,
      paymentMethod: input.paymentMethod,
      paymentRef: input.paymentRef || cleanTrxId,
      paymentTrxId: cleanTrxId,
      paymentSlipDataUrl: cleanSlipUrl || undefined,
      paymentSlipName: cleanSlipName || undefined,
      note: input.note,
    });
    saveLocalWalletTransaction(res.tx);
    return {
      txId: res.tx.id,
      balanceBefore: res.tx.balanceBefore,
      balanceAfter: res.balanceAfter,
      pendingVerification: res.pendingVerification ?? true,
    };
  }

  const txId = makeSafeId('wtx');
  if (!activeUser || !activeUser.emailVerified) {
    const prev = getLocalWalletBalanceForUser(safeUid);
    const nowIso = new Date().toISOString();
    saveLocalWalletTransaction({
      id: txId,
      userId: safeUid,
      userEmail: input.userEmail,
      userName: input.userName,
      type: 'deposit',
      status: 'pending',
      amount: amountUsd,
      currency: 'USD',
      displayCurrency: input.displayCurrency,
      displayAmount: input.displayAmount,
      balanceBefore: prev,
      balanceAfter: prev,
      paymentMethod: input.paymentMethod,
      paymentRef: input.paymentRef || cleanTrxId,
      paymentTrxId: cleanTrxId || undefined,
      paymentSlipDataUrl: cleanSlipUrl || undefined,
      paymentSlipName: cleanSlipName || undefined,
      note: input.note || `Pending verification · Advance deposit via ${input.paymentMethod}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    return { txId, balanceBefore: prev, balanceAfter: prev, pendingVerification: true };
  }

  const userPath = `users/${safeUid}`;
  try {
    const userRef = doc(db, 'users', safeUid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      const res = await submitServerDeposit({
        amountUsd,
        displayCurrency: input.displayCurrency,
        displayAmount: input.displayAmount,
        paymentMethod: input.paymentMethod,
        paymentRef: input.paymentRef || cleanTrxId,
        paymentTrxId: cleanTrxId,
        paymentSlipDataUrl: cleanSlipUrl || undefined,
        paymentSlipName: cleanSlipName || undefined,
        note: input.note,
      });
      saveLocalWalletTransaction(res.tx);
      return {
        txId: res.tx.id,
        balanceBefore: res.tx.balanceBefore,
        balanceAfter: res.balanceAfter,
        pendingVerification: true,
      };
    }
    const prevBal = sanitizeWalletAmount(userSnap.data()?.walletBalance ?? 0);
    // All advance deposits stay pending until Admin or Operations Manager verifies TrxID & slip.
    const balanceAfter = prevBal;

    const txPayload = sanitizeWalletTransactionPayload({
      id: txId,
      userId: safeUid,
      userEmail: input.userEmail || String(userSnap.data()?.email ?? ''),
      userName: input.userName || String(userSnap.data()?.displayName ?? ''),
      type: 'deposit',
      status: 'pending',
      amount: amountUsd,
      displayCurrency: input.displayCurrency,
      displayAmount: input.displayAmount,
      balanceBefore: prevBal,
      balanceAfter,
      paymentMethod: input.paymentMethod,
      paymentRef: input.paymentRef || cleanTrxId,
      paymentTrxId: cleanTrxId || undefined,
      paymentSlipDataUrl: cleanSlipUrl || undefined,
      paymentSlipName: cleanSlipName || undefined,
      note: input.note || `Pending verification · Advance deposit via ${input.paymentMethod}`,
      actorUid: activeUser.uid,
      actorEmail: activeUser.email ?? input.userEmail,
    });

    await setDoc(doc(db, 'wallet_transactions', txId), {
      ...txPayload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const nowIso = new Date().toISOString();
    const txRecord: WalletTransaction = {
      ...(txPayload as unknown as WalletTransaction),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    saveLocalWalletTransaction(txRecord);
    void mirrorEntityToServer({ entityType: 'wallet_transaction', id: txId, record: txRecord });

    return { txId, balanceBefore: prevBal, balanceAfter, pendingVerification: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function reviewDeskWalletDeposit(input: {
  tx: WalletTransaction;
  decision: 'confirm' | 'reject';
  note?: string;
}): Promise<{ tx: WalletTransaction; balanceAfter: number }> {
  const activeUser = getActiveClientUser();
  if (!activeUser) {
    throw new Error('Desk authentication required to review deposits.');
  }
  const nowIso = new Date().toISOString();

  if (isUsingServerSession() || isServerAuthUid(activeUser.uid) || hasServerUid(input.tx.userId)) {
    let res: { tx: WalletTransaction; balanceAfter: number };
    try {
      res = await reviewServerDeskWalletDeposit({
        txId: input.tx.id,
        decision: input.decision,
        note: input.note,
      });
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 404 && input.tx.type === 'deposit' && input.tx.status === 'pending') {
        res = await reviewServerDeskWalletDeposit({
          txId: input.tx.id,
          decision: input.decision,
          note: input.note,
          fallbackTx: {
            id: input.tx.id,
            userId: input.tx.userId,
            userEmail: input.tx.userEmail,
            userName: input.tx.userName,
            type: input.tx.type,
            status: input.tx.status,
            amount: input.tx.amount,
            currency: input.tx.currency || 'USD',
            displayCurrency: input.tx.displayCurrency,
            displayAmount: input.tx.displayAmount,
            balanceBefore: input.tx.balanceBefore,
            paymentMethod: input.tx.paymentMethod,
            paymentRef: input.tx.paymentRef,
            paymentTrxId: input.tx.paymentTrxId,
            paymentSlipDataUrl: input.tx.paymentSlipDataUrl,
            paymentSlipName: input.tx.paymentSlipName,
            note: input.tx.note,
            actorUid: input.tx.actorUid,
            actorEmail: input.tx.actorEmail,
            createdAt: typeof input.tx.createdAt === 'string' ? input.tx.createdAt : undefined,
          },
        });
      } else {
        throw err;
      }
    }
    saveLocalWalletTransaction(res.tx);
    return res;
  }

  const targetRef = doc(db, 'users', input.tx.userId);
  const txRef = doc(db, 'wallet_transactions', input.tx.id);
  const userSnap = await getDoc(targetRef).catch(() => null);
  const currentBal = sanitizeWalletAmount(
    userSnap?.exists() ? userSnap.data()?.walletBalance ?? 0 : input.tx.balanceBefore,
  );
  const nextBal =
    input.decision === 'confirm' ? sanitizeWalletAmount(currentBal + input.tx.amount) : currentBal;
  const reviewNote =
    clampStr(input.note, 300) ||
    (input.decision === 'confirm'
      ? `Deposit confirmed & credited by ${activeUser.email || activeUser.uid}`
      : `Deposit rejected by ${activeUser.email || activeUser.uid}`);

  if (userSnap?.exists()) {
    const batch = writeBatch(db);
    batch.update(txRef, {
      status: input.decision === 'confirm' ? 'completed' : 'rejected',
      balanceBefore: currentBal,
      balanceAfter: nextBal,
      reviewedByUid: activeUser.uid,
      reviewedByEmail: clampStr(activeUser.email ?? activeUser.uid, 200),
      reviewedAt: nowIso,
      reviewNote,
      note: clampStr([input.tx.note || '', `[${input.decision === 'confirm' ? 'CONFIRMED' : 'REJECTED'}] ${reviewNote}`].filter(Boolean).join(' · '), 300),
      updatedAt: serverTimestamp(),
    });
    if (input.decision === 'confirm') {
      batch.update(targetRef, {
        walletBalance: nextBal,
        lastWalletTxId: input.tx.id,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }

  const updatedTx: WalletTransaction = {
    ...input.tx,
    status: input.decision === 'confirm' ? 'completed' : 'rejected',
    balanceBefore: currentBal,
    balanceAfter: nextBal,
    reviewedByUid: activeUser.uid,
    reviewedByEmail: activeUser.email ?? activeUser.uid,
    reviewedAt: nowIso,
    reviewNote,
    note: clampStr([input.tx.note || '', `[${input.decision === 'confirm' ? 'CONFIRMED' : 'REJECTED'}] ${reviewNote}`].filter(Boolean).join(' · '), 300),
    updatedAt: nowIso,
  };
  saveLocalWalletTransaction(updatedTx);
  void mirrorEntityToServer({ entityType: 'wallet_transaction', id: updatedTx.id, record: updatedTx });
  if (input.decision === 'confirm') {
    void mirrorEntityToServer({
      entityType: 'user',
      uid: input.tx.userId,
      record: { walletBalance: nextBal, lastWalletTxId: updatedTx.id, updatedAt: nowIso },
    });
  }
  await writeAuditLog(
    input.decision === 'confirm' ? 'CONFIRM_DEPOSIT' : 'REJECT_DEPOSIT',
    'wallet_transaction',
    input.tx.id,
    `${input.decision === 'confirm' ? 'Confirmed' : 'Rejected'} deposit $${input.tx.amount.toFixed(2)} for ${input.tx.userEmail}`,
  );
  return { tx: updatedTx, balanceAfter: nextBal };
}

export async function verifyDeskBookingPayment(input: {
  booking: Booking;
  decision: 'confirm' | 'reject';
  note?: string;
}): Promise<Booking> {
  const activeUser = getActiveClientUser();
  if (!activeUser) {
    throw new Error('Desk authentication required to verify booking payment proofs.');
  }
  if (isUsingServerSession() || isServerAuthUid(activeUser.uid)) {
    const updated = await verifyServerDeskBookingPayment({
      bookingId: input.booking.id,
      decision: input.decision,
      note: input.note,
    });
    upsertLocalBooking(updated);
    return updated;
  }

  const nowIso = new Date().toISOString();
  const isConfirm = input.decision === 'confirm';
  const note =
    clampStr(input.note, 300) ||
    (isConfirm
      ? `Payment proof verified by ${activeUser.email || activeUser.uid}`
      : `Payment proof rejected by ${activeUser.email || activeUser.uid}. Please resubmit valid TrxID/slip.`);
  const tag = isConfirm ? `[PAYMENT CONFIRMED] ${note}` : `[PAYMENT PROOF REJECTED] ${note}`;
  const mergedNotes = clampStr([input.booking.notes || '', tag].filter(Boolean).join(' · '), 500);

  const patch: Parameters<typeof updateBookingAdmin>[1] = {
    status: isConfirm ? (input.booking.status === 'pending' ? 'confirmed' : input.booking.status) : input.booking.status,
    paymentStatus: isConfirm ? 'paid' : 'unpaid',
    paymentVerificationStatus: isConfirm ? 'confirmed' : 'rejected',
    paymentVerifiedAt: nowIso,
    paymentVerifiedByUid: activeUser.uid,
    paymentVerifiedByEmail: activeUser.email ?? activeUser.uid,
    paymentVerificationNote: note,
    notes: mergedNotes,
  };

  return persistDeskBookingUpdate(input.booking, patch);
}

export async function payBookingWithMainBalance(input: {
  userId: string;
  userEmail: string;
  userName?: string;
  payableUsd: number;
  existingBooking?: Booking | null;
  draftBooking?: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>;
  note?: string;
}): Promise<{ bookingId: string; walletTxId: string; balanceBefore: number; balanceAfter: number }> {
  const safeUid = sanitizeFirestoreDocId(input.userId, 'usr', 128);
  const payableUsd = sanitizeWalletAmount(input.payableUsd, 0.01, 10000000);
  const txId = makeSafeId('wtx');
  const existing = input.existingBooking ?? null;
  const bookingId =
    existing && !existing.id.startsWith('bk_local_') ? existing.id : makeSafeId('bk');
  const bookingRef = existing?.bookingRef || input.draftBooking?.bookingRef || `INVWE${Date.now().toString().slice(-8)}`;
  const refTag = `Paid via Main Balance (Tx: ${txId.toUpperCase()})`;
  const mergedNotes = clampStr(
    [existing?.notes || input.draftBooking?.notes || input.note || '', refTag].filter(Boolean).join('\n'),
    500,
  );

  const activeUser = getActiveClientUser();
  if (activeUser && (isUsingServerSession() || isServerAuthUid(activeUser.uid) || hasServerUid(safeUid))) {
    if (existing && !existing.id.startsWith('bk_local_')) {
      const res = await payServerBookingWithWallet(existing.id, input.note);
      saveLocalWalletTransaction(res.tx);
      updateLocalBooking(
        res.booking.id,
        {
          status: res.booking.status,
          paymentStatus: res.booking.paymentStatus,
          paymentMethod: res.booking.paymentMethod,
          walletTxId: res.booking.walletTxId,
          notes: res.booking.notes,
        },
        res.booking.bookingRef,
      );
      return {
        bookingId: res.booking.id,
        walletTxId: res.tx.id,
        balanceBefore: res.tx.balanceBefore,
        balanceAfter: res.balanceAfter,
      };
    }

    const draftSource = input.draftBooking
      ? {
          ...input.draftBooking,
          id: bookingId,
          userId: safeUid,
          bookingRef,
          status: 'confirmed' as const,
          paymentStatus: 'paid' as const,
          paymentMethod: WALLET_PAYMENT_LABEL,
          notes: mergedNotes,
        }
      : existing
        ? {
            ...existing,
            id: bookingId,
            userId: safeUid,
            bookingRef,
            status: 'confirmed' as const,
            paymentStatus: 'paid' as const,
            paymentMethod: WALLET_PAYMENT_LABEL,
            notes: mergedNotes,
          }
        : null;

    if (!draftSource) {
      throw new Error('Booking details are required to pay via Main Balance.');
    }

    const res = await createServerBooking(draftSource);
    const createdTx = res.walletTx;
    const balanceAfter =
      typeof res.balanceAfter === 'number'
        ? res.balanceAfter
        : createdTx?.balanceAfter ?? 0;
    const balanceBefore =
      createdTx?.balanceBefore ?? sanitizeWalletAmount(balanceAfter + payableUsd);
    if (createdTx) {
      saveLocalWalletTransaction(createdTx);
    }
    if (existing && existing.id.startsWith('bk_local_')) {
      replaceLocalBooking(existing.id, res.booking);
    } else {
      upsertLocalBooking(res.booking);
    }
    return {
      bookingId: res.booking.id,
      walletTxId: createdTx?.id || res.booking.walletTxId || txId,
      balanceBefore,
      balanceAfter,
    };
  }

  if (!activeUser || !activeUser.emailVerified) {
    const prev = getLocalWalletBalanceForUser(safeUid);
    if (prev + 0.01 < payableUsd) {
      throw new Error('Insufficient Main Balance. Please add an Advance Deposit first.');
    }
    const next = sanitizeWalletAmount(Math.max(0, prev - payableUsd));
    const nowIso = new Date().toISOString();
    saveLocalWalletTransaction({
      id: txId,
      userId: safeUid,
      userEmail: input.userEmail,
      userName: input.userName,
      type: 'booking_payment',
      status: 'completed',
      amount: payableUsd,
      currency: 'USD',
      balanceBefore: prev,
      balanceAfter: next,
      paymentMethod: WALLET_PAYMENT_LABEL,
      paymentRef: txId,
      bookingId,
      bookingRef,
      note: input.note || `Confirmed booking ${bookingRef}`,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    if (existing) {
      updateLocalBooking(existing.id, {
        status: 'confirmed',
        paymentStatus: 'paid',
        paymentMethod: WALLET_PAYMENT_LABEL,
        walletTxId: txId,
        notes: mergedNotes,
      }, existing.bookingRef);
    } else if (input.draftBooking) {
      upsertLocalBooking({
        ...input.draftBooking,
        id: `bk_local_${Date.now()}`,
        bookingRef,
        status: 'confirmed',
        paymentStatus: 'paid',
        paymentMethod: WALLET_PAYMENT_LABEL,
        walletTxId: txId,
        notes: mergedNotes,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
    return { bookingId, walletTxId: txId, balanceBefore: prev, balanceAfter: next };
  }

  const path = `bookings/${bookingId}`;
  try {
    const userRef = doc(db, 'users', safeUid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      throw new Error('Account profile not ready yet.');
    }
    const prevBal = sanitizeWalletAmount(userSnap.data()?.walletBalance ?? 0);
    if (prevBal + 0.02 < payableUsd) {
      throw new Error('Insufficient Main Balance. Please add an Advance Deposit or choose another payment channel.');
    }
    const balanceAfter = sanitizeWalletAmount(Math.max(0, prevBal - payableUsd));

    const txPayload = sanitizeWalletTransactionPayload({
      id: txId,
      userId: safeUid,
      userEmail: input.userEmail || String(userSnap.data()?.email ?? ''),
      userName: input.userName || String(userSnap.data()?.displayName ?? ''),
      type: 'booking_payment',
      status: 'completed',
      amount: payableUsd,
      balanceBefore: prevBal,
      balanceAfter,
      paymentMethod: WALLET_PAYMENT_LABEL,
      paymentRef: txId.toUpperCase(),
      bookingId,
      bookingRef,
      note: input.note || `Main Balance settlement for ${bookingRef}`,
      actorUid: activeUser.uid,
      actorEmail: activeUser.email ?? input.userEmail,
    });

    const batch = writeBatch(db);
    batch.set(doc(db, 'wallet_transactions', txId), {
      ...txPayload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(userRef, {
      walletBalance: balanceAfter,
      lastWalletTxId: txId,
      updatedAt: serverTimestamp(),
    });

    let mirroredBooking: Booking | null = null;
    const nowIso = new Date().toISOString();

    if (existing && !existing.id.startsWith('bk_local_')) {
      batch.update(doc(db, 'bookings', existing.id), {
        status: 'confirmed',
        paymentStatus: 'paid',
        paymentMethod: WALLET_PAYMENT_LABEL,
        walletTxId: txId,
        notes: mergedNotes,
        updatedAt: serverTimestamp(),
      });
      mirroredBooking = {
        ...existing,
        status: 'confirmed',
        paymentStatus: 'paid',
        paymentMethod: WALLET_PAYMENT_LABEL,
        walletTxId: txId,
        notes: mergedNotes,
        updatedAt: nowIso,
      };
    } else if (input.draftBooking) {
      const cleanBooking = sanitizeBookingCreatePayload(
        bookingId,
        {
          ...input.draftBooking,
          bookingRef,
          status: 'confirmed',
          paymentStatus: 'paid',
          paymentMethod: WALLET_PAYMENT_LABEL,
          walletTxId: txId,
          notes: mergedNotes,
        },
        safeUid,
      );
      batch.set(doc(db, 'bookings', bookingId), {
        ...cleanBooking,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      mirroredBooking = {
        ...(cleanBooking as unknown as Booking),
        id: bookingId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    } else if (existing) {
      const { id: _oldId, createdAt: _c, updatedAt: _u, ...rest } = existing;
      const cleanBooking = sanitizeBookingCreatePayload(
        bookingId,
        {
          ...rest,
          userId: safeUid,
          bookingRef,
          status: 'confirmed',
          paymentStatus: 'paid',
          paymentMethod: WALLET_PAYMENT_LABEL,
          walletTxId: txId,
          notes: mergedNotes,
        },
        safeUid,
      );
      batch.set(doc(db, 'bookings', bookingId), {
        ...cleanBooking,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      mirroredBooking = {
        ...(cleanBooking as unknown as Booking),
        id: bookingId,
        createdAt: existing.createdAt || nowIso,
        updatedAt: nowIso,
      };
    }

    await batch.commit();

    const txRecord: WalletTransaction = {
      ...(txPayload as unknown as WalletTransaction),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    saveLocalWalletTransaction(txRecord);
    void mirrorEntityToServer({ entityType: 'wallet_transaction', id: txId, record: txRecord });
    void mirrorEntityToServer({
      entityType: 'user',
      uid: safeUid,
      record: { walletBalance: balanceAfter, lastWalletTxId: txId, updatedAt: nowIso },
    });
    if (mirroredBooking) {
      void mirrorEntityToServer({ entityType: 'booking', id: mirroredBooking.id, record: mirroredBooking });
    }

    if (existing && existing.id.startsWith('bk_local_')) {
      replaceLocalBooking(existing.id, {
        ...existing,
        id: bookingId,
        userId: safeUid,
        status: 'confirmed',
        paymentStatus: 'paid',
        paymentMethod: WALLET_PAYMENT_LABEL,
        walletTxId: txId,
        notes: mergedNotes,
        updatedAt: nowIso,
      });
    } else if (existing) {
      updateLocalBooking(existing.id, {
        status: 'confirmed',
        paymentStatus: 'paid',
        paymentMethod: WALLET_PAYMENT_LABEL,
        walletTxId: txId,
        notes: mergedNotes,
      }, existing.bookingRef);
    } else if (input.draftBooking) {
      upsertLocalBooking({
        ...input.draftBooking,
        id: bookingId,
        bookingRef,
        userId: safeUid,
        status: 'confirmed',
        paymentStatus: 'paid',
        paymentMethod: WALLET_PAYMENT_LABEL,
        walletTxId: txId,
        notes: mergedNotes,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }

    return { bookingId, walletTxId: txId, balanceBefore: prevBal, balanceAfter };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function creditWalletRefundAuto(input: {
  booking: Booking;
  refundAmountUsd: number;
  reason?: string;
}): Promise<{ credited: boolean; amountUsd: number; txId?: string }> {
  const refundAmountUsd = sanitizeWalletAmount(input.refundAmountUsd, 0, 10000000);
  if (refundAmountUsd <= 0) return { credited: false, amountUsd: 0 };

  const activeUser = getActiveClientUser();
  if (!activeUser || (!activeUser.emailVerified && !isServerAuthUid(activeUser.uid))) {
    const localTx = creditLocalWalletRefundFallback({
      booking: input.booking,
      refundAmountUsd,
      note: input.reason,
    });
    return { credited: Boolean(localTx), amountUsd: refundAmountUsd, txId: localTx?.id };
  }

  let targetUid =
    input.booking.userId &&
    input.booking.userId !== 'guest' &&
    input.booking.userId !== 'admin_manual' &&
    input.booking.userId !== 'manager_desk'
      ? input.booking.userId
      : await findRegisteredUserUidByEmail(input.booking.customerEmail);

  if (!targetUid) {
    return { credited: false, amountUsd: 0 };
  }
  targetUid = sanitizeFirestoreDocId(targetUid, 'usr', 128);

  const computedFeeUsd = Math.max(
    0,
    Math.round(((Number(input.booking.totalAmount) || 0) - refundAmountUsd) * 100) / 100,
  );
  const serviceTypeForRefund =
    input.booking.ticketServiceType && input.booking.ticketServiceType !== 'none'
      ? input.booking.ticketServiceType
      : 'refund';

  if (isUsingServerSession() || isServerAuthUid(activeUser.uid) || hasServerUid(targetUid)) {
    try {
      const res = await autoRefundServerBooking({
        bookingId: input.booking.id,
        cancellationFeeUsd: computedFeeUsd,
        deskNote: input.reason,
        serviceType: serviceTypeForRefund,
      });
      saveLocalWalletTransaction(res.tx);
      return { credited: true, amountUsd: res.tx.amount, txId: res.tx.id };
    } catch {
      return { credited: false, amountUsd: 0 };
    }
  }

  try {
    // Idempotency guard: never double-credit refund for the same booking
    const existingSnap = await getDocs(
      query(
        collection(db, 'wallet_transactions'),
        where('bookingId', '==', input.booking.id),
        limit(20),
      ),
    ).catch(() => null);
    if (
      existingSnap &&
      existingSnap.docs.some((d) => d.data()?.type === 'refund_credit' && d.data()?.status === 'completed')
    ) {
      return { credited: false, amountUsd: 0 };
    }

    const userRef = doc(db, 'users', targetUid);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      try {
        const res = await autoRefundServerBooking({
          bookingId: input.booking.id,
          cancellationFeeUsd: computedFeeUsd,
          deskNote: input.reason,
          serviceType: serviceTypeForRefund,
        });
        saveLocalWalletTransaction(res.tx);
        return { credited: true, amountUsd: res.tx.amount, txId: res.tx.id };
      } catch {
        return { credited: false, amountUsd: 0 };
      }
    }

    const prevBal = sanitizeWalletAmount(userSnap.data()?.walletBalance ?? 0);
    const nextBal = sanitizeWalletAmount(prevBal + refundAmountUsd);
    const txId = makeSafeId('wtx');

    const txPayload = sanitizeWalletTransactionPayload({
      id: txId,
      userId: targetUid,
      userEmail: String(userSnap.data()?.email ?? input.booking.customerEmail),
      userName: String(userSnap.data()?.displayName ?? input.booking.customerName),
      type: 'refund_credit',
      status: 'completed',
      amount: refundAmountUsd,
      balanceBefore: prevBal,
      balanceAfter: nextBal,
      paymentMethod: WALLET_PAYMENT_LABEL,
      paymentRef: `RFND-${input.booking.bookingRef}`,
      bookingId: input.booking.id,
      bookingRef: input.booking.bookingRef,
      note: input.reason || `Auto refund credit to Main Balance (${input.booking.bookingRef})`,
      actorUid: activeUser.uid,
      actorEmail: activeUser.email ?? '',
    });

    const batch = writeBatch(db);
    batch.set(doc(db, 'wallet_transactions', txId), {
      ...txPayload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(userRef, {
      walletBalance: nextBal,
      lastWalletTxId: txId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    const nowIso = new Date().toISOString();
    const txRecord: WalletTransaction = {
      ...(txPayload as unknown as WalletTransaction),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    saveLocalWalletTransaction(txRecord);
    void mirrorEntityToServer({ entityType: 'wallet_transaction', id: txId, record: txRecord });
    void mirrorEntityToServer({
      entityType: 'user',
      uid: targetUid,
      record: { walletBalance: nextBal, lastWalletTxId: txId, updatedAt: nowIso },
    });
    await writeAuditLog(
      'CREDIT_WALLET_REFUND',
      'wallet_transaction',
      txId,
      `Auto-credited refund $${refundAmountUsd.toFixed(2)} for ${input.booking.bookingRef} to ${input.booking.customerEmail}`,
    );

    return { credited: true, amountUsd: refundAmountUsd, txId };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${targetUid}`);
  }
}

export async function adjustUserWalletAdmin(input: {
  targetUser: UserProfile;
  deltaUsd: number;
  txType?: 'deposit' | 'admin_adjustment' | 'refund_credit';
  paymentMethod?: string;
  paymentRef?: string;
  note: string;
}): Promise<{ txId: string; balanceBefore: number; balanceAfter: number }> {
  const actor = getActiveClientUser();
  if (!actor || (!actor.emailVerified && !isServerAuthUid(actor.uid))) {
    throw new Error('Verified staff, manager, or admin account required.');
  }
  const safeTargetUid = sanitizeFirestoreDocId(input.targetUser.uid, 'usr', 128);
  const delta = Math.round((Number(input.deltaUsd) + Number.EPSILON) * 100) / 100;
  if (!Number.isFinite(delta) || Math.abs(delta) < 0.01) {
    throw new Error('Adjustment amount must be non-zero.');
  }
  const absAmount = sanitizeWalletAmount(Math.abs(delta), 0.01, 10000000);
  const txType: WalletTransactionType =
    delta < 0 ? 'admin_adjustment' : input.txType ?? 'deposit';

  if (isUsingServerSession() || isServerAuthUid(actor.uid) || hasServerUid(safeTargetUid)) {
    const res = await adjustServerWallet({
      targetUid: safeTargetUid,
      amountUsd: absAmount,
      direction: delta >= 0 ? 'credit' : 'debit',
      note: input.note || 'Desk balance update',
    });
    saveLocalWalletTransaction(res.tx);
    return {
      txId: res.tx.id,
      balanceBefore: res.tx.balanceBefore,
      balanceAfter: res.balanceAfter,
    };
  }

  const path = `users/${safeTargetUid}`;
  try {
    const userRef = doc(db, 'users', safeTargetUid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const res = await adjustServerWallet({
        targetUid: safeTargetUid,
        amountUsd: absAmount,
        direction: delta >= 0 ? 'credit' : 'debit',
        note: input.note || 'Desk balance update',
      });
      saveLocalWalletTransaction(res.tx);
      return {
        txId: res.tx.id,
        balanceBefore: res.tx.balanceBefore,
        balanceAfter: res.balanceAfter,
      };
    }
    const prevBal = sanitizeWalletAmount(snap.data()?.walletBalance ?? 0);
    if (delta < 0 && prevBal + 0.02 < absAmount) {
      throw new Error('Cannot debit more than customer current Main Balance.');
    }
    const nextBal = sanitizeWalletAmount(Math.max(0, prevBal + delta));
    const txId = makeSafeId('wtx');

    const txPayload = sanitizeWalletTransactionPayload({
      id: txId,
      userId: safeTargetUid,
      userEmail: input.targetUser.email || String(snap.data()?.email ?? ''),
      userName: input.targetUser.displayName || String(snap.data()?.displayName ?? ''),
      type: txType,
      status: 'completed',
      amount: absAmount,
      balanceBefore: prevBal,
      balanceAfter: nextBal,
      paymentMethod: input.paymentMethod || 'MTI Desk Cash / Bank Deposit',
      paymentRef: input.paymentRef || txId.toUpperCase(),
      note:
        clampStr(
          `${delta < 0 ? '[DEBIT] ' : '[CREDIT] '}${input.note || 'Desk balance update'}`,
          300,
        ),
      actorUid: actor.uid,
      actorEmail: actor.email ?? '',
    });

    const batch = writeBatch(db);
    batch.set(doc(db, 'wallet_transactions', txId), {
      ...txPayload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(userRef, {
      walletBalance: nextBal,
      lastWalletTxId: txId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    const nowIso = new Date().toISOString();
    const txRecord: WalletTransaction = {
      ...(txPayload as unknown as WalletTransaction),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    saveLocalWalletTransaction(txRecord);
    void mirrorEntityToServer({ entityType: 'wallet_transaction', id: txId, record: txRecord });
    void mirrorEntityToServer({
      entityType: 'user',
      uid: safeTargetUid,
      record: { walletBalance: nextBal, lastWalletTxId: txId, updatedAt: nowIso },
    });
    await writeAuditLog(
      'ADJUST_USER_WALLET',
      'user',
      safeTargetUid,
      `${delta >= 0 ? 'Credited' : 'Debited'} $${absAmount.toFixed(2)} for ${input.targetUser.email} (${input.note})`,
    );

    return { txId, balanceBefore: prevBal, balanceAfter: nextBal };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

