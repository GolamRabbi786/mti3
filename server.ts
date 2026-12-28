import 'dotenv/config';
import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFallbackFlights,
  buildFallbackHotels,
  buildMultiCityFallbackFlights,
  computeNightsBetween,
  expandDailyAirlineSchedules,
  normalizeBookingHotels,
} from './src/lib/travelNormalizers.ts';
import {
  buildDuffelHeaders,
  buildDuffelOfferRequestBody,
  DUFFEL_API_BASE,
  DUFFEL_OFFER_ID_REGEX,
  normalizeDuffelOffers,
  normalizeDuffelPlaceSuggestions,
  parseDuffelErrors,
} from './src/lib/duffel.ts';
import { excludeDuffelAirwaysFlights } from './src/lib/businessLogic.ts';
import type {
  AirportLocation,
  ApiHiverAirlineSummary,
  ApiHiverAirportSummary,
  ApiHiverAdminReport,
  ApiPoolSummary,
  ApiPreferProvider,
  ApiProviderId,
  ApiRoutingMode,
  FlightResult,
  FlightRouteMeta,
  MultiCityLegInput,
  SearchEngineMeta,
} from './src/lib/types.ts';
import {
  getCountryNameFromCode,
  resolveAirlineCodeForBooking,
  searchHotelDestinations,
  searchIataAirportsAndAirlines,
} from './src/lib/iataDirectory.ts';
import {
  annotateAndRankFlights,
  buildNearbyCountrySuggestions,
  getCountryRegionLabel,
  isEuMemberCountry,
  resolveAirportCountryCode,
} from './src/lib/countryFlightPriority.ts';
import {
  APIHIVER_AIRPORT_AIRLINE_HOST,
  apiHiverAirportToLocation,
  buildApiHiverDetailUrl,
  buildApiHiverQueryUrl,
  enrichFlightResultsWithApiHiver,
  mergeAirportLocations,
  normalizeApiHiverAirline,
  normalizeApiHiverAirlinesResponse,
  normalizeApiHiverAirport,
  normalizeApiHiverAirportsResponse,
} from './src/lib/apihiver.ts';
import {
  decodeSlotPreferences,
  deriveSlotDisplayStatus,
  type InternalCredentialSlot,
  isCreditExhaustedResponse,
  parseEnvCredentialSlots,
  sanitizePreferProvider,
  sanitizeRoutingMode,
  sortCandidateSlots,
  toPublicSlotSnapshot,
} from './src/lib/apiPool.ts';

import {
  resolveEffectiveRoleFromStore,
  resolveServerSessionFromRequest,
  registerAuthAndAppRoutes,
  syncProfileAvatarToStore,
  verifySessionToken,
  ensureNeonHydrated,
} from './server/authStore.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const BOOKING_HOST = 'booking-com15.p.rapidapi.com';
const BOOKING_LEGACY_HOST = 'booking-com.p.rapidapi.com';

const FIREBASE_CONFIG = (() => {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf-8');
    return JSON.parse(raw) as { projectId?: string; firestoreDatabaseId?: string };
  } catch {
    return {};
  }
})();
const FIREBASE_PROJECT_ID = FIREBASE_CONFIG.projectId || 'ai-studio-applet-webapp-ba4d3';
const FIREBASE_DB_ID =
  FIREBASE_CONFIG.firestoreDatabaseId || 'ai-studio-remixmtimalihatr-dfd9cc42-e046-4fb2-ad89-f7555c471c10';

const BOOTSTRAP_ADMIN_EMAILS = new Set([
  'abubokkor3.1416@gmail.com',
  'mdharunorroshid2000786@gmail.com',
  'golamrabbiofficial786@gmail.com',
  'husanayarabegum@gmail.com',
  'husnayara0@gmail.com',
  'g.rabbiofficials@gmail.com',
  'golamrabbi25042000@gmail.com',
  'admin786@gmail.com',
]);

let cachedGoogleCerts: { expiresAtMs: number; certs: Record<string, string> } = {
  expiresAtMs: 0,
  certs: {},
};

const airportCountryRuntimeCache = new Map<string, string>();

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < cachedGoogleCerts.expiresAtMs && Object.keys(cachedGoogleCerts.certs).length > 0) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
  );
  if (!resp.ok) {
    throw new Error(`Unable to fetch Firebase public certificates (${resp.status})`);
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cc = resp.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cc);
  const ttlSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 300;
  cachedGoogleCerts = {
    expiresAtMs: Date.now() + ttlSec * 1000,
    certs,
  };
  return certs;
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const jsonText = Buffer.from(padded, 'base64').toString('utf-8');
  return JSON.parse(jsonText) as Record<string, unknown>;
}

async function verifyFirebaseToken(
  token: string,
): Promise<
  | { ok: true; uid: string; email: string; emailVerified: boolean }
  | { ok: false; status: number; error: string }
> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return { ok: false, status: 401, error: 'Malformed Bearer token.' };
  }
  try {
    const [headerB64, payloadB64, sigB64] = parts;
    const header = decodeBase64UrlJson(headerB64);
    const payload = decodeBase64UrlJson(payloadB64);
    const kid = typeof header.kid === 'string' ? header.kid : '';
    if (header.alg !== 'RS256' || !kid) {
      return { ok: false, status: 401, error: 'Unsupported token algorithm.' };
    }
    const certs = await getFirebasePublicCerts();
    const certPem = certs[kid];
    if (!certPem) {
      return { ok: false, status: 401, error: 'Unknown signing key.' };
    }

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const sigNorm = sigB64.replace(/-/g, '+').replace(/_/g, '/');
    const sigPadded = sigNorm + '='.repeat((4 - (sigNorm.length % 4)) % 4);
    const signatureOk = verifier.verify(certPem, Buffer.from(sigPadded, 'base64'));
    if (!signatureOk) {
      return { ok: false, status: 401, error: 'Invalid Firebase token signature.' };
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const aud = String(payload.aud ?? '');
    const iss = String(payload.iss ?? '');
    const sub = String(payload.sub ?? '').trim();
    const exp = Number(payload.exp ?? 0);
    const authTime = Number(payload.auth_time ?? 0);
    const email = String(payload.email ?? '').trim().toLowerCase();
    const emailVerified = payload.email_verified === true;

    if (
      aud !== FIREBASE_PROJECT_ID ||
      iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}` ||
      !sub ||
      !Number.isFinite(exp) ||
      exp <= nowSec ||
      !Number.isFinite(authTime) ||
      authTime > nowSec + 300
    ) {
      return { ok: false, status: 401, error: 'Expired or invalid Firebase token claims.' };
    }

    return { ok: true, uid: sub, email, emailVerified };
  } catch {
    return { ok: false, status: 401, error: 'Unable to verify Firebase authentication token.' };
  }
}

async function verifyAdminBearerToken(
  token: string,
): Promise<{ ok: true; uid: string; email: string } | { ok: false; status: number; error: string }> {
  if (token.startsWith('mtisrv.')) {
    const srv = verifySessionToken(token);
    if (!srv) {
      return { ok: false, status: 401, error: 'Invalid or expired server session token.' };
    }
    const role = resolveEffectiveRoleFromStore(srv.uid, srv.email, true, BOOTSTRAP_ADMIN_EMAILS);
    if (role !== 'admin') {
      return { ok: false, status: 403, error: 'Super Administrator clearance required.' };
    }
    return { ok: true, uid: srv.uid, email: srv.email };
  }

  const verified = await verifyFirebaseToken(token);
  if (!verified.ok) return verified;

  if (!verified.emailVerified || !verified.email) {
    return { ok: false, status: 403, error: 'Verified email required for administrator access.' };
  }

  const storedRole = resolveEffectiveRoleFromStore(
    verified.uid,
    verified.email,
    verified.emailVerified,
    BOOTSTRAP_ADMIN_EMAILS,
  );
  if (storedRole === 'admin') {
    return { ok: true, uid: verified.uid, email: verified.email };
  }

  // Check dynamic /admins/{uid} document using the verified caller's own ID token (no IAM needed)
  const adminDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIREBASE_PROJECT_ID,
  )}/databases/${encodeURIComponent(FIREBASE_DB_ID)}/documents/admins/${encodeURIComponent(verified.uid)}`;
  const adminResp = await fetch(adminDocUrl, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (adminResp.ok) {
    return { ok: true, uid: verified.uid, email: verified.email };
  }

  return { ok: false, status: 403, error: 'Super Administrator clearance required.' };
}

async function requireSignedInAuth(req: Request, res: Response, next: NextFunction) {
  await ensureNeonHydrated();
  const authHeader = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  const token = match?.[1]?.trim() || '';

  if (token.startsWith('mtisrv.')) {
    const srv = verifySessionToken(token);
    if (!srv) {
      return res.status(401).json({ error: 'Invalid or expired session.' });
    }
    (req as Request & { authUser?: { uid: string; email: string; emailVerified: boolean } }).authUser = {
      uid: srv.uid,
      email: srv.email,
      emailVerified: true,
    };
    return next();
  }

  if (token && token !== 'local-session-token') {
    const result = await verifyFirebaseToken(token);
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }
    (req as Request & { authUser?: { uid: string; email: string; emailVerified: boolean } }).authUser = {
      uid: result.uid,
      email: result.email,
      emailVerified: result.emailVerified,
    };
    return next();
  }

  const cookieSession = resolveServerSessionFromRequest(req);
  if (cookieSession) {
    (req as Request & { authUser?: { uid: string; email: string; emailVerified: boolean } }).authUser = {
      uid: cookieSession.uid,
      email: cookieSession.email,
      emailVerified: true,
    };
    return next();
  }

  return res.status(401).json({ error: 'Authentication required.' });
}

async function requireAdminAuth(req: Request, res: Response, next: NextFunction) {
  await ensureNeonHydrated();
  const authHeader = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  const token = match?.[1]?.trim() || '';
  if (token) {
    const result = await verifyAdminBearerToken(token);
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }
    (req as Request & { adminUser?: { uid: string; email: string } }).adminUser = {
      uid: result.uid,
      email: result.email,
    };
    return next();
  }

  const cookieSession = resolveServerSessionFromRequest(req);
  if (cookieSession) {
    const role = resolveEffectiveRoleFromStore(
      cookieSession.uid,
      cookieSession.email,
      true,
      BOOTSTRAP_ADMIN_EMAILS,
    );
    if (role === 'admin') {
      (req as Request & { adminUser?: { uid: string; email: string } }).adminUser = {
        uid: cookieSession.uid,
        email: cookieSession.email,
      };
      return next();
    }
  }

  return res.status(401).json({ error: 'Administrator authentication required.' });
}

const APIHIVER_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const APIHIVER_CACHE_MAX = 400;
const apiHiverCache = new Map<string, { expiresAt: number; payload: unknown }>();

// --- Stateful Multi-API Key Pool & Credit-Exhaustion Auto-Failover Manager ---
const poolSlots: InternalCredentialSlot[] = parseEnvCredentialSlots(process.env);
let poolRoutingMode: ApiRoutingMode = 'priority_cascade';
let poolAutoFailover = true;
let poolPreferProvider: ApiPreferProvider = 'auto';
let totalPoolFailovers = 0;

const activeSlotByProvider: Record<ApiProviderId, string | null> = {
  duffel: poolSlots.find((s) => s.provider === 'duffel' && s.configured)?.slotId ?? null,
  apihiver: poolSlots.find((s) => s.provider === 'apihiver' && s.configured)?.slotId ?? null,
  booking: poolSlots.find((s) => s.provider === 'booking' && s.configured)?.slotId ?? null,
};

const roundRobinCursors: Record<ApiProviderId, number> = {
  duffel: 0,
  apihiver: 0,
  booking: 0,
};

const slotRateQueueTail = new Map<string, Promise<void>>();
const slotLastNetCallAt = new Map<string, number>();

function paceSlotRequest<T>(slotId: string, minDelayMs: number, task: () => Promise<T>): Promise<T> {
  const prevTail = slotRateQueueTail.get(slotId) ?? Promise.resolve();
  const run = prevTail.then(async () => {
    const lastAt = slotLastNetCallAt.get(slotId) ?? 0;
    const elapsed = Date.now() - lastAt;
    if (elapsed < minDelayMs) {
      await new Promise((r) => setTimeout(r, minDelayMs - elapsed));
    }
    slotLastNetCallAt.set(slotId, Date.now());
    return task();
  });
  slotRateQueueTail.set(
    slotId,
    run.then(
      () => undefined,
      () => undefined,
    ),
  );
  return run;
}

function captureSlotRateHeaders(slot: InternalCredentialSlot, headers?: Headers) {
  if (!headers) return;
  const qLimit = Number(
    headers.get('ratelimit-limit') ??
      headers.get('x-ratelimit-quota-limit') ??
      headers.get('x-ratelimit-requests-limit') ??
      '',
  );
  const qRem = Number(
    headers.get('ratelimit-remaining') ??
      headers.get('x-ratelimit-quota-remaining') ??
      headers.get('x-ratelimit-requests-remaining') ??
      '',
  );
  const rawReset =
    headers.get('ratelimit-reset') ??
    headers.get('x-ratelimit-quota-reset') ??
    headers.get('x-ratelimit-requests-reset') ??
    '';
  let qReset = Number(rawReset);
  if (!Number.isFinite(qReset) && rawReset) {
    const parsedResetMs = Date.parse(rawReset);
    if (!Number.isNaN(parsedResetMs)) {
      qReset = Math.max(0, Math.round((parsedResetMs - Date.now()) / 1000));
    }
  }
  if (Number.isFinite(qLimit) && qLimit > 0) slot.quotaLimit = qLimit;
  if (Number.isFinite(qRem) && qRem >= 0) slot.quotaRemaining = qRem;
  if (Number.isFinite(qReset) && qReset >= 0) slot.quotaResetSec = qReset;
}

function getActiveOrPrimarySlot(provider: ApiProviderId): InternalCredentialSlot | undefined {
  const candidates = sortCandidateSlots(
    poolSlots,
    provider,
    poolRoutingMode,
    roundRobinCursors[provider],
  );
  if (candidates.length > 0) {
    const activeMatch = candidates.find((c) => c.slotId === activeSlotByProvider[provider]);
    return activeMatch || candidates[0];
  }
  return poolSlots.find((s) => s.provider === provider && s.configured) ?? poolSlots.find((s) => s.provider === provider);
}

function getPoolSummary(): ApiPoolSummary {
  for (const provider of ['duffel', 'apihiver', 'booking'] as const) {
    const candidates = sortCandidateSlots(poolSlots, provider, poolRoutingMode, roundRobinCursors[provider]);
    if (candidates.length > 0) {
      if (!candidates.some((c) => c.slotId === activeSlotByProvider[provider])) {
        activeSlotByProvider[provider] = candidates[0].slotId;
      }
    } else {
      activeSlotByProvider[provider] = null;
    }
  }

  const publicSlots = poolSlots.map((slot) => {
    const status = deriveSlotDisplayStatus(slot, activeSlotByProvider[slot.provider]);
    return toPublicSlotSnapshot({ ...slot, status });
  });

  return {
    routingMode: poolRoutingMode,
    autoFailover: poolAutoFailover,
    preferProvider: poolPreferProvider,
    totalFailovers: totalPoolFailovers,
    activeApiHiverSlotId: activeSlotByProvider.apihiver,
    activeBookingSlotId: activeSlotByProvider.booking,
    activeDuffelSlotId: activeSlotByProvider.duffel,
    configuredSlots: publicSlots.filter((s) => s.configured).length,
    healthySlots: publicSlots.filter((s) => s.configured && s.enabled && s.status !== 'exhausted' && s.status !== 'cooldown').length,
    exhaustedSlots: publicSlots.filter((s) => s.status === 'exhausted').length,
    slots: publicSlots,
  };
}

function hasAnyHealthySlot(provider: ApiProviderId): boolean {
  return sortCandidateSlots(poolSlots, provider, poolRoutingMode, roundRobinCursors[provider]).length > 0;
}

function hasAnyConfiguredSlot(provider: ApiProviderId): boolean {
  return poolSlots.some((s) => s.provider === provider && s.configured);
}

const IATA_REGEX = /^[A-Z]{3}$/;
const AIRLINE_CODE_REGEX = /^[A-Z0-9]{2,3}$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const airlineLogoCache = new Map<string, { contentType: string; data: Buffer }>();

function cleanQueryText(input: unknown, maxLen = 80): string {
  if (typeof input !== 'string') return '';
  return input.trim().slice(0, maxLen).replace(/[<>{}]/g, '');
}

async function fetchWithTimeout(
  url: string,
  headers: Record<string, string>,
  timeoutMs = 7000,
  method: 'GET' | 'POST' = 'GET',
  body?: string,
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers,
      body: method === 'POST' ? body : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
    return { ok: res.ok, status: res.status, json, rawText: text, headers: res.headers };
  } finally {
    clearTimeout(timer);
  }
}

interface PoolHttpCallResult {
  ok: boolean;
  status: number | null;
  json: unknown | null;
  rawText: string;
  latencyMs: number;
  slotUsed: InternalCredentialSlot | null;
  failoverTriggered: boolean;
  failoverNote?: string;
}

async function executePooledHttpRequest(
  provider: ApiProviderId,
  buildRequest: (slot: InternalCredentialSlot) => {
    url: string;
    headers: Record<string, string>;
    method?: 'GET' | 'POST';
    body?: string;
    minPaceMs?: number;
  },
  options: { timeoutMs?: number; forceSlotId?: string } = {},
): Promise<PoolHttpCallResult> {
  const candidates = options.forceSlotId
    ? poolSlots.filter((s) => s.slotId === options.forceSlotId && s.configured)
    : sortCandidateSlots(poolSlots, provider, poolRoutingMode, roundRobinCursors[provider]);

  if (poolRoutingMode === 'round_robin' && candidates.length > 1 && !options.forceSlotId) {
    roundRobinCursors[provider] = (roundRobinCursors[provider] + 1) % candidates.length;
  }

  if (candidates.length === 0) {
    return {
      ok: false,
      status: null,
      json: null,
      rawText: '',
      latencyMs: 0,
      slotUsed: null,
      failoverTriggered: false,
    };
  }

  let failoverTriggered = false;
  let failoverNote: string | undefined;
  let lastResult: PoolHttpCallResult = {
    ok: false,
    status: null,
    json: null,
    rawText: '',
    latencyMs: 0,
    slotUsed: candidates[0],
    failoverTriggered: false,
  };

  for (let i = 0; i < candidates.length; i++) {
    const slot = candidates[i];
    const reqDef = buildRequest(slot);
    const start = Date.now();
    try {
      const resp = await paceSlotRequest(slot.slotId, reqDef.minPaceMs ?? 0, () =>
        fetchWithTimeout(
          reqDef.url,
          reqDef.headers,
          options.timeoutMs ?? 6000,
          reqDef.method ?? 'GET',
          reqDef.body,
        ),
      );
      const latencyMs = Date.now() - start;
      captureSlotRateHeaders(slot, resp.headers);
      slot.lastStatus = resp.status;
      slot.latencyMs = latencyMs;
      slot.lastCheckedAt = new Date().toISOString();

      const exhaustedCheck = isCreditExhaustedResponse(resp.status, slot.quotaRemaining, resp.rawText);
      if (exhaustedCheck.exhausted) {
        slot.status = 'exhausted';
        slot.exhaustedReason = exhaustedCheck.reason || 'Credit or quota exhausted';
        slot.failoverCount += 1;
        totalPoolFailovers += 1;
        failoverTriggered = true;
        failoverNote = `${slot.label} (${slot.maskedFingerprint}) exhausted (${slot.exhaustedReason})`;
        lastResult = {
          ok: false,
          status: resp.status,
          json: resp.json,
          rawText: resp.rawText,
          latencyMs,
          slotUsed: slot,
          failoverTriggered: true,
          failoverNote,
        };
        if (!poolAutoFailover || options.forceSlotId) {
          return lastResult;
        }
        continue;
      }

      if (resp.ok) {
        slot.status = 'active';
        slot.exhaustedReason = undefined;
        slot.requestsServed += 1;
        activeSlotByProvider[provider] = slot.slotId;
        if (failoverTriggered) {
          failoverNote = `${failoverNote} -> Auto-switched to ${slot.label} (${slot.maskedFingerprint})`;
        }
        return {
          ok: true,
          status: resp.status,
          json: resp.json,
          rawText: resp.rawText,
          latencyMs,
          slotUsed: slot,
          failoverTriggered,
          failoverNote,
        };
      }

      if (resp.status >= 500) {
        slot.status = 'cooldown';
        slot.cooldownUntilMs = Date.now() + 20_000;
        slot.failoverCount += 1;
        totalPoolFailovers += 1;
        failoverTriggered = true;
        failoverNote = `${slot.label} returned HTTP ${resp.status}`;
      }

      lastResult = {
        ok: false,
        status: resp.status,
        json: resp.json,
        rawText: resp.rawText,
        latencyMs,
        slotUsed: slot,
        failoverTriggered,
        failoverNote,
      };
      if (!poolAutoFailover || options.forceSlotId || (resp.status >= 400 && resp.status < 500)) {
        return lastResult;
      }
    } catch {
      const latencyMs = Date.now() - start;
      slot.latencyMs = latencyMs;
      slot.lastStatus = null;
      slot.lastCheckedAt = new Date().toISOString();
      slot.status = 'cooldown';
      slot.cooldownUntilMs = Date.now() + 15_000;
      lastResult = {
        ok: false,
        status: null,
        json: null,
        rawText: '',
        latencyMs,
        slotUsed: slot,
        failoverTriggered,
        failoverNote,
      };
      if (!poolAutoFailover || options.forceSlotId) {
        return lastResult;
      }
    }
  }

  return lastResult;
}

async function fetchApiHiverDetailed(
  url: string,
  options: { timeoutMs?: number; bypassCache?: boolean; forceSlotId?: string } = {},
): Promise<{
  ok: boolean;
  status: number | null;
  json: unknown | null;
  latencyMs: number;
  fromCache: boolean;
  slotUsed: InternalCredentialSlot | null;
  failoverTriggered: boolean;
  failoverNote?: string;
}> {
  const now = Date.now();
  if (!options.bypassCache && !options.forceSlotId) {
    const cached = apiHiverCache.get(url);
    if (cached && cached.expiresAt > now) {
      return {
        ok: true,
        status: 200,
        json: cached.payload,
        latencyMs: 1,
        fromCache: true,
        slotUsed: getActiveOrPrimarySlot('apihiver') ?? null,
        failoverTriggered: false,
      };
    }
  }

  const pooled = await executePooledHttpGet(
    'apihiver',
    (slot) => ({
      url,
      headers: {
        'X-API-Key': slot.secret,
        Accept: 'application/json',
      },
      minPaceMs: 560,
    }),
    { timeoutMs: options.timeoutMs ?? 5000, forceSlotId: options.forceSlotId },
  );

  if (pooled.ok && pooled.json) {
    if (apiHiverCache.size >= APIHIVER_CACHE_MAX) {
      const oldestKey = apiHiverCache.keys().next().value;
      if (oldestKey) apiHiverCache.delete(oldestKey);
    }
    apiHiverCache.set(url, { expiresAt: Date.now() + APIHIVER_CACHE_TTL_MS, payload: pooled.json });
    return {
      ok: true,
      status: pooled.status,
      json: pooled.json,
      latencyMs: pooled.latencyMs,
      fromCache: false,
      slotUsed: pooled.slotUsed,
      failoverTriggered: pooled.failoverTriggered,
      failoverNote: pooled.failoverNote,
    };
  }

  return {
    ok: false,
    status: pooled.status,
    json: pooled.json,
    latencyMs: pooled.latencyMs,
    fromCache: false,
    slotUsed: pooled.slotUsed,
    failoverTriggered: pooled.failoverTriggered,
    failoverNote: pooled.failoverNote,
  };
}

async function fetchApiHiverJson(
  url: string,
  timeoutMs = 4500,
): Promise<{ json: unknown | null; failoverTriggered: boolean; failoverNote?: string; slotUsed: InternalCredentialSlot | null }> {
  const res = await fetchApiHiverDetailed(url, { timeoutMs });
  return {
    json: res.ok ? res.json : null,
    failoverTriggered: res.failoverTriggered,
    failoverNote: res.failoverNote,
    slotUsed: res.slotUsed,
  };
}

async function lookupFlightGdsContext(flightList: FlightResult[]): Promise<{
  airportsByCode: Record<string, ApiHiverAirportSummary>;
  airlinesByCode: Record<string, ApiHiverAirlineSummary>;
  apiHiverVerified: boolean;
  slotUsed: InternalCredentialSlot | null;
  failoverTriggered: boolean;
  failoverNote?: string;
}> {
  if (!hasAnyHealthySlot('apihiver') || flightList.length === 0) {
    return {
      airportsByCode: {},
      airlinesByCode: {},
      apiHiverVerified: false,
      slotUsed: getActiveOrPrimarySlot('apihiver') ?? null,
      failoverTriggered: false,
    };
  }

  const airportCodes = new Set<string>();
  const airlineCodes = new Set<string>();
  for (const f of flightList) {
    if (f.origin) airportCodes.add(f.origin.toUpperCase());
    if (f.destination) airportCodes.add(f.destination.toUpperCase());
    if (f.airlineCode) airlineCodes.add(f.airlineCode.toUpperCase());
    for (const seg of f.segments || []) {
      if (seg.origin) airportCodes.add(seg.origin.toUpperCase());
      if (seg.destination) airportCodes.add(seg.destination.toUpperCase());
      if (seg.airlineCode) airlineCodes.add(seg.airlineCode.toUpperCase());
    }
    if (f.returnLeg) {
      if (f.returnLeg.origin) airportCodes.add(f.returnLeg.origin.toUpperCase());
      if (f.returnLeg.destination) airportCodes.add(f.returnLeg.destination.toUpperCase());
      for (const seg of f.returnLeg.segments || []) {
        if (seg.origin) airportCodes.add(seg.origin.toUpperCase());
        if (seg.destination) airportCodes.add(seg.destination.toUpperCase());
        if (seg.airlineCode) airlineCodes.add(seg.airlineCode.toUpperCase());
      }
    }
    for (const leg of f.multiLegs || []) {
      if (leg.origin) airportCodes.add(leg.origin.toUpperCase());
      if (leg.destination) airportCodes.add(leg.destination.toUpperCase());
      if (leg.airlineCode) airlineCodes.add(leg.airlineCode.toUpperCase());
    }
  }

  const uniqueAirports = [...airportCodes].filter((c) => IATA_REGEX.test(c)).slice(0, 6);
  const uniqueAirlines = [...airlineCodes].filter((c) => AIRLINE_CODE_REGEX.test(c)).slice(0, 8);

  const airportsByCode: Record<string, ApiHiverAirportSummary> = {};
  const airlinesByCode: Record<string, ApiHiverAirlineSummary> = {};
  let failoverTriggered = false;
  let failoverNote: string | undefined;
  let lastSlotUsed: InternalCredentialSlot | null = getActiveOrPrimarySlot('apihiver') ?? null;

  for (const code of uniqueAirports) {
    const res = await fetchApiHiverJson(buildApiHiverDetailUrl('airports', code), 4000);
    if (res.slotUsed) lastSlotUsed = res.slotUsed;
    if (res.failoverTriggered) {
      failoverTriggered = true;
      failoverNote = res.failoverNote;
    }
    const normalized = normalizeApiHiverAirport(res.json);
    if (normalized) airportsByCode[normalized.iata] = normalized;
  }
  for (const code of uniqueAirlines) {
    const res = await fetchApiHiverJson(buildApiHiverDetailUrl('airlines', code), 4000);
    if (res.slotUsed) lastSlotUsed = res.slotUsed;
    if (res.failoverTriggered) {
      failoverTriggered = true;
      failoverNote = res.failoverNote;
    }
    const single = normalizeApiHiverAirline(res.json);
    const list = normalizeApiHiverAirlinesResponse(res.json);
    const match = single || list[0];
    if (match) airlinesByCode[match.iata] = match;
  }

  const apiHiverVerified =
    Object.keys(airportsByCode).length > 0 || Object.keys(airlinesByCode).length > 0;
  return {
    airportsByCode,
    airlinesByCode,
    apiHiverVerified,
    slotUsed: lastSlotUsed,
    failoverTriggered,
    failoverNote,
  };
}

async function executePooledHttpGet(
  provider: ApiProviderId,
  buildRequest: (slot: InternalCredentialSlot) => { url: string; headers: Record<string, string>; minPaceMs?: number },
  options: { timeoutMs?: number; forceSlotId?: string } = {},
): Promise<PoolHttpCallResult> {
  return executePooledHttpRequest(provider, (slot) => ({ ...buildRequest(slot), method: 'GET' }), options);
}

async function fetchDuffelFlightsIfReady(params: {
  slices: Array<{ origin: string; destination: string; departureDate: string }>;
  returnDate?: string;
  tripType: 'oneway' | 'roundway' | 'multicity';
  cabinClass: string;
  adults: number;
  children?: number;
  infants?: number;
  multiLegs?: MultiCityLegInput[];
}): Promise<{
  flights: FlightResult[];
  offerRequestId?: string;
  liveMode: boolean;
  totalOffersReceived: number;
  slotUsed: InternalCredentialSlot | null;
  failoverTriggered: boolean;
  failoverNote?: string;
  errorMessage?: string;
}> {
  if (!hasAnyHealthySlot('duffel')) {
    return {
      flights: [],
      liveMode: false,
      totalOffersReceived: 0,
      slotUsed: null,
      failoverTriggered: false,
    };
  }

  let payloadJson: string;
  try {
    const requestPayload = buildDuffelOfferRequestBody({
      slices: params.slices,
      adults: params.adults,
      children: params.children,
      infants: params.infants,
      cabinClass: params.cabinClass,
      maxConnections: 1,
    });
    payloadJson = JSON.stringify(requestPayload);
  } catch (err) {
    return {
      flights: [],
      liveMode: false,
      totalOffersReceived: 0,
      slotUsed: null,
      failoverTriggered: false,
      errorMessage: err instanceof Error ? err.message : 'Invalid flight search request.',
    };
  }

  const url = `${DUFFEL_API_BASE}/air/offer_requests?return_offers=true&supplier_timeout=18000`;
  const resp = await executePooledHttpRequest(
    'duffel',
    (slot) => ({
      url,
      method: 'POST',
      headers: buildDuffelHeaders(slot.secret),
      body: payloadJson,
    }),
    { timeoutMs: 22000 },
  );

  if (!resp.ok || !resp.json) {
    const parsedErr = parseDuffelErrors(resp.json);
    return {
      flights: [],
      liveMode: false,
      totalOffersReceived: 0,
      slotUsed: resp.slotUsed,
      failoverTriggered: resp.failoverTriggered,
      failoverNote: resp.failoverNote,
      errorMessage: parsedErr.message,
    };
  }

  const payingTravelers = Math.max(1, (params.adults || 1) + (params.children || 0));
  const normalized = normalizeDuffelOffers(resp.json, {
    origin: params.slices[0]?.origin,
    destination: params.slices[0]?.destination,
    departureDate: params.slices[0]?.departureDate,
    returnDate: params.returnDate,
    tripType: params.tripType,
    cabinClass: params.cabinClass,
    travelersCount: payingTravelers,
    multiLegs: params.multiLegs,
    maxResults: 60,
  });

  return {
    flights: excludeDuffelAirwaysFlights(normalized.flights),
    offerRequestId: normalized.offerRequestId,
    liveMode: normalized.liveMode,
    totalOffersReceived: normalized.totalOffersReceived,
    slotUsed: resp.slotUsed,
    failoverTriggered: resp.failoverTriggered,
    failoverNote: resp.failoverNote,
  };
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');

  interface StagedPdfPreviewField {
    label: string;
    value: string;
  }
  interface StagedPdfPreviewData {
    title: string;
    subtitle: string;
    badge: string;
    amountLabel?: string;
    amountValue?: string;
    fields: StagedPdfPreviewField[];
    footerNote?: string;
  }
  const escapeHtmlServer = (val: unknown): string =>
    String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const stagedPdfStore = new Map<
    string,
    { buffer: Buffer; fileName: string; preview?: StagedPdfPreviewData; expiresAt: number }
  >();
  const purgeExpiredPdfs = () => {
    const now = Date.now();
    for (const [k, v] of stagedPdfStore.entries()) {
      if (v.expiresAt <= now) stagedPdfStore.delete(k);
    }
    while (stagedPdfStore.size > 40) {
      const oldestKey = stagedPdfStore.keys().next().value;
      if (!oldestKey) break;
      stagedPdfStore.delete(oldestKey);
    }
  };

  app.post('/api/pdf-stage', express.json({ limit: '6mb' }), (req: Request, res: Response) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const rawName = typeof body.fileName === 'string' ? body.fileName.trim() : 'document.pdf';
      const safeBaseName = rawName.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'document.pdf';
      const fileName = safeBaseName.toLowerCase().endsWith('.pdf') ? safeBaseName : `${safeBaseName}.pdf`;
      const rawB64 = typeof body.pdfBase64 === 'string' ? body.pdfBase64.trim() : '';
      const cleanB64 = rawB64.replace(/^data:application\/pdf[^,]*,/, '');
      if (!cleanB64 || cleanB64.length > 8_000_000) {
        return res.status(400).json({ error: 'Invalid or oversized PDF payload.' });
      }
      const buffer = Buffer.from(cleanB64, 'base64');
      if (buffer.length < 100 || buffer.length > 6_000_000 || buffer.subarray(0, 4).toString('ascii') !== '%PDF') {
        return res.status(400).json({ error: 'Invalid PDF header.' });
      }

      let preview: StagedPdfPreviewData | undefined;
      if (body.preview && typeof body.preview === 'object') {
        const rawPrev = body.preview as Record<string, unknown>;
        const rawFields = Array.isArray(rawPrev.fields) ? rawPrev.fields : [];
        preview = {
          title: String(rawPrev.title || fileName).slice(0, 160),
          subtitle: String(rawPrev.subtitle || '').slice(0, 240),
          badge: String(rawPrev.badge || 'OFFICIAL DOCUMENT').slice(0, 80),
          amountLabel: rawPrev.amountLabel ? String(rawPrev.amountLabel).slice(0, 80) : undefined,
          amountValue: rawPrev.amountValue ? String(rawPrev.amountValue).slice(0, 80) : undefined,
          footerNote: rawPrev.footerNote ? String(rawPrev.footerNote).slice(0, 320) : undefined,
          fields: rawFields
            .filter((f): f is Record<string, unknown> => Boolean(f && typeof f === 'object'))
            .slice(0, 18)
            .map((f) => ({
              label: String(f.label || '').slice(0, 80),
              value: String(f.value || '').slice(0, 220),
            })),
        };
      }

      purgeExpiredPdfs();
      const token = crypto.randomBytes(16).toString('hex');
      stagedPdfStore.set(token, {
        buffer,
        fileName,
        preview,
        expiresAt: Date.now() + 10 * 60 * 1000,
      });
      return res.json({
        ok: true,
        token,
        downloadUrl: `/api/pdf-file/${token}?download=1`,
        inlineUrl: `/api/pdf-file/${token}`,
        printUrl: `/api/pdf-print/${token}`,
      });
    } catch {
      return res.status(500).json({ error: 'Unable to stage PDF file.' });
    }
  });

  app.get('/api/pdf-file/:token', (req: Request, res: Response) => {
    purgeExpiredPdfs();
    const token = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{16,64}$/i.test(token)) {
      return res.status(400).send('Invalid document token');
    }
    const entry = stagedPdfStore.get(token);
    if (!entry) {
      return res.status(404).send('PDF link expired. Please generate the document again.');
    }
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', String(entry.buffer.length));
    res.setHeader('Content-Disposition', `${disposition}; filename="${entry.fileName}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.send(entry.buffer);
  });

  app.get('/api/pdf-print/:token', (req: Request, res: Response) => {
    purgeExpiredPdfs();
    const token = String(req.params.token || '').trim();
    if (!/^[a-f0-9]{16,64}$/i.test(token)) {
      return res.status(400).send('Invalid document token');
    }
    const entry = stagedPdfStore.get(token);
    if (!entry) {
      return res.status(404).send('Document link expired. Please return to the app and tap PDF or Print again.');
    }
    const prev = entry.preview ?? {
      title: entry.fileName,
      subtitle: 'Maliha Travels International (MTI)',
      badge: 'OFFICIAL DOCUMENT',
      fields: [{ label: 'File Name', value: entry.fileName }],
    };
    const rowsHtml = prev.fields
      .map(
        (f) => `
          <div class="field-card">
            <div class="field-lbl">${escapeHtmlServer(f.label)}</div>
            <div class="field-val">${escapeHtmlServer(f.value)}</div>
          </div>`,
      )
      .join('');

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtmlServer(prev.title)} - Print & Save</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      background: #f1f5f9;
      color: #0f172a;
      padding: 16px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .toolbar {
      max-width: 780px;
      margin: 0 auto 14px;
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
      justify-content: space-between;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 14px;
      padding: 12px 16px;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border-radius: 10px;
      padding: 10px 16px;
      font-size: 13px;
      font-weight: 800;
      text-decoration: none;
      cursor: pointer;
      border: none;
    }
    .btn-primary { background: linear-gradient(90deg, #059669, #0d9488); color: #ffffff; }
    .btn-print { background: linear-gradient(90deg, #00026e, #1d4ed8); color: #ffffff; }
    .btn-outline { background: #ffffff; color: #00026e; border: 1px solid #cbd5e1; }
    .sheet {
      max-width: 780px;
      margin: 0 auto;
      background: #ffffff;
      border-radius: 18px;
      overflow: hidden;
      border: 1px solid #cbd5e1;
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.08);
    }
    .ribbon {
      height: 7px;
      background: linear-gradient(90deg, #00026e, #2563eb, #0ea5e9, #10b981, #fccd03, #f59e0b);
    }
    .hero {
      background: linear-gradient(125deg, #00026e 0%, #1d4ed8 58%, #0d9488 100%);
      color: #ffffff;
      padding: 20px 22px;
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    .badge {
      display: inline-block;
      background: #fccd03;
      color: #00026e;
      font-size: 11px;
      font-weight: 800;
      padding: 4px 10px;
      border-radius: 999px;
      letter-spacing: 0.05em;
      text-transform: uppercase;
    }
    .hero h1 { margin: 8px 0 4px; font-size: 20px; line-height: 1.25; }
    .hero p { margin: 0; font-size: 12px; color: #e0f2fe; }
    .amt-box {
      background: rgba(255,255,255,0.14);
      border: 1px solid rgba(255,255,255,0.3);
      border-radius: 12px;
      padding: 10px 14px;
      text-align: right;
    }
    .amt-box .lbl { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #fde047; }
    .amt-box .val { font-size: 20px; font-weight: 900; margin-top: 2px; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 10px;
      padding: 18px 22px;
    }
    .field-card {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 10px 12px;
    }
    .field-lbl {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      color: #64748b;
      letter-spacing: 0.04em;
    }
    .field-val {
      margin-top: 3px;
      font-size: 13px;
      font-weight: 700;
      color: #00026e;
      word-break: break-word;
    }
    .footer-note {
      margin: 0 22px 20px;
      padding: 12px 14px;
      border-radius: 10px;
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      font-size: 12px;
      color: #065f46;
      font-weight: 600;
    }
    @media print {
      @page { size: A4 portrait; margin: 10mm; }
      body { background: #ffffff; padding: 0; }
      .toolbar { display: none !important; }
      .sheet { box-shadow: none; border: 1px solid #cbd5e1; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <strong style="font-size:13px;color:#00026e;">Maliha Travels International (MTI) · Document Terminal</strong>
    <div style="display:flex;flex-wrap:wrap;gap:8px;">
      <button type="button" class="btn btn-print" onclick="window.print()">Print Now</button>
      <a class="btn btn-primary" href="/api/pdf-file/${token}?download=1" download="${escapeHtmlServer(entry.fileName)}">Download PDF</a>
      <a class="btn btn-outline" href="/api/pdf-file/${token}">View Raw PDF</a>
    </div>
  </div>
  <main class="sheet">
    <div class="ribbon"></div>
    <div class="hero">
      <div>
        <span class="badge">${escapeHtmlServer(prev.badge)}</span>
        <h1>${escapeHtmlServer(prev.title)}</h1>
        <p>${escapeHtmlServer(prev.subtitle)}</p>
      </div>
      ${
        prev.amountValue
          ? `<div class="amt-box"><div class="lbl">${escapeHtmlServer(prev.amountLabel || 'Amount')}</div><div class="val">${escapeHtmlServer(prev.amountValue)}</div></div>`
          : ''
      }
    </div>
    <div class="grid">${rowsHtml}</div>
    ${prev.footerNote ? `<div class="footer-note">${escapeHtmlServer(prev.footerNote)}</div>` : ''}
  </main>
  <script>
    if (new URLSearchParams(window.location.search).get('autoprint') === '1') {
      window.addEventListener('load', function () {
        setTimeout(function () { try { window.print(); } catch (e) {} }, 250);
      });
    }
  </script>
</body>
</html>`;

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(html);
  });

  app.use(express.json({ limit: '512kb' }));
  registerAuthAndAppRoutes(app, {
    verifyFirebaseToken,
    bootstrapAdminEmails: BOOTSTRAP_ADMIN_EMAILS,
  });
  void ensureNeonHydrated();

  app.get('/api/health', (_req: Request, res: Response) => {
    const pool = getPoolSummary();
    res.json({
      ok: true,
      duffelConfigured: hasAnyConfiguredSlot('duffel'),
      bookingConfigured: hasAnyConfiguredSlot('booking'),
      apihiverConfigured: hasAnyConfiguredSlot('apihiver'),
      engineMode: pool.configuredSlots > 1 ? 'multi_key_pool' : 'duffel_primary',
      routingMode: pool.routingMode,
      autoFailover: pool.autoFailover,
      configuredSlots: pool.configuredSlots,
      healthySlots: pool.healthySlots,
      exhaustedSlots: pool.exhaustedSlots,
    });
  });

  const resolveMtiApkPath = (): string | null => {
    const candidates = [
      path.resolve(__dirname, 'android/app/build/outputs/apk/release/maliha-travels-mti.apk'),
      path.resolve(__dirname, 'public/downloads/maliha-travels-mti.apk'),
    ];
    return candidates.find((p) => fs.existsSync(p)) ?? null;
  };

  app.get('/api/app/apk/info', (_req: Request, res: Response) => {
    try {
      const apkFile = resolveMtiApkPath();
      const kotlinDir = path.resolve(__dirname, 'android/app/src/main/java/com/malihatravels/app');
      const kotlinFiles = fs.existsSync(kotlinDir)
        ? fs
            .readdirSync(kotlinDir)
            .filter((f) => f.endsWith('.kt'))
            .sort()
        : [];

      if (!apkFile) {
        return res.status(404).json({
          ok: false,
          available: false,
          error: 'APK file not found. Run bash android/build-apk.sh to build it.',
        });
      }

      const stat = fs.statSync(apkFile);
      const buffer = fs.readFileSync(apkFile);
      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
      const sizeKb = Math.round(stat.size / 1024);
      const sizeFormatted =
        stat.size >= 1024 * 1024
          ? `${(stat.size / (1024 * 1024)).toFixed(2)} MB`
          : `${sizeKb} KB`;

      return res.json({
        ok: true,
        available: true,
        appName: 'Maliha Travels (MTI)',
        fileName: 'Maliha-Travels-MTI-v2.5.1.apk',
        packageName: 'com.malihatravels.app',
        versionName: '2.5.1',
        versionCode: 251,
        minAndroid: 'Android 7.0+ (API 24)',
        targetAndroid: 'Android 15 (API 35)',
        language: 'Kotlin (.kt)',
        signature: 'APK Signature Scheme v2 + v3 (RSA-2048)',
        sizeBytes: stat.size,
        sizeFormatted,
        sha256,
        builtAt: stat.mtime.toISOString(),
        liveAppUrl: 'https://ais-pre-peb3lzmfnlmry6k7akp6ry-1023098703070.asia-southeast1.run.app/',
        downloadUrl: '/api/app/apk/download',
        staticUrl: '/downloads/maliha-travels-mti.apk',
        sourcePath: 'android/app/build/outputs/apk/release/maliha-travels-mti.apk',
        kotlinFiles,
      });
    } catch {
      return res.status(500).json({ ok: false, available: false, error: 'Failed to inspect APK metadata.' });
    }
  });

  app.get('/api/app/apk/download', (_req: Request, res: Response) => {
    const apkFile = resolveMtiApkPath();
    if (!apkFile) {
      return res.status(404).json({ error: 'APK file not found.' });
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="Maliha-Travels-MTI-v2.5.1.apk"');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(apkFile);
  });

  const resolveMtiDesktopExePath = (): string | null => {
    const candidates = [
      path.resolve(__dirname, 'desktop/windows/build/Maliha-Travels-MTI-Setup-v2.5.2.exe'),
      path.resolve(__dirname, 'public/downloads/maliha-travels-mti-desktop.exe'),
    ];
    return candidates.find((p) => fs.existsSync(p)) ?? null;
  };

  app.get('/api/app/desktop/info', (_req: Request, res: Response) => {
    try {
      const exeFile = resolveMtiDesktopExePath();
      if (!exeFile) {
        return res.status(404).json({
          ok: false,
          available: false,
          error: 'Windows .exe file not found. Run bash desktop/windows/build-win-exe.sh to build it.',
        });
      }
      const stat = fs.statSync(exeFile);
      const buffer = fs.readFileSync(exeFile);
      const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
      const sizeKb = Math.round(stat.size / 1024);
      const sizeFormatted =
        stat.size >= 1024 * 1024
          ? `${(stat.size / (1024 * 1024)).toFixed(2)} MB`
          : `${sizeKb} KB`;

      return res.json({
        ok: true,
        available: true,
        appName: 'Maliha Travels International — MTI Desktop',
        fileName: 'Maliha-Travels-MTI-Setup-v2.5.2.exe',
        versionName: '2.5.2',
        versionCode: 252,
        platform: 'Windows 10 / 11',
        architecture: '64-bit (x86-64 PE32+ GUI)',
        language: 'Go + Win32 + DWM Animated Titlebar API',
        installMode: 'Per-User AppData + Multi-Res Logo + Desktop & Start Menu Shortcuts + Uninstall Entry',
        sizeBytes: stat.size,
        sizeFormatted,
        sha256,
        builtAt: stat.mtime.toISOString(),
        liveAppUrl: 'https://ais-pre-peb3lzmfnlmry6k7akp6ry-1023098703070.asia-southeast1.run.app/',
        downloadUrl: '/api/app/desktop/download',
        staticUrl: '/downloads/maliha-travels-mti-desktop.exe',
        sourcePath: 'desktop/windows/build/Maliha-Travels-MTI-Setup-v2.5.2.exe',
      });
    } catch {
      return res.status(500).json({ ok: false, available: false, error: 'Failed to inspect Windows .exe metadata.' });
    }
  });

  app.get('/api/app/desktop/download', (_req: Request, res: Response) => {
    const exeFile = resolveMtiDesktopExePath();
    if (!exeFile) {
      return res.status(404).json({ error: 'Windows .exe file not found.' });
    }
    res.setHeader('Content-Type', 'application/vnd.microsoft.portable-executable');
    res.setHeader('Content-Disposition', 'attachment; filename="Maliha-Travels-MTI-Setup-v2.5.2.exe"');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.sendFile(exeFile);
  });

  const renderAirlineLogoSvgFallback = (code: string): Buffer => {
    const palettes: Array<[string, string, string]> = [
      ['#00026E', '#1D4ED8', '#FCCD03'],
      ['#0F172A', '#0369A1', '#38BDF8'],
      ['#7C2D12', '#C2410C', '#FDE047'],
      ['#14532D', '#15803D', '#FEF08A'],
      ['#4C1D95', '#6D28D9', '#FDE68A'],
      ['#881337', '#BE123C', '#FCD34D'],
      ['#134E4A', '#0F766E', '#FDE047'],
    ];
    const sum = code.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const [c1, c2, accent] = palettes[sum % palettes.length];
    const safeCode = code.replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'MTI';
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c1}"/>
      <stop offset="100%" stop-color="${c2}"/>
    </linearGradient>
  </defs>
  <rect width="96" height="96" rx="22" fill="url(#g)"/>
  <path d="M20 74 L48 16 L76 16 L54 74 Z" fill="${accent}" opacity="0.24"/>
  <path d="M14 60 L82 36 L60 62 Z" fill="#ffffff" opacity="0.25"/>
  <text x="48" y="57" text-anchor="middle" fill="#FFFFFF" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" font-weight="900" font-size="30" letter-spacing="1">${safeCode}</text>
</svg>`;
    return Buffer.from(svg, 'utf-8');
  };

  const resolveAndSendAirlineLogo = async (rawCode: string, res: Response) => {
    const raw = String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^[A-Z0-9]{2,3}$/.test(raw)) {
      return res.status(400).json({ error: 'Invalid airline code' });
    }
    const resolved = resolveAirlineCodeForBooking({ airlineCode: raw });
    const clean = resolved !== 'MT' ? resolved : raw.slice(0, 2);

    const cached = airlineLogoCache.get(clean);
    if (cached) {
      res.setHeader('Content-Type', cached.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(cached.data);
    }

    const airlinesDir = path.resolve(__dirname, 'public', 'assets', 'airlines');
    for (const ext of ['svg', 'png'] as const) {
      const localFile = path.join(airlinesDir, `${clean}.${ext}`);
      if (fs.existsSync(localFile)) {
        const buf = fs.readFileSync(localFile);
        const contentType = ext === 'svg' ? 'image/svg+xml' : 'image/png';
        airlineLogoCache.set(clean, { contentType, data: buf });
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        return res.send(buf);
      }
    }

    // Never hit third-party CDNs for Air Astra (2A) because Aviasales maps 2A to Deutsche Bahn (DB).
    const remoteUrls =
      clean === '2A'
        ? []
        : [
            `https://assets.duffel.com/img/airlines/for-light-background/full-color-logo/${clean}.svg`,
            `https://pics.avs.io/400/400/${clean}.png`,
            `https://images.kiwi.com/airlines/128x128/${clean}.png`,
          ];

    for (const url of remoteUrls) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3200);
      try {
        const upstream = await fetch(url, {
          signal: controller.signal,
          headers: { 'User-Agent': 'Mozilla/5.0 MTI-TravelOps/1.0' },
        });
        if (upstream.ok) {
          const contentType = upstream.headers.get('content-type') || 'image/png';
          if (contentType.startsWith('image/')) {
            const arrBuf = await upstream.arrayBuffer();
            const buf = Buffer.from(arrBuf);
            if (buf.length > 420) {
              airlineLogoCache.set(clean, { contentType, data: buf });
              res.setHeader('Content-Type', contentType);
              res.setHeader('Cache-Control', 'public, max-age=86400');
              return res.send(buf);
            }
          }
        }
      } catch {
        // try next upstream logo CDN
      } finally {
        clearTimeout(timer);
      }
    }

    const svgBuf = renderAirlineLogoSvgFallback(clean);
    airlineLogoCache.set(clean, { contentType: 'image/svg+xml', data: svgBuf });
    res.setHeader('Content-Type', 'image/svg+xml');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(svgBuf);
  };

  app.get('/api/airline-logo/:code', async (req: Request, res: Response) => {
    return resolveAndSendAirlineLogo(String(req.params.code || ''), res);
  });

  app.get('/assets/airlines/:file', async (req: Request, res: Response) => {
    const fileParam = String(req.params.file || '').trim();
    const match = fileParam.match(/^([A-Za-z0-9-]{2,20})\.(png|svg)$/i);
    if (!match) {
      return res.status(404).end();
    }
    const cleanStem = match[1].toUpperCase();
    const airlinesDir = path.resolve(__dirname, 'public', 'assets', 'airlines');
    const exactFile = path.join(airlinesDir, `${cleanStem}.${match[2].toLowerCase()}`);
    if (fs.existsSync(exactFile)) {
      res.setHeader('Content-Type', match[2].toLowerCase() === 'svg' ? 'image/svg+xml' : 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(fs.readFileSync(exactFile));
    }
    return resolveAndSendAirlineLogo(cleanStem.slice(0, 3), res);
  });

  app.get('/api/flights/airports', async (req: Request, res: Response) => {
    const queryText = cleanQueryText(req.query.query ?? req.query.q, 40);
    const { airports: localMatches, matchedAirlines } = searchIataAirportsAndAirlines(queryText, 40);
    const hasHealthyDuffel = hasAnyHealthySlot('duffel');
    const hasHealthyApiHiver = hasAnyHealthySlot('apihiver');

    if (queryText.length < 2 || (!hasHealthyDuffel && !hasHealthyApiHiver)) {
      return res.json({
        source: hasAnyConfiguredSlot('duffel') ? 'duffel_local_cache' : hasAnyConfiguredSlot('apihiver') ? 'apihiver_local_cache' : 'catalog_fallback',
        duffelConfigured: hasAnyConfiguredSlot('duffel'),
        apihiverConfigured: hasAnyConfiguredSlot('apihiver'),
        locations: localMatches,
        airlines: matchedAirlines,
      });
    }

    const localAsLocations: AirportLocation[] = localMatches.map((a) => ({
      ...a,
      source: 'local',
    }));

    // Primary airport suggestions via Duffel GET /places/suggestions
    if (hasHealthyDuffel) {
      const duffelRes = await executePooledHttpGet(
        'duffel',
        (slot) => ({
          url: `${DUFFEL_API_BASE}/places/suggestions?query=${encodeURIComponent(queryText)}`,
          headers: buildDuffelHeaders(slot.secret),
        }),
        { timeoutMs: 4500 },
      );
      const duffelAirports = duffelRes.ok ? normalizeDuffelPlaceSuggestions(duffelRes.json) : [];
      if (duffelAirports.length > 0) {
        for (const loc of duffelAirports) {
          const code = (loc.code || '').trim().toUpperCase();
          const cc = (loc.countryCode || '').trim().toUpperCase();
          if (code && cc.length === 2) {
            airportCountryRuntimeCache.set(code, cc);
          }
        }
        const mergedLocations = mergeAirportLocations(duffelAirports, localAsLocations, 40);
        return res.json({
          source: 'duffel',
          duffelConfigured: true,
          apihiverConfigured: hasAnyConfiguredSlot('apihiver'),
          locations: mergedLocations,
          airlines: matchedAirlines.slice(0, 20),
        });
      }
    }

    if (!hasHealthyApiHiver) {
      return res.json({
        source: 'catalog_fallback',
        duffelConfigured: hasAnyConfiguredSlot('duffel'),
        apihiverConfigured: hasAnyConfiguredSlot('apihiver'),
        locations: localMatches,
        airlines: matchedAirlines,
      });
    }

    const [airportsPayload, airlinesPayload] = await Promise.all([
      fetchApiHiverJson(buildApiHiverQueryUrl('airports', queryText), 4500),
      fetchApiHiverJson(buildApiHiverQueryUrl('airlines', queryText), 4500),
    ]);

    const apiHiverAirports = normalizeApiHiverAirportsResponse(airportsPayload.json).map(apiHiverAirportToLocation);
    const apiHiverAirlines = normalizeApiHiverAirlinesResponse(airlinesPayload.json);

    const mergedLocations = mergeAirportLocations(apiHiverAirports, localAsLocations, 40);

    const mergedAirlinesMap = new Map<string, Record<string, unknown>>();
    for (const al of matchedAirlines) {
      mergedAirlinesMap.set(al.code.toUpperCase(), { ...al, active: true, source: 'local' });
    }
    for (const al of apiHiverAirlines) {
      const key = al.iata.toUpperCase();
      const existing = mergedAirlinesMap.get(key) || {};
      mergedAirlinesMap.set(key, {
        ...existing,
        code: key,
        iata: key,
        icao: al.icao || existing.icao,
        name: al.name || existing.name,
        alias: al.alias,
        callsign: al.callsign,
        country: al.country || existing.country,
        active: al.active,
        source: 'apihiver',
      });
    }

    return res.json({
      source: apiHiverAirports.length > 0 || apiHiverAirlines.length > 0 ? 'apihiver' : 'catalog_fallback',
      duffelConfigured: hasAnyConfiguredSlot('duffel'),
      apihiverConfigured: hasAnyConfiguredSlot('apihiver'),
      locations: mergedLocations,
      airlines: [...mergedAirlinesMap.values()].slice(0, 20),
    });
  });

  app.get('/api/flights/offers/:id', async (req: Request, res: Response) => {
    const offerId = cleanQueryText(req.params.id, 64);
    if (!DUFFEL_OFFER_ID_REGEX.test(offerId)) {
      return res.status(400).json({ error: 'Invalid Duffel offer identifier.' });
    }
    if (!hasAnyHealthySlot('duffel')) {
      return res.status(503).json({ error: 'Duffel flight API is not configured on the server.' });
    }
    const resp = await executePooledHttpGet(
      'duffel',
      (slot) => ({
        url: `${DUFFEL_API_BASE}/air/offers/${encodeURIComponent(offerId)}`,
        headers: buildDuffelHeaders(slot.secret),
      }),
      { timeoutMs: 8000 },
    );
    if (!resp.ok || !resp.json) {
      const parsed = parseDuffelErrors(resp.json);
      return res.status(resp.status && resp.status >= 400 ? resp.status : 502).json({
        error: parsed.message,
        code: parsed.code,
      });
    }
    const dataObj = (resp.json as { data?: unknown }).data ?? resp.json;
    return res.json({ ok: true, source: 'duffel', offer: dataObj });
  });

  app.get('/api/flights/gds-lookup', async (req: Request, res: Response) => {
    const origin = cleanQueryText(req.query.origin, 3).toUpperCase();
    const destination = cleanQueryText(req.query.destination, 3).toUpperCase();
    const airlinesRaw = cleanQueryText(req.query.airlines, 80);
    const airlineCodes = airlinesRaw
      .split(',')
      .map((s) => s.trim().toUpperCase().replace(/[^A-Z0-9]/g, ''))
      .filter((s) => /^[A-Z0-9]{2,3}$/.test(s))
      .slice(0, 8);

    let originInfo: ApiHiverAirportSummary | null = null;
    let destInfo: ApiHiverAirportSummary | null = null;
    const airlines: ApiHiverAirlineSummary[] = [];

    if (hasAnyHealthySlot('apihiver')) {
      await Promise.all([
        IATA_REGEX.test(origin)
          ? fetchApiHiverJson(buildApiHiverDetailUrl('airports', origin), 3500).then((r) => {
              originInfo = normalizeApiHiverAirport(r.json);
            })
          : Promise.resolve(),
        IATA_REGEX.test(destination)
          ? fetchApiHiverJson(buildApiHiverDetailUrl('airports', destination), 3500).then((r) => {
              destInfo = normalizeApiHiverAirport(r.json);
            })
          : Promise.resolve(),
        ...airlineCodes.map(async (code) => {
          const r = await fetchApiHiverJson(buildApiHiverDetailUrl('airlines', code), 3500);
          const single = normalizeApiHiverAirline(r.json);
          const list = normalizeApiHiverAirlinesResponse(r.json);
          const match = single || list[0];
          if (match) airlines.push(match);
        }),
      ]);
    }

    return res.json({
      source: originInfo || destInfo || airlines.length > 0 ? 'apihiver' : 'catalog_fallback',
      apihiverConfigured: hasAnyConfiguredSlot('apihiver'),
      host: APIHIVER_AIRPORT_AIRLINE_HOST,
      origin: originInfo,
      destination: destInfo,
      airlines,
    });
  });

  app.get('/api/flights/search', async (req: Request, res: Response) => {
    const tripType = cleanQueryText(req.query.tripType || (req.query.returnDate ? 'roundway' : 'oneway'), 16).toLowerCase();
    const cabinClassRaw = cleanQueryText(req.query.cabinClass || 'ECO', 6).toUpperCase();
    const cabinClass = ['ECO', 'PEC', 'BUS', 'FST'].includes(cabinClassRaw) ? cabinClassRaw : 'ECO';
    const adults = Math.min(9, Math.max(1, Math.floor(Number(req.query.adults || 1) || 1)));
    const children = Math.min(Math.max(0, 9 - adults), Math.max(0, Math.floor(Number(req.query.children || 0) || 0)));
    const infants = Math.min(adults, Math.max(0, Math.floor(Number(req.query.infants || 0) || 0)));

    if (tripType === 'multicity') {
      let parsedLegs: MultiCityLegInput[] = [];
      const rawLegsParam = typeof req.query.legs === 'string' ? req.query.legs : '';
      if (rawLegsParam) {
        try {
          const rawJson = JSON.parse(rawLegsParam);
          if (Array.isArray(rawJson)) {
            parsedLegs = rawJson.slice(0, 4).map((l: Record<string, unknown>) => ({
              origin: cleanQueryText(l?.origin, 3).toUpperCase(),
              destination: cleanQueryText(l?.destination, 3).toUpperCase(),
              departureDate: cleanQueryText(l?.departureDate, 10),
            }));
          }
        } catch {
          return res.status(400).json({ error: 'Multi-city legs must be a valid JSON array.' });
        }
      } else {
        const o = cleanQueryText(req.query.origin, 3).toUpperCase();
        const d = cleanQueryText(req.query.destination, 3).toUpperCase();
        const dep = cleanQueryText(req.query.departureDate, 10);
        if (o && d && dep) {
          parsedLegs = [
            { origin: o, destination: d, departureDate: dep },
            {
              origin: d,
              destination: o,
              departureDate: new Date((Date.parse(dep) || Date.now()) + 4 * 86400000).toISOString().slice(0, 10),
            },
          ];
        }
      }

      if (parsedLegs.length < 2 || parsedLegs.length > 4) {
        return res.status(400).json({ error: 'Multi-city search requires between 2 and 4 flight legs.' });
      }

      for (let i = 0; i < parsedLegs.length; i++) {
        const leg = parsedLegs[i];
        if (!IATA_REGEX.test(leg.origin) || !IATA_REGEX.test(leg.destination)) {
          return res.status(400).json({ error: `Leg ${i + 1} origin and destination must be valid 3-letter IATA airport codes.` });
        }
        if (leg.origin === leg.destination) {
          return res.status(400).json({ error: `Leg ${i + 1} origin and destination airports cannot be the same.` });
        }
        if (!DATE_REGEX.test(leg.departureDate)) {
          return res.status(400).json({ error: `Leg ${i + 1} departure date must be in YYYY-MM-DD format.` });
        }
      }

      const duffelAttempt = await fetchDuffelFlightsIfReady({
        slices: parsedLegs,
        tripType: 'multicity',
        cabinClass,
        adults,
        children,
        infants,
        multiLegs: parsedLegs,
      });

      const filteredDuffelFlights = excludeDuffelAirwaysFlights(duffelAttempt.flights);
      const usedDuffel = filteredDuffelFlights.length > 0;
      const results = excludeDuffelAirwaysFlights(
        usedDuffel
          ? filteredDuffelFlights
          : buildMultiCityFallbackFlights({
              legs: parsedLegs,
              cabinClass,
            }),
      );
      const engineMeta: SearchEngineMeta = {
        activeProvider: usedDuffel ? 'duffel' : 'mti_gds',
        activeSlotId: usedDuffel ? duffelAttempt.slotUsed?.slotId ?? null : null,
        activeSlotLabel: usedDuffel && duffelAttempt.slotUsed
          ? `${duffelAttempt.slotUsed.label} (${duffelAttempt.slotUsed.maskedFingerprint})`
          : 'MTI Multi-Channel GDS Engine',
        routingMode: poolRoutingMode,
        failoverTriggered: duffelAttempt.failoverTriggered,
        failoverNote: duffelAttempt.failoverNote,
        gdsEngine: usedDuffel
          ? 'Duffel API v2 · NDC & GDS Aggregator'
          : 'Sabre Red 360 · IATA NDC 21.3 · Global GDS',
        checkedAt: new Date().toISOString(),
      };
      return res.json({
        source: usedDuffel ? 'duffel' : 'catalog_fallback',
        live: usedDuffel,
        duffelOfferRequestId: duffelAttempt.offerRequestId,
        duffelLiveMode: usedDuffel ? duffelAttempt.liveMode : false,
        duffelConfigured: hasAnyConfiguredSlot('duffel'),
        gdsEngine: engineMeta.gdsEngine,
        engineMeta,
        tripType: 'multicity',
        legsCount: parsedLegs.length,
        totalCount: results.length,
        results,
      });
    }

    const origin = cleanQueryText(req.query.origin, 3).toUpperCase();
    const destination = cleanQueryText(req.query.destination, 3).toUpperCase();
    const departureDate = cleanQueryText(req.query.departureDate, 10);
    const returnDate = cleanQueryText(req.query.returnDate, 10);

    if (!IATA_REGEX.test(origin) || !IATA_REGEX.test(destination)) {
      return res.status(400).json({ error: 'Origin and destination must be valid 3-letter IATA airport codes.' });
    }
    if (origin === destination) {
      return res.status(400).json({ error: 'Origin and destination airports cannot be the same.' });
    }
    if (!DATE_REGEX.test(departureDate)) {
      return res.status(400).json({ error: 'Departure date must be in YYYY-MM-DD format.' });
    }
    if (returnDate && !DATE_REGEX.test(returnDate)) {
      return res.status(400).json({ error: 'Return date must be in YYYY-MM-DD format.' });
    }

    const isRoundWay = tripType === 'roundway' || Boolean(returnDate);
    const effectiveReturnDate = isRoundWay
      ? returnDate ||
        new Date((Date.parse(departureDate) || Date.now()) + 4 * 86400000).toISOString().slice(0, 10)
      : '';

    const slices = isRoundWay
      ? [
          { origin, destination, departureDate },
          { origin: destination, destination: origin, departureDate: effectiveReturnDate },
        ]
      : [{ origin, destination, departureDate }];

    const duffelAttempt = await fetchDuffelFlightsIfReady({
      slices,
      returnDate: effectiveReturnDate,
      tripType: isRoundWay ? 'roundway' : 'oneway',
      cabinClass,
      adults,
      children,
      infants,
    });

    const filteredDuffelFlights = excludeDuffelAirwaysFlights(duffelAttempt.flights);
    for (const f of filteredDuffelFlights) {
      if (f.origin && f.routeOriginCountryCode) {
        airportCountryRuntimeCache.set(f.origin.toUpperCase(), f.routeOriginCountryCode.toUpperCase());
      }
      if (f.destination && f.routeDestCountryCode) {
        airportCountryRuntimeCache.set(f.destination.toUpperCase(), f.routeDestCountryCode.toUpperCase());
      }
    }

    const originCountryCode = resolveAirportCountryCode(
      origin,
      filteredDuffelFlights.find((f) => f.routeOriginCountryCode)?.routeOriginCountryCode,
      airportCountryRuntimeCache,
    );
    const destCountryCode = resolveAirportCountryCode(
      destination,
      filteredDuffelFlights.find((f) => f.routeDestCountryCode)?.routeDestCountryCode,
      airportCountryRuntimeCache,
    );
    const isDomesticRoute = Boolean(originCountryCode && destCountryCode && originCountryCode === destCountryCode);
    const usedDuffel = filteredDuffelFlights.length > 0;

    const MIN_RICH_RESULTS = 28;
    let supplementedHomeFlights = false;
    let combinedFlights: FlightResult[];

    if (!usedDuffel) {
      combinedFlights = buildFallbackFlights({
        origin,
        destination,
        departureDate,
        returnDate: effectiveReturnDate,
        tripType: isRoundWay ? 'roundway' : 'oneway',
        cabinClass,
        originCountryCode,
        destCountryCode,
        minResults: MIN_RICH_RESULTS,
        expandSchedules: true,
        maxResults: 110,
      });
    } else {
      const rankedDuffel = annotateAndRankFlights(
        filteredDuffelFlights,
        origin,
        destination,
        originCountryCode,
        destCountryCode,
        airportCountryRuntimeCache,
      );
      const homeCountDuffel = rankedDuffel.filter((f) => f.carrierPriority === 'home').length;
      const nearbyCountDuffel = rankedDuffel.filter((f) => f.carrierPriority === 'nearby').length;
      const nearbyDirectDuffel = rankedDuffel.filter((f) => f.carrierPriority === 'nearby' && (f.stops ?? 0) === 0).length;
      const globalCountDuffel = rankedDuffel.filter((f) => f.carrierPriority === 'global' || !f.carrierPriority).length;
      const shouldSupplement =
        rankedDuffel.length < MIN_RICH_RESULTS ||
        (Boolean(originCountryCode) && homeCountDuffel < 3) ||
        nearbyCountDuffel < 4 ||
        nearbyDirectDuffel < 4 ||
        globalCountDuffel < 4;

      if (shouldSupplement) {
        const existingAirlineCounts = new Map<string, number>();
        for (const f of rankedDuffel) {
          const ac = (f.airlineCode || '').toUpperCase();
          if (ac) existingAirlineCounts.set(ac, (existingAirlineCounts.get(ac) || 0) + 1);
        }
        const saturatedCodes = Array.from(existingAirlineCounts.entries())
          .filter(([, count]) => count >= 3)
          .map(([code]) => code);

        const targetSupplementTotal = Math.max(MIN_RICH_RESULTS, rankedDuffel.length + 14);
        const supplement = excludeDuffelAirwaysFlights(
          buildFallbackFlights({
            origin,
            destination,
            departureDate,
            returnDate: effectiveReturnDate,
            tripType: isRoundWay ? 'roundway' : 'oneway',
            cabinClass,
            originCountryCode,
            destCountryCode,
            excludeAirlineCodes: saturatedCodes,
            minResults: Math.min(40, targetSupplementTotal),
            expandSchedules: false,
          }),
        );

        const seenKeys = new Set(
          rankedDuffel.map((f) => `${f.airlineCode.toUpperCase()}|${f.flightNumber.toUpperCase()}|${f.departureTime.slice(0, 16)}`),
        );
        const mergedExtras: FlightResult[] = [];
        // Prioritize DIRECT Home -> DIRECT Nearby/EU -> Home -> Nearby/EU -> DIRECT Global -> Global
        const orderedSupplement = [
          ...supplement.filter((f) => f.carrierPriority === 'home' && (f.stops ?? 0) === 0),
          ...supplement.filter((f) => f.carrierPriority === 'nearby' && (f.stops ?? 0) === 0),
          ...supplement.filter((f) => f.carrierPriority === 'home' && (f.stops ?? 0) > 0),
          ...supplement.filter((f) => f.carrierPriority === 'nearby' && (f.stops ?? 0) > 0),
          ...supplement.filter((f) => (f.carrierPriority === 'global' || !f.carrierPriority) && (f.stops ?? 0) === 0),
          ...supplement.filter((f) => (f.carrierPriority === 'global' || !f.carrierPriority) && (f.stops ?? 0) > 0),
        ];

        for (const f of orderedSupplement) {
          const k = `${f.airlineCode.toUpperCase()}|${f.flightNumber.toUpperCase()}|${f.departureTime.slice(0, 16)}`;
          if (seenKeys.has(k)) continue;
          const ac = (f.airlineCode || '').toUpperCase();
          if ((existingAirlineCounts.get(ac) || 0) >= 4) continue;
          const totalSoFar = rankedDuffel.length + mergedExtras.length;
          const isDirect = (f.stops ?? 0) === 0;
          const needMoreHome = homeCountDuffel + mergedExtras.filter((x) => x.carrierPriority === 'home').length < 4 && f.carrierPriority === 'home';
          const needMoreNearbyDirect = nearbyDirectDuffel + mergedExtras.filter((x) => x.carrierPriority === 'nearby' && (x.stops ?? 0) === 0).length < 5 && f.carrierPriority === 'nearby' && isDirect;
          const needMoreNearby = nearbyCountDuffel + mergedExtras.filter((x) => x.carrierPriority === 'nearby').length < 6 && f.carrierPriority === 'nearby';
          const needMoreGlobal = globalCountDuffel + mergedExtras.filter((x) => x.carrierPriority === 'global' || !x.carrierPriority).length < 4 && (f.carrierPriority === 'global' || !f.carrierPriority);
          if (totalSoFar >= MIN_RICH_RESULTS + 8 && !needMoreHome && !needMoreNearbyDirect && !needMoreNearby && !needMoreGlobal) continue;
          seenKeys.add(k);
          existingAirlineCounts.set(ac, (existingAirlineCounts.get(ac) || 0) + 1);
          mergedExtras.push(f);
        }

        if (mergedExtras.length > 0) {
          supplementedHomeFlights = true;
          combinedFlights = [...rankedDuffel, ...mergedExtras];
        } else {
          combinedFlights = rankedDuffel;
        }
      } else {
        combinedFlights = rankedDuffel;
      }
    }

    const expandedFlights = expandDailyAirlineSchedules(
      excludeDuffelAirwaysFlights(combinedFlights),
      {
        departureDate,
        returnDate: effectiveReturnDate,
        maxTotalResults: 110,
        originCountryCode,
        destCountryCode,
      },
    );
    const baseFlights = annotateAndRankFlights(
      excludeDuffelAirwaysFlights(expandedFlights),
      origin,
      destination,
      originCountryCode,
      destCountryCode,
      airportCountryRuntimeCache,
    );

    const isEuRoute = isEuMemberCountry(originCountryCode) || isEuMemberCountry(destCountryCode);
    const regionLabel = isEuRoute ? 'European Union' : getCountryRegionLabel(originCountryCode || destCountryCode);
    const routeMeta: FlightRouteMeta = {
      origin,
      destination,
      originCountryCode,
      originCountry: getCountryNameFromCode(originCountryCode),
      destCountryCode,
      destCountry: getCountryNameFromCode(destCountryCode),
      isDomestic: isDomesticRoute,
      regionLabel,
      isEuRoute,
      euCarrierCount: baseFlights.filter((f) => f.isEuCarrier).length,
      homeCarrierCount: baseFlights.filter((f) => f.carrierPriority === 'home').length,
      nearbyCarrierCount: baseFlights.filter((f) => f.carrierPriority === 'nearby').length,
      globalCarrierCount: baseFlights.filter((f) => f.carrierPriority === 'global' || !f.carrierPriority).length,
      totalCount: baseFlights.length,
      supplementedHomeFlights,
    };

    const nearbyCountrySuggestions = buildNearbyCountrySuggestions({
      origin,
      destination,
      originCountryCode,
      destCountryCode,
      cabinClass,
      maxItems: 8,
      runtimeCache: airportCountryRuntimeCache,
    });

    const engineMeta: SearchEngineMeta = {
      activeProvider: usedDuffel ? 'duffel' : 'mti_gds',
      activeSlotId: usedDuffel ? duffelAttempt.slotUsed?.slotId ?? null : null,
      activeSlotLabel: usedDuffel && duffelAttempt.slotUsed
        ? `${duffelAttempt.slotUsed.label} (${duffelAttempt.slotUsed.maskedFingerprint})`
        : 'MTI Multi-Channel GDS Engine',
      routingMode: poolRoutingMode,
      failoverTriggered: duffelAttempt.failoverTriggered,
      failoverNote: duffelAttempt.failoverNote,
      gdsEngine: usedDuffel
        ? 'Duffel API v2 · NDC & GDS Aggregator'
        : 'Sabre Red 360 · IATA NDC 21.3 · Global GDS',
      checkedAt: new Date().toISOString(),
    };

    return res.json({
      source: usedDuffel ? 'duffel' : 'catalog_fallback',
      live: usedDuffel,
      duffelOfferRequestId: duffelAttempt.offerRequestId,
      duffelLiveMode: usedDuffel ? duffelAttempt.liveMode : false,
      duffelConfigured: hasAnyConfiguredSlot('duffel'),
      gdsEngine: engineMeta.gdsEngine,
      engineMeta,
      routeMeta,
      nearbyCountrySuggestions,
      tripType: isRoundWay ? 'roundway' : 'oneway',
      returnDate: effectiveReturnDate || undefined,
      totalCount: baseFlights.length,
      results: baseFlights,
    });
  });

  app.get('/api/hotels/destinations', async (req: Request, res: Response) => {
    const queryText = cleanQueryText(req.query.query, 60);
    if (queryText.length < 2) {
      return res.status(400).json({ error: 'Search query must be at least 2 characters.' });
    }

    if (hasAnyHealthySlot('booking')) {
      const url = `https://${BOOKING_HOST}/api/v1/hotels/searchDestination?query=${encodeURIComponent(queryText)}`;
      const upstream = await executePooledHttpGet('booking', (slot) => ({
        url,
        headers: {
          'x-rapidapi-key': slot.secret,
          'x-rapidapi-host': BOOKING_HOST,
        },
      }));
      if (upstream.ok && upstream.json && typeof upstream.json === 'object') {
        const dataArr = (upstream.json as Record<string, unknown>).data;
        if (Array.isArray(dataArr) && dataArr.length > 0) {
          const destinations = dataArr.slice(0, 8).map((d: Record<string, unknown>) => ({
            destId: String(d.dest_id ?? ''),
            destType: String(d.search_type ?? d.dest_type ?? 'city'),
            name: String(d.city_name ?? d.name ?? queryText),
            country: String(d.country ?? ''),
            hotelsCount: Number(d.hotels ?? 0),
          }));
          return res.json({ source: 'rapidapi', destinations });
        }
      }
    }

    const curated = searchHotelDestinations(queryText, 25).map((d) => ({
      destId: d.airportCode,
      destType: 'city',
      name: d.city,
      country: d.country,
      countryCode: d.countryCode,
      popularAreas: d.popularAreas,
      hotelsCount: 48,
    }));

    return res.json({
      source: 'catalog_fallback',
      destinations:
        curated.length > 0
          ? curated
          : [{ destId: '-782831', destType: 'city', name: queryText, country: 'International', hotelsCount: 42 }],
    });
  });

  app.get('/api/hotels/search', async (req: Request, res: Response) => {
    const city = cleanQueryText(req.query.city, 60);
    const checkInDate = cleanQueryText(req.query.checkInDate, 10);
    const checkOutDate = cleanQueryText(req.query.checkOutDate, 10);
    const adults = Math.min(9, Math.max(1, Number(req.query.adults || 2) || 2));
    const rooms = Math.min(5, Math.max(1, Number(req.query.rooms || 1) || 1));

    if (!city || city.length < 2) {
      return res.status(400).json({ error: 'Destination city name is required.' });
    }
    if (!DATE_REGEX.test(checkInDate) || !DATE_REGEX.test(checkOutDate)) {
      return res.status(400).json({ error: 'Check-in and check-out dates must be in YYYY-MM-DD format.' });
    }
    if (Date.parse(checkOutDate) <= Date.parse(checkInDate)) {
      return res.status(400).json({ error: 'Check-out date must be after check-in date.' });
    }

    const nights = computeNightsBetween(checkInDate, checkOutDate);
    let fallbackReason = hasAnyConfiguredSlot('booking')
      ? ''
      : 'BOOKING_RAPIDAPI_KEY is not configured in server secrets.';
    let failoverTriggered = false;
    let failoverNote: string | undefined;
    let lastBookingSlot: InternalCredentialSlot | null = getActiveOrPrimarySlot('booking') ?? null;

    if (hasAnyHealthySlot('booking')) {
      const destUrl = `https://${BOOKING_HOST}/api/v1/hotels/searchDestination?query=${encodeURIComponent(city)}`;
      const destRes = await executePooledHttpGet('booking', (slot) => ({
        url: destUrl,
        headers: {
          'x-rapidapi-key': slot.secret,
          'x-rapidapi-host': BOOKING_HOST,
        },
      }));
      if (destRes.slotUsed) lastBookingSlot = destRes.slotUsed;
      if (destRes.failoverTriggered) {
        failoverTriggered = true;
        failoverNote = destRes.failoverNote;
      }

      let destId = '';
      let destType = 'city';
      if (destRes.ok && destRes.json && typeof destRes.json === 'object') {
        const dataArr = (destRes.json as Record<string, unknown>).data;
        if (Array.isArray(dataArr) && dataArr.length > 0) {
          const first = dataArr[0] as Record<string, unknown>;
          destId = String(first.dest_id ?? '');
          destType = String(first.search_type ?? first.dest_type ?? 'city');
        }
      }

      if (destId && hasAnyHealthySlot('booking')) {
        const searchQs = new URLSearchParams({
          dest_id: destId,
          search_type: destType,
          arrival_date: checkInDate,
          departure_date: checkOutDate,
          adults: String(adults),
          room_qty: String(rooms),
          page_number: '1',
          units: 'metric',
          temperature_unit: 'c',
          languagecode: 'en-us',
          currency_code: 'USD',
        });
        const hotelsUrl = `https://${BOOKING_HOST}/api/v1/hotels/searchHotels?${searchQs.toString()}`;
        const hotelsRes = await executePooledHttpGet('booking', (slot) => ({
          url: hotelsUrl,
          headers: {
            'x-rapidapi-key': slot.secret,
            'x-rapidapi-host': BOOKING_HOST,
          },
        }));
        if (hotelsRes.slotUsed) lastBookingSlot = hotelsRes.slotUsed;
        if (hotelsRes.failoverTriggered) {
          failoverTriggered = true;
          failoverNote = hotelsRes.failoverNote;
        }
        if (hotelsRes.ok && hotelsRes.json) {
          const normalized = normalizeBookingHotels(hotelsRes.json, { city, nights, rooms });
          if (normalized.length > 0) {
            const engineMeta: SearchEngineMeta = {
              activeProvider: 'booking',
              activeSlotId: lastBookingSlot?.slotId ?? null,
              activeSlotLabel: lastBookingSlot
                ? `${lastBookingSlot.label} (${lastBookingSlot.maskedFingerprint})`
                : 'Booking RapidAPI',
              routingMode: poolRoutingMode,
              failoverTriggered,
              failoverNote,
              gdsEngine: 'Booking Global Inventory Feed',
              checkedAt: new Date().toISOString(),
            };
            return res.json({ source: 'rapidapi', live: true, engineMeta, results: normalized });
          }
        }
      }

      if (hasAnyHealthySlot('booking')) {
        const legacyLocUrl = `https://${BOOKING_LEGACY_HOST}/v1/hotels/locations?name=${encodeURIComponent(city)}&locale=en-gb`;
        const legacyLocRes = await executePooledHttpGet('booking', (slot) => ({
          url: legacyLocUrl,
          headers: {
            'x-rapidapi-key': slot.secret,
            'x-rapidapi-host': BOOKING_LEGACY_HOST,
          },
        }));
        if (legacyLocRes.ok && Array.isArray(legacyLocRes.json) && legacyLocRes.json.length > 0) {
          const loc = legacyLocRes.json[0] as Record<string, unknown>;
          const lQs = new URLSearchParams({
            checkin_date: checkInDate,
            checkout_date: checkOutDate,
            units: 'metric',
            dest_id: String(loc.dest_id ?? ''),
            dest_type: String(loc.dest_type ?? 'city'),
            adults_number: String(adults),
            room_number: String(rooms),
            order_by: 'popularity',
            filter_by_currency: 'USD',
            locale: 'en-gb',
          });
          const legacyHotelsUrl = `https://${BOOKING_LEGACY_HOST}/v1/hotels/search?${lQs.toString()}`;
          const legacyHotelsRes = await executePooledHttpGet('booking', (slot) => ({
            url: legacyHotelsUrl,
            headers: {
              'x-rapidapi-key': slot.secret,
              'x-rapidapi-host': BOOKING_LEGACY_HOST,
            },
          }));
          if (legacyHotelsRes.ok && legacyHotelsRes.json) {
            const normalized = normalizeBookingHotels(legacyHotelsRes.json, { city, nights, rooms });
            if (normalized.length > 0) {
              const engineMeta: SearchEngineMeta = {
                activeProvider: 'booking',
                activeSlotId: legacyHotelsRes.slotUsed?.slotId ?? null,
                activeSlotLabel: legacyHotelsRes.slotUsed
                  ? `${legacyHotelsRes.slotUsed.label} (${legacyHotelsRes.slotUsed.maskedFingerprint})`
                  : 'Booking RapidAPI',
                routingMode: poolRoutingMode,
                failoverTriggered: Boolean(failoverTriggered || legacyHotelsRes.failoverTriggered),
                failoverNote: legacyHotelsRes.failoverNote || failoverNote,
                gdsEngine: 'Booking Legacy Inventory Feed',
                checkedAt: new Date().toISOString(),
              };
              return res.json({ source: 'rapidapi', live: true, engineMeta, results: normalized });
            }
          }
        }
      }

      fallbackReason =
        failoverNote ||
        'Booking RapidAPI returned no active properties or quota exhausted; showing reference inventory.';
    } else if (hasAnyConfiguredSlot('booking')) {
      fallbackReason = 'Configured Booking API key slots are paused or exhausted; showing reference inventory.';
    }

    const fallback = buildFallbackHotels({ city, checkInDate, checkOutDate, rooms, adults });
    const engineMeta: SearchEngineMeta = {
      activeProvider: 'mti_gds',
      activeSlotId: null,
      activeSlotLabel: 'MTI Hotel Contract Inventory',
      routingMode: poolRoutingMode,
      failoverTriggered,
      failoverNote,
      gdsEngine: 'MTI Direct Hotel Allocation',
      checkedAt: new Date().toISOString(),
    };
    return res.json({
      source: 'catalog_fallback',
      live: false,
      note: fallbackReason,
      engineMeta,
      results: fallback,
    });
  });

  app.get('/api/hotels/details', async (req: Request, res: Response) => {
    const hotelId = cleanQueryText(req.query.hotelId, 60);
    const checkInDate = cleanQueryText(req.query.checkInDate, 10);
    const checkOutDate = cleanQueryText(req.query.checkOutDate, 10);
    const adults = Math.min(9, Math.max(1, Number(req.query.adults || 2) || 2));
    const rooms = Math.min(5, Math.max(1, Number(req.query.rooms || 1) || 1));

    if (!hotelId || !/^\d+$/.test(hotelId) || !hasAnyHealthySlot('booking')) {
      return res.json({ live: false });
    }

    const detailQs = new URLSearchParams({
      hotel_id: hotelId,
      arrival_date: DATE_REGEX.test(checkInDate) ? checkInDate : new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      departure_date: DATE_REGEX.test(checkOutDate) ? checkOutDate : new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
      adults: String(adults),
      room_qty: String(rooms),
      units: 'metric',
      temperature_unit: 'c',
      languagecode: 'en-us',
      currency_code: 'USD',
    });

    const [detailsRes, photosRes] = await Promise.all([
      executePooledHttpGet('booking', (slot) => ({
        url: `https://${BOOKING_HOST}/api/v1/hotels/getHotelDetails?${detailQs.toString()}`,
        headers: {
          'x-rapidapi-key': slot.secret,
          'x-rapidapi-host': BOOKING_HOST,
        },
      })),
      executePooledHttpGet('booking', (slot) => ({
        url: `https://${BOOKING_HOST}/api/v1/hotels/getHotelPhotos?hotel_id=${encodeURIComponent(hotelId)}`,
        headers: {
          'x-rapidapi-key': slot.secret,
          'x-rapidapi-host': BOOKING_HOST,
        },
      })),
    ]);

    return res.json({
      live: Boolean(detailsRes.ok || photosRes.ok),
      details: detailsRes.ok ? detailsRes.json : null,
      photos: photosRes.ok ? photosRes.json : null,
    });
  });

  app.get('/api/admin/api-pool/status', requireAdminAuth, (_req: Request, res: Response) => {
    const pool = getPoolSummary();
    return res.json({
      engineMode: pool.configuredSlots > 1 ? 'multi_key_pool' : 'apihiver_primary',
      checkedAt: new Date().toISOString(),
      pool,
    });
  });

  app.post('/api/admin/api-pool/config', requireAdminAuth, (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    if (body.routingMode !== undefined) {
      poolRoutingMode = sanitizeRoutingMode(body.routingMode);
    }
    if (typeof body.autoFailover === 'boolean') {
      poolAutoFailover = body.autoFailover;
    }
    if (body.preferProvider !== undefined) {
      poolPreferProvider = sanitizePreferProvider(body.preferProvider);
    }
    if (Array.isArray(body.slotOverrides)) {
      const parsed = decodeSlotPreferences(body.slotOverrides);
      for (const item of parsed) {
        const slot = poolSlots.find((s) => s.slotId === item.slotId);
        if (slot && slot.configured) {
          slot.priority = item.priority;
          slot.enabled = item.enabled;
          if (!slot.enabled) {
            slot.status = 'disabled';
          } else if (slot.status === 'disabled') {
            slot.status = slot.simulatedExhausted ? 'exhausted' : 'standby';
          }
        }
      }
    }

    const pool = getPoolSummary();
    return res.json({
      ok: true,
      checkedAt: new Date().toISOString(),
      pool,
    });
  });

  app.post('/api/admin/api-pool/slot-action', requireAdminAuth, async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const action = cleanQueryText(body.action, 32);
    const slotId = cleanQueryText(body.slotId, 32);

    if (action === 'restore_all') {
      for (const s of poolSlots) {
        if (s.configured) {
          s.simulatedExhausted = false;
          s.cooldownUntilMs = 0;
          s.exhaustedReason = undefined;
          s.status = s.enabled ? 'standby' : 'disabled';
        }
      }
      const pool = getPoolSummary();
      return res.json({ ok: true, message: 'Restored all configured API slots for live routing.', pool });
    }

    const target = poolSlots.find((s) => s.slotId === slotId);
    if (!target) {
      return res.status(404).json({ error: 'API key slot not found.' });
    }
    if (!target.configured) {
      return res.status(400).json({
        error: `${target.envVarName} is not configured in server environment variables.`,
      });
    }

    if (action === 'make_primary') {
      target.enabled = true;
      target.simulatedExhausted = false;
      target.cooldownUntilMs = 0;
      target.exhaustedReason = undefined;
      target.status = 'active';
      const siblings = poolSlots
        .filter((s) => s.provider === target.provider && s.slotId !== target.slotId)
        .sort((a, b) => a.priority - b.priority);
      target.priority = 1;
      siblings.forEach((sib, idx) => {
        sib.priority = idx + 2;
      });
      activeSlotByProvider[target.provider] = target.slotId;
      const pool = getPoolSummary();
      return res.json({ ok: true, message: `Promoted ${target.label} to Priority #1.`, pool });
    }

    if (action === 'toggle_enabled') {
      target.enabled = !target.enabled;
      target.status = target.enabled
        ? target.simulatedExhausted
          ? 'exhausted'
          : 'standby'
        : 'disabled';
      const pool = getPoolSummary();
      return res.json({
        ok: true,
        message: `${target.label} is now ${target.enabled ? 'enabled' : 'paused'}.`,
        pool,
      });
    }

    if (action === 'simulate_exhaustion') {
      target.simulatedExhausted = true;
      target.status = 'exhausted';
      target.exhaustedReason = 'Simulated Credit Exhaustion Test';
      target.failoverCount += 1;
      totalPoolFailovers += 1;
      const backup = sortCandidateSlots(poolSlots, target.provider, poolRoutingMode, roundRobinCursors[target.provider])[0];
      if (backup) {
        activeSlotByProvider[target.provider] = backup.slotId;
      }
      const pool = getPoolSummary();
      return res.json({
        ok: true,
        message: backup
          ? `Exhausted ${target.label} -> Auto-failed over to ${backup.label} (${backup.maskedFingerprint}).`
          : `Exhausted ${target.label} -> No configured backup slot available; MTI GDS local catalog engine active.`,
        pool,
      });
    }

    if (action === 'restore_slot') {
      target.simulatedExhausted = false;
      target.cooldownUntilMs = 0;
      target.exhaustedReason = undefined;
      target.enabled = true;
      target.status = 'standby';
      const pool = getPoolSummary();
      return res.json({
        ok: true,
        message: `Restored ${target.label} (${target.maskedFingerprint}) to standby pool.`,
        pool,
      });
    }

    if (action === 'probe_slot') {
      target.simulatedExhausted = false;
      target.cooldownUntilMs = 0;
      target.exhaustedReason = undefined;
      target.enabled = true;

      if (target.provider === 'apihiver') {
        const resProbe = await fetchApiHiverDetailed(buildApiHiverDetailUrl('airports', 'DAC'), {
          timeoutMs: 5000,
          bypassCache: true,
          forceSlotId: target.slotId,
        });
        const pool = getPoolSummary();
        return res.json({
          ok: resProbe.ok,
          message: resProbe.ok
            ? `${target.label} verified HTTP 200 in ${resProbe.latencyMs}ms.`
            : `${target.label} probe returned HTTP ${resProbe.status ?? 'ERR'}.`,
          pool,
        });
      }

      if (target.provider === 'booking') {
        const resProbe = await executePooledHttpGet(
          'booking',
          (slot) => ({
            url: `https://${BOOKING_HOST}/api/v1/hotels/searchDestination?query=Dubai`,
            headers: { 'x-rapidapi-key': slot.secret, 'x-rapidapi-host': BOOKING_HOST },
          }),
          { timeoutMs: 5000, forceSlotId: target.slotId },
        );
        const pool = getPoolSummary();
        return res.json({
          ok: resProbe.ok,
          message: resProbe.ok
            ? `${target.label} verified HTTP 200 in ${resProbe.latencyMs}ms.`
            : `${target.label} probe returned HTTP ${resProbe.status ?? 'ERR'}.`,
          pool,
        });
      }

      const resProbe = await executePooledHttpGet(
        'duffel',
        (slot) => ({
          url: `${DUFFEL_API_BASE}/places/suggestions?query=DAC`,
          headers: buildDuffelHeaders(slot.secret),
        }),
        { timeoutMs: 6000, forceSlotId: target.slotId },
      );
      const pool = getPoolSummary();
      return res.json({
        ok: resProbe.ok,
        message: resProbe.ok
          ? `${target.label} verified HTTP ${resProbe.status} in ${resProbe.latencyMs}ms.`
          : `${target.label} probe returned HTTP ${resProbe.status ?? 'ERR'}.`,
        pool,
      });
    }

    return res.status(400).json({ error: 'Unsupported slot action.' });
  });

  app.post('/api/admin/test-apis', requireAdminAuth, async (req: Request, res: Response) => {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const rawAirport = cleanQueryText(body.airportCode ?? 'DAC', 3).toUpperCase();
    const rawAirline = cleanQueryText(body.airlineCode ?? 'BG', 3).toUpperCase().replace(/[^A-Z0-9]/g, '');
    const probeAirport = IATA_REGEX.test(rawAirport) ? rawAirport : 'DAC';
    const probeAirline = AIRLINE_CODE_REGEX.test(rawAirline) ? rawAirline : 'BG';
    const bypassCache = Boolean(body.fresh);

    let airportProbeStatus: number | null = null;
    let airlineProbeStatus: number | null = null;
    let apihiverLatencyMs: number | null = null;
    let sampleAirport: ApiHiverAirportSummary | null = null;
    let sampleAirline: ApiHiverAirlineSummary | null = null;
    let reachable = false;
    let apiHiverSlotUsed = getActiveOrPrimarySlot('apihiver') ?? null;

    if (hasAnyHealthySlot('apihiver')) {
      const startAll = Date.now();
      const airportRes = await fetchApiHiverDetailed(buildApiHiverDetailUrl('airports', probeAirport), {
        timeoutMs: 5000,
        bypassCache,
      });
      airportProbeStatus = airportRes.status;
      if (airportRes.slotUsed) apiHiverSlotUsed = airportRes.slotUsed;
      if (airportRes.ok && airportRes.json) {
        sampleAirport = normalizeApiHiverAirport(airportRes.json);
      }

      const airlineRes = await fetchApiHiverDetailed(buildApiHiverDetailUrl('airlines', probeAirline), {
        timeoutMs: 5000,
        bypassCache,
      });
      airlineProbeStatus = airlineRes.status;
      if (airlineRes.slotUsed) apiHiverSlotUsed = airlineRes.slotUsed;
      if (airlineRes.ok && airlineRes.json) {
        const single = normalizeApiHiverAirline(airlineRes.json);
        const list = normalizeApiHiverAirlinesResponse(airlineRes.json);
        sampleAirline = single || list[0] || null;
      }

      apihiverLatencyMs = Date.now() - startAll;
      reachable = Boolean(airportRes.ok || airlineRes.ok);
    }

    const bookingReport = {
      configured: hasAnyConfiguredSlot('booking'),
      reachable: false,
      status: null as number | null,
      latencyMs: null as number | null,
      activeSlotId: activeSlotByProvider.booking,
      activeSlotLabel: getActiveOrPrimarySlot('booking')?.label,
    };

    if (hasAnyHealthySlot('booking')) {
      const bookingProbe = await executePooledHttpGet(
        'booking',
        (slot) => ({
          url: `https://${BOOKING_HOST}/api/v1/hotels/searchDestination?query=Dubai`,
          headers: { 'x-rapidapi-key': slot.secret, 'x-rapidapi-host': BOOKING_HOST },
        }),
        { timeoutMs: 5000 },
      );
      bookingReport.latencyMs = bookingProbe.latencyMs;
      bookingReport.status = bookingProbe.status;
      bookingReport.reachable = bookingProbe.ok;
      bookingReport.activeSlotId = bookingProbe.slotUsed?.slotId ?? bookingReport.activeSlotId;
      bookingReport.activeSlotLabel = bookingProbe.slotUsed?.label ?? bookingReport.activeSlotLabel;
    }

    const duffelReport = {
      configured: hasAnyConfiguredSlot('duffel'),
      reachable: false,
      status: null as number | null,
      latencyMs: null as number | null,
      activeSlotId: activeSlotByProvider.duffel,
      activeSlotLabel: getActiveOrPrimarySlot('duffel')?.label,
      sampleSuggestionsCount: null as number | null,
      liveMode: null as boolean | null,
    };

    if (hasAnyHealthySlot('duffel')) {
      const dProbe = await executePooledHttpGet(
        'duffel',
        (slot) => ({
          url: `${DUFFEL_API_BASE}/places/suggestions?query=${encodeURIComponent(probeAirport)}`,
          headers: buildDuffelHeaders(slot.secret),
        }),
        { timeoutMs: 6000 },
      );
      duffelReport.latencyMs = dProbe.latencyMs;
      duffelReport.status = dProbe.status;
      duffelReport.reachable = dProbe.ok;
      duffelReport.activeSlotId = dProbe.slotUsed?.slotId ?? duffelReport.activeSlotId;
      duffelReport.activeSlotLabel = dProbe.slotUsed?.label ?? duffelReport.activeSlotLabel;
      if (dProbe.ok && dProbe.json) {
        duffelReport.sampleSuggestionsCount = normalizeDuffelPlaceSuggestions(dProbe.json).length;
      }
      const activeSlot = dProbe.slotUsed ?? getActiveOrPrimarySlot('duffel');
      if (activeSlot?.secret) {
        duffelReport.liveMode = activeSlot.secret.startsWith('duffel_live_');
      }
    }

    const pool = getPoolSummary();
    const report: ApiHiverAdminReport = {
      engineMode: pool.configuredSlots > 1 ? 'multi_key_pool' : 'apihiver_primary',
      checkedAt: new Date().toISOString(),
      apihiver: {
        configured: hasAnyConfiguredSlot('apihiver'),
        reachable,
        airportProbeStatus,
        airlineProbeStatus,
        status: airportProbeStatus ?? airlineProbeStatus,
        latencyMs: apihiverLatencyMs,
        service: 'APIHiver Unified Aviation Telemetry & Multi-Key Pool',
        host: APIHIVER_AIRPORT_AIRLINE_HOST,
        activeSlotId: apiHiverSlotUsed?.slotId ?? null,
        activeSlotLabel: apiHiverSlotUsed?.label,
        rateLimit: {
          perSecondLimit: 2,
          quotaLimit: apiHiverSlotUsed?.quotaLimit ?? null,
          quotaRemaining: apiHiverSlotUsed?.quotaRemaining ?? null,
          quotaResetSec: apiHiverSlotUsed?.quotaResetSec ?? null,
        },
        cacheEntries: apiHiverCache.size,
        sampleAirport,
        sampleAirline,
        channels: [
          {
            channelKey: 'sabre',
            name: 'Sabre GDS Fare',
            protocol: 'Sabre Red 360 · IATA EDIFACT',
            status: reachable || !hasAnyConfiguredSlot('apihiver') ? 'active' : 'standby',
          },
          {
            channelKey: 'ndc',
            name: 'Duffel NDC v2',
            protocol: 'Duffel API v2 · Direct Airline & GDS',
            status: duffelReport.reachable ? 'active' : 'standby',
          },
          {
            channelKey: 'gds',
            name: 'Global GDS Fare',
            protocol: 'Consolidator GDS Net Tariff',
            status: reachable || !hasAnyConfiguredSlot('apihiver') ? 'active' : 'standby',
          },
        ],
      },
      booking: bookingReport,
      duffel: duffelReport,
      pool,
    };

    return res.json(report);
  });

  app.post('/api/admin/apihiver/clear-cache', requireAdminAuth, (_req: Request, res: Response) => {
    const cleared = apiHiverCache.size;
    apiHiverCache.clear();
    return res.json({ ok: true, cleared, cacheEntries: 0 });
  });

  // Profile Picture Upload & Static Serving
  const uploadsRoot = path.resolve(__dirname, 'public', 'uploads');
  const avatarsDir = path.join(uploadsRoot, 'avatars');
  fs.mkdirSync(avatarsDir, { recursive: true });
  app.use('/uploads', express.static(uploadsRoot, { maxAge: '7d' }));

  app.post('/api/profile/avatar', express.json({ limit: '1mb' }), requireSignedInAuth, (req: Request, res: Response) => {
    try {
      const authUser = (req as Request & { authUser?: { uid: string; email: string } }).authUser;
      if (!authUser?.uid) {
        return res.status(401).json({ error: 'Authentication required.' });
      }
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const rawDataUrl = typeof body.imageBase64 === 'string' ? body.imageBase64.trim() : '';
      const dataMatch = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(rawDataUrl);
      if (!dataMatch) {
        return res.status(400).json({ error: 'Please select a valid PNG, JPEG, or WebP image.' });
      }
      const cleanB64 = dataMatch[2];
      if (!cleanB64 || cleanB64.length > 900_000) {
        return res.status(400).json({ error: 'Image is too large. Please choose a smaller photo (under 600KB).' });
      }
      const buffer = Buffer.from(cleanB64, 'base64');
      if (buffer.length < 64 || buffer.length > 600_000) {
        return res.status(400).json({ error: 'Invalid or oversized image buffer.' });
      }

      const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
      const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
      const isWebp =
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP';
      const ext = isPng ? 'png' : isJpeg ? 'jpg' : isWebp ? 'webp' : '';
      if (!ext) {
        return res.status(400).json({ error: 'Unsupported or corrupted image format.' });
      }

      const safeUid = authUser.uid.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64) || 'user';
      // Remove older avatar files for this user
      try {
        for (const entry of fs.readdirSync(avatarsDir)) {
          if (entry.startsWith(`${safeUid}-`)) {
            fs.unlinkSync(path.join(avatarsDir, entry));
          }
        }
      } catch {
        // Non-fatal cleanup
      }

      const hash = crypto.createHash('sha1').update(buffer).digest('hex').slice(0, 10);
      const fileName = `${safeUid}-${hash}.${ext}`;
      fs.writeFileSync(path.join(avatarsDir, fileName), buffer);
      const avatarUrl = `/uploads/avatars/${fileName}`;
      syncProfileAvatarToStore(authUser.uid, avatarUrl);
      return res.json({ ok: true, avatarUrl });
    } catch {
      return res.status(500).json({ error: 'Unable to save profile picture right now.' });
    }
  });

  // Vite dev middleware or production static serving
  if (process.env.NODE_ENV !== 'production') {
    const enableHmr = process.env.ENABLE_HMR === 'true';
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true as const,
        ws: enableHmr ? undefined : false,
        hmr: enableHmr ? undefined : false,
        watch: enableHmr ? {} : null,
      },
      appType: 'spa',
    });
    if (!enableHmr) {
      app.get('/@vite/client', (_req: Request, res: Response) => {
        res.type('application/javascript; charset=utf-8').send(`
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== "." && url[0] !== "/")) return url;
  const pathname = url.replace(/[?#].*$/, "");
  const parsed = new URL(url, "http://vite.dev");
  return pathname + "?" + queryToInject + (parsed.search ? "&" + parsed.search.slice(1) : "") + (parsed.hash || "");
}
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Meridian Ops server listening on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
