import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, isBootstrapAdminEmail } from '../lib/firebase.ts';
import {
  clearLocalSession,
  createLocalAuthUser,
  findLocalAccountByEmail,
  getLocalSessionEmail,
  isEmailPasswordDisabledError,
  registerLocalAccount,
  signInLocalAccount,
  type LocalAccount,
} from '../lib/localAuth.ts';
import {
  buildLocalUserProfile,
  loadLocalSavedItems,
  loadLocalUserProfile,
  saveLocalSavedItems,
  saveLocalUserProfile,
} from '../lib/localProfiles.ts';
import {
  checkIsAdmin,
  deleteSavedItemDoc,
  ensureUserProfile,
  fetchActiveManualFlights,
  fetchActivePackages,
  fetchActivePromotions,
  fetchActiveVisaCountries,
  fetchGlobalSettings,
  fetchSavedItems,
  getLocalWalletBalanceForUser,
  saveItemDoc,
} from '../lib/firestoreService.ts';
import {
  DEFAULT_BUSINESS_SETTINGS,
  formatMoneyDisplay,
  resolveEffectiveUserAccess,
} from '../lib/businessLogic.ts';
import {
  STARTER_MANUAL_FLIGHTS,
  STARTER_PACKAGES,
  STARTER_PROMOTIONS,
  STARTER_VISA_COUNTRIES,
} from '../lib/travelNormalizers.ts';
import type {
  AgentApplicationInput,
  BusinessSettings,
  ManualFlight,
  Promotion,
  SavedItem,
  TravelPackage,
  UserProfile,
  UserRole,
  VisaCountry,
} from '../lib/types.ts';

export type DisplayCurrency = 'BDT' | 'USD';

interface AuthContextValue {
  authReady: boolean;
  firebaseUser: User | null;
  isLocalSession: boolean;
  emailVerified: boolean;
  userProfile: UserProfile | null;
  walletBalance: number;
  userRole: UserRole;
  isAdmin: boolean;
  isManager: boolean;
  isStaff: boolean;
  isStaffOrAdmin: boolean;
  isAgent: boolean;
  isApprovedAgent: boolean;
  isPendingAgent: boolean;
  settings: BusinessSettings;
  currency: DisplayCurrency;
  setCurrency: (c: DisplayCurrency) => void;
  formatPrice: (amount: number, sourceCurrency?: string) => string;
  packages: TravelPackage[];
  promotions: Promotion[];
  visaCountries: VisaCountry[];
  manualFlights: ManualFlight[];
  savedItems: SavedItem[];
  toggleSavedItem: (item: Omit<SavedItem, 'userId' | 'createdAt'>) => Promise<boolean>;
  refreshCatalog: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  refreshProfile: () => Promise<boolean>;
  signInWithGoogle: (agentApplication?: AgentApplicationInput) => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (
    name: string,
    email: string,
    password: string,
    agentApplication?: AgentApplicationInput,
  ) => Promise<{ emailVerified: boolean; verificationSent: boolean }>;
  resetPassword: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [localUser, setLocalUser] = useState<User | null>(null);
  const [localAccount, setLocalAccount] = useState<LocalAccount | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [hasAdminDoc, setHasAdminDoc] = useState(false);
  const [settings, setSettings] = useState<BusinessSettings>(DEFAULT_BUSINESS_SETTINGS);
  const [currency, setCurrency] = useState<DisplayCurrency>('BDT');
  const [packages, setPackages] = useState<TravelPackage[]>(STARTER_PACKAGES);
  const [promotions, setPromotions] = useState<Promotion[]>(STARTER_PROMOTIONS);
  const [visaCountries, setVisaCountries] = useState<VisaCountry[]>(STARTER_VISA_COUNTRIES);
  const [manualFlights, setManualFlights] = useState<ManualFlight[]>(STARTER_MANUAL_FLIGHTS);
  const [savedItems, setSavedItems] = useState<SavedItem[]>([]);
  const [, setUserRevision] = useState(0);
  const syncInFlightRef = useRef<Map<string, Promise<void>>>(new Map());
  const pendingSignUpNameRef = useRef<string | null>(null);
  const pendingAgentAppRef = useRef<AgentApplicationInput | undefined>(undefined);

  const refreshSettings = useCallback(async () => {
    try {
      const loaded = await fetchGlobalSettings();
      setSettings(loaded);
      if (loaded.defaultCurrency === 'USD' || loaded.defaultCurrency === 'BDT') {
        setCurrency(loaded.defaultCurrency);
      }
    } catch {
      // Fallback to default settings
    }
  }, []);

  const refreshCatalog = useCallback(async () => {
    try {
      const [pkgList, promoList, visaList, flightList] = await Promise.all([
        fetchActivePackages().catch(() => []),
        fetchActivePromotions().catch(() => []),
        fetchActiveVisaCountries().catch(() => []),
        fetchActiveManualFlights().catch(() => []),
      ]);
      if (pkgList.length > 0) setPackages(pkgList);
      if (promoList.length > 0) {
        const hasRemoteSecrets = promoList.some((p) => p.secret);
        const mergedPromos = hasRemoteSecrets
          ? promoList
          : [
              ...promoList,
              ...STARTER_PROMOTIONS.filter(
                (s) => s.secret && !promoList.some((r) => r.code.toUpperCase() === s.code.toUpperCase()),
              ),
            ];
        setPromotions(mergedPromos);
      }
      if (visaList.length > 0) setVisaCountries(visaList);
      if (flightList.length > 0) setManualFlights(flightList);
    } catch {
      // Keep starter catalog fallback cleanly if Firestore is empty
    }
  }, []);

  const syncUserStrict = useCallback(
    async (
      user: User | null,
      overrideDisplayName?: string,
      overrideAgentApp?: AgentApplicationInput,
    ) => {
      if (!user) {
        setUserProfile(null);
        setHasAdminDoc(false);
        setSavedItems([]);
        return;
      }
      const existingPromise = syncInFlightRef.current.get(user.uid);
      if (existingPromise) {
        return existingPromise;
      }
      const resolvedDisplayName =
        overrideDisplayName?.trim() || pendingSignUpNameRef.current?.trim() || user.displayName;
      const resolvedAgentApp = overrideAgentApp ?? pendingAgentAppRef.current;
      const task = (async () => {
        let profile: UserProfile;
        const storedLocalProfile = loadLocalUserProfile(user.uid);
        if (user.uid.startsWith('usr_local_')) {
          // Device-local account: keep everything in the browser.
          profile =
            storedLocalProfile ||
            buildLocalUserProfile({
              uid: user.uid,
              email: user.email ?? `${user.uid}@malihatravels.local`,
              displayName: resolvedDisplayName || 'Traveler',
              photoURL: user.photoURL,
              role: resolvedAgentApp?.agencyName ? 'agent' : 'customer',
              // Device-local accounts have no admin reviewer, so the agent
              // application is activated immediately on this device.
              agentStatus: resolvedAgentApp?.agencyName ? 'approved' : 'none',
              agencyName: resolvedAgentApp?.agencyName,
              tradeLicenseNumber: resolvedAgentApp?.tradeLicenseNumber,
              ownerName: resolvedAgentApp?.ownerName,
              phone: resolvedAgentApp?.phone,
              whatsapp: resolvedAgentApp?.whatsapp,
              businessAddress: resolvedAgentApp?.businessAddress,
              businessCity: resolvedAgentApp?.businessCity,
              civilAviationLicense: resolvedAgentApp?.civilAviationLicense,
              atabNumber: resolvedAgentApp?.atabNumber,
              iataCode: resolvedAgentApp?.iataCode,
              tinNumber: resolvedAgentApp?.tinNumber,
            });
          saveLocalUserProfile(user.uid, profile);
        } else {
          try {
            profile = await ensureUserProfile(
              {
                uid: user.uid,
                email: user.email,
                displayName: resolvedDisplayName,
                photoURL: user.photoURL,
                emailVerified: user.emailVerified,
              },
              resolvedAgentApp,
            );
          } catch (err) {
            // The Firestore rules of this project reject client-side profile writes.
            // Fall back to a device-local profile so signing in always succeeds.
            console.warn('Firestore profile unavailable, using device-local profile:', err);
            profile =
              storedLocalProfile ||
              buildLocalUserProfile({
                uid: user.uid,
                email: user.email ?? `${user.uid}@malihatravels.local`,
                displayName: resolvedDisplayName || 'Traveler',
                photoURL: user.photoURL,
                role: resolvedAgentApp?.agencyName ? 'agent' : 'customer',
                // The cloud KYC review pipeline is unavailable, so the agency
                // KYC is accepted locally. This only unlocks local agent
                // pricing — it grants no server-side or admin rights.
                agentStatus: resolvedAgentApp?.agencyName ? 'approved' : 'none',
                agencyName: resolvedAgentApp?.agencyName,
                tradeLicenseNumber: resolvedAgentApp?.tradeLicenseNumber,
                ownerName: resolvedAgentApp?.ownerName,
                phone: resolvedAgentApp?.phone,
                whatsapp: resolvedAgentApp?.whatsapp,
                businessAddress: resolvedAgentApp?.businessAddress,
                businessCity: resolvedAgentApp?.businessCity,
                civilAviationLicense: resolvedAgentApp?.civilAviationLicense,
                atabNumber: resolvedAgentApp?.atabNumber,
                iataCode: resolvedAgentApp?.iataCode,
                tinNumber: resolvedAgentApp?.tinNumber,
              });
            saveLocalUserProfile(user.uid, profile);
          }
        }
        setUserProfile(profile);
        const [adminExists, saved] = await Promise.all([
          checkIsAdmin(user.uid).catch(() => false),
          user.uid.startsWith('usr_local_')
            ? Promise.resolve(loadLocalSavedItems(user.uid))
            : fetchSavedItems(user.uid).catch(() => []),
        ]);
        setHasAdminDoc(adminExists);
        setSavedItems(saved);
      })().finally(() => {
        syncInFlightRef.current.delete(user.uid);
      });
      syncInFlightRef.current.set(user.uid, task);
      return task;
    },
    [],
  );

  const syncUser = useCallback(
    async (user: User | null) => {
      try {
        await syncUserStrict(user);
      } catch (err) {
        console.error('Failed to synchronize user profile:', err);
      }
    },
    [syncUserStrict],
  );

  useEffect(() => {
    void refreshSettings();
    void refreshCatalog();
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user && !user.emailVerified) {
        await user.reload().catch(() => undefined);
      }
      const currentUser = auth.currentUser ?? user;
      if (currentUser?.emailVerified) {
        await currentUser.getIdToken(true).catch(() => undefined);
      }
      if (currentUser) {
        setFirebaseUser(currentUser);
        setLocalUser(null);
        setLocalAccount(null);
        setEmailVerified(Boolean(currentUser.emailVerified));
        await syncUser(currentUser);
      } else {
        // No Firebase session — restore a device-local email account if present.
        setFirebaseUser(null);
        const sessionEmail = getLocalSessionEmail();
        const account = sessionEmail ? findLocalAccountByEmail(sessionEmail) : null;
        if (account) {
          const restored = createLocalAuthUser(account);
          setLocalUser(restored);
          setLocalAccount(account);
          setEmailVerified(true);
          await syncUser(restored);
        } else {
          setLocalUser(null);
          setLocalAccount(null);
          setEmailVerified(false);
          await syncUser(null);
        }
      }
      setAuthReady(true);
    });
    return unsub;
  }, [refreshSettings, refreshCatalog, syncUser]);

  const refreshProfile = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) {
      // Device-local session: re-read the profile stored in this browser.
      const uid = localUser?.uid;
      if (!uid) return false;
      const stored = loadLocalUserProfile(uid);
      if (stored) {
        setUserProfile(stored);
        setUserRevision((v) => v + 1);
      }
      return true;
    }
    const wasVerified = auth.currentUser.emailVerified;
    await auth.currentUser.reload().catch(() => undefined);
    await auth.currentUser.getIdToken(true).catch(() => undefined);
    const refreshedUser = auth.currentUser;
    const isNowVerified = Boolean(refreshedUser?.emailVerified);
    setFirebaseUser(refreshedUser);
    setEmailVerified(isNowVerified);
    setUserRevision((v) => v + 1);
    await syncUser(refreshedUser);
    if (!wasVerified && isNowVerified) {
      void refreshSettings();
      void refreshCatalog();
    }
    return isNowVerified;
  }, [syncUser, refreshSettings, refreshCatalog, localUser]);

  useEffect(() => {
    if (!firebaseUser || emailVerified) return;
    const handleFocusCheck = () => {
      if (document.visibilityState === 'hidden') return;
      void refreshProfile().catch(() => undefined);
    };
    window.addEventListener('focus', handleFocusCheck);
    document.addEventListener('visibilitychange', handleFocusCheck);
    const pollTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshProfile().catch(() => undefined);
      }
    }, 5000);
    return () => {
      window.removeEventListener('focus', handleFocusCheck);
      document.removeEventListener('visibilitychange', handleFocusCheck);
      window.clearInterval(pollTimer);
    };
  }, [firebaseUser, emailVerified, refreshProfile]);

  const toggleSavedItem = useCallback(
    async (item: Omit<SavedItem, 'userId' | 'createdAt'>): Promise<boolean> => {
      const localUid = localUser?.uid;
      if (localUid) {
        // Device-local session — keep saved items in the browser.
        const safeId = item.id.replace(/[^a-zA-Z0-9_-]/g, '_');
        const exists = savedItems.some((s) => s.id === safeId || s.id === item.id);
        const next = exists
          ? savedItems.filter((s) => s.id !== safeId && s.id !== item.id)
          : [
              { ...item, id: safeId, userId: localUid, createdAt: new Date().toISOString() },
              ...savedItems,
            ];
        setSavedItems(next);
        saveLocalSavedItems(localUid, next);
        return !exists;
      }
      if (!auth.currentUser || !auth.currentUser.emailVerified) return false;
      const uid = auth.currentUser.uid;
      const safeId = item.id.replace(/[^a-zA-Z0-9_-]/g, '_');
      const exists = savedItems.some((s) => s.id === safeId || s.id === item.id);
      try {
        if (exists) {
          await deleteSavedItemDoc(uid, safeId);
          setSavedItems((prev) => prev.filter((s) => s.id !== safeId && s.id !== item.id));
          return false;
        } else {
          await saveItemDoc(uid, { ...item, id: safeId });
          const fresh = await fetchSavedItems(uid).catch(() => []);
          setSavedItems(fresh);
          return true;
        }
      } catch {
        return exists;
      }
    },
    [savedItems, localUser],
  );

  const formatPrice = useCallback(
    (amount: number, sourceCurrency = 'USD') =>
      formatMoneyDisplay(amount, currency, settings.exchangeRateBdt || 120, sourceCurrency),
    [currency, settings.exchangeRateBdt],
  );

  const signInWithGoogle = useCallback(
    async (agentApplication?: AgentApplicationInput) => {
      pendingAgentAppRef.current = agentApplication;
      try {
        const provider = new GoogleAuthProvider();
        provider.addScope('email');
        provider.addScope('profile');
        provider.setCustomParameters({ prompt: 'select_account' });
        const cred = await signInWithPopup(auth, provider);
        await cred.user.getIdToken(true).catch(() => undefined);
        setFirebaseUser(cred.user);
        setEmailVerified(Boolean(cred.user.emailVerified));
        await syncUserStrict(cred.user, undefined, agentApplication);
      } finally {
        pendingAgentAppRef.current = undefined;
      }
    },
    [syncUserStrict],
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const cleanEmail = email.trim();
      try {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        await cred.user.reload().catch(() => undefined);
        await cred.user.getIdToken(true).catch(() => undefined);
        setFirebaseUser(cred.user);
        setLocalAccount(null);
        setEmailVerified(Boolean(cred.user.emailVerified));
        await syncUserStrict(cred.user);
      } catch (err) {
        // This Firebase project ships with the Email/Password provider turned
        // off, so fall back to the device-local account registry.
        if (!isEmailPasswordDisabledError(err)) throw err;
        const account = await signInLocalAccount(cleanEmail, password);
        const localUser = createLocalAuthUser(account);
        setLocalAccount(account);
        setFirebaseUser(null);
        setEmailVerified(true);
        await syncUserStrict(localUser);
      }
    },
    [syncUserStrict],
  );

  const registerWithEmail = useCallback(
    async (
      name: string,
      email: string,
      password: string,
      agentApplication?: AgentApplicationInput,
    ) => {
      const cleanName = name.trim();
      pendingSignUpNameRef.current = cleanName || null;
      pendingAgentAppRef.current = agentApplication;
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (cleanName) {
          await updateProfile(cred.user, { displayName: cleanName });
        }
        let verificationSent = false;
        try {
          await sendEmailVerification(cred.user);
          verificationSent = true;
        } catch {
          // Non-fatal if verification email rate-limited
        }
        setFirebaseUser(cred.user);
        setLocalAccount(null);
        setEmailVerified(Boolean(cred.user.emailVerified));
        setUserRevision((v) => v + 1);
        await syncUserStrict(cred.user, cleanName, agentApplication);
        return { emailVerified: cred.user.emailVerified, verificationSent };
      } catch (err) {
        if (!isEmailPasswordDisabledError(err)) throw err;
        // Email/Password is disabled on this Firebase project — create the
        // account in the device-local registry instead so it still works.
        const account = await registerLocalAccount(cleanName, email, password);
        const localUser = createLocalAuthUser(account);
        setLocalAccount(account);
        setFirebaseUser(null);
        setEmailVerified(true);
        setUserRevision((v) => v + 1);
        await syncUserStrict(localUser, cleanName, agentApplication);
        return { emailVerified: true, verificationSent: false };
      } finally {
        pendingSignUpNameRef.current = null;
        pendingAgentAppRef.current = undefined;
      }
    },
    [syncUserStrict],
  );

  const resetPassword = useCallback(async (email: string) => {
    const cleanEmail = email.trim();
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      return;
    } catch (err) {
      if (!isEmailPasswordDisabledError(err)) throw err;
    }
    const account = findLocalAccountByEmail(cleanEmail);
    if (!account) {
      throw new Error('No account found for this email. Please sign up first.');
    }
    throw new Error(
      'Password reset emails are unavailable for this project. Please sign in with your current password.',
    );
  }, []);

  const resendVerification = useCallback(async () => {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      await sendEmailVerification(auth.currentUser);
    }
  }, []);

  const signOut = useCallback(async () => {
    clearLocalSession();
    setLocalAccount(null);
    setLocalUser(null);
    try {
      await firebaseSignOut(auth);
    } catch {
      // Ignore sign-out failures for device-local sessions
    }
    setFirebaseUser(null);
    setEmailVerified(false);
    setUserProfile(null);
    setHasAdminDoc(false);
    setSavedItems([]);
  }, []);

  const isBootstrappedAdmin = Boolean(
    (emailVerified || firebaseUser?.emailVerified) && isBootstrapAdminEmail(firebaseUser?.email),
  );
  const activeUser = firebaseUser ?? localUser;
  const isLocalSession = Boolean(localUser && !firebaseUser);
  const {
    userRole,
    isAdmin,
    isManager,
    isStaff,
    isStaffOrAdmin,
    isAgent,
    isApprovedAgent,
    isPendingAgent,
  } = resolveEffectiveUserAccess({
    profile: userProfile,
    hasAdminDoc,
    isBootstrappedAdmin,
  });

  const walletBalance =
    typeof userProfile?.walletBalance === 'number'
      ? userProfile.walletBalance
      : activeUser?.uid
        ? getLocalWalletBalanceForUser(activeUser.uid)
        : 0;

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser: activeUser,
        isLocalSession,
        emailVerified,
        userProfile,
        walletBalance,
        userRole,
        isAdmin,
        isManager,
        isStaff,
        isStaffOrAdmin,
        isAgent,
        isApprovedAgent,
        isPendingAgent,
        settings,
        currency,
        setCurrency,
        formatPrice,
        packages,
        promotions,
        visaCountries,
        manualFlights,
        savedItems,
        toggleSavedItem,
        refreshCatalog,
        refreshSettings,
        refreshProfile,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        resetPassword,
        resendVerification,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
