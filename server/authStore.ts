import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  canAdminRefundBooking,
  canDeskConfirmBookingPayment,
  canDeskConfirmDeposit,
  canRequestTicketService,
  computeNetRefundUsd,
  DEFAULT_BUSINESS_SETTINGS,
  filterBookingsForAccount,
  filterWalletTransactionsForAccount,
  formatCombinedPassengerTickets,
  sanitizeBookingCreatePayload,
  sanitizeBookingPassengers,
  sanitizeCustomProfileTheme,
  sanitizeFirestoreDocId,
  sanitizeGlobalSettingsPayload,
  sanitizeInquiryCreatePayload,
  sanitizeManualFlightPayload,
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
  VALID_PAYMENT_STATUSES,
  VALID_PAYMENT_VERIFICATION_STATUSES,
  VALID_REVIEW_STATUSES,
  VALID_TICKET_DELIVERY_STATUSES,
  VALID_TICKET_SERVICE_STATUSES,
  VALID_TICKET_SERVICE_TYPES,
  VALID_USER_ROLES,
  validateAgentSignupInput,
  WALLET_PAYMENT_LABEL,
} from '../src/lib/businessLogic.ts';
import {
  STARTER_MANUAL_FLIGHTS,
  STARTER_PACKAGES,
  STARTER_PROMOTIONS,
  STARTER_VISA_COUNTRIES,
} from '../src/lib/travelNormalizers.ts';
import type {
  AgentApplicationInput,
  AgentApprovalStatus,
  AuditLog,
  Booking,
  BusinessSettings,
  Inquiry,
  ManualFlight,
  Promotion,
  Review,
  SavedItem,
  SavedTraveler,
  StaffInvite,
  TravelPackage,
  UserProfile,
  UserRole,
  VisaCountry,
  WalletTransaction,
} from '../src/lib/types.ts';
import {
  isNeonConfigured,
  loadSnapshotFromNeon,
  type NeonAppSnapshot,
  queueSnapshotPersistToNeon,
  type StoredPasswordAccountRecord,
} from './neonStore.ts';

export const SESSION_COOKIE_NAME = 'mti_session';
export const BUILTIN_ADMIN_UID = 'srv_admin_786';
export const BUILTIN_ADMIN_EMAIL = 'admin786@gmail.com';
// SHA-256 hex digest of built-in admin passphrase (never store plaintext password in source files)
const BUILTIN_ADMIN_PASS_SHA256 =
  'e184b1cdcf081615be768b5ba1fc9e3166782aba7fcbb1b440f07cbdb7f04dba';

const SESSION_TTL_SEC = 365 * 24 * 60 * 60; // 1 year sliding session so users stay logged in until explicit logout
let cachedPersistentSecret: string | null = null;

export interface ServerSessionPayload {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  authSource: 'server_auth';
  iat: number;
  exp: number;
}

export interface UnifiedAuthContextUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  role?: UserRole;
  isServerSession: boolean;
}

export interface AuthStoreDeps {
  verifyFirebaseToken: (
    token: string,
  ) => Promise<
    | { ok: true; uid: string; email: string; emailVerified: boolean }
    | { ok: false; status: number; error: string }
  >;
  bootstrapAdminEmails: Set<string>;
}

interface PersistedServerStore {
  accounts: Record<string, StoredPasswordAccountRecord>;
  users: Record<string, UserProfile>;
  bookings: Record<string, Booking>;
  walletTransactions: Record<string, WalletTransaction>;
  inquiries: Record<string, Inquiry>;
  reviews: Record<string, Review>;
  packages: Record<string, TravelPackage>;
  promotions: Record<string, Promotion>;
  manualFlights: Record<string, ManualFlight>;
  visaCountries: Record<string, VisaCountry>;
  staffInvites: Record<string, StaffInvite>;
  travelersByUid: Record<string, Record<string, SavedTraveler>>;
  savedItemsByUid: Record<string, Record<string, SavedItem>>;
  auditLogs: AuditLog[];
  settings: BusinessSettings | null;
}

function createEmptyStore(): PersistedServerStore {
  return {
    accounts: {},
    users: {},
    bookings: {},
    walletTransactions: {},
    inquiries: {},
    reviews: {},
    packages: {},
    promotions: {},
    manualFlights: {},
    visaCountries: {},
    staffInvites: {},
    travelersByUid: {},
    savedItemsByUid: {},
    auditLogs: [],
    settings: null,
  };
}

let memoryStore: PersistedServerStore | null = null;
let neonHydrationPromise: Promise<void> | null = null;

function getDataDir(): string {
  return process.env.MTI_DATA_DIR
    ? path.resolve(process.env.MTI_DATA_DIR)
    : path.resolve(process.cwd(), '.data');
}

function getStoreFilePath(): string {
  return path.join(getDataDir(), 'mti-app-store.json');
}

function getSessionSecret(): string {
  const envSecret =
    process.env.MTI_AUTH_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.APP_SESSION_SECRET;
  if (envSecret) return envSecret;
  if (cachedPersistentSecret) return cachedPersistentSecret;

  const secretPath = path.join(getDataDir(), 'mti-session-secret');
  try {
    if (fs.existsSync(secretPath)) {
      const saved = fs.readFileSync(secretPath, 'utf-8').trim();
      if (saved.length >= 32) {
        cachedPersistentSecret = saved;
        return saved;
      }
    }
    fs.mkdirSync(getDataDir(), { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretPath, generated, { mode: 0o600 });
    cachedPersistentSecret = generated;
    return generated;
  } catch {
    // Deterministic app-scoped fallback so ephemeral read-only containers do not force-logout users on restart
    const fallback = crypto
      .createHash('sha256')
      .update(`${BUILTIN_ADMIN_PASS_SHA256}:${process.env.PORT || '3000'}:mti-persistent-session-v1`)
      .digest('hex');
    cachedPersistentSecret = fallback;
    return fallback;
  }
}

function clampStr(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function normalizeEmail(email: unknown): string {
  return clampStr(email, 200).toLowerCase();
}

function isValidEmail(email: string): boolean {
  return /^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$/.test(email) && !email.includes('/') && !email.includes('\\');
}

function makeServerId(prefix: string): string {
  const rand = crypto.randomBytes(5).toString('hex');
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function hashPasswordScrypt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPasswordScrypt(password: string, salt: string, expectedHex: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function verifyBuiltinAdminPassword(password: string): boolean {
  try {
    const digest = crypto.createHash('sha256').update(password, 'utf8').digest('hex');
    const actualBuf = Buffer.from(digest, 'hex');
    const expectedBuf = Buffer.from(BUILTIN_ADMIN_PASS_SHA256, 'hex');
    if (actualBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(actualBuf, expectedBuf);
  } catch {
    return false;
  }
}

function loadStoreFromDisk(): PersistedServerStore {
  if (memoryStore) return memoryStore;
  const empty = createEmptyStore();
  try {
    const filePath = getStoreFilePath();
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistedServerStore>;
      memoryStore = {
        accounts: parsed.accounts && typeof parsed.accounts === 'object' ? parsed.accounts : {},
        users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
        bookings: parsed.bookings && typeof parsed.bookings === 'object' ? parsed.bookings : {},
        walletTransactions:
          parsed.walletTransactions && typeof parsed.walletTransactions === 'object'
            ? parsed.walletTransactions
            : {},
        inquiries: parsed.inquiries && typeof parsed.inquiries === 'object' ? parsed.inquiries : {},
        reviews: parsed.reviews && typeof parsed.reviews === 'object' ? parsed.reviews : {},
        packages: parsed.packages && typeof parsed.packages === 'object' ? parsed.packages : {},
        promotions: parsed.promotions && typeof parsed.promotions === 'object' ? parsed.promotions : {},
        manualFlights:
          parsed.manualFlights && typeof parsed.manualFlights === 'object' ? parsed.manualFlights : {},
        visaCountries:
          parsed.visaCountries && typeof parsed.visaCountries === 'object' ? parsed.visaCountries : {},
        staffInvites:
          parsed.staffInvites && typeof parsed.staffInvites === 'object' ? parsed.staffInvites : {},
        travelersByUid:
          parsed.travelersByUid && typeof parsed.travelersByUid === 'object' ? parsed.travelersByUid : {},
        savedItemsByUid:
          parsed.savedItemsByUid && typeof parsed.savedItemsByUid === 'object' ? parsed.savedItemsByUid : {},
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        settings: parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : null,
      };
      return memoryStore;
    }
  } catch {
    // Fall back to empty store on parse failure
  }
  memoryStore = empty;
  return memoryStore;
}

function toNeonSnapshot(store: PersistedServerStore): NeonAppSnapshot {
  return {
    accounts: Object.values(store.accounts),
    users: store.users,
    bookings: store.bookings,
    walletTransactions: store.walletTransactions,
    inquiries: store.inquiries,
    reviews: store.reviews,
    packages: store.packages,
    promotions: store.promotions,
    manualFlights: store.manualFlights,
    visaCountries: store.visaCountries,
    staffInvites: store.staffInvites,
    travelersByUid: store.travelersByUid,
    savedItemsByUid: store.savedItemsByUid,
    auditLogs: store.auditLogs,
    settings: store.settings,
  };
}

function saveStore(store: PersistedServerStore): void {
  memoryStore = store;
  try {
    const dir = getDataDir();
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(getStoreFilePath(), JSON.stringify(store, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[authStore] Failed saving store file:', err instanceof Error ? err.message : err);
  }
  queueSnapshotPersistToNeon(toNeonSnapshot(store));
}

function mergeMapsPreferNewer<T extends { updatedAt?: string | number; createdAt?: string | number }>(
  base: Record<string, T>,
  incoming: Record<string, T>,
): Record<string, T> {
  const out: Record<string, T> = { ...base };
  for (const [k, v] of Object.entries(incoming)) {
    const prev = out[k];
    if (!prev) {
      out[k] = v;
      continue;
    }
    const prevTime = Date.parse(String(prev.updatedAt ?? prev.createdAt ?? '')) || 0;
    const nextTime = Date.parse(String(v.updatedAt ?? v.createdAt ?? '')) || 0;
    if (nextTime >= prevTime) {
      out[k] = v;
    }
  }
  return out;
}

export async function ensureNeonHydrated(): Promise<void> {
  const store = loadStoreFromDisk();
  if (!isNeonConfigured()) return;
  if (!neonHydrationPromise) {
    neonHydrationPromise = (async () => {
      const neonData = await loadSnapshotFromNeon();
      if (!neonData) {
        // Seed Neon if local store already has data
        const hasLocal =
          Object.keys(store.accounts).length > 0 ||
          Object.keys(store.users).length > 0 ||
          Object.keys(store.bookings).length > 0 ||
          Boolean(store.settings);
        if (hasLocal) {
          queueSnapshotPersistToNeon(toNeonSnapshot(store));
        }
        return;
      }

      if (Array.isArray(neonData.accounts)) {
        for (const acc of neonData.accounts) {
          const emailKey = normalizeEmail(acc.email);
          if (emailKey) {
            const existing = store.accounts[emailKey];
            const prevT = existing ? Date.parse(existing.updatedAt) || 0 : -1;
            const nextT = Date.parse(acc.updatedAt) || 0;
            if (!existing || nextT >= prevT) {
              store.accounts[emailKey] = acc;
            }
          }
        }
      }
      if (neonData.users) store.users = mergeMapsPreferNewer(store.users, neonData.users);
      if (neonData.bookings) store.bookings = mergeMapsPreferNewer(store.bookings, neonData.bookings);
      if (neonData.walletTransactions) {
        store.walletTransactions = mergeMapsPreferNewer(store.walletTransactions, neonData.walletTransactions);
      }
      if (neonData.inquiries) store.inquiries = mergeMapsPreferNewer(store.inquiries, neonData.inquiries);
      if (neonData.reviews) store.reviews = mergeMapsPreferNewer(store.reviews, neonData.reviews);
      if (neonData.packages) store.packages = mergeMapsPreferNewer(store.packages, neonData.packages);
      if (neonData.promotions) store.promotions = mergeMapsPreferNewer(store.promotions, neonData.promotions);
      if (neonData.manualFlights) {
        store.manualFlights = mergeMapsPreferNewer(store.manualFlights, neonData.manualFlights);
      }
      if (neonData.visaCountries) {
        store.visaCountries = mergeMapsPreferNewer(store.visaCountries, neonData.visaCountries);
      }
      if (neonData.staffInvites) {
        store.staffInvites = mergeMapsPreferNewer(store.staffInvites, neonData.staffInvites);
      }
      if (neonData.travelersByUid) {
        for (const [uid, trMap] of Object.entries(neonData.travelersByUid)) {
          store.travelersByUid[uid] = mergeMapsPreferNewer(store.travelersByUid[uid] || {}, trMap);
        }
      }
      if (neonData.savedItemsByUid) {
        for (const [uid, svMap] of Object.entries(neonData.savedItemsByUid)) {
          store.savedItemsByUid[uid] = { ...(store.savedItemsByUid[uid] || {}), ...svMap };
        }
      }
      if (Array.isArray(neonData.auditLogs) && neonData.auditLogs.length > 0) {
        const logMap = new Map<string, AuditLog>();
        for (const log of [...store.auditLogs, ...neonData.auditLogs]) {
          logMap.set(log.id, log);
        }
        store.auditLogs = Array.from(logMap.values())
          .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
          .slice(0, 250);
      }
      if (neonData.settings) {
        const prevT = store.settings ? Date.parse(String(store.settings.updatedAt)) || 0 : -1;
        const nextT = Date.parse(String(neonData.settings.updatedAt)) || 0;
        if (!store.settings || nextT >= prevT) {
          store.settings = neonData.settings;
        }
      }
      saveStore(store);
    })();
  }
  await neonHydrationPromise;
}

export function resetServerStoreMemoryForTests(): void {
  memoryStore = null;
  neonHydrationPromise = null;
}

export function signSessionToken(payload: Omit<ServerSessionPayload, 'iat' | 'exp' | 'authSource'>): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload: ServerSessionPayload = {
    ...payload,
    authSource: 'server_auth',
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SEC,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `mtisrv.${encoded}.${sig}`;
}

export function verifySessionToken(token: string): ServerSessionPayload | null {
  if (!token || !token.startsWith('mtisrv.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as ServerSessionPayload;
    if (
      !parsed ||
      parsed.authSource !== 'server_auth' ||
      typeof parsed.uid !== 'string' ||
      !parsed.uid ||
      typeof parsed.email !== 'string' ||
      !Number.isFinite(parsed.exp) ||
      parsed.exp <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(headerValue: string | undefined): Record<string, string> {
  if (!headerValue) return {};
  const result: Record<string, string> = {};
  for (const part of headerValue.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const k = part.slice(0, eqIdx).trim();
    const v = part.slice(eqIdx + 1).trim();
    if (k) {
      try {
        result[k] = decodeURIComponent(v);
      } catch {
        result[k] = v;
      }
    }
  }
  return result;
}

export function extractSessionTokenFromRequest(req: Request): string {
  const authHeader = req.headers.authorization || '';
  const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (bearerMatch?.[1]) {
    const token = bearerMatch[1].trim();
    if (token.startsWith('mtisrv.')) {
      return token;
    }
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[SESSION_COOKIE_NAME] || '';
}

export function setSessionCookie(res: Response, token: string): void {
  const isProd = process.env.NODE_ENV === 'production';
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    path: '/',
    maxAge: SESSION_TTL_SEC * 1000,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  });
}

export function resolveServerSessionFromRequest(req: Request): ServerSessionPayload | null {
  const token = extractSessionTokenFromRequest(req);
  if (!token) return null;
  return verifySessionToken(token);
}

export function syncProfileAvatarToStore(uid: string, avatarUrl: string): void {
  const store = loadStoreFromDisk();
  const profile = store.users[uid];
  if (profile) {
    store.users[uid] = {
      ...profile,
      avatarUrl: clampStr(avatarUrl, 500),
      updatedAt: new Date().toISOString(),
    };
    saveStore(store);
  }
}

export function getServerEffectiveSettings(): BusinessSettings {
  const store = loadStoreFromDisk();
  return store.settings ?? DEFAULT_BUSINESS_SETTINGS;
}

function buildUserProfileRecord(params: {
  uid: string;
  email: string;
  displayName: string;
  role?: UserRole;
  agentStatus?: AgentApprovalStatus;
  photoURL?: string;
  agentApplication?: Partial<AgentApplicationInput>;
  company?: string;
}): UserProfile {
  const nowIso = new Date().toISOString();
  const role: UserRole = params.role ?? 'customer';
  const isAgent = role === 'agent';
  const cleanName = clampStr(params.displayName, 100) || params.email.split('@')[0] || 'Traveler';
  const nameParts = cleanName.split(' ').filter(Boolean);
  const cleanAgency = clampStr(params.agentApplication?.agencyName, 140);

  return {
    uid: params.uid,
    email: params.email,
    displayName: cleanName,
    phone: clampStr(params.agentApplication?.phone, 32),
    whatsapp: clampStr(params.agentApplication?.whatsapp, 32),
    company: isAgent ? cleanAgency : clampStr(params.company, 120),
    role,
    accountStatus: 'active',
    agentStatus: params.agentStatus ?? (isAgent ? 'pending' : 'none'),
    ...(isAgent
      ? {
          agencyName: cleanAgency,
          tradeLicenseNumber: clampStr(params.agentApplication?.tradeLicenseNumber, 80),
          civilAviationLicense: clampStr(params.agentApplication?.civilAviationLicense, 80),
          atabNumber: clampStr(params.agentApplication?.atabNumber, 60),
          iataCode: clampStr(params.agentApplication?.iataCode, 40),
          tinNumber: clampStr(params.agentApplication?.tinNumber, 60),
          businessAddress: clampStr(params.agentApplication?.businessAddress, 240),
          businessCity: clampStr(params.agentApplication?.businessCity, 80),
          ownerName: clampStr(params.agentApplication?.ownerName || cleanName, 100),
          agentAppliedAt: nowIso.slice(0, 40),
        }
      : {}),
    avatarUrl: clampStr(params.photoURL, 500),
    avatarBadge: '',
    profileTheme: 'aurora',
    firstName: clampStr(nameParts[0] || cleanName, 80) || 'Traveler',
    lastName: clampStr(nameParts.slice(1).join(' '), 80),
    nationality: 'Bangladesh',
    passportCountry: 'Bangladesh',
    preferredLanguage: 'English',
    homeAirport: 'DAC',
    seatPreference: 'Window',
    mealPreference: 'Standard',
    loyaltyPoints: 120,
    loyaltyTier: 'Bronze',
    walletBalance: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

function ensureBuiltinAdminProfile(store: PersistedServerStore): UserProfile {
  const existing = store.users[BUILTIN_ADMIN_UID];
  if (existing) {
    if (existing.role !== 'admin' || existing.accountStatus !== 'active') {
      const fixed: UserProfile = {
        ...existing,
        role: 'admin',
        accountStatus: 'active',
        updatedAt: new Date().toISOString(),
      };
      store.users[BUILTIN_ADMIN_UID] = fixed;
      saveStore(store);
      return fixed;
    }
    return existing;
  }
  const nowIso = new Date().toISOString();
  const adminProfile: UserProfile = {
    uid: BUILTIN_ADMIN_UID,
    email: BUILTIN_ADMIN_EMAIL,
    displayName: 'MTI Super Administrator',
    firstName: 'MTI',
    lastName: 'Administrator',
    role: 'admin',
    accountStatus: 'active',
    agentStatus: 'none',
    company: 'Maliha Travels International (MTI)',
    nationality: 'Bangladesh',
    passportCountry: 'Bangladesh',
    preferredLanguage: 'English',
    homeAirport: 'DAC',
    seatPreference: 'Window',
    mealPreference: 'Standard',
    profileTheme: 'royal',
    loyaltyPoints: 5000,
    loyaltyTier: 'Platinum',
    walletBalance: 0,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  store.users[BUILTIN_ADMIN_UID] = adminProfile;
  saveStore(store);
  return adminProfile;
}

function recordAudit(
  store: PersistedServerStore,
  actor: UnifiedAuthContextUser,
  action: string,
  targetType: string,
  targetId: string,
  summary: string,
): void {
  const log: AuditLog = {
    id: makeServerId('log'),
    actorUid: actor.uid,
    actorEmail: actor.email || 'system',
    action: clampStr(action, 80) || 'update',
    targetType: clampStr(targetType, 40) || 'system',
    targetId: clampStr(targetId, 128) || 'global',
    summary: clampStr(summary, 300) || 'Updated record',
    createdAt: new Date().toISOString(),
  };
  store.auditLogs = [log, ...store.auditLogs].slice(0, 250);
}

export function resolveEffectiveRoleFromStore(
  uid: string,
  email: string,
  emailVerified: boolean,
  bootstrapAdminEmails: Set<string>,
): UserRole {
  const store = loadStoreFromDisk();
  const cleanEmail = normalizeEmail(email);
  if (uid === BUILTIN_ADMIN_UID && cleanEmail === BUILTIN_ADMIN_EMAIL) {
    return 'admin';
  }
  const profile = store.users[uid];
  if (profile) {
    if (profile.accountStatus === 'suspended') return 'customer';
    if (profile.roleLockedByAdmin && profile.role !== 'admin') {
      return profile.role;
    }
    if (profile.role === 'admin' || profile.role === 'manager' || profile.role === 'staff') {
      return profile.role;
    }
  }
  if (emailVerified && cleanEmail && bootstrapAdminEmails.has(cleanEmail)) {
    return 'admin';
  }
  const invite = cleanEmail ? store.staffInvites[cleanEmail] : undefined;
  if (invite && invite.active && (invite.role === 'staff' || invite.role === 'manager')) {
    return invite.role;
  }
  return profile?.role ?? 'customer';
}

export function registerAuthAndAppRoutes(app: Express, deps: AuthStoreDeps): void {
  const resolveUnifiedAuth = async (req: Request): Promise<UnifiedAuthContextUser | null> => {
    await ensureNeonHydrated();
    const store = loadStoreFromDisk();

    // 1. Check Bearer token (either server token or Firebase ID token)
    const authHeader = req.headers.authorization || '';
    const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader);
    const bearerToken = bearerMatch?.[1]?.trim() || '';

    if (bearerToken.startsWith('mtisrv.')) {
      const verified = verifySessionToken(bearerToken);
      if (verified) {
        const storedProfile = store.users[verified.uid];
        return {
          uid: verified.uid,
          email: verified.email,
          displayName: storedProfile?.displayName || verified.displayName,
          emailVerified: true,
          role: resolveEffectiveRoleFromStore(
            verified.uid,
            verified.email,
            true,
            deps.bootstrapAdminEmails,
          ),
          isServerSession: true,
        };
      }
    } else if (bearerToken && bearerToken !== 'local-session-token') {
      const fb = await deps.verifyFirebaseToken(bearerToken);
      if (fb.ok) {
        const storedProfile = store.users[fb.uid];
        return {
          uid: fb.uid,
          email: fb.email,
          displayName: storedProfile?.displayName || fb.email.split('@')[0] || 'Traveler',
          emailVerified: fb.emailVerified,
          role: resolveEffectiveRoleFromStore(
            fb.uid,
            fb.email,
            fb.emailVerified,
            deps.bootstrapAdminEmails,
          ),
          isServerSession: false,
        };
      }
    }

    // 2. Fall back to HTTP-only session cookie
    const session = resolveServerSessionFromRequest(req);
    if (session) {
      const storedProfile = store.users[session.uid];
      return {
        uid: session.uid,
        email: session.email,
        displayName: storedProfile?.displayName || session.displayName,
        emailVerified: true,
        role: resolveEffectiveRoleFromStore(
          session.uid,
          session.email,
          true,
          deps.bootstrapAdminEmails,
        ),
        isServerSession: true,
      };
    }

    return null;
  };

  const requireSignedIn = async (req: Request, res: Response, next: NextFunction) => {
    const user = await resolveUnifiedAuth(req);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required.' });
    }
    (req as Request & { unifiedUser?: UnifiedAuthContextUser }).unifiedUser = user;
    next();
  };

  const requireDesk = async (req: Request, res: Response, next: NextFunction) => {
    const user = await resolveUnifiedAuth(req);
    if (!user) {
      return res.status(401).json({ error: 'Staff or Administrator authentication required.' });
    }
    if (user.role !== 'admin' && user.role !== 'manager' && user.role !== 'staff') {
      return res.status(403).json({ error: 'Ticketing Staff, Operations Manager, or Administrator access required.' });
    }
    (req as Request & { unifiedUser?: UnifiedAuthContextUser }).unifiedUser = user;
    next();
  };

  const requireAdmin = async (req: Request, res: Response, next: NextFunction) => {
    const user = await resolveUnifiedAuth(req);
    if (!user) {
      return res.status(401).json({ error: 'Administrator authentication required.' });
    }
    if (user.role !== 'admin') {
      return res.status(403).json({ error: 'Super Administrator clearance required.' });
    }
    (req as Request & { unifiedUser?: UnifiedAuthContextUser }).unifiedUser = user;
    next();
  };

  // --- Auth Endpoints ---
  app.post('/api/auth/register', async (req: Request, res: Response) => {
    await ensureNeonHydrated();
    const store = loadStoreFromDisk();
    const effectiveSettings = getServerEffectiveSettings();
    if (!effectiveSettings.allowNewRegistrations) {
      return res.status(403).json({
        code: 'REGISTRATIONS_PAUSED',
        error: 'New account registrations are currently paused by the administrator.',
      });
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const cleanEmail = normalizeEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';
    const displayName = clampStr(body.displayName, 100);
    const rawAgent =
      body.agentApplication && typeof body.agentApplication === 'object'
        ? (body.agentApplication as Partial<AgentApplicationInput>)
        : undefined;

    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({ code: 'INVALID_EMAIL', error: 'Please enter a valid email address.' });
    }
    if (password.length < 6) {
      return res.status(400).json({
        code: 'WEAK_PASSWORD',
        error: 'Password should be at least 6 characters long.',
      });
    }
    if (cleanEmail === BUILTIN_ADMIN_EMAIL || store.accounts[cleanEmail]) {
      return res.status(409).json({
        code: 'EMAIL_ALREADY_EXISTS',
        error: 'An account with this email already exists. Please sign in instead.',
      });
    }

    let role: UserRole = 'customer';
    let agentStatus: AgentApprovalStatus = 'none';
    if (rawAgent) {
      const check = validateAgentSignupInput({
        ...rawAgent,
        ownerName: rawAgent.ownerName || displayName,
      });
      if (!check.valid) {
        return res.status(400).json({ code: 'INVALID_AGENT_KYC', error: check.errors[0] });
      }
      role = 'agent';
      agentStatus = 'pending';
    } else {
      const invite = store.staffInvites[cleanEmail];
      if (invite && invite.active && (invite.role === 'staff' || invite.role === 'manager')) {
        role = invite.role;
      }
    }

    const uid = makeServerId('usr_srv');
    const nowIso = new Date().toISOString();
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPasswordScrypt(password, salt);
    const resolvedName =
      displayName || clampStr(rawAgent?.ownerName, 100) || cleanEmail.split('@')[0] || 'Traveler';

    store.accounts[cleanEmail] = {
      uid,
      email: cleanEmail,
      displayName: resolvedName,
      salt,
      passwordHash,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const inviteDept = store.staffInvites[cleanEmail]?.department;
    const profile = buildUserProfileRecord({
      uid,
      email: cleanEmail,
      displayName: resolvedName,
      role,
      agentStatus,
      agentApplication: rawAgent,
      company: inviteDept,
    });
    store.users[uid] = profile;
    saveStore(store);

    const token = signSessionToken({
      uid,
      email: cleanEmail,
      displayName: profile.displayName,
      role: profile.role,
    });
    setSessionCookie(res, token);

    return res.status(201).json({
      ok: true,
      token,
      user: {
        uid,
        email: cleanEmail,
        displayName: profile.displayName,
        emailVerified: true,
      },
      profile,
    });
  });

  app.post('/api/auth/login', async (req: Request, res: Response) => {
    await ensureNeonHydrated();
    const store = loadStoreFromDisk();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const cleanEmail = normalizeEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!cleanEmail || !password) {
      return res.status(400).json({ code: 'MISSING_CREDENTIALS', error: 'Email and password are required.' });
    }

    // Built-in administrator login
    if (cleanEmail === BUILTIN_ADMIN_EMAIL) {
      if (!verifyBuiltinAdminPassword(password) && !(password !== password.trim() && verifyBuiltinAdminPassword(password.trim()))) {
        return res.status(401).json({
          code: 'INVALID_CREDENTIALS',
          error: 'Invalid email or password.',
        });
      }
      const adminProfile = ensureBuiltinAdminProfile(store);
      const token = signSessionToken({
        uid: adminProfile.uid,
        email: adminProfile.email,
        displayName: adminProfile.displayName,
        role: 'admin',
      });
      setSessionCookie(res, token);
      return res.json({
        ok: true,
        token,
        user: {
          uid: adminProfile.uid,
          email: adminProfile.email,
          displayName: adminProfile.displayName,
          emailVerified: true,
        },
        profile: adminProfile,
      });
    }

    let account = store.accounts[cleanEmail];
    if (!account) {
      // Force reload from disk once in case another instance/write updated the store
      memoryStore = null;
      const freshStore = loadStoreFromDisk();
      account = freshStore.accounts[cleanEmail];
      if (!account) {
        return res.status(404).json({
          code: 'SERVER_USER_NOT_FOUND',
          error: 'No account found with this email.',
        });
      }
      Object.assign(store, freshStore);
    }

    const passwordMatches =
      verifyPasswordScrypt(password, account.salt, account.passwordHash) ||
      (password !== password.trim() && verifyPasswordScrypt(password.trim(), account.salt, account.passwordHash));
    if (!passwordMatches) {
      return res.status(401).json({
        code: 'INVALID_CREDENTIALS',
        error: 'Invalid email or password.',
      });
    }

    let profile = store.users[account.uid];
    if (!profile) {
      const invite = store.staffInvites[cleanEmail];
      const invitedRole =
        invite && invite.active && (invite.role === 'staff' || invite.role === 'manager')
          ? invite.role
          : 'customer';
      profile = buildUserProfileRecord({
        uid: account.uid,
        email: account.email,
        displayName: account.displayName,
        role: invitedRole,
        company: invite?.department,
      });
      store.users[account.uid] = profile;
      saveStore(store);
    }

    const token = signSessionToken({
      uid: profile.uid,
      email: profile.email,
      displayName: profile.displayName,
      role: profile.role,
    });
    setSessionCookie(res, token);

    return res.json({
      ok: true,
      token,
      user: {
        uid: profile.uid,
        email: profile.email,
        displayName: profile.displayName,
        emailVerified: true,
      },
      profile,
    });
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    clearSessionCookie(res);
    return res.json({ ok: true });
  });

  app.get('/api/auth/session', async (req: Request, res: Response) => {
    await ensureNeonHydrated();
    const store = loadStoreFromDisk();
    const session = resolveServerSessionFromRequest(req);
    if (!session) {
      return res.json({ authenticated: false, user: null, profile: null });
    }
    const profile =
      session.uid === BUILTIN_ADMIN_UID
        ? ensureBuiltinAdminProfile(store)
        : store.users[session.uid] ||
          buildUserProfileRecord({
            uid: session.uid,
            email: session.email,
            displayName: session.displayName,
          });
    if (!store.users[profile.uid]) {
      store.users[profile.uid] = profile;
      saveStore(store);
    }
    // Sliding session renewal: re-issue a fresh 1-year token & cookie so users never get auto-logged out
    const renewedToken = signSessionToken({
      uid: profile.uid,
      email: profile.email,
      displayName: profile.displayName,
      role: profile.role,
    });
    setSessionCookie(res, renewedToken);
    return res.json({
      authenticated: true,
      token: renewedToken,
      user: {
        uid: profile.uid,
        email: profile.email,
        displayName: profile.displayName,
        emailVerified: true,
      },
      profile,
    });
  });

  // Sync Firebase Google (or Firebase Auth) session & profile into Neon PostgreSQL
  app.post('/api/auth/firebase-sync', async (req: Request, res: Response) => {
    await ensureNeonHydrated();
    const authHeader = req.headers.authorization || '';
    const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader);
    if (!bearerMatch?.[1]) {
      return res.status(401).json({ error: 'Firebase Bearer token required.' });
    }
    const fb = await deps.verifyFirebaseToken(bearerMatch[1].trim());
    if (!fb.ok) {
      return res.status(fb.status).json({ error: fb.error });
    }

    const store = loadStoreFromDisk();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const clientProfile =
      body.profile && typeof body.profile === 'object' ? (body.profile as Partial<UserProfile>) : null;
    const rawAgent =
      body.agentApplication && typeof body.agentApplication === 'object'
        ? (body.agentApplication as Partial<AgentApplicationInput>)
        : undefined;

    const cleanEmail = normalizeEmail(fb.email || clientProfile?.email);
    const existing = store.users[fb.uid];
    const nowIso = new Date().toISOString();

    const isBootstrapAdmin = fb.emailVerified && cleanEmail && deps.bootstrapAdminEmails.has(cleanEmail);
    const invite = fb.emailVerified && cleanEmail ? store.staffInvites[cleanEmail] : undefined;
    const activeInvite =
      invite && invite.active && (invite.role === 'staff' || invite.role === 'manager') ? invite : null;

    if (existing) {
      const roleLocked = Boolean(existing.roleLockedByAdmin);
      let next: UserProfile = {
        ...existing,
        email: cleanEmail || existing.email,
        displayName: existing.displayName || clampStr(clientProfile?.displayName, 100) || existing.displayName,
        avatarUrl: existing.avatarUrl || clampStr(clientProfile?.avatarUrl, 500) || '',
      };

      // Merge safe non-privileged client profile updates if newer, preserving server role/status/agent approvals/wallet
      if (clientProfile) {
        if (!existing.phone && clientProfile.phone) next.phone = clampStr(clientProfile.phone, 32);
        if (!existing.whatsapp && clientProfile.whatsapp) next.whatsapp = clampStr(clientProfile.whatsapp, 32);
        if (!existing.passportNumber && clientProfile.passportNumber) {
          next.passportNumber = clampStr(clientProfile.passportNumber, 40);
        }
        if (
          typeof clientProfile.loyaltyPoints === 'number' &&
          clientProfile.loyaltyPoints > (existing.loyaltyPoints ?? 0)
        ) {
          next.loyaltyPoints = clientProfile.loyaltyPoints;
          next.loyaltyTier = clientProfile.loyaltyTier ?? existing.loyaltyTier;
        }
      }

      if (
        rawAgent &&
        !roleLocked &&
        next.role === 'customer' &&
        next.accountStatus === 'active'
      ) {
        const check = validateAgentSignupInput({
          ...rawAgent,
          ownerName: rawAgent.ownerName || next.displayName,
        });
        if (check.valid) {
          next = {
            ...next,
            role: 'agent',
            agentStatus: 'pending',
            agencyName: clampStr(rawAgent.agencyName, 140),
            tradeLicenseNumber: clampStr(rawAgent.tradeLicenseNumber, 80),
            civilAviationLicense: clampStr(rawAgent.civilAviationLicense, 80),
            atabNumber: clampStr(rawAgent.atabNumber, 60),
            iataCode: clampStr(rawAgent.iataCode, 40),
            tinNumber: clampStr(rawAgent.tinNumber, 60),
            businessAddress: clampStr(rawAgent.businessAddress, 240),
            businessCity: clampStr(rawAgent.businessCity, 80),
            ownerName: clampStr(rawAgent.ownerName || next.displayName, 100),
            company: clampStr(rawAgent.agencyName, 120),
            phone: clampStr(rawAgent.phone || next.phone, 32),
            whatsapp: clampStr(rawAgent.whatsapp || next.whatsapp, 32),
            agentAppliedAt: nowIso.slice(0, 40),
            updatedAt: nowIso,
          };
        }
      } else if (activeInvite && !roleLocked && next.role === 'customer' && next.accountStatus === 'active') {
        next.role = activeInvite.role;
        next.company = clampStr(activeInvite.department || next.company, 120);
        next.updatedAt = nowIso;
      }

      store.users[fb.uid] = next;
      saveStore(store);
      return res.json({ ok: true, profile: next });
    }

    // Create new profile record in Neon
    let assignedRole: UserRole = 'customer';
    let agentStatus: AgentApprovalStatus = 'none';
    if (isBootstrapAdmin) {
      assignedRole = 'admin';
    } else if (activeInvite) {
      assignedRole = activeInvite.role;
    } else if (rawAgent) {
      const check = validateAgentSignupInput({
        ...rawAgent,
        ownerName: rawAgent.ownerName || clientProfile?.displayName,
      });
      if (check.valid) {
        assignedRole = 'agent';
        agentStatus = 'pending';
      }
    } else if (clientProfile?.role && VALID_USER_ROLES.has(clientProfile.role)) {
      if (clientProfile.role === 'agent' && clientProfile.agencyName && clientProfile.tradeLicenseNumber) {
        assignedRole = 'agent';
        agentStatus =
          clientProfile.agentStatus && VALID_AGENT_STATUSES.has(clientProfile.agentStatus)
            ? clientProfile.agentStatus
            : 'pending';
      }
    }

    const created = buildUserProfileRecord({
      uid: fb.uid,
      email: cleanEmail || `${fb.uid}@malihatravels.local`,
      displayName: clampStr(clientProfile?.displayName, 100) || cleanEmail.split('@')[0] || 'Traveler',
      role: assignedRole,
      agentStatus,
      photoURL: clampStr(clientProfile?.avatarUrl, 500),
      agentApplication: rawAgent,
      company: activeInvite?.department || clampStr(clientProfile?.company, 120),
    });

    if (clientProfile) {
      created.phone = clampStr(clientProfile.phone || created.phone, 32);
      created.whatsapp = clampStr(clientProfile.whatsapp || created.whatsapp, 32);
      if (typeof clientProfile.walletBalance === 'number') {
        created.walletBalance = sanitizeWalletAmount(clientProfile.walletBalance);
      }
      if (typeof clientProfile.loyaltyPoints === 'number') {
        created.loyaltyPoints = clientProfile.loyaltyPoints;
      }
    }

    store.users[fb.uid] = created;
    saveStore(store);
    return res.json({ ok: true, profile: created });
  });

  // --- Public Storefront Bootstrap ---
  app.get('/api/app/public/bootstrap', async (_req: Request, res: Response) => {
    await ensureNeonHydrated();
    const store = loadStoreFromDisk();
    return res.json({
      settings: store.settings ?? DEFAULT_BUSINESS_SETTINGS,
      packages: Object.values(store.packages).filter((p) => p.active),
      promotions: Object.values(store.promotions).filter((p) => p.active),
      manualFlights: Object.values(store.manualFlights).filter((f) => f.active),
      visaCountries: Object.values(store.visaCountries).filter((v) => v.active),
      reviews: Object.values(store.reviews).filter((r) => r.status === 'published'),
    });
  });

  app.post('/api/app/inquiries', async (req: Request, res: Response) => {
    await ensureNeonHydrated();
    const store = loadStoreFromDisk();
    const unified = await resolveUnifiedAuth(req);
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const id = sanitizeFirestoreDocId(
      typeof body.id === 'string' && body.id ? body.id : makeServerId('inq'),
      'inq',
    );
    const userId = unified?.uid || sanitizeFirestoreDocId(String(body.userId ?? ''), 'usr_guest');
    const clean = sanitizeInquiryCreatePayload(
      id,
      {
        inquiryType: (body.inquiryType as Inquiry['inquiryType']) || 'support_chat',
        name: String(body.name ?? ''),
        email: String(body.email ?? ''),
        phone: body.phone ? String(body.phone) : undefined,
        countryOrDestination: body.countryOrDestination ? String(body.countryOrDestination) : undefined,
        preferredDate: body.preferredDate ? String(body.preferredDate) : undefined,
        message: body.message ? String(body.message) : undefined,
      },
      userId,
    ) as unknown as Omit<Inquiry, 'createdAt' | 'updatedAt'>;
    const nowIso = new Date().toISOString();
    const docRecord: Inquiry = {
      ...clean,
      id,
      userId: clean.userId,
      status: 'new',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.inquiries[id] = docRecord;
    saveStore(store);
    return res.status(201).json({ ok: true, id, inquiry: docRecord });
  });

  // --- Authenticated Traveler Endpoints ---
  app.get('/api/app/profile', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const profile =
      actor.uid === BUILTIN_ADMIN_UID
        ? ensureBuiltinAdminProfile(store)
        : store.users[actor.uid] ||
          buildUserProfileRecord({
            uid: actor.uid,
            email: actor.email,
            displayName: actor.displayName,
            role: actor.role ?? 'customer',
          });
    if (!store.users[actor.uid]) {
      store.users[actor.uid] = profile;
      saveStore(store);
    }
    const travelers = Object.values(store.travelersByUid[actor.uid] || {});
    const savedItems = Object.values(store.savedItemsByUid[actor.uid] || {});
    return res.json({ ok: true, profile, travelers, savedItems });
  });

  app.patch('/api/app/profile', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const current =
      store.users[actor.uid] ||
      buildUserProfileRecord({
        uid: actor.uid,
        email: actor.email,
        displayName: actor.displayName,
        role: actor.role ?? 'customer',
      });
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const nowIso = new Date().toISOString();

    // Agent application upgrade from an active customer profile
    if (body.agentApplication && typeof body.agentApplication === 'object') {
      if (current.roleLockedByAdmin || current.role !== 'customer' || current.accountStatus !== 'active') {
        return res.status(403).json({ error: 'This account is not eligible for a new Travel Agent upgrade.' });
      }
      const rawAgent = body.agentApplication as Partial<AgentApplicationInput>;
      const check = validateAgentSignupInput({
        ...rawAgent,
        ownerName: rawAgent.ownerName || current.displayName,
      });
      if (!check.valid) {
        return res.status(400).json({ error: check.errors[0] });
      }
      const next: UserProfile = {
        ...current,
        role: 'agent',
        agentStatus: 'pending',
        agencyName: clampStr(rawAgent.agencyName, 140),
        tradeLicenseNumber: clampStr(rawAgent.tradeLicenseNumber, 80),
        civilAviationLicense: clampStr(rawAgent.civilAviationLicense, 80),
        atabNumber: clampStr(rawAgent.atabNumber, 60),
        iataCode: clampStr(rawAgent.iataCode, 40),
        tinNumber: clampStr(rawAgent.tinNumber, 60),
        businessAddress: clampStr(rawAgent.businessAddress, 240),
        businessCity: clampStr(rawAgent.businessCity, 80),
        ownerName: clampStr(rawAgent.ownerName || current.displayName, 100),
        company: clampStr(rawAgent.agencyName, 120),
        phone: clampStr(rawAgent.phone || current.phone, 32),
        whatsapp: clampStr(rawAgent.whatsapp || current.whatsapp, 32),
        agentAppliedAt: nowIso.slice(0, 40),
        updatedAt: nowIso,
      };
      store.users[actor.uid] = next;
      saveStore(store);
      return res.json({ ok: true, profile: next });
    }

    const updates: Partial<UserProfile> = { updatedAt: nowIso };
    const stringFields: Array<[keyof UserProfile, number]> = [
      ['displayName', 100],
      ['phone', 32],
      ['whatsapp', 32],
      ['company', 120],
      ['profession', 100],
      ['avatarUrl', 500],
      ['avatarBadge', 24],
      ['firstName', 80],
      ['lastName', 80],
      ['dob', 32],
      ['nid', 40],
      ['gender', 24],
      ['maritalStatus', 24],
      ['bloodGroup', 12],
      ['presentAddress', 240],
      ['permanentAddress', 240],
      ['passportNumber', 40],
      ['passportExpiry', 32],
      ['passportCountry', 80],
      ['emergencyContact', 64],
      ['nationality', 80],
      ['religion', 40],
      ['preferredLanguage', 40],
      ['homeAirport', 16],
      ['seatPreference', 40],
      ['mealPreference', 40],
      ['frequentFlyer', 60],
      ['bio', 320],
    ];
    for (const [field, maxLen] of stringFields) {
      if (body[field] !== undefined) {
        const val = clampStr(body[field], maxLen);
        if (field === 'displayName' && !val) continue;
        (updates as Record<string, unknown>)[field] =
          field === 'passportNumber' || field === 'homeAirport' ? val.toUpperCase() : val;
      }
    }
    if (body.profileTheme !== undefined) {
      updates.profileTheme = sanitizeCustomProfileTheme(String(body.profileTheme));
    }

    const next = { ...current, ...updates, uid: current.uid };
    store.users[actor.uid] = next;
    saveStore(store);
    return res.json({ ok: true, profile: next });
  });

  // Travelers
  app.get('/api/app/travelers', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    return res.json({ ok: true, travelers: Object.values(store.travelersByUid[actor.uid] || {}) });
  });

  app.post('/api/app/travelers', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const id = sanitizeFirestoreDocId(
      typeof body.id === 'string' && body.id ? body.id : makeServerId('trv'),
      'trv',
    );
    const clean = sanitizeSavedTravelerPayload({
      id,
      userId: actor.uid,
      ...(body as Omit<SavedTraveler, 'id' | 'userId' | 'createdAt' | 'updatedAt'>),
    }) as unknown as Omit<SavedTraveler, 'createdAt' | 'updatedAt'>;
    const nowIso = new Date().toISOString();
    const existing = store.travelersByUid[actor.uid]?.[id];
    const record: SavedTraveler = {
      ...clean,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    store.travelersByUid[actor.uid] = store.travelersByUid[actor.uid] || {};
    store.travelersByUid[actor.uid][id] = record;
    saveStore(store);
    return res.json({ ok: true, traveler: record });
  });

  app.delete('/api/app/travelers/:id', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'trv');
    if (store.travelersByUid[actor.uid]?.[id]) {
      delete store.travelersByUid[actor.uid][id];
      saveStore(store);
    }
    return res.json({ ok: true });
  });

  // Saved Items
  app.get('/api/app/saved', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    return res.json({ ok: true, savedItems: Object.values(store.savedItemsByUid[actor.uid] || {}) });
  });

  app.post('/api/app/saved', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const id = sanitizeFirestoreDocId(
      typeof body.id === 'string' && body.id ? body.id : makeServerId('sav'),
      'sav',
    );
    const clean = sanitizeSavedItemPayload({
      id,
      userId: actor.uid,
      itemType: (body.itemType as SavedItem['itemType']) || 'hotel',
      title: String(body.title ?? ''),
      subtitle: body.subtitle ? String(body.subtitle) : undefined,
      price: Number(body.price ?? 0),
      currency: String(body.currency ?? 'USD'),
      imageUrl: body.imageUrl ? String(body.imageUrl) : undefined,
    }) as unknown as Omit<SavedItem, 'createdAt'>;
    const record: SavedItem = { ...clean, createdAt: new Date().toISOString() };
    store.savedItemsByUid[actor.uid] = store.savedItemsByUid[actor.uid] || {};
    store.savedItemsByUid[actor.uid][id] = record;
    saveStore(store);
    return res.json({ ok: true, item: record });
  });

  app.delete('/api/app/saved/:id', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'sav');
    if (store.savedItemsByUid[actor.uid]?.[id]) {
      delete store.savedItemsByUid[actor.uid][id];
      saveStore(store);
    }
    return res.json({ ok: true });
  });

  // Reviews
  app.get('/api/app/reviews', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const reviews = Object.values(store.reviews).filter(
      (r) => r.status === 'published' || r.userId === actor.uid,
    );
    return res.json({ ok: true, reviews });
  });

  app.post('/api/app/reviews', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const id = sanitizeFirestoreDocId(
      typeof body.id === 'string' && body.id ? body.id : makeServerId('rev'),
      'rev',
    );
    const clean = sanitizeReviewCreatePayload(
      id,
      {
        authorName: String(body.authorName ?? actor.displayName),
        targetType: (body.targetType as Review['targetType']) || 'hotel',
        targetTitle: String(body.targetTitle ?? ''),
        rating: Number(body.rating ?? 5),
        comment: String(body.comment ?? ''),
      },
      actor.uid,
    ) as unknown as Omit<Review, 'createdAt' | 'updatedAt'>;
    const nowIso = new Date().toISOString();
    const record: Review = {
      ...clean,
      id,
      userId: actor.uid,
      status: 'published',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.reviews[id] = record;
    saveStore(store);
    return res.status(201).json({ ok: true, id, review: record });
  });

  app.delete('/api/app/reviews/:id', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'rev');
    const existing = store.reviews[id];
    if (!existing) return res.json({ ok: true });
    if (actor.role !== 'admin' && existing.userId !== actor.uid) {
      return res.status(403).json({ error: 'Only the review author or admin may delete this review.' });
    }
    delete store.reviews[id];
    saveStore(store);
    return res.json({ ok: true });
  });

  // Bookings (strict per-UID account isolation)
  app.get('/api/app/bookings', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const bookings = filterBookingsForAccount(Object.values(store.bookings), actor.uid);
    return res.json({ ok: true, bookings });
  });

  app.post('/api/app/bookings', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const isDesk = actor.role === 'admin' || actor.role === 'manager' || actor.role === 'staff';
    const requestedOwnerUid =
      isDesk && typeof body.userId === 'string' && body.userId.trim()
        ? sanitizeFirestoreDocId(body.userId, 'usr')
        : actor.uid;

    const id = sanitizeFirestoreDocId(
      typeof body.id === 'string' && body.id ? body.id : makeServerId('bk'),
      'bk',
    );
    const sanitized = sanitizeBookingCreatePayload(
      id,
      body as unknown as Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>,
      requestedOwnerUid,
      { stripPassengerTicketNumbers: !isDesk },
    ) as unknown as Omit<Booking, 'createdAt' | 'updatedAt'>;
    const payingWithWallet =
      sanitized.paymentMethod === WALLET_PAYMENT_LABEL && !isDesk && requestedOwnerUid === actor.uid;

    const nowIso = new Date().toISOString();
    let walletTx: WalletTransaction | undefined;
    let updatedBalance: number | undefined;

    if (payingWithWallet) {
      const userProfile =
        store.users[actor.uid] ||
        buildUserProfileRecord({
          uid: actor.uid,
          email: actor.email,
          displayName: actor.displayName,
          role: actor.role ?? 'customer',
        });
      const currentBal = sanitizeWalletAmount(userProfile.walletBalance ?? 0);
      const amount = sanitizeWalletAmount(sanitized.totalAmount);
      if (amount <= 0) {
        return res.status(400).json({ error: 'Invalid booking total amount.' });
      }
      if (currentBal + 0.001 < amount) {
        return res.status(400).json({
          error: `Insufficient Main Balance. Available: $${currentBal.toFixed(2)}, Required: $${amount.toFixed(2)}.`,
        });
      }
      const nextBal = sanitizeWalletAmount(Math.max(0, currentBal - amount));
      const txId = makeServerId('wtx');
      const txPayload = sanitizeWalletTransactionPayload({
        id: txId,
        userId: actor.uid,
        userEmail: actor.email || userProfile.email,
        userName: userProfile.displayName,
        type: 'booking_payment',
        status: 'completed',
        amount,
        balanceBefore: currentBal,
        balanceAfter: nextBal,
        paymentMethod: WALLET_PAYMENT_LABEL,
        paymentRef: `WAL-${sanitized.bookingRef}`,
        bookingId: id,
        bookingRef: sanitized.bookingRef,
        note: `Booking paid from Main Balance (${sanitized.bookingRef})`,
        actorUid: actor.uid,
        actorEmail: actor.email,
      }) as unknown as Omit<WalletTransaction, 'createdAt' | 'updatedAt'>;
      walletTx = {
        ...txPayload,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      store.walletTransactions[txId] = walletTx;
      const earnedPts = Math.max(25, Math.round(amount / 4));
      const nextPts = Number(userProfile.loyaltyPoints ?? 120) + earnedPts;
      const nextTier =
        nextPts >= 5000 ? 'Platinum' : nextPts >= 2000 ? 'Gold' : nextPts >= 750 ? 'Silver' : 'Bronze';
      store.users[actor.uid] = {
        ...userProfile,
        walletBalance: nextBal,
        lastWalletTxId: txId,
        loyaltyPoints: nextPts,
        loyaltyTier: nextTier,
        updatedAt: nowIso,
      };
      updatedBalance = nextBal;
    }

    const created: Booking = {
      ...sanitized,
      id,
      userId: requestedOwnerUid,
      ...(payingWithWallet
        ? {
            status: 'confirmed',
            paymentStatus: 'paid',
            paymentVerificationStatus: 'confirmed',
            paymentMethod: WALLET_PAYMENT_LABEL,
            walletTxId: walletTx?.id,
          }
        : isDesk
          ? {
              status: VALID_BOOKING_STATUSES.has(body.status as Booking['status'])
                ? (body.status as Booking['status'])
                : sanitized.status,
              paymentStatus: VALID_PAYMENT_STATUSES.has(body.paymentStatus as Booking['paymentStatus'])
                ? (body.paymentStatus as Booking['paymentStatus'])
                : sanitized.paymentStatus,
              ...(sanitized.paymentVerificationStatus
                ? { paymentVerificationStatus: sanitized.paymentVerificationStatus }
                : sanitized.paymentStatus === 'paid'
                  ? { paymentVerificationStatus: 'confirmed' as const }
                  : sanitized.paymentTrxId || sanitized.paymentSlipDataUrl
                    ? { paymentVerificationStatus: 'processing' as const }
                    : {}),
            }
          : {
              status: 'pending',
              paymentStatus: 'unpaid',
              paymentVerificationStatus:
                sanitized.paymentTrxId || sanitized.paymentSlipDataUrl || sanitized.paymentVerificationStatus === 'processing'
                  ? 'processing'
                  : 'none',
              ...(sanitized.paymentTrxId || sanitized.paymentSlipDataUrl
                ? { paymentSubmittedAt: sanitized.paymentSubmittedAt || nowIso }
                : {}),
            }),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    store.bookings[id] = created;
    if (isDesk) {
      recordAudit(store, actor, 'create_booking', 'booking', id, `Created booking ${created.bookingRef}`);
    }
    saveStore(store);

    return res.status(201).json({
      ok: true,
      id,
      booking: created,
      ...(walletTx ? { walletTx, balanceAfter: updatedBalance } : {}),
    });
  });

  app.post('/api/app/bookings/:id/cancel', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'bk');
    const existing = store.bookings[id];
    if (!existing) return res.status(404).json({ error: 'Booking not found.' });
    if (existing.userId !== actor.uid) {
      return res.status(403).json({ error: 'Not authorized to cancel this booking.' });
    }
    if (existing.status !== 'pending' || existing.paymentStatus !== 'unpaid') {
      return res.status(400).json({ error: 'Only pending unpaid bookings can be self-cancelled.' });
    }
    const reason = clampStr((req.body as Record<string, unknown>)?.reason, 300) || 'Cancelled by traveler.';
    const updated: Booking = {
      ...existing,
      status: 'cancelled',
      notes: reason,
      updatedAt: new Date().toISOString(),
    };
    store.bookings[id] = updated;
    saveStore(store);
    return res.json({ ok: true, booking: updated });
  });

  app.post('/api/app/bookings/:id/payment-method', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'bk');
    const existing = store.bookings[id];
    if (!existing) return res.status(404).json({ error: 'Booking not found.' });
    if (existing.userId !== actor.uid) {
      return res.status(403).json({ error: 'Not authorized to update this booking.' });
    }
    if (existing.status !== 'pending' || existing.paymentStatus !== 'unpaid') {
      return res.status(400).json({ error: 'Payment proof can only be submitted on pending unpaid bookings.' });
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const cleanTrxId = clampStr(body.paymentTrxId, 120) || existing.paymentTrxId;
    const cleanSlipUrl = sanitizePaymentSlipDataUrl(
      typeof body.paymentSlipDataUrl === 'string' ? body.paymentSlipDataUrl : undefined,
    ) || existing.paymentSlipDataUrl;
    const cleanSlipName = clampStr(body.paymentSlipName, 120) || existing.paymentSlipName;
    const nowIso = new Date().toISOString();
    const hasProof = Boolean(cleanTrxId || cleanSlipUrl || body.paymentVerificationStatus === 'processing');
    const updated: Booking = {
      ...existing,
      paymentMethod: clampStr(body.paymentMethod, 120) || existing.paymentMethod,
      ...(cleanTrxId ? { paymentTrxId: cleanTrxId } : {}),
      ...(cleanSlipUrl ? { paymentSlipDataUrl: cleanSlipUrl } : {}),
      ...(cleanSlipName ? { paymentSlipName: cleanSlipName } : {}),
      paymentVerificationStatus: hasProof ? 'processing' : existing.paymentVerificationStatus || 'none',
      paymentSubmittedAt: hasProof ? clampStr(body.paymentSubmittedAt, 40) || nowIso : existing.paymentSubmittedAt,
      status: 'pending',
      paymentStatus: 'unpaid',
      notes: clampStr(body.notes, 500) || existing.notes,
      updatedAt: nowIso,
    };
    store.bookings[id] = updated;
    saveStore(store);
    return res.json({ ok: true, booking: updated });
  });

  app.post('/api/app/bookings/:id/pay-wallet', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'bk');
    const existing = store.bookings[id];
    if (!existing) return res.status(404).json({ error: 'Booking not found.' });
    if (existing.userId !== actor.uid) {
      return res.status(403).json({ error: 'Only the booking owner can settle this booking from wallet.' });
    }
    if (existing.paymentStatus === 'paid') {
      return res.status(400).json({ error: 'This booking has already been paid.' });
    }
    const userProfile =
      store.users[actor.uid] ||
      buildUserProfileRecord({
        uid: actor.uid,
        email: actor.email,
        displayName: actor.displayName,
        role: actor.role ?? 'customer',
      });
    const currentBal = sanitizeWalletAmount(userProfile.walletBalance ?? 0);
    const amount = sanitizeWalletAmount(existing.totalAmount);
    if (amount <= 0) return res.status(400).json({ error: 'Booking total must be greater than $0.' });
    if (currentBal + 0.001 < amount) {
      return res.status(400).json({
        error: `Insufficient Main Balance. Available: $${currentBal.toFixed(2)}, Required: $${amount.toFixed(2)}.`,
      });
    }

    const nowIso = new Date().toISOString();
    const nextBal = sanitizeWalletAmount(Math.max(0, currentBal - amount));
    const txId = makeServerId('wtx');
    const txPayload = sanitizeWalletTransactionPayload({
      id: txId,
      userId: actor.uid,
      userEmail: actor.email || userProfile.email,
      userName: userProfile.displayName,
      type: 'booking_payment',
      status: 'completed',
      amount,
      balanceBefore: currentBal,
      balanceAfter: nextBal,
      paymentMethod: WALLET_PAYMENT_LABEL,
      paymentRef: `WAL-${existing.bookingRef}`,
      bookingId: existing.id,
      bookingRef: existing.bookingRef,
      note: clampStr((req.body as Record<string, unknown>)?.note, 300) || `Settled booking ${existing.bookingRef}`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    }) as unknown as Omit<WalletTransaction, 'createdAt' | 'updatedAt'>;
    const walletTx: WalletTransaction = { ...txPayload, createdAt: nowIso, updatedAt: nowIso };
    store.walletTransactions[txId] = walletTx;

    const earnedPts = Math.max(25, Math.round(amount / 4));
    const nextPts = Number(userProfile.loyaltyPoints ?? 120) + earnedPts;
    const nextTier =
      nextPts >= 5000 ? 'Platinum' : nextPts >= 2000 ? 'Gold' : nextPts >= 750 ? 'Silver' : 'Bronze';
    store.users[actor.uid] = {
      ...userProfile,
      walletBalance: nextBal,
      lastWalletTxId: txId,
      loyaltyPoints: nextPts,
      loyaltyTier: nextTier,
      updatedAt: nowIso,
    };

    const updatedBooking: Booking = {
      ...existing,
      status: 'confirmed',
      paymentStatus: 'paid',
      paymentMethod: WALLET_PAYMENT_LABEL,
      walletTxId: txId,
      notes:
        clampStr(
          [existing.notes || '', `Paid from Main Balance (Wallet Tx: ${txId})`].filter(Boolean).join(' · '),
          500,
        ) || existing.notes,
      updatedAt: nowIso,
    };
    store.bookings[id] = updatedBooking;
    saveStore(store);

    return res.json({
      ok: true,
      tx: walletTx,
      booking: updatedBooking,
      balanceAfter: nextBal,
    });
  });

  app.post('/api/app/bookings/:id/ticket-service', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'bk');
    const existing = store.bookings[id];
    if (!existing) return res.status(404).json({ error: 'Booking not found.' });
    if (existing.userId !== actor.uid) {
      return res.status(403).json({ error: 'Only the booking owner may request ticket services.' });
    }
    if (!canRequestTicketService(existing)) {
      return res.status(400).json({ error: 'This booking is not eligible for ticket service requests yet.' });
    }
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const serviceType = String(body.serviceType ?? '') as Booking['ticketServiceType'];
    if (serviceType !== 'void' && serviceType !== 'refund' && serviceType !== 'reissue') {
      return res.status(400).json({ error: 'Invalid ticket service type.' });
    }
    const reason = clampStr(body.reason, 300);
    if (reason.length < 3) {
      return res.status(400).json({ error: 'Please include a brief reason for your request.' });
    }
    const nowIso = new Date().toISOString();
    const updated: Booking = {
      ...existing,
      ticketServiceType: serviceType,
      ticketServiceStatus: 'requested',
      ticketServiceReason: reason,
      ...(body.reissueDate ? { ticketServiceReissueDate: clampStr(body.reissueDate, 32) } : {}),
      ...(body.reissueReturnDate
        ? { ticketServiceReissueReturnDate: clampStr(body.reissueReturnDate, 32) }
        : {}),
      ticketServiceRequestedAt: nowIso.slice(0, 40),
      ticketServiceUpdatedAt: nowIso.slice(0, 40),
      notes: clampStr(
        [existing.notes || '', `[${serviceType.toUpperCase()} REQUESTED] ${reason}`].filter(Boolean).join(' · '),
        500,
      ),
      updatedAt: nowIso,
    };
    store.bookings[id] = updated;
    saveStore(store);
    return res.json({ ok: true, booking: updated });
  });

  // Wallet Endpoints (strict per-UID account isolation)
  app.get('/api/app/wallet-transactions', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const transactions = filterWalletTransactionsForAccount(
      Object.values(store.walletTransactions),
      actor.uid,
    );
    return res.json({ ok: true, transactions });
  });

  app.post('/api/app/wallet-transactions/deposit', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const amount = sanitizeWalletAmount(body.amountUsd, 1, 500000);
    if (amount < 1) {
      return res.status(400).json({ error: 'Deposit amount must be at least $1 USD.' });
    }
    const rawTrxId = clampStr(body.paymentTrxId ?? body.paymentRef, 120);
    if (rawTrxId.length < 4) {
      return res.status(400).json({ error: 'Please enter a valid Transaction / TrxID reference (min 4 characters).' });
    }
    const rawSlipUrl = typeof body.paymentSlipDataUrl === 'string' ? body.paymentSlipDataUrl : '';
    const cleanSlipUrl = sanitizePaymentSlipDataUrl(rawSlipUrl);
    if (rawSlipUrl.trim() && !cleanSlipUrl) {
      return res.status(400).json({ error: 'Uploaded payment slip format or size is invalid.' });
    }
    const cleanSlipName = clampStr(body.paymentSlipName, 120);

    const userProfile =
      store.users[actor.uid] ||
      buildUserProfileRecord({
        uid: actor.uid,
        email: actor.email,
        displayName: actor.displayName,
        role: actor.role ?? 'customer',
      });
    const balanceBefore = sanitizeWalletAmount(userProfile.walletBalance ?? 0);
    // Deposits stay in pending verification until Admin or Operations Manager confirms TrxID & slip.
    const balanceAfter = balanceBefore;
    const txId = makeServerId('wtx');
    const nowIso = new Date().toISOString();

    const txPayload = sanitizeWalletTransactionPayload({
      id: txId,
      userId: actor.uid,
      userEmail: actor.email || userProfile.email,
      userName: userProfile.displayName,
      type: 'deposit',
      status: 'pending',
      amount,
      displayCurrency: clampStr(body.displayCurrency, 8) || 'USD',
      displayAmount: Number(body.displayAmount) > 0 ? Number(body.displayAmount) : amount,
      balanceBefore,
      balanceAfter,
      paymentMethod: clampStr(body.paymentMethod, 120) || 'Gateway Top-Up',
      paymentRef: clampStr(body.paymentRef, 120) || rawTrxId,
      paymentTrxId: rawTrxId,
      ...(cleanSlipUrl ? { paymentSlipDataUrl: cleanSlipUrl } : {}),
      ...(cleanSlipName ? { paymentSlipName: cleanSlipName } : {}),
      note:
        clampStr(body.note, 300) ||
        `Pending verification for advance deposit via ${clampStr(body.paymentMethod, 40) || 'Gateway'} (TrxID: ${rawTrxId})`,
      actorUid: actor.uid,
      actorEmail: actor.email,
    }) as unknown as Omit<WalletTransaction, 'createdAt' | 'updatedAt'>;
    const tx: WalletTransaction = { ...txPayload, createdAt: nowIso, updatedAt: nowIso };
    store.walletTransactions[txId] = tx;
    if (!store.users[actor.uid]) {
      store.users[actor.uid] = { ...userProfile, updatedAt: nowIso };
    }
    saveStore(store);

    return res.status(201).json({
      ok: true,
      tx,
      balanceAfter: balanceBefore,
      pendingVerification: true,
    });
  });

  // Mirror Firestore documents created/updated by Google-authenticated users into Neon PostgreSQL
  app.post('/api/app/sync/firebase-mirror', requireSignedIn, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const entityType = String(body.entityType ?? '');
    const op = String(body.op ?? 'upsert');
    const record = body.record && typeof body.record === 'object' ? (body.record as Record<string, unknown>) : null;
    const docId = typeof body.id === 'string' ? sanitizeFirestoreDocId(body.id, 'doc', 200) : '';
    const isDesk = actor.role === 'admin' || actor.role === 'manager' || actor.role === 'staff';
    const isAdmin = actor.role === 'admin';

    if (entityType === 'user' && record) {
      const uid = sanitizeFirestoreDocId(String(record.uid ?? docId), 'usr');
      if (uid !== actor.uid && !isAdmin) {
        return res.status(403).json({ error: 'Cannot mirror another user profile.' });
      }
      const existing = store.users[uid];
      const next = { ...(existing || {}), ...(record as Partial<UserProfile>), uid } as UserProfile;
      if (!isAdmin && existing?.roleLockedByAdmin && existing.role !== 'admin') {
        next.role = existing.role;
        next.roleLockedByAdmin = true;
      }
      store.users[uid] = next;
      saveStore(store);
      return res.json({ ok: true });
    }

    if (entityType === 'booking') {
      if (op === 'delete' && docId) {
        if (!isAdmin) return res.status(403).json({ error: 'Admin required to delete booking.' });
        delete store.bookings[docId];
        saveStore(store);
        return res.json({ ok: true });
      }
      if (record) {
        const id = sanitizeFirestoreDocId(String(record.id ?? docId), 'bk');
        const ownerUid = String(record.userId ?? '');
        if (!isDesk && ownerUid !== actor.uid) {
          return res.status(403).json({ error: 'Cannot mirror another user booking.' });
        }
        store.bookings[id] = { ...(store.bookings[id] || {}), ...(record as unknown as Booking), id };
        saveStore(store);
        return res.json({ ok: true });
      }
    }

    if (entityType === 'wallet_transaction' && record) {
      const id = sanitizeFirestoreDocId(String(record.id ?? docId), 'wtx');
      const ownerUid = String(record.userId ?? '');
      if (!isDesk && ownerUid !== actor.uid) {
        return res.status(403).json({ error: 'Cannot mirror another user wallet transaction.' });
      }
      store.walletTransactions[id] = record as unknown as WalletTransaction;
      saveStore(store);
      return res.json({ ok: true });
    }

    if (entityType === 'traveler') {
      const targetUid = sanitizeFirestoreDocId(String(body.uid ?? actor.uid), 'usr');
      if (targetUid !== actor.uid && !isDesk) {
        return res.status(403).json({ error: 'Not authorized to mirror travelers.' });
      }
      if (op === 'delete' && docId) {
        if (store.travelersByUid[targetUid]?.[docId]) {
          delete store.travelersByUid[targetUid][docId];
          saveStore(store);
        }
        return res.json({ ok: true });
      }
      if (record) {
        const id = sanitizeFirestoreDocId(String(record.id ?? docId), 'trv');
        store.travelersByUid[targetUid] = store.travelersByUid[targetUid] || {};
        store.travelersByUid[targetUid][id] = record as unknown as SavedTraveler;
        saveStore(store);
        return res.json({ ok: true });
      }
    }

    if (entityType === 'saved_item') {
      const targetUid = sanitizeFirestoreDocId(String(body.uid ?? actor.uid), 'usr');
      if (targetUid !== actor.uid) return res.status(403).json({ error: 'Not authorized.' });
      if (op === 'delete' && docId) {
        if (store.savedItemsByUid[targetUid]?.[docId]) {
          delete store.savedItemsByUid[targetUid][docId];
          saveStore(store);
        }
        return res.json({ ok: true });
      }
      if (record) {
        const id = sanitizeFirestoreDocId(String(record.id ?? docId), 'sav');
        store.savedItemsByUid[targetUid] = store.savedItemsByUid[targetUid] || {};
        store.savedItemsByUid[targetUid][id] = record as unknown as SavedItem;
        saveStore(store);
        return res.json({ ok: true });
      }
    }

    if (entityType === 'inquiry') {
      if (op === 'delete' && docId) {
        if (!isAdmin) return res.status(403).json({ error: 'Admin required.' });
        delete store.inquiries[docId];
        saveStore(store);
        return res.json({ ok: true });
      }
      if (record) {
        const id = sanitizeFirestoreDocId(String(record.id ?? docId), 'inq');
        const ownerUid = String(record.userId ?? '');
        if (!isDesk && ownerUid !== actor.uid) return res.status(403).json({ error: 'Not authorized.' });
        store.inquiries[id] = record as unknown as Inquiry;
        saveStore(store);
        return res.json({ ok: true });
      }
    }

    if (entityType === 'review') {
      if (op === 'delete' && docId) {
        const existing = store.reviews[docId];
        if (!isAdmin && existing?.userId !== actor.uid) return res.status(403).json({ error: 'Not authorized.' });
        delete store.reviews[docId];
        saveStore(store);
        return res.json({ ok: true });
      }
      if (record) {
        const id = sanitizeFirestoreDocId(String(record.id ?? docId), 'rev');
        const ownerUid = String(record.userId ?? '');
        if (!isDesk && ownerUid !== actor.uid) return res.status(403).json({ error: 'Not authorized.' });
        store.reviews[id] = record as unknown as Review;
        saveStore(store);
        return res.json({ ok: true });
      }
    }

    if (isDesk) {
      if (entityType === 'package') {
        if (op === 'delete' && docId) {
          delete store.packages[docId];
        } else if (record) {
          const id = sanitizeFirestoreDocId(String(record.id ?? docId), 'pkg');
          store.packages[id] = record as unknown as TravelPackage;
        }
        saveStore(store);
        return res.json({ ok: true });
      }
      if (entityType === 'promotion') {
        if (op === 'delete' && docId) {
          delete store.promotions[docId];
        } else if (record) {
          const id = sanitizeFirestoreDocId(String(record.id ?? docId), 'prm');
          store.promotions[id] = record as unknown as Promotion;
        }
        saveStore(store);
        return res.json({ ok: true });
      }
      if (entityType === 'manual_flight') {
        if (op === 'delete' && docId) {
          delete store.manualFlights[docId];
        } else if (record) {
          const id = sanitizeFirestoreDocId(String(record.id ?? docId), 'flt');
          store.manualFlights[id] = record as unknown as ManualFlight;
        }
        saveStore(store);
        return res.json({ ok: true });
      }
      if (entityType === 'visa_country') {
        if (op === 'delete' && docId) {
          delete store.visaCountries[docId];
        } else if (record) {
          const id = sanitizeFirestoreDocId(String(record.id ?? docId), 'vis');
          store.visaCountries[id] = record as unknown as VisaCountry;
        }
        saveStore(store);
        return res.json({ ok: true });
      }
    }

    if (isAdmin) {
      if (entityType === 'settings' && record) {
        store.settings = record as unknown as BusinessSettings;
        saveStore(store);
        return res.json({ ok: true });
      }
      if (entityType === 'staff_invite') {
        if (op === 'delete' && body.id) {
          delete store.staffInvites[normalizeEmail(body.id)];
        } else if (record) {
          const key = normalizeEmail(record.email ?? record.id);
          if (key) store.staffInvites[key] = record as unknown as StaffInvite;
        }
        saveStore(store);
        return res.json({ ok: true });
      }
      if (entityType === 'audit_log' && record) {
        const log = record as unknown as AuditLog;
        if (!store.auditLogs.some((l) => l.id === log.id)) {
          store.auditLogs = [log, ...store.auditLogs].slice(0, 250);
          saveStore(store);
        }
        return res.json({ ok: true });
      }
    }

    return res.json({ ok: true });
  });

  // --- Desk Endpoints (Staff, Manager, Admin) ---
  app.get('/api/app/desk/snapshot', requireDesk, (_req: Request, res: Response) => {
    const store = loadStoreFromDisk();
    return res.json({
      ok: true,
      bookings: Object.values(store.bookings).sort((a, b) =>
        String(b.createdAt).localeCompare(String(a.createdAt)),
      ),
      inquiries: Object.values(store.inquiries).sort((a, b) =>
        String(b.createdAt).localeCompare(String(a.createdAt)),
      ),
      walletTransactions: Object.values(store.walletTransactions).sort((a, b) =>
        String(b.createdAt).localeCompare(String(a.createdAt)),
      ),
      users: Object.values(store.users).sort((a, b) =>
        String(b.createdAt).localeCompare(String(a.createdAt)),
      ),
      reviews: Object.values(store.reviews).sort((a, b) =>
        String(b.createdAt).localeCompare(String(a.createdAt)),
      ),
    });
  });

  app.get('/api/app/desk/find-user', requireDesk, (req: Request, res: Response) => {
    const cleanEmail = normalizeEmail(req.query.email);
    if (!cleanEmail) return res.json({ ok: true, uid: null });
    const store = loadStoreFromDisk();
    const matched = Object.values(store.users).find((u) => normalizeEmail(u.email) === cleanEmail);
    return res.json({ ok: true, uid: matched?.uid ?? null });
  });

  app.post('/api/app/desk/bookings/:id', requireDesk, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'bk');
    const existing = store.bookings[id];
    if (!existing) return res.status(404).json({ error: 'Booking not found.' });

    const updates = (req.body && typeof req.body === 'object' ? req.body : {}) as Partial<Booking>;
    const isManagerOrAdmin = actor.role === 'admin' || actor.role === 'manager';

    if (updates.paymentStatus === 'refunded' && existing.paymentStatus !== 'refunded') {
      if (!isManagerOrAdmin) {
        return res.status(403).json({ error: 'Operations Manager or Super Admin clearance is required to refund.' });
      }
      const nextPreview = { ...existing, ...updates };
      if (!canAdminRefundBooking(nextPreview)) {
        return res.status(400).json({ error: 'Booking must be Paid with issued Ticket Number and PNR before refund.' });
      }
    }

    const next: Booking = { ...existing, updatedAt: new Date().toISOString() };
    if (updates.status !== undefined && VALID_BOOKING_STATUSES.has(updates.status)) {
      next.status = updates.status;
    }
    if (updates.paymentStatus !== undefined && VALID_PAYMENT_STATUSES.has(updates.paymentStatus)) {
      next.paymentStatus = updates.paymentStatus;
    }
    if (updates.ticketDeliveryStatus !== undefined && VALID_TICKET_DELIVERY_STATUSES.has(updates.ticketDeliveryStatus)) {
      next.ticketDeliveryStatus = updates.ticketDeliveryStatus;
    }
    if (updates.ticketServiceType !== undefined && VALID_TICKET_SERVICE_TYPES.has(updates.ticketServiceType)) {
      next.ticketServiceType = updates.ticketServiceType;
    }
    if (updates.ticketServiceStatus !== undefined && VALID_TICKET_SERVICE_STATUSES.has(updates.ticketServiceStatus)) {
      next.ticketServiceStatus = updates.ticketServiceStatus;
    }
    if (Array.isArray(updates.passengers)) {
      const cleanPax = sanitizeBookingPassengers(updates.passengers);
      next.passengers = cleanPax;
      if (cleanPax.length > 0 && cleanPax.length > (next.travelersCount || 1)) {
        next.travelersCount = Math.min(20, cleanPax.length);
      }
      if (updates.ticketNumber === undefined && cleanPax.some((p) => p.ticketNumber)) {
        next.ticketNumber = formatCombinedPassengerTickets(cleanPax, next.ticketNumber, 400);
      }
    }
    if (updates.externalRef !== undefined) next.externalRef = clampStr(updates.externalRef, 120);
    if (updates.reservationPnr !== undefined) next.reservationPnr = clampStr(updates.reservationPnr, 40).toUpperCase();
    if (updates.airlinePnr !== undefined) next.airlinePnr = clampStr(updates.airlinePnr, 40).toUpperCase();
    if (updates.ticketNumber !== undefined) {
      next.ticketNumber = formatCombinedPassengerTickets(next.passengers, clampStr(updates.ticketNumber, 400), 400);
    }
    if (updates.airlineManageUrl !== undefined) next.airlineManageUrl = clampStr(updates.airlineManageUrl, 500);
    if (updates.airlineTicketUrl !== undefined) next.airlineTicketUrl = clampStr(updates.airlineTicketUrl, 500);
    if (updates.ticketDeliveredAt !== undefined) next.ticketDeliveredAt = clampStr(updates.ticketDeliveredAt, 40);
    if (updates.ticketServiceReason !== undefined) next.ticketServiceReason = clampStr(updates.ticketServiceReason, 300);
    if (updates.ticketServiceReissueDate !== undefined) {
      next.ticketServiceReissueDate = clampStr(updates.ticketServiceReissueDate, 32);
    }
    if (updates.ticketServiceReissueReturnDate !== undefined) {
      next.ticketServiceReissueReturnDate = clampStr(updates.ticketServiceReissueReturnDate, 32);
    }
    if (updates.ticketServiceFee !== undefined) {
      next.ticketServiceFee = Math.max(0, Number(updates.ticketServiceFee) || 0);
    }
    if (updates.ticketServiceDeskNote !== undefined) {
      next.ticketServiceDeskNote = clampStr(updates.ticketServiceDeskNote, 400);
    }
    if (updates.ticketServiceRequestedAt !== undefined) {
      next.ticketServiceRequestedAt = clampStr(updates.ticketServiceRequestedAt, 40);
    }
    if (updates.ticketServiceUpdatedAt !== undefined) {
      next.ticketServiceUpdatedAt = clampStr(updates.ticketServiceUpdatedAt, 40);
    }
    if (updates.checkInDate !== undefined) next.checkInDate = clampStr(updates.checkInDate, 32);
    if (updates.checkOutDate !== undefined) next.checkOutDate = clampStr(updates.checkOutDate, 32);
    if (updates.paymentMethod !== undefined) next.paymentMethod = clampStr(updates.paymentMethod, 120);
    if (
      updates.paymentVerificationStatus !== undefined &&
      VALID_PAYMENT_VERIFICATION_STATUSES.has(updates.paymentVerificationStatus)
    ) {
      next.paymentVerificationStatus = updates.paymentVerificationStatus;
    }
    if (updates.paymentVerificationNote !== undefined) {
      next.paymentVerificationNote = clampStr(updates.paymentVerificationNote, 300);
    }
    if (updates.paymentVerifiedAt !== undefined) {
      next.paymentVerifiedAt = clampStr(updates.paymentVerifiedAt, 40);
    }
    if (updates.paymentVerifiedByUid !== undefined) {
      next.paymentVerifiedByUid = sanitizeFirestoreDocId(updates.paymentVerifiedByUid, 'usr', 128);
    }
    if (updates.paymentVerifiedByEmail !== undefined) {
      next.paymentVerifiedByEmail = clampStr(updates.paymentVerifiedByEmail, 200);
    }
    if (updates.notes !== undefined) next.notes = clampStr(updates.notes, 500);

    if (isManagerOrAdmin) {
      if (updates.baseAmount !== undefined) next.baseAmount = Math.max(0, Number(updates.baseAmount) || 0);
      if (updates.markupAmount !== undefined) next.markupAmount = Math.max(0, Number(updates.markupAmount) || 0);
      if (updates.taxAmount !== undefined) next.taxAmount = Math.max(0, Number(updates.taxAmount) || 0);
      if (updates.discountAmount !== undefined) next.discountAmount = Math.max(0, Number(updates.discountAmount) || 0);
      if (updates.totalAmount !== undefined) next.totalAmount = Math.max(0, Number(updates.totalAmount) || 0);
      if (updates.itineraryMeta !== undefined) next.itineraryMeta = clampStr(updates.itineraryMeta, 2400);
    }

    store.bookings[id] = next;
    recordAudit(
      store,
      actor,
      'update_booking',
      'booking',
      id,
      `Updated booking ${existing.bookingRef} (${next.status}, ${next.paymentStatus})`,
    );
    saveStore(store);
    return res.json({ ok: true, booking: next });
  });

  app.post('/api/app/desk/bookings/:id/verify-payment', requireDesk, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    if (!canDeskConfirmBookingPayment(actor.role)) {
      return res.status(403).json({ error: 'Desk clearance required to verify booking payment proofs.' });
    }
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'bk');
    const existing = store.bookings[id];
    if (!existing) return res.status(404).json({ error: 'Booking not found.' });

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const decision = body.decision === 'reject' ? 'reject' : 'confirm';
    const note = clampStr(body.note, 300);
    const nowIso = new Date().toISOString();

    if (decision === 'confirm') {
      if (existing.paymentStatus === 'refunded' || existing.status === 'cancelled') {
        return res.status(400).json({ error: 'Cancelled or refunded bookings cannot be payment-confirmed.' });
      }
      const confirmNote =
        note || `Payment proof verified by ${actor.email || actor.role}${existing.paymentTrxId ? ` (TrxID: ${existing.paymentTrxId})` : ''}`;
      const mergedNotes = clampStr(
        [existing.notes || '', `[PAYMENT CONFIRMED] ${confirmNote}`].filter(Boolean).join(' · '),
        500,
      );
      const updatedBooking: Booking = {
        ...existing,
        status: existing.status === 'pending' ? 'confirmed' : existing.status,
        paymentStatus: 'paid',
        paymentVerificationStatus: 'confirmed',
        paymentVerifiedAt: nowIso,
        paymentVerifiedByUid: actor.uid,
        paymentVerifiedByEmail: actor.email,
        paymentVerificationNote: confirmNote,
        notes: mergedNotes,
        updatedAt: nowIso,
      };
      store.bookings[id] = updatedBooking;
      recordAudit(
        store,
        actor,
        'confirm_booking_payment',
        'booking',
        id,
        `Confirmed payment proof for ${existing.bookingRef}${existing.paymentTrxId ? ` (TrxID ${existing.paymentTrxId})` : ''}`,
      );
      saveStore(store);
      return res.json({ ok: true, booking: updatedBooking });
    }

    const rejectNote = note || `Payment proof rejected by ${actor.email || actor.role}. Please resubmit valid TrxID/slip.`;
    const mergedNotes = clampStr(
      [existing.notes || '', `[PAYMENT PROOF REJECTED] ${rejectNote}`].filter(Boolean).join(' · '),
      500,
    );
    const updatedBooking: Booking = {
      ...existing,
      paymentStatus: 'unpaid',
      paymentVerificationStatus: 'rejected',
      paymentVerifiedAt: nowIso,
      paymentVerifiedByUid: actor.uid,
      paymentVerifiedByEmail: actor.email,
      paymentVerificationNote: rejectNote,
      notes: mergedNotes,
      updatedAt: nowIso,
    };
    store.bookings[id] = updatedBooking;
    recordAudit(
      store,
      actor,
      'reject_booking_payment',
      'booking',
      id,
      `Rejected payment proof for ${existing.bookingRef}: ${rejectNote}`,
    );
    saveStore(store);
    return res.json({ ok: true, booking: updatedBooking });
  });

  app.post('/api/app/desk/wallet-transactions/:id/review', requireDesk, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    if (!canDeskConfirmDeposit(actor.role)) {
      return res.status(403).json({
        error: 'Only Super Admin or Operations Manager can confirm or reject Advance Deposits.',
      });
    }
    const store = loadStoreFromDisk();
    const rawId = sanitizeFirestoreDocId(req.params.id, 'wtx');
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;

    let resolvedId = rawId;
    let existing = store.walletTransactions[resolvedId];
    if (!existing) {
      const lowerTarget = rawId.toLowerCase();
      const matchedKey = Object.keys(store.walletTransactions).find(
        (key) => key.toLowerCase() === lowerTarget,
      );
      if (matchedKey) {
        resolvedId = matchedKey;
        existing = store.walletTransactions[matchedKey];
      }
    }

    let reconciledFromFallback = false;
    if (!existing && body.fallbackTx && typeof body.fallbackTx === 'object') {
      const fb = body.fallbackTx as Record<string, unknown>;
      const fbType = String(fb.type ?? '');
      const fbStatus = String(fb.status ?? '');
      const fbAmount = sanitizeWalletAmount(fb.amount, 0, 500000);
      const fbUserId = sanitizeFirestoreDocId(String(fb.userId ?? ''), 'usr', 128);
      if (fbType === 'deposit' && fbStatus === 'pending' && fbAmount >= 0.01 && fbUserId) {
        const fbRawSlip = typeof fb.paymentSlipDataUrl === 'string' ? fb.paymentSlipDataUrl : '';
        const fbCleanSlip = sanitizePaymentSlipDataUrl(fbRawSlip);
        const nowIsoFb = new Date().toISOString();
        const fbUser = store.users[fbUserId];
        const fbUserEmail = clampStr(
          String(fb.userEmail ?? fbUser?.email ?? `${fbUserId}@malihatravels.com`),
          200,
        );
        const fbUserName = clampStr(
          String(fb.userName ?? fbUser?.displayName ?? fbUserEmail),
          100,
        );
        const fbBalanceBefore = sanitizeWalletAmount(
          fbUser?.walletBalance ?? fb.balanceBefore ?? 0,
        );
        const fbTxId = rawId;
        const fbPayload = sanitizeWalletTransactionPayload({
          id: fbTxId,
          userId: fbUserId,
          userEmail: fbUserEmail,
          userName: fbUserName,
          type: 'deposit',
          status: 'pending',
          amount: fbAmount,
          displayCurrency: clampStr(fb.displayCurrency, 8) || 'USD',
          displayAmount: Number(fb.displayAmount) > 0 ? Number(fb.displayAmount) : fbAmount,
          balanceBefore: fbBalanceBefore,
          balanceAfter: fbBalanceBefore,
          paymentMethod: clampStr(fb.paymentMethod, 120) || 'Gateway Top-Up',
          paymentRef: clampStr(fb.paymentRef ?? fb.paymentTrxId, 120),
          paymentTrxId: clampStr(fb.paymentTrxId ?? fb.paymentRef, 120),
          ...(fbCleanSlip ? { paymentSlipDataUrl: fbCleanSlip } : {}),
          ...(fb.paymentSlipName ? { paymentSlipName: clampStr(fb.paymentSlipName, 120) } : {}),
          note: clampStr(
            [clampStr(fb.note, 220), '[RECONCILED FROM DESK QUEUE]'].filter(Boolean).join(' · '),
            300,
          ),
          actorUid: clampStr(fb.actorUid, 128) || actor.uid,
          actorEmail: clampStr(fb.actorEmail, 200) || actor.email,
        }) as unknown as Omit<WalletTransaction, 'createdAt' | 'updatedAt'>;
        const createdAtStr =
          typeof fb.createdAt === 'string' && !Number.isNaN(Date.parse(fb.createdAt))
            ? fb.createdAt
            : nowIsoFb;
        resolvedId = fbTxId;
        existing = { ...fbPayload, createdAt: createdAtStr, updatedAt: nowIsoFb };
        store.walletTransactions[resolvedId] = existing;
        reconciledFromFallback = true;
      }
    }

    if (!existing) return res.status(404).json({ error: 'Wallet transaction not found.' });
    if (existing.type !== 'deposit') {
      return res.status(400).json({ error: 'Only deposit transactions can be reviewed through this endpoint.' });
    }
    if (existing.status !== 'pending') {
      return res.status(400).json({ error: `Deposit is already marked as ${existing.status}.` });
    }

    const id = resolvedId;
    const decision = body.decision === 'reject' ? 'reject' : 'confirm';
    const note = clampStr(body.note, 300);
    const nowIso = new Date().toISOString();

    const targetUser =
      store.users[existing.userId] ||
      buildUserProfileRecord({
        uid: existing.userId,
        email: existing.userEmail,
        displayName: existing.userName || existing.userEmail,
        role: 'customer',
      });
    const reconciledSuffix = reconciledFromFallback ? ' (reconciled from local/cached queue)' : '';

    if (decision === 'reject') {
      const currentBal = sanitizeWalletAmount(targetUser.walletBalance ?? 0);
      const rejectNote = note || `Deposit rejected by ${actor.email || actor.role}.`;
      const updatedTx: WalletTransaction = {
        ...existing,
        status: 'rejected',
        balanceBefore: currentBal,
        balanceAfter: currentBal,
        reviewedByUid: actor.uid,
        reviewedByEmail: actor.email,
        reviewedAt: nowIso,
        reviewNote: rejectNote,
        note: clampStr([existing.note || '', `[REJECTED] ${rejectNote}`].filter(Boolean).join(' · '), 300),
        updatedAt: nowIso,
      };
      store.walletTransactions[id] = updatedTx;
      recordAudit(
        store,
        actor,
        'reject_deposit',
        'wallet_transaction',
        id,
        `Rejected deposit $${existing.amount.toFixed(2)} for ${existing.userEmail}: ${rejectNote}${reconciledSuffix}`,
      );
      saveStore(store);
      return res.json({ ok: true, tx: updatedTx, balanceAfter: currentBal });
    }

    const balanceBefore = sanitizeWalletAmount(targetUser.walletBalance ?? 0);
    const balanceAfter = sanitizeWalletAmount(balanceBefore + existing.amount);
    const confirmNote = note || `Deposit confirmed & credited by ${actor.email || actor.role}.`;
    const updatedTx: WalletTransaction = {
      ...existing,
      status: 'completed',
      balanceBefore,
      balanceAfter,
      reviewedByUid: actor.uid,
      reviewedByEmail: actor.email,
      reviewedAt: nowIso,
      reviewNote: confirmNote,
      note: clampStr([existing.note || '', `[CONFIRMED] ${confirmNote}`].filter(Boolean).join(' · '), 300),
      updatedAt: nowIso,
    };
    store.walletTransactions[id] = updatedTx;
    store.users[existing.userId] = {
      ...targetUser,
      walletBalance: balanceAfter,
      lastWalletTxId: id,
      updatedAt: nowIso,
    };
    recordAudit(
      store,
      actor,
      'confirm_deposit',
      'wallet_transaction',
      id,
      `Confirmed deposit +$${existing.amount.toFixed(2)} for ${existing.userEmail} (New balance: $${balanceAfter.toFixed(2)})${reconciledSuffix}`,
    );
    saveStore(store);
    return res.json({ ok: true, tx: updatedTx, balanceAfter });
  });

  app.post('/api/app/desk/bookings/:id/auto-refund', requireDesk, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    if (actor.role !== 'admin' && actor.role !== 'manager') {
      return res.status(403).json({ error: 'Manager or Super Admin clearance required for refunds.' });
    }
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'bk');
    const booking = store.bookings[id];
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const cancellationFeeUsd = sanitizeWalletAmount(body.cancellationFeeUsd ?? 0);
    const refundAmountUsd = computeNetRefundUsd(booking, cancellationFeeUsd);
    if (refundAmountUsd <= 0) {
      return res.status(400).json({ error: 'Net refund amount must be greater than $0 after fee deduction.' });
    }

    const customer = store.users[booking.userId];
    if (!customer) {
      return res.status(404).json({ error: 'Customer account not found for wallet credit.' });
    }
    const balanceBefore = sanitizeWalletAmount(customer.walletBalance ?? 0);
    const balanceAfter = sanitizeWalletAmount(balanceBefore + refundAmountUsd);
    const txId = makeServerId('wtx');
    const nowIso = new Date().toISOString();

    const tx: WalletTransaction = {
      ...(sanitizeWalletTransactionPayload({
        id: txId,
        userId: customer.uid,
        userEmail: customer.email,
        userName: customer.displayName,
        type: 'refund_credit',
        status: 'completed',
        amount: refundAmountUsd,
        balanceBefore,
        balanceAfter,
        paymentMethod: 'Auto-Refund to Main Balance',
        paymentRef: `RFD-${booking.bookingRef}`,
        bookingId: booking.id,
        bookingRef: booking.bookingRef,
        note:
          clampStr(body.deskNote, 300) ||
          `Refund credited for ${booking.bookingRef} (Fee $${cancellationFeeUsd.toFixed(2)})`,
        actorUid: actor.uid,
        actorEmail: actor.email,
      }) as unknown as Omit<WalletTransaction, 'createdAt' | 'updatedAt'>),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.walletTransactions[txId] = tx;
    store.users[customer.uid] = {
      ...customer,
      walletBalance: balanceAfter,
      lastWalletTxId: txId,
      updatedAt: nowIso,
    };

    const updatedBooking: Booking = {
      ...booking,
      status: 'cancelled',
      paymentStatus: 'refunded',
      ticketServiceType: (body.serviceType as Booking['ticketServiceType']) || booking.ticketServiceType || 'refund',
      ticketServiceStatus: 'completed',
      ticketServiceFee: cancellationFeeUsd,
      ticketServiceDeskNote:
        clampStr(body.deskNote, 400) ||
        `Auto-refunded $${refundAmountUsd.toFixed(2)} USD to Main Balance (Tx: ${txId})`,
      ticketServiceUpdatedAt: nowIso.slice(0, 40),
      updatedAt: nowIso,
    };
    store.bookings[id] = updatedBooking;
    recordAudit(
      store,
      actor,
      'auto_refund_wallet',
      'booking',
      booking.id,
      `Credited $${refundAmountUsd.toFixed(2)} refund to ${customer.email} for ${booking.bookingRef}`,
    );
    saveStore(store);

    return res.json({ ok: true, tx, booking: updatedBooking, balanceAfter });
  });

  app.post('/api/app/desk/wallet-adjust', requireDesk, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    if (actor.role !== 'admin' && actor.role !== 'manager') {
      return res.status(403).json({ error: 'Manager or Super Admin clearance required.' });
    }
    const store = loadStoreFromDisk();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const targetUid = sanitizeFirestoreDocId(String(body.targetUid ?? ''), 'usr');
    const target = store.users[targetUid];
    if (!target) return res.status(404).json({ error: 'Target customer profile not found.' });

    const amountUsd = sanitizeWalletAmount(body.amountUsd, 0.01, 1000000);
    const direction = body.direction === 'debit' ? 'debit' : 'credit';
    const balanceBefore = sanitizeWalletAmount(target.walletBalance ?? 0);
    const balanceAfter =
      direction === 'credit'
        ? sanitizeWalletAmount(balanceBefore + amountUsd)
        : sanitizeWalletAmount(Math.max(0, balanceBefore - amountUsd));
    if (direction === 'debit' && balanceBefore + 0.001 < amountUsd) {
      return res.status(400).json({ error: 'Debit amount exceeds available Main Balance.' });
    }

    const txId = makeServerId('wtx');
    const nowIso = new Date().toISOString();
    const note = clampStr(body.note, 300) || `Desk ${direction} adjustment`;
    const tx: WalletTransaction = {
      ...(sanitizeWalletTransactionPayload({
        id: txId,
        userId: target.uid,
        userEmail: target.email,
        userName: target.displayName,
        type: 'admin_adjustment',
        status: 'completed',
        amount: amountUsd,
        balanceBefore,
        balanceAfter,
        paymentMethod: direction === 'credit' ? 'Desk Wallet Credit' : 'Desk Wallet Debit',
        note,
        actorUid: actor.uid,
        actorEmail: actor.email,
      }) as unknown as Omit<WalletTransaction, 'createdAt' | 'updatedAt'>),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    store.walletTransactions[txId] = tx;
    store.users[target.uid] = {
      ...target,
      walletBalance: balanceAfter,
      lastWalletTxId: txId,
      updatedAt: nowIso,
    };
    recordAudit(
      store,
      actor,
      'wallet_adjustment',
      'user',
      target.uid,
      `Adjusted wallet (${direction} $${amountUsd.toFixed(2)}) for ${target.email}: ${note}`,
    );
    saveStore(store);

    return res.json({ ok: true, tx, balanceAfter });
  });

  app.patch('/api/app/desk/inquiries/:id', requireDesk, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'inq');
    const existing = store.inquiries[id];
    if (!existing) return res.status(404).json({ error: 'Inquiry not found.' });
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const status = String(body.status ?? existing.status) as Inquiry['status'];
    const adminNotes = body.adminNotes !== undefined ? clampStr(body.adminNotes, 500) : existing.adminNotes;
    const updated: Inquiry = {
      ...existing,
      status: ['new', 'contacted', 'in_progress', 'resolved'].includes(status) ? status : existing.status,
      ...(adminNotes ? { adminNotes } : {}),
      updatedAt: new Date().toISOString(),
    };
    store.inquiries[id] = updated;
    recordAudit(store, actor, 'update_inquiry', 'inquiry', id, `Updated inquiry status to ${updated.status}`);
    saveStore(store);
    return res.json({ ok: true, inquiry: updated });
  });

  // --- Admin Endpoints ---
  app.get('/api/app/admin/snapshot', requireAdmin, (_req: Request, res: Response) => {
    const store = loadStoreFromDisk();
    ensureBuiltinAdminProfile(store);
    return res.json({
      ok: true,
      settings: store.settings ?? DEFAULT_BUSINESS_SETTINGS,
      users: Object.values(store.users).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
      bookings: Object.values(store.bookings).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
      packages: Object.values(store.packages),
      promotions: Object.values(store.promotions),
      manualFlights: Object.values(store.manualFlights),
      visaCountries: Object.values(store.visaCountries),
      inquiries: Object.values(store.inquiries).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
      reviews: Object.values(store.reviews).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
      auditLogs: store.auditLogs,
      staffInvites: Object.values(store.staffInvites),
      walletTransactions: Object.values(store.walletTransactions).sort((a, b) =>
        String(b.createdAt).localeCompare(String(a.createdAt)),
      ),
    });
  });

  app.patch('/api/app/admin/users/:uid', requireAdmin, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const targetUid = sanitizeFirestoreDocId(req.params.uid, 'usr');
    const existing = store.users[targetUid];
    if (!existing) return res.status(404).json({ error: 'User profile not found.' });

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const role = String(body.role ?? existing.role) as UserRole;
    const accountStatus = String(body.accountStatus ?? existing.accountStatus) as UserProfile['accountStatus'];
    if (!VALID_USER_ROLES.has(role) || !VALID_ACCOUNT_STATUSES.has(accountStatus)) {
      return res.status(400).json({ error: 'Invalid role or account status.' });
    }

    const nowIso = new Date().toISOString();
    const rawAgentStatus = body.agentStatus ? String(body.agentStatus) : '';
    const explicitAgentStatus = VALID_AGENT_STATUSES.has(rawAgentStatus as AgentApprovalStatus)
      ? (rawAgentStatus as AgentApprovalStatus)
      : undefined;
    const rawTier = body.loyaltyTier ? String(body.loyaltyTier) : '';
    const next: UserProfile = {
      ...existing,
      role,
      accountStatus,
      roleLockedByAdmin: true,
      ...(explicitAgentStatus
        ? { agentStatus: explicitAgentStatus, agentReviewedAt: nowIso.slice(0, 40) }
        : role === 'agent'
          ? {
              agentStatus:
                existing.agentStatus === 'approved'
                  ? 'approved'
                  : existing.agentStatus && existing.agentStatus !== 'none'
                    ? existing.agentStatus
                    : 'approved',
            }
          : existing.agentStatus === 'pending'
            ? { agentStatus: 'none' }
            : {}),
      ...(rawTier && ['Bronze', 'Silver', 'Gold', 'Platinum'].includes(rawTier)
        ? { loyaltyTier: rawTier as UserProfile['loyaltyTier'] }
        : {}),
      ...(typeof body.loyaltyPoints === 'number' && Number.isFinite(body.loyaltyPoints)
        ? { loyaltyPoints: Math.max(0, Math.min(10000000, Math.round(body.loyaltyPoints))) }
        : {}),
      ...(typeof body.agentCommissionPercent === 'number' && Number.isFinite(body.agentCommissionPercent)
        ? { agentCommissionPercent: Math.max(0, Math.min(50, body.agentCommissionPercent)) }
        : {}),
      ...(body.agentReviewNote !== undefined ? { agentReviewNote: clampStr(body.agentReviewNote, 300) } : {}),
      updatedAt: nowIso,
    };
    store.users[targetUid] = next;
    recordAudit(
      store,
      actor,
      'update_user_role',
      'user',
      targetUid,
      `Set user role=${role}, status=${accountStatus}`,
    );
    saveStore(store);
    return res.json({ ok: true, user: next });
  });

  app.post('/api/app/admin/users/:uid/agent-review', requireAdmin, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const targetUid = sanitizeFirestoreDocId(req.params.uid, 'usr');
    const existing = store.users[targetUid];
    if (!existing) return res.status(404).json({ error: 'Agent profile not found.' });

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const decision = body.decision === 'rejected' ? 'rejected' : 'approved';
    const nowIso = new Date().toISOString();
    const next: UserProfile = {
      ...existing,
      role: 'agent',
      agentStatus: decision,
      roleLockedByAdmin: true,
      agentReviewedAt: nowIso.slice(0, 40),
      ...(body.reviewNote ? { agentReviewNote: clampStr(body.reviewNote, 300) } : {}),
      ...(typeof body.commissionPercent === 'number' && Number.isFinite(body.commissionPercent)
        ? { agentCommissionPercent: Math.max(0, Math.min(50, body.commissionPercent)) }
        : {}),
      updatedAt: nowIso,
    };
    store.users[targetUid] = next;
    recordAudit(
      store,
      actor,
      decision === 'approved' ? 'approve_agent' : 'reject_agent',
      'user',
      targetUid,
      `${decision === 'approved' ? 'Approved' : 'Rejected'} Travel Agent ${existing.agencyName || existing.email}`,
    );
    saveStore(store);
    return res.json({ ok: true, user: next });
  });

  app.delete('/api/app/admin/users/:uid', requireAdmin, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const targetUid = sanitizeFirestoreDocId(req.params.uid, 'usr');
    if (targetUid === actor.uid || targetUid === BUILTIN_ADMIN_UID) {
      return res.status(400).json({ error: 'Cannot delete the active administrator account.' });
    }
    const store = loadStoreFromDisk();
    const existing = store.users[targetUid];
    if (existing) {
      const emailKey = normalizeEmail(existing.email);
      if (emailKey && store.accounts[emailKey]?.uid === targetUid) {
        delete store.accounts[emailKey];
      }
      delete store.users[targetUid];
      recordAudit(store, actor, 'delete_user', 'user', targetUid, `Deleted user profile ${existing.email}`);
      saveStore(store);
    }
    return res.json({ ok: true });
  });

  app.post('/api/app/admin/packages', requireAdmin, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const id = sanitizeFirestoreDocId(
      typeof body.id === 'string' && body.id ? body.id : makeServerId('pkg'),
      'pkg',
    );
    const existing = store.packages[id];
    const clean = sanitizePackagePayload(
      id,
      body as unknown as TravelPackage,
      existing?.createdBy || actor.uid,
    ) as unknown as Omit<TravelPackage, 'createdAt' | 'updatedAt'>;
    const nowIso = new Date().toISOString();
    const record: TravelPackage = {
      ...clean,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    store.packages[id] = record;
    recordAudit(store, actor, existing ? 'update_package' : 'create_package', 'package', id, `Saved package ${record.title}`);
    saveStore(store);
    return res.json({ ok: true, id, package: record });
  });

  app.delete('/api/app/admin/packages/:id', requireAdmin, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'pkg');
    delete store.packages[id];
    recordAudit(store, actor, 'delete_package', 'package', id, `Deleted package ${id}`);
    saveStore(store);
    return res.json({ ok: true });
  });

  app.post('/api/app/admin/promotions', requireAdmin, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const id = sanitizeFirestoreDocId(
      typeof body.id === 'string' && body.id ? body.id : makeServerId('prm'),
      'prm',
    );
    const existing = store.promotions[id];
    const clean = sanitizePromotionPayload(
      id,
      body as unknown as Promotion,
      existing?.createdBy || actor.uid,
    ) as unknown as Omit<Promotion, 'createdAt' | 'updatedAt'>;
    const nowIso = new Date().toISOString();
    const record: Promotion = {
      ...clean,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    store.promotions[id] = record;
    recordAudit(store, actor, existing ? 'update_promotion' : 'create_promotion', 'promotion', id, `Saved promo ${record.code}`);
    saveStore(store);
    return res.json({ ok: true, id, promotion: record });
  });

  app.delete('/api/app/admin/promotions/:id', requireAdmin, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'prm');
    delete store.promotions[id];
    recordAudit(store, actor, 'delete_promotion', 'promotion', id, `Deleted promotion ${id}`);
    saveStore(store);
    return res.json({ ok: true });
  });

  app.post('/api/app/admin/manual-flights', requireAdmin, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const id = sanitizeFirestoreDocId(
      typeof body.id === 'string' && body.id ? body.id : makeServerId('flt'),
      'flt',
    );
    const existing = store.manualFlights[id];
    const clean = sanitizeManualFlightPayload(
      id,
      body as unknown as ManualFlight,
      existing?.createdBy || actor.uid,
    ) as unknown as Omit<ManualFlight, 'createdAt' | 'updatedAt'>;
    const nowIso = new Date().toISOString();
    const record: ManualFlight = {
      ...clean,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    store.manualFlights[id] = record;
    recordAudit(store, actor, existing ? 'update_manual_flight' : 'create_manual_flight', 'manual_flight', id, `Saved flight ${record.airlineCode}${record.flightNumber}`);
    saveStore(store);
    return res.json({ ok: true, id, manualFlight: record });
  });

  app.post('/api/app/admin/manual-flights/seed-domestic', requireAdmin, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const nowIso = new Date().toISOString();
    const domesticTemplates = STARTER_MANUAL_FLIGHTS.filter((mf) => mf.flightScope === 'domestic');
    let added = 0;
    for (const mf of domesticTemplates) {
      if (!store.manualFlights[mf.id]) {
        const clean = sanitizeManualFlightPayload(
          mf.id,
          mf,
          actor.uid,
        ) as unknown as Omit<ManualFlight, 'createdAt' | 'updatedAt'>;
        store.manualFlights[mf.id] = {
          ...clean,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        added += 1;
      }
    }
    const total = Object.keys(store.manualFlights).length;
    const domesticTotal = Object.values(store.manualFlights).filter((f) => f.flightScope === 'domestic').length;
    recordAudit(
      store,
      actor,
      'seed_domestic_flights',
      'manual_flight',
      'bd_domestic_batch',
      `Synced BD domestic schedules (+${added} added, ${domesticTotal} domestic total)`,
    );
    saveStore(store);
    return res.json({ ok: true, added, total, domesticTotal });
  });

  app.delete('/api/app/admin/manual-flights/:id', requireAdmin, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'flt');
    delete store.manualFlights[id];
    recordAudit(store, actor, 'delete_manual_flight', 'manual_flight', id, `Deleted flight ${id}`);
    saveStore(store);
    return res.json({ ok: true });
  });

  app.post('/api/app/admin/visa-countries', requireAdmin, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const id = sanitizeFirestoreDocId(
      typeof body.id === 'string' && body.id
        ? body.id
        : String(body.countryCode ?? makeServerId('vis')).toLowerCase(),
      'vis',
      64,
    );
    const existing = store.visaCountries[id];
    const clean = sanitizeVisaCountryPayload(
      id,
      body as unknown as VisaCountry,
      actor.uid,
    ) as unknown as Omit<VisaCountry, 'createdAt' | 'updatedAt'>;
    const nowIso = new Date().toISOString();
    const record: VisaCountry = {
      ...clean,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    store.visaCountries[id] = record;
    recordAudit(store, actor, 'save_visa_country', 'visa', id, `Saved visa country ${record.countryName}`);
    saveStore(store);
    return res.json({ ok: true, id, visaCountry: record });
  });

  app.delete('/api/app/admin/visa-countries/:id', requireAdmin, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'vis', 64);
    delete store.visaCountries[id];
    recordAudit(store, actor, 'delete_visa_country', 'visa', id, `Deleted visa country ${id}`);
    saveStore(store);
    return res.json({ ok: true });
  });

  app.post('/api/app/admin/reviews/:id/status', requireAdmin, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'rev');
    const existing = store.reviews[id];
    if (!existing) return res.status(404).json({ error: 'Review not found.' });
    const status = String((req.body as Record<string, unknown>)?.status ?? 'published') as Review['status'];
    if (!VALID_REVIEW_STATUSES.has(status)) return res.status(400).json({ error: 'Invalid status.' });
    store.reviews[id] = { ...existing, status, updatedAt: new Date().toISOString() };
    recordAudit(store, actor, 'moderate_review', 'review', id, `Set review ${id} status=${status}`);
    saveStore(store);
    return res.json({ ok: true, review: store.reviews[id] });
  });

  app.delete('/api/app/admin/reviews/:id', requireAdmin, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'rev');
    delete store.reviews[id];
    recordAudit(store, actor, 'delete_review', 'review', id, `Deleted review ${id}`);
    saveStore(store);
    return res.json({ ok: true });
  });

  app.delete('/api/app/admin/inquiries/:id', requireAdmin, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'inq');
    delete store.inquiries[id];
    recordAudit(store, actor, 'delete_inquiry', 'inquiry', id, `Deleted inquiry ${id}`);
    saveStore(store);
    return res.json({ ok: true });
  });

  app.delete('/api/app/admin/bookings/:id', requireAdmin, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const id = sanitizeFirestoreDocId(req.params.id, 'bk');
    delete store.bookings[id];
    recordAudit(store, actor, 'delete_booking', 'booking', id, `Deleted booking ${id}`);
    saveStore(store);
    return res.json({ ok: true });
  });

  app.post('/api/app/admin/staff-invites', requireAdmin, async (req: Request, res: Response) => {
    await ensureNeonHydrated();
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const emailKey = normalizeEmail(body.email);
    if (!isValidEmail(emailKey)) {
      return res.status(400).json({ error: 'Valid staff/manager email is required.' });
    }
    if (emailKey === BUILTIN_ADMIN_EMAIL) {
      return res.status(400).json({ error: 'Built-in administrator account cannot be modified here.' });
    }

    const rawPassword = typeof body.password === 'string' ? body.password : '';
    if (rawPassword.length > 0 && rawPassword.length < 6) {
      return res.status(400).json({
        error: 'Direct login password must be at least 6 characters long.',
      });
    }

    const existing = store.staffInvites[emailKey];
    const nowIso = new Date().toISOString();
    const role: 'staff' | 'manager' = body.role === 'manager' ? 'manager' : 'staff';
    const isActive = body.active !== undefined ? Boolean(body.active) : true;
    const displayName = clampStr(body.displayName, 100) || emailKey.split('@')[0];
    const department = clampStr(body.department, 80);

    const invite: StaffInvite = {
      id: emailKey,
      email: emailKey,
      displayName,
      role,
      department,
      active: isActive,
      createdBy: existing?.createdBy || actor.uid,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    store.staffInvites[emailKey] = invite;

    const existingAccount = store.accounts[emailKey];
    const existingUser = Object.values(store.users).find(
      (u) => normalizeEmail(u.email) === emailKey,
    );

    let accountProvisioned = false;
    let provisionedUser: UserProfile | undefined;

    if (rawPassword.length >= 6) {
      const uid = existingAccount?.uid || existingUser?.uid || makeServerId('usr_srv');
      const salt = crypto.randomBytes(16).toString('hex');
      const passwordHash = hashPasswordScrypt(rawPassword, salt);
      store.accounts[emailKey] = {
        uid,
        email: emailKey,
        displayName,
        salt,
        passwordHash,
        createdAt: existingAccount?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const baseProfile =
        existingUser ||
        store.users[uid] ||
        buildUserProfileRecord({
          uid,
          email: emailKey,
          displayName,
          role,
          company: department,
        });

      provisionedUser = {
        ...baseProfile,
        uid,
        email: emailKey,
        displayName,
        company: department || baseProfile.company || '',
        role,
        accountStatus: isActive ? 'active' : 'suspended',
        roleLockedByAdmin: true,
        updatedAt: nowIso,
      };
      store.users[uid] = provisionedUser;
      accountProvisioned = true;
    } else if (existingUser) {
      provisionedUser = {
        ...existingUser,
        displayName,
        company: department || existingUser.company || '',
        role,
        accountStatus: isActive ? 'active' : 'suspended',
        roleLockedByAdmin: true,
        updatedAt: nowIso,
      };
      store.users[existingUser.uid] = provisionedUser;
    }

    recordAudit(
      store,
      actor,
      'save_staff_invite',
      'staff_invite',
      emailKey,
      accountProvisioned
        ? `Provisioned ${role} direct-login account for ${emailKey} (active=${isActive})`
        : `Saved ${role} invite for ${emailKey} (active=${isActive})`,
    );
    saveStore(store);
    return res.json({
      ok: true,
      invite,
      accountProvisioned,
      ...(provisionedUser ? { user: provisionedUser } : {}),
    });
  });

  app.delete('/api/app/admin/staff-invites/:emailKey', requireAdmin, async (req: Request, res: Response) => {
    await ensureNeonHydrated();
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const key = normalizeEmail(decodeURIComponent(req.params.emailKey || ''));
    if (key && key !== BUILTIN_ADMIN_EMAIL) {
      delete store.staffInvites[key];
      const matchingUser = Object.values(store.users).find(
        (u) => normalizeEmail(u.email) === key,
      );
      if (matchingUser && (matchingUser.role === 'staff' || matchingUser.role === 'manager')) {
        store.users[matchingUser.uid] = {
          ...matchingUser,
          role: 'customer',
          roleLockedByAdmin: false,
          updatedAt: new Date().toISOString(),
        };
      }
      recordAudit(store, actor, 'delete_staff_invite', 'staff_invite', key, `Revoked invite ${key}`);
      saveStore(store);
    }
    return res.json({ ok: true });
  });

  app.put('/api/app/admin/settings', requireAdmin, (req: Request, res: Response) => {
    const actor = (req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as BusinessSettings;
    const { corePayload, flightEngineCfg, paymentGatewaysCfg } = sanitizeGlobalSettingsPayload(body, actor.uid);
    const saved: BusinessSettings = {
      ...DEFAULT_BUSINESS_SETTINGS,
      ...(corePayload as unknown as Partial<BusinessSettings>),
      ...(flightEngineCfg as unknown as Partial<BusinessSettings>),
      ...paymentGatewaysCfg,
      updatedAt: new Date().toISOString(),
    };
    store.settings = saved;
    recordAudit(store, actor, 'update_settings', 'settings', 'global', 'Updated global business settings & payment gateways');
    saveStore(store);
    return res.json({ ok: true, settings: saved });
  });

  app.post('/api/app/admin/seed', requireAdmin, (_req: Request, res: Response) => {
    const actor = (_req as Request & { unifiedUser: UnifiedAuthContextUser }).unifiedUser;
    const store = loadStoreFromDisk();
    const nowIso = new Date().toISOString();
    if (!store.settings) {
      store.settings = { ...DEFAULT_BUSINESS_SETTINGS, updatedBy: actor.uid, updatedAt: nowIso };
    }
    for (const mf of STARTER_MANUAL_FLIGHTS) {
      if (!store.manualFlights[mf.id]) {
        store.manualFlights[mf.id] = { ...mf, createdBy: actor.uid, createdAt: nowIso, updatedAt: nowIso };
      }
    }
    for (const prm of STARTER_PROMOTIONS) {
      if (!store.promotions[prm.id]) {
        store.promotions[prm.id] = { ...prm, createdBy: actor.uid, createdAt: nowIso, updatedAt: nowIso };
      }
    }
    for (const pkg of STARTER_PACKAGES) {
      if (!store.packages[pkg.id]) {
        store.packages[pkg.id] = { ...pkg, createdBy: actor.uid, createdAt: nowIso, updatedAt: nowIso };
      }
    }
    for (const vc of STARTER_VISA_COUNTRIES) {
      if (!store.visaCountries[vc.id]) {
        store.visaCountries[vc.id] = { ...vc, updatedBy: actor.uid, createdAt: nowIso, updatedAt: nowIso };
      }
    }
    recordAudit(store, actor, 'seed_starter_catalog', 'settings', 'global', 'Seeded MTI starter catalog');
    saveStore(store);
    return res.json({ ok: true });
  });
}
