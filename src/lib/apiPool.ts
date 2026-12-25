import type {
  ApiKeySlotSnapshot,
  ApiPreferProvider,
  ApiProviderId,
  ApiRoutingMode,
  ApiSlotStatus,
} from './types.ts';

export interface InternalCredentialSlot extends ApiKeySlotSnapshot {
  secret: string;
  cooldownUntilMs: number;
}

export interface SlotPreferenceOverride {
  slotId: string;
  priority: number;
  enabled: boolean;
}

const VALID_ROUTING_MODES: ApiRoutingMode[] = [
  'priority_cascade',
  'quota_balanced',
  'round_robin',
];

const VALID_PREFER_PROVIDERS: ApiPreferProvider[] = ['auto', 'duffel', 'apihiver'];

export function sanitizeRoutingMode(raw: unknown): ApiRoutingMode {
  return VALID_ROUTING_MODES.includes(raw as ApiRoutingMode)
    ? (raw as ApiRoutingMode)
    : 'priority_cascade';
}

export function sanitizePreferProvider(raw: unknown): ApiPreferProvider {
  if (raw === 'priceline') return 'duffel';
  return VALID_PREFER_PROVIDERS.includes(raw as ApiPreferProvider)
    ? (raw as ApiPreferProvider)
    : 'auto';
}

/**
 * Masks any API secret down to its last 4–5 characters so full credentials
 * are never serialized to logs, Firestore, or client bundles.
 */
export function maskSecretTail(secret: string | undefined | null): string {
  const clean = (secret || '').trim();
  if (!clean) return 'Not Configured';
  if (clean.length <= 4) return '••••';
  const tailCount = clean.length >= 16 ? 5 : 4;
  return `••••${clean.slice(-tailCount)}`;
}

/**
 * Detects whether an upstream API response indicates credit/quota exhaustion
 * or rate-limit termination requiring automatic slot failover.
 */
export function isCreditExhaustedResponse(
  status: number,
  quotaRemaining: number | null,
  rawBody?: string | null,
): { exhausted: boolean; reason?: string } {
  if (status === 402) {
    return { exhausted: true, reason: 'HTTP 402 Credit / Payment Required' };
  }
  if (status === 429) {
    return { exhausted: true, reason: 'HTTP 429 Rate Limit / Quota Exhausted' };
  }
  if (typeof quotaRemaining === 'number' && quotaRemaining <= 0) {
    return { exhausted: true, reason: 'Monthly Quota Remaining Reached 0' };
  }
  const text = (rawBody || '').toLowerCase();
  if (
    status === 403 &&
    (text.includes('quota') ||
      text.includes('limit') ||
      text.includes('credit') ||
      text.includes('exceeded') ||
      text.includes('not subscribed') ||
      text.includes('upgrade'))
  ) {
    return { exhausted: true, reason: 'HTTP 403 Subscription or Quota Limit Reached' };
  }
  if (
    text.includes('quota exceeded') ||
    text.includes('insufficient credits') ||
    text.includes('credit exhausted') ||
    text.includes('exceeded the monthly quota')
  ) {
    return { exhausted: true, reason: 'Upstream Reported Quota Exhaustion' };
  }
  return { exhausted: false };
}

function splitCsvSecrets(raw: string | undefined): string[] {
  if (!raw || typeof raw !== 'string') return [];
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function collectUniqueSecrets(values: Array<string | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const val of values) {
    const clean = (val || '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

/**
 * Builds deterministic server-side credential slots from process.env while also
 * exposing unconfigured standby placeholders so admins can inspect failover topology
 * without ever exposing or typing raw secrets in browser UI.
 */
export function parseEnvCredentialSlots(
  env: Record<string, string | undefined>,
): InternalCredentialSlot[] {
  const slots: InternalCredentialSlot[] = [];

  const registerFixedSlot = (params: {
    slotId: string;
    provider: ApiProviderId;
    label: string;
    envVarName: string;
    secret: string;
    priority: number;
  }) => {
    const cleanSecret = params.secret.trim();
    const configured = cleanSecret.length > 0;
    slots.push({
      slotId: params.slotId,
      provider: params.provider,
      label: params.label,
      envVarName: params.envVarName,
      configured,
      maskedFingerprint: maskSecretTail(cleanSecret),
      priority: params.priority,
      enabled: configured,
      status: configured ? 'standby' : 'unconfigured',
      lastStatus: null,
      latencyMs: null,
      quotaLimit: null,
      quotaRemaining: null,
      quotaResetSec: null,
      requestsServed: 0,
      failoverCount: 0,
      simulatedExhausted: false,
      secret: cleanSecret,
      cooldownUntilMs: 0,
    });
  };

  const apiHiverList = collectUniqueSecrets([
    env.APIHIVER_API_KEY,
    env.APIHIVER_API_KEY_2,
    env.APIHIVER_API_KEY_3,
    ...splitCsvSecrets(env.APIHIVER_API_KEYS),
  ]);

  registerFixedSlot({
    slotId: 'apihiver_1',
    provider: 'apihiver',
    label: 'APIHiver Primary Aviation',
    envVarName: 'APIHIVER_API_KEY',
    secret: apiHiverList[0] || '',
    priority: 1,
  });
  registerFixedSlot({
    slotId: 'apihiver_2',
    provider: 'apihiver',
    label: 'APIHiver Backup Key #2',
    envVarName: 'APIHIVER_API_KEY_2',
    secret: apiHiverList[1] || '',
    priority: 2,
  });
  registerFixedSlot({
    slotId: 'apihiver_3',
    provider: 'apihiver',
    label: 'APIHiver Backup Key #3',
    envVarName: 'APIHIVER_API_KEY_3',
    secret: apiHiverList[2] || '',
    priority: 3,
  });

  const bookingList = collectUniqueSecrets([
    env.BOOKING_RAPIDAPI_KEY,
    env.BOOKING_RAPIDAPI_KEY_2,
    ...splitCsvSecrets(env.BOOKING_RAPIDAPI_KEYS),
  ]);

  registerFixedSlot({
    slotId: 'booking_1',
    provider: 'booking',
    label: 'Booking RapidAPI Primary',
    envVarName: 'BOOKING_RAPIDAPI_KEY',
    secret: bookingList[0] || '',
    priority: 1,
  });
  registerFixedSlot({
    slotId: 'booking_2',
    provider: 'booking',
    label: 'Booking RapidAPI Backup #2',
    envVarName: 'BOOKING_RAPIDAPI_KEY_2',
    secret: bookingList[1] || '',
    priority: 2,
  });

  const duffelList = collectUniqueSecrets([
    env.DUFFEL_ACCESS_TOKEN,
    env.DUFFEL_ACCESS_TOKEN_2,
    ...splitCsvSecrets(env.DUFFEL_ACCESS_TOKENS),
  ]);

  registerFixedSlot({
    slotId: 'duffel_1',
    provider: 'duffel',
    label: 'Duffel Flight API v2 Primary',
    envVarName: 'DUFFEL_ACCESS_TOKEN',
    secret: duffelList[0] || '',
    priority: 1,
  });
  registerFixedSlot({
    slotId: 'duffel_2',
    provider: 'duffel',
    label: 'Duffel Flight API v2 Backup #2',
    envVarName: 'DUFFEL_ACCESS_TOKEN_2',
    secret: duffelList[1] || '',
    priority: 2,
  });

  return slots;
}

export function isSlotEligible(slot: InternalCredentialSlot, nowMs = Date.now()): boolean {
  if (!slot.configured || !slot.enabled) return false;
  if (slot.simulatedExhausted || slot.status === 'exhausted' || slot.status === 'disabled') {
    return false;
  }
  if (slot.status === 'cooldown' && slot.cooldownUntilMs > nowMs) {
    return false;
  }
  return true;
}

export function sortCandidateSlots(
  slots: InternalCredentialSlot[],
  provider: ApiProviderId,
  routingMode: ApiRoutingMode,
  roundRobinCursor = 0,
  nowMs = Date.now(),
): InternalCredentialSlot[] {
  const eligible = slots.filter((s) => s.provider === provider && isSlotEligible(s, nowMs));
  if (eligible.length <= 1) return eligible;

  const byPriority = [...eligible].sort((a, b) => a.priority - b.priority);

  if (routingMode === 'quota_balanced') {
    return [...byPriority].sort((a, b) => {
      const aRem = typeof a.quotaRemaining === 'number' ? a.quotaRemaining : Number.MAX_SAFE_INTEGER;
      const bRem = typeof b.quotaRemaining === 'number' ? b.quotaRemaining : Number.MAX_SAFE_INTEGER;
      if (aRem !== bRem) return bRem - aRem;
      return a.priority - b.priority;
    });
  }

  if (routingMode === 'round_robin') {
    const offset = ((roundRobinCursor % byPriority.length) + byPriority.length) % byPriority.length;
    return [...byPriority.slice(offset), ...byPriority.slice(0, offset)];
  }

  return byPriority;
}

export function decodeSlotPreferences(raw: unknown): SlotPreferenceOverride[] {
  if (!Array.isArray(raw)) return [];
  const parsed: SlotPreferenceOverride[] = [];
  for (const entry of raw.slice(0, 16)) {
    if (typeof entry !== 'string') continue;
    const match = /^([a-z0-9_]{3,24}):(\d{1,2}):(on|off)$/.exec(entry.trim());
    if (!match) continue;
    parsed.push({
      slotId: match[1],
      priority: Math.max(1, Math.min(99, Number(match[2]))),
      enabled: match[3] === 'on',
    });
  }
  return parsed;
}

export function encodeSlotPreferences(slots: Pick<ApiKeySlotSnapshot, 'slotId' | 'priority' | 'enabled'>[]): string[] {
  return slots
    .slice(0, 16)
    .map((s) => {
      const safeId = s.slotId.replace(/[^a-z0-9_]/gi, '').slice(0, 24);
      const safePriority = Math.max(1, Math.min(99, Math.round(s.priority || 1)));
      return `${safeId}:${safePriority}:${s.enabled ? 'on' : 'off'}`;
    })
    .filter((s) => /^[a-z0-9_]{3,24}:\d{1,2}:(on|off)$/.test(s));
}

export function toPublicSlotSnapshot(slot: InternalCredentialSlot): ApiKeySlotSnapshot {
  const { secret: _secret, cooldownUntilMs: _cooldown, ...safeSnapshot } = slot;
  void _secret;
  void _cooldown;
  return safeSnapshot;
}

export function deriveSlotDisplayStatus(slot: InternalCredentialSlot, activeSlotId: string | null): ApiSlotStatus {
  if (!slot.configured) return 'unconfigured';
  if (!slot.enabled) return 'disabled';
  if (slot.simulatedExhausted || slot.status === 'exhausted') return 'exhausted';
  if (slot.status === 'cooldown' && slot.cooldownUntilMs > Date.now()) return 'cooldown';
  if (slot.slotId === activeSlotId) return 'active';
  return 'standby';
}
