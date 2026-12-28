import type {
  AgentApplicationInput,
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
  TicketServiceType,
  TravelPackage,
  UserProfile,
  UserRole,
  VisaCountry,
  WalletTransaction,
} from './types.ts';
import {
  clearServerSessionState,
  getActiveAuthToken,
  getStoredServerToken,
  getStoredServerUserRecord,
  saveServerSessionState,
  type ServerSessionUserRecord,
} from './serverAuthSession.ts';

export class ApiRequestError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }
}

async function apiFetch<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    auth?: boolean;
    explicitToken?: string | null;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.auth !== false) {
    const token =
      options.explicitToken !== undefined
        ? options.explicitToken
        : await getActiveAuthToken(false);
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const resp = await fetch(url, {
    method: options.method || 'GET',
    headers,
    credentials: 'include',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await resp.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }

  if (!resp.ok) {
    const code = typeof json.code === 'string' ? json.code : `HTTP_${resp.status}`;
    const msg =
      typeof json.error === 'string' && json.error
        ? json.error
        : `Request failed with status ${resp.status}`;
    throw new ApiRequestError(resp.status, code, msg);
  }

  return json as T;
}

export interface ServerAuthSuccessResponse {
  ok: true;
  token?: string;
  user: ServerSessionUserRecord;
  profile: UserProfile;
}

export async function registerWithServerAuth(params: {
  displayName: string;
  email: string;
  password: string;
  agentApplication?: AgentApplicationInput;
}): Promise<ServerAuthSuccessResponse> {
  const data = await apiFetch<ServerAuthSuccessResponse>('/api/auth/register', {
    method: 'POST',
    auth: false,
    body: params,
  });
  saveServerSessionState(data.token || null, data.user);
  return data;
}

export async function loginWithServerAuth(params: {
  email: string;
  password: string;
}): Promise<ServerAuthSuccessResponse> {
  const data = await apiFetch<ServerAuthSuccessResponse>('/api/auth/login', {
    method: 'POST',
    auth: false,
    body: params,
  });
  saveServerSessionState(data.token || null, data.user);
  return data;
}

export async function logoutServerAuth(): Promise<void> {
  clearServerSessionState();
  try {
    await apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST', auth: false });
  } catch {
    // Non-fatal
  }
}

export async function hydrateServerSession(): Promise<{
  authenticated: boolean;
  token?: string;
  user: ServerSessionUserRecord | null;
  profile: UserProfile | null;
}> {
  const storedTok = getStoredServerToken();
  const storedUser = getStoredServerUserRecord();
  try {
    const data = await apiFetch<{
      authenticated: boolean;
      token?: string;
      user: ServerSessionUserRecord | null;
      profile: UserProfile | null;
    }>('/api/auth/session', {
      method: 'GET',
      auth: true,
      explicitToken: storedTok,
    });
    if (data.authenticated && data.user) {
      saveServerSessionState(data.token || storedTok, data.user);
      return data;
    }
    // Keep stored session alive until user explicitly clicks Logout (prevents APK refresh/cold-start logouts)
    if (storedTok && storedUser) {
      return {
        authenticated: true,
        token: storedTok,
        user: storedUser,
        profile: null,
      };
    }
    return data;
  } catch {
    if (storedTok && storedUser) {
      return {
        authenticated: true,
        token: storedTok,
        user: storedUser,
        profile: null,
      };
    }
    return { authenticated: false, user: null, profile: null };
  }
}

export async function syncFirebaseUserToServer(params: {
  token: string;
  profile?: Partial<UserProfile>;
  agentApplication?: AgentApplicationInput;
}): Promise<UserProfile | null> {
  try {
    const res = await apiFetch<{ ok: boolean; profile: UserProfile }>('/api/auth/firebase-sync', {
      method: 'POST',
      explicitToken: params.token,
      body: {
        profile: params.profile,
        agentApplication: params.agentApplication,
      },
    });
    return res.profile ?? null;
  } catch {
    return null;
  }
}

export async function mirrorEntityToServer(payload: {
  entityType:
    | 'user'
    | 'booking'
    | 'wallet_transaction'
    | 'inquiry'
    | 'review'
    | 'traveler'
    | 'saved_item'
    | 'package'
    | 'promotion'
    | 'manual_flight'
    | 'visa_country'
    | 'staff_invite'
    | 'settings'
    | 'audit_log';
  op?: 'upsert' | 'delete';
  id?: string;
  uid?: string;
  record?: unknown;
}): Promise<void> {
  try {
    const token = await getActiveAuthToken(false);
    if (!token || token === 'local-session-token') return;
    await apiFetch<{ ok: boolean }>('/api/app/sync/firebase-mirror', {
      method: 'POST',
      explicitToken: token,
      body: payload,
    });
  } catch {
    // Non-blocking dual-database mirror
  }
}

// --- Public Bootstrap ---
export interface PublicBootstrapPayload {
  settings: BusinessSettings;
  packages: TravelPackage[];
  promotions: Promotion[];
  manualFlights: ManualFlight[];
  visaCountries: VisaCountry[];
  reviews: Review[];
}

export async function fetchServerPublicBootstrap(): Promise<PublicBootstrapPayload | null> {
  try {
    return await apiFetch<PublicBootstrapPayload>('/api/app/public/bootstrap', {
      method: 'GET',
      auth: false,
    });
  } catch {
    return null;
  }
}

export async function createServerInquiry(
  input: Omit<Inquiry, 'id' | 'status' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<{ id: string; inquiry: Inquiry } | null> {
  try {
    return await apiFetch<{ ok: true; id: string; inquiry: Inquiry }>('/api/app/inquiries', {
      method: 'POST',
      body: input,
    });
  } catch {
    return null;
  }
}

// --- Authenticated Traveler Endpoints ---
export async function fetchServerProfile(): Promise<{
  profile: UserProfile;
  travelers: SavedTraveler[];
  savedItems: SavedItem[];
} | null> {
  return apiFetch<{
    ok: true;
    profile: UserProfile;
    travelers: SavedTraveler[];
    savedItems: SavedItem[];
  }>('/api/app/profile');
}

export async function patchServerProfile(
  updates: Partial<UserProfile> & { agentApplication?: AgentApplicationInput },
): Promise<UserProfile> {
  const res = await apiFetch<{ ok: true; profile: UserProfile }>('/api/app/profile', {
    method: 'PATCH',
    body: updates,
  });
  return res.profile;
}

export async function fetchServerTravelers(): Promise<SavedTraveler[]> {
  const res = await apiFetch<{ ok: true; travelers: SavedTraveler[] }>('/api/app/travelers');
  return res.travelers;
}

export async function saveServerTraveler(
  traveler: Omit<SavedTraveler, 'id' | 'userId' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<SavedTraveler> {
  const res = await apiFetch<{ ok: true; traveler: SavedTraveler }>('/api/app/travelers', {
    method: 'POST',
    body: traveler,
  });
  return res.traveler;
}

export async function deleteServerTraveler(id: string): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/app/travelers/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function fetchServerSavedItems(): Promise<SavedItem[]> {
  const res = await apiFetch<{ ok: true; savedItems: SavedItem[] }>('/api/app/saved');
  return res.savedItems;
}

export async function saveServerItem(
  item: Omit<SavedItem, 'userId' | 'createdAt'>,
): Promise<SavedItem> {
  const res = await apiFetch<{ ok: true; item: SavedItem }>('/api/app/saved', {
    method: 'POST',
    body: item,
  });
  return res.item;
}

export async function deleteServerItem(id: string): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/app/saved/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function fetchServerReviews(): Promise<Review[]> {
  const res = await apiFetch<{ ok: true; reviews: Review[] }>('/api/app/reviews');
  return res.reviews;
}

export async function createServerReview(
  input: Omit<Review, 'id' | 'status' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<Review> {
  const res = await apiFetch<{ ok: true; review: Review }>('/api/app/reviews', {
    method: 'POST',
    body: input,
  });
  return res.review;
}

export async function deleteServerReview(id: string): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/app/reviews/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function fetchServerBookings(): Promise<Booking[]> {
  const token = await getActiveAuthToken(false);
  if (!token) return [];
  const res = await apiFetch<{ ok: true; bookings: Booking[] }>('/api/app/bookings');
  return res.bookings;
}

export async function createServerBooking(
  input: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<{ booking: Booking; walletTx?: WalletTransaction; balanceAfter?: number }> {
  return apiFetch<{
    ok: true;
    booking: Booking;
    walletTx?: WalletTransaction;
    balanceAfter?: number;
  }>('/api/app/bookings', {
    method: 'POST',
    body: input,
  });
}

export async function cancelServerBooking(id: string, reason: string): Promise<Booking> {
  const res = await apiFetch<{ ok: true; booking: Booking }>(
    `/api/app/bookings/${encodeURIComponent(id)}/cancel`,
    { method: 'POST', body: { reason } },
  );
  return res.booking;
}

export async function updateServerBookingPaymentMethod(
  id: string,
  paymentMethod: string,
  notes: string,
  proof?: {
    paymentTrxId?: string;
    paymentSlipDataUrl?: string;
    paymentSlipName?: string;
    paymentVerificationStatus?: Booking['paymentVerificationStatus'];
    paymentSubmittedAt?: string;
  },
): Promise<Booking> {
  const res = await apiFetch<{ ok: true; booking: Booking }>(
    `/api/app/bookings/${encodeURIComponent(id)}/payment-method`,
    {
      method: 'POST',
      body: {
        paymentMethod,
        notes,
        ...(proof ?? {}),
      },
    },
  );
  return res.booking;
}

export async function payServerBookingWithWallet(
  bookingId: string,
  note?: string,
): Promise<{ tx: WalletTransaction; booking: Booking; balanceAfter: number }> {
  return apiFetch<{ ok: true; tx: WalletTransaction; booking: Booking; balanceAfter: number }>(
    `/api/app/bookings/${encodeURIComponent(bookingId)}/pay-wallet`,
    { method: 'POST', body: { note } },
  );
}

export async function requestServerTicketService(
  id: string,
  input: {
    serviceType: Exclude<TicketServiceType, 'none'>;
    reason: string;
    reissueDate?: string;
    reissueReturnDate?: string;
  },
): Promise<Booking> {
  const res = await apiFetch<{ ok: true; booking: Booking }>(
    `/api/app/bookings/${encodeURIComponent(id)}/ticket-service`,
    { method: 'POST', body: input },
  );
  return res.booking;
}

export async function fetchServerWalletTransactions(): Promise<WalletTransaction[]> {
  const token = await getActiveAuthToken(false);
  if (!token) return [];
  const res = await apiFetch<{ ok: true; transactions: WalletTransaction[] }>(
    '/api/app/wallet-transactions',
  );
  return res.transactions;
}

export async function submitServerDeposit(input: {
  amountUsd: number;
  displayCurrency?: string;
  displayAmount?: number;
  paymentMethod: string;
  paymentRef?: string;
  paymentTrxId?: string;
  paymentSlipDataUrl?: string;
  paymentSlipName?: string;
  note?: string;
}): Promise<{ tx: WalletTransaction; balanceAfter: number; pendingVerification?: boolean }> {
  return apiFetch<{
    ok: true;
    tx: WalletTransaction;
    balanceAfter: number;
    pendingVerification?: boolean;
  }>(
    '/api/app/wallet-transactions/deposit',
    { method: 'POST', body: input },
  );
}

// --- Desk Endpoints ---
export async function fetchServerDeskSnapshot(): Promise<{
  bookings: Booking[];
  inquiries: Inquiry[];
  walletTransactions: WalletTransaction[];
  users: UserProfile[];
  reviews: Review[];
}> {
  return apiFetch('/api/app/desk/snapshot');
}

export async function findServerUserUidByEmail(email: string): Promise<string | null> {
  const res = await apiFetch<{ ok: true; uid: string | null }>(
    `/api/app/desk/find-user?email=${encodeURIComponent(email)}`,
  );
  return res.uid;
}

export async function updateServerDeskBooking(
  id: string,
  updates: Partial<Booking>,
): Promise<Booking> {
  const res = await apiFetch<{ ok: true; booking: Booking }>(
    `/api/app/desk/bookings/${encodeURIComponent(id)}`,
    { method: 'POST', body: updates },
  );
  return res.booking;
}

export async function verifyServerDeskBookingPayment(input: {
  bookingId: string;
  decision: 'confirm' | 'reject';
  note?: string;
}): Promise<Booking> {
  const res = await apiFetch<{ ok: true; booking: Booking }>(
    `/api/app/desk/bookings/${encodeURIComponent(input.bookingId)}/verify-payment`,
    {
      method: 'POST',
      body: { decision: input.decision, note: input.note },
    },
  );
  return res.booking;
}

export async function reviewServerDeskWalletDeposit(input: {
  txId: string;
  decision: 'confirm' | 'reject';
  note?: string;
  fallbackTx?: Partial<WalletTransaction>;
}): Promise<{ tx: WalletTransaction; balanceAfter: number }> {
  return apiFetch<{ ok: true; tx: WalletTransaction; balanceAfter: number }>(
    `/api/app/desk/wallet-transactions/${encodeURIComponent(input.txId)}/review`,
    {
      method: 'POST',
      body: {
        decision: input.decision,
        note: input.note,
        ...(input.fallbackTx ? { fallbackTx: input.fallbackTx } : {}),
      },
    },
  );
}

export async function autoRefundServerBooking(input: {
  bookingId: string;
  cancellationFeeUsd: number;
  deskNote?: string;
  serviceType?: Exclude<TicketServiceType, 'none'>;
}): Promise<{ tx: WalletTransaction; booking: Booking; balanceAfter: number }> {
  return apiFetch<{ ok: true; tx: WalletTransaction; booking: Booking; balanceAfter: number }>(
    `/api/app/desk/bookings/${encodeURIComponent(input.bookingId)}/auto-refund`,
    { method: 'POST', body: input },
  );
}

export async function updateServerDeskInquiry(
  id: string,
  status: Inquiry['status'],
  adminNotes: string,
): Promise<Inquiry> {
  const res = await apiFetch<{ ok: true; inquiry: Inquiry }>(
    `/api/app/desk/inquiries/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: { status, adminNotes } },
  );
  return res.inquiry;
}

export async function adjustServerWallet(input: {
  targetUid: string;
  amountUsd: number;
  direction: 'credit' | 'debit';
  note: string;
}): Promise<{ tx: WalletTransaction; balanceAfter: number }> {
  return apiFetch<{ ok: true; tx: WalletTransaction; balanceAfter: number }>(
    '/api/app/desk/wallet-adjust',
    { method: 'POST', body: input },
  );
}

// --- Admin Endpoints ---
export interface ServerAdminSnapshot {
  settings: BusinessSettings;
  users: UserProfile[];
  bookings: Booking[];
  packages: TravelPackage[];
  promotions: Promotion[];
  manualFlights: ManualFlight[];
  visaCountries: VisaCountry[];
  inquiries: Inquiry[];
  reviews: Review[];
  auditLogs: AuditLog[];
  staffInvites: StaffInvite[];
  walletTransactions: WalletTransaction[];
}

export async function fetchServerAdminSnapshot(): Promise<ServerAdminSnapshot> {
  return apiFetch<ServerAdminSnapshot & { ok: true }>('/api/app/admin/snapshot');
}

export async function updateServerAdminUserRole(
  uid: string,
  role: UserRole,
  accountStatus: UserProfile['accountStatus'],
  extra?: {
    loyaltyTier?: UserProfile['loyaltyTier'];
    loyaltyPoints?: number;
    agentStatus?: UserProfile['agentStatus'];
    agentCommissionPercent?: number;
    agentReviewNote?: string;
  },
): Promise<UserProfile> {
  const res = await apiFetch<{ ok: true; user: UserProfile }>(
    `/api/app/admin/users/${encodeURIComponent(uid)}`,
    { method: 'PATCH', body: { role, accountStatus, ...(extra || {}) } },
  );
  return res.user;
}

export async function reviewServerAgentApplication(
  uid: string,
  decision: 'approved' | 'rejected',
  options?: { reviewNote?: string; commissionPercent?: number },
): Promise<UserProfile> {
  const res = await apiFetch<{ ok: true; user: UserProfile }>(
    `/api/app/admin/users/${encodeURIComponent(uid)}/agent-review`,
    { method: 'POST', body: { decision, ...(options || {}) } },
  );
  return res.user;
}

export async function deleteServerAdminUser(uid: string): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/app/admin/users/${encodeURIComponent(uid)}`, {
    method: 'DELETE',
  });
}

export async function saveServerPackage(
  pkg: Omit<TravelPackage, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<string> {
  const res = await apiFetch<{ ok: true; id: string }>('/api/app/admin/packages', {
    method: 'POST',
    body: pkg,
  });
  return res.id;
}

export async function deleteServerPackage(id: string): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/app/admin/packages/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function saveServerPromotion(
  promo: Omit<Promotion, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<string> {
  const res = await apiFetch<{ ok: true; id: string }>('/api/app/admin/promotions', {
    method: 'POST',
    body: promo,
  });
  return res.id;
}

export async function deleteServerPromotion(id: string): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/app/admin/promotions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function saveServerManualFlight(
  flight: Omit<ManualFlight, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<string> {
  const res = await apiFetch<{ ok: true; id: string }>('/api/app/admin/manual-flights', {
    method: 'POST',
    body: flight,
  });
  return res.id;
}

export async function deleteServerManualFlight(id: string): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/app/admin/manual-flights/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function saveServerVisaCountry(
  country: Omit<VisaCountry, 'id' | 'updatedBy' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<string> {
  const res = await apiFetch<{ ok: true; id: string }>('/api/app/admin/visa-countries', {
    method: 'POST',
    body: country,
  });
  return res.id;
}

export async function deleteServerVisaCountry(id: string): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/app/admin/visa-countries/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function updateServerReviewStatus(
  id: string,
  status: Review['status'],
): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/app/admin/reviews/${encodeURIComponent(id)}/status`, {
    method: 'POST',
    body: { status },
  });
}

export async function deleteServerAdminReview(id: string): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/app/admin/reviews/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function deleteServerAdminInquiry(id: string): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/app/admin/inquiries/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function deleteServerAdminBooking(id: string): Promise<void> {
  await apiFetch<{ ok: true }>(`/api/app/admin/bookings/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export interface SaveStaffInviteResult {
  invite: StaffInvite;
  accountProvisioned?: boolean;
  user?: UserProfile;
}

export async function saveServerStaffInviteResult(input: {
  email: string;
  displayName: string;
  role: 'staff' | 'manager';
  department?: string;
  active?: boolean;
  password?: string;
}): Promise<SaveStaffInviteResult> {
  const res = await apiFetch<{
    ok: true;
    invite: StaffInvite;
    accountProvisioned?: boolean;
    user?: UserProfile;
  }>('/api/app/admin/staff-invites', {
    method: 'POST',
    body: input,
  });
  return {
    invite: res.invite,
    accountProvisioned: res.accountProvisioned,
    user: res.user,
  };
}

export async function saveServerStaffInvite(input: {
  email: string;
  displayName: string;
  role: 'staff' | 'manager';
  department?: string;
  active?: boolean;
  password?: string;
}): Promise<StaffInvite> {
  const res = await saveServerStaffInviteResult(input);
  return res.invite;
}

export async function deleteServerStaffInvite(emailKey: string): Promise<void> {
  await apiFetch<{ ok: true }>(
    `/api/app/admin/staff-invites/${encodeURIComponent(emailKey)}`,
    { method: 'DELETE' },
  );
}

export async function saveServerSettings(settings: BusinessSettings): Promise<BusinessSettings> {
  const res = await apiFetch<{ ok: true; settings: BusinessSettings }>(
    '/api/app/admin/settings',
    { method: 'PUT', body: settings },
  );
  return res.settings;
}

export async function seedServerStarterCatalog(): Promise<void> {
  await apiFetch<{ ok: true }>('/api/app/admin/seed', { method: 'POST' });
}

export async function seedServerDomesticFlights(): Promise<{
  ok: true;
  added: number;
  total: number;
  domesticTotal: number;
}> {
  return apiFetch<{
    ok: true;
    added: number;
    total: number;
    domesticTotal: number;
  }>('/api/app/admin/manual-flights/seed-domestic', { method: 'POST' });
}
