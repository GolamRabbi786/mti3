import { Pool } from 'pg';
import type {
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
  VisaCountry,
  WalletTransaction,
} from '../src/lib/types.ts';

export interface StoredPasswordAccountRecord {
  uid: string;
  email: string;
  displayName: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

export interface NeonAppSnapshot {
  accounts: StoredPasswordAccountRecord[];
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

let cachedPool: Pool | null = null;
let cachedPoolUrl = '';
let schemaPromise: Promise<boolean> | null = null;
let persistTail: Promise<void> = Promise.resolve();

export function getNeonConnectionUrl(): string {
  return (process.env.NEON_DATABASE_URL || process.env.DATABASE_URL || '').trim();
}

export function isNeonConfigured(): boolean {
  return getNeonConnectionUrl().length > 0;
}

function shouldUseSsl(urlStr: string): boolean {
  const lower = urlStr.toLowerCase();
  if (lower.includes('sslmode=disable')) return false;
  if (lower.includes('localhost') || lower.includes('127.0.0.1')) {
    return lower.includes('sslmode=require');
  }
  return true;
}

function getOrCreatePool(): Pool | null {
  const url = getNeonConnectionUrl();
  if (!url) return null;
  if (cachedPool && cachedPoolUrl === url) {
    return cachedPool;
  }
  if (cachedPool) {
    void cachedPool.end().catch(() => undefined);
    cachedPool = null;
    schemaPromise = null;
  }
  cachedPoolUrl = url;
  cachedPool = new Pool({
    connectionString: url,
    max: 6,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 8_000,
    ssl: shouldUseSsl(url) ? { rejectUnauthorized: false } : undefined,
  });
  cachedPool.on('error', () => {
    // Non-fatal idle client error; pool reconnects on next query
  });
  return cachedPool;
}

export async function ensureNeonSchema(): Promise<boolean> {
  const pool = getOrCreatePool();
  if (!pool) return false;
  if (schemaPromise) return schemaPromise;

  schemaPromise = (async () => {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS mti_accounts (
          email TEXT PRIMARY KEY,
          uid TEXT NOT NULL,
          display_name TEXT NOT NULL,
          salt TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS mti_users (
          uid TEXT PRIMARY KEY,
          email TEXT NOT NULL,
          role TEXT NOT NULL,
          account_status TEXT NOT NULL,
          agent_status TEXT NOT NULL,
          role_locked_by_admin BOOLEAN NOT NULL DEFAULT FALSE,
          wallet_balance DOUBLE PRECISION NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL,
          data JSONB NOT NULL
        );

        CREATE TABLE IF NOT EXISTS mti_bookings (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          booking_ref TEXT NOT NULL,
          booking_type TEXT NOT NULL,
          status TEXT NOT NULL,
          payment_status TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          data JSONB NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_mti_bookings_user ON mti_bookings (user_id);

        CREATE TABLE IF NOT EXISTS mti_wallet_transactions (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          type TEXT NOT NULL,
          status TEXT NOT NULL,
          amount DOUBLE PRECISION NOT NULL,
          created_at TEXT NOT NULL,
          data JSONB NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_mti_wallet_user ON mti_wallet_transactions (user_id);

        CREATE TABLE IF NOT EXISTS mti_inquiries (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          inquiry_type TEXT NOT NULL,
          status TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          data JSONB NOT NULL
        );

        CREATE TABLE IF NOT EXISTS mti_reviews (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          target_type TEXT NOT NULL,
          status TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          data JSONB NOT NULL
        );

        CREATE TABLE IF NOT EXISTS mti_catalog_items (
          item_key TEXT PRIMARY KEY,
          kind TEXT NOT NULL,
          item_id TEXT NOT NULL,
          active BOOLEAN NOT NULL DEFAULT TRUE,
          updated_at TEXT NOT NULL,
          data JSONB NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_mti_catalog_kind ON mti_catalog_items (kind);

        CREATE TABLE IF NOT EXISTS mti_user_subcollections (
          item_key TEXT PRIMARY KEY,
          uid TEXT NOT NULL,
          kind TEXT NOT NULL,
          item_id TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          data JSONB NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_mti_usersub_uid ON mti_user_subcollections (uid, kind);

        CREATE TABLE IF NOT EXISTS mti_audit_logs (
          id TEXT PRIMARY KEY,
          actor_uid TEXT NOT NULL,
          action TEXT NOT NULL,
          created_at TEXT NOT NULL,
          data JSONB NOT NULL
        );

        CREATE TABLE IF NOT EXISTS mti_settings (
          id TEXT PRIMARY KEY,
          updated_at TEXT NOT NULL,
          data JSONB NOT NULL
        );
      `);
      return true;
    } catch (err) {
      schemaPromise = null;
      console.warn('[neonStore] Failed to initialize Neon schema:', err instanceof Error ? err.message : err);
      return false;
    }
  })();

  return schemaPromise;
}

export async function loadSnapshotFromNeon(): Promise<Partial<NeonAppSnapshot> | null> {
  const ready = await ensureNeonSchema();
  if (!ready || !cachedPool) return null;

  try {
    const [
      accountsRes,
      usersRes,
      bookingsRes,
      walletRes,
      inquiriesRes,
      reviewsRes,
      catalogRes,
      userSubRes,
      auditRes,
      settingsRes,
    ] = await Promise.all([
      cachedPool.query<{
        email: string;
        uid: string;
        display_name: string;
        salt: string;
        password_hash: string;
        created_at: string;
        updated_at: string;
      }>('SELECT email, uid, display_name, salt, password_hash, created_at, updated_at FROM mti_accounts'),
      cachedPool.query<{ uid: string; data: UserProfile }>('SELECT uid, data FROM mti_users'),
      cachedPool.query<{ id: string; data: Booking }>('SELECT id, data FROM mti_bookings'),
      cachedPool.query<{ id: string; data: WalletTransaction }>('SELECT id, data FROM mti_wallet_transactions'),
      cachedPool.query<{ id: string; data: Inquiry }>('SELECT id, data FROM mti_inquiries'),
      cachedPool.query<{ id: string; data: Review }>('SELECT id, data FROM mti_reviews'),
      cachedPool.query<{ kind: string; item_id: string; data: unknown }>('SELECT kind, item_id, data FROM mti_catalog_items'),
      cachedPool.query<{ uid: string; kind: string; item_id: string; data: unknown }>(
        'SELECT uid, kind, item_id, data FROM mti_user_subcollections',
      ),
      cachedPool.query<{ id: string; data: AuditLog }>('SELECT id, data FROM mti_audit_logs ORDER BY created_at DESC LIMIT 250'),
      cachedPool.query<{ id: string; data: BusinessSettings }>('SELECT id, data FROM mti_settings WHERE id = $1', ['global']),
    ]);

    const hasAnyRow =
      accountsRes.rows.length > 0 ||
      usersRes.rows.length > 0 ||
      bookingsRes.rows.length > 0 ||
      walletRes.rows.length > 0 ||
      inquiriesRes.rows.length > 0 ||
      reviewsRes.rows.length > 0 ||
      catalogRes.rows.length > 0 ||
      userSubRes.rows.length > 0 ||
      auditRes.rows.length > 0 ||
      settingsRes.rows.length > 0;

    if (!hasAnyRow) return null;

    const accounts: StoredPasswordAccountRecord[] = accountsRes.rows.map((r) => ({
      uid: r.uid,
      email: r.email,
      displayName: r.display_name,
      salt: r.salt,
      passwordHash: r.password_hash,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));

    const users: Record<string, UserProfile> = {};
    for (const row of usersRes.rows) {
      if (row.data && typeof row.data === 'object') users[row.uid] = row.data;
    }

    const bookings: Record<string, Booking> = {};
    for (const row of bookingsRes.rows) {
      if (row.data && typeof row.data === 'object') bookings[row.id] = row.data;
    }

    const walletTransactions: Record<string, WalletTransaction> = {};
    for (const row of walletRes.rows) {
      if (row.data && typeof row.data === 'object') walletTransactions[row.id] = row.data;
    }

    const inquiries: Record<string, Inquiry> = {};
    for (const row of inquiriesRes.rows) {
      if (row.data && typeof row.data === 'object') inquiries[row.id] = row.data;
    }

    const reviews: Record<string, Review> = {};
    for (const row of reviewsRes.rows) {
      if (row.data && typeof row.data === 'object') reviews[row.id] = row.data;
    }

    const packages: Record<string, TravelPackage> = {};
    const promotions: Record<string, Promotion> = {};
    const manualFlights: Record<string, ManualFlight> = {};
    const visaCountries: Record<string, VisaCountry> = {};
    const staffInvites: Record<string, StaffInvite> = {};
    for (const row of catalogRes.rows) {
      if (!row.data || typeof row.data !== 'object') continue;
      if (row.kind === 'package') packages[row.item_id] = row.data as TravelPackage;
      else if (row.kind === 'promotion') promotions[row.item_id] = row.data as Promotion;
      else if (row.kind === 'manual_flight') manualFlights[row.item_id] = row.data as ManualFlight;
      else if (row.kind === 'visa_country') visaCountries[row.item_id] = row.data as VisaCountry;
      else if (row.kind === 'staff_invite') staffInvites[row.item_id] = row.data as StaffInvite;
    }

    const travelersByUid: Record<string, Record<string, SavedTraveler>> = {};
    const savedItemsByUid: Record<string, Record<string, SavedItem>> = {};
    for (const row of userSubRes.rows) {
      if (!row.data || typeof row.data !== 'object') continue;
      if (row.kind === 'traveler') {
        travelersByUid[row.uid] = travelersByUid[row.uid] || {};
        travelersByUid[row.uid][row.item_id] = row.data as SavedTraveler;
      } else if (row.kind === 'saved') {
        savedItemsByUid[row.uid] = savedItemsByUid[row.uid] || {};
        savedItemsByUid[row.uid][row.item_id] = row.data as SavedItem;
      }
    }

    const auditLogs = auditRes.rows.map((r) => r.data).filter(Boolean);
    const settings = settingsRes.rows[0]?.data ?? null;

    return {
      accounts,
      users,
      bookings,
      walletTransactions,
      inquiries,
      reviews,
      packages,
      promotions,
      manualFlights,
      visaCountries,
      staffInvites,
      travelersByUid,
      savedItemsByUid,
      auditLogs,
      settings,
    };
  } catch (err) {
    console.warn('[neonStore] Failed to load snapshot from Neon:', err instanceof Error ? err.message : err);
    return null;
  }
}

export async function persistSnapshotToNeon(snapshot: NeonAppSnapshot): Promise<boolean> {
  const ready = await ensureNeonSchema();
  if (!ready || !cachedPool) return false;

  const client = await cachedPool.connect();
  try {
    await client.query('BEGIN');

    // Sync accounts
    const accountEmails = snapshot.accounts.map((a) => a.email);
    if (accountEmails.length === 0) {
      await client.query('DELETE FROM mti_accounts');
    } else {
      await client.query('DELETE FROM mti_accounts WHERE NOT (email = ANY($1::text[]))', [accountEmails]);
    }
    for (const acc of snapshot.accounts) {
      await client.query(
        `INSERT INTO mti_accounts (email, uid, display_name, salt, password_hash, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (email) DO UPDATE SET
           uid = EXCLUDED.uid,
           display_name = EXCLUDED.display_name,
           salt = EXCLUDED.salt,
           password_hash = EXCLUDED.password_hash,
           created_at = EXCLUDED.created_at,
           updated_at = EXCLUDED.updated_at`,
        [acc.email, acc.uid, acc.displayName, acc.salt, acc.passwordHash, acc.createdAt, acc.updatedAt],
      );
    }

    // Sync users
    const userIds = Object.keys(snapshot.users);
    if (userIds.length === 0) {
      await client.query('DELETE FROM mti_users');
    } else {
      await client.query('DELETE FROM mti_users WHERE NOT (uid = ANY($1::text[]))', [userIds]);
    }
    for (const user of Object.values(snapshot.users)) {
      await client.query(
        `INSERT INTO mti_users (uid, email, role, account_status, agent_status, role_locked_by_admin, wallet_balance, updated_at, data)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
         ON CONFLICT (uid) DO UPDATE SET
           email = EXCLUDED.email,
           role = EXCLUDED.role,
           account_status = EXCLUDED.account_status,
           agent_status = EXCLUDED.agent_status,
           role_locked_by_admin = EXCLUDED.role_locked_by_admin,
           wallet_balance = EXCLUDED.wallet_balance,
           updated_at = EXCLUDED.updated_at,
           data = EXCLUDED.data`,
        [
          user.uid,
          user.email,
          user.role,
          user.accountStatus,
          user.agentStatus ?? 'none',
          Boolean(user.roleLockedByAdmin),
          Number(user.walletBalance ?? 0),
          String(user.updatedAt ?? new Date().toISOString()),
          JSON.stringify(user),
        ],
      );
    }

    // Sync bookings
    const bookingIds = Object.keys(snapshot.bookings);
    if (bookingIds.length === 0) {
      await client.query('DELETE FROM mti_bookings');
    } else {
      await client.query('DELETE FROM mti_bookings WHERE NOT (id = ANY($1::text[]))', [bookingIds]);
    }
    for (const bk of Object.values(snapshot.bookings)) {
      await client.query(
        `INSERT INTO mti_bookings (id, user_id, booking_ref, booking_type, status, payment_status, updated_at, data)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)
         ON CONFLICT (id) DO UPDATE SET
           user_id = EXCLUDED.user_id,
           booking_ref = EXCLUDED.booking_ref,
           booking_type = EXCLUDED.booking_type,
           status = EXCLUDED.status,
           payment_status = EXCLUDED.payment_status,
           updated_at = EXCLUDED.updated_at,
           data = EXCLUDED.data`,
        [
          bk.id,
          bk.userId,
          bk.bookingRef,
          bk.bookingType,
          bk.status,
          bk.paymentStatus,
          String(bk.updatedAt ?? new Date().toISOString()),
          JSON.stringify(bk),
        ],
      );
    }

    // Sync wallet transactions
    const txIds = Object.keys(snapshot.walletTransactions);
    if (txIds.length === 0) {
      await client.query('DELETE FROM mti_wallet_transactions');
    } else {
      await client.query('DELETE FROM mti_wallet_transactions WHERE NOT (id = ANY($1::text[]))', [txIds]);
    }
    for (const tx of Object.values(snapshot.walletTransactions)) {
      await client.query(
        `INSERT INTO mti_wallet_transactions (id, user_id, type, status, amount, created_at, data)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
         ON CONFLICT (id) DO UPDATE SET
           user_id = EXCLUDED.user_id,
           type = EXCLUDED.type,
           status = EXCLUDED.status,
           amount = EXCLUDED.amount,
           created_at = EXCLUDED.created_at,
           data = EXCLUDED.data`,
        [
          tx.id,
          tx.userId,
          tx.type,
          tx.status,
          Number(tx.amount ?? 0),
          String(tx.createdAt ?? new Date().toISOString()),
          JSON.stringify(tx),
        ],
      );
    }

    // Sync inquiries
    const inquiryIds = Object.keys(snapshot.inquiries);
    if (inquiryIds.length === 0) {
      await client.query('DELETE FROM mti_inquiries');
    } else {
      await client.query('DELETE FROM mti_inquiries WHERE NOT (id = ANY($1::text[]))', [inquiryIds]);
    }
    for (const inq of Object.values(snapshot.inquiries)) {
      await client.query(
        `INSERT INTO mti_inquiries (id, user_id, inquiry_type, status, updated_at, data)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         ON CONFLICT (id) DO UPDATE SET
           user_id = EXCLUDED.user_id,
           inquiry_type = EXCLUDED.inquiry_type,
           status = EXCLUDED.status,
           updated_at = EXCLUDED.updated_at,
           data = EXCLUDED.data`,
        [
          inq.id,
          inq.userId,
          inq.inquiryType,
          inq.status,
          String(inq.updatedAt ?? new Date().toISOString()),
          JSON.stringify(inq),
        ],
      );
    }

    // Sync reviews
    const reviewIds = Object.keys(snapshot.reviews);
    if (reviewIds.length === 0) {
      await client.query('DELETE FROM mti_reviews');
    } else {
      await client.query('DELETE FROM mti_reviews WHERE NOT (id = ANY($1::text[]))', [reviewIds]);
    }
    for (const rev of Object.values(snapshot.reviews)) {
      await client.query(
        `INSERT INTO mti_reviews (id, user_id, target_type, status, updated_at, data)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         ON CONFLICT (id) DO UPDATE SET
           user_id = EXCLUDED.user_id,
           target_type = EXCLUDED.target_type,
           status = EXCLUDED.status,
           updated_at = EXCLUDED.updated_at,
           data = EXCLUDED.data`,
        [
          rev.id,
          rev.userId,
          rev.targetType,
          rev.status,
          String(rev.updatedAt ?? new Date().toISOString()),
          JSON.stringify(rev),
        ],
      );
    }

    // Sync catalog items (packages, promotions, manualFlights, visaCountries, staffInvites)
    const catalogRows: Array<{
      itemKey: string;
      kind: string;
      itemId: string;
      active: boolean;
      updatedAt: string;
      data: unknown;
    }> = [];
    for (const pkg of Object.values(snapshot.packages)) {
      catalogRows.push({
        itemKey: `package:${pkg.id}`,
        kind: 'package',
        itemId: pkg.id,
        active: Boolean(pkg.active),
        updatedAt: String(pkg.updatedAt ?? new Date().toISOString()),
        data: pkg,
      });
    }
    for (const promo of Object.values(snapshot.promotions)) {
      catalogRows.push({
        itemKey: `promotion:${promo.id}`,
        kind: 'promotion',
        itemId: promo.id,
        active: Boolean(promo.active),
        updatedAt: String(promo.updatedAt ?? new Date().toISOString()),
        data: promo,
      });
    }
    for (const mf of Object.values(snapshot.manualFlights)) {
      catalogRows.push({
        itemKey: `manual_flight:${mf.id}`,
        kind: 'manual_flight',
        itemId: mf.id,
        active: Boolean(mf.active),
        updatedAt: String(mf.updatedAt ?? new Date().toISOString()),
        data: mf,
      });
    }
    for (const vc of Object.values(snapshot.visaCountries)) {
      catalogRows.push({
        itemKey: `visa_country:${vc.id}`,
        kind: 'visa_country',
        itemId: vc.id,
        active: Boolean(vc.active),
        updatedAt: String(vc.updatedAt ?? new Date().toISOString()),
        data: vc,
      });
    }
    for (const inv of Object.values(snapshot.staffInvites)) {
      catalogRows.push({
        itemKey: `staff_invite:${inv.id}`,
        kind: 'staff_invite',
        itemId: inv.id,
        active: Boolean(inv.active),
        updatedAt: String(inv.updatedAt ?? new Date().toISOString()),
        data: inv,
      });
    }

    const catalogKeys = catalogRows.map((c) => c.itemKey);
    if (catalogKeys.length === 0) {
      await client.query('DELETE FROM mti_catalog_items');
    } else {
      await client.query('DELETE FROM mti_catalog_items WHERE NOT (item_key = ANY($1::text[]))', [catalogKeys]);
    }
    for (const row of catalogRows) {
      await client.query(
        `INSERT INTO mti_catalog_items (item_key, kind, item_id, active, updated_at, data)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         ON CONFLICT (item_key) DO UPDATE SET
           kind = EXCLUDED.kind,
           item_id = EXCLUDED.item_id,
           active = EXCLUDED.active,
           updated_at = EXCLUDED.updated_at,
           data = EXCLUDED.data`,
        [row.itemKey, row.kind, row.itemId, row.active, row.updatedAt, JSON.stringify(row.data)],
      );
    }

    // Sync user subcollections (travelers & saved items)
    const subRows: Array<{
      itemKey: string;
      uid: string;
      kind: string;
      itemId: string;
      updatedAt: string;
      data: unknown;
    }> = [];
    for (const [uid, map] of Object.entries(snapshot.travelersByUid)) {
      for (const tr of Object.values(map)) {
        subRows.push({
          itemKey: `traveler:${uid}:${tr.id}`,
          uid,
          kind: 'traveler',
          itemId: tr.id,
          updatedAt: String(tr.updatedAt ?? new Date().toISOString()),
          data: tr,
        });
      }
    }
    for (const [uid, map] of Object.entries(snapshot.savedItemsByUid)) {
      for (const sv of Object.values(map)) {
        subRows.push({
          itemKey: `saved:${uid}:${sv.id}`,
          uid,
          kind: 'saved',
          itemId: sv.id,
          updatedAt: String(sv.createdAt ?? new Date().toISOString()),
          data: sv,
        });
      }
    }
    const subKeys = subRows.map((s) => s.itemKey);
    if (subKeys.length === 0) {
      await client.query('DELETE FROM mti_user_subcollections');
    } else {
      await client.query('DELETE FROM mti_user_subcollections WHERE NOT (item_key = ANY($1::text[]))', [subKeys]);
    }
    for (const row of subRows) {
      await client.query(
        `INSERT INTO mti_user_subcollections (item_key, uid, kind, item_id, updated_at, data)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         ON CONFLICT (item_key) DO UPDATE SET
           uid = EXCLUDED.uid,
           kind = EXCLUDED.kind,
           item_id = EXCLUDED.item_id,
           updated_at = EXCLUDED.updated_at,
           data = EXCLUDED.data`,
        [row.itemKey, row.uid, row.kind, row.itemId, row.updatedAt, JSON.stringify(row.data)],
      );
    }

    // Sync audit logs (capped to latest 250)
    const logsToKeep = snapshot.auditLogs.slice(0, 250);
    const logIds = logsToKeep.map((l) => l.id);
    if (logIds.length === 0) {
      await client.query('DELETE FROM mti_audit_logs');
    } else {
      await client.query('DELETE FROM mti_audit_logs WHERE NOT (id = ANY($1::text[]))', [logIds]);
    }
    for (const log of logsToKeep) {
      await client.query(
        `INSERT INTO mti_audit_logs (id, actor_uid, action, created_at, data)
         VALUES ($1, $2, $3, $4, $5::jsonb)
         ON CONFLICT (id) DO UPDATE SET
           actor_uid = EXCLUDED.actor_uid,
           action = EXCLUDED.action,
           created_at = EXCLUDED.created_at,
           data = EXCLUDED.data`,
        [log.id, log.actorUid, log.action, String(log.createdAt ?? new Date().toISOString()), JSON.stringify(log)],
      );
    }

    // Sync global settings
    if (snapshot.settings) {
      await client.query(
        `INSERT INTO mti_settings (id, updated_at, data)
         VALUES ($1, $2, $3::jsonb)
         ON CONFLICT (id) DO UPDATE SET
           updated_at = EXCLUDED.updated_at,
           data = EXCLUDED.data`,
        ['global', String(snapshot.settings.updatedAt ?? new Date().toISOString()), JSON.stringify(snapshot.settings)],
      );
    }

    await client.query('COMMIT');
    return true;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    console.warn('[neonStore] Failed to persist snapshot to Neon:', err instanceof Error ? err.message : err);
    return false;
  } finally {
    client.release();
  }
}

export function queueSnapshotPersistToNeon(snapshot: NeonAppSnapshot): void {
  if (!isNeonConfigured()) return;
  const clone = JSON.parse(JSON.stringify(snapshot)) as NeonAppSnapshot;
  persistTail = persistTail
    .then(async () => {
      await persistSnapshotToNeon(clone);
    })
    .catch(() => undefined);
}

export async function flushNeonSyncQueue(): Promise<void> {
  await persistTail;
}

export async function closeNeonPool(): Promise<void> {
  await persistTail;
  if (cachedPool) {
    const p = cachedPool;
    cachedPool = null;
    schemaPromise = null;
    await p.end().catch(() => undefined);
  }
}
