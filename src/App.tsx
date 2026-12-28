/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { Clock, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Footer } from './components/Footer.tsx';
import { FlightCheckoutView, FlightResultsView } from './components/FlightViews.tsx';
import { GiftCardView } from './components/GiftCardView.tsx';
import { HomeStorefront, type FlightSearchParams, type HotelSearchParams } from './components/HomeStorefront.tsx';
import { HotelCheckoutView, HotelDetailsView, HotelResultsView } from './components/HotelViews.tsx';
import { MyTripsPortal } from './components/MyTripsPortal.tsx';
import { PaymentHistoryPortal } from './components/PaymentHistoryPortal.tsx';
import { ProfilePortal } from './components/ProfilePortal.tsx';
import { SupportChatDrawer } from './components/SupportChatDrawer.tsx';
import { TopNav, type AppRoute, type ProfileSection } from './components/TopNav.tsx';
import { TourDetailsView, TourResultsView } from './components/TourViews.tsx';
import { VisaView } from './components/VisaView.tsx';
import { PaymentGatewayView } from './components/PaymentGatewayView.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { ManagerPortal } from './components/ManagerPortal.tsx';
import { PdfActionOverlay } from './components/PdfActionOverlay.tsx';
import { StaffPortal } from './components/StaffPortal.tsx';
import { ensureGlobalAirportsLoaded } from './lib/iataDirectory.ts';
import { buildMultiCityManualFlights, mapManualFlightToResult } from './lib/travelNormalizers.ts';
import {
  excludeDuffelAirwaysFlights,
  flightMatchesCabinClass,
  isDuffelAirwaysCarrier,
} from './lib/businessLogic.ts';
import { applyMotionMode, getMotionMode } from './components/BrandEmblems.tsx';
import { PageLoadingSplash } from './components/PageLoadingSplash.tsx';
import { startBrowserTitleAnimation } from './lib/titleAnimator.ts';
import type {
  Booking,
  FlightFareOption,
  FlightResult,
  FlightRouteMeta,
  HotelResult,
  HotelRoomOption,
  NearbyCountryFlightSuggestion,
  SearchEngineMeta,
  TravelPackage,
} from './lib/types.ts';

function MTIAppShell() {
  React.useEffect(() => {
    applyMotionMode(getMotionMode());
    void ensureGlobalAirportsLoaded();
  }, []);

  const {
    authReady,
    firebaseUser,
    userProfile,
    settings,
    isAdmin,
    isManager,
    isStaff,
    isStaffOrAdmin,
    isPendingAgent,
    refreshProfile,
    signOut,
    manualFlights,
  } = useAuth();
  const [introReady, setIntroReady] = useState(false);
  const [checkingAgentApproval, setCheckingAgentApproval] = useState(false);
  const [agentCheckNote, setAgentCheckNote] = useState('');

  React.useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => setIntroReady(true), reduced ? 120 : 750);
    return () => window.clearTimeout(timer);
  }, []);

  React.useEffect(() => {
    if (!firebaseUser || !isPendingAgent) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshProfile().catch(() => undefined);
      }
    }, 8000);
    return () => window.clearInterval(timer);
  }, [firebaseUser, isPendingAgent, refreshProfile]);
  const [route, setRoute] = useState<AppRoute>('home');
  const [homeServiceTab, setHomeServiceTab] = useState<'flight' | 'hotel' | 'tour'>('flight');

  // Keep the browser tab & Windows .exe window title bar branded with our animated MTI logo and route label
  React.useEffect(() => {
    return startBrowserTitleAnimation(route, homeServiceTab);
  }, [route, homeServiceTab]);

  // Signing out must always land the traveler back on the home page.
  const wasSignedInRef = React.useRef(false);
  React.useEffect(() => {
    const signedIn = Boolean(firebaseUser);
    if (wasSignedInRef.current && !signedIn) {
      setRoute('home');
      setHomeServiceTab('flight');
      setProfileSection('personal');
      setAuthModalOpen(false);
      setChatOpen(false);
      setSelectedFlight(null);
      setSelectedFare(null);
      setSelectedHotel(null);
      setSelectedTour(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    wasSignedInRef.current = signedIn;
  }, [firebaseUser]);
  const [profileSection, setProfileSection] = useState<ProfileSection>('personal');

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authReasonMessage, setAuthReasonMessage] = useState('');
  const pendingSearchActionRef = React.useRef<(() => void) | null>(null);
  const [chatOpen, setChatOpen] = useState(false);

  // Resume a gated search automatically once the user completes Sign In / Sign Up
  React.useEffect(() => {
    if (!firebaseUser || isPendingAgent) return;
    if (pendingSearchActionRef.current) {
      const action = pendingSearchActionRef.current;
      pendingSearchActionRef.current = null;
      setAuthReasonMessage('');
      setAuthModalOpen(false);
      action();
    }
  }, [firebaseUser, isPendingAgent]);

  // Flight Search & Selection State
  const [flightParams, setFlightParams] = useState<FlightSearchParams>({
    tripType: 'oneway',
    origin: 'DAC',
    destination: 'CXB',
    departureDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    returnDate: '',
    adults: 1,
    children: 0,
    infants: 0,
    cabinClass: 'ECO',
  });
  const [apiFlightResults, setApiFlightResults] = useState<FlightResult[]>([]);
  const [flightLoading, setFlightLoading] = useState(false);
  const [flightNote, setFlightNote] = useState('');
  const [flightLive, setFlightLive] = useState(false);
  const [flightEngineMeta, setFlightEngineMeta] = useState<SearchEngineMeta | null>(null);
  const [flightRouteMeta, setFlightRouteMeta] = useState<FlightRouteMeta | null>(null);
  const [nearbyCountrySuggestions, setNearbyCountrySuggestions] = useState<NearbyCountryFlightSuggestion[]>([]);
  const [selectedFlight, setSelectedFlight] = useState<FlightResult | null>(null);
  const [selectedFare, setSelectedFare] = useState<FlightFareOption | null>(null);

  const flightResults = React.useMemo(() => {
    const o = flightParams.origin.trim().toUpperCase();
    const d = flightParams.destination.trim().toUpperCase();
    const isMultiCity = flightParams.tripType === 'multicity';

    if (isMultiCity) {
      const allLegs = [
        {
          origin: o,
          destination: d,
          departureDate: flightParams.departureDate,
        },
        ...(flightParams.extraLegs ?? []).map((leg) => ({
          origin: leg.origin.trim().toUpperCase(),
          destination: leg.destination.trim().toUpperCase(),
          departureDate: leg.departureDate,
        })),
      ].filter((leg) => leg.origin && leg.destination && leg.origin !== leg.destination && leg.departureDate);

      const customMulti = excludeDuffelAirwaysFlights(
        buildMultiCityManualFlights({
          manualFlights: manualFlights.filter((mf) => !isDuffelAirwaysCarrier(mf.airlineCode, mf.airline)),
          legs: allLegs,
          cabinClass: flightParams.cabinClass,
        }),
      );
      const seen = new Set(customMulti.map((f) => `${f.flightNumber}_${f.departureTime}_multicity`));
      const mergedApi = excludeDuffelAirwaysFlights(apiFlightResults).filter(
        (f) =>
          flightMatchesCabinClass(f, flightParams.cabinClass) &&
          !seen.has(`${f.flightNumber}_${f.departureTime}_${f.tripType || 'multicity'}`),
      );
      return [...customMulti, ...mergedApi];
    }

    const isRoundWay = flightParams.tripType === 'roundway';
    const effectiveReturnDate =
      flightParams.returnDate ||
      new Date((Date.parse(flightParams.departureDate) || Date.now()) + 4 * 86400000)
        .toISOString()
        .slice(0, 10);

    const reverseManualFlights = isRoundWay
      ? manualFlights.filter(
          (mf) =>
            mf.active &&
            !isDuffelAirwaysCarrier(mf.airlineCode, mf.airline) &&
            mf.origin.toUpperCase() === d &&
            mf.destination.toUpperCase() === o &&
            flightMatchesCabinClass({ cabinClass: mf.cabinClass }, flightParams.cabinClass),
        )
      : [];

    const customMapped = excludeDuffelAirwaysFlights(
      manualFlights
        .filter(
          (mf) =>
            mf.active &&
            !isDuffelAirwaysCarrier(mf.airlineCode, mf.airline) &&
            mf.origin.toUpperCase() === o &&
            mf.destination.toUpperCase() === d &&
            flightMatchesCabinClass({ cabinClass: mf.cabinClass }, flightParams.cabinClass),
        )
        .map((mf) => {
          const pairedReturn = isRoundWay
            ? reverseManualFlights.find((r) => r.airlineCode.toUpperCase() === mf.airlineCode.toUpperCase()) ??
              reverseManualFlights[0]
            : undefined;
          return mapManualFlightToResult(mf, flightParams.departureDate, {
            tripType: isRoundWay ? 'roundway' : 'oneway',
            returnDate: isRoundWay ? effectiveReturnDate : undefined,
            pairedReturn,
          });
        }),
    );

    const seen = new Set(customMapped.map((f) => `${f.flightNumber}_${f.departureTime}_${f.tripType || 'oneway'}`));
    const mergedApi = excludeDuffelAirwaysFlights(apiFlightResults).filter(
      (f) =>
        flightMatchesCabinClass(f, flightParams.cabinClass) &&
        !seen.has(`${f.flightNumber}_${f.departureTime}_${f.tripType || 'oneway'}`),
    );
    return [...customMapped, ...mergedApi];
  }, [
    manualFlights,
    apiFlightResults,
    flightParams.origin,
    flightParams.destination,
    flightParams.departureDate,
    flightParams.returnDate,
    flightParams.tripType,
    flightParams.cabinClass,
    flightParams.extraLegs,
  ]);

  // Hotel Search & Selection State
  const [hotelParams, setHotelParams] = useState<HotelSearchParams>({
    city: "Cox's Bazar",
    checkInDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    checkOutDate: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
    rooms: 1,
    adults: 2,
    children: 0,
    travelerPurpose: ['Families'],
  });
  const [hotelResults, setHotelResults] = useState<HotelResult[]>([]);
  const [hotelLoading, setHotelLoading] = useState(false);
  const [hotelNote, setHotelNote] = useState('');
  const [hotelLive, setHotelLive] = useState(false);
  const [hotelEngineMeta, setHotelEngineMeta] = useState<SearchEngineMeta | null>(null);
  const [selectedHotel, setSelectedHotel] = useState<HotelResult | null>(null);
  const [selectedRooms, setSelectedRooms] = useState<{ room: HotelRoomOption; qty: number }[]>([]);

  // Tour & Visa State
  const [tourQuery, setTourQuery] = useState('');
  const [tourCategory, setTourCategory] = useState('all');
  const [selectedTour, setSelectedTour] = useState<TravelPackage | null>(null);
  const [selectedVisaCode, setSelectedVisaCode] = useState('MY');
  const [selectedVisaType, setSelectedVisaType] = useState('');

  // Payment & Advance Deposit State
  const [paymentBooking, setPaymentBooking] = useState<Booking | undefined>(undefined);
  const [paymentDraft, setPaymentDraft] = useState<Omit<Booking, 'id' | 'createdAt' | 'updatedAt'> | undefined>(undefined);
  const [depositSuggestedUsd, setDepositSuggestedUsd] = useState<number | undefined>(undefined);
  const [returnAfterDeposit, setReturnAfterDeposit] = useState<AppRoute>('profile');

  const openAuthWithReason = (
    reason: string,
    pendingAction?: () => void,
    preferredMode: 'signin' | 'signup' = 'signin',
  ) => {
    pendingSearchActionRef.current = pendingAction ?? null;
    setAuthReasonMessage(reason);
    setAuthMode(preferredMode);
    setAuthModalOpen(true);
  };

  const requireAuthForSearch = (serviceLabel: string, action: () => void): boolean => {
    if (firebaseUser) return true;
    openAuthWithReason(
      `Please sign in or create an account first to search ${serviceLabel}.`,
      action,
      'signin',
    );
    return false;
  };

  const applyNavigate = (
    target: AppRoute,
    opts?: {
      serviceTab?: 'flight' | 'hotel' | 'tour' | 'visa' | 'giftcard';
      profileSection?: ProfileSection;
      depositAmountUsd?: number;
    },
  ) => {
    if (target === 'deposit') {
      setDepositSuggestedUsd(opts?.depositAmountUsd);
      if (route !== 'deposit') {
        setReturnAfterDeposit(route === 'home' ? 'profile' : route);
      }
    }
    setRoute(target);
    if (opts?.serviceTab && (opts.serviceTab === 'flight' || opts.serviceTab === 'hotel' || opts.serviceTab === 'tour')) {
      setHomeServiceTab(opts.serviceTab);
    }
    if (opts?.profileSection) {
      setProfileSection(opts.profileSection);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigate = (
    target: AppRoute,
    opts?: {
      serviceTab?: 'flight' | 'hotel' | 'tour' | 'visa' | 'giftcard';
      profileSection?: ProfileSection;
      depositAmountUsd?: number;
    },
  ) => {
    const protectedSearchRoutes: Record<string, string> = {
      flights: 'flights',
      hotels: 'hotels',
      tours: 'tour packages',
      tour_details: 'tour packages',
      visa: 'visa requirements',
    };
    const label = protectedSearchRoutes[target];
    if (label && !firebaseUser) {
      openAuthWithReason(
        `Please sign in or create an account first to search ${label}.`,
        () => applyNavigate(target, opts),
        'signin',
      );
      return;
    }
    applyNavigate(target, opts);
  };

  const executeFlightSearch = async (params: FlightSearchParams) => {
    const allowMultiCity = settings.enableMultiCityFlights !== false;
    const maxExtraLegs = Math.max(1, Math.min(3, (settings.multiCityMaxLegs ?? 4) - 1));
    const effectiveTripType =
      params.tripType === 'multicity' && !allowMultiCity ? 'oneway' : params.tripType;
    const isRoundWay = effectiveTripType === 'roundway';
    const isMultiCity = effectiveTripType === 'multicity';
    const depMs = Date.parse(params.departureDate) || Date.now();
    const validReturn =
      isRoundWay && (!params.returnDate || Date.parse(params.returnDate) <= depMs)
        ? new Date(depMs + 4 * 86400000).toISOString().slice(0, 10)
        : isRoundWay
          ? params.returnDate
          : '';

    let normalizedExtraLegs = params.extraLegs;
    if (isMultiCity) {
      const rawExtras =
        params.extraLegs && params.extraLegs.length > 0
          ? params.extraLegs
          : [
              {
                origin: params.destination.toUpperCase(),
                destination: params.origin.toUpperCase() === 'DXB' ? 'LHR' : 'DXB',
                departureDate: new Date(depMs + 3 * 86400000).toISOString().slice(0, 10),
              },
            ];
      let prevDateMs = depMs;
      normalizedExtraLegs = rawExtras.slice(0, maxExtraLegs).map((leg, idx) => {
        const legMs = Date.parse(leg.departureDate);
        const safeMs = !Number.isNaN(legMs) && legMs >= prevDateMs ? legMs : prevDateMs + (idx === 0 ? 3 : 2) * 86400000;
        prevDateMs = safeMs;
        const oCode = (leg.origin || params.destination).trim().toUpperCase().slice(0, 3);
        let dCode = (leg.destination || params.origin).trim().toUpperCase().slice(0, 3);
        if (dCode === oCode) dCode = oCode === 'DAC' ? 'DXB' : 'DAC';
        return {
          origin: oCode,
          destination: dCode,
          departureDate: new Date(safeMs).toISOString().slice(0, 10),
        };
      });
    }

    const normalizedParams: FlightSearchParams = {
      ...params,
      tripType: effectiveTripType,
      origin: params.origin.trim().toUpperCase().slice(0, 3),
      destination: params.destination.trim().toUpperCase().slice(0, 3),
      returnDate: validReturn,
      extraLegs: isMultiCity ? normalizedExtraLegs : undefined,
    };

    setFlightParams(normalizedParams);
    setRoute('flights');
    setFlightLoading(true);
    setFlightNote('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try {
      const qs = new URLSearchParams({
        origin: normalizedParams.origin,
        destination: normalizedParams.destination,
        departureDate: normalizedParams.departureDate,
        adults: String(Math.max(1, normalizedParams.adults)),
        children: String(Math.max(0, normalizedParams.children)),
        infants: String(Math.max(0, normalizedParams.infants)),
        cabinClass: normalizedParams.cabinClass,
        tripType: normalizedParams.tripType,
      });
      if (isRoundWay && normalizedParams.returnDate) {
        qs.set('returnDate', normalizedParams.returnDate);
      }
      if (isMultiCity && normalizedParams.extraLegs) {
        const allLegs = [
          {
            origin: normalizedParams.origin,
            destination: normalizedParams.destination,
            departureDate: normalizedParams.departureDate,
          },
          ...normalizedParams.extraLegs,
        ];
        qs.set('legs', JSON.stringify(allLegs));
      }
      const res = await fetch(`/api/flights/search?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setApiFlightResults([]);
        setFlightLive(false);
        setFlightEngineMeta(null);
        setFlightRouteMeta(null);
        setNearbyCountrySuggestions([]);
        setFlightNote(String(data?.error || 'Unable to search flights.'));
      } else {
        setApiFlightResults(excludeDuffelAirwaysFlights(Array.isArray(data.results) ? data.results : []));
        setFlightLive(Boolean(data.live));
        setFlightEngineMeta(data.engineMeta ?? null);
        setFlightRouteMeta(data.routeMeta ?? null);
        setNearbyCountrySuggestions(Array.isArray(data.nearbyCountrySuggestions) ? data.nearbyCountrySuggestions : []);
        setFlightNote('');
      }
    } catch {
      setApiFlightResults([]);
      setFlightEngineMeta(null);
      setFlightRouteMeta(null);
      setNearbyCountrySuggestions([]);
      setFlightNote('Network error searching flights.');
    } finally {
      setFlightLoading(false);
    }
  };

  const runFlightSearch = async (params: FlightSearchParams) => {
    if (!requireAuthForSearch('flights', () => { void executeFlightSearch(params); })) {
      return;
    }
    await executeFlightSearch(params);
  };

  const executeHotelSearch = async (params: HotelSearchParams) => {
    setHotelParams(params);
    setRoute('hotels');
    setHotelLoading(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try {
      const qs = new URLSearchParams({
        city: params.city,
        checkInDate: params.checkInDate,
        checkOutDate: params.checkOutDate,
        adults: String(params.adults),
        rooms: String(params.rooms),
      });
      const res = await fetch(`/api/hotels/search?${qs.toString()}`);
      const data = await res.json();
      setHotelResults(Array.isArray(data.results) ? data.results : []);
      setHotelLive(Boolean(data.live));
      setHotelEngineMeta(data.engineMeta ?? null);
      setHotelNote(String(data.note || ''));
    } catch {
      setHotelResults([]);
      setHotelEngineMeta(null);
      setHotelNote('Network error searching hotels.');
    } finally {
      setHotelLoading(false);
    }
  };

  const runHotelSearch = async (params: HotelSearchParams) => {
    if (!requireAuthForSearch('hotels', () => { void executeHotelSearch(params); })) {
      return;
    }
    await executeHotelSearch(params);
  };

  const activeNavTab: 'flight' | 'hotel' | 'tour' | 'visa' | 'giftcard' =
    route === 'visa'
      ? 'visa'
      : route === 'giftcard'
        ? 'giftcard'
        : route === 'hotels' || route === 'hotel_details' || route === 'hotel_checkout'
          ? 'hotel'
          : route === 'tours' || route === 'tour_details'
            ? 'tour'
            : homeServiceTab;

  const showBootSplash = !authReady || !introReady;

  return (
    <div className="min-h-screen flex flex-col text-slate-900">
      <AnimatePresence>
        {showBootSplash && (
          <PageLoadingSplash
            companyName={settings.companyName}
            brandShortName={settings.brandShortName}
          />
        )}
      </AnimatePresence>
      <TopNav
        activeRoute={route}
        activeServiceTab={activeNavTab}
        onNavigate={navigate}
        onOpenChat={() => setChatOpen(true)}
        onOpenAuth={(mode = 'signin') => {
          pendingSearchActionRef.current = null;
          setAuthReasonMessage('');
          setAuthMode(mode);
          setAuthModalOpen(true);
        }}
      />

      {settings.maintenanceMode && !isStaffOrAdmin ? (
        <main className="flex-1 flex items-center justify-center p-8">
          <div className="max-w-md rounded-2xl bg-white border border-slate-200 p-8 text-center shadow-sm">
            <h1 className="text-xl font-extrabold text-[#00026E]">Scheduled Maintenance</h1>
            <p className="text-xs text-slate-600 mt-2">
              {settings.companyName} is performing system upgrades. Please check back shortly or contact {settings.supportEmail}.
            </p>
          </div>
        </main>
      ) : firebaseUser && isPendingAgent ? (
        <main className="flex-1 flex items-center justify-center px-4 py-12 bg-gradient-to-br from-blue-50 via-indigo-50/70 to-amber-50/70">
          <div className="mti-modal-colorful w-full max-w-lg rounded-3xl p-6 sm:p-8 shadow-xl space-y-5 relative overflow-hidden">
            <div className="mti-colorful-top-ribbon -mx-6 sm:-mx-8 -mt-6 sm:-mt-8 mb-2" aria-hidden="true" />
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span
                  className={`h-11 w-11 rounded-2xl flex items-center justify-center text-white shadow-sm shrink-0 ${
                    userProfile?.agentStatus === 'rejected'
                      ? 'bg-gradient-to-br from-rose-500 to-red-600'
                      : 'bg-gradient-to-br from-amber-500 via-orange-500 to-rose-500'
                  }`}
                >
                  {userProfile?.agentStatus === 'rejected' ? (
                    <ShieldAlert className="h-5 w-5" />
                  ) : (
                    <Clock className="h-5 w-5" />
                  )}
                </span>
                <div>
                  <span className="inline-block text-[10px] font-extrabold uppercase tracking-widest text-amber-700">
                    B2B Travel Agent Portal
                  </span>
                  <h1 className="text-xl font-extrabold text-[#00026E]">
                    {userProfile?.agentStatus === 'rejected'
                      ? 'Agent Application Not Approved'
                      : 'Admin Approval Required'}
                  </h1>
                </div>
              </div>
              <span
                className={`rounded-xl px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider shrink-0 ${
                  userProfile?.agentStatus === 'rejected'
                    ? 'bg-rose-600 text-white'
                    : 'bg-amber-500 text-white'
                }`}
              >
                {userProfile?.agentStatus === 'rejected' ? 'Rejected' : 'Waiting Approval'}
              </span>
            </div>

            <div className="rounded-2xl border border-indigo-200/80 bg-white/90 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="block text-[10px] font-bold uppercase text-slate-400">Agency Name</span>
                <span className="font-extrabold text-[#00026E]">{userProfile?.agencyName || 'Submitted Agency'}</span>
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase text-slate-400">Trade License No.</span>
                <span className="font-mono font-extrabold text-[#00026E]">{userProfile?.tradeLicenseNumber || 'Pending'}</span>
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase text-slate-400">Account Email</span>
                <span className="font-semibold text-slate-700 break-all">{userProfile?.email}</span>
              </div>
              <div>
                <span className="block text-[10px] font-bold uppercase text-slate-400">Contact Phone</span>
                <span className="font-semibold text-slate-700">{userProfile?.phone || '—'}</span>
              </div>
            </div>

            {userProfile?.agentReviewNote && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 font-semibold">
                Administrator Note: {userProfile.agentReviewNote}
              </div>
            )}

            <p className="text-xs text-slate-600 leading-relaxed">
              Your Travel Agent KYC is currently under review by the MTI Administration team. As soon as an Administrator approves your Trade License, this page will unlock your account automatically with live Agent Flight Pricing.
            </p>

            {agentCheckNote && (
              <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-[#00026E] font-semibold">
                {agentCheckNote}
              </div>
            )}

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={checkingAgentApproval}
                onClick={async () => {
                  setCheckingAgentApproval(true);
                  setAgentCheckNote('');
                  try {
                    await refreshProfile();
                    setAgentCheckNote('Checked with server. If approved, your portal opens immediately.');
                  } finally {
                    setCheckingAgentApproval(false);
                  }
                }}
                className="mti-btn-colorful mti-cta-sheen flex-1 min-w-[190px] rounded-xl py-2.5 px-4 text-xs sm:text-sm font-extrabold text-[#00026E] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`h-4 w-4 ${checkingAgentApproval ? 'animate-spin' : ''}`} />
                <span>{checkingAgentApproval ? 'Checking...' : 'Check Approval Status'}</span>
              </button>

              <button
                type="button"
                onClick={() => void signOut()}
                className="mti-option-card rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 px-4 py-2.5 text-xs sm:text-sm font-bold text-rose-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </main>
      ) : (
        <main className="flex-1">
          {route === 'home' && (
            <HomeStorefront
              activeTab={homeServiceTab}
              onTabChange={setHomeServiceTab}
              onSearchFlights={runFlightSearch}
              onSearchHotels={runHotelSearch}
              onSearchTours={(dest, category) => {
                const run = () => {
                  setTourQuery(dest);
                  setTourCategory(category || 'all');
                  applyNavigate('tours');
                };
                if (!requireAuthForSearch('tour packages', run)) return;
                run();
              }}
              onSelectTour={(pkg) => {
                const run = () => {
                  setSelectedTour(pkg);
                  applyNavigate('tour_details');
                };
                if (!requireAuthForSearch('tour packages', run)) return;
                run();
              }}
              onSelectVisaCountry={(code, visaType) => {
                const run = () => {
                  setSelectedVisaCode(code);
                  setSelectedVisaType(visaType || '');
                  applyNavigate('visa');
                };
                if (!requireAuthForSearch('visa requirements', run)) return;
                run();
              }}
              onNavigate={(r) => navigate(r)}
              onOpenAuth={(mode = 'signin') => {
                pendingSearchActionRef.current = null;
                setAuthReasonMessage('');
                setAuthMode(mode);
                setAuthModalOpen(true);
              }}
            />
          )}

          {route === 'flights' && (
            <FlightResultsView
              searchParams={flightParams}
              results={flightResults}
              loading={flightLoading}
              dataSourceNote={flightNote}
              isLive={flightLive}
              engineMeta={flightEngineMeta}
              routeMeta={flightRouteMeta}
              nearbyCountrySuggestions={nearbyCountrySuggestions}
              onReSearch={runFlightSearch}
              onSelectFare={(flight, fare) => {
                setSelectedFlight(flight);
                setSelectedFare(fare);
                navigate('flight_checkout');
              }}
              onOpenAuth={() => {
                setAuthMode('signin');
                setAuthModalOpen(true);
              }}
            />
          )}

          {route === 'flight_checkout' && selectedFlight && selectedFare && (
            <FlightCheckoutView
              flight={selectedFlight}
              fare={selectedFare}
              searchParams={flightParams}
              onBack={() => navigate('flights')}
              onRequireAuth={() => {
                setAuthMode('signin');
                setAuthModalOpen(true);
              }}
              onOpenDeposit={(suggestedUsd) => {
                setDepositSuggestedUsd(suggestedUsd);
                setReturnAfterDeposit('flight_checkout');
                navigate('deposit', { depositAmountUsd: suggestedUsd });
              }}
              onPaidWithWallet={() => {
                navigate('bookings');
              }}
              onProceedToPayment={(draft) => {
                setPaymentBooking(undefined);
                setPaymentDraft(draft);
                navigate('payment');
              }}
            />
          )}

          {route === 'hotels' && (
            <HotelResultsView
              searchParams={hotelParams}
              results={hotelResults}
              loading={hotelLoading}
              dataSourceNote={hotelNote}
              isLive={hotelLive}
              engineMeta={hotelEngineMeta}
              onReSearch={runHotelSearch}
              onSelectHotel={(h) => {
                setSelectedHotel(h);
                setSelectedRooms([]);
                navigate('hotel_details');
              }}
              onOpenAuth={() => {
                setAuthMode('signin');
                setAuthModalOpen(true);
              }}
            />
          )}

          {route === 'hotel_details' && selectedHotel && (
            <HotelDetailsView
              hotel={selectedHotel}
              searchParams={hotelParams}
              initialSelectedRooms={selectedRooms}
              onUpdateHotel={(enriched) => setSelectedHotel(enriched)}
              onBack={() => navigate('hotels')}
              onProceedToCheckout={(h, rms) => {
                setSelectedHotel(h);
                setSelectedRooms(rms);
                navigate('hotel_checkout');
              }}
            />
          )}

          {route === 'hotel_checkout' && selectedHotel && (
            <HotelCheckoutView
              hotel={selectedHotel}
              selectedRooms={selectedRooms}
              searchParams={hotelParams}
              onBack={() => navigate('hotel_details')}
              onProceedToPayment={(draft) => {
                setPaymentBooking(undefined);
                setPaymentDraft(draft);
                navigate('payment');
              }}
            />
          )}

          {route === 'tours' && (
            <TourResultsView
              initialQuery={tourQuery}
              initialCategory={tourCategory}
              onSelectTour={(pkg) => {
                const run = () => {
                  setSelectedTour(pkg);
                  applyNavigate('tour_details');
                };
                if (!requireAuthForSearch('tour packages', run)) return;
                run();
              }}
              onOpenAuth={() => {
                pendingSearchActionRef.current = null;
                setAuthReasonMessage('');
                setAuthMode('signin');
                setAuthModalOpen(true);
              }}
            />
          )}

          {route === 'tour_details' && selectedTour && (
            <TourDetailsView
              tour={selectedTour}
              onBack={() => navigate('tours')}
              onRequireAuth={() => {
                setAuthMode('signin');
                setAuthModalOpen(true);
              }}
              onProceedToPayment={(draft) => {
                setPaymentBooking(undefined);
                setPaymentDraft(draft);
                navigate('payment');
              }}
            />
          )}

          {route === 'visa' && (
            <VisaView
              initialCountryCode={selectedVisaCode}
              initialVisaType={selectedVisaType}
              onRequireAuth={() => {
                setAuthMode('signin');
                setAuthModalOpen(true);
              }}
            />
          )}

          {route === 'giftcard' && (
            <GiftCardView
              onProceedToPayment={(draft) => {
                setPaymentBooking(undefined);
                setPaymentDraft(draft);
                navigate('payment');
              }}
            />
          )}

          {route === 'payment' && (
            <PaymentGatewayView
              booking={paymentBooking}
              draftBooking={paymentDraft}
              onCancel={() => {
                if (paymentBooking) {
                  navigate('bookings');
                } else if (paymentDraft?.bookingType === 'flight') {
                  navigate('flight_checkout');
                } else if (paymentDraft?.bookingType === 'hotel') {
                  navigate('hotel_checkout');
                } else if (paymentDraft?.bookingType === 'tour' || paymentDraft?.bookingType === 'package') {
                  navigate(selectedTour ? 'tour_details' : 'tours');
                } else if (paymentDraft?.bookingType === 'giftcard') {
                  navigate('giftcard');
                } else {
                  navigate('home');
                }
              }}
              onRequireAuth={() => {
                setAuthMode('signin');
                setAuthModalOpen(true);
              }}
              onSwitchToDeposit={(suggestedUsd) => {
                setDepositSuggestedUsd(suggestedUsd);
                setReturnAfterDeposit('payment');
                navigate('deposit', { depositAmountUsd: suggestedUsd });
              }}
              onDone={() => {
                setPaymentBooking(undefined);
                setPaymentDraft(undefined);
                navigate('bookings');
              }}
            />
          )}

          {route === 'deposit' && (
            <PaymentGatewayView
              mode="deposit"
              initialDepositAmountUsd={depositSuggestedUsd}
              onCancel={() => {
                setDepositSuggestedUsd(undefined);
                if (returnAfterDeposit === 'profile') {
                  navigate('profile', { profileSection: 'wallet' });
                } else {
                  navigate(returnAfterDeposit);
                }
              }}
              onRequireAuth={() => {
                setAuthMode('signin');
                setAuthModalOpen(true);
              }}
              onDepositDone={() => {
                setDepositSuggestedUsd(undefined);
                if (returnAfterDeposit === 'flight_checkout' || returnAfterDeposit === 'payment') {
                  navigate(returnAfterDeposit);
                } else {
                  navigate('profile', { profileSection: 'wallet' });
                }
              }}
              onDone={() => navigate('profile', { profileSection: 'wallet' })}
            />
          )}

          {route === 'bookings' && (
            <MyTripsPortal
              onOpenAuth={() => {
                setAuthMode('signin');
                setAuthModalOpen(true);
              }}
              onGoToBook={() => navigate('home', { serviceTab: 'flight' })}
              onGoToPayments={() => navigate('payments')}
              onOpenProfile={(sec) => navigate('profile', { profileSection: sec || 'personal' })}
              onPayBooking={(bk) => {
                setPaymentBooking(bk);
                setPaymentDraft(undefined);
                navigate('payment');
              }}
            />
          )}

          {route === 'payments' && (
            <PaymentHistoryPortal
              onOpenAuth={() => {
                setAuthMode('signin');
                setAuthModalOpen(true);
              }}
              onGoToTrips={() => navigate('bookings')}
              onGoToBook={() => navigate('home', { serviceTab: 'flight' })}
              onPayBooking={(bk) => {
                setPaymentBooking(bk);
                setPaymentDraft(undefined);
                navigate('payment');
              }}
            />
          )}

          {(route === 'profile' || route === 'saved' || route === 'reviews') && (
            <ProfilePortal
              mode={route}
              initialSection={profileSection}
              onOpenAuth={() => {
                setAuthMode('signin');
                setAuthModalOpen(true);
              }}
              onOpenDeposit={(suggestedUsd) => {
                setDepositSuggestedUsd(suggestedUsd);
                setReturnAfterDeposit('profile');
                navigate('deposit', { depositAmountUsd: suggestedUsd });
              }}
              onPayBooking={(bk) => {
                setPaymentBooking(bk);
                setPaymentDraft(undefined);
                navigate('payment');
              }}
            />
          )}

          {route === 'staff' && (isStaff ? <StaffPortal /> : <AdminDashboard />)}

          {route === 'manager' && (isManager ? <ManagerPortal /> : <AdminDashboard />)}

          {route === 'admin' && (isAdmin ? <AdminDashboard /> : isManager ? <ManagerPortal /> : isStaff ? <StaffPortal /> : <AdminDashboard />)}
        </main>
      )}

      <Footer onNavigate={navigate} onOpenChat={() => setChatOpen(true)} />

      <AuthModal
        open={authModalOpen}
        initialMode={authMode}
        reasonMessage={authReasonMessage}
        onClose={() => {
          setAuthModalOpen(false);
          setAuthReasonMessage('');
        }}
        onDismiss={() => {
          pendingSearchActionRef.current = null;
        }}
      />

      <SupportChatDrawer
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        onRequireAuth={() => {
          setChatOpen(false);
          setAuthMode('signin');
          setAuthModalOpen(true);
        }}
      />

      <PdfActionOverlay />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <MTIAppShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}
