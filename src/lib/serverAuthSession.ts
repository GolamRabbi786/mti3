import type { User } from 'firebase/auth';
import { auth } from './firebase.ts';

const SERVER_TOKEN_STORAGE_KEY = 'mti_server_auth_token_v1';
const SERVER_USER_STORAGE_KEY = 'mti_server_auth_user_v1';

export interface ServerSessionUserRecord {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  photoURL?: string;
}

let inMemoryToken: string | null = null;
let inMemoryUser: ServerSessionUserRecord | null = null;

function readStorage(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (value === null) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getStoredServerToken(): string | null {
  if (inMemoryToken) return inMemoryToken;
  const raw = readStorage(SERVER_TOKEN_STORAGE_KEY);
  inMemoryToken = raw || null;
  return inMemoryToken;
}

export function getStoredServerUserRecord(): ServerSessionUserRecord | null {
  if (inMemoryUser) return inMemoryUser;
  const raw = readStorage(SERVER_USER_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ServerSessionUserRecord;
    if (parsed && typeof parsed.uid === 'string' && typeof parsed.email === 'string') {
      inMemoryUser = parsed;
      return parsed;
    }
  } catch {
    // ignore corrupted cache
  }
  return null;
}

export function saveServerSessionState(
  token: string | null,
  user: ServerSessionUserRecord | null,
): void {
  inMemoryToken = token || null;
  inMemoryUser = user || null;
  writeStorage(SERVER_TOKEN_STORAGE_KEY, inMemoryToken);
  writeStorage(SERVER_USER_STORAGE_KEY, user ? JSON.stringify(user) : null);
}

export function clearServerSessionState(): void {
  saveServerSessionState(null, null);
}

export function isServerAuthUid(uid?: string | null): boolean {
  if (!uid) return false;
  return uid === 'srv_admin_786' || uid.startsWith('usr_srv_');
}

export function isLocalFallbackUid(uid?: string | null): boolean {
  return Boolean(uid && uid.startsWith('usr_local_'));
}

export function createServerAuthUser(
  record: ServerSessionUserRecord,
  token?: string | null,
): User {
  const getTokenValue = () => token || getStoredServerToken() || '';
  const shim = {
    uid: record.uid,
    email: record.email,
    displayName: record.displayName,
    photoURL: record.photoURL ?? null,
    emailVerified: true,
    isAnonymous: false,
    tenantId: null,
    providerId: 'mti.server',
    refreshToken: '',
    providerData: [{ providerId: 'mti.server', uid: record.uid, email: record.email }],
    metadata: {},
    getIdToken: async () => getTokenValue(),
    getIdTokenResult: async () => ({
      token: getTokenValue(),
      expirationTime: new Date(Date.now() + 7 * 24 * 3600000).toISOString(),
      claims: { email_verified: true, email: record.email },
    }),
    reload: async () => undefined,
    delete: async () => undefined,
    toJSON: () => ({}),
  };
  return shim as unknown as User;
}

/**
 * Returns the active Firebase Auth user if signed in with Firebase, or the
 * active Server Auth user shim (`usr_srv_*` / `srv_admin_786`) if signed in via
 * verification-free email/password or built-in admin auth.
 */
export function getActiveClientUser(): User | null {
  if (auth.currentUser) {
    return auth.currentUser;
  }
  const rec = getStoredServerUserRecord();
  const tok = getStoredServerToken();
  if (rec && tok) {
    return createServerAuthUser(rec, tok);
  }
  return null;
}

export async function getActiveAuthToken(forceRefresh = false): Promise<string | null> {
  if (auth.currentUser) {
    try {
      return await auth.currentUser.getIdToken(forceRefresh);
    } catch {
      return null;
    }
  }
  return getStoredServerToken();
}
