import type { User } from 'firebase/auth';

/**
 * Device-local account registry.
 *
 * The Firebase project this app is wired to ships with the Email/Password
 * sign-in provider disabled (accounts:signUp answers OPERATION_NOT_ALLOWED),
 * and its Firestore rules reject client-side profile writes. To keep the
 * customer journey working, email accounts are mirrored into this browser with
 * a salted SHA-256 hash. Passwords are never stored in plain text.
 */

const LOCAL_ACCOUNTS_KEY = 'mti_local_accounts_v1';
const LOCAL_SESSION_KEY = 'mti_local_session_v1';

export interface LocalAccount {
  uid: string;
  email: string;
  displayName: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

export class LocalAuthError extends Error {
  code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'LocalAuthError';
    this.code = code;
  }
}

function randomHex(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buffer);
  } else {
    for (let i = 0; i < buffer.length; i += 1) {
      buffer[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(buffer)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function loadLocalAccounts(): LocalAccount[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LocalAccount[]) : [];
  } catch {
    return [];
  }
}

function saveLocalAccounts(accounts: LocalAccount[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // Ignore storage quota errors
  }
}

export function getLocalSessionEmail(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(LOCAL_SESSION_KEY) || null;
  } catch {
    return null;
  }
}

export function setLocalSessionEmail(email: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_SESSION_KEY, email);
    const bridge = (
      window as Window & {
        MtiAndroidApp?: { saveLocalSessionEmail?: (e: string) => void };
      }
    ).MtiAndroidApp;
    bridge?.saveLocalSessionEmail?.(email);
  } catch {
    // Ignore storage errors
  }
}

export function clearLocalSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LOCAL_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function isEmailPasswordDisabledError(error: unknown): boolean {
  const code = (error as { code?: string })?.code ?? '';
  const message = error instanceof Error ? error.message : String(error ?? '');
  return (
    code === 'auth/operation-not-allowed' ||
    code === 'auth/admin-restricted-operation' ||
    message.includes('OPERATION_NOT_ALLOWED') ||
    message.includes('operation-not-allowed')
  );
}

let providerProbe: Promise<boolean> | null = null;

/**
 * Probes (once per page load) whether the Firebase project accepts
 * Email/Password sign-in. Used only to show an explanatory notice.
 */
export function probeEmailPasswordProvider(): Promise<boolean> {
  if (!providerProbe) {
    providerProbe = (async () => {
      try {
        const [{ signInWithEmailAndPassword }, { auth }] = await Promise.all([
          import('firebase/auth'),
          import('./firebase.ts'),
        ]);
        await signInWithEmailAndPassword(
          auth,
          `provider-probe-${Date.now()}@mti-probe.invalid`,
          'provider-probe-password',
        );
        return false;
      } catch (err) {
        return isEmailPasswordDisabledError(err);
      }
    })();
  }
  return providerProbe;
}

export async function registerLocalAccount(
  displayName: string,
  email: string,
  password: string,
): Promise<LocalAccount> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = displayName.trim() || cleanEmail.split('@')[0] || 'Traveler';
  if (password.length < 6) {
    throw new LocalAuthError('auth/weak-password', 'Password should be at least 6 characters long.');
  }
  const accounts = loadLocalAccounts();
  if (accounts.some((a) => a.email === cleanEmail)) {
    throw new LocalAuthError(
      'auth/email-already-in-use',
      'An account with this email already exists. Please sign in instead.',
    );
  }
  const salt = randomHex(16);
  const account: LocalAccount = {
    uid: `usr_local_${randomHex(10)}`,
    email: cleanEmail,
    displayName: cleanName,
    salt,
    passwordHash: await hashPassword(password, salt),
    createdAt: new Date().toISOString(),
  };
  saveLocalAccounts([...accounts, account]);
  setLocalSessionEmail(cleanEmail);
  return account;
}

export async function signInLocalAccount(email: string, password: string): Promise<LocalAccount> {
  const cleanEmail = email.trim().toLowerCase();
  const account = loadLocalAccounts().find((a) => a.email === cleanEmail);
  if (!account) {
    throw new LocalAuthError(
      'auth/user-not-found',
      'No account found for this email on this device. Please sign up first.',
    );
  }
  const hash = await hashPassword(password, account.salt);
  if (hash !== account.passwordHash) {
    throw new LocalAuthError('auth/wrong-password', 'Incorrect password. Please try again.');
  }
  setLocalSessionEmail(cleanEmail);
  return account;
}

export function findLocalAccountByEmail(email: string): LocalAccount | null {
  const cleanEmail = email.trim().toLowerCase();
  return loadLocalAccounts().find((a) => a.email === cleanEmail) ?? null;
}

/**
 * Builds a Firebase-compatible user object for a device-local account so the
 * rest of the app can keep using `firebaseUser` uniformly.
 */
export function createLocalAuthUser(account: LocalAccount): User {
  const shim = {
    uid: account.uid,
    email: account.email,
    displayName: account.displayName,
    photoURL: null as string | null,
    emailVerified: true,
    isAnonymous: false,
    tenantId: null,
    providerId: 'local.email',
    refreshToken: '',
    providerData: [{ providerId: 'local.email', uid: account.uid }],
    metadata: {},
    getIdToken: async () => 'local-session-token',
    getIdTokenResult: async () => ({
      token: 'local-session-token',
      expirationTime: new Date(Date.now() + 3600000).toISOString(),
      claims: {},
    }),
    reload: async () => undefined,
    delete: async () => undefined,
    toJSON: () => ({}),
  };
  return shim as unknown as User;
}
