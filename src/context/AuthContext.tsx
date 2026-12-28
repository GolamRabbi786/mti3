import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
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
  ApiRequestError,
  deleteServerItem,
  fetchServerProfile,
  hydrateServerSession,
  loginWithServerAuth,
  logoutServerAuth,
  registerWithServerAuth,
  saveServerItem,
  syncFirebaseUserToServer,
} from '../lib/serverAppApi.ts';
import {
  clearServerSessionState,
  createServerAuthUser,
  isLocalFallbackUid,
  isServerAuthUid,
} from '../lib/serverAuthSession.ts';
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
      // Keep starter catalog fallback cleanly if Firestore & server are empty
    }
  }, []);

  const syncUserStrict = useCallback(
    async (
      user: User | null,
      overrideDisplayName?: string,
      overrideAgentApp?: AgentApplicationInput,
      overrideProfile?: UserProfile | null,
    ) => {
      if (!user) {
        setUserProfile(null);
        setHasAdminDoc(false);
        setSavedItems([]);
        return;
      }
      const existingPromise = syncInFlightRef.current.get(user.uid);
      if (existingPromise && !overrideProfile) {
        return existingPromise;
      }
      const resolvedDisplayName =
        overrideDisplayName?.trim() || pendingSignUpNameRef.current?.trim() || user.displayName;
      const resolvedAgentApp = overrideAgentApp ?? pendingAgentAppRef.current;

      const task = (async () => {
        const storedLocalProfile = loadLocalUserProfile(user.uid);
        let profile: UserProfile | null = overrideProfile ?? null;
        let serverSavedItems: SavedItem[] | null = null;

        if (isServerAuthUid(user.uid)) {
          if (!profile) {
            try {
              const srv = await fetchServerProfile();
              if (srv?.profile) {
                profile = srv.profile;
                serverSavedItems = srv.savedItems;
              }
            } catch {
              // Fallback to cached profile if server fetch fails momentarily
            }
          } else {
            try {
              const srv = await fetchServerProfile();
              if (srv?.profile) {
                profile = srv.profile;
              }
              if (srv?.savedItems) {
                serverSavedItems = srv.savedItems;
              }
            } catch {
              // Keep overrideProfile cleanly
            }
          }
          if (!profile) {
            profile =
              storedLocalProfile ||
              buildLocalUserProfile({
                uid: user.uid,
                email: user.email ?? `${user.uid}@malihatravels.local`,
                displayName: resolvedDisplayName || 'Traveler',
                photoURL: user.photoURL,
                role: isBootstrapAdminEmail(user.email)
                  ? 'admin'
                  : resolvedAgentApp?.agencyName
                    ? 'agent'
                    : 'customer',
                agentStatus: resolvedAgentApp?.agencyName ? 'pending' : 'none',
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
          }
          saveLocalUserProfile(user.uid, profile);
          setUserProfile(profile);
          setHasAdminDoc(profile.role === 'admin' || isBootstrapAdminEmail(profile.email));
          setSavedItems(serverSavedItems ?? []);
          return;
        }

        if (isLocalFallbackUid(user.uid)) {
          profile =
            storedLocalProfile ||
            buildLocalUserProfile({
              uid: user.uid,
              email: user.email ?? `${user.uid}@malihatravels.local`,
              displayName: resolvedDisplayName || 'Traveler',
              photoURL: user.photoURL,
              role: resolvedAgentApp?.agencyName ? 'agent' : 'customer',
              agentStatus: resolvedAgentApp?.agencyName ? 'pending' : 'none',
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
          setUserProfile(profile);
          setHasAdminDoc(false);
          setSavedItems(loadLocalSavedItems(user.uid));
          return;
        }

        // Firebase Auth user: synchronize BOTH Firestore and Server/Neon stores.
        const idToken = await user.getIdToken(false).catch(() => null);
        let firestoreProfile: UserProfile | null = null;
        try {
          firestoreProfile = await ensureUserProfile(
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
          console.warn('Firestore profile unavailable, syncing with server profile store:', err);
        }

        let serverSyncedProfile: UserProfile | null = null;
        if (idToken) {
          serverSyncedProfile = await syncFirebaseUserToServer({
            token: idToken,
            profile: firestoreProfile ?? {
              uid: user.uid,
              email: user.email ?? '',
              displayName: resolvedDisplayName || 'Traveler',
              avatarUrl: user.photoURL ?? '',
            },
            agentApplication: resolvedAgentApp,
          });
        }

        if (firestoreProfile && serverSyncedProfile) {
          const fsTime = Date.parse(String(firestoreProfile.updatedAt || '')) || 0;
          const srvTime = Date.parse(String(serverSyncedProfile.updatedAt || '')) || 0;
          profile = {
            ...firestoreProfile,
            ...(srvTime > fsTime ? serverSyncedProfile : {}),
            ...(serverSyncedProfile.roleLockedByAdmin
              ? {
                  role: serverSyncedProfile.role,
                  accountStatus: serverSyncedProfile.accountStatus,
                  agentStatus: serverSyncedProfile.agentStatus,
                  roleLockedByAdmin: true,
                  agentCommissionPercent:
                    serverSyncedProfile.agentCommissionPercent ??
                    firestoreProfile.agentCommissionPercent,
                  agentReviewNote:
                    serverSyncedProfile.agentReviewNote ?? firestoreProfile.agentReviewNote,
                }
              : {}),
            walletBalance:
              srvTime >= fsTime
                ? (serverSyncedProfile.walletBalance ?? firestoreProfile.walletBalance ?? 0)
                : (firestoreProfile.walletBalance ?? serverSyncedProfile.walletBalance ?? 0),
          };
        } else if (firestoreProfile || serverSyncedProfile) {
          profile = firestoreProfile ?? serverSyncedProfile!;
        } else {
          profile =
            storedLocalProfile ||
            buildLocalUserProfile({
              uid: user.uid,
              email: user.email ?? `${user.uid}@malihatravels.local`,
              displayName: resolvedDisplayName || 'Traveler',
              photoURL: user.photoURL,
              role: resolvedAgentApp?.agencyName ? 'agent' : 'customer',
              agentStatus: resolvedAgentApp?.agencyName ? 'pending' : 'none',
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
        }

        saveLocalUserProfile(user.uid, profile);
        setUserProfile(profile);
        const [adminExists, saved] = await Promise.all([
          checkIsAdmin(user.uid).catch(() => false),
          fetchSavedItems(user.uid).catch(() => loadLocalSavedItems(user.uid)),
        ]);
        setHasAdminDoc(adminExists || profile.role === 'admin' || isBootstrapAdminEmail(profile.email));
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
    async (user: User | null, overrideProfile?: UserProfile | null) => {
      try {
        await syncUserStrict(user, undefined, undefined, overrideProfile);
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
        clearServerSessionState();
        setFirebaseUser(currentUser);
        setLocalUser(null);
        setEmailVerified(Boolean(currentUser.emailVerified));
        await syncUser(currentUser);
      } else {
        setFirebaseUser(null);
        const srvSession = await hydrateServerSession();
        if (srvSession.authenticated && srvSession.user) {
          const restoredServerUser = createServerAuthUser(srvSession.user, srvSession.token);
          setLocalUser(restoredServerUser);
          setEmailVerified(true);
          await syncUser(restoredServerUser, srvSession.profile);
        } else {
          const sessionEmail = getLocalSessionEmail();
          const account = sessionEmail ? findLocalAccountByEmail(sessionEmail) : null;
          if (account) {
            const restored = createLocalAuthUser(account);
            setLocalUser(restored);
            setEmailVerified(true);
            await syncUser(restored);
          } else {
            setLocalUser(null);
            setEmailVerified(false);
            await syncUser(null);
          }
        }
      }
      setAuthReady(true);
    });
    return unsub;
  }, [refreshSettings, refreshCatalog, syncUser]);

  const refreshProfile = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) {
      const uid = localUser?.uid;
      if (!uid) return false;
      if (isServerAuthUid(uid)) {
        try {
          const srv = await fetchServerProfile();
          if (srv?.profile) {
            saveLocalUserProfile(uid, srv.profile);
            setUserProfile(srv.profile);
            setSavedItems(srv.savedItems || []);
            setHasAdminDoc(
              srv.profile.role === 'admin' || isBootstrapAdminEmail(srv.profile.email),
            );
            setUserRevision((v) => v + 1);
            return true;
          }
        } catch {
          // Keep current profile on transient error
        }
      }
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
      if (localUid && isServerAuthUid(localUid)) {
        const safeId = item.id.replace(/[^a-zA-Z0-9_-]/g, '_');
        const exists = savedItems.some((s) => s.id === safeId || s.id === item.id);
        try {
          if (exists) {
            await deleteServerItem(safeId);
            setSavedItems((prev) => prev.filter((s) => s.id !== safeId && s.id !== item.id));
            return false;
          } else {
            const saved = await saveServerItem({ ...item, id: safeId });
            setSavedItems((prev) => [saved, ...prev.filter((s) => s.id !== safeId)]);
            return true;
          }
        } catch {
          return exists;
        }
      }
      if (localUid) {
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
        clearServerSessionState();
        const provider = new GoogleAuthProvider();
        provider.addScope('email');
        provider.addScope('profile');
        provider.setCustomParameters({ prompt: 'select_account' });
        const cred = await signInWithPopup(auth, provider);
        await cred.user.getIdToken(true).catch(() => undefined);
        setFirebaseUser(cred.user);
        setLocalUser(null);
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
      const attemptServerLogin = () => loginWithServerAuth({ email: cleanEmail, password });
      try {
        let res;
        try {
          res = await attemptServerLogin();
        } catch (firstErr) {
          // Retry once on transient network or cold-boot 5xx error so first login never spuriously fails
          const isTransient =
            !(firstErr instanceof ApiRequestError) || firstErr.status >= 500 || firstErr.status === 0;
          if (!isTransient) throw firstErr;
          await new Promise((r) => setTimeout(r, 250));
          res = await attemptServerLogin();
        }
        const srvUser = createServerAuthUser(res.user, res.token);
        clearLocalSession();
        setFirebaseUser(null);
        setLocalUser(srvUser);
        setEmailVerified(true);
        setUserRevision((v) => v + 1);
        await syncUserStrict(srvUser, res.user.displayName, undefined, res.profile);
        void refreshSettings();
        void refreshCatalog();
        return;
      } catch (err) {
        if (err instanceof ApiRequestError) {
          if (err.code !== 'SERVER_USER_NOT_FOUND' && err.status < 500) {
            throw err;
          }
        }
      }

      // Check browser-local account registry before Firebase when server account is missing
      const localMatch = findLocalAccountByEmail(cleanEmail);
      if (localMatch) {
        const account = await signInLocalAccount(cleanEmail, password);
        const fallbackUser = createLocalAuthUser(account);
        setLocalUser(fallbackUser);
        setFirebaseUser(null);
        setEmailVerified(true);
        await syncUserStrict(fallbackUser);
        return;
      }

      // Fallback for legacy Firebase Email/Password users
      try {
        const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
        clearServerSessionState();
        await cred.user.reload().catch(() => undefined);
        await cred.user.getIdToken(true).catch(() => undefined);
        setFirebaseUser(cred.user);
        setLocalUser(null);
        setEmailVerified(Boolean(cred.user.emailVerified));
        await syncUserStrict(cred.user);
      } catch (fbErr) {
        if (!isEmailPasswordDisabledError(fbErr)) throw fbErr;
        const account = await signInLocalAccount(cleanEmail, password);
        const fallbackUser = createLocalAuthUser(account);
        setLocalUser(fallbackUser);
        setFirebaseUser(null);
        setEmailVerified(true);
        await syncUserStrict(fallbackUser);
      }
    },
    [syncUserStrict, refreshSettings, refreshCatalog],
  );

  const registerWithEmail = useCallback(
    async (
      name: string,
      email: string,
      password: string,
      agentApplication?: AgentApplicationInput,
    ) => {
      const cleanName = name.trim();
      const cleanEmail = email.trim();
      pendingSignUpNameRef.current = cleanName || null;
      pendingAgentAppRef.current = agentApplication;
      try {
        const res = await registerWithServerAuth({
          displayName: cleanName || cleanEmail.split('@')[0] || 'Traveler',
          email: cleanEmail,
          password,
          agentApplication,
        });
        const srvUser = createServerAuthUser(res.user, res.token);
        clearLocalSession();
        setFirebaseUser(null);
        setLocalUser(srvUser);
        setEmailVerified(true);
        setUserRevision((v) => v + 1);
        await syncUserStrict(srvUser, cleanName, agentApplication, res.profile);
        void refreshSettings();
        void refreshCatalog();
        return { emailVerified: true, verificationSent: false };
      } catch (err) {
        // Surface explicit validation or duplicate-account errors directly
        if (err instanceof ApiRequestError && err.status >= 400 && err.status < 500) {
          throw err;
        }
        // Only fall back to browser-local account if server is completely unreachable
        const account = await registerLocalAccount(cleanName, cleanEmail, password);
        const fallbackUser = createLocalAuthUser(account);
        setLocalUser(fallbackUser);
        setFirebaseUser(null);
        setEmailVerified(true);
        setUserRevision((v) => v + 1);
        await syncUserStrict(fallbackUser, cleanName, agentApplication);
        return { emailVerified: true, verificationSent: false };
      } finally {
        pendingSignUpNameRef.current = null;
        pendingAgentAppRef.current = undefined;
      }
    },
    [syncUserStrict, refreshSettings, refreshCatalog],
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
      throw new Error(
        'Direct email password recovery is managed by MTI Support Desk. Contact support or sign in with your registered password.',
      );
    }
    throw new Error(
      'Password reset emails are unavailable for this account. Please sign in with your current password or contact MTI Admin.',
    );
  }, []);

  const resendVerification = useCallback(async () => {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      await sendEmailVerification(auth.currentUser);
    }
  }, []);

  const signOut = useCallback(async () => {
    clearLocalSession();
    setLocalUser(null);
    setFirebaseUser(null);
    setEmailVerified(false);
    setUserProfile(null);
    setHasAdminDoc(false);
    setSavedItems([]);
    setUserRevision((v) => v + 1);
    await logoutServerAuth().catch(() => undefined);
    try {
      await firebaseSignOut(auth);
    } catch {
      // Ignore sign-out failures for server or local sessions
    }
  }, []);

  const activeUser = firebaseUser ?? localUser;
  const isLocalSession = isLocalFallbackUid(activeUser?.uid);
  const isBootstrappedAdmin = Boolean(
    (emailVerified || activeUser?.emailVerified || isServerAuthUid(activeUser?.uid)) &&
      isBootstrapAdminEmail(activeUser?.email),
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
