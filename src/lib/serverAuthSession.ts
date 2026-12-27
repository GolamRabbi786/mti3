import type { User } from 'firebase/auth';
import { auth } from './firebase.ts';

const SERVER_TOKEN_STORAGE_KEY = 'mti_server_auth_token_v1';
const SERVER_USER_STORAGE_KEY = 'mti_server_auth_user_v1';

interface MtiNativeAuthBridge {
  saveAuthSession?: (token: string, userJson: string) => void;
  getAuthSession?: () => string;
  clearAuthSession?: () => void;
}

function getNativeAuthBridge(): MtiNativeAuthBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = (window as unknown as { MtiAndroidApp?: MtiNativeAuthBridge }).MtiAndroidApp;
  return bridge && typeof bridge === 'object' ? bridge : null;
}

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

function readNativeBridgeSession(): { token: string | null; user: ServerSessionUserRecord | null } {
  const bridge = getNativeAuthBridge();
  if (!bridge?.getAuthSession) return { token: null, user: null };
  try {
    const raw = bridge.getAuthSession();
    if (!raw) return { token: null, user: null };
    const parsed = JSON.parse(raw) as { token?: string; user?: ServerSessionUserRecord };
    const token = typeof parsed.token === 'string' && parsed.token.trim() ? parsed.token.trim() : null;
    const user =
      parsed.user && typeof parsed.user.uid === 'string' && typeof parsed.user.email === 'string'
        ? parsed.user
        : null;
    if (token) writeStorage(SERVER_TOKEN_STORAGE_KEY, token);
    if (user) writeStorage(SERVER_USER_STORAGE_KEY, JSON.stringify(user));
    return { token, user };
  } catch {
    return { token: null, user: null };
  }
}

export function getStoredServerToken(): string | null {
  if (inMemoryToken) return inMemoryToken;
  const raw = readStorage(SERVER_TOKEN_STORAGE_KEY);
  if (raw) {
    inMemoryToken = raw;
    return inMemoryToken;
  }
  const native = readNativeBridgeSession();
  if (native.token) {
    inMemoryToken = native.token;
    if (native.user && !inMemoryUser) inMemoryUser = native.user;
    return inMemoryToken;
  }
  return null;
}

export function getStoredServerUserRecord(): ServerSessionUserRecord | null {
  if (inMemoryUser) return inMemoryUser;
  const raw = readStorage(SERVER_USER_STORAGE_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as ServerSessionUserRecord;
      if (parsed && typeof parsed.uid === 'string' && typeof parsed.email === 'string') {
        inMemoryUser = parsed;
        return parsed;
      }
    } catch {
      // ignore corrupted cache
    }
  }
  const native = readNativeBridgeSession();
  if (native.user) {
    inMemoryUser = native.user;
    if (native.token && !inMemoryToken) inMemoryToken = native.token;
    return inMemoryUser;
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
  const userJson = user ? JSON.stringify(user) : null;
  writeStorage(SERVER_USER_STORAGE_KEY, userJson);

  // Mirror to Android native SharedPreferences so refreshing, exiting, or clearing recents never logs out
  const bridge = getNativeAuthBridge();
  try {
    if (inMemoryToken && userJson) {
      bridge?.saveAuthSession?.(inMemoryToken, userJson);
    } else if (!inMemoryToken && !userJson) {
      bridge?.clearAuthSession?.();
    }
  } catch {
    // Non-fatal in web browsers
  }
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
      expirationTime: new Date(Date.now() + 365 * 24 * 3600000).toISOString(),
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
