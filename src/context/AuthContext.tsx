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
        const profile = await ensureUserProfile(
          {
            uid: user.uid,
            email: user.email,
            displayName: resolvedDisplayName,
            photoURL: user.photoURL,
            emailVerified: user.emailVerified,
          },
          resolvedAgentApp,
        );
        setUserProfile(profile);
        const [adminExists, saved] = await Promise.all([
          checkIsAdmin(user.uid).catch(() => false),
          fetchSavedItems(user.uid).catch(() => []),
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
      setFirebaseUser(currentUser);
      setEmailVerified(Boolean(currentUser?.emailVerified));
      await syncUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, [refreshSettings, refreshCatalog, syncUser]);

  const refreshProfile = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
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
  }, [syncUser, refreshSettings, refreshCatalog]);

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
    [savedItems],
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
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      await cred.user.reload().catch(() => undefined);
      await cred.user.getIdToken(true).catch(() => undefined);
      setFirebaseUser(cred.user);
      setEmailVerified(Boolean(cred.user.emailVerified));
      await syncUserStrict(cred.user);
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
        setEmailVerified(Boolean(cred.user.emailVerified));
        setUserRevision((v) => v + 1);
        await syncUserStrict(cred.user, cleanName, agentApplication);
        return { emailVerified: cred.user.emailVerified, verificationSent };
      } finally {
        pendingSignUpNameRef.current = null;
        pendingAgentAppRef.current = undefined;
      }
    },
    [syncUserStrict],
  );

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const resendVerification = useCallback(async () => {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      await sendEmailVerification(auth.currentUser);
    }
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(auth);
    setEmailVerified(false);
    setUserProfile(null);
    setHasAdminDoc(false);
    setSavedItems([]);
  }, []);

  const isBootstrappedAdmin = Boolean(
    (emailVerified || firebaseUser?.emailVerified) && isBootstrapAdminEmail(firebaseUser?.email),
  );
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
      : firebaseUser?.uid
        ? getLocalWalletBalanceForUser(firebaseUser.uid)
        : 0;

  return (
    <AuthContext.Provider
      value={{
        authReady,
        firebaseUser,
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
