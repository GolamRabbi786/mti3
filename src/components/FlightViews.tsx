import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Accessibility,
  Armchair,
  ArrowLeftRight,
  Award,
  Baby,
  BadgePercent,
  BarChart3,
  Bookmark,
  Briefcase,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Compass,
  Cpu,
  CreditCard,
  EarOff,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  HeartHandshake,
  Info,
  Layers,
  Leaf,
  Luggage,
  Mail,
  MapPin,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Phone,
  Plane,
  PlugZap,
  Plus,
  Radio,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Stethoscope,
  Table2,
  Tag,
  Trash2,
  TrendingDown,
  Users,
  Wallet,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { buildChannelFaresForFlight } from '../lib/apihiver.ts';
import {
  buildExploreDateOffsets,
  buildFlexibleDateStrip,
  CABIN_CLASS_DISPLAY_META,
  calculateAgentFlightFare,
  calculateFlightGroupFare,
  calculatePromoDiscount,
  canViewAgentFlightPrices,
  flightMatchesCabinClass,
  isDuffelAirwaysFlight,
  formatTravelerBreakdownLabel,
  formatTravelerFullSummary,
  formatUserFacingError,
  generateBookingRef,
  getFlightPriceForCabinAndChannel,
  getGdsClassesForCabin,
  normalizeCabinCode,
  resolveEffectiveAgentDiscountPercent,
  sortFlightsByMode,
  validateBookingInput,
  WALLET_PAYMENT_LABEL,
} from '../lib/businessLogic.ts';
import { fetchUserTravelers, payBookingWithMainBalance } from '../lib/firestoreService.ts';
import { buildFlightItineraryMeta } from '../lib/eticketPdf.ts';
import { computeArrivalDayOffset, formatOfferExpiryLabel } from '../lib/duffel.ts';
import { findAirportByCode, formatFlightDistance, getCountryNameFromCode, resolveFlightSegmentDistance } from '../lib/iataDirectory.ts';
import { formatDurationMinutes } from '../lib/travelNormalizers.ts';
import type {
  Booking,
  BookingPassenger,
  FlightCabinAmenities,
  FlightChannelFare,
  FlightFareOption,
  FlightResult,
  FlightRouteMeta,
  FlightRuleCondition,
  FlightScope,
  GdsBookingClassAvailability,
  GdsChannelKey,
  NearbyCountryFlightSuggestion,
  Promotion,
  SavedTraveler,
  SearchEngineMeta,
} from '../lib/types.ts';
import { AirlineLogo } from './AirlineLogo.tsx';
import { FloatingPopover } from './AnimatedFormControls.tsx';
import { AviationLoader, InlineSpinner } from './BrandEmblems.tsx';
import {
  buildInitialPassengerList,
  isPassportRequiredForBookingScope,
  PassengerManifestForm,
  resizePassengerList,
  validatePassengerManifest,
} from './PassengerManifestForm.tsx';
import { FlightLocationCombobox, TravelDatePicker } from './SearchControls.tsx';
import type { FlightSearchParams } from './HomeStorefront.tsx';

const DOMESTIC_AIRPORT_CODES = new Set(['DAC', 'CXB', 'CGP', 'ZYL', 'SPD', 'JSR', 'BZL', 'RJH']);

function resolveFlightScope(f: FlightResult): FlightScope {
  if (f.flightScope) return f.flightScope;
  const o = f.origin.toUpperCase();
  const d = f.destination.toUpperCase();
  if (DOMESTIC_AIRPORT_CODES.has(o) && DOMESTIC_AIRPORT_CODES.has(d)) return 'domestic';
  const oCc = f.routeOriginCountryCode || findAirportByCode(o)?.countryCode || '';
  const dCc = f.routeDestCountryCode || findAirportByCode(d)?.countryCode || '';
  if (oCc && dCc && oCc.toUpperCase() === dCc.toUpperCase()) return 'domestic';
  return 'international';
}

function getDomesticScopeLabel(f: FlightResult): string {
  const cc = f.routeOriginCountryCode || findAirportByCode(f.origin.toUpperCase())?.countryCode || '';
  const country = cc ? getCountryNameFromCode(cc) : '';
  return country ? `${country} Domestic` : 'Domestic Route';
}

function formatRuleConditionBadge(
  label: string,
  cond: FlightRuleCondition | undefined,
  fallbackAllowed: boolean,
  formatPriceFn: (amount: number, currency?: string) => string,
  defaultCurrency = 'USD',
): { allowed: boolean; text: string; toneClass: string } {
  if (cond) {
    if (!cond.allowed) {
      return { allowed: false, text: `${label}: Not permitted`, toneClass: 'text-slate-600' };
    }
    if (typeof cond.penaltyAmount === 'number' && cond.penaltyAmount > 0) {
      return {
        allowed: true,
        text: `${label}: ${formatPriceFn(cond.penaltyAmount, cond.penaltyCurrency || defaultCurrency)} fee`,
        toneClass: 'text-amber-800',
      };
    }
    if (cond.penaltyAmount === 0) {
      return { allowed: true, text: `${label}: Free`, toneClass: 'text-emerald-700' };
    }
    return { allowed: true, text: cond.note || `${label}: Allowed`, toneClass: 'text-emerald-700' };
  }
  if (fallbackAllowed) {
    return { allowed: true, text: `${label}: Fee applies`, toneClass: 'text-emerald-700' };
  }
  return { allowed: false, text: `${label}: Not permitted`, toneClass: 'text-slate-600' };
}

function formatAmenitiesList(amenities?: FlightCabinAmenities): string[] {
  if (!amenities) return [];
  const items: string[] = [];
  if (amenities.wifiAvailable === true) {
    items.push(amenities.wifiCost === 'free' ? 'Free Wi-Fi' : amenities.wifiCost === 'paid' ? 'Paid Wi-Fi' : 'Wi-Fi');
  } else if (amenities.wifiAvailable === false) {
    items.push('No Wi-Fi');
  }
  if (amenities.powerAvailable === true) {
    items.push('In-seat power');
  }
  if (amenities.seatPitch) {
    items.push(`${amenities.seatPitch}″ pitch`);
  } else if (amenities.seatLegroom) {
    items.push(`${amenities.seatLegroom} legroom`);
  }
  if (amenities.seatType) {
    items.push(amenities.seatType);
  }
  return items;
}

function getSafeHttpsHref(url?: string): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed.startsWith('https://')) return undefined;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

function resolveDayOffset(dep?: string, arr?: string, preset?: number): number {
  if (typeof preset === 'number' && preset > 0) return preset;
  return computeArrivalDayOffset(dep, arr);
}

function resolveLegDistanceKm(item: {
  origin: string;
  destination: string;
  durationMinutes: number;
  distanceKm?: number;
  segments?: Array<{ origin: string; destination: string; durationMinutes: number; distanceKm?: number }>;
}): number {
  if (typeof item.distanceKm === 'number' && item.distanceKm > 0) {
    return Math.round(item.distanceKm);
  }
  if (item.segments && item.segments.length > 0) {
    const segSum = item.segments.reduce((sum, s) => {
      const km =
        typeof s.distanceKm === 'number' && s.distanceKm > 0
          ? s.distanceKm
          : resolveFlightSegmentDistance({
              origin: s.origin,
              destination: s.destination,
              durationMinutes: s.durationMinutes,
            }).distanceKm;
      return sum + km;
    }, 0);
    if (segSum > 0) return Math.round(segSum);
  }
  return resolveFlightSegmentDistance({
    origin: item.origin,
    destination: item.destination,
    durationMinutes: item.durationMinutes,
  }).distanceKm;
}

function resolveFlightTotalDistanceKm(flight: FlightResult): number {
  if (flight.multiLegs && flight.multiLegs.length > 0) {
    return flight.multiLegs.reduce((sum, lg) => sum + resolveLegDistanceKm(lg), 0);
  }
  const outboundKm = resolveLegDistanceKm(flight);
  const returnKm = flight.returnLeg ? resolveLegDistanceKm(flight.returnLeg) : 0;
  return outboundKm + returnKm;
}

function buildFareOptionFromGds(
  gds: GdsBookingClassAvailability,
  channel?: FlightChannelFare,
  baseRefPrice?: number,
): FlightFareOption {
  const ratio =
    channel && baseRefPrice && baseRefPrice > 0
      ? channel.totalPrice / baseRefPrice
      : 1;
  const totalPrice = Math.round(gds.totalPrice * ratio * 100) / 100;
  const taxRatio = channel?.channelKey === 'ndc' ? 0.23 : 0.25;
  const taxFare = Math.round(totalPrice * taxRatio * 100) / 100;
  const baseFare = Math.round((totalPrice - taxFare) * 100) / 100;

  return {
    id: `gds_${channel?.channelKey || 'sabre'}_${gds.rbd}_${gds.cabinCode}`,
    tierName: channel
      ? `${channel.shortLabel} · ${gds.cabinName} (${gds.rbd})`
      : `${gds.cabinName} · Class ${gds.rbd}`,
    channelKey: channel?.channelKey ?? 'sabre',
    channelLabel: channel?.channelLabel ?? 'Sabre GDS Fare',
    rbd: gds.rbd,
    cabinCode: gds.cabinCode,
    fareBasis: channel ? `${gds.fareBasis}${channel.channelKey === 'ndc' ? 'N' : channel.channelKey === 'gds' ? 'G' : 'S'}` : gds.fareBasis,
    seatsAvailable: channel?.seatsAvailable ?? gds.seatsAvailable,
    baseFare,
    taxFare,
    totalPrice,
    carryOn: channel?.carryOn || gds.carryOn,
    checkedBaggage: channel?.baggageAllowance || gds.checkedBaggage,
    refundable: channel ? channel.refundable : gds.refundable,
    changeable: channel ? channel.changeable : gds.changeable,
    refundPolicyNote: channel
      ? `${channel.protocol} · ${channel.ticketingMode} · ${channel.refundRule}`
      : `${gds.fareBasis} · ${gds.refundPolicyNote}`,
  };
}

function buildFareOptionFromChannel(
  channel: FlightChannelFare,
  activeGds?: GdsBookingClassAvailability,
  baseRefPrice?: number,
): FlightFareOption {
  if (activeGds && baseRefPrice && baseRefPrice > 0 && Math.abs(activeGds.totalPrice - baseRefPrice) > 0.5) {
    return buildFareOptionFromGds(activeGds, channel, baseRefPrice);
  }
  return {
    id: `ch_${channel.channelKey}_${channel.rbd}_${channel.cabinCode}`,
    tierName: `${channel.channelLabel} · ${channel.cabinName} (${channel.rbd})`,
    channelKey: channel.channelKey,
    channelLabel: channel.channelLabel,
    rbd: activeGds?.rbd || channel.rbd,
    cabinCode: activeGds?.cabinCode || channel.cabinCode,
    fareBasis: channel.fareBasis,
    seatsAvailable: channel.seatsAvailable,
    baseFare: channel.baseFare,
    taxFare: channel.taxFare,
    totalPrice: channel.totalPrice,
    carryOn: channel.carryOn,
    checkedBaggage: channel.baggageAllowance,
    refundable: channel.refundable,
    changeable: channel.changeable,
    refundPolicyNote: `${channel.protocol} · ${channel.ticketingMode} · ${channel.refundRule}`,
  };
}

function resolveChannelScaledPrice(
  channel: FlightChannelFare,
  activeGds: GdsBookingClassAvailability | undefined,
  flightBasePrice: number,
): number {
  if (!activeGds || !flightBasePrice || flightBasePrice <= 0) {
    return channel.totalPrice;
  }
  const ratio = activeGds.totalPrice / flightBasePrice;
  if (Math.abs(ratio - 1) <= 0.005) {
    return channel.totalPrice;
  }
  return Math.round(channel.totalPrice * ratio * 100) / 100;
}

function addDaysIsoLocal(iso: string, days: number): string {
  const ms = Date.parse(iso);
  const base = Number.isNaN(ms) ? Date.now() : ms;
  return new Date(base + days * 86400000).toISOString().slice(0, 10);
}

function formatSearchRouteChain(sp: FlightSearchParams): string {
  if (sp.tripType === 'multicity' && sp.extraLegs && sp.extraLegs.length > 0) {
    const codes = [sp.origin, sp.destination];
    for (const leg of sp.extraLegs) {
      if (codes[codes.length - 1] !== leg.origin) {
        codes.push(leg.origin);
      }
      codes.push(leg.destination);
    }
    return codes.join(' → ');
  }
  return `${sp.origin} ${sp.tripType === 'roundway' ? '⇄' : '→'} ${sp.destination}`;
}

function formatFlightRouteChain(flight: FlightResult): string {
  if (flight.multiLegs && flight.multiLegs.length > 0) {
    const codes = [flight.multiLegs[0].origin];
    for (const leg of flight.multiLegs) {
      if (codes[codes.length - 1] !== leg.origin) {
        codes.push(leg.origin);
      }
      codes.push(leg.destination);
    }
    return codes.join(' → ');
  }
  return `${flight.origin} ${flight.returnLeg ? '⇄' : '→'} ${flight.destination}`;
}

function formatTerminalCorridorLabel(source: {
  origin: string;
  originAirport?: string;
  originTerminal?: string;
  originTerminalRoad?: string;
  destination: string;
  destinationAirport?: string;
  destinationTerminal?: string;
  destinationTerminalRoad?: string;
  routeCorridor?: string;
  segments?: FlightResult['segments'];
}): string {
  if (source.segments && source.segments.length > 0) {
    const stops: string[] = [];
    source.segments.forEach((seg, idx) => {
      if (idx === 0) {
        const term = seg.originTerminal || source.originTerminal;
        const road = seg.originTerminalRoad || source.originTerminalRoad;
        stops.push(`${seg.origin}${term ? ` (${term}${road ? ` · ${road}` : ''})` : ''}`);
      }
      const dTerm = seg.destinationTerminal || (idx === source.segments!.length - 1 ? source.destinationTerminal : undefined);
      const dRoad = seg.destinationTerminalRoad || (idx === source.segments!.length - 1 ? source.destinationTerminalRoad : undefined);
      stops.push(`${seg.destination}${dTerm ? ` (${dTerm}${dRoad ? ` · ${dRoad}` : ''})` : ''}`);
    });
    return stops.join(' → ');
  }
  if (source.routeCorridor) return source.routeCorridor;
  const oPart = `${source.origin}${source.originTerminal ? ` (${source.originTerminal}${source.originTerminalRoad ? ` · ${source.originTerminalRoad}` : ''})` : ''}`;
  const dPart = `${source.destination}${source.destinationTerminal ? ` (${source.destinationTerminal}${source.destinationTerminalRoad ? ` · ${source.destinationTerminalRoad}` : ''})` : ''}`;
  return `${oPart} → ${dPart}`;
}

interface FlightResultsViewProps {
  searchParams: FlightSearchParams;
  results: FlightResult[];
  loading: boolean;
  dataSourceNote: string;
  isLive: boolean;
  engineMeta?: SearchEngineMeta | null;
  routeMeta?: FlightRouteMeta | null;
  nearbyCountrySuggestions?: NearbyCountryFlightSuggestion[];
  onReSearch: (params: FlightSearchParams) => void;
  onSelectFare: (flight: FlightResult, fare: FlightFareOption) => void;
  onOpenAuth: () => void;
}

export function FlightResultsView({
  searchParams,
  results,
  loading,
  dataSourceNote,
  isLive,
  engineMeta,
  routeMeta,
  nearbyCountrySuggestions = [],
  onReSearch,
  onSelectFare,
  onOpenAuth,
}: FlightResultsViewProps) {
  const { firebaseUser, userProfile, userRole, promotions, settings, currency, formatPrice, savedItems, toggleSavedItem } = useAuth();
  const agentPricingEligible = canViewAgentFlightPrices(userProfile, userRole, settings);
  const [showAgentPrice, setShowAgentPrice] = useState(true);
  const [sortBy, setSortBy] = useState<'cheapest' | 'fastest'>('cheapest');
  const [prioritizeHomeCarriers, setPrioritizeHomeCarriers] = useState(true);
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'home' | 'nearby' | 'global'>('all');
  const [scopeFilter, setScopeFilter] = useState<'all' | 'domestic' | 'international'>('all');
  const [selectedAirlines, setSelectedAirlines] = useState<string[]>([]);
  const [stopsFilter, setStopsFilter] = useState<'all' | 'nonstop' | '1stop' | '2stop'>('all');
  const [timeSlot, setTimeSlot] = useState<'all' | 'morning' | 'afternoon' | 'evening'>('all');
  const [maxPriceLimit, setMaxPriceLimit] = useState<number>(10000);
  const [expandedFlightId, setExpandedFlightId] = useState<string | null>(null);
  const [selectedGdsByFlight, setSelectedGdsByFlight] = useState<Record<string, string>>({});
  const [selectedChannelByFlight, setSelectedChannelByFlight] = useState<Record<string, GdsChannelKey>>({});
  const [selectedTierIdByFlight, setSelectedTierIdByFlight] = useState<Record<string, string>>({});
  const [channelFilter, setChannelFilter] = useState<'all' | GdsChannelKey>('all');
  const [showChannelGuide, setShowChannelGuide] = useState(false);
  const [showFilters, setShowFilters] = useState(true);
  const [showAdvancedByFlight, setShowAdvancedByFlight] = useState<Record<string, boolean>>({});
  const [drawerFlight, setDrawerFlight] = useState<FlightResult | null>(null);
  const [drawerTab, setDrawerTab] = useState<'itinerary' | 'seats' | 'baggage' | 'breakdown'>('itinerary');
  const [showScheduleList, setShowScheduleList] = useState(false);
  const [showSeatAnalysis, setShowSeatAnalysis] = useState(false);
  const [fareDetailModal, setFareDetailModal] = useState<{ flight: FlightResult; fare: FlightFareOption; tab: 'baggage' | 'policies' | 'breakdown' } | null>(null);
  const [exploreFaresModal, setExploreFaresModal] = useState<'table' | 'graph' | null>(null);
  const [exploreRangeDays, setExploreRangeDays] = useState<30 | 60>(30);
  const exploreGraphScrollRef = useRef<HTMLDivElement>(null);

  const activeCabinCode = normalizeCabinCode(searchParams.cabinClass);
  const activeCabinMeta = CABIN_CLASS_DISPLAY_META[activeCabinCode];
  const preferredChannelKey: GdsChannelKey | undefined = channelFilter !== 'all' ? channelFilter : undefined;

  const cabinMatchedResults = useMemo(
    () =>
      results.filter(
        (f) => !isDuffelAirwaysFlight(f) && flightMatchesCabinClass(f, activeCabinCode),
      ),
    [results, activeCabinCode],
  );

  React.useEffect(() => {
    setPriorityFilter('all');
  }, [searchParams.origin, searchParams.destination]);

  const priorityTierCounts = useMemo(() => {
    let home = 0;
    let nearby = 0;
    let global = 0;
    let direct = 0;
    let nearbyDirect = 0;
    for (const f of cabinMatchedResults) {
      const isDirect = (f.stops ?? 0) === 0;
      if (isDirect) direct += 1;
      if (f.carrierPriority === 'home') home += 1;
      else if (f.carrierPriority === 'nearby') {
        nearby += 1;
        if (isDirect) nearbyDirect += 1;
      } else global += 1;
    }
    return {
      all: cabinMatchedResults.length,
      home,
      nearby,
      global,
      direct,
      nearbyDirect,
    };
  }, [cabinMatchedResults]);

  React.useEffect(() => {
    if (!drawerFlight) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !fareDetailModal && !exploreFaresModal) {
        setDrawerFlight(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerFlight, fareDetailModal, exploreFaresModal]);

  const allowMultiCity = settings.enableMultiCityFlights !== false;
  const maxExtraLegs = Math.max(1, Math.min(3, (settings.multiCityMaxLegs ?? 4) - 1));
  const showGdsMatrix = settings.enableGdsClassMatrix !== false;

  const resolveFlightChannels = (flight: FlightResult): FlightChannelFare[] => {
    const raw =
      flight.channelFares && flight.channelFares.length > 0
        ? [...flight.channelFares]
        : buildChannelFaresForFlight(flight, Boolean(flight.gdsMeta?.apiHiverVerified));
    const sorted = raw.sort((a, b) => a.totalPrice - b.totalPrice);
    const minPrice = sorted[0]?.totalPrice ?? 0;
    return sorted.map((ch, idx) => ({
      ...ch,
      isLowest: idx === 0 || ch.totalPrice <= minPrice,
    }));
  };

  const resolveActiveChannelForFlight = (flight: FlightResult): FlightChannelFare => {
    const channels = resolveFlightChannels(flight);
    const preferredKey: GdsChannelKey | undefined =
      selectedChannelByFlight[flight.id] ??
      (channelFilter !== 'all' ? channelFilter : undefined);
    return (
      (preferredKey ? channels.find((c) => c.channelKey === preferredKey) : undefined) ??
      channels[0] ??
      channels.find((c) => c.isLowest)!
    );
  };

  const resolveChannelSavingsLabel = (
    ch: FlightChannelFare,
    scaledPrice: number,
    sabreScaledPrice: number,
    curr: string,
  ): string => {
    if (ch.channelKey === 'ndc') {
      const diff = Math.max(0.5, sabreScaledPrice - scaledPrice);
      return `Zero GDS Fee · Save ${formatPrice(diff, curr)}`;
    }
    if (ch.channelKey === 'gds' && scaledPrice < sabreScaledPrice) {
      const diff = Math.max(0.5, sabreScaledPrice - scaledPrice);
      return `Consolidator Net · Save ${formatPrice(diff, curr)}`;
    }
    return ch.savingsText;
  };

  const getSortedGdsClasses = (flight: FlightResult): GdsBookingClassAvailability[] => {
    const classes = getGdsClassesForCabin(flight, activeCabinCode);
    if (classes.length === 0) return [];
    if (settings.gdsDefaultSortOrder === 'cabin_order') {
      const rank: Record<string, number> = { ECO: 0, PEC: 1, BUS: 2, FST: 3 };
      return [...classes].sort(
        (a, b) => (rank[a.cabinCode] ?? 0) - (rank[b.cabinCode] ?? 0) || a.totalPrice - b.totalPrice,
      );
    }
    return [...classes].sort((a, b) => a.totalPrice - b.totalPrice);
  };

  const getLowestGdsClass = (flight: FlightResult): GdsBookingClassAvailability | undefined => {
    const sorted = getSortedGdsClasses(flight);
    if (sorted.length === 0) return undefined;
    return sorted.find((c) => c.seatsAvailable > 0) ?? sorted[0];
  };

  const getActiveGdsClass = (flight: FlightResult): GdsBookingClassAvailability | undefined => {
    const sorted = getSortedGdsClasses(flight);
    if (sorted.length === 0) return undefined;
    const pickedRbd = selectedGdsByFlight[flight.id];
    if (pickedRbd) {
      const found = sorted.find((c) => c.rbd === pickedRbd);
      if (found) return found;
    }
    return getLowestGdsClass(flight);
  };

  const [quickOrigin, setQuickOrigin] = useState(searchParams.origin);
  const [quickDest, setQuickDest] = useState(searchParams.destination);
  const [quickDate, setQuickDate] = useState(searchParams.departureDate);
  const [quickReturnDate, setQuickReturnDate] = useState(searchParams.returnDate || '');
  const [quickTripType, setQuickTripType] = useState<'oneway' | 'roundway' | 'multicity'>(searchParams.tripType);
  const [quickExtraLegs, setQuickExtraLegs] = useState<{ origin: string; destination: string; departureDate: string }[]>(
    searchParams.extraLegs && searchParams.extraLegs.length > 0
      ? searchParams.extraLegs
      : [{ origin: searchParams.destination, destination: searchParams.origin === 'DXB' ? 'LHR' : 'DXB', departureDate: addDaysIsoLocal(searchParams.departureDate, 3) }],
  );
  const [quickAdults, setQuickAdults] = useState(searchParams.adults);
  const [quickChildren, setQuickChildren] = useState(searchParams.children || 0);
  const [quickInfants, setQuickInfants] = useState(Math.min(searchParams.adults, searchParams.infants || 0));
  const [quickCabin, setQuickCabin] = useState(searchParams.cabinClass);
  const [quickTravelerOpen, setQuickTravelerOpen] = useState(false);
  const quickTravelerAnchorRef = useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    setQuickOrigin(searchParams.origin);
    setQuickDest(searchParams.destination);
    setQuickDate(searchParams.departureDate);
    setQuickReturnDate(searchParams.returnDate || '');
    setQuickTripType(searchParams.tripType);
    setQuickExtraLegs(
      searchParams.extraLegs && searchParams.extraLegs.length > 0
        ? searchParams.extraLegs
        : [{ origin: searchParams.destination, destination: searchParams.origin === 'DXB' ? 'LHR' : 'DXB', departureDate: addDaysIsoLocal(searchParams.departureDate, 3) }],
    );
    setQuickAdults(searchParams.adults);
    setQuickChildren(searchParams.children || 0);
    setQuickInfants(Math.min(searchParams.adults, searchParams.infants || 0));
    setQuickCabin(searchParams.cabinClass);
  }, [searchParams]);

  const airlineEntries = useMemo(() => {
    const map = new Map<string, { code: string; count: number }>();
    for (const r of cabinMatchedResults) {
      const existing = map.get(r.airline);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(r.airline, { code: r.airlineCode, count: 1 });
      }
    }
    return Array.from(map.entries()).map(([name, meta]) => ({ name, code: meta.code, count: meta.count }));
  }, [cabinMatchedResults]);

  const stopCountsAll = useMemo(() => {
    let direct = 0;
    let oneStop = 0;
    let twoPlus = 0;
    for (const f of cabinMatchedResults) {
      if (f.stops === 0) direct += 1;
      else if (f.stops === 1) oneStop += 1;
      else twoPlus += 1;
    }
    return { direct, oneStop, twoPlus };
  }, [cabinMatchedResults]);

  const airlineAnalysis = useMemo(() => {
    const map = new Map<
      string,
      {
        name: string;
        code: string;
        flightsCount: number;
        directCount: number;
        oneStopCount: number;
        twoStopCount: number;
        lowestFare: number;
        ecoSeats: number;
        pecSeats: number;
        busSeats: number;
        fstSeats: number;
        totalSeats: number;
      }
    >();

    for (const f of cabinMatchedResults) {
      let row = map.get(f.airline);
      if (!row) {
        row = {
          name: f.airline,
          code: f.airlineCode,
          flightsCount: 0,
          directCount: 0,
          oneStopCount: 0,
          twoStopCount: 0,
          lowestFare: getFlightPriceForCabinAndChannel(f, activeCabinCode, preferredChannelKey),
          ecoSeats: 0,
          pecSeats: 0,
          busSeats: 0,
          fstSeats: 0,
          totalSeats: 0,
        };
        map.set(f.airline, row);
      }

      row.flightsCount += 1;
      if (f.stops === 0) row.directCount += 1;
      else if (f.stops === 1) row.oneStopCount += 1;
      else row.twoStopCount += 1;
      const flightMinFare = getFlightPriceForCabinAndChannel(f, activeCabinCode, preferredChannelKey);
      if (flightMinFare < row.lowestFare) row.lowestFare = flightMinFare;

      if (f.seatBreakdown && f.seatBreakdown.length > 0) {
        for (const s of f.seatBreakdown) {
          if (s.cabinCode === 'ECO') row.ecoSeats += s.availableSeats;
          else if (s.cabinCode === 'PEC') row.pecSeats += s.availableSeats;
          else if (s.cabinCode === 'BUS') row.busSeats += s.availableSeats;
          else if (s.cabinCode === 'FST') row.fstSeats += s.availableSeats;
          row.totalSeats += s.availableSeats;
        }
      } else {
        const seats = f.availableSeats ?? 9;
        const c = (f.cabinClass || 'ECO').toUpperCase();
        if (c === 'PEC') row.pecSeats += seats;
        else if (c === 'BUS') row.busSeats += seats;
        else if (c === 'FST') row.fstSeats += seats;
        else row.ecoSeats += seats;
        row.totalSeats += seats;
      }
    }

    return Array.from(map.values()).sort((a, b) => a.lowestFare - b.lowestFare);
  }, [cabinMatchedResults, activeCabinCode, preferredChannelKey]);

  const lowestFare = useMemo(() => {
    if (cabinMatchedResults.length === 0) return 41;
    return Math.min(
      ...cabinMatchedResults.map((r) => getFlightPriceForCabinAndChannel(r, activeCabinCode, preferredChannelKey)),
    );
  }, [cabinMatchedResults, activeCabinCode, preferredChannelKey]);

  const sliderMaxPrice = useMemo(() => {
    if (cabinMatchedResults.length === 0) return 2500;
    const peak = Math.max(
      ...cabinMatchedResults.map((r) => {
        const gdsPrices = getGdsClassesForCabin(r, activeCabinCode).map((g) => g.totalPrice);
        return Math.max(
          getFlightPriceForCabinAndChannel(r, activeCabinCode, preferredChannelKey),
          r.basePrice,
          ...gdsPrices,
        );
      }),
    );
    return Math.max(2500, Math.ceil(peak / 100) * 100);
  }, [cabinMatchedResults, activeCabinCode, preferredChannelKey]);

  React.useEffect(() => {
    setMaxPriceLimit(sliderMaxPrice);
  }, [sliderMaxPrice]);

  // Animated 7-day lowest fare strip around departureDate (cabin-scoped & deterministic)
  const dateStrip = useMemo(
    () => buildFlexibleDateStrip(searchParams.departureDate, lowestFare, activeCabinCode),
    [searchParams.departureDate, lowestFare, activeCabinCode],
  );

  // Full scrollable forward date list for Explore Fares modal (from 3 days before through 30 or 60 days after)
  const exploreDateOptions = useMemo(
    () =>
      buildFlexibleDateStrip(
        searchParams.departureDate,
        lowestFare,
        activeCabinCode,
        buildExploreDateOffsets(exploreRangeDays, 3),
      ),
    [searchParams.departureDate, lowestFare, activeCabinCode, exploreRangeDays],
  );

  const exploreStats = useMemo(() => {
    if (exploreDateOptions.length === 0) return null;
    let minItem = exploreDateOptions[0];
    let maxItem = exploreDateOptions[0];
    for (const item of exploreDateOptions) {
      if (item.price < minItem.price) minItem = item;
      if (item.price > maxItem.price) maxItem = item;
    }
    const selectedItem = exploreDateOptions.find((d) => d.isSelected) ?? exploreDateOptions[0];
    return {
      minItem,
      maxItem,
      selectedItem,
      totalCount: exploreDateOptions.length,
    };
  }, [exploreDateOptions]);

  const preSortFiltered = useMemo(() => {
    return cabinMatchedResults.filter((f) => {
      if (priorityFilter !== 'all') {
        const tier = f.carrierPriority || 'global';
        if (tier !== priorityFilter) return false;
      }
      if (scopeFilter !== 'all' && resolveFlightScope(f) !== scopeFilter) return false;
      if (selectedAirlines.length > 0 && !selectedAirlines.includes(f.airline)) return false;
      if (stopsFilter === 'nonstop' && f.stops !== 0) return false;
      if (stopsFilter === '1stop' && f.stops !== 1) return false;
      if (stopsFilter === '2stop' && f.stops < 2) return false;
      const effectivePrice = getFlightPriceForCabinAndChannel(f, activeCabinCode, preferredChannelKey);
      if (effectivePrice > maxPriceLimit) return false;
      if (timeSlot !== 'all') {
        const hourMatch = f.departureTime.match(/(\d{1,2}):\d{2}/);
        const hour = hourMatch ? Number(hourMatch[1]) : 12;
        if (timeSlot === 'morning' && hour >= 12) return false;
        if (timeSlot === 'afternoon' && (hour < 12 || hour >= 18)) return false;
        if (timeSlot === 'evening' && hour < 18) return false;
      }
      return true;
    });
  }, [cabinMatchedResults, activeCabinCode, preferredChannelKey, priorityFilter, scopeFilter, selectedAirlines, stopsFilter, maxPriceLimit, timeSlot]);

  const filteredResults = useMemo(
    () => sortFlightsByMode(preSortFiltered, sortBy, activeCabinCode, preferredChannelKey, prioritizeHomeCarriers),
    [preSortFiltered, sortBy, activeCabinCode, preferredChannelKey, prioritizeHomeCarriers],
  );

  const sameDaySchedulesByAirline = useMemo(() => {
    const map = new Map<string, Array<{ id: string; time: string; mins: number; flightNumber: string }>>();
    for (const f of filteredResults) {
      const code = (f.airlineCode || '').toUpperCase();
      if (!code) continue;
      const match = String(f.departureTime || '').match(/(\d{1,2}):(\d{2})/);
      const time = match ? `${match[1].padStart(2, '0')}:${match[2]}` : '--:--';
      const mins = match ? Number(match[1]) * 60 + Number(match[2]) : 0;
      if (!map.has(code)) map.set(code, []);
      map.get(code)!.push({ id: f.id, time, mins, flightNumber: f.flightNumber });
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.mins - b.mins);
    }
    return map;
  }, [filteredResults]);

  const sortSummary = useMemo(() => {
    if (preSortFiltered.length === 0) return null;
    const byCheapest = sortFlightsByMode(preSortFiltered, 'cheapest', activeCabinCode, preferredChannelKey, false);
    const byFastest = sortFlightsByMode(preSortFiltered, 'fastest', activeCabinCode, preferredChannelKey);
    const cTop = byCheapest[0];
    const fTop = byFastest[0];
    return {
      cheapestId: cTop.id,
      cheapestPrice: getFlightPriceForCabinAndChannel(cTop, activeCabinCode, preferredChannelKey),
      cheapestDuration: cTop.durationMinutes,
      fastestId: fTop.id,
      fastestPrice: getFlightPriceForCabinAndChannel(fTop, activeCabinCode, preferredChannelKey),
      fastestDuration: fTop.durationMinutes,
    };
  }, [preSortFiltered, activeCabinCode, preferredChannelKey]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (priorityFilter !== 'all') count += 1;
    if (scopeFilter !== 'all') count += 1;
    if (selectedAirlines.length > 0) count += selectedAirlines.length;
    if (stopsFilter !== 'all') count += 1;
    if (timeSlot !== 'all') count += 1;
    if (maxPriceLimit < sliderMaxPrice) count += 1;
    return count;
  }, [priorityFilter, scopeFilter, selectedAirlines, stopsFilter, timeSlot, maxPriceLimit, sliderMaxPrice]);

  const filteredStopCounts = useMemo(() => {
    let direct = 0;
    let oneStop = 0;
    let twoPlus = 0;
    for (const f of filteredResults) {
      if (f.stops === 0) direct += 1;
      else if (f.stops === 1) oneStop += 1;
      else twoPlus += 1;
    }
    return { direct, oneStop, twoPlus };
  }, [filteredResults]);

  const buildAdjustedDateParams = (newDepDate: string): FlightSearchParams => {
    if (searchParams.tripType === 'multicity' && searchParams.extraLegs) {
      const oldMs = Date.parse(searchParams.departureDate) || Date.now();
      const newMs = Date.parse(newDepDate) || oldMs;
      const diffDays = Math.round((newMs - oldMs) / 86400000);
      let rollingMin = newDepDate;
      const shiftedExtras = searchParams.extraLegs.map((leg) => {
        const shifted = addDaysIsoLocal(leg.departureDate, diffDays);
        const safe = shifted < rollingMin ? addDaysIsoLocal(rollingMin, 2) : shifted;
        rollingMin = safe;
        return { ...leg, departureDate: safe };
      });
      return {
        ...searchParams,
        departureDate: newDepDate,
        returnDate: '',
        extraLegs: shiftedExtras,
      };
    }
    if (searchParams.tripType !== 'roundway') {
      return { ...searchParams, departureDate: newDepDate, returnDate: '' };
    }
    const depMs = Date.parse(newDepDate) || Date.now();
    const curRetMs = Date.parse(searchParams.returnDate || '');
    const nextReturn =
      !curRetMs || curRetMs <= depMs
        ? new Date(depMs + 4 * 86400000).toISOString().slice(0, 10)
        : searchParams.returnDate;
    return {
      ...searchParams,
      departureDate: newDepDate,
      returnDate: nextReturn,
    };
  };

  const flightHotDeals = useMemo(
    () =>
      promotions
        .filter((p) => p.active && !p.secret && (p.category === 'flight' || p.category === 'other'))
        .slice(0, 4),
    [promotions],
  );

  return (
    <div className="mti-stage-animated bg-[#F5F7FA] min-h-screen pb-12">
      {/* Upgraded Modify Search Header */}
      <div className="bg-gradient-to-r from-[#00026E] via-[#0B177C] to-[#00026E] text-white py-4 shadow-md border-b border-white/10">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2">
              {(['oneway', 'roundway', ...(allowMultiCity ? (['multicity'] as const) : [])] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setQuickTripType(mode);
                    if (mode === 'roundway') {
                      const depMs = Date.parse(quickDate || new Date().toISOString().slice(0, 10)) || Date.now();
                      const retMs = Date.parse(quickReturnDate || '');
                      if (!quickReturnDate || !retMs || retMs <= depMs) {
                        setQuickReturnDate(new Date(depMs + 4 * 86400000).toISOString().slice(0, 10));
                      }
                    }
                    if (mode === 'multicity') {
                      setQuickExtraLegs((prev) => {
                        if (prev.length > 0) return prev.slice(0, maxExtraLegs);
                        return [
                          {
                            origin: quickDest,
                            destination: quickOrigin === 'DXB' ? 'LHR' : 'DXB',
                            departureDate: addDaysIsoLocal(quickDate, 3),
                          },
                        ];
                      });
                    }
                  }}
                  className={`px-3 py-1 rounded-full font-bold transition-colors cursor-pointer ${
                    quickTripType === mode
                      ? 'bg-[#FCCD03] text-[#00026E]'
                      : 'bg-white/10 text-blue-100 hover:bg-white/20'
                  }`}
                >
                  {mode === 'oneway' ? 'One Way' : mode === 'roundway' ? 'Round Way' : 'Multi City'}
                </button>
              ))}
            </div>
            <span className="text-xs text-blue-100 font-semibold tabular-nums">
              {formatSearchRouteChain(searchParams)}
              {' · '}
              {searchParams.tripType === 'multicity'
                ? `Multi-City (${1 + (searchParams.extraLegs?.length || 1)} Legs)`
                : searchParams.tripType === 'roundway'
                  ? 'Round Trip'
                  : 'One Way'}
              {' · '}
              {cabinMatchedResults.length} {cabinMatchedResults.length === 1 ? 'Flight' : 'Flights'} Available
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-stretch">
            <div className="md:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 relative">
              <FlightLocationCombobox
                value={quickOrigin}
                onChange={(code) => setQuickOrigin(code)}
                label={quickTripType === 'multicity' ? 'Leg 1 From' : 'From'}
                excludeCode={quickDest}
                variant="header"
              />
              <button
                type="button"
                onClick={() => {
                  const prev = quickOrigin;
                  setQuickOrigin(quickDest);
                  setQuickDest(prev);
                }}
                className="mti-swap-btn hidden sm:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-7 w-7 rounded-full bg-[#FCCD03] text-[#00026E] shadow items-center justify-center z-10 hover:scale-105 cursor-pointer"
                aria-label="Swap airports"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
              </button>
              <FlightLocationCombobox
                value={quickDest}
                onChange={(code) => setQuickDest(code)}
                label={quickTripType === 'multicity' ? 'Leg 1 To' : 'To'}
                excludeCode={quickOrigin}
                variant="header"
              />
            </div>

            <div className={quickTripType === 'multicity' ? 'md:col-span-4' : 'md:col-span-3'}>
              {quickTripType === 'roundway' ? (
                <TravelDatePicker
                  mode="range"
                  startDate={quickDate}
                  endDate={quickReturnDate || quickDate}
                  onChangeRange={(s, e) => {
                    setQuickDate(s);
                    setQuickReturnDate(e);
                  }}
                  startLabel="Departure"
                  endLabel="Return"
                  variant="header"
                />
              ) : (
                <TravelDatePicker
                  mode="single"
                  startDate={quickDate}
                  onChangeSingle={(d) => {
                    setQuickDate(d);
                    if (quickTripType === 'multicity') {
                      setQuickExtraLegs((prev) => {
                        let rolling = d;
                        return prev.map((leg) => {
                          const nextDate = leg.departureDate < rolling ? addDaysIsoLocal(rolling, 3) : leg.departureDate;
                          rolling = nextDate;
                          return { ...leg, departureDate: nextDate };
                        });
                      });
                    }
                  }}
                  startLabel={quickTripType === 'multicity' ? 'Leg 1 Date' : 'Departure'}
                  variant="header"
                />
              )}
            </div>

            <div ref={quickTravelerAnchorRef} className={quickTripType === 'multicity' ? 'md:col-span-3 relative' : 'md:col-span-2 relative'}>
              <button
                type="button"
                onClick={() => setQuickTravelerOpen((o) => !o)}
                aria-expanded={quickTravelerOpen}
                className="mti-search-box-header w-full h-full rounded-xl bg-white/10 border border-white/20 px-3 py-2 text-left cursor-pointer"
              >
                <span className="block text-[10px] font-bold uppercase tracking-wide text-blue-200 flex items-center gap-1">
                  <Users className="h-3 w-3" /> Travelers &amp; Class
                </span>
                <span className="block text-sm font-extrabold text-white truncate mt-0.5 tabular-nums">
                  {quickAdults + quickChildren + quickInfants} Pax · {quickCabin}
                </span>
                <span className="block text-[11px] text-blue-200/90 truncate tabular-nums">
                  {formatTravelerBreakdownLabel({ adults: quickAdults, children: quickChildren, infants: quickInfants })}
                </span>
              </button>
              <FloatingPopover
                anchorRef={quickTravelerAnchorRef}
                open={quickTravelerOpen}
                onClose={() => setQuickTravelerOpen(false)}
                align="right"
                minWidth={290}
                maxWidth={324}
                estimatedHeight={365}
                className="p-4 space-y-3"
              >
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="block text-xs font-extrabold text-[#00026E]">Adults</span>
                      <span className="block text-[10px] text-slate-500">12+ years</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const nextA = Math.max(1, quickAdults - 1);
                          setQuickAdults(nextA);
                          if (quickInfants > nextA) setQuickInfants(nextA);
                        }}
                        className="mti-btn-colorful h-7 w-7 rounded-lg border border-blue-200 bg-white hover:border-blue-500 font-bold text-[#00026E] cursor-pointer"
                      >
                        -
                      </button>
                      <span className="w-5 text-center text-xs font-extrabold tabular-nums text-[#00026E]">{quickAdults}</span>
                      <button type="button" onClick={() => setQuickAdults(Math.min(9, quickAdults + 1))} className="mti-btn-colorful h-7 w-7 rounded-lg border border-blue-200 bg-white hover:border-blue-500 font-bold text-[#00026E] cursor-pointer">+</button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="block text-xs font-extrabold text-[#00026E]">Children</span>
                      <span className="block text-[10px] text-slate-500">2 – 11 years</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setQuickChildren(Math.max(0, quickChildren - 1))} className="mti-btn-colorful h-7 w-7 rounded-lg border border-blue-200 bg-white hover:border-blue-500 font-bold text-[#00026E] cursor-pointer">-</button>
                      <span className="w-5 text-center text-xs font-extrabold tabular-nums text-[#00026E]">{quickChildren}</span>
                      <button type="button" onClick={() => setQuickChildren(Math.min(6, quickChildren + 1))} className="mti-btn-colorful h-7 w-7 rounded-lg border border-blue-200 bg-white hover:border-blue-500 font-bold text-[#00026E] cursor-pointer">+</button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="block text-xs font-extrabold text-[#00026E]">Infants</span>
                      <span className="block text-[10px] text-slate-500">Under 2 yrs · On lap (max {quickAdults})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setQuickInfants(Math.max(0, quickInfants - 1))} className="mti-btn-colorful h-7 w-7 rounded-lg border border-blue-200 bg-white hover:border-blue-500 font-bold text-[#00026E] cursor-pointer">-</button>
                      <span className="w-5 text-center text-xs font-extrabold tabular-nums text-[#00026E]">{quickInfants}</span>
                      <button type="button" onClick={() => setQuickInfants(Math.min(4, quickAdults, quickInfants + 1))} className="mti-btn-colorful h-7 w-7 rounded-lg border border-blue-200 bg-white hover:border-blue-500 font-bold text-[#00026E] cursor-pointer">+</button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-slate-100">
                    {(
                      [
                        ['ECO', 'Economy'],
                        ['PEC', 'Prem. Eco'],
                        ['BUS', 'Business'],
                        ['FST', 'First Class'],
                      ] as const
                    ).map(([code, label]) => {
                      const active = quickCabin === code;
                      return (
                        <button
                          key={code}
                          type="button"
                          data-selected={active ? 'true' : 'false'}
                          onClick={() => setQuickCabin(code)}
                          className={`mti-option-card py-2 px-2.5 rounded-xl text-left border cursor-pointer ${
                            active ? 'bg-[#00026E] text-white border-[#00026E]' : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          <span className="flex items-center justify-between text-xs font-extrabold">
                            <span>{code}</span>
                            {active && <Check className="mti-check-pop h-3 w-3 text-[#FCCD03]" />}
                          </span>
                          <span className={`block text-[10px] ${active ? 'text-blue-200' : 'text-slate-500'}`}>
                            {label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuickTravelerOpen(false)}
                    className="mti-btn-colorful mti-cta-sheen w-full rounded-xl bg-gradient-to-r from-[#FCCD03] via-amber-400 to-orange-400 py-2 text-xs font-extrabold text-[#00026E] cursor-pointer shadow-xs"
                  >
                    Done
                  </button>
              </FloatingPopover>
            </div>

            {quickTripType !== 'multicity' && (
              <div className="md:col-span-2 flex">
                <button
                  type="button"
                  onClick={() => {
                    const depMs = Date.parse(quickDate) || Date.now();
                    const retMs = Date.parse(quickReturnDate || '');
                    const safeReturn =
                      quickTripType === 'roundway'
                        ? !quickReturnDate || !retMs || retMs <= depMs
                          ? new Date(depMs + 4 * 86400000).toISOString().slice(0, 10)
                          : quickReturnDate
                        : '';
                    onReSearch({
                      ...searchParams,
                      tripType: quickTripType,
                      origin: quickOrigin,
                      destination: quickDest,
                      departureDate: quickDate,
                      returnDate: safeReturn,
                      adults: quickAdults,
                      children: quickChildren,
                      infants: Math.min(quickAdults, quickInfants),
                      cabinClass: quickCabin,
                      extraLegs: undefined,
                    });
                  }}
                  className="mti-cta-sheen mti-btn-colorful w-full rounded-xl bg-gradient-to-r from-[#FCCD03] via-amber-300 to-[#FCCD03] hover:from-amber-300 hover:to-[#FCCD03] px-4 py-2.5 text-xs sm:text-sm font-extrabold text-[#00026E] shadow-md cursor-pointer"
                >
                  Modify Search
                </button>
              </div>
            )}
          </div>

          {quickTripType === 'multicity' && (
            <div className="pt-2.5 border-t border-white/15 space-y-2.5">
              {quickExtraLegs.slice(0, maxExtraLegs).map((leg, lIdx) => {
                const prevDate = lIdx === 0 ? quickDate : quickExtraLegs[lIdx - 1].departureDate;
                return (
                  <div key={lIdx} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                    <div className="md:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5 relative">
                      <FlightLocationCombobox
                        value={leg.origin}
                        onChange={(code) => {
                          const next = [...quickExtraLegs];
                          next[lIdx] = { ...leg, origin: code };
                          setQuickExtraLegs(next);
                        }}
                        label={`Leg ${lIdx + 2} From`}
                        excludeCode={leg.destination}
                        variant="header"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = [...quickExtraLegs];
                          next[lIdx] = { ...leg, origin: leg.destination, destination: leg.origin };
                          setQuickExtraLegs(next);
                        }}
                        className="mti-swap-btn hidden sm:flex absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-6 w-6 rounded-full bg-[#FCCD03] text-[#00026E] shadow items-center justify-center z-10 cursor-pointer"
                        aria-label={`Swap Leg ${lIdx + 2}`}
                      >
                        <ArrowLeftRight className="h-3 w-3" />
                      </button>
                      <FlightLocationCombobox
                        value={leg.destination}
                        onChange={(code) => {
                          const next = [...quickExtraLegs];
                          next[lIdx] = { ...leg, destination: code };
                          setQuickExtraLegs(next);
                        }}
                        label={`Leg ${lIdx + 2} To`}
                        excludeCode={leg.origin}
                        variant="header"
                      />
                    </div>
                    <div className="md:col-span-4">
                      <TravelDatePicker
                        mode="single"
                        startDate={leg.departureDate}
                        minDate={prevDate}
                        onChangeSingle={(d) => {
                          const next = [...quickExtraLegs];
                          next[lIdx] = { ...leg, departureDate: d };
                          let rolling = d;
                          for (let j = lIdx + 1; j < next.length; j++) {
                            if (next[j].departureDate < rolling) {
                              rolling = addDaysIsoLocal(rolling, 3);
                              next[j] = { ...next[j], departureDate: rolling };
                            } else {
                              rolling = next[j].departureDate;
                            }
                          }
                          setQuickExtraLegs(next);
                        }}
                        startLabel={`Leg ${lIdx + 2} Date`}
                        variant="header"
                      />
                    </div>
                    <div className="md:col-span-3 flex items-center justify-between md:justify-start gap-2">
                      <span className="text-[11px] font-mono text-blue-200">
                        Leg {lIdx + 2}: {leg.origin} → {leg.destination}
                      </span>
                      {quickExtraLegs.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setQuickExtraLegs(quickExtraLegs.filter((_, i) => i !== lIdx))}
                          className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-500/80 text-white cursor-pointer"
                          aria-label={`Remove Leg ${lIdx + 2}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {lIdx === Math.min(quickExtraLegs.length, maxExtraLegs) - 1 && quickExtraLegs.length < maxExtraLegs && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextOrigin = leg.destination;
                            const nextDest =
                              nextOrigin === 'DAC'
                                ? 'DXB'
                                : nextOrigin === 'DXB'
                                  ? 'LHR'
                                  : nextOrigin === 'SIN'
                                    ? 'DAC'
                                    : 'SIN';
                            setQuickExtraLegs([
                              ...quickExtraLegs,
                              {
                                origin: nextOrigin,
                                destination: nextDest,
                                departureDate: addDaysIsoLocal(leg.departureDate, 3),
                              },
                            ]);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-white/15 hover:bg-white/25 px-2.5 py-1.5 text-[11px] font-bold text-[#FCCD03] cursor-pointer"
                        >
                          <Plus className="h-3 w-3" /> Add Leg
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Multi-City Modify Search Button Positioned Strictly Below All Selection Fields */}
              <div className="pt-2.5 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-2.5">
                <p className="text-[11px] text-blue-100 font-semibold tabular-nums">
                  Multi-City Selection ({1 + Math.min(quickExtraLegs.length, maxExtraLegs)} Legs):{' '}
                  {[quickOrigin, quickDest, ...quickExtraLegs.slice(0, maxExtraLegs).flatMap((l) => [l.origin, l.destination])]
                    .filter((c, i, arr) => i === 0 || c !== arr[i - 1])
                    .join(' → ')}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onReSearch({
                      ...searchParams,
                      tripType: 'multicity',
                      origin: quickOrigin,
                      destination: quickDest,
                      departureDate: quickDate,
                      returnDate: '',
                      adults: quickAdults,
                      children: quickChildren,
                      infants: Math.min(quickAdults, quickInfants),
                      cabinClass: quickCabin,
                      extraLegs: quickExtraLegs.slice(0, maxExtraLegs),
                    });
                  }}
                  className="mti-cta-sheen mti-btn-colorful w-full sm:w-auto rounded-xl bg-gradient-to-r from-[#FCCD03] via-amber-300 to-[#FCCD03] hover:from-amber-300 hover:to-[#FCCD03] px-8 py-2.5 text-xs sm:text-sm font-extrabold text-[#00026E] shadow-md cursor-pointer"
                >
                  Modify Search
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Hot Deals Quick Strip */}
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 mt-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {flightHotDeals.map((d) => (
            <div key={d.id} className="rounded-xl bg-white border border-slate-200 px-3.5 py-2.5 flex items-center gap-3 shadow-xs">
              <span className="h-8 w-8 rounded-lg bg-[#FCCD03]/30 text-[#00026E] flex items-center justify-center shrink-0">
                <Tag className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#00026E] truncate">{d.title}</p>
                <p className="text-[11px] font-mono text-slate-500">Code: {d.code}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Animated Flexible Dates & Lowest Fares Strip */}
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 mt-4">
        <div className="mti-flex-strip-stage rounded-2xl border border-slate-200/90 shadow-xs p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#00026E] to-blue-600 text-[#FCCD03] shadow-xs">
                <CalendarDays className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-xs font-extrabold text-[#00026E] tracking-tight">
                    Flexible Dates &amp; Lowest Fares
                  </p>
                  <span
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-extrabold ${activeCabinMeta.badgeClass}`}
                  >
                    {activeCabinMeta.label}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 truncate">
                  Tap any date to re-search {formatSearchRouteChain(searchParams)} with live animated fare comparison
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                aria-label="Previous flexible dates"
                onClick={() => {
                  const prevIso = addDaysIsoLocal(searchParams.departureDate, -3);
                  const nextParams = buildAdjustedDateParams(prevIso);
                  setQuickDate(nextParams.departureDate);
                  setQuickReturnDate(nextParams.returnDate);
                  onReSearch(nextParams);
                }}
                className="mti-flex-nav-prev inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-extrabold text-white cursor-pointer"
              >
                <ChevronLeft className="mti-flex-arrow-left h-3.5 w-3.5 shrink-0" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                aria-label="Next flexible dates"
                onClick={() => {
                  const nextIso = addDaysIsoLocal(searchParams.departureDate, 3);
                  const nextParams = buildAdjustedDateParams(nextIso);
                  setQuickDate(nextParams.departureDate);
                  setQuickReturnDate(nextParams.returnDate);
                  onReSearch(nextParams);
                }}
                className="mti-flex-nav-next inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-extrabold text-white cursor-pointer"
              >
                <span>Next</span>
                <ChevronRight className="mti-flex-arrow-right h-3.5 w-3.5 shrink-0" />
              </button>
              <button
                type="button"
                onClick={() => setExploreFaresModal('table')}
                className="mti-flex-explore-btn inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold text-white cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#FCCD03] shrink-0" />
                <span>Explore Fares</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {dateStrip.map((d, idx) => {
              const active = d.isSelected;
              const barColor = active
                ? 'bg-gradient-to-r from-[#FCCD03] via-amber-300 to-emerald-300'
                : d.tier === 'low'
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                  : d.tier === 'mid'
                    ? 'bg-gradient-to-r from-sky-500 to-blue-500'
                    : 'bg-gradient-to-r from-amber-400 to-orange-400';

              return (
                <motion.button
                  key={d.iso}
                  type="button"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28, delay: idx * 0.035, ease: 'easeOut' }}
                  whileHover={{ y: -3, transition: { duration: 0.16 } }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => {
                    const nextParams = buildAdjustedDateParams(d.iso);
                    setQuickDate(nextParams.departureDate);
                    setQuickReturnDate(nextParams.returnDate);
                    onReSearch(nextParams);
                  }}
                  className={`relative rounded-xl px-2.5 pt-2.5 pb-2 text-left border transition-all cursor-pointer overflow-hidden ${
                    active
                      ? 'border-[#00026E] text-white shadow-md'
                      : d.isCheapest
                        ? 'bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/60 text-slate-800 border-emerald-300 hover:border-emerald-500 hover:shadow-sm'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-[#00026E]/60 hover:bg-blue-50/40 hover:shadow-xs'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="mtiFlexDateActiveBg"
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      className="mti-flex-card-active absolute inset-0 rounded-xl"
                      aria-hidden="true"
                    />
                  )}
                  <div className="relative z-10 flex flex-col justify-between gap-1.5 min-h-[70px]">
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider ${
                          active ? 'text-[#FCCD03]' : d.isCheapest ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {d.weekdayShort}
                      </span>
                      {d.isCheapest ? (
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide mti-flex-lowest-pulse ${
                            active
                              ? 'bg-[#FCCD03] text-[#00026E]'
                              : 'bg-emerald-600 text-white'
                          }`}
                        >
                          Lowest
                        </span>
                      ) : active ? (
                        <span className="rounded-md px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide bg-white/15 text-white">
                          Selected
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-baseline gap-1">
                      <span className={`text-sm font-black tabular-nums leading-none ${active ? 'text-white' : 'text-[#00026E]'}`}>
                        {d.dayNum}
                      </span>
                      <span className={`text-[11px] font-bold leading-none ${active ? 'text-blue-100' : 'text-slate-500'}`}>
                        {d.monthShort}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-baseline justify-between gap-1">
                        <span
                          className={`text-[11px] font-extrabold tabular-nums truncate ${
                            active ? 'text-white' : d.isCheapest ? 'text-emerald-800' : 'text-slate-900'
                          }`}
                        >
                          {formatPrice(d.price)}
                        </span>
                      </div>
                      <div className={`h-1.5 w-full rounded-full overflow-hidden ${active ? 'bg-white/20' : 'bg-slate-200/80'}`}>
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.round(d.priceRatio * 100)}%` }}
                          transition={{ duration: 0.45, delay: 0.08 + idx * 0.04, ease: 'easeOut' }}
                          className={`h-full rounded-full ${barColor}`}
                        />
                      </div>
                    </div>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Live Flight Count, Direct/1-Stop/2-Stop & Carrier Seat Analysis Bar */}
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 mt-4">
        <div className="rounded-xl bg-white border border-slate-200 shadow-xs overflow-hidden">
          <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-[#00026E] text-[#FCCD03] flex items-center justify-center shrink-0 shadow-xs">
                {loading ? <InlineSpinner size="md" tone="gold" /> : <Plane className="h-5 w-5" />}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-extrabold text-[#00026E] tabular-nums">
                    {loading
                      ? 'Searching available flights...'
                      : `${filteredResults.length}${filteredResults.length !== cabinMatchedResults.length ? ` of ${cabinMatchedResults.length}` : ''} Flight${filteredResults.length === 1 ? '' : 's'} Found`}
                  </p>
                  <span
                    className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-extrabold ${activeCabinMeta.badgeClass}`}
                  >
                    {activeCabinMeta.label} Only
                  </span>
                </div>
                <p className="text-xs text-slate-600 tabular-nums">
                  {formatSearchRouteChain(searchParams)}
                  {' · '}
                  {searchParams.tripType === 'multicity'
                    ? `Multi-City (${1 + (searchParams.extraLegs?.length ?? 0)} Legs · ${searchParams.departureDate} to ${searchParams.extraLegs?.[searchParams.extraLegs.length - 1]?.departureDate || searchParams.departureDate})`
                    : searchParams.tripType === 'roundway'
                      ? `Round Way (${searchParams.departureDate} to ${searchParams.returnDate})`
                      : `One Way (${searchParams.departureDate})`}
                  {!loading && cabinMatchedResults.length > 0 && (
                    <>
                      {' · '}
                      <span className="font-semibold text-emerald-700">Direct: {filteredStopCounts.direct}</span>
                      {' · '}
                      <span className="font-semibold text-[#00026E]">1 Stop: {filteredStopCounts.oneStop}</span>
                      {' · '}
                      <span className="font-semibold text-amber-700">2+ Stops: {filteredStopCounts.twoPlus}</span>
                      {' · '}
                      {airlineEntries.length} Airlines
                      {' · '}
                      Lowest {formatPrice(lowestFare)}
                    </>
                  )}
                </p>
                {!loading && engineMeta && (
                  <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                    <span>Engine: {engineMeta.activeSlotLabel}</span>
                    {' · '}
                    <span>{engineMeta.gdsEngine}</span>
                    {engineMeta.failoverTriggered && (
                      <>
                        {' · '}
                        <span className="font-semibold text-amber-700">
                          Auto-failover active{engineMeta.failoverNote ? ` (${engineMeta.failoverNote})` : ''}
                        </span>
                      </>
                    )}
                  </p>
                )}
              </div>
            </div>

            {!loading && cabinMatchedResults.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-selected={showFilters ? 'true' : 'false'}
                  onClick={() => setShowFilters((s) => !s)}
                  className={`mti-option-card rounded-lg border px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-all ${
                    showFilters
                      ? 'border-[#00026E] bg-[#00026E] text-white shadow-xs'
                      : 'border-blue-300 bg-blue-50 text-[#00026E] hover:bg-blue-100 shadow-xs'
                  }`}
                >
                  {showFilters ? <PanelLeftClose className="h-3.5 w-3.5" /> : <PanelLeftOpen className="h-3.5 w-3.5" />}
                  <span>{showFilters ? 'Hide Filters' : 'Show Filters'}</span>
                  {activeFilterCount > 0 && (
                    <span
                      className={`inline-flex items-center justify-center min-w-[18px] h-[18px] rounded-full px-1 text-[10px] font-black tabular-nums ${
                        showFilters ? 'bg-[#FCCD03] text-[#00026E]' : 'bg-[#00026E] text-[#FCCD03]'
                      }`}
                    >
                      {activeFilterCount}
                    </span>
                  )}
                </button>

                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50/90 p-0.5 text-[11px] font-bold">
                  {(
                    [
                      ['all', `All (${cabinMatchedResults.length})`],
                      ['nonstop', `Direct (${stopCountsAll.direct})`],
                      ['1stop', `1 Stop (${stopCountsAll.oneStop})`],
                      ['2stop', `2+ Stops (${stopCountsAll.twoPlus})`],
                    ] as const
                  ).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      data-selected={stopsFilter === val ? 'true' : 'false'}
                      onClick={() => setStopsFilter(val)}
                      className={`mti-option-card px-2.5 py-1 rounded-md transition-colors cursor-pointer tabular-nums ${
                        stopsFilter === val
                          ? 'bg-[#00026E] text-white'
                          : 'text-slate-600 hover:text-[#00026E]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  data-selected={showSeatAnalysis ? 'true' : 'false'}
                  onClick={() => setShowSeatAnalysis((s) => !s)}
                  className={`mti-option-card rounded-lg border px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    showSeatAnalysis
                      ? 'border-[#00026E] bg-[#00026E] text-white'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#00026E]'
                  }`}
                >
                  <span>Seat &amp; Class Analysis</span>
                  {showSeatAnalysis ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>

                <button
                  type="button"
                  data-selected={showScheduleList ? 'true' : 'false'}
                  onClick={() => setShowScheduleList((s) => !s)}
                  className={`mti-option-card rounded-lg border px-3 py-1.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer ${
                    showScheduleList
                      ? 'border-[#00026E] bg-[#00026E] text-white'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-[#00026E]'
                  }`}
                >
                  <span>{showScheduleList ? 'Hide Flight List' : `All Flights List (${filteredResults.length})`}</span>
                  {showScheduleList ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>
              </div>
            )}
          </div>

          {/* Airline & Cabin Class Seat Availability Analysis */}
          {showSeatAnalysis && !loading && airlineAnalysis.length > 0 && (
            <div className="border-t border-slate-200 bg-[#F8FAFC] px-4 py-3.5 overflow-x-auto">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                <p className="text-xs font-extrabold text-[#00026E]">
                  Carrier Seat &amp; Stop Distribution ({formatSearchRouteChain(searchParams)})
                </p>
                <p className="text-[11px] text-slate-500">
                  Click any airline row to filter results by carrier
                </p>
              </div>
              <table className="w-full text-xs text-left">
                <thead className="text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 pr-3">Airline</th>
                    <th className="py-2 pr-3 text-center">Direct</th>
                    <th className="py-2 pr-3 text-center">1 Stop</th>
                    <th className="py-2 pr-3 text-center">2+ Stops</th>
                    <th className="py-2 pr-3 text-right">Economy (Y)</th>
                    <th className="py-2 pr-3 text-right">Prem. Eco (W)</th>
                    <th className="py-2 pr-3 text-right">Business (J)</th>
                    <th className="py-2 pr-3 text-right">First (F)</th>
                    <th className="py-2 pl-3 text-right">From</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80">
                  {airlineAnalysis.map((row) => {
                    const isPicked = selectedAirlines.includes(row.name);
                    return (
                      <tr
                        key={`seat_ana_${row.name}`}
                        onClick={() =>
                          setSelectedAirlines((prev) =>
                            prev.includes(row.name) ? prev.filter((x) => x !== row.name) : [...prev, row.name],
                          )
                        }
                        className={`cursor-pointer transition-colors ${
                          isPicked ? 'bg-blue-50/90' : 'hover:bg-white'
                        }`}
                      >
                        <td className="py-2 pr-3">
                          <div className="flex items-center gap-2.5">
                            <AirlineLogo code={row.code} name={row.name} size="sm" />
                            <div>
                              <span className="font-bold text-[#00026E] block">{row.name}</span>
                              <span className="text-[10px] text-slate-500 font-mono">
                                {row.code} · {row.flightsCount} {row.flightsCount === 1 ? 'flight' : 'flights'} · {row.totalSeats} total seats
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="py-2 pr-3 text-center font-bold text-emerald-700 tabular-nums">
                          {row.directCount}
                        </td>
                        <td className="py-2 pr-3 text-center font-bold text-[#00026E] tabular-nums">
                          {row.oneStopCount}
                        </td>
                        <td className="py-2 pr-3 text-center font-bold text-amber-700 tabular-nums">
                          {row.twoStopCount}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono font-semibold text-slate-800 tabular-nums">
                          {row.ecoSeats > 0 ? `${row.ecoSeats} seats` : '—'}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono font-semibold text-slate-800 tabular-nums">
                          {row.pecSeats > 0 ? `${row.pecSeats} seats` : '—'}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono font-semibold text-slate-800 tabular-nums">
                          {row.busSeats > 0 ? `${row.busSeats} seats` : '—'}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono font-semibold text-slate-800 tabular-nums">
                          {row.fstSeats > 0 ? `${row.fstSeats} seats` : '—'}
                        </td>
                        <td className="py-2 pl-3 text-right font-extrabold text-[#00026E] tabular-nums">
                          {formatPrice(row.lowestFare)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {showScheduleList && !loading && filteredResults.length > 0 && (
            <div className="border-t border-slate-200 bg-slate-50/70 px-4 py-3 overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-[11px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-2 pr-3">Airline &amp; Flight</th>
                    <th className="py-2 pr-3">
                      {searchParams.tripType === 'multicity' ? 'Multi-City Legs' : 'Outbound'}
                    </th>
                    {searchParams.tripType === 'roundway' && <th className="py-2 pr-3">Return</th>}
                    <th className="py-2 pr-3">Stops &amp; Transit Airport</th>
                    <th className="py-2 pr-3">Class &amp; Seats</th>
                    <th className="py-2 pr-3">Baggage</th>
                    <th className="py-2 pr-3 text-right">Fare</th>
                    <th className="py-2 pl-3 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80">
                  {filteredResults.map((flt) => {
                    const rowGds = getActiveGdsClass(flt);
                    const rowSortedGds = getSortedGdsClasses(flt);
                    const rowFlightNums =
                      flt.multiLegs && flt.multiLegs.length > 0
                        ? flt.multiLegs.map((lg) => lg.flightNumber).join(' / ')
                        : flt.flightNumber;
                    return (
                    <tr key={`list_${flt.id}`} className="hover:bg-white transition-colors">
                      <td className="py-2 pr-3">
                        <div className="flex items-center gap-2.5">
                          <AirlineLogo code={flt.airlineCode} name={flt.airline} size="sm" />
                          <div>
                            <span className="font-bold text-[#00026E]">{flt.airline}</span>
                            <span className="block font-mono text-[11px] text-slate-500">
                              {rowFlightNums} · {flt.aircraft}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-2 pr-3 font-mono tabular-nums text-slate-700">
                        {flt.multiLegs && flt.multiLegs.length > 0 ? (
                          <div className="space-y-0.5 text-[11px]">
                            {flt.multiLegs.map((lg, lIdx) => (
                              <div key={`tbl_leg_${flt.id}_${lIdx}`}>
                                <span className="font-bold text-[#00026E]">L{lIdx + 1}:</span>{' '}
                                {lg.origin} {lg.departureTime.split(' ').pop()} → {lg.destination} {lg.arrivalTime.split(' ').pop()} ({lg.flightNumber})
                              </div>
                            ))}
                          </div>
                        ) : (
                          `${flt.origin} ${flt.departureTime.split(' ').pop()} → ${flt.destination} ${flt.arrivalTime.split(' ').pop()}`
                        )}
                      </td>
                      {searchParams.tripType === 'roundway' && (
                        <td className="py-2 pr-3 font-mono tabular-nums text-slate-700">
                          {flt.returnLeg
                            ? `${flt.returnLeg.origin} ${flt.returnLeg.departureTime.split(' ').pop()} → ${flt.returnLeg.destination} ${flt.returnLeg.arrivalTime.split(' ').pop()} (${flt.returnLeg.flightNumber})`
                            : 'Return Paired'}
                        </td>
                      )}
                      <td className="py-2 pr-3">
                        <span className={`font-semibold block ${flt.stops === 0 ? 'text-emerald-700' : flt.stops === 1 ? 'text-[#00026E]' : 'text-amber-700'}`}>
                          {flt.stops === 0 ? 'Direct Non-Stop' : `${flt.stops} ${flt.stops === 1 ? 'Stop' : 'Stops'}`}
                        </span>
                        <span className="text-[10px] font-semibold text-[#00026E] block tabular-nums">
                          {formatFlightDistance(resolveFlightTotalDistanceKm(flt), true)}
                        </span>
                        {flt.stops > 0 && flt.transitSummary && (
                          <span className="text-[10px] text-slate-500 block max-w-[210px] truncate" title={flt.transitSummary}>
                            {flt.transitSummary}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 tabular-nums">
                        <span className="font-semibold text-slate-800 block">
                          {rowGds?.cabinName || flt.cabinName || flt.cabinClass} ({rowGds?.rbd || flt.bookingCode || 'L'})
                        </span>
                        <span className="text-[10px] text-emerald-700 font-bold block">
                          {rowGds?.seatsAvailable ?? flt.availableSeats ?? 9} seats left
                        </span>
                        {rowGds?.legBreakdown && rowGds.legBreakdown.length > 1 ? (
                          <span className="text-[10px] font-mono text-slate-500 block max-w-[230px] truncate" title={rowGds.legBreakdown.map((lb) => `${lb.legLabel}: ${lb.rbd}${lb.seatsAvailable}`).join(' · ')}>
                            {rowGds.legBreakdown.map((lb) => `${lb.legLabel}: ${lb.rbd}${lb.seatsAvailable}`).join(' · ')}
                          </span>
                        ) : rowSortedGds.length > 0 && (
                          <span className="text-[10px] font-mono text-slate-500 block max-w-[200px] truncate">
                            {rowSortedGds.slice(0, 6).map((g) => `${g.rbd}${g.seatsAvailable}`).join(' ')}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-[11px] text-slate-600 tabular-nums">
                        {rowGds?.checkedBaggage || flt.baggageSummary?.checked || '30kg'} · {rowGds?.carryOn || flt.baggageSummary?.carryOn || '7kg'}
                      </td>
                      <td className="py-2 pr-3 text-right font-extrabold text-[#00026E] tabular-nums">
                        {formatPrice(rowGds?.totalPrice ?? flt.basePrice, flt.currency)}
                      </td>
                      <td className="py-2 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setDrawerTab('itinerary');
                            setDrawerFlight(flt);
                          }}
                          className="font-bold text-blue-700 hover:underline cursor-pointer"
                        >
                          GDS / Details
                        </button>
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {dataSourceNote && !isLive && dataSourceNote.toLowerCase().includes('network error') && (
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 mt-3">
          <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2 text-xs text-rose-800 flex items-center gap-2">
            <Info className="h-4 w-4 shrink-0" />
            <span>{dataSourceNote}</span>
          </div>
        </div>
      )}

      {/* Main Content Grid */}
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 mt-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Sidebar Filters (Collapsible) */}
        <AnimatePresence initial={false}>
          {showFilters && (
            <motion.aside
              key="mti-flight-filters-sidebar"
              initial={{ opacity: 0, x: -16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              className="lg:col-span-3 space-y-4"
            >
              <div className="mti-fare-list-bg rounded-2xl border border-slate-200/90 p-4 space-y-5 shadow-xs">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3 gap-2">
                  <h3 className="text-sm font-extrabold text-[#00026E] flex items-center gap-1.5">
                    <SlidersHorizontal className="h-4 w-4" /> Filters
                    {activeFilterCount > 0 && (
                      <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] rounded-full bg-[#00026E] px-1 text-[10px] font-black text-[#FCCD03] tabular-nums">
                        {activeFilterCount}
                      </span>
                    )}
                  </h3>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setPriorityFilter('all');
                        setScopeFilter('all');
                        setSelectedAirlines([]);
                        setStopsFilter('all');
                        setTimeSlot('all');
                        setMaxPriceLimit(sliderMaxPrice);
                        if (agentPricingEligible) setShowAgentPrice(true);
                      }}
                      className="text-xs font-bold text-blue-700 hover:underline cursor-pointer"
                    >
                      Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowFilters(false)}
                      aria-label="Hide filters panel"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600 cursor-pointer transition-colors"
                    >
                      <PanelLeftClose className="h-3.5 w-3.5" />
                      <span>Hide</span>
                    </button>
                  </div>
                </div>

            {agentPricingEligible && (() => {
              const appliedPct = resolveEffectiveAgentDiscountPercent(
                settings.agentDiscountPercent ?? 6,
                userProfile?.agentCommissionPercent,
              );
              return (
                <div
                  className="mti-agent-prism-border"
                  data-active={showAgentPrice ? 'true' : 'false'}
                >
                  <div
                    data-active={showAgentPrice ? 'true' : 'false'}
                    className={`mti-agent-aurora p-3.5 space-y-3 transition-colors duration-300 ${
                      showAgentPrice
                        ? 'bg-gradient-to-br from-emerald-50/95 via-white to-cyan-50/90'
                        : 'bg-gradient-to-br from-slate-50 via-white to-slate-100/90'
                    }`}
                  >
                    <div className="relative z-10 flex items-center justify-between gap-2.5">
                      <div className="min-w-0 flex items-start gap-2.5">
                        <motion.span
                          animate={{
                            rotate: showAgentPrice ? [0, 12, -8, 0] : 0,
                            scale: showAgentPrice ? 1 : 0.94,
                          }}
                          transition={{
                            rotate: { duration: 3.4, repeat: showAgentPrice ? Infinity : 0, ease: 'easeInOut' },
                            scale: { type: 'spring', stiffness: 420, damping: 24 },
                          }}
                          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl shadow-xs transition-colors duration-300 ${
                            showAgentPrice
                              ? 'bg-gradient-to-br from-[#00026E] via-teal-600 to-emerald-500 text-[#FCCD03]'
                              : 'bg-slate-200 text-slate-500'
                          }`}
                        >
                          <Sparkles className="h-4 w-4" />
                        </motion.span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p
                              className={`text-[11px] font-extrabold tracking-tight truncate ${
                                showAgentPrice ? 'text-[#00026E]' : 'text-slate-700'
                              }`}
                            >
                              Agent Price View
                            </p>
                            <span
                              className={`inline-block h-2 w-2 rounded-full shrink-0 ${
                                showAgentPrice
                                  ? 'bg-emerald-500 mti-agent-beacon'
                                  : 'bg-slate-300'
                              }`}
                              aria-hidden="true"
                            />
                          </div>
                          <p
                            className={`text-[10px] font-bold tabular-nums truncate ${
                              showAgentPrice ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          >
                            {userProfile?.agencyName ? `${userProfile.agencyName} · ` : ''}
                            -{appliedPct}% off Base + Tax
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Tactile Sliding Orbital Toggle Button */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={showAgentPrice}
                      aria-label="Toggle Agent Price display"
                      onClick={() => setShowAgentPrice((prev) => !prev)}
                      className={`relative z-10 w-full h-10 rounded-full p-1 flex items-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#00026E] transition-all duration-300 ${
                        showAgentPrice
                          ? 'mti-agent-track-on border border-emerald-400/50 justify-end'
                          : 'bg-gradient-to-r from-slate-200 via-slate-300/80 to-slate-200 border border-slate-300 shadow-inner justify-start'
                      }`}
                    >
                      <span
                        className={`pointer-events-none absolute inset-y-0 flex items-center text-[10px] font-extrabold uppercase tracking-wider transition-all duration-200 ${
                          showAgentPrice
                            ? 'left-3.5 text-white drop-shadow-2xs'
                            : 'right-3.5 text-slate-700'
                        }`}
                      >
                        <AnimatePresence mode="wait" initial={false}>
                          <motion.span
                            key={showAgentPrice ? 'lbl-on' : 'lbl-off'}
                            initial={{ opacity: 0, y: showAgentPrice ? -5 : 5 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: showAgentPrice ? 5 : -5 }}
                            transition={{ duration: 0.16 }}
                            className="inline-flex items-center gap-1"
                          >
                            {showAgentPrice ? 'NET PRICE ON' : 'GROSS ONLY'}
                          </motion.span>
                        </AnimatePresence>
                      </span>

                      <motion.span
                        layout
                        transition={{ type: 'spring', stiffness: 520, damping: 30 }}
                        className={`relative z-10 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full shadow-md transition-colors duration-200 ${
                          showAgentPrice
                            ? 'bg-gradient-to-br from-[#FCCD03] via-amber-300 to-yellow-200 text-[#00026E] ring-2 ring-white/80'
                            : 'bg-white text-slate-500 ring-1 ring-slate-300'
                        }`}
                      >
                        <AnimatePresence mode="wait" initial={false}>
                          <motion.span
                            key={showAgentPrice ? 'eye-on' : 'eye-off'}
                            initial={{ scale: 0.55, rotate: -90, opacity: 0 }}
                            animate={{ scale: 1, rotate: 0, opacity: 1 }}
                            exit={{ scale: 0.55, rotate: 90, opacity: 0 }}
                            transition={{ duration: 0.18 }}
                            className="inline-flex items-center justify-center"
                          >
                            {showAgentPrice ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                          </motion.span>
                        </AnimatePresence>
                      </motion.span>
                    </button>

                    {/* Animated Mode Indicator Bar */}
                    <div className="relative z-10 space-y-1">
                      <div className="h-1.5 w-full rounded-full bg-slate-200/80 overflow-hidden">
                        <motion.div
                          initial={false}
                          animate={{
                            width: showAgentPrice ? '100%' : '36%',
                          }}
                          transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                          className={`h-full rounded-full ${
                            showAgentPrice
                              ? 'bg-gradient-to-r from-[#00026E] via-emerald-500 to-[#FCCD03] mti-agent-bar-shimmer'
                              : 'bg-slate-400'
                          }`}
                        />
                      </div>
                      <p
                        className={`text-[10px] leading-snug font-medium flex items-center justify-between gap-2 ${
                          showAgentPrice ? 'text-emerald-800' : 'text-slate-500'
                        }`}
                      >
                        <span>
                          {showAgentPrice
                            ? 'Showing B2B Net & Savings on every flight'
                            : 'Net fares hidden for client presentation'}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div>
              <p className="text-xs font-bold text-[#00026E] mb-2">Flight Scope</p>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['all', 'All'],
                    ['domestic', 'Domestic'],
                    ['international', 'Int\'l'],
                  ] as const
                ).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    data-selected={scopeFilter === val ? 'true' : 'false'}
                    onClick={() => setScopeFilter(val)}
                    className={`mti-option-card rounded-lg py-1.5 px-2 text-[11px] font-bold border cursor-pointer ${
                      scopeFilter === val
                        ? 'bg-[#00026E] text-white border-[#00026E]'
                        : 'bg-white/80 text-slate-600 border-slate-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-bold text-[#00026E] mb-2">Airlines</p>
              <div className="space-y-1.5">
                {airlineEntries.map((air) => {
                  const checked = selectedAirlines.includes(air.name);
                  return (
                    <label
                      key={air.name}
                      data-selected={checked ? 'true' : 'false'}
                      className={`mti-option-card flex items-center justify-between gap-2 text-xs text-slate-700 cursor-pointer rounded-lg border px-2 py-1.5 ${
                        checked ? 'border-[#00026E]/40 bg-blue-50/70' : 'border-transparent hover:border-slate-200 hover:bg-white/80'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedAirlines((prev) =>
                              prev.includes(air.name) ? prev.filter((x) => x !== air.name) : [...prev, air.name],
                            )
                          }
                          className="accent-[#00026E]"
                        />
                        <AirlineLogo code={air.code} name={air.name} size="sm" />
                        <span className="truncate font-medium">{air.name}</span>
                      </span>
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">{air.count}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-bold text-[#00026E] mb-2">Stops</p>
              <div className="space-y-1.5 text-xs">
                {[
                  ['all', 'All Flights', cabinMatchedResults.length],
                  ['nonstop', 'Direct / Non-Stop', stopCountsAll.direct],
                  ['1stop', '1 Stop', stopCountsAll.oneStop],
                  ['2stop', '2+ Stops', stopCountsAll.twoPlus],
                ].map(([val, lbl, cnt]) => {
                  const checked = stopsFilter === val;
                  return (
                    <label
                      key={String(val)}
                      data-selected={checked ? 'true' : 'false'}
                      className={`mti-option-card flex items-center justify-between gap-2 cursor-pointer rounded-lg border px-2 py-1.5 ${
                        checked ? 'border-[#00026E]/40 bg-blue-50/70' : 'border-transparent hover:border-slate-200 hover:bg-white/80'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="stopsFilter"
                          checked={checked}
                          onChange={() => setStopsFilter(val as typeof stopsFilter)}
                          className="accent-[#00026E]"
                        />
                        <span className="font-medium text-slate-700">{lbl}</span>
                      </span>
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums">{cnt}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="mti-field-box rounded-xl border border-slate-200 bg-white/80 px-3 py-2.5">
              <div className="flex items-center justify-between text-xs font-bold text-[#00026E] mb-1">
                <span>Max Price</span>
                <span className="tabular-nums">{formatPrice(maxPriceLimit)}</span>
              </div>
              <input
                type="range"
                min={30}
                max={sliderMaxPrice}
                step={10}
                value={Math.min(maxPriceLimit, sliderMaxPrice)}
                onChange={(e) => setMaxPriceLimit(Number(e.target.value))}
                className="w-full accent-[#00026E]"
              />
            </div>

            <div>
              <p className="text-xs font-bold text-[#00026E] mb-2">Departure Time</p>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  ['all', 'Any Time'],
                  ['morning', 'Before 12 PM'],
                  ['afternoon', '12 PM – 6 PM'],
                  ['evening', 'After 6 PM'],
                ].map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    data-selected={timeSlot === val ? 'true' : 'false'}
                    onClick={() => setTimeSlot(val as typeof timeSlot)}
                    className={`mti-option-card rounded-lg py-1.5 px-2 text-[11px] font-semibold border cursor-pointer ${
                      timeSlot === val
                        ? 'bg-[#00026E] text-white border-[#00026E]'
                        : 'bg-white/80 text-slate-600 border-slate-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
          </div>
            </motion.aside>
          )}
        </AnimatePresence>

        {/* Right Flight Cards Column */}
        <div className={`${showFilters ? 'lg:col-span-9' : 'lg:col-span-12'} space-y-4 transition-all duration-200`}>
          {/* Cheapest | Fastest Sort Bar */}
          <div className="rounded-2xl bg-[#00026E] text-white grid grid-cols-2 overflow-hidden shadow-sm border border-[#00026E]">
            <button
              type="button"
              data-selected={sortBy === 'cheapest' ? 'true' : 'false'}
              onClick={() => setSortBy('cheapest')}
              className={`relative py-3.5 px-4 text-left transition-colors cursor-pointer ${
                sortBy === 'cheapest' ? 'bg-white/12 text-white' : 'text-blue-100 hover:bg-white/6'
              }`}
            >
              {sortBy === 'cheapest' && (
                <motion.span
                  layoutId="mtiSortActiveBar"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-[#FCCD03] via-amber-300 to-[#FCCD03]"
                  aria-hidden="true"
                />
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                  <BadgePercent className={`h-4 w-4 ${sortBy === 'cheapest' ? 'text-[#FCCD03]' : 'text-blue-300'}`} />
                  Cheapest
                </span>
                {sortSummary && (
                  <span className={`text-xs font-black tabular-nums ${sortBy === 'cheapest' ? 'text-[#FCCD03]' : 'text-white'}`}>
                    {formatPrice(sortSummary.cheapestPrice)}
                  </span>
                )}
              </div>
              <span className="block text-[11px] text-blue-200 mt-0.5 tabular-nums">
                {sortSummary
                  ? `Lowest fare · ${formatDurationMinutes(sortSummary.cheapestDuration)}`
                  : 'Lowest available fares first'}
              </span>
            </button>

            <button
              type="button"
              data-selected={sortBy === 'fastest' ? 'true' : 'false'}
              onClick={() => setSortBy('fastest')}
              className={`relative py-3.5 px-4 text-left border-l border-white/10 transition-colors cursor-pointer ${
                sortBy === 'fastest' ? 'bg-white/12 text-white' : 'text-blue-100 hover:bg-white/6'
              }`}
            >
              {sortBy === 'fastest' && (
                <motion.span
                  layoutId="mtiSortActiveBar"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-x-0 bottom-0 h-1 bg-gradient-to-r from-[#FCCD03] via-emerald-300 to-[#FCCD03]"
                  aria-hidden="true"
                />
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                  <Zap className={`h-4 w-4 ${sortBy === 'fastest' ? 'text-[#FCCD03]' : 'text-blue-300'}`} />
                  Fastest
                </span>
                {sortSummary && (
                  <span className={`text-xs font-black tabular-nums ${sortBy === 'fastest' ? 'text-[#FCCD03]' : 'text-white'}`}>
                    {formatDurationMinutes(sortSummary.fastestDuration)}
                  </span>
                )}
              </div>
              <span className="block text-[11px] text-blue-200 mt-0.5 tabular-nums">
                {sortSummary
                  ? `Shortest trip · ${formatPrice(sortSummary.fastestPrice)}`
                  : 'Shortest flight duration first'}
              </span>
            </button>
          </div>

          {/* Local Carrier Priority, Regional Coverage & Animated Nearby Strip */}
          {(routeMeta || nearbyCountrySuggestions.length > 0) && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
              className="rounded-2xl border border-slate-200/90 bg-white p-3.5 sm:p-4 shadow-xs space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-[#00026E] to-sky-700 text-[#FCCD03] flex items-center justify-center shrink-0 shadow-xs">
                    <Compass className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs sm:text-[13px] font-extrabold text-[#00026E] truncate">
                      {routeMeta?.isDomestic
                        ? `${routeMeta.originCountry || routeMeta.originCountryCode} Domestic · Local Airlines First`
                        : `${routeMeta?.originCountry || routeMeta?.origin || searchParams.origin} → ${routeMeta?.destCountry || routeMeta?.destination || searchParams.destination}`}
                      {routeMeta?.regionLabel && (
                        <span className="font-semibold text-slate-400">{` · ${routeMeta.regionLabel}`}</span>
                      )}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      <span className="font-bold text-teal-700">{priorityTierCounts.direct} direct</span>
                      {' · '}
                      <span className="font-semibold text-emerald-700">{priorityTierCounts.home} home</span>
                      {' · '}
                      <span className="font-semibold text-sky-700">
                        {priorityTierCounts.nearby} {routeMeta?.isEuRoute ? 'EU / nearby' : 'nearby / regional'}
                        {priorityTierCounts.nearbyDirect > 0 ? ` (${priorityTierCounts.nearbyDirect} direct)` : ''}
                      </span>
                      {' · '}
                      <span className="font-semibold text-indigo-700">{priorityTierCounts.global} international</span>
                      {' · '}
                      <span className="font-bold text-slate-700">{priorityTierCounts.all} daily schedules</span>
                      {' · '}
                      <span className="font-medium text-slate-500">{sameDaySchedulesByAirline.size} airlines</span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPrioritizeHomeCarriers((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-bold border transition-all cursor-pointer ${
                    prioritizeHomeCarriers
                      ? 'bg-[#00026E] text-white border-[#00026E] shadow-xs'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{prioritizeHomeCarriers ? 'Direct & Local First: ON' : 'All Prices Mixed'}</span>
                </button>
              </div>

              {/* Animated Priority Tier Segmented Control */}
              <div
                role="tablist"
                aria-label="Filter flights by airline region priority"
                className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100/90 border border-slate-200/80"
              >
                {([
                  { key: 'all', label: 'All Flights', count: priorityTierCounts.all },
                  { key: 'home', label: 'Home Airlines', count: priorityTierCounts.home },
                  { key: 'nearby', label: routeMeta?.isEuRoute ? 'EU / Nearby' : 'Nearby / Regional', count: priorityTierCounts.nearby },
                  { key: 'global', label: 'International', count: priorityTierCounts.global },
                ] as const).map((tab) => {
                  const isActive = priorityFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setPriorityFilter(tab.key)}
                      className={`relative flex-1 min-w-[105px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        isActive ? 'text-[#00026E]' : 'text-slate-600 hover:text-[#00026E]'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="mtiPriorityTabBar"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-white shadow-xs border border-slate-200/80"
                        />
                      )}
                      <span className="relative z-10 inline-flex items-center justify-center gap-1.5">
                        <span>{tab.label}</span>
                        <span className={`tabular-nums text-[10px] font-extrabold ${isActive ? 'text-sky-700' : 'text-slate-400'}`}>
                          {tab.count}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {nearbyCountrySuggestions.length > 0 && (
                <div className="space-y-2 pt-1 border-t border-slate-100">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                      <Globe className="h-3.5 w-3.5 text-sky-600" />
                      {routeMeta?.isEuRoute
                        ? 'Nearby EU & European Countries · Low-Fare Flights'
                        : 'Nearby Countries · Low-Fare International Flights'}
                    </span>
                    <span className="text-[10px] font-medium text-slate-400">
                      From {searchParams.origin}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                    {nearbyCountrySuggestions.map((s, sIdx) => (
                      <motion.button
                        key={`${s.origin}_${s.destination}`}
                        type="button"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.22, delay: Math.min(sIdx * 0.03, 0.24), ease: 'easeOut' }}
                        whileHover={{ y: -2 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() =>
                          onReSearch({
                            ...searchParams,
                            origin: s.origin,
                            destination: s.destination,
                            tripType: 'oneway',
                            returnDate: '',
                          })
                        }
                        className="group text-left rounded-xl border border-slate-200/90 bg-slate-50/75 hover:bg-gradient-to-br hover:from-sky-50 hover:to-indigo-50/80 hover:border-sky-300 px-2.5 py-2 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-black text-[#00026E] group-hover:text-sky-800">
                            {s.destination}
                          </span>
                          <span className="text-[10px] font-bold text-slate-500">
                            {s.destinationCountryCode}
                          </span>
                        </div>
                        <p className="text-[11px] font-semibold text-slate-700 truncate mt-0.5">
                          {s.destinationCity}
                        </p>
                        <div className="flex items-center justify-between gap-1 mt-1">
                          <span className="text-[11px] font-black text-emerald-700 tabular-nums">
                            {formatPrice(s.lowestFare)}
                          </span>
                          <span className="text-[10px] text-slate-400 tabular-nums">
                            {formatDurationMinutes(s.durationMinutes)}
                          </span>
                        </div>
                      </motion.button>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* Duffel-Style Fare, Schedule & Rules Filter Bar */}
          <div className="mti-fare-list-bg rounded-2xl border border-slate-200/90 p-3.5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-8 w-8 rounded-lg bg-[#00026E] text-[#FCCD03] flex items-center justify-center shrink-0">
                  <Layers className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-[#00026E] truncate">
                    {results.some((r) => Boolean(r.duffelOfferId))
                      ? 'Duffel API v2 · Live Flight Offers, Schedules & Fare Rules'
                      : 'Flight Schedules, Itemized Fares & Rules'}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    Base fare + taxes itemized with baggage allowances, change &amp; refund penalties, and exact arrival day offsets
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowChannelGuide((s) => !s)}
                className="mti-option-card inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/90 hover:bg-slate-50 px-3 py-1.5 text-[11px] font-extrabold text-[#00026E] whitespace-nowrap cursor-pointer"
              >
                <Info className="h-3.5 w-3.5" />
                <span>{showChannelGuide ? 'Hide Rules Guide' : 'Fare Rules Guide'}</span>
                {showChannelGuide ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-slate-100/80 p-1 rounded-xl">
              {(
                [
                  { id: 'all', label: 'Cheapest First (All 3)', sub: 'Lowest auto-selected 1st', icon: Sparkles },
                  { id: 'ndc', label: 'NDC Direct Fare', sub: 'Zero GDS Fee · Lowest', icon: Zap },
                  { id: 'sabre', label: 'Sabre GDS Fare', sub: 'Red 360 · 24h Void', icon: Radio },
                  { id: 'gds', label: 'Global GDS Fare', sub: 'BSP Net · 12h Hold', icon: Globe },
                ] as const
              ).map((tab) => {
                const active = channelFilter === tab.id;
                const IconComp = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-selected={active ? 'true' : 'false'}
                    onClick={() => {
                      setChannelFilter(tab.id);
                      if (tab.id !== 'all') {
                        setSelectedChannelByFlight({});
                      }
                    }}
                    className={`mti-option-card relative rounded-lg px-3 py-2 text-left transition-colors cursor-pointer ${
                      active ? 'text-white' : 'text-slate-700 hover:text-[#00026E]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="mtiChannelTabIndicator"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-lg bg-[#00026E] shadow-xs"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-1.5 text-xs font-extrabold whitespace-nowrap">
                      <IconComp className={`h-3.5 w-3.5 shrink-0 ${active ? 'text-[#FCCD03]' : 'text-[#00026E]'}`} />
                      <span className="truncate">{tab.label}</span>
                    </span>
                    <span className={`relative z-10 block text-[10px] mt-0.5 truncate ${active ? 'text-blue-100' : 'text-slate-500'}`}>
                      {tab.sub}
                    </span>
                  </button>
                );
              })}
            </div>

            <AnimatePresence initial={false}>
              {showChannelGuide && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1"
                >
                  {results.some((r) => Boolean(r.duffelOfferId)) ? (
                    <>
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#00026E]">
                            <Luggage className="h-3.5 w-3.5 text-[#00026E]" />
                            Baggage &amp; Cabin
                          </span>
                          <span className="text-[10px] font-mono font-bold text-slate-600">Per Segment</span>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          Checked and carry-on allowances are read directly from each airline offer alongside Wi-Fi, seat power, pitch, and CO₂ estimates where published.
                        </p>
                      </div>
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-900">
                            <RefreshCw className="h-3.5 w-3.5 text-emerald-700" />
                            Refund &amp; Change Rules
                          </span>
                          <span className="text-[10px] font-mono font-bold text-emerald-800">Before Departure</span>
                        </div>
                        <p className="text-[11px] text-emerald-900/90 leading-relaxed">
                          Shows exact airline penalty fees, free changes/refunds, or non-refundable conditions directly from Duffel offer conditions plus official Conditions of Carriage.
                        </p>
                      </div>
                      <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#00026E]">
                            <Clock className="h-3.5 w-3.5 text-blue-700" />
                            Schedules &amp; Expiry
                          </span>
                          <span className="text-[10px] font-mono font-bold text-blue-800">Live Offer TTL</span>
                        </div>
                        <p className="text-[11px] text-slate-700 leading-relaxed">
                          Arrival times mark overnight legs with +1/+2 day offsets. Live fares include itemized base + taxes and an expiry countdown from the carrier.
                        </p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#00026E]">
                            <Radio className="h-3.5 w-3.5 text-[#00026E]" />
                            Sabre GDS Fare
                          </span>
                          <span className="text-[10px] font-mono font-bold text-slate-600">Red 360 · EDIFACT</span>
                        </div>
                        <p className="text-[11px] text-slate-600 leading-relaxed">
                          Published Global Distribution tariff plated in Sabre Red 360. Includes 24-hour GDS void safety, automated voluntary reissue (ATC), and multi-carrier interline plating.
                        </p>
                      </div>
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-900">
                            <Zap className="h-3.5 w-3.5 text-emerald-700" />
                            NDC Direct Fare
                          </span>
                          <span className="text-[10px] font-mono font-bold text-emerald-800">IATA NDC 21.3</span>
                        </div>
                        <p className="text-[11px] text-emerald-900/90 leading-relaxed">
                          Direct airline XML offer bypassing legacy GDS surcharges. Delivers lowest net dynamic prices, continuous fare buckets, and instant carrier OrderID seat/meal bundles.
                        </p>
                      </div>
                      <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#00026E]">
                            <Globe className="h-3.5 w-3.5 text-blue-700" />
                            Global GDS Fare
                          </span>
                          <span className="text-[10px] font-mono font-bold text-blue-800">BSP Net · Consolidator</span>
                        </div>
                        <p className="text-[11px] text-slate-700 leading-relaxed">
                          Negotiated consolidator &amp; interline net fare built for multi-city corridors and agency holds. Supports 12-hour PNR hold locks and manual desk endorsements.
                        </p>
                      </div>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {loading ? (
            <AviationLoader
              mode="flight"
              title="Searching live airlines & global GDS fares..."
              subtitle={`Checking ${formatSearchRouteChain(searchParams)} schedules, booking classes (RBD), and instant baggage rules.`}
            />
          ) : filteredResults.length === 0 ? (
            <div className="rounded-xl bg-white border border-slate-200 p-8 text-center">
              <p className="text-sm font-bold text-[#00026E]">No flights match your current filters.</p>
              <p className="text-xs text-slate-500 mt-1">Reset filters or try an adjacent date above.</p>
            </div>
          ) : (
            filteredResults.map((flight, flightIdx) => {
              const isDuffelOffer = Boolean(flight.duffelOfferId);
              const expanded = expandedFlightId === flight.id;
              const showAdvanced = Boolean(showAdvancedByFlight[flight.id]);
              const rawFares = flight.fareOptions ?? [];
              const matchingCabinFares = rawFares.filter(
                (t) => !t.cabinCode || normalizeCabinCode(t.cabinCode) === activeCabinCode,
              );
              const fares = [...(matchingCabinFares.length > 0 ? matchingCabinFares : rawFares)].sort(
                (a, b) => a.totalPrice - b.totalPrice,
              );
              const pickedTierId = selectedTierIdByFlight[flight.id];
              const activeTier = pickedTierId ? fares.find((t) => t.id === pickedTierId) : fares[0];
              const gdsClasses = getSortedGdsClasses(flight);
              const lowestGds = getLowestGdsClass(flight);
              const activeGds = getActiveGdsClass(flight);
              const channelFares = resolveFlightChannels(flight);
              const activeChannel = resolveActiveChannelForFlight(flight);

              const appliedAgentPct = agentPricingEligible
                ? resolveEffectiveAgentDiscountPercent(
                    settings.agentDiscountPercent ?? 6,
                    userProfile?.agentCommissionPercent,
                  )
                : 0;
              const cardGroupFare = calculateFlightGroupFare({
                unitTotalPrice: isDuffelOffer
                  ? (activeTier?.totalPrice ?? flight.basePrice)
                  : (pickedTierId && activeTier ? activeTier.totalPrice : resolveChannelScaledPrice(activeChannel, activeGds, flight.basePrice)),
                unitBaseFare: isDuffelOffer
                  ? activeTier?.baseFare
                  : (pickedTierId && activeTier ? activeTier.baseFare : activeGds?.baseFare),
                unitTaxFare: isDuffelOffer
                  ? (activeTier?.taxFare ?? flight.taxAmount)
                  : (pickedTierId && activeTier ? activeTier.taxFare : (activeGds?.taxFare ?? flight.taxAmount)),
                adults: searchParams.adults,
                children: searchParams.children,
                infants: searchParams.infants,
                isDuffelOffer,
                duffelTotalAmount: flight.duffelTotalAmount,
                duffelBaseAmount: flight.duffelBaseAmount,
                duffelTaxAmount: flight.duffelTaxAmount,
                useExactDuffelAggregate: !pickedTierId || activeTier?.id === fares[0]?.id,
                applyAgentDiscount: agentPricingEligible && appliedAgentPct > 0,
                agentDiscountPercent: appliedAgentPct,
              });
              const travelersCount = cardGroupFare.totalCount;
              const displayPrice = cardGroupFare.unitTotalPrice;
              const displayTax = cardGroupFare.unitTaxFare;
              const displayBase = cardGroupFare.unitBaseFare;
              const aggregateDisplayTotal = cardGroupFare.grossTotalAmount;
              const cardUnitAgentFare = calculateAgentFlightFare(
                displayPrice,
                settings.agentDiscountPercent ?? 6,
                userProfile?.agentCommissionPercent,
                displayBase,
                displayTax,
              );
              const paxBreakdownText = formatTravelerBreakdownLabel({
                adults: cardGroupFare.adultsCount,
                children: cardGroupFare.childrenCount,
                infants: cardGroupFare.infantsCount,
              });

              const displaySeats = activeTier?.seatsAvailable ?? activeChannel.seatsAvailable ?? (activeGds ? activeGds.seatsAvailable : (flight.availableSeats ?? 9));
              const displayRbd = activeTier?.rbd || (activeGds ? activeGds.rbd : activeChannel.rbd || flight.bookingCode || 'Y');
              const displayFareBrand = activeTier?.tierName || flight.fareBrandName || flight.cabinName || flight.cabinClass;
              const displayCabinName = activeTier?.cabinMarketingName || (activeGds ? activeGds.cabinName : activeChannel.cabinName || flight.cabinName || flight.cabinClass);
              const displayChecked = activeTier?.checkedBaggage || (activeGds ? activeGds.checkedBaggage : activeChannel.baggageAllowance || flight.baggageSummary?.checked || '1 Pc (23kg)');
              const displayCarryOn = activeTier?.carryOn || (activeGds ? activeGds.carryOn : activeChannel.carryOn || flight.baggageSummary?.carryOn || '1 Pc × 7kg');
              const displayRefundable = activeTier?.refundable ?? (activeGds ? activeGds.refundable : activeChannel.refundable ?? flight.refundable);
              const displayChangeable = activeTier?.changeable ?? (activeGds ? activeGds.changeable : activeChannel.changeable ?? flight.refundable);

              const refundInfo = formatRuleConditionBadge(
                'Refund',
                activeTier?.refundCondition ?? flight.refundCondition,
                displayRefundable,
                formatPrice,
                flight.currency,
              );
              const changeInfo = formatRuleConditionBadge(
                'Change',
                activeTier?.changeCondition ?? flight.changeCondition,
                displayChangeable,
                formatPrice,
                flight.currency,
              );
              const amenitiesList = formatAmenitiesList(activeTier?.amenities ?? flight.amenities);
              const expiryLabel = formatOfferExpiryLabel(activeTier?.offerExpiresAt ?? flight.duffelOfferExpiresAt);
              const carriageUrl = getSafeHttpsHref(activeTier?.conditionsOfCarriageUrl ?? flight.conditionsOfCarriageUrl);
              const emissionsKg = activeTier?.emissionsKg ?? flight.emissionsKg;

              const baseBookingFare: FlightFareOption =
                !isDuffelOffer && !pickedTierId
                  ? buildFareOptionFromChannel(activeChannel, activeGds, flight.basePrice)
                  : activeTier ?? buildFareOptionFromChannel(activeChannel, activeGds, flight.basePrice);
              const effectiveBookingFare: FlightFareOption = {
                ...baseBookingFare,
                baseFare: displayBase,
                taxFare: displayTax,
                totalPrice: displayPrice,
              };

              const savedId = `flight_${flight.id}`.replace(/[^a-zA-Z0-9_-]/g, '_');
              const isSaved = savedItems.some((s) => s.id === savedId);

              const outFirstSeg = flight.segments?.[0];
              const outLastSeg = flight.segments?.[flight.segments.length - 1];
              const outDayOffset = resolveDayOffset(flight.departureTime, flight.arrivalTime, flight.arrivalDayOffset);
              const outOperatingDiff = outFirstSeg?.operatingCarrierName;
              const isLowestActive = isDuffelOffer
                ? (fares.length <= 1 || activeTier?.id === fares[0]?.id)
                : Boolean(
                    (activeChannel.isLowest || activeChannel.channelKey === channelFares[0]?.channelKey) &&
                      (!lowestGds || !activeGds || activeGds.rbd === lowestGds.rbd),
                  );

              return (
                <motion.div
                  key={flight.id}
                  id={`mti-flight-${flight.id}`}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  whileHover={{ y: -2 }}
                  transition={{ duration: 0.22, delay: Math.min(flightIdx * 0.012, 0.22), ease: 'easeOut' }}
                  className="mti-card-interactive mti-flight-result-colorful rounded-2xl border border-slate-200/95 bg-white shadow-xs overflow-hidden scroll-mt-24"
                >
                  <div className="mti-colorful-top-ribbon" aria-hidden="true" />
                  {/* Main Duffel-Style Slice Schedule & Offer Pricing Row */}
                  <div className="relative z-10 p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-5 items-stretch">
                    {/* Left: Schedules, Stops, Terminals, Baggage & Rules */}
                    <div className="md:col-span-8 flex flex-col justify-between space-y-3.5">
                      {flight.multiLegs && flight.multiLegs.length > 0 ? (
                        flight.multiLegs.map((mLeg, mIdx) => {
                          const mDayOffset = resolveDayOffset(mLeg.departureTime, mLeg.arrivalTime, mLeg.arrivalDayOffset);
                          const mOpName = mLeg.segments?.[0]?.operatingCarrierName;
                          const mTechStops = mLeg.segments?.reduce((acc, s) => acc + (s.technicalStops?.length || 0), 0) || 0;
                          return (
                            <div
                              key={`${flight.id}_mleg_${mIdx}`}
                              className={`${mIdx > 0 ? 'pt-3.5 border-t border-dashed border-slate-200' : ''} space-y-1.5`}
                            >
                              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                                <div className="sm:col-span-5 flex items-center gap-3 min-w-0">
                                  <AirlineLogo
                                    code={mLeg.airlineCode}
                                    name={mLeg.airline}
                                    size="md"
                                    logoUrl={mIdx === 0 ? flight.airlineLogoUrl : undefined}
                                  />
                                  <div className="min-w-0">
                                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 tabular-nums whitespace-nowrap">
                                      {mLeg.legLabel || `Leg ${mIdx + 1}`} · {mLeg.departureTime.split(' ')[0]}
                                    </p>
                                    <p className="text-sm font-extrabold text-[#00026E] truncate">{mLeg.airline}</p>
                                    <p className="text-[11px] text-slate-500 truncate">
                                      {mLeg.flightNumber}
                                      {mLeg.aircraft ? ` · ${mLeg.aircraft}` : ''}
                                      {mOpName ? ` · Operated by ${mOpName}` : ''}
                                    </p>
                                  </div>
                                </div>

                                <div className="sm:col-span-7 grid grid-cols-3 items-center text-center gap-2">
                                  <div className="text-left sm:text-center">
                                    <p className="text-lg font-extrabold text-[#00026E] tabular-nums leading-tight">
                                      {mLeg.departureTime.split(' ').pop()}
                                    </p>
                                    <p className="text-xs font-bold text-slate-800">{mLeg.origin}</p>
                                    <p className="text-[10px] text-slate-500 truncate">
                                      {mLeg.originCity || mLeg.origin}
                                      {(mLeg.originTerminal || mLeg.segments?.[0]?.originTerminal)
                                        ? ` · ${mLeg.originTerminal || mLeg.segments?.[0]?.originTerminal}`
                                        : ''}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-[11px] font-semibold text-slate-600 tabular-nums">
                                      {formatDurationMinutes(mLeg.durationMinutes)}
                                    </p>
                                    <div className="flex items-center gap-1 my-1">
                                      <span className="h-1.5 w-1.5 rounded-full bg-slate-300 shrink-0" />
                                      <span className="flex-1 h-px bg-slate-300" />
                                      <Plane className="h-3 w-3 text-[#00026E] shrink-0" />
                                      <span className="flex-1 h-px bg-slate-300" />
                                      <span className="h-1.5 w-1.5 rounded-full bg-[#00026E] shrink-0" />
                                    </div>
                                    <p className={`text-[10px] font-bold ${mLeg.stops === 0 ? 'text-emerald-700' : 'text-slate-700'}`}>
                                      {mLeg.stops === 0
                                        ? mTechStops > 0
                                          ? `Direct (${mTechStops} tech stop)`
                                          : 'Non-stop'
                                        : `${mLeg.stops} ${mLeg.stops === 1 ? 'stop' : 'stops'}`}
                                    </p>
                                    <p className="text-[10px] text-slate-500 truncate tabular-nums">
                                      {mLeg.stops > 0 && mLeg.segments && mLeg.segments.length > 1
                                        ? `via ${mLeg.segments.slice(0, -1).map((s) => s.destination).join(', ')}`
                                        : formatFlightDistance(resolveLegDistanceKm(mLeg))}
                                    </p>
                                  </div>
                                  <div className="text-right sm:text-center">
                                    <p className="text-lg font-extrabold text-[#00026E] tabular-nums leading-tight">
                                      {mLeg.arrivalTime.split(' ').pop()}
                                      {mDayOffset > 0 && (
                                        <sup className="ml-0.5 text-[10px] font-extrabold text-amber-700">
                                          +{mDayOffset}
                                        </sup>
                                      )}
                                    </p>
                                    <p className="text-xs font-bold text-slate-800">{mLeg.destination}</p>
                                    <p className="text-[10px] text-slate-500 truncate">
                                      {mLeg.destinationCity || mLeg.destination}
                                      {(mLeg.destinationTerminal || mLeg.segments?.[mLeg.segments.length - 1]?.destinationTerminal)
                                        ? ` · ${mLeg.destinationTerminal || mLeg.segments?.[mLeg.segments.length - 1]?.destinationTerminal}`
                                        : ''}
                                    </p>
                                  </div>
                                </div>
                              </div>
                              {mLeg.stops > 0 && mLeg.transitSummary && (
                                <p className="text-[11px] text-slate-600 pl-0 sm:pl-15 tabular-nums">
                                  {mLeg.transitSummary}
                                </p>
                              )}
                            </div>
                          );
                        })
                      ) : (
                        <>
                          {/* Outbound / One-Way Slice */}
                          <div className="space-y-1.5">
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                              <div className="sm:col-span-5 flex items-center gap-3 min-w-0">
                                <AirlineLogo
                                  code={flight.airlineCode}
                                  name={flight.airline}
                                  size="md"
                                  logoUrl={flight.airlineLogoUrl}
                                />
                                <div className="min-w-0">
                                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 tabular-nums whitespace-nowrap">
                                    {flight.returnLeg ? 'Outbound' : 'Departure'} · {flight.departureTime.split(' ')[0]}
                                  </p>
                                  <p className="text-sm font-extrabold text-[#00026E] truncate">{flight.airline}</p>
                                  <p className="text-[11px] text-slate-500 truncate">
                                    {flight.flightNumber}
                                    {flight.aircraft ? ` · ${flight.aircraft}` : ''}
                                  </p>
                                  {outOperatingDiff && (
                                    <p className="text-[10px] text-slate-500 truncate">
                                      Operated by {outOperatingDiff}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="sm:col-span-7 grid grid-cols-3 items-center text-center gap-2">
                                <div className="text-left sm:text-center">
                                  <p className="text-lg sm:text-xl font-extrabold text-[#00026E] tabular-nums leading-tight">
                                    {flight.departureTime.split(' ').pop()}
                                  </p>
                                  <p className="text-xs font-bold text-slate-800">{flight.origin}</p>
                                  <p className="text-[10px] text-slate-500 truncate">
                                    {flight.originCity || flight.origin}
                                    {(flight.originTerminal || outFirstSeg?.originTerminal)
                                      ? ` · ${flight.originTerminal || outFirstSeg?.originTerminal}`
                                      : ''}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[11px] font-semibold text-slate-600 tabular-nums">
                                    {formatDurationMinutes(flight.durationMinutes)}
                                  </p>
                                  <div className="flex items-center gap-1 my-1">
                                    <span className="h-1.5 w-1.5 rounded-full bg-slate-300 shrink-0" />
                                    <span className="flex-1 h-px bg-slate-300" />
                                    <Plane className="h-3.5 w-3.5 text-[#00026E] shrink-0" />
                                    <span className="flex-1 h-px bg-slate-300" />
                                    <span className="h-1.5 w-1.5 rounded-full bg-[#00026E] shrink-0" />
                                  </div>
                                  <p className={`text-[10px] font-bold ${flight.stops === 0 ? 'text-emerald-700' : 'text-slate-700'}`}>
                                    {flight.stops === 0 ? 'Non-stop' : `${flight.stops} ${flight.stops === 1 ? 'stop' : 'stops'}`}
                                  </p>
                                  <p className="text-[10px] text-slate-500 truncate tabular-nums">
                                    {flight.stops > 0 && flight.segments && flight.segments.length > 1
                                      ? `via ${flight.segments.slice(0, -1).map((s) => `${s.destination}${s.layoverMinutesAfter ? ` (${formatDurationMinutes(s.layoverMinutesAfter)})` : ''}`).join(', ')}`
                                      : formatFlightDistance(resolveLegDistanceKm(flight))}
                                  </p>
                                </div>
                                <div className="text-right sm:text-center">
                                  <p className="text-lg sm:text-xl font-extrabold text-[#00026E] tabular-nums leading-tight">
                                    {flight.arrivalTime.split(' ').pop()}
                                    {outDayOffset > 0 && (
                                      <sup className="ml-0.5 text-[10px] font-extrabold text-amber-700" title={`Arrives +${outDayOffset} day${outDayOffset > 1 ? 's' : ''} later`}>
                                        +{outDayOffset}
                                      </sup>
                                    )}
                                  </p>
                                  <p className="text-xs font-bold text-slate-800">{flight.destination}</p>
                                  <p className="text-[10px] text-slate-500 truncate">
                                    {flight.destinationCity || flight.destination}
                                    {(flight.destinationTerminal || outLastSeg?.destinationTerminal)
                                      ? ` · ${flight.destinationTerminal || outLastSeg?.destinationTerminal}`
                                      : ''}
                                  </p>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Return Slice (Round Trip) */}
                          {flight.returnLeg && (() => {
                            const retDayOffset = resolveDayOffset(
                              flight.returnLeg.departureTime,
                              flight.returnLeg.arrivalTime,
                              flight.returnLeg.arrivalDayOffset,
                            );
                            const retOpName = flight.returnLeg.segments?.[0]?.operatingCarrierName;
                            return (
                              <div className="pt-3.5 border-t border-dashed border-slate-200 space-y-1.5">
                                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                                  <div className="sm:col-span-5 flex items-center gap-3 min-w-0">
                                    <AirlineLogo
                                      code={flight.returnLeg.airlineCode}
                                      name={flight.returnLeg.airline}
                                      size="md"
                                      logoUrl={flight.returnLeg.airlineCode === flight.airlineCode ? flight.airlineLogoUrl : undefined}
                                    />
                                    <div className="min-w-0">
                                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 tabular-nums whitespace-nowrap">
                                        Return · {flight.returnLeg.departureTime.split(' ')[0]}
                                      </p>
                                      <p className="text-sm font-extrabold text-[#00026E] truncate">
                                        {flight.returnLeg.airline}
                                      </p>
                                      <p className="text-[11px] text-slate-500 truncate">
                                        {flight.returnLeg.flightNumber}
                                        {flight.returnLeg.aircraft ? ` · ${flight.returnLeg.aircraft}` : ''}
                                      </p>
                                      {retOpName && (
                                        <p className="text-[10px] text-slate-500 truncate">
                                          Operated by {retOpName}
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  <div className="sm:col-span-7 grid grid-cols-3 items-center text-center gap-2">
                                    <div className="text-left sm:text-center">
                                      <p className="text-lg sm:text-xl font-extrabold text-[#00026E] tabular-nums leading-tight">
                                        {flight.returnLeg.departureTime.split(' ').pop()}
                                      </p>
                                      <p className="text-xs font-bold text-slate-800">{flight.returnLeg.origin}</p>
                                      <p className="text-[10px] text-slate-500 truncate">
                                        {flight.returnLeg.originCity || flight.returnLeg.origin}
                                        {(flight.returnLeg.originTerminal || flight.returnLeg.segments?.[0]?.originTerminal)
                                          ? ` · ${flight.returnLeg.originTerminal || flight.returnLeg.segments?.[0]?.originTerminal}`
                                          : ''}
                                      </p>
                                    </div>
                                    <div>
                                      <p className="text-[11px] font-semibold text-slate-600 tabular-nums">
                                        {formatDurationMinutes(flight.returnLeg.durationMinutes)}
                                      </p>
                                      <div className="flex items-center gap-1 my-1">
                                        <span className="h-1.5 w-1.5 rounded-full bg-slate-300 shrink-0" />
                                        <span className="flex-1 h-px bg-slate-300" />
                                        <Plane className="h-3.5 w-3.5 text-blue-700 rotate-180 shrink-0" />
                                        <span className="flex-1 h-px bg-slate-300" />
                                        <span className="h-1.5 w-1.5 rounded-full bg-blue-700 shrink-0" />
                                      </div>
                                      <p className={`text-[10px] font-bold ${flight.returnLeg.stops === 0 ? 'text-emerald-700' : 'text-slate-700'}`}>
                                        {flight.returnLeg.stops === 0 ? 'Non-stop' : `${flight.returnLeg.stops} ${flight.returnLeg.stops === 1 ? 'stop' : 'stops'}`}
                                      </p>
                                      <p className="text-[10px] text-slate-500 truncate tabular-nums">
                                        {flight.returnLeg.stops > 0 && flight.returnLeg.segments && flight.returnLeg.segments.length > 1
                                          ? `via ${flight.returnLeg.segments.slice(0, -1).map((s) => `${s.destination}${s.layoverMinutesAfter ? ` (${formatDurationMinutes(s.layoverMinutesAfter)})` : ''}`).join(', ')}`
                                          : formatFlightDistance(resolveLegDistanceKm(flight.returnLeg))}
                                      </p>
                                    </div>
                                    <div className="text-right sm:text-center">
                                      <p className="text-lg sm:text-xl font-extrabold text-[#00026E] tabular-nums leading-tight">
                                        {flight.returnLeg.arrivalTime.split(' ').pop()}
                                        {retDayOffset > 0 && (
                                          <sup className="ml-0.5 text-[10px] font-extrabold text-amber-700" title={`Arrives +${retDayOffset} day${retDayOffset > 1 ? 's' : ''} later`}>
                                            +{retDayOffset}
                                          </sup>
                                        )}
                                      </p>
                                      <p className="text-xs font-bold text-slate-800">{flight.returnLeg.destination}</p>
                                      <p className="text-[10px] text-slate-500 truncate">
                                        {flight.returnLeg.destinationCity || flight.returnLeg.destination}
                                        {(flight.returnLeg.destinationTerminal || flight.returnLeg.segments?.[flight.returnLeg.segments.length - 1]?.destinationTerminal)
                                          ? ` · ${flight.returnLeg.destinationTerminal || flight.returnLeg.segments?.[flight.returnLeg.segments.length - 1]?.destinationTerminal}`
                                          : ''}
                                      </p>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })()}
                        </>
                      )}

                      {/* Unboxed Duffel-Style Rules, Baggage, Amenities & Emissions Footer Line */}
                      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-slate-600 tabular-nums">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-800">
                          <Luggage className="h-3.5 w-3.5 text-[#00026E] shrink-0" />
                          {displayChecked}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Briefcase className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          {displayCarryOn}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className={`font-semibold ${refundInfo.toneClass}`}>
                          {refundInfo.text}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className={`font-semibold ${changeInfo.toneClass}`}>
                          {changeInfo.text}
                        </span>
                        {amenitiesList.length > 0 && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="inline-flex items-center gap-1 text-slate-600">
                              <Wifi className="h-3 w-3 text-slate-400 shrink-0" />
                              {amenitiesList.join(', ')}
                            </span>
                          </>
                        )}
                        {typeof emissionsKg === 'number' && emissionsKg > 0 && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">·</span>
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <Leaf className="h-3 w-3 shrink-0" />
                              {emissionsKg.toLocaleString()} kg CO₂
                            </span>
                          </>
                        )}
                        <span aria-hidden="true" className="text-slate-300">·</span>
                        <span className={`font-semibold ${displaySeats <= 3 ? 'text-rose-700' : 'text-slate-600'}`}>
                          {displaySeats >= 9 ? '9+ seats left' : `${displaySeats} left`}
                        </span>
                      </div>

                      {/* Subtle Duffel Fare Brand & Route Strip */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span>
                          <span className="font-semibold text-[#00026E]">{displayFareBrand}</span>
                          {' · '}
                          {displayCabinName} ({displayRbd})
                          {activeGds?.fareBasis || activeTier?.fareBasis ? ` · ${activeTier?.fareBasis || activeGds?.fareBasis}` : ''}
                          {' · '}
                          {resolveFlightScope(flight) === 'domestic' ? getDomesticScopeLabel(flight) : 'International'}
                          {flight.carrierPriority === 'home' && (
                            <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-sm bg-emerald-50 text-emerald-800 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-bold">
                              Home Airline
                            </span>
                          )}
                          {flight.carrierPriority === 'nearby' && (
                            <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-sm bg-sky-50 text-sky-800 border border-sky-200 px-1.5 py-0.5 text-[10px] font-bold">
                              Nearby · {flight.carrierCountryCode || flight.nearbyCountryLabel || 'Regional'}
                            </span>
                          )}
                        </span>
                        {carriageUrl && (
                          <a
                            href={carriageUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-blue-700 hover:underline font-medium"
                          >
                            <span>Conditions of carriage</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>

                      {(() => {
                        const siblingTimes = sameDaySchedulesByAirline.get((flight.airlineCode || '').toUpperCase()) ?? [];
                        if (siblingTimes.length <= 1 || flight.multiLegs?.length) return null;
                        return (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-100">
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 mr-0.5">
                              <Clock className="h-3 w-3 text-sky-600 shrink-0" />
                              {siblingTimes.length} schedules today:
                            </span>
                            {(() => {
                              const maxChips = 8;
                              let visibleSlots = siblingTimes.slice(0, maxChips);
                              if (!visibleSlots.some((s) => s.id === flight.id)) {
                                const currentSlot = siblingTimes.find((s) => s.id === flight.id);
                                if (currentSlot) {
                                  visibleSlots = [...siblingTimes.slice(0, maxChips - 1), currentSlot].sort(
                                    (a, b) => a.mins - b.mins,
                                  );
                                }
                              }
                              return visibleSlots;
                            })().map((slot) => {
                              const isCurrent = slot.id === flight.id;
                              return (
                                <button
                                  key={slot.id}
                                  type="button"
                                  onClick={() => {
                                    if (!isCurrent) {
                                      const el = document.getElementById(`mti-flight-${slot.id}`);
                                      if (el) {
                                        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                        setExpandedFlightId(slot.id);
                                      }
                                    }
                                  }}
                                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums border transition-all cursor-pointer ${
                                    isCurrent
                                      ? 'bg-[#00026E] text-[#FCCD03] border-[#00026E] shadow-xs'
                                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-sky-400 hover:bg-sky-50 hover:text-[#00026E]'
                                  }`}
                                  title={`${flight.airline} ${slot.flightNumber} · ${slot.time}`}
                                >
                                  {slot.time}
                                </button>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>

                    {/* Right: Duffel-Style Itemized Price Column & Actions */}
                    <div className="md:col-span-4 md:border-l md:border-slate-200/80 md:pl-5 flex flex-col justify-between space-y-3">
                      <div className="text-left md:text-right space-y-1">
                        <div className="flex items-center md:justify-end gap-2 flex-wrap text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          {isDuffelOffer && (
                            <span className={flight.duffelLiveMode ? 'text-emerald-700' : 'text-amber-700'}>
                              {flight.duffelLiveMode ? 'Live Offer' : 'Sandbox Offer'}
                            </span>
                          )}
                          {isDuffelOffer && <span aria-hidden="true" className="text-slate-300">·</span>}
                          <span>
                            {flight.multiLegs?.length
                              ? `Multi-City (${flight.multiLegs.length} legs)`
                              : flight.returnLeg
                                ? 'Round trip'
                                : 'One way'}
                          </span>
                          {isLowestActive && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="text-emerald-700">Lowest fare</span>
                            </>
                          )}
                        </div>

                        <AnimatePresence mode="wait">
                          <motion.div
                            key={`${flight.id}_${activeTier?.id || activeChannel.channelKey}_${displayRbd}_${displayPrice}`}
                            initial={{ opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={{ duration: 0.16 }}
                            className="text-2xl sm:text-[26px] font-extrabold text-[#00026E] tabular-nums tracking-tight leading-tight"
                          >
                            {formatPrice(displayPrice, flight.currency)}
                          </motion.div>
                        </AnimatePresence>

                        <p className="text-[11px] text-slate-600 tabular-nums">
                          Base {formatPrice(displayBase, flight.currency)} + Taxes {formatPrice(displayTax, flight.currency)}
                          <span className="text-slate-400"> / traveler</span>
                        </p>

                        {travelersCount > 1 && (
                          <div className="text-[11px] font-bold text-[#00026E] tabular-nums leading-snug">
                            <span className="block">{formatPrice(aggregateDisplayTotal, flight.currency)} total · {travelersCount} travelers</span>
                            <span className="block text-[10px] font-semibold text-blue-700 whitespace-nowrap">({paxBreakdownText})</span>
                          </div>
                        )}

                        {expiryLabel && (
                          <p className="inline-flex items-center md:justify-end gap-1 text-[10px] font-semibold text-amber-800 w-full tabular-nums">
                            <Clock className="h-3 w-3 shrink-0" />
                            <span>{expiryLabel}</span>
                          </p>
                        )}

                        {agentPricingEligible && showAgentPrice && (
                          <div className="mt-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-right space-y-0.5">
                            <div className="flex items-center justify-between gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-800">
                              <span>Agent Net</span>
                              <span className="tabular-nums">-{cardGroupFare.agentAppliedPercent}% on Base</span>
                            </div>
                            <div className="text-base font-black text-emerald-900 tabular-nums">
                              {formatPrice(cardUnitAgentFare.agentPriceUsd, flight.currency)}
                              {travelersCount > 1 && <span className="text-[10px] font-semibold text-emerald-700"> / pax</span>}
                            </div>
                            <div className="text-[10px] font-semibold text-emerald-700 tabular-nums">
                              Base {formatPrice(cardUnitAgentFare.agentBaseUsd, flight.currency)} + Tax {formatPrice(cardUnitAgentFare.agentTaxUsd, flight.currency)}
                            </div>
                            {travelersCount > 1 ? (
                              <div className="pt-0.5 border-t border-emerald-200/70 text-[10px] font-extrabold text-emerald-900 tabular-nums">
                                Total Booking: {formatPrice(cardGroupFare.totalAmount, flight.currency)} (Save {formatPrice(cardGroupFare.agentDiscountAmount, flight.currency)})
                              </div>
                            ) : (
                              <div className="text-[10px] font-semibold text-emerald-700 tabular-nums">
                                Save {formatPrice(cardUnitAgentFare.savingsUsd, flight.currency)}
                              </div>
                            )}
                          </div>
                        )}

                        <p className="inline-flex items-center md:justify-end gap-1 text-[10px] font-semibold text-amber-800 w-full tabular-nums">
                          <Award className="h-3 w-3" /> +{flight.loyaltyPoints ?? 120} MTI pts
                        </p>
                      </div>

                      <div className="space-y-2 pt-2 border-t border-slate-100">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              if (!firebaseUser) {
                                onOpenAuth();
                                return;
                              }
                              void toggleSavedItem({
                                id: savedId,
                                itemType: 'flight',
                                title: `${flight.airline} (${formatFlightRouteChain(flight)})`,
                                subtitle: `${displayFareBrand} · ${flight.multiLegs?.length ? flight.multiLegs.map((lg) => lg.flightNumber).join(' / ') : flight.flightNumber} · Class ${displayRbd} · ${flight.departureTime}`,
                                price: agentPricingEligible ? cardUnitAgentFare.agentPriceUsd : displayPrice,
                                currency: flight.currency,
                              });
                            }}
                            className={`mti-option-card p-2 rounded-lg border cursor-pointer shrink-0 ${
                              isSaved
                                ? 'bg-amber-50 border-amber-300 text-amber-700'
                                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                            }`}
                            aria-label="Save flight"
                          >
                            <Bookmark className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDrawerTab('itinerary');
                              setDrawerFlight(flight);
                            }}
                            className="mti-option-card flex-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-3 py-2 text-xs font-bold text-[#00026E] whitespace-nowrap cursor-pointer"
                          >
                            Flight Details
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => onSelectFare(flight, effectiveBookingFare)}
                          className="mti-cta-sheen w-full rounded-xl bg-[#00026E] hover:bg-[#05088f] px-3.5 py-2.5 text-xs font-extrabold text-white whitespace-nowrap shadow-xs cursor-pointer"
                        >
                          Select Offer ·{' '}
                          {formatPrice(
                            agentPricingEligible && showAgentPrice
                              ? cardGroupFare.totalAmount
                              : travelersCount > 1
                                ? aggregateDisplayTotal
                                : displayPrice,
                            flight.currency,
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpandedFlightId(expanded ? null : flight.id)}
                          className="mti-cta-sheen w-full rounded-xl bg-[#FCCD03] hover:bg-[#eec100] px-4 py-2 text-xs font-extrabold text-[#00026E] inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
                        >
                          <span>
                            {expanded
                              ? 'Hide Fares & Rules'
                              : `Compare Fares${fares.length > 1 ? ` (${fares.length})` : ''}`}
                          </span>
                          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Expandable Duffel-Style Fare Brands, Rules & Optional GDS Comparison */}
                  <AnimatePresence initial={false}>
                  {expanded && (fares.length > 0 || channelFares.length > 0 || gdsClasses.length > 0) && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.2, ease: 'easeOut' }}
                      className="mti-fare-list-bg border-t border-slate-200 p-4 sm:p-5 space-y-5 bg-slate-50/75"
                    >
                      {/* Primary Fare Brands & Conditions Comparison Grid */}
                      {fares.length > 0 && (
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                            <div>
                              <h4 className="text-xs font-extrabold text-[#00026E]">
                                Fare Options &amp; Conditions ({fares.length} {fares.length === 1 ? 'fare' : 'fares'} · lowest first)
                              </h4>
                              <p className="text-[11px] text-slate-500">
                                {isDuffelOffer
                                  ? 'Live Duffel API v2 fare brands with exact baggage counts, refund & change penalties, and itemized taxes'
                                  : 'Compare baggage allowances, refund & change rules, and itemized base + tax breakdown'}
                              </p>
                            </div>
                            {carriageUrl && (
                              <a
                                href={carriageUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 hover:underline"
                              >
                                <span>Carrier Conditions of Carriage</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>

                          <div className={`grid grid-cols-1 sm:grid-cols-2 ${fares.length >= 3 ? 'xl:grid-cols-3' : 'lg:grid-cols-2'} gap-3`}>
                            {fares.map((fare, idx) => {
                              const isPickedFare = activeTier?.id === fare.id;
                              const fareRefund = formatRuleConditionBadge(
                                'Refund',
                                fare.refundCondition ?? flight.refundCondition,
                                fare.refundable,
                                formatPrice,
                                flight.currency,
                              );
                              const fareChange = formatRuleConditionBadge(
                                'Change',
                                fare.changeCondition ?? flight.changeCondition,
                                fare.changeable,
                                formatPrice,
                                flight.currency,
                              );
                              const fareAmenities = formatAmenitiesList(fare.amenities ?? flight.amenities);
                              const seatsRemaining = fare.seatsAvailable ?? flight.availableSeats ?? 9;
                              const tierGroupFare = calculateFlightGroupFare({
                                unitTotalPrice: fare.totalPrice,
                                unitBaseFare: fare.baseFare,
                                unitTaxFare: fare.taxFare,
                                adults: searchParams.adults,
                                children: searchParams.children,
                                infants: searchParams.infants,
                                isDuffelOffer,
                                duffelTotalAmount: flight.duffelTotalAmount,
                                duffelBaseAmount: flight.duffelBaseAmount,
                                duffelTaxAmount: flight.duffelTaxAmount,
                                useExactDuffelAggregate: idx === 0,
                                applyAgentDiscount: agentPricingEligible && appliedAgentPct > 0,
                                agentDiscountPercent: appliedAgentPct,
                              });
                              const fareTotalAll = tierGroupFare.grossTotalAmount;
                              const tierUnitAgent = calculateAgentFlightFare(
                                tierGroupFare.unitTotalPrice,
                                settings.agentDiscountPercent ?? 6,
                                userProfile?.agentCommissionPercent,
                                tierGroupFare.unitBaseFare,
                                tierGroupFare.unitTaxFare,
                              );
                              return (
                                <div
                                  key={fare.id}
                                  data-selected={isPickedFare ? 'true' : 'false'}
                                  className={`mti-option-card rounded-xl bg-white p-4 flex flex-col justify-between transition-all ${
                                    isPickedFare
                                      ? 'border-2 border-[#00026E] shadow-sm'
                                      : 'border border-slate-200 hover:border-[#00026E]/45'
                                  }`}
                                >
                                  <div className="space-y-3">
                                    <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                                      <div className="min-w-0">
                                        <p className="text-sm font-extrabold text-[#00026E] truncate">
                                          {fare.tierName}
                                        </p>
                                        <p className="text-[10px] font-mono text-slate-500 mt-0.5 truncate">
                                          {fare.cabinMarketingName || displayCabinName}
                                          {fare.rbd ? ` · ${fare.rbd}` : ''}
                                          {fare.fareBasis ? ` · ${fare.fareBasis}` : ''}
                                        </p>
                                      </div>
                                      <span className={`text-[10px] font-bold whitespace-nowrap tabular-nums ${idx === 0 ? 'text-emerald-700' : seatsRemaining <= 3 ? 'text-rose-700' : 'text-slate-500'}`}>
                                        {idx === 0 ? 'Lowest' : seatsRemaining >= 9 ? '9+ left' : `${seatsRemaining} left`}
                                      </span>
                                    </div>

                                    <div className="space-y-1.5 text-[11px] text-slate-700">
                                      <p className="flex items-center gap-2">
                                        <Luggage className="h-3.5 w-3.5 text-[#00026E] shrink-0" />
                                        <span>Checked: <strong>{fare.checkedBaggage}</strong></span>
                                      </p>
                                      <p className="flex items-center gap-2">
                                        <Briefcase className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                        <span>Carry-on: {fare.carryOn}</span>
                                      </p>
                                      <p className={`flex items-center gap-2 font-semibold ${fareRefund.toneClass}`}>
                                        <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                                        <span>{fareRefund.text}</span>
                                      </p>
                                      <p className={`flex items-center gap-2 font-semibold ${fareChange.toneClass}`}>
                                        <RefreshCw className="h-3.5 w-3.5 shrink-0" />
                                        <span>{fareChange.text}</span>
                                      </p>
                                      {fareAmenities.length > 0 && (
                                        <p className="flex items-center gap-2 text-slate-600">
                                          <PlugZap className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                                          <span>{fareAmenities.join(' · ')}</span>
                                        </p>
                                      )}
                                      {typeof fare.emissionsKg === 'number' && fare.emissionsKg > 0 && (
                                        <p className="flex items-center gap-2 text-emerald-700">
                                          <Leaf className="h-3.5 w-3.5 shrink-0" />
                                          <span>{fare.emissionsKg.toLocaleString()} kg CO₂</span>
                                        </p>
                                      )}
                                    </div>
                                  </div>

                                  <div className="mt-4 pt-3 border-t border-slate-100 space-y-2">
                                    <div className="flex items-end justify-between gap-2">
                                      <div>
                                        <p className="text-lg font-extrabold text-[#00026E] tabular-nums leading-tight">
                                          {formatPrice(fare.totalPrice, flight.currency)}
                                        </p>
                                        <p className="text-[10px] text-slate-500 tabular-nums">
                                          Base {formatPrice(fare.baseFare, flight.currency)} + Tax {formatPrice(fare.taxFare, flight.currency)}
                                        </p>
                                        {travelersCount > 1 && (
                                          <p className="text-[10px] font-bold text-slate-700 tabular-nums">
                                            {formatPrice(fareTotalAll, flight.currency)} total · {travelersCount} ({paxBreakdownText})
                                          </p>
                                        )}
                                        {agentPricingEligible && showAgentPrice && (
                                          <p className="text-[10px] font-extrabold text-emerald-700 tabular-nums mt-0.5">
                                            Agent Net: {formatPrice(travelersCount > 1 ? tierGroupFare.totalAmount : tierUnitAgent.agentPriceUsd, flight.currency)} (-{tierGroupFare.agentAppliedPercent}% base)
                                          </p>
                                        )}
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => setFareDetailModal({ flight, fare, tab: 'policies' })}
                                        className="text-[11px] font-bold text-blue-700 hover:underline cursor-pointer whitespace-nowrap"
                                      >
                                        Full Rules
                                      </button>
                                    </div>
                                    <div className="grid grid-cols-2 gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedTierIdByFlight((prev) => ({ ...prev, [flight.id]: fare.id }));
                                          if (fare.rbd) {
                                            setSelectedGdsByFlight((prev) => ({ ...prev, [flight.id]: fare.rbd! }));
                                          }
                                        }}
                                        className={`rounded-lg border py-1.5 text-[11px] font-bold cursor-pointer transition-colors ${
                                          isPickedFare
                                            ? 'border-[#00026E] bg-blue-50 text-[#00026E]'
                                            : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                                        }`}
                                      >
                                        {isPickedFare ? 'Selected' : 'Preview'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onSelectFare(flight, fare)}
                                        className="rounded-lg bg-[#00026E] hover:bg-[#05088f] py-1.5 text-[11px] font-extrabold text-white cursor-pointer transition-colors"
                                      >
                                        Book Fare
                                      </button>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Optional Channels & RBD Tariff Table (shown only for non-Duffel catalog flights on toggle) */}
                      {!isDuffelOffer && (channelFares.length > 0 || (showGdsMatrix && gdsClasses.length > 0)) && (
                        <div className="pt-3 border-t border-slate-200 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-slate-600">
                              Advanced Channels &amp; Booking Classes ({gdsClasses.length} RBDs)
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setShowAdvancedByFlight((prev) => ({ ...prev, [flight.id]: !prev[flight.id] }))
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-[#00026E] cursor-pointer"
                            >
                              <span>{showAdvanced ? 'Hide Channels & RBDs' : 'Show Channels & RBDs'}</span>
                              {showAdvanced ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                            </button>
                          </div>

                          {showAdvanced && (
                            <div className="space-y-4">
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                                {channelFares.map((ch) => {
                                  const isPickedChannel = activeChannel.channelKey === ch.channelKey;
                                  const scaledTotal = resolveChannelScaledPrice(ch, activeGds, flight.basePrice);
                                  return (
                                    <div
                                      key={`${flight.id}_exp_ch_${ch.channelKey}`}
                                      className={`rounded-xl bg-white p-3.5 flex flex-col justify-between ${
                                        isPickedChannel ? 'border-2 border-[#00026E]' : 'border border-slate-200'
                                      }`}
                                    >
                                      <div className="space-y-1.5 text-[11px] text-slate-600">
                                        <div className="flex items-center justify-between gap-2">
                                          <p className="font-extrabold text-[#00026E]">{ch.channelLabel}</p>
                                          <span className="font-bold text-[#00026E] tabular-nums">
                                            {formatPrice(scaledTotal, flight.currency)}
                                          </span>
                                        </div>
                                        <p className="text-[10px] font-mono text-slate-500">{ch.protocol} · {ch.fareBasis}</p>
                                        <p>{ch.refundRule} · {ch.reissueRule}</p>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedChannelByFlight((prev) => ({ ...prev, [flight.id]: ch.channelKey }));
                                          setSelectedTierIdByFlight((prev) => {
                                            if (!prev[flight.id]) return prev;
                                            const next = { ...prev };
                                            delete next[flight.id];
                                            return next;
                                          });
                                        }}
                                        className={`mt-2.5 w-full rounded-lg py-1.5 text-[11px] font-bold cursor-pointer ${
                                          isPickedChannel
                                            ? 'bg-[#00026E] text-white'
                                            : 'border border-slate-200 text-slate-700 hover:bg-slate-50'
                                        }`}
                                      >
                                        {isPickedChannel ? 'Active Channel' : `Use ${ch.shortLabel}`}
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>

                              {gdsClasses.length > 0 && (
                                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                                  <table className="w-full text-xs text-left">
                                    <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                                      <tr>
                                        <th className="py-2 px-3">RBD</th>
                                        <th className="py-2 px-3">Cabin</th>
                                        <th className="py-2 px-3">Fare Basis</th>
                                        <th className="py-2 px-3">Seats</th>
                                        <th className="py-2 px-3">Baggage</th>
                                        <th className="py-2 px-3">Rules</th>
                                        <th className="py-2 px-3 text-right">Total</th>
                                        <th className="py-2 px-3 text-right">Action</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100 tabular-nums">
                                      {gdsClasses.map((gds) => (
                                        <tr key={`exp_gds_${flight.id}_${gds.rbd}`} className={activeGds?.rbd === gds.rbd ? 'bg-blue-50/70' : 'hover:bg-slate-50/70'}>
                                          <td className="py-2 px-3 font-mono font-extrabold text-[#00026E]">{gds.rbd}</td>
                                          <td className="py-2 px-3 font-semibold text-slate-800">{gds.cabinName}</td>
                                          <td className="py-2 px-3 font-mono text-[11px] text-slate-500">{gds.fareBasis}</td>
                                          <td className={`py-2 px-3 font-bold ${gds.seatsAvailable <= 3 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                            {gds.seatStatusText}
                                          </td>
                                          <td className="py-2 px-3 text-[11px] text-slate-600">{gds.checkedBaggage}</td>
                                          <td className="py-2 px-3 text-[11px] text-slate-600">
                                            {gds.refundable ? 'Refundable' : 'Non-Ref'} · {gds.changeable ? 'Changeable' : 'Fixed'}
                                          </td>
                                          <td className="py-2 px-3 text-right font-extrabold text-[#00026E]">
                                            {formatPrice(gds.totalPrice, flight.currency)}
                                          </td>
                                          <td className="py-2 px-3 text-right">
                                            <button
                                              type="button"
                                              onClick={() => onSelectFare(flight, buildFareOptionFromGds(gds, activeChannel, flight.basePrice))}
                                              className="rounded-md bg-[#FCCD03] hover:bg-[#eec100] px-2.5 py-1 text-[11px] font-extrabold text-[#00026E] cursor-pointer"
                                            >
                                              Book {gds.rbd}
                                            </button>
                                          </td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </motion.div>
                  )}
                  </AnimatePresence>
                </motion.div>
              );
            })
          )}
        </div>
      </div>

      {/* Upgraded Aviation Boarding-Pass Style Flight Details Slide-Over Drawer (Viewport Portal Fixed) */}
      {drawerFlight && typeof document !== 'undefined' && createPortal((() => {
        const isDrawerDuffel = Boolean(drawerFlight.duffelOfferId);
        const activeDrawerGds = getActiveGdsClass(drawerFlight);
        const drawerChannel = resolveActiveChannelForFlight(drawerFlight);
        const drawerGdsList = getSortedGdsClasses(drawerFlight);
        const drawerChannels = resolveFlightChannels(drawerFlight);
        const sortedDrawerTiers = [...(drawerFlight.fareOptions ?? [])].sort((a, b) => a.totalPrice - b.totalPrice);
        const pickedTierId = selectedTierIdByFlight[drawerFlight.id];
        const activeDrawerTier = pickedTierId
          ? sortedDrawerTiers.find((t) => t.id === pickedTierId)
          : isDrawerDuffel
            ? sortedDrawerTiers[0]
            : undefined;
        const effectiveDrawerFare: FlightFareOption =
          activeDrawerTier ?? buildFareOptionFromChannel(drawerChannel, activeDrawerGds, drawerFlight.basePrice);

        const drawerRbd = effectiveDrawerFare.rbd || activeDrawerGds?.rbd || drawerFlight.bookingCode || 'Y';
        const drawerCabin =
          activeDrawerTier?.tierName ||
          activeDrawerGds?.cabinName ||
          drawerFlight.cabinName ||
          drawerFlight.cabinClass;
        const drawerSeats = effectiveDrawerFare.seatsAvailable ?? activeDrawerGds?.seatsAvailable ?? drawerFlight.availableSeats ?? 9;
        const drawerAgentPct = agentPricingEligible
          ? resolveEffectiveAgentDiscountPercent(
              settings.agentDiscountPercent ?? 6,
              userProfile?.agentCommissionPercent,
            )
          : 0;
        const drawerGroupFare = calculateFlightGroupFare({
          unitTotalPrice: effectiveDrawerFare.totalPrice,
          unitBaseFare: effectiveDrawerFare.baseFare,
          unitTaxFare: effectiveDrawerFare.taxFare,
          adults: searchParams.adults,
          children: searchParams.children,
          infants: searchParams.infants,
          isDuffelOffer: isDrawerDuffel,
          duffelTotalAmount: drawerFlight.duffelTotalAmount,
          duffelBaseAmount: drawerFlight.duffelBaseAmount,
          duffelTaxAmount: drawerFlight.duffelTaxAmount,
          useExactDuffelAggregate: !pickedTierId || activeDrawerTier?.id === sortedDrawerTiers[0]?.id,
          applyAgentDiscount: agentPricingEligible && drawerAgentPct > 0,
          agentDiscountPercent: drawerAgentPct,
        });
        const drawerPrice = drawerGroupFare.unitTotalPrice;
        const drawerTravelerCount = drawerGroupFare.totalCount;
        const drawerTotalPrice = drawerGroupFare.grossTotalAmount;
        const drawerPaxBreakdown = formatTravelerBreakdownLabel({
          adults: drawerGroupFare.adultsCount,
          children: drawerGroupFare.childrenCount,
          infants: drawerGroupFare.infantsCount,
        });

        return (
        <div
          className="fixed inset-0 h-[100dvh] z-[80] flex justify-end overflow-hidden bg-slate-950/60 backdrop-blur-[3px]"
          onClick={() => setDrawerFlight(null)}
        >
          <motion.div
            initial={{ opacity: 0, x: 28 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="w-full max-w-2xl bg-white h-full max-h-[100dvh] min-h-0 flex flex-col overflow-hidden shadow-2xl border-l border-blue-200/80"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mti-colorful-top-ribbon shrink-0" aria-hidden="true" />
            {/* Colorful Animated Navy Aviation Header */}
            <div className="mti-drawer-header-colorful text-white px-5 sm:px-6 py-4 sm:py-5 shrink-0">
              <div className="relative z-10">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <AirlineLogo code={drawerFlight.airlineCode} name={drawerFlight.airline} size="xl" logoUrl={drawerFlight.airlineLogoUrl} />
                    <div className="min-w-0">
                      <p className="text-[11px] uppercase tracking-wider font-extrabold text-[#FCCD03] truncate">
                        {drawerFlight.multiLegs && drawerFlight.multiLegs.length > 0
                          ? `Multi-City Itinerary (${drawerFlight.multiLegs.length} Legs)`
                          : drawerFlight.returnLeg
                            ? 'Round Trip Itinerary'
                            : 'One-Way Itinerary'} · {drawerCabin} · Class {drawerRbd}
                      </p>
                      <h3 className="text-base sm:text-lg font-extrabold tracking-tight mt-0.5 truncate">
                        {formatFlightRouteChain(drawerFlight)}
                      </h3>
                      <p className="text-xs text-blue-100 mt-0.5 tabular-nums truncate">
                        {drawerFlight.airline} · {drawerFlight.multiLegs?.length ? drawerFlight.multiLegs.map((lg) => lg.flightNumber).join(' / ') : drawerFlight.flightNumber} · {drawerFlight.aircraft} · {drawerSeats} Seats Left
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerFlight(null)}
                    className="p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white transition-colors shrink-0 cursor-pointer"
                    aria-label="Close flight details"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Drawer Navigation Tabs */}
                <div className="flex flex-wrap gap-1.5 mt-4 pt-3 border-t border-white/15">
                  {(
                    [
                      ['itinerary', 'Itinerary & Schedules'],
                      ['seats', drawerFlight.duffelOfferId ? 'Cabin & Availability' : 'Seats & Classes'],
                      ['baggage', 'Baggage & Fares'],
                      ['breakdown', 'Fare Rules & Price'],
                    ] as const
                  ).map(([tabKey, tabLabel]) => {
                    const activeTab = drawerTab === tabKey;
                    return (
                      <button
                        key={tabKey}
                        type="button"
                        onClick={() => setDrawerTab(tabKey)}
                        className={`relative px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                          activeTab
                            ? 'bg-gradient-to-r from-[#FCCD03] to-amber-300 text-[#00026E] shadow-sm'
                            : 'bg-white/10 text-blue-100 hover:bg-white/20'
                        }`}
                      >
                        {tabLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-5 text-xs text-slate-700 bg-gradient-to-br from-slate-50 via-blue-50/40 to-amber-50/35">
              {drawerTab === 'itinerary' && (
                <>
                  {/* Interactive Option Selector Card inside Flight Details */}
                  <div className="mti-profile-card-colorful rounded-2xl border border-blue-200/90 p-4 space-y-4 shadow-xs">
                    <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 pb-2.5">
                      <div>
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#00026E] flex items-center gap-1.5">
                          <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                          Customize Booking Option &amp; Fare
                        </span>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          {isDrawerDuffel
                            ? 'Live Duffel airline offer — base fare, taxes, baggage allowances, and refund/change rules below.'
                            : 'Select channel, booking class, or baggage tier below — live price updates in the bottom booking bar.'}
                        </p>
                      </div>
                      <span className="rounded-lg bg-[#00026E] text-[#FCCD03] px-2.5 py-1 text-[10px] font-extrabold tabular-nums">
                        Active: {formatPrice(drawerPrice, drawerFlight.currency)}
                      </span>
                    </div>

                    {/* 1. Distribution Channel Switcher (hidden for live Duffel offers to preserve exact carrier offer totals) */}
                    {!isDrawerDuffel && (
                      <div className="relative z-10 space-y-1.5">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block">
                          1. Distribution Channel
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {drawerChannels.map((ch) => {
                            const isPicked = !activeDrawerTier && drawerChannel.channelKey === ch.channelKey;
                            const chPrice = resolveChannelScaledPrice(ch, activeDrawerGds, drawerFlight.basePrice);
                            return (
                              <motion.button
                                key={`drw_opt_ch_${ch.channelKey}`}
                                type="button"
                                whileTap={{ scale: 0.98 }}
                                data-selected={isPicked ? 'true' : 'false'}
                                onClick={() => {
                                  setSelectedChannelByFlight((prev) => ({
                                    ...prev,
                                    [drawerFlight.id]: ch.channelKey,
                                  }));
                                  setSelectedTierIdByFlight((prev) => {
                                    if (!prev[drawerFlight.id]) return prev;
                                    const next = { ...prev };
                                    delete next[drawerFlight.id];
                                    return next;
                                  });
                                }}
                                className={`mti-option-card rounded-xl border p-2.5 text-left cursor-pointer transition-all ${
                                  isPicked
                                    ? 'border-[#00026E] bg-gradient-to-br from-blue-50 to-amber-50/70 ring-2 ring-[#00026E]/20 shadow-xs'
                                    : 'border-slate-200 bg-white/90 hover:border-blue-400'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1">
                                  <span className="text-[11px] font-extrabold text-[#00026E] truncate">
                                    {ch.channelLabel}
                                  </span>
                                  {isPicked && <CheckCircle2 className="h-3.5 w-3.5 text-[#00026E] shrink-0" />}
                                </div>
                                <p className="text-sm font-extrabold text-[#00026E] tabular-nums mt-0.5">
                                  {formatPrice(chPrice, drawerFlight.currency)}
                                </p>
                                <p className="text-[10px] text-slate-500 truncate">
                                  {ch.protocol} · {ch.baggageAllowance}
                                </p>
                              </motion.button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* 2. GDS Booking Class (RBD) Switcher */}
                    {!isDrawerDuffel && drawerGdsList.length > 0 && (
                      <div className="relative z-10 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                            2. GDS Booking Class (RBD · {drawerSeats} Seats Left)
                          </span>
                          <button
                            type="button"
                            onClick={() => setDrawerTab('seats')}
                            className="text-[11px] font-bold text-blue-700 hover:underline cursor-pointer"
                          >
                            Compare All {drawerGdsList.length} Classes →
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {drawerGdsList.map((gds, gIdx) => {
                            const picked = !activeDrawerTier && activeDrawerGds?.rbd === gds.rbd;
                            const scaledGdsPrice = resolveChannelScaledPrice(drawerChannel, gds, drawerFlight.basePrice);
                            return (
                              <motion.button
                                key={`drw_itn_${gds.rbd}`}
                                type="button"
                                whileTap={{ scale: 0.96 }}
                                data-selected={picked ? 'true' : 'false'}
                                onClick={() => {
                                  setSelectedGdsByFlight((prev) => ({ ...prev, [drawerFlight.id]: gds.rbd }));
                                  setSelectedTierIdByFlight((prev) => {
                                    if (!prev[drawerFlight.id]) return prev;
                                    const next = { ...prev };
                                    delete next[drawerFlight.id];
                                    return next;
                                  });
                                }}
                                className={`mti-option-card rounded-lg border px-2.5 py-1.5 text-[11px] font-mono font-bold tabular-nums cursor-pointer ${
                                  picked
                                    ? 'border-[#00026E] bg-gradient-to-r from-[#00026E] to-blue-700 text-white shadow-xs'
                                    : gIdx === 0
                                      ? 'border-emerald-300 bg-emerald-50/80 text-emerald-900 hover:border-emerald-500'
                                      : 'border-slate-200 bg-white text-slate-700 hover:border-[#00026E]/50'
                                }`}
                              >
                                {gds.rbd}{gds.seatsAvailable} · {formatPrice(scaledGdsPrice, drawerFlight.currency)}
                              </motion.button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* 3. Fare Package & Baggage Tier Switcher */}
                    {sortedDrawerTiers.length > 0 && (
                      <div className="relative z-10 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                            {isDrawerDuffel ? 'Live Airline Fare Packages' : '3. Fare Packages & Flexibility Tiers'}
                          </span>
                          {!isDrawerDuffel && activeDrawerTier && (
                            <button
                              type="button"
                              onClick={() =>
                                setSelectedTierIdByFlight((prev) => {
                                  const next = { ...prev };
                                  delete next[drawerFlight.id];
                                  return next;
                                })
                              }
                              className="text-[10px] font-bold text-blue-700 hover:underline cursor-pointer"
                            >
                              Reset to Channel/RBD Fare
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {sortedDrawerTiers.map((tier, tIdx) => {
                            const isPickedTier = activeDrawerTier?.id === tier.id;
                            return (
                              <motion.button
                                key={`drw_tier_${tier.id}`}
                                type="button"
                                whileTap={{ scale: 0.985 }}
                                data-selected={isPickedTier ? 'true' : 'false'}
                                onClick={() => {
                                  setSelectedTierIdByFlight((prev) => ({
                                    ...prev,
                                    [drawerFlight.id]: tier.id,
                                  }));
                                  if (tier.rbd) {
                                    setSelectedGdsByFlight((prev) => ({
                                      ...prev,
                                      [drawerFlight.id]: tier.rbd!,
                                    }));
                                  }
                                }}
                                className={`mti-option-card rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                                  isPickedTier
                                    ? 'border-2 border-[#00026E] bg-gradient-to-br from-blue-50 via-cyan-50/70 to-amber-50/70 shadow-xs'
                                    : 'border-slate-200 bg-white/95 hover:border-blue-300'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-extrabold text-[#00026E] truncate">
                                    {tier.tierName}
                                    {tIdx === 0 && (
                                      <span className="ml-1.5 text-[9px] font-extrabold uppercase text-emerald-700">
                                        Lowest
                                      </span>
                                    )}
                                  </span>
                                  <span className="text-xs font-extrabold text-[#00026E] tabular-nums shrink-0">
                                    {formatPrice(tier.totalPrice, drawerFlight.currency)}
                                  </span>
                                </div>
                                <p className="text-[10px] text-slate-600 mt-1 truncate">
                                  {tier.checkedBaggage} · {tier.carryOn} · {tier.refundable ? 'Refundable' : 'Non-Ref'}
                                </p>
                              </motion.button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                  {(drawerFlight.multiLegs && drawerFlight.multiLegs.length > 0
                    ? drawerFlight.multiLegs.map((leg, lIdx) => {
                        const legGds = activeDrawerGds?.legBreakdown?.[lIdx];
                        const legRbd = legGds?.rbd ?? drawerRbd;
                        const legCabin = legGds?.cabinName ?? leg.cabinName ?? drawerCabin;
                        const legFareBasis = legGds?.fareBasis ?? leg.fareBasis;
                        const legSeats = legGds?.seatsAvailable ?? drawerSeats;
                        const legChecked = legGds?.checkedBaggage ?? leg.checkedBaggage ?? activeDrawerGds?.checkedBaggage ?? drawerFlight.baggageSummary?.checked ?? '30kg';
                        const legSegments =
                          leg.segments && leg.segments.length > 0
                            ? leg.segments
                            : [
                                {
                                  flightNumber: leg.flightNumber,
                                  airline: leg.airline,
                                  airlineCode: leg.airlineCode,
                                  aircraft: leg.aircraft,
                                  cabinClass: legCabin,
                                  bookingCode: legRbd,
                                  origin: leg.origin,
                                  originCity: leg.originCity,
                                  originAirport: leg.originAirport,
                                  originTerminal: leg.originTerminal,
                                  originTerminalRoad: leg.originTerminalRoad,
                                  destination: leg.destination,
                                  destinationCity: leg.destinationCity,
                                  destinationAirport: leg.destinationAirport,
                                  destinationTerminal: leg.destinationTerminal,
                                  destinationTerminalRoad: leg.destinationTerminalRoad,
                                  departureTime: leg.departureTime,
                                  arrivalTime: leg.arrivalTime,
                                  durationMinutes: leg.durationMinutes,
                                  distanceKm: resolveLegDistanceKm(leg),
                                  baggageCarryOn: legGds?.carryOn ?? leg.carryOn ?? drawerFlight.baggageSummary?.carryOn,
                                  baggageChecked: legChecked,
                                  seatsLeft: legSeats,
                                },
                              ];
                        return {
                          legTitle: `${leg.legLabel || `Leg ${lIdx + 1}`}: ${leg.origin} → ${leg.destination}`,
                          isReturn: false,
                          stops: leg.stops,
                          distanceKm: resolveLegDistanceKm({ ...leg, segments: legSegments }),
                          transitSummary: leg.transitSummary,
                          legRbd,
                          legCabin,
                          legFareBasis,
                          legSeats,
                          legChecked,
                          legTotalPrice: legGds?.legTotalPrice ?? leg.legFare,
                          segments: legSegments,
                        };
                      })
                    : [
                        {
                          legTitle: `Outbound (${drawerFlight.origin} → ${drawerFlight.destination})`,
                          isReturn: false,
                          stops: drawerFlight.stops,
                          distanceKm: resolveLegDistanceKm(drawerFlight),
                          transitSummary: drawerFlight.transitSummary,
                          legRbd: activeDrawerGds?.legBreakdown?.[0]?.rbd ?? drawerRbd,
                          legCabin: activeDrawerGds?.legBreakdown?.[0]?.cabinName ?? drawerCabin,
                          legFareBasis: activeDrawerGds?.legBreakdown?.[0]?.fareBasis ?? activeDrawerGds?.fareBasis,
                          legSeats: activeDrawerGds?.legBreakdown?.[0]?.seatsAvailable ?? drawerSeats,
                          legChecked: activeDrawerGds?.legBreakdown?.[0]?.checkedBaggage ?? activeDrawerGds?.checkedBaggage ?? drawerFlight.baggageSummary?.checked ?? '30kg',
                          legTotalPrice: drawerFlight.returnLeg
                            ? activeDrawerGds?.legBreakdown?.[0]?.legTotalPrice
                            : drawerPrice,
                          segments:
                            drawerFlight.segments && drawerFlight.segments.length > 0
                              ? drawerFlight.segments
                              : [
                                  {
                                    flightNumber: drawerFlight.flightNumber,
                                    airline: drawerFlight.airline,
                                    airlineCode: drawerFlight.airlineCode,
                                    aircraft: drawerFlight.aircraft,
                                    cabinClass: activeDrawerGds?.legBreakdown?.[0]?.cabinName ?? drawerCabin,
                                    bookingCode: activeDrawerGds?.legBreakdown?.[0]?.rbd ?? drawerRbd,
                                    origin: drawerFlight.origin,
                                    originCity: drawerFlight.originCity,
                                    originAirport: drawerFlight.originAirport,
                                    originTerminal: drawerFlight.originTerminal,
                                    originTerminalRoad: drawerFlight.originTerminalRoad,
                                    destination: drawerFlight.destination,
                                    destinationCity: drawerFlight.destinationCity,
                                    destinationAirport: drawerFlight.destinationAirport,
                                    destinationTerminal: drawerFlight.destinationTerminal,
                                    destinationTerminalRoad: drawerFlight.destinationTerminalRoad,
                                    departureTime: drawerFlight.departureTime,
                                    arrivalTime: drawerFlight.arrivalTime,
                                    durationMinutes: drawerFlight.durationMinutes,
                                    distanceKm: resolveLegDistanceKm(drawerFlight),
                                    baggageCarryOn: activeDrawerGds?.carryOn ?? drawerFlight.baggageSummary?.carryOn,
                                    baggageChecked: activeDrawerGds?.checkedBaggage ?? drawerFlight.baggageSummary?.checked,
                                    seatsLeft: activeDrawerGds?.legBreakdown?.[0]?.seatsAvailable ?? drawerSeats,
                                  },
                                ],
                        },
                        ...(drawerFlight.returnLeg
                          ? [
                              {
                                legTitle: `Return (${drawerFlight.returnLeg.origin} → ${drawerFlight.returnLeg.destination})`,
                                isReturn: true,
                                stops: drawerFlight.returnLeg.stops,
                                distanceKm: resolveLegDistanceKm(drawerFlight.returnLeg),
                                transitSummary: drawerFlight.returnLeg.transitSummary,
                                legRbd: activeDrawerGds?.legBreakdown?.[1]?.rbd ?? drawerRbd,
                                legCabin: activeDrawerGds?.legBreakdown?.[1]?.cabinName ?? drawerCabin,
                                legFareBasis: activeDrawerGds?.legBreakdown?.[1]?.fareBasis ?? activeDrawerGds?.fareBasis,
                                legSeats: activeDrawerGds?.legBreakdown?.[1]?.seatsAvailable ?? drawerSeats,
                                legChecked: activeDrawerGds?.legBreakdown?.[1]?.checkedBaggage ?? activeDrawerGds?.checkedBaggage ?? drawerFlight.baggageSummary?.checked ?? '30kg',
                                legTotalPrice: activeDrawerGds?.legBreakdown?.[1]?.legTotalPrice,
                                segments:
                                  drawerFlight.returnLeg.segments && drawerFlight.returnLeg.segments.length > 0
                                    ? drawerFlight.returnLeg.segments
                                    : [
                                        {
                                          flightNumber: drawerFlight.returnLeg.flightNumber,
                                          airline: drawerFlight.returnLeg.airline,
                                          airlineCode: drawerFlight.returnLeg.airlineCode,
                                          aircraft: drawerFlight.returnLeg.aircraft,
                                          cabinClass: activeDrawerGds?.legBreakdown?.[1]?.cabinName ?? drawerCabin,
                                          bookingCode: activeDrawerGds?.legBreakdown?.[1]?.rbd ?? drawerRbd,
                                          origin: drawerFlight.returnLeg.origin,
                                          originCity: drawerFlight.returnLeg.originCity,
                                          originAirport: drawerFlight.returnLeg.originAirport,
                                          originTerminal: drawerFlight.returnLeg.originTerminal,
                                          originTerminalRoad: drawerFlight.returnLeg.originTerminalRoad,
                                          destination: drawerFlight.returnLeg.destination,
                                          destinationCity: drawerFlight.returnLeg.destinationCity,
                                          destinationAirport: drawerFlight.returnLeg.destinationAirport,
                                          destinationTerminal: drawerFlight.returnLeg.destinationTerminal,
                                          destinationTerminalRoad: drawerFlight.returnLeg.destinationTerminalRoad,
                                          departureTime: drawerFlight.returnLeg.departureTime,
                                          arrivalTime: drawerFlight.returnLeg.arrivalTime,
                                          durationMinutes: drawerFlight.returnLeg.durationMinutes,
                                          distanceKm: resolveLegDistanceKm(drawerFlight.returnLeg),
                                          baggageCarryOn: activeDrawerGds?.carryOn ?? drawerFlight.baggageSummary?.carryOn,
                                          baggageChecked: activeDrawerGds?.checkedBaggage ?? drawerFlight.baggageSummary?.checked,
                                          seatsLeft: activeDrawerGds?.legBreakdown?.[1]?.seatsAvailable ?? drawerSeats,
                                        },
                                      ],
                              },
                            ]
                          : []),
                      ]
                  ).map((group) => (
                    <div key={group.legTitle} className="mti-fare-list-bg rounded-xl border border-slate-200 p-4 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                        <div>
                          <p className={`font-extrabold ${group.isReturn ? 'text-blue-800' : 'text-[#00026E]'}`}>
                            {group.legTitle}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {group.transitSummary || (group.stops === 0 ? 'Direct Non-Stop Service' : `${group.stops} Connecting Stop(s)`)}
                          </p>
                        </div>
                        <div className="text-right tabular-nums">
                          <span className={`font-mono font-bold block ${group.stops === 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                            {group.stops === 0 ? 'Direct Non-Stop' : `${group.stops} ${group.stops === 1 ? 'Stop' : 'Stops'}`} · {formatFlightDistance(group.distanceKm, true)}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500">
                            Class {group.legRbd} · {group.legSeats} Left{typeof group.legTotalPrice === 'number' ? ` · ${formatPrice(group.legTotalPrice, drawerFlight.currency)}` : ''}
                          </span>
                        </div>
                      </div>

                      <div className="space-y-4">
                        {group.segments.map((seg, segIdx) => (
                          <React.Fragment key={`${group.legTitle}_${seg.flightNumber}_${segIdx}`}>
                            <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 pb-2">
                                <div className="flex items-center gap-2.5">
                                  <AirlineLogo
                                    code={seg.airlineCode}
                                    name={seg.airline}
                                    size="sm"
                                    logoUrl={seg.airlineCode === drawerFlight.airlineCode ? drawerFlight.airlineLogoUrl : undefined}
                                  />
                                  <div>
                                    <p className="font-bold text-[#00026E]">
                                      {seg.airline} · {seg.flightNumber}
                                    </p>
                                    <p className="text-[11px] text-slate-500">
                                      {seg.aircraft || drawerFlight.aircraft} · {group.legCabin} ({group.legRbd}){group.legFareBasis ? ` · ${group.legFareBasis}` : ''}
                                    </p>
                                    {seg.operatingCarrierName && (
                                      <p className="text-[10px] font-semibold text-slate-600">
                                        Operated by {seg.operatingCarrierName}{seg.operatingFlightNumber ? ` (${seg.operatingFlightNumber})` : ''}
                                      </p>
                                    )}
                                  </div>
                                </div>
                                <div className="text-right text-[11px] tabular-nums">
                                  <span className="font-bold text-emerald-700 block">
                                    {group.legSeats} seats left
                                  </span>
                                  <span className="text-slate-500">
                                    {seg.baggageChecked || group.legChecked}
                                  </span>
                                </div>
                              </div>

                              <div className="relative pl-5 space-y-3.5">
                                <div className="absolute left-1.5 top-2 bottom-2 w-px bg-slate-300" />
                                <div className="relative">
                                  <span className={`absolute -left-[19px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-white ${group.isReturn ? 'bg-blue-700' : 'bg-[#00026E]'}`} />
                                  <div className="flex items-baseline justify-between gap-2">
                                    <span className="text-sm font-extrabold text-[#00026E] tabular-nums">
                                      {seg.departureTime.split(' ').pop()}
                                    </span>
                                    <span className="text-[11px] font-semibold text-blue-700 tabular-nums">
                                      {seg.departureTime.split(' ')[0]} {seg.originTerminal ? `· ${seg.originTerminal}` : ''}
                                    </span>
                                  </div>
                                  <p className="font-bold text-slate-800 mt-0.5">
                                    {seg.originCity || seg.origin} ({seg.origin})
                                  </p>
                                  <p className="text-[11px] text-slate-500">{seg.originAirport}</p>
                                  {(seg.originTerminal || seg.originTerminalRoad) && (
                                    <p className="text-[11px] font-medium text-blue-800 mt-0.5">
                                      {seg.originTerminal}{seg.originTerminal && seg.originTerminalRoad ? ' · ' : ''}{seg.originTerminalRoad}
                                    </p>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <div className="py-1 px-3 rounded-lg bg-white border border-slate-200 inline-flex items-center gap-2 text-[11px] font-semibold text-slate-600 tabular-nums">
                                    <Clock className="h-3.5 w-3.5 text-[#00026E]" />
                                    Segment {segIdx + 1}: {formatDurationMinutes(seg.durationMinutes)} ·{' '}
                                    <span className="font-bold text-[#00026E]">
                                      {formatFlightDistance(
                                        seg.distanceKm ??
                                          resolveFlightSegmentDistance({
                                            origin: seg.origin,
                                            destination: seg.destination,
                                            durationMinutes: seg.durationMinutes,
                                          }).distanceKm,
                                      )}
                                    </span>
                                  </div>
                                  {formatAmenitiesList(seg.amenities).length > 0 && (
                                    <span className="text-[10px] font-medium text-slate-600">
                                      {formatAmenitiesList(seg.amenities).join(' · ')}
                                    </span>
                                  )}
                                </div>

                                {seg.technicalStops && seg.technicalStops.length > 0 && (
                                  <div className="rounded-md bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] text-amber-900 tabular-nums">
                                    <strong>Technical stop{seg.technicalStops.length > 1 ? 's' : ''}: </strong>
                                    {seg.technicalStops.map((ts) => `${ts.city || ts.airportCode} (${ts.airportCode})${ts.durationMinutes ? ` · ${formatDurationMinutes(ts.durationMinutes)}` : ''}`).join(', ')}
                                  </div>
                                )}

                                <div className="relative">
                                  <span className="absolute -left-[19px] top-1 h-2.5 w-2.5 rounded-full bg-emerald-600 ring-4 ring-white" />
                                  <div className="flex items-baseline justify-between gap-2">
                                    <span className="text-sm font-extrabold text-[#00026E] tabular-nums">
                                      {seg.arrivalTime.split(' ').pop()}
                                      {resolveDayOffset(seg.departureTime, seg.arrivalTime, seg.arrivalDayOffset) > 0 && (
                                        <sup className="ml-0.5 text-[10px] font-extrabold text-amber-700">
                                          +{resolveDayOffset(seg.departureTime, seg.arrivalTime, seg.arrivalDayOffset)}
                                        </sup>
                                      )}
                                    </span>
                                    <span className="text-[11px] font-semibold text-emerald-700 tabular-nums">
                                      {seg.arrivalTime.split(' ')[0]} {seg.destinationTerminal ? `· ${seg.destinationTerminal}` : ''}
                                    </span>
                                  </div>
                                  <p className="font-bold text-slate-800 mt-0.5">
                                    {seg.destinationCity || seg.destination} ({seg.destination})
                                  </p>
                                  <p className="text-[11px] text-slate-500">{seg.destinationAirport}</p>
                                  {(seg.destinationTerminal || seg.destinationTerminalRoad) && (
                                    <p className="text-[11px] font-medium text-emerald-800 mt-0.5">
                                      {seg.destinationTerminal}{seg.destinationTerminal && seg.destinationTerminalRoad ? ' · ' : ''}{seg.destinationTerminalRoad}
                                    </p>
                                  )}
                                </div>
                              </div>
                            </div>

                            {segIdx < group.segments.length - 1 && (
                              <div className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
                                <div>
                                  <p className="font-extrabold text-amber-900">
                                    Transit Stop {segIdx + 1}: {seg.layoverCity || seg.destinationCity || seg.destination} ({seg.layoverAirportCode || seg.destination})
                                  </p>
                                  <p className="text-amber-800">
                                    {seg.layoverAirportName || seg.destinationAirport}
                                  </p>
                                </div>
                                <div className="text-right">
                                  <p className="font-extrabold text-[#00026E]">
                                    Wait: {formatDurationMinutes(seg.layoverMinutesAfter || 110)}
                                  </p>
                                  <p className="text-slate-700 font-semibold">
                                    Next: {seg.nextFlightNumber || group.segments[segIdx + 1]?.flightNumber} departs {(seg.nextDepartureTime || group.segments[segIdx + 1]?.departureTime || '').split(' ').pop()}
                                  </p>
                                </div>
                              </div>
                            )}
                          </React.Fragment>
                        ))}
                      </div>
                    </div>
                  ))}

                  {/* GDS / Sabre / NDC & Airport Telemetry Card */}
                  <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-md bg-[#00026E] px-2 py-0.5 text-[10px] font-extrabold text-[#FCCD03]">
                          <Radio className="h-3 w-3" /> {resolveActiveChannelForFlight(drawerFlight).channelLabel}
                        </span>
                        <span className="text-xs font-extrabold text-[#00026E]">
                          {resolveActiveChannelForFlight(drawerFlight).protocol}
                        </span>
                      </div>
                      {drawerFlight.gdsMeta?.apiHiverVerified && (
                        <span className="text-[10px] font-extrabold text-emerald-700">
                          APIHiver ICAO / Coords Verified
                        </span>
                      )}
                    </div>
                    {!isDrawerDuffel && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {resolveFlightChannels(drawerFlight).map((ch) => {
                          const drawerChannel = resolveActiveChannelForFlight(drawerFlight);
                          const isPicked = drawerChannel.channelKey === ch.channelKey;
                          const chPrice = resolveChannelScaledPrice(ch, activeDrawerGds, drawerFlight.basePrice);
                          const sabreDrawerCh =
                            resolveFlightChannels(drawerFlight).find((c) => c.channelKey === 'sabre') ?? ch;
                          const sabreDrawerPrice = resolveChannelScaledPrice(
                            sabreDrawerCh,
                            activeDrawerGds,
                            drawerFlight.basePrice,
                          );
                          const drawerSavings = resolveChannelSavingsLabel(
                            ch,
                            chPrice,
                            sabreDrawerPrice,
                            drawerFlight.currency,
                          );
                          return (
                            <button
                              key={`drw_ch_${ch.channelKey}`}
                              type="button"
                              onClick={() => {
                                setSelectedChannelByFlight((prev) => ({
                                  ...prev,
                                  [drawerFlight.id]: ch.channelKey,
                                }));
                                setSelectedTierIdByFlight((prev) => {
                                  if (!prev[drawerFlight.id]) return prev;
                                  const next = { ...prev };
                                  delete next[drawerFlight.id];
                                  return next;
                                });
                              }}
                              className={`rounded-lg border p-2.5 text-left cursor-pointer transition-colors ${
                                isPicked
                                  ? 'border-[#00026E] bg-blue-50/70'
                                  : 'border-slate-200 bg-slate-50/60 hover:border-[#00026E]/50'
                              }`}
                            >
                              <span className="block text-[11px] font-extrabold text-[#00026E]">
                                {ch.channelLabel}
                              </span>
                              <span className="block text-sm font-extrabold text-[#00026E] tabular-nums mt-0.5">
                                {formatPrice(chPrice, drawerFlight.currency)}
                              </span>
                              <span className="block text-[10px] text-slate-600 truncate mt-0.5">
                                {drawerSavings}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 text-[11px] tabular-nums">
                      <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-2">
                        <p className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Carrier Identity</p>
                        <p className="font-bold text-[#00026E] mt-0.5">
                          {drawerFlight.airlineCode} / {drawerFlight.gdsMeta?.airlineIcao || 'IATA'}
                          {drawerFlight.gdsMeta?.airlineCallsign ? ` · ${drawerFlight.gdsMeta.airlineCallsign}` : ''}
                        </p>
                      </div>
                      <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-2">
                        <p className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Origin Airfield</p>
                        <p className="font-bold text-[#00026E] mt-0.5">
                          {drawerFlight.origin}
                          {drawerFlight.gdsMeta?.originIcao ? ` (${drawerFlight.gdsMeta.originIcao})` : ''}
                          {typeof drawerFlight.gdsMeta?.originElevationFt === 'number'
                            ? ` · ${drawerFlight.gdsMeta.originElevationFt}ft`
                            : ''}
                        </p>
                        {drawerFlight.gdsMeta?.originCoords && (
                          <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                            {drawerFlight.gdsMeta.originCoords.lat.toFixed(2)}, {drawerFlight.gdsMeta.originCoords.lon.toFixed(2)}
                          </p>
                        )}
                      </div>
                      <div className="rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-2">
                        <p className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Destination Airfield</p>
                        <p className="font-bold text-[#00026E] mt-0.5">
                          {drawerFlight.destination}
                          {drawerFlight.gdsMeta?.destIcao ? ` (${drawerFlight.gdsMeta.destIcao})` : ''}
                          {typeof drawerFlight.gdsMeta?.destElevationFt === 'number'
                            ? ` · ${drawerFlight.gdsMeta.destElevationFt}ft`
                            : ''}
                        </p>
                        {drawerFlight.gdsMeta?.destCoords && (
                          <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                            {drawerFlight.gdsMeta.destCoords.lat.toFixed(2)}, {drawerFlight.gdsMeta.destCoords.lon.toFixed(2)}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Quick Key Facts */}
                  <div className="rounded-xl bg-white border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Route Distance</p>
                      <p className="font-bold text-[#00026E] mt-0.5 tabular-nums">
                        {formatFlightDistance(resolveFlightTotalDistanceKm(drawerFlight))}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {drawerFlight.multiLegs && drawerFlight.multiLegs.length > 0
                          ? `${drawerFlight.multiLegs.length}-Leg Multi-City Total`
                          : drawerFlight.returnLeg
                            ? 'Round-Trip Combined Distance'
                            : 'Great-Circle Sector Distance'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Baggage Feed</p>
                      <p className="font-bold text-[#00026E] mt-0.5">
                        {drawerFlight.baggageSummary?.checked || '30kg Checked'} · {drawerFlight.baggageSummary?.carryOn || '7kg Cabin'}
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {drawerFlight.baggageSummary?.sourceLabel || 'Carrier Policy'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">Loyalty Points</p>
                      <p className="font-bold text-amber-700 mt-0.5 tabular-nums">
                        +{drawerFlight.loyaltyPoints ?? 120} MTI Miles
                      </p>
                      <p className="text-[10px] text-slate-500">
                        {resolveFlightScope(drawerFlight) === 'domestic' ? getDomesticScopeLabel(drawerFlight) : 'International Route'}
                      </p>
                    </div>
                  </div>
                </>
              )}

              {drawerTab === 'seats' && (
                <div className="space-y-4">
                  <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <div>
                        <h4 className="font-extrabold text-[#00026E] text-sm">
                          GDS Booking Class Seat &amp; Price Matrix
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          {drawerFlight.airline} ({drawerFlight.aircraft}) · {drawerFlight.multiLegs && drawerFlight.multiLegs.length > 0 ? `Multi-City (${drawerFlight.multiLegs.length} Legs)` : drawerFlight.returnLeg ? 'Round-Trip' : 'One-Way'} RBD Inventory
                        </p>
                      </div>
                      <span className="text-xs font-extrabold text-emerald-700 tabular-nums">
                        Active: {drawerCabin} ({drawerRbd}) · {drawerSeats} Left
                      </span>
                    </div>

                    {activeDrawerGds?.legBreakdown && activeDrawerGds.legBreakdown.length > 1 && (
                      <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-extrabold text-[#00026E]">
                            Active Class {drawerRbd} — Per-Leg GDS Details ({activeDrawerGds.legBreakdown.length} Segments)
                          </span>
                          <span className="text-[10px] font-mono text-slate-600">{activeDrawerGds.fareBasis}</span>
                        </div>
                        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                          <table className="w-full text-[11px] text-left">
                            <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                              <tr>
                                <th className="py-1.5 px-2.5">Leg &amp; Route</th>
                                <th className="py-1.5 px-2.5">Flight</th>
                                <th className="py-1.5 px-2.5">RBD / Fare Basis</th>
                                <th className="py-1.5 px-2.5">Seats</th>
                                <th className="py-1.5 px-2.5">Baggage</th>
                                <th className="py-1.5 px-2.5 text-right">Leg Fare</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 tabular-nums">
                              {activeDrawerGds.legBreakdown.map((lb) => (
                                <tr key={`drw_lb_${lb.legIndex}`}>
                                  <td className="py-1.5 px-2.5 font-bold text-[#00026E]">
                                    <span className="block">{lb.legLabel}</span>
                                    <span className="font-mono text-[10px] text-slate-500">{lb.route}</span>
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-700">
                                    <span className="font-mono font-semibold block">{lb.flightNumber}</span>
                                    <span className="text-[10px] text-slate-500 truncate max-w-[110px] block">{lb.airline}</span>
                                  </td>
                                  <td className="py-1.5 px-2.5">
                                    <span className="font-mono font-extrabold text-[#00026E] block">Class {lb.rbd}</span>
                                    <span className="font-mono text-[10px] text-slate-500">{lb.fareBasis}</span>
                                  </td>
                                  <td className={`py-1.5 px-2.5 font-bold ${lb.seatsAvailable <= 3 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                    {lb.seatsAvailable} Left
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-600">{lb.checkedBaggage}</td>
                                  <td className="py-1.5 px-2.5 text-right font-extrabold text-[#00026E]">
                                    {formatPrice(lb.legTotalPrice, drawerFlight.currency)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {drawerGdsList.length > 0 ? (
                      <div className="space-y-4">
                        {(['ECO', 'PEC', 'BUS', 'FST'] as const).map((cabCode) => {
                          const cabRows = drawerGdsList.filter((g) => g.cabinCode === cabCode);
                          if (cabRows.length === 0) return null;
                          return (
                            <div key={`drw_cab_${cabCode}`} className="rounded-lg border border-slate-200 overflow-hidden">
                              <div className="bg-slate-50 px-3 py-2 flex items-center justify-between border-b border-slate-200">
                                <span className="font-extrabold text-[#00026E]">
                                  {cabRows[0].cabinName} ({cabCode})
                                </span>
                                <span className="text-[10px] font-mono text-slate-500">
                                  {cabRows.length} Booking Classes
                                </span>
                              </div>
                              <div className="divide-y divide-slate-100">
                                {cabRows.map((gds) => {
                                  const isSelected = activeDrawerGds?.rbd === gds.rbd;
                                  return (
                                    <div
                                      key={`drw_rbd_${gds.rbd}`}
                                      className={`px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 transition-colors ${
                                        isSelected ? 'bg-blue-50/70' : 'bg-white hover:bg-slate-50/70'
                                      }`}
                                    >
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-2">
                                          <span className="font-mono font-extrabold text-sm text-[#00026E]">
                                            Class {gds.rbd}
                                          </span>
                                          <span className="text-slate-300">·</span>
                                          <span className="font-mono text-[11px] text-slate-500">
                                            {gds.fareBasis}
                                          </span>
                                          <span className="text-slate-300">·</span>
                                          <span className={`font-bold text-[11px] tabular-nums ${gds.seatsAvailable <= 3 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                            {gds.seatStatusText}
                                          </span>
                                        </div>
                                        <p className="text-[11px] text-slate-600 mt-0.5">
                                          {gds.checkedBaggage} · {gds.carryOn} · {gds.refundPolicyNote}
                                        </p>
                                        {gds.legBreakdown && gds.legBreakdown.length > 1 && (
                                          <p className="text-[10px] font-mono text-slate-500 mt-1 tabular-nums">
                                            {gds.legBreakdown.map((lb) => `${lb.legLabel} (${lb.route}): ${lb.rbd}${lb.seatsAvailable}`).join(' · ')}
                                          </p>
                                        )}
                                      </div>
                                      <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                                        <div className="text-right">
                                          <p className="font-extrabold text-sm text-[#00026E]">
                                            {formatPrice(gds.totalPrice, drawerFlight.currency)}
                                          </p>
                                          <p className="text-[10px] text-slate-500">
                                            Base {formatPrice(gds.baseFare, drawerFlight.currency)}
                                          </p>
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setSelectedGdsByFlight((prev) => ({ ...prev, [drawerFlight.id]: gds.rbd }));
                                            setSelectedTierIdByFlight((prev) => {
                                              if (!prev[drawerFlight.id]) return prev;
                                              const next = { ...prev };
                                              delete next[drawerFlight.id];
                                              return next;
                                            });
                                          }}
                                          className={`rounded-md border px-2 py-1 text-[11px] font-bold cursor-pointer ${
                                            isSelected
                                              ? 'border-[#00026E] bg-[#00026E] text-white'
                                              : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                                          }`}
                                        >
                                          {isSelected ? 'Selected' : 'Pick'}
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            const target = drawerFlight;
                                            setDrawerFlight(null);
                                            onSelectFare(target, buildFareOptionFromGds(gds, drawerChannel, target.basePrice));
                                          }}
                                          className="rounded-md bg-[#FCCD03] hover:bg-[#eec100] px-2.5 py-1 text-[11px] font-extrabold text-[#00026E] cursor-pointer"
                                        >
                                          Book {gds.rbd}
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {(drawerFlight.seatBreakdown && drawerFlight.seatBreakdown.length > 0
                          ? drawerFlight.seatBreakdown
                          : [
                              {
                                cabinCode: (drawerFlight.cabinClass as 'ECO' | 'PEC' | 'BUS' | 'FST') || 'ECO',
                                cabinName: drawerFlight.cabinName || drawerFlight.cabinClass,
                                bookingClass: drawerFlight.bookingCode || 'Y',
                                availableSeats: drawerFlight.availableSeats ?? 9,
                                pricePerAdult: drawerFlight.basePrice,
                                checkedBaggage: drawerFlight.baggageSummary?.checked || '30kg Checked',
                                carryOn: drawerFlight.baggageSummary?.carryOn || '7kg Cabin',
                              },
                            ]
                        ).map((cls) => {
                          const isSearchedClass = cls.cabinCode === drawerFlight.cabinClass;
                          return (
                            <div
                              key={cls.cabinCode}
                              className={`rounded-lg border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
                                isSearchedClass ? 'border-[#00026E] bg-blue-50/40' : 'border-slate-200 bg-slate-50/50'
                              }`}
                            >
                              <div>
                                <p className="font-extrabold text-[#00026E]">
                                  {cls.cabinName} · Booking Class {cls.bookingClass}
                                  {isSearchedClass && (
                                    <span className="ml-2 text-[10px] font-bold uppercase tracking-wider text-blue-700">
                                      (Searched)
                                    </span>
                                  )}
                                </p>
                                <p className="text-[11px] text-slate-600 mt-0.5">
                                  {cls.checkedBaggage} · {cls.carryOn}
                                </p>
                              </div>
                              <div className="text-right tabular-nums">
                                <p className={`font-extrabold ${cls.availableSeats <= 5 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                  {cls.availableSeats} Seats Left
                                </p>
                                <p className="text-xs font-bold text-[#00026E]">
                                  Est. {formatPrice(cls.pricePerAdult, drawerFlight.currency)}/adult
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {drawerTab === 'baggage' && (
                <div className="space-y-3">
                  <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="font-extrabold text-[#00026E]">Carrier Baggage Policy</h4>
                      <span className="text-[10px] font-semibold text-slate-500">
                        {drawerFlight.baggageSummary?.sourceLabel || 'Carrier Standard'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 pt-1 text-xs">
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
                        <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">Checked Baggage (Class {drawerRbd})</span>
                        <span className="font-extrabold text-[#00026E] mt-0.5 block">
                          {activeDrawerGds?.checkedBaggage || drawerFlight.baggageSummary?.checked || '30kg Checked'}
                        </span>
                      </div>
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
                        <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold block">Carry-On Cabin (Class {drawerRbd})</span>
                        <span className="font-extrabold text-[#00026E] mt-0.5 block">
                          {activeDrawerGds?.carryOn || drawerFlight.baggageSummary?.carryOn || '7kg Cabin'}
                        </span>
                      </div>
                    </div>
                    {activeDrawerGds?.legBreakdown && activeDrawerGds.legBreakdown.length > 1 && (
                      <div className="pt-2 border-t border-slate-100 space-y-1 text-[11px] tabular-nums">
                        {activeDrawerGds.legBreakdown.map((lb) => (
                          <div key={`bag_lb_${lb.legIndex}`} className="flex items-center justify-between text-slate-600">
                            <span className="font-semibold text-[#00026E]">{lb.legLabel} ({lb.route} · Class {lb.rbd})</span>
                            <span>{lb.checkedBaggage} · {lb.carryOn}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {sortedDrawerTiers.map((tier, tIdx) => {
                    const isPickedTier = activeDrawerTier?.id === tier.id;
                    return (
                    <div
                      key={tier.id}
                      className={`rounded-xl bg-white p-4 space-y-2 transition-all ${
                        isPickedTier
                          ? 'border-2 border-[#00026E] bg-gradient-to-br from-blue-50/70 to-amber-50/50 shadow-xs'
                          : tIdx === 0
                            ? 'border-2 border-emerald-300'
                            : 'border border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-extrabold text-[#00026E]">
                            {tier.tierName}
                            {tIdx === 0 && (
                              <span className="ml-2 text-[10px] font-bold uppercase text-emerald-700">1st Lowest</span>
                            )}
                          </p>
                          {(tier.fareBasis || typeof tier.seatsAvailable === 'number') && (
                            <p className="text-[10px] font-mono text-slate-500 mt-0.5 tabular-nums">
                              {tier.fareBasis ? `${tier.fareBasis} · ` : ''}
                              {typeof tier.seatsAvailable === 'number' ? `${tier.seatsAvailable} Seats Left` : ''}
                            </p>
                          )}
                        </div>
                        <span className="font-extrabold text-[#00026E] tabular-nums">
                          {formatPrice(tier.totalPrice, drawerFlight.currency)}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 pt-1">
                        <p className="flex items-center gap-1.5">
                          <Briefcase className="h-3.5 w-3.5 text-slate-400" /> {tier.carryOn}
                        </p>
                        <p className="flex items-center gap-1.5">
                          <Luggage className="h-3.5 w-3.5 text-slate-400" /> {tier.checkedBaggage}
                        </p>
                      </div>
                      <p className="text-[11px] text-slate-500">{tier.refundPolicyNote}</p>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTierIdByFlight((prev) => ({
                              ...prev,
                              [drawerFlight.id]: tier.id,
                            }));
                            if (tier.rbd) {
                              setSelectedGdsByFlight((prev) => ({
                                ...prev,
                                [drawerFlight.id]: tier.rbd!,
                              }));
                            }
                          }}
                          className={`rounded-lg border py-2 text-xs font-extrabold cursor-pointer transition-colors ${
                            isPickedTier
                              ? 'border-[#00026E] bg-[#00026E] text-white'
                              : 'border-slate-300 bg-white text-[#00026E] hover:border-[#00026E]'
                          }`}
                        >
                          {isPickedTier ? 'Selected Option' : 'Select Option'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const target = drawerFlight;
                            setDrawerFlight(null);
                            onSelectFare(target, tier);
                          }}
                          className="mti-cta-sheen rounded-lg bg-[#FCCD03] hover:bg-[#eec100] py-2 text-xs font-extrabold text-[#00026E] cursor-pointer"
                        >
                          Book {tier.rbd ? `Class ${tier.rbd}` : tier.tierName}
                        </button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              )}

              {drawerTab === 'breakdown' && (() => {
                const drwRefund = formatRuleConditionBadge(
                  'Refund before departure',
                  effectiveDrawerFare.refundCondition ?? drawerFlight.refundCondition,
                  effectiveDrawerFare.refundable,
                  formatPrice,
                  drawerFlight.currency,
                );
                const drwChange = formatRuleConditionBadge(
                  'Change before departure',
                  effectiveDrawerFare.changeCondition ?? drawerFlight.changeCondition,
                  effectiveDrawerFare.changeable,
                  formatPrice,
                  drawerFlight.currency,
                );
                const drwExpiry = formatOfferExpiryLabel(effectiveDrawerFare.offerExpiresAt ?? drawerFlight.duffelOfferExpiresAt);
                const drwCarriage = getSafeHttpsHref(effectiveDrawerFare.conditionsOfCarriageUrl ?? drawerFlight.conditionsOfCarriageUrl);
                const drwEmissions = effectiveDrawerFare.emissionsKg ?? drawerFlight.emissionsKg;
                const drwAmenities = formatAmenitiesList(effectiveDrawerFare.amenities ?? drawerFlight.amenities);
                return (
                <div className="space-y-4">
                  {/* Structured Duffel Fare Rules & Conditions */}
                  <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <div>
                        <h4 className="font-extrabold text-[#00026E] text-sm">Fare Rules &amp; Conditions</h4>
                        <p className="text-[11px] text-slate-500">
                          {effectiveDrawerFare.tierName} · Class {drawerRbd}
                          {effectiveDrawerFare.fareBasis ? ` · ${effectiveDrawerFare.fareBasis}` : ''}
                        </p>
                      </div>
                      {drwExpiry && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 tabular-nums">
                          <Clock className="h-3.5 w-3.5" /> {drwExpiry}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                        <p className="text-[10px] uppercase tracking-wider font-bold text-slate-500">Refund Before Departure</p>
                        <p className={`font-extrabold mt-1 ${drwRefund.toneClass}`}>{drwRefund.text}</p>
                      </div>
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                        <p className="text-[10px] uppercase tracking-wider font-bold text-slate-500">Change Before Departure</p>
                        <p className={`font-extrabold mt-1 ${drwChange.toneClass}`}>{drwChange.text}</p>
                      </div>
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                        <p className="text-[10px] uppercase tracking-wider font-bold text-slate-500">Included Baggage</p>
                        <p className="font-bold text-[#00026E] mt-1">
                          {effectiveDrawerFare.checkedBaggage} · {effectiveDrawerFare.carryOn}
                        </p>
                      </div>
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                        <p className="text-[10px] uppercase tracking-wider font-bold text-slate-500">Cabin &amp; Emissions</p>
                        <p className="font-bold text-[#00026E] mt-1">
                          {drwAmenities.length > 0 ? drwAmenities.join(', ') : drawerCabin}
                          {typeof drwEmissions === 'number' && drwEmissions > 0 ? ` · ${drwEmissions.toLocaleString()} kg CO₂` : ''}
                        </p>
                      </div>
                    </div>

                    {drwCarriage && (
                      <div className="pt-1">
                        <a
                          href={drwCarriage}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 hover:underline"
                        >
                          <span>Read official airline Conditions of Carriage</span>
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    )}
                  </div>

                  {/* Itemized Price Breakdown */}
                  <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-extrabold text-[#00026E] text-sm">
                        {drawerFlight.multiLegs && drawerFlight.multiLegs.length > 0
                          ? `Multi-City (${drawerFlight.multiLegs.length} Legs) Price Breakdown`
                          : drawerFlight.returnLeg
                            ? 'Round-Trip Price Breakdown'
                            : 'One-Way Price Breakdown'}
                      </h4>
                      <span className="text-[11px] font-mono font-bold text-[#00026E]">
                        {currency || drawerFlight.currency} · Class {drawerRbd}
                      </span>
                    </div>
                    <div className="space-y-2 text-xs">
                      {activeDrawerGds?.legBreakdown && activeDrawerGds.legBreakdown.length > 1 && (
                        <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-1.5 mb-2">
                          <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                            Per-Leg Fare Allocation
                          </p>
                          {activeDrawerGds.legBreakdown.map((lb) => (
                            <div key={`brk_lb_${lb.legIndex}`} className="flex justify-between text-[11px] tabular-nums">
                              <span className="text-slate-700 font-medium">
                                {lb.legLabel} ({lb.route} · {lb.flightNumber} · Class {lb.rbd})
                              </span>
                              <span className="font-bold text-[#00026E]">
                                {formatPrice(lb.legTotalPrice, drawerFlight.currency)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span className="text-slate-600">Base Airfare (per traveler)</span>
                        <span className="font-bold text-slate-900 tabular-nums">
                          {formatPrice(effectiveDrawerFare.baseFare, drawerFlight.currency)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-600">Taxes &amp; Carrier Fees (per traveler)</span>
                        <span className="font-bold text-slate-900 tabular-nums">
                          {formatPrice(effectiveDrawerFare.taxFare, drawerFlight.currency)}
                        </span>
                      </div>
                      <div className="flex justify-between pt-2 border-t border-slate-200 font-extrabold text-[#00026E]">
                        <span>Total ({drawerTravelerCount} Traveler{drawerTravelerCount > 1 ? 's' : ''} · {drawerPaxBreakdown})</span>
                        <span className="tabular-nums">
                          {formatPrice(drawerTotalPrice, drawerFlight.currency)}
                        </span>
                      </div>
                      {agentPricingEligible && showAgentPrice && (
                        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 space-y-1 text-emerald-900">
                          <div className="flex justify-between items-center text-[11px] font-semibold text-emerald-800">
                            <span>Agent Discount (-{drawerGroupFare.agentAppliedPercent}% on Base {formatPrice(drawerGroupFare.baseAmount, drawerFlight.currency)})</span>
                            <span className="tabular-nums">-{formatPrice(drawerGroupFare.agentDiscountAmount, drawerFlight.currency)}</span>
                          </div>
                          <div className="flex justify-between items-center font-extrabold pt-1 border-t border-emerald-200/70">
                            <span>Agent Net Total (Base Net + Tax)</span>
                            <span className="tabular-nums">{formatPrice(drawerGroupFare.totalAmount, drawerFlight.currency)}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                );
              })()}
            </div>

            {/* Colorful Animated Sticky Drawer Booking Footer */}
            <div className="mti-drawer-footer-colorful shrink-0 border-t border-blue-200/90 px-4 sm:px-6 py-3.5 sm:py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="relative z-10 min-w-0 flex-1">
                <p className="text-[10px] uppercase tracking-wider font-extrabold text-blue-800 truncate">
                  {isDrawerDuffel
                    ? `${drawerFlight.duffelLiveMode ? 'Duffel Live' : 'Duffel Sandbox'} · ${effectiveDrawerFare.tierName}`
                    : activeDrawerTier
                      ? activeDrawerTier.tierName
                      : drawerChannel.shortLabel}
                  {' · '}
                  {drawerFlight.multiLegs && drawerFlight.multiLegs.length > 0
                    ? `Multi-City (${drawerFlight.multiLegs.length} Legs) · Class ${drawerRbd}`
                    : drawerFlight.returnLeg
                      ? `Round Trip · Class ${drawerRbd}`
                      : `Class ${drawerRbd} · ${drawerSeats} Left`}
                </p>
                <div className="flex items-baseline flex-wrap gap-2 mt-0.5">
                  <AnimatePresence mode="wait">
                    <motion.span
                      key={`drw_price_${drawerFlight.id}_${effectiveDrawerFare.id}_${drawerTotalPrice}`}
                      initial={{ opacity: 0, y: 5, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -5, scale: 0.96 }}
                      transition={{ duration: 0.18 }}
                      className="text-xl sm:text-2xl font-black text-[#00026E] tabular-nums drop-shadow-2xs"
                    >
                      {formatPrice(drawerTotalPrice, drawerFlight.currency)}
                    </motion.span>
                  </AnimatePresence>
                  {agentPricingEligible && showAgentPrice && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-[10px] font-extrabold text-emerald-900 tabular-nums">
                      Agent Net: {formatPrice(drawerGroupFare.totalAmount, drawerFlight.currency)}
                    </span>
                  )}
                  <span className="mti-check-pop inline-flex items-center gap-1 rounded-md bg-emerald-600/10 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600" /> Live Fare Locked
                  </span>
                  {drawerTravelerCount > 1 && (
                    <span className="text-[11px] font-bold text-slate-700 tabular-nums">
                      ({drawerTravelerCount} pax: {drawerPaxBreakdown})
                    </span>
                  )}
                </div>
                <p className="text-[10px] font-semibold text-slate-700 truncate mt-0.5">
                  {effectiveDrawerFare.checkedBaggage} · {effectiveDrawerFare.carryOn} · {effectiveDrawerFare.refundable ? 'Refundable' : 'Non-Ref'}
                </p>
              </div>
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => {
                  const chosen = drawerFlight;
                  setDrawerFlight(null);
                  onSelectFare(chosen, effectiveDrawerFare);
                }}
                className="mti-cta-sheen mti-btn-colorful relative z-10 shrink-0 rounded-xl bg-gradient-to-r from-[#00026E] via-blue-700 to-cyan-600 hover:from-[#05088f] hover:to-blue-700 px-5 py-3 text-xs font-extrabold text-white shadow-lg ring-2 ring-[#FCCD03]/55 whitespace-nowrap inline-flex items-center gap-2 cursor-pointer"
              >
                <Plane className="h-3.5 w-3.5 text-[#FCCD03]" />
                <span>Book Now · {formatPrice(drawerTotalPrice, drawerFlight.currency)}</span>
              </motion.button>
            </div>
          </motion.div>
        </div>
        );
      })(), document.body)}

      {/* View More Drawer (Baggage | Policies | Fare Breakdown) - Viewport Portal */}
      {fareDetailModal && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 h-[100dvh] z-[80] flex justify-end overflow-hidden bg-slate-950/60 backdrop-blur-[3px]" onClick={() => setFareDetailModal(null)}>
          <div className="w-full max-w-md bg-white h-full max-h-[100dvh] min-h-0 flex flex-col overflow-hidden shadow-2xl border-l border-blue-200/80" onClick={(e) => e.stopPropagation()}>
            <div className="mti-colorful-top-ribbon shrink-0" aria-hidden="true" />
            <div className="mti-drawer-header-colorful text-white px-5 py-4 shrink-0 flex items-center justify-between gap-3">
              <div className="relative z-10 min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#FCCD03]">Fare Rules &amp; Baggage</p>
                <h3 className="text-base font-extrabold truncate">{fareDetailModal.fare.tierName}</h3>
              </div>
              <button type="button" onClick={() => setFareDetailModal(null)} className="relative z-10 p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-5 bg-gradient-to-br from-slate-50 via-blue-50/40 to-amber-50/35">
              <div className="flex gap-2 pb-3 border-b border-blue-100 text-xs font-bold">
                {(['baggage', 'policies', 'breakdown'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    data-selected={fareDetailModal.tab === t ? 'true' : 'false'}
                    onClick={() => setFareDetailModal({ ...fareDetailModal, tab: t })}
                    className={`mti-option-card px-3 py-1.5 rounded-xl capitalize cursor-pointer border ${
                      fareDetailModal.tab === t
                        ? 'bg-gradient-to-r from-[#00026E] to-blue-700 text-white border-[#00026E]'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-blue-400'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
              <div className="mt-4 text-xs text-slate-700 space-y-3">
                {fareDetailModal.tab === 'baggage' && (
                  <div className="mti-profile-card-colorful rounded-xl border border-blue-200 p-4 space-y-2">
                    <p><strong>Carry-on:</strong> {fareDetailModal.fare.carryOn}</p>
                    <p><strong>Checked Baggage:</strong> {fareDetailModal.fare.checkedBaggage}</p>
                  </div>
                )}
                {fareDetailModal.tab === 'policies' && (() => {
                  const mRefund = formatRuleConditionBadge(
                    'Refund before departure',
                    fareDetailModal.fare.refundCondition ?? fareDetailModal.flight.refundCondition,
                    fareDetailModal.fare.refundable,
                    formatPrice,
                    fareDetailModal.flight.currency,
                  );
                  const mChange = formatRuleConditionBadge(
                    'Change before departure',
                    fareDetailModal.fare.changeCondition ?? fareDetailModal.flight.changeCondition,
                    fareDetailModal.fare.changeable,
                    formatPrice,
                    fareDetailModal.flight.currency,
                  );
                  const mCarriage = getSafeHttpsHref(
                    fareDetailModal.fare.conditionsOfCarriageUrl ?? fareDetailModal.flight.conditionsOfCarriageUrl,
                  );
                  const mExpiry = formatOfferExpiryLabel(
                    fareDetailModal.fare.offerExpiresAt ?? fareDetailModal.flight.duffelOfferExpiresAt,
                  );
                  return (
                    <div className="mti-profile-card-colorful rounded-xl border border-blue-200 p-4 space-y-2.5">
                      <p className={mRefund.toneClass}><strong>{mRefund.text}</strong></p>
                      <p className={mChange.toneClass}><strong>{mChange.text}</strong></p>
                      {fareDetailModal.fare.refundPolicyNote && (
                        <p className="text-[11px] text-slate-600">{fareDetailModal.fare.refundPolicyNote}</p>
                      )}
                      {mExpiry && (
                        <p className="text-[11px] font-semibold text-amber-800">{mExpiry}</p>
                      )}
                      {mCarriage && (
                        <a
                          href={mCarriage}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-700 font-bold hover:underline"
                        >
                          <span>Airline Conditions of Carriage</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  );
                })()}
                {fareDetailModal.tab === 'breakdown' && (
                  <div className="mti-price-box-animated space-y-2 rounded-xl p-4">
                    <div className="flex justify-between">
                      <span>Base Fare (per traveler)</span>
                      <span className="font-bold tabular-nums">{formatPrice(fareDetailModal.fare.baseFare, fareDetailModal.flight.currency)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Taxes &amp; Carrier Fees</span>
                      <span className="font-bold tabular-nums">{formatPrice(fareDetailModal.fare.taxFare, fareDetailModal.flight.currency)}</span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-blue-200 font-extrabold text-[#00026E]">
                      <span>Total per Traveler</span>
                      <span className="tabular-nums">{formatPrice(fareDetailModal.fare.totalPrice, fareDetailModal.flight.currency)}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
            <div className="mti-drawer-footer-colorful shrink-0 border-t border-blue-200 px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="relative z-10">
                <p className="text-[10px] font-bold uppercase text-blue-800">Fare Total</p>
                <p className="text-lg font-black text-[#00026E] tabular-nums">{formatPrice(fareDetailModal.fare.totalPrice)}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const { flight, fare } = fareDetailModal;
                  setFareDetailModal(null);
                  onSelectFare(flight, fare);
                }}
                className="mti-cta-sheen mti-btn-colorful relative z-10 rounded-xl bg-gradient-to-r from-[#FCCD03] via-amber-300 to-[#FCCD03] px-5 py-2.5 text-xs font-extrabold text-[#00026E] shadow-md cursor-pointer whitespace-nowrap shrink-0"
              >
                Book This Fare
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Explore Fares Modal (Scrollable Fare Table | Fare Graph) - Viewport Portal */}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {exploreFaresModal && (
            <motion.div
              key="explore-fares-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 backdrop-blur-[4px] p-3 sm:p-5 overflow-hidden"
              onClick={() => setExploreFaresModal(null)}
            >
              <motion.div
                key="explore-fares-dialog"
                role="dialog"
                aria-modal="true"
                aria-label="Explore Fares Calendar"
                initial={{ opacity: 0, y: 18, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 14, scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                className="mti-modal-colorful w-full max-w-4xl max-h-[90dvh] rounded-2xl flex flex-col overflow-hidden shadow-2xl border border-blue-200/70 bg-white"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="mti-colorful-top-ribbon shrink-0" aria-hidden="true" />
                <div className="mti-drawer-header-colorful text-white px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
                  <div className="relative z-10 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#FCCD03] flex items-center gap-1">
                        <CalendarDays className="h-3.5 w-3.5" />
                        Scrollable Date &amp; Fare Explorer
                      </p>
                      <span className="rounded-md bg-white/15 border border-white/25 px-2 py-0.5 text-[10px] font-bold text-cyan-100">
                        {activeCabinMeta.label}
                      </span>
                    </div>
                    <h3 className="text-base sm:text-lg font-extrabold truncate mt-0.5">
                      Explore Fares — {formatSearchRouteChain(searchParams)}
                    </h3>
                  </div>

                  <div className="relative z-10 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (exploreFaresModal === 'graph' && exploreGraphScrollRef.current) {
                          exploreGraphScrollRef.current.scrollBy({ left: -320, behavior: 'smooth' });
                          return;
                        }
                        const prevIso = addDaysIsoLocal(searchParams.departureDate, -7);
                        const nextParams = buildAdjustedDateParams(prevIso);
                        setQuickDate(nextParams.departureDate);
                        setQuickReturnDate(nextParams.returnDate);
                        onReSearch(nextParams);
                      }}
                      className="mti-flex-nav-prev inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold text-white cursor-pointer border border-white/20"
                    >
                      <ChevronLeft className="mti-flex-arrow-left h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Previous</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (exploreFaresModal === 'graph' && exploreGraphScrollRef.current) {
                          exploreGraphScrollRef.current.scrollBy({ left: 320, behavior: 'smooth' });
                          return;
                        }
                        const nextIso = addDaysIsoLocal(searchParams.departureDate, 7);
                        const nextParams = buildAdjustedDateParams(nextIso);
                        setQuickDate(nextParams.departureDate);
                        setQuickReturnDate(nextParams.returnDate);
                        onReSearch(nextParams);
                      }}
                      className="mti-flex-nav-next inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[11px] font-extrabold text-white cursor-pointer border border-white/20"
                    >
                      <span className="hidden sm:inline">Next</span>
                      <ChevronRight className="mti-flex-arrow-right h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Close Explore Fares"
                      onClick={() => setExploreFaresModal(null)}
                      className="p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer transition-colors"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 min-h-0 flex flex-col p-4 sm:p-5 gap-3.5 bg-gradient-to-b from-slate-50/80 via-white to-blue-50/35 overflow-hidden">
                  {/* Top Summary Cards */}
                  {exploreStats && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 shrink-0">
                      <div className="rounded-xl border border-blue-200/80 bg-gradient-to-r from-blue-50 via-white to-indigo-50/60 px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-blue-700">Selected Date</p>
                          <p className="text-xs font-extrabold text-[#00026E] mt-0.5">
                            {exploreStats.selectedItem.weekdayShort}, {exploreStats.selectedItem.label}
                          </p>
                        </div>
                        <span className="text-xs font-black text-[#00026E] tabular-nums">
                          {formatPrice(exploreStats.selectedItem.price)}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setExploreFaresModal(null);
                          const nextParams = buildAdjustedDateParams(exploreStats.minItem.iso);
                          setQuickDate(nextParams.departureDate);
                          setQuickReturnDate(nextParams.returnDate);
                          onReSearch(nextParams);
                        }}
                        className="rounded-xl border border-emerald-300 bg-gradient-to-r from-emerald-50 via-teal-50/70 to-white px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:shadow-md transition-all cursor-pointer group"
                      >
                        <div>
                          <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 flex items-center gap-1">
                            <TrendingDown className="h-3 w-3" />
                            Lowest Fare Found
                          </p>
                          <p className="text-xs font-extrabold text-emerald-950 mt-0.5 group-hover:text-emerald-700">
                            {exploreStats.minItem.weekdayShort}, {exploreStats.minItem.label}
                          </p>
                        </div>
                        <span className="rounded-lg bg-emerald-600 text-white px-2.5 py-1 text-xs font-black tabular-nums shadow-xs">
                          {formatPrice(exploreStats.minItem.price)}
                        </span>
                      </button>

                      <div className="rounded-xl border border-amber-200/80 bg-gradient-to-r from-amber-50/70 via-white to-orange-50/50 px-3.5 py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Range &amp; Dates</p>
                          <p className="text-xs font-extrabold text-slate-900 mt-0.5 tabular-nums">
                            {exploreStats.totalCount} Scrollable Dates
                          </p>
                        </div>
                        <span className="text-[11px] font-bold text-amber-900 tabular-nums">
                          up to {formatPrice(exploreStats.maxItem.price)}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Mode Switcher + 30/60 Day Forward Range Toggle */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 shrink-0">
                    <div className="inline-flex items-center gap-1 rounded-xl bg-slate-100 p-1 border border-slate-200/80">
                      {(
                        [
                          { id: 'table', label: 'Fare Table', icon: Table2 },
                          { id: 'graph', label: 'Fare Graph', icon: BarChart3 },
                        ] as const
                      ).map((tab) => {
                        const isActive = exploreFaresModal === tab.id;
                        const TabIcon = tab.icon;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setExploreFaresModal(tab.id)}
                            className={`relative inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-extrabold cursor-pointer transition-colors ${
                              isActive ? 'text-white' : 'text-slate-600 hover:text-[#00026E]'
                            }`}
                          >
                            {isActive && (
                              <motion.span
                                layoutId="mtiExploreModeTab"
                                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#00026E] via-blue-700 to-cyan-600 shadow-xs"
                                aria-hidden="true"
                              />
                            )}
                            <TabIcon className="relative z-10 h-3.5 w-3.5" />
                            <span className="relative z-10">{tab.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="inline-flex items-center gap-1 rounded-xl bg-blue-50/80 p-1 border border-blue-200/70">
                      {([30, 60] as const).map((days) => {
                        const active = exploreRangeDays === days;
                        return (
                          <button
                            key={days}
                            type="button"
                            onClick={() => setExploreRangeDays(days)}
                            className={`relative px-3 py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer transition-colors ${
                              active ? 'text-[#00026E]' : 'text-slate-600 hover:text-[#00026E]'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="mtiExploreDaysTab"
                                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                className="absolute inset-0 rounded-lg bg-[#FCCD03] shadow-xs"
                                aria-hidden="true"
                              />
                            )}
                            <span className="relative z-10">Next {days} Days</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Main Scrollable Content */}
                  <AnimatePresence mode="wait">
                    {exploreFaresModal === 'table' ? (
                      <motion.div
                        key={`explore-table-${exploreRangeDays}-${searchParams.departureDate}`}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.22 }}
                        className="flex-1 min-h-0 flex flex-col rounded-2xl border border-blue-200/80 bg-white shadow-xs overflow-hidden"
                      >
                        <div className="mti-explore-scroll flex-1 min-h-0 overflow-y-auto overflow-x-auto max-h-[50vh]">
                          <table className="w-full text-xs text-left border-collapse">
                            <thead className="sticky top-0 z-10 bg-gradient-to-r from-[#00026E] via-blue-800 to-teal-700 text-white shadow-xs">
                              <tr>
                                <th className="py-3 px-4 font-extrabold whitespace-nowrap">Travel Date</th>
                                <th className="py-3 px-3 font-extrabold whitespace-nowrap">Lowest Fare</th>
                                <th className="py-3 px-3 font-extrabold whitespace-nowrap hidden sm:table-cell">Price Trend</th>
                                <th className="py-3 px-3 font-extrabold whitespace-nowrap hidden md:table-cell">vs Selected</th>
                                <th className="py-3 px-4 font-extrabold text-right whitespace-nowrap">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {exploreDateOptions.map((d, idx) => {
                                const barGrad = d.isSelected
                                  ? 'from-[#FCCD03] via-amber-400 to-blue-600'
                                  : d.isCheapest
                                    ? 'from-emerald-500 to-teal-400'
                                    : d.tier === 'low'
                                      ? 'from-emerald-400 to-cyan-500'
                                      : d.tier === 'mid'
                                        ? 'from-sky-500 to-blue-500'
                                        : 'from-amber-400 to-orange-500';
                                return (
                                  <motion.tr
                                    key={d.iso}
                                    initial={{ opacity: 0, x: -8 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    transition={{
                                      duration: 0.2,
                                      delay: Math.min(idx * 0.018, 0.35),
                                    }}
                                    className={`transition-colors ${
                                      d.isSelected
                                        ? 'bg-gradient-to-r from-blue-50 via-indigo-50/60 to-amber-50/40'
                                        : d.isCheapest
                                          ? 'bg-emerald-50/60 hover:bg-emerald-50'
                                          : 'hover:bg-blue-50/40'
                                    }`}
                                  >
                                    <td className="py-2.5 px-4 whitespace-nowrap">
                                      <div className="flex items-center gap-2">
                                        <span className="inline-flex h-7 w-9 items-center justify-center rounded-lg bg-slate-100 text-[10px] font-extrabold uppercase text-slate-600">
                                          {d.weekdayShort}
                                        </span>
                                        <div>
                                          <p className="font-extrabold text-[#00026E] leading-tight">
                                            {d.label}
                                          </p>
                                          <p className="text-[10px] font-medium text-slate-500 tabular-nums">
                                            {d.iso}
                                          </p>
                                        </div>
                                        {d.isCheapest && (
                                          <span className="mti-flex-lowest-pulse rounded-md bg-emerald-600 text-white px-1.5 py-0.5 text-[9px] font-extrabold uppercase">
                                            Lowest
                                          </span>
                                        )}
                                        {d.isSelected && (
                                          <span className="rounded-md bg-[#00026E] text-[#FCCD03] px-1.5 py-0.5 text-[9px] font-extrabold uppercase">
                                            Current
                                          </span>
                                        )}
                                      </div>
                                    </td>
                                    <td className="py-2.5 px-3 whitespace-nowrap">
                                      <span
                                        className={`text-sm font-black tabular-nums ${
                                          d.isCheapest ? 'text-emerald-700' : 'text-[#00026E]'
                                        }`}
                                      >
                                        {formatPrice(d.price)}
                                      </span>
                                    </td>
                                    <td className="py-2.5 px-3 hidden sm:table-cell min-w-[120px]">
                                      <div className="h-2 w-full rounded-full bg-slate-200/80 overflow-hidden">
                                        <motion.div
                                          initial={{ width: 0 }}
                                          animate={{ width: `${Math.round(d.priceRatio * 100)}%` }}
                                          transition={{
                                            duration: 0.42,
                                            delay: Math.min(idx * 0.015, 0.25),
                                            ease: 'easeOut',
                                          }}
                                          className={`h-full rounded-full bg-gradient-to-r ${barGrad}`}
                                        />
                                      </div>
                                    </td>
                                    <td className="py-2.5 px-3 hidden md:table-cell whitespace-nowrap">
                                      {d.isSelected ? (
                                        <span className="rounded-md bg-blue-100 text-[#00026E] px-2 py-0.5 text-[10px] font-bold">
                                          Selected
                                        </span>
                                      ) : d.diffFromSelected < -0.01 ? (
                                        <span className="rounded-md bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-extrabold tabular-nums">
                                          Save {formatPrice(Math.abs(d.diffFromSelected))}
                                        </span>
                                      ) : d.diffFromSelected > 0.01 ? (
                                        <span className="rounded-md bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold tabular-nums">
                                          +{formatPrice(d.diffFromSelected)}
                                        </span>
                                      ) : (
                                        <span className="text-[10px] font-semibold text-slate-500">Same fare</span>
                                      )}
                                    </td>
                                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setExploreFaresModal(null);
                                          const nextParams = buildAdjustedDateParams(d.iso);
                                          setQuickDate(nextParams.departureDate);
                                          setQuickReturnDate(nextParams.returnDate);
                                          onReSearch(nextParams);
                                        }}
                                        className={`rounded-xl px-3 py-1.5 text-[11px] font-extrabold transition-all cursor-pointer ${
                                          d.isSelected
                                            ? 'bg-gradient-to-r from-[#00026E] to-blue-700 text-[#FCCD03] shadow-xs'
                                            : d.isCheapest
                                              ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-xs'
                                              : 'bg-blue-50 hover:bg-[#00026E] text-blue-700 hover:text-white border border-blue-200 hover:border-[#00026E]'
                                        }`}
                                      >
                                        {d.isSelected ? 'Viewing' : 'Select Date'}
                                      </button>
                                    </td>
                                  </motion.tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                        <div className="px-4 py-2 bg-slate-50 border-t border-slate-200/80 flex items-center justify-between text-[11px] text-slate-500 font-semibold shrink-0">
                          <span>Scroll vertically to compare all {exploreDateOptions.length} dates</span>
                          <span className="text-[#00026E] font-bold">Tap any row button to search immediately</span>
                        </div>
                      </motion.div>
                    ) : (
                      <motion.div
                        key={`explore-graph-${exploreRangeDays}-${searchParams.departureDate}`}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -8 }}
                        transition={{ duration: 0.22 }}
                        className="flex-1 min-h-0 flex flex-col rounded-2xl border border-blue-200/80 bg-white p-4 shadow-xs"
                      >
                        <div
                          ref={exploreGraphScrollRef}
                          className="mti-explore-scroll flex items-end gap-2.5 h-64 pt-8 pb-3 px-2 overflow-x-auto border-b border-slate-200"
                        >
                          {exploreDateOptions.map((d, idx) => {
                            const maxP = exploreStats?.maxItem.price ?? lowestFare * 1.25;
                            const minP = exploreStats?.minItem.price ?? lowestFare;
                            const ratio = maxP > minP ? (d.price - minP) / (maxP - minP) : 0.5;
                            const pct = Math.max(24, Math.min(96, Math.round(28 + ratio * 68)));
                            const barClass = d.isSelected
                              ? 'bg-gradient-to-t from-[#00026E] via-blue-600 to-[#FCCD03] ring-2 ring-[#FCCD03]'
                              : d.isCheapest
                                ? 'bg-gradient-to-t from-emerald-700 via-emerald-500 to-teal-300 mti-explore-bar-glow'
                                : d.tier === 'low'
                                  ? 'bg-gradient-to-t from-teal-700 via-cyan-500 to-sky-300'
                                  : d.tier === 'mid'
                                    ? 'bg-gradient-to-t from-blue-900 via-blue-600 to-sky-400'
                                    : 'bg-gradient-to-t from-indigo-900 via-amber-500 to-yellow-300';
                            return (
                              <div
                                key={d.iso}
                                className="flex flex-col items-center gap-1.5 h-full justify-end min-w-[54px] shrink-0 group"
                              >
                                <span
                                  className={`text-[9.5px] font-extrabold tabular-nums whitespace-nowrap ${
                                    d.isCheapest
                                      ? 'text-emerald-700'
                                      : d.isSelected
                                        ? 'text-[#00026E]'
                                        : 'text-slate-600 group-hover:text-[#00026E]'
                                  }`}
                                >
                                  {formatPrice(d.price)}
                                </span>
                                <motion.button
                                  type="button"
                                  aria-label={`Select ${d.weekdayShort} ${d.label} at ${formatPrice(d.price)}`}
                                  initial={{ height: 0 }}
                                  animate={{ height: `${pct}%` }}
                                  transition={{
                                    type: 'spring',
                                    stiffness: 180,
                                    damping: 22,
                                    delay: Math.min(idx * 0.015, 0.35),
                                  }}
                                  whileHover={{ scaleY: 1.04, originY: 1 }}
                                  onClick={() => {
                                    setExploreFaresModal(null);
                                    const nextParams = buildAdjustedDateParams(d.iso);
                                    setQuickDate(nextParams.departureDate);
                                    setQuickReturnDate(nextParams.returnDate);
                                    onReSearch(nextParams);
                                  }}
                                  className={`w-10 rounded-t-xl cursor-pointer transition-shadow group-hover:shadow-lg ${barClass}`}
                                />
                                <div className="text-center leading-tight">
                                  <span
                                    className={`block text-[9px] font-extrabold uppercase ${
                                      d.isSelected ? 'text-[#00026E]' : d.isCheapest ? 'text-emerald-700' : 'text-slate-500'
                                    }`}
                                  >
                                    {d.weekdayShort}
                                  </span>
                                  <span className="block text-[10px] font-bold text-slate-700 whitespace-nowrap">
                                    {d.label}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        <div className="pt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-semibold">
                          <span>Scroll horizontally or use Previous / Next buttons above to view all {exploreDateOptions.length} dates</span>
                          <div className="flex items-center gap-3">
                            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />Lowest</span>
                            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-[#FCCD03]" />Selected</span>
                            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-blue-600" />Standard</span>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}

interface FlightCheckoutViewProps {
  flight: FlightResult;
  fare: FlightFareOption;
  searchParams: FlightSearchParams;
  onBack: () => void;
  onRequireAuth: () => void;
  onProceedToPayment: (draftBooking: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>) => void;
  onPaidWithWallet?: (booking: Booking) => void;
  onOpenDeposit?: (suggestedAmountUsd?: number) => void;
}

export function FlightCheckoutView({
  flight,
  fare,
  searchParams,
  onBack,
  onRequireAuth,
  onProceedToPayment,
  onPaidWithWallet,
  onOpenDeposit,
}: FlightCheckoutViewProps) {
  const {
    firebaseUser,
    userProfile,
    userRole,
    walletBalance,
    refreshProfile,
    settings,
    promotions,
    formatPrice,
  } = useAuth();
  const agentPricingEligible = canViewAgentFlightPrices(userProfile, userRole, settings);
  const appliedAgentPercent = agentPricingEligible
    ? resolveEffectiveAgentDiscountPercent(
        settings.agentDiscountPercent ?? 6,
        userProfile?.agentCommissionPercent,
      )
    : 0;
  const [payingWithWallet, setPayingWithWallet] = useState(false);
  const [savedTravelers, setSavedTravelers] = useState<SavedTraveler[]>([]);
  const clampedInfants = Math.max(0, Math.min(searchParams.adults, searchParams.infants || 0));
  const totalPassengers = Math.max(1, searchParams.adults + (searchParams.children || 0) + clampedInfants);
  const travelerBreakdownLabel = formatTravelerBreakdownLabel({
    adults: searchParams.adults,
    children: searchParams.children,
    infants: clampedInfants,
  });
  const travelerFullSummary = formatTravelerFullSummary({
    adults: searchParams.adults,
    children: searchParams.children,
    infants: clampedInfants,
  });
  const [passengers, setPassengers] = useState<BookingPassenger[]>(() =>
    buildInitialPassengerList({
      count: totalPassengers,
      adults: searchParams.adults,
      children: searchParams.children,
      infants: clampedInfants,
      userProfile,
      fallbackEmailName: firebaseUser?.displayName || firebaseUser?.email?.split('@')[0],
    }),
  );
  const [email, setEmail] = useState(userProfile?.email || firebaseUser?.email || '');
  const [phone, setPhone] = useState(() => {
    const p = userProfile?.phone?.trim();
    return p ? p : '+880';
  });
  const [specialRemarks, setSpecialRemarks] = useState('');

  const [selectedPromoCode, setSelectedPromoCode] = useState('');
  const [manualPromoInput, setManualPromoInput] = useState('');
  const [promoFeedback, setPromoFeedback] = useState('');
  const [addons, setAddons] = useState({
    travelInsurance: false,
    refundProtection: false,
    baggageProtection: false,
    smsWeather: false,
  });
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [bookingScope, setBookingScope] = useState<'international' | 'domestic'>('international');
  const [error, setError] = useState('');

  React.useEffect(() => {
    setPassengers((prev) =>
      resizePassengerList(prev, totalPassengers, searchParams.adults, searchParams.children || 0, clampedInfants),
    );
  }, [totalPassengers, searchParams.adults, searchParams.children, clampedInfants]);

  React.useEffect(() => {
    if (firebaseUser) {
      void fetchUserTravelers(firebaseUser.uid).then(setSavedTravelers).catch(() => {});
    }
  }, [firebaseUser]);

  React.useEffect(() => {
    setPassengers((prev) => {
      if (prev.length === 0) return prev;
      const p0 = prev[0];
      const shouldHydrateName = !p0.firstName && (userProfile?.firstName || userProfile?.displayName);
      if (!shouldHydrateName && p0.passportNumber && p0.dob) return prev;
      const next0: BookingPassenger = {
        ...p0,
        firstName: (p0.firstName || userProfile?.firstName || userProfile?.displayName?.split(' ')[0] || '').toUpperCase(),
        lastName: (p0.lastName || userProfile?.lastName || userProfile?.displayName?.split(' ').slice(1).join(' ') || '').toUpperCase(),
        dob: p0.dob || userProfile?.dob || '',
        gender: p0.gender || userProfile?.gender || 'Male',
        nationality: p0.nationality || userProfile?.nationality || 'Bangladesh',
        passportNumber: (p0.passportNumber || userProfile?.passportNumber || '').toUpperCase(),
        passportExpiry: p0.passportExpiry || userProfile?.passportExpiry || '',
        passportCountry: p0.passportCountry || userProfile?.passportCountry || 'Bangladesh',
      };
      return [next0, ...prev.slice(1)];
    });
    if (!email && (userProfile?.email || firebaseUser?.email)) {
      setEmail(userProfile?.email || firebaseUser?.email || '');
    }
    if ((!phone || phone.trim() === '+880') && userProfile?.phone?.trim()) {
      setPhone(userProfile.phone.trim());
    }
  }, [userProfile, firebaseUser, email, phone]);

  const activePromo: Promotion | null = useMemo(
    () =>
      promotions.find(
        (p) => p.active && p.code.toUpperCase() === selectedPromoCode.toUpperCase(),
      ) ?? null,
    [promotions, selectedPromoCode],
  );

  const addonsTotalUsd =
    (addons.travelInsurance ? 3.5 : 0) +
    (addons.refundProtection ? 6 : 0) +
    (addons.baggageProtection ? 4.5 : 0) +
    (addons.smsWeather ? 0.5 : 0);

  const isDuffelOffer = Boolean(flight.duffelOfferId);
  const lowestFareTier = useMemo(() => {
    const sorted = [...(flight.fareOptions ?? [])].sort((a, b) => a.totalPrice - b.totalPrice);
    return sorted[0];
  }, [flight.fareOptions]);
  const isDefaultDuffelTier = !lowestFareTier || fare.id === lowestFareTier.id;

  const pricing = useMemo(
    () =>
      calculateFlightGroupFare({
        unitTotalPrice: fare.totalPrice,
        unitBaseFare: fare.baseFare,
        unitTaxFare: fare.taxFare,
        adults: searchParams.adults,
        children: searchParams.children,
        infants: clampedInfants,
        isDuffelOffer,
        duffelTotalAmount: flight.duffelTotalAmount,
        duffelBaseAmount: flight.duffelBaseAmount,
        duffelTaxAmount: flight.duffelTaxAmount,
        useExactDuffelAggregate: isDefaultDuffelTier,
        addonsTotal: addonsTotalUsd,
        promo: activePromo,
        applyAgentDiscount: agentPricingEligible && appliedAgentPercent > 0,
        agentDiscountPercent: appliedAgentPercent,
      }),
    [
      fare.totalPrice,
      fare.baseFare,
      fare.taxFare,
      searchParams.adults,
      searchParams.children,
      clampedInfants,
      isDuffelOffer,
      flight.duffelTotalAmount,
      flight.duffelBaseAmount,
      flight.duffelTaxAmount,
      isDefaultDuffelTier,
      addonsTotalUsd,
      activePromo,
      agentPricingEligible,
      appliedAgentPercent,
    ],
  );
  const travelersCount = pricing.totalCount;

  const flightPromos = useMemo(
    () =>
      promotions
        .filter((p) => p.active && !p.secret && (p.category === 'flight' || p.category === 'other'))
        .slice(0, 4),
    [promotions],
  );

  const handleApplyFlightCoupon = () => {
    const code = manualPromoInput.trim().toUpperCase();
    if (!code) {
      setSelectedPromoCode('');
      setPromoFeedback('');
      return;
    }
    const found = promotions.find((p) => p.active && p.code.toUpperCase() === code);
    if (!found) {
      setPromoFeedback('Invalid or expired promo code.');
      return;
    }
    const preEstimate = pricing.airfareTotal + addonsTotalUsd;
    if (calculatePromoDiscount(found, preEstimate) <= 0) {
      setPromoFeedback(`Minimum spend of $${found.minSpend ?? 0} required for ${found.code}.`);
      return;
    }
    setSelectedPromoCode(found.code);
    setPromoFeedback(found.secret ? `VIP code ${found.code} applied!` : `Promo ${found.code} applied!`);
  };

  const buildDraftPayload = (): Omit<Booking, 'id' | 'createdAt' | 'updatedAt'> => {
    const bookingRef = generateBookingRef();
    const addonDisplayMap: Record<string, string> = {
      travelInsurance: 'Travel Insurance',
      refundProtection: 'Refund Protection',
      baggageProtection: 'Baggage Protection',
      smsWeather: 'SMS & Weather Alerts',
    };
    const addonsList = Object.entries(addons)
      .filter(([, v]) => v)
      .map(([k]) => addonDisplayMap[k] || k)
      .join(', ');
    const upperPassengers: BookingPassenger[] = passengers.map((p) => ({
      ...p,
      firstName: (p.firstName || '').trim().toUpperCase(),
      lastName: (p.lastName || '').trim().toUpperCase(),
      passportNumber: p.passportNumber ? p.passportNumber.trim().toUpperCase() : undefined,
    }));
    const lead = upperPassengers[0];
    const fullName = `${lead.title} ${lead.firstName} ${lead.lastName}`.trim().toUpperCase();
    const routeChain = formatFlightRouteChain(flight);
    const asciiRouteChain = routeChain.replace(/→/g, '->').replace(/⇄/g, '<->');
    const flightNumbersSummary =
      flight.multiLegs && flight.multiLegs.length > 0
        ? flight.multiLegs.map((lg) => `${lg.origin}-${lg.destination}:${lg.flightNumber}`).join(', ')
        : `${flight.flightNumber}${flight.returnLeg ? ` / ${flight.returnLeg.flightNumber}` : ''}`;
    const lastMultiDate =
      flight.multiLegs && flight.multiLegs.length > 0
        ? flight.multiLegs[flight.multiLegs.length - 1].departureTime.split(' ')[0] || ''
        : '';
    const tripSummaryNote = flight.multiLegs?.length
      ? `Multi-City ${flight.multiLegs.length} Legs (${asciiRouteChain}).`
      : flight.returnLeg
        ? `Round Trip (${flight.departureTime} / Return ${flight.returnLeg.departureTime}).`
        : `One Way (${flight.departureTime} to ${flight.arrivalTime}).`;
    const ssrRemark = specialRemarks.trim() ? `SSR / Assistance: ${specialRemarks.trim()}` : '';
    const leadDocSummary = [
      lead.passportNumber ? `Passport: ${lead.passportNumber}` : '',
      lead.passportExpiry ? `Exp: ${lead.passportExpiry}` : '',
      lead.mealPreference && lead.mealPreference !== 'Standard' ? `Meal: ${lead.mealPreference}` : '',
      lead.seatPreference && lead.seatPreference !== 'Any' ? `Seat: ${lead.seatPreference}` : '',
    ]
      .filter(Boolean)
      .join(' | ');
    const combinedNotes = [tripSummaryNote, ssrRemark, leadDocSummary]
      .filter(Boolean)
      .join(' | ')
      .slice(0, 495);

    return {
      bookingRef,
      userId: firebaseUser?.uid || 'guest',
      customerName: fullName,
      customerEmail: (email.trim() || firebaseUser?.email || 'traveler@malihatravels.com').toLowerCase(),
      customerPhone: phone.trim(),
      bookingType: 'flight',
      title: `${flight.airline} (${routeChain})`.slice(0, 175),
      subtitle: `${flightNumbersSummary} · ${fare.tierName}${fare.rbd ? ` (${fare.rbd})` : ''}${fare.fareBasis ? ` · ${fare.fareBasis}` : ''} · ${fare.checkedBaggage}`.slice(0, 215),
      origin: (flight.multiLegs?.[0]?.origin || flight.origin).slice(0, 80),
      destination: (flight.multiLegs?.[flight.multiLegs.length - 1]?.destination || flight.destination).slice(0, 120),
      checkInDate: searchParams.departureDate.slice(0, 32),
      checkOutDate: (searchParams.returnDate || flight.returnDate || lastMultiDate || '').slice(0, 32),
      travelersCount,
      passengers: upperPassengers,
      baseAmount: pricing.baseAmount,
      markupAmount: pricing.markupAmount,
      taxAmount: pricing.taxAmount,
      discountAmount: pricing.discountAmount,
      totalAmount: pricing.totalAmount,
      currency: flight.currency || 'USD',
      provider: flight.provider,
      ticketDeliveryStatus: 'pending',
      promoCode:
        pricing.agentDiscountAmount > 0
          ? activePromo?.code
            ? `${activePromo.code} + AGENT-${pricing.agentAppliedPercent}%`
            : `AGENT-${pricing.agentAppliedPercent}%`
          : activePromo?.code || '',
      addonsSummary: addonsList,
      status: 'pending',
      paymentStatus: 'unpaid',
      notes: combinedNotes,
      itineraryMeta: buildFlightItineraryMeta(flight, fare),
    };
  };

  const handleConfirmBooking = () => {
    setError('');
    const payload = buildDraftPayload();
    setReviewModalOpen(false);
    onProceedToPayment(payload);
  };

  const handleIssueWithMainBalance = async () => {
    setError('');
    if (!firebaseUser) {
      setReviewModalOpen(false);
      onRequireAuth();
      return;
    }
    if (walletBalance + 0.01 < pricing.totalAmount) {
      setError('Insufficient Main Balance for this itinerary. Please add an Advance Deposit or use the Payment Gateway.');
      return;
    }
    const payload = buildDraftPayload();
    setPayingWithWallet(true);
    try {
      const res = await payBookingWithMainBalance({
        userId: firebaseUser.uid,
        userEmail: userProfile?.email || firebaseUser.email || payload.customerEmail,
        userName: userProfile?.displayName || payload.customerName,
        payableUsd: pricing.totalAmount,
        draftBooking: payload,
        note: `Issued via Main Balance (${payload.bookingRef})`,
      });
      await refreshProfile().catch(() => undefined);
      const nowIso = new Date().toISOString();
      const confirmedBooking: Booking = {
        ...payload,
        id: res.bookingId,
        status: 'confirmed',
        paymentStatus: 'paid',
        paymentMethod: WALLET_PAYMENT_LABEL,
        walletTxId: res.walletTxId,
        notes: [payload.notes, `Paid via Main Balance (Tx: ${res.walletTxId.toUpperCase()})`].filter(Boolean).join('\n'),
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      setReviewModalOpen(false);
      if (onPaidWithWallet) {
        onPaidWithWallet(confirmedBooking);
      } else {
        onProceedToPayment(confirmedBooking);
      }
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to issue booking with Main Balance.'));
    } finally {
      setPayingWithWallet(false);
    }
  };

  const handleOpenReview = () => {
    const manifestErr = validatePassengerManifest(passengers, {
      requireDob: true,
      requirePassport: isPassportRequiredForBookingScope(bookingScope),
      travelDate: searchParams.departureDate,
    });
    if (manifestErr) {
      setError(manifestErr);
      return;
    }
    const lead = passengers[0];
    const check = validateBookingInput({
      customerName: `${lead.firstName.trim()} ${lead.lastName.trim()}`,
      customerEmail: email.trim(),
      checkInDate: searchParams.departureDate,
      travelersCount,
    });
    if (!check.valid) {
      setError(check.errors[0]);
      return;
    }
    if (!phone.trim() || phone.trim().length < 6) {
      setError('Please enter a valid contact phone number.');
      return;
    }
    setError('');
    setReviewModalOpen(true);
  };

  return (
    <div className="mti-stage-animated bg-[#F5F7FA] min-h-screen py-8">
      <div className="max-w-[1180px] mx-auto px-4 sm:px-6">
        <button type="button" onClick={onBack} className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl bg-white border border-blue-200 px-3.5 py-2 text-xs font-bold text-[#00026E] hover:border-blue-500 mb-4 cursor-pointer">
          ← Back to Flight Results
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-5">
            {/* Review Your Booking */}
            <div className="mti-profile-card-colorful rounded-2xl border border-blue-200/80 p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <h2 className="text-base font-extrabold text-[#00026E]">Review Your Booking</h2>
                <span className="text-xs font-bold text-slate-600 tabular-nums">
                  {flight.multiLegs && flight.multiLegs.length > 0
                    ? `Multi-City (${flight.multiLegs.length} Legs) · `
                    : flight.returnLeg
                      ? 'Round Trip · '
                      : ''}
                  {fare.tierName}
                  {fare.fareBasis ? ` · ${fare.fareBasis}` : ''}
                  {typeof fare.seatsAvailable === 'number' ? ` · ${fare.seatsAvailable} Seats Left` : ''}
                </span>
              </div>
              <div className="mt-4 space-y-3">
                {flight.multiLegs && flight.multiLegs.length > 0 ? (
                  flight.multiLegs.map((mLeg, mIdx) => (
                    <div
                      key={`chk_mleg_${mIdx}`}
                      className={`flex flex-wrap items-center justify-between gap-4 ${mIdx > 0 ? 'pt-3 border-t border-dashed border-slate-200' : ''}`}
                    >
                      <div className="flex items-center gap-3">
                        <AirlineLogo code={mLeg.airlineCode} name={mLeg.airline} size="lg" />
                        <div>
                          <p className="text-sm font-extrabold text-[#00026E]">
                            {mLeg.legLabel || `Leg ${mIdx + 1}`}: {mLeg.origin} → {mLeg.destination} · {mLeg.airline} ({mLeg.flightNumber})
                          </p>
                          <p className="text-xs text-slate-500 mt-1 tabular-nums">
                            Departure: {mLeg.departureTime} · Duration: {formatDurationMinutes(mLeg.durationMinutes)} · Distance: {formatFlightDistance(resolveLegDistanceKm(mLeg), true)} · Baggage: {mLeg.checkedBaggage || fare.checkedBaggage}
                            {fare.rbd ? ` · Class ${fare.rbd}` : ''}
                          </p>
                          <p className="text-[11px] font-medium text-blue-800 mt-0.5">
                            {formatTerminalCorridorLabel(mLeg)}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <AirlineLogo code={flight.airlineCode} name={flight.airline} size="lg" />
                        <div>
                          <p className="text-sm font-extrabold text-[#00026E]">
                            {flight.returnLeg ? 'Outbound: ' : ''}
                            {flight.origin} → {flight.destination} · {flight.airline} ({flight.flightNumber})
                          </p>
                          <p className="text-xs text-slate-500 mt-1 tabular-nums">
                            Departure: {flight.departureTime} · Duration: {formatDurationMinutes(flight.durationMinutes)} · Distance: {formatFlightDistance(resolveLegDistanceKm(flight), true)} · Baggage: {fare.checkedBaggage}
                            {fare.rbd ? ` · Class ${fare.rbd}` : ''}
                          </p>
                          <p className="text-[11px] font-medium text-blue-800 mt-0.5">
                            {formatTerminalCorridorLabel(flight)}
                          </p>
                        </div>
                      </div>
                    </div>
                    {flight.returnLeg && (
                      <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-dashed border-slate-200">
                        <div className="flex items-center gap-3">
                          <AirlineLogo code={flight.returnLeg.airlineCode} name={flight.returnLeg.airline} size="lg" />
                          <div>
                            <p className="text-sm font-extrabold text-blue-800">
                              Return: {flight.returnLeg.origin} → {flight.returnLeg.destination} · {flight.returnLeg.airline} ({flight.returnLeg.flightNumber})
                            </p>
                            <p className="text-xs text-slate-500 mt-1 tabular-nums">
                              Return: {flight.returnLeg.departureTime} · Duration: {formatDurationMinutes(flight.returnLeg.durationMinutes)} · Distance: {formatFlightDistance(resolveLegDistanceKm(flight.returnLeg), true)} · Baggage: {fare.checkedBaggage}
                              {fare.rbd ? ` · Class ${fare.rbd}` : ''}
                            </p>
                            <p className="text-[11px] font-medium text-blue-800 mt-0.5">
                              {formatTerminalCorridorLabel(flight.returnLeg)}
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Hot Deals & Coupon Code */}
            <div className="mti-fare-list-bg rounded-2xl border border-blue-200/80 p-5 space-y-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-[#00026E] flex items-center gap-1.5">
                  <Tag className="h-4 w-4 text-[#00026E]" /> Hot Deals &amp; Coupon Code
                </h3>
                {activePromo && (
                  <span className="mti-check-pop rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700">
                    {activePromo.code} Active
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {flightPromos.map((p) => {
                  const active = selectedPromoCode.toUpperCase() === p.code.toUpperCase();
                  return (
                    <label
                      key={p.id}
                      data-selected={active ? 'true' : 'false'}
                      className={`mti-option-card rounded-xl border p-3.5 flex items-start gap-3 cursor-pointer ${
                        active ? 'border-[#00026E] bg-blue-50/50' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <input
                        type="radio"
                        name="promoRadio"
                        checked={active}
                        onChange={() => {
                          setSelectedPromoCode(p.code);
                          setManualPromoInput(p.code);
                          setPromoFeedback(`Promo ${p.code} applied!`);
                        }}
                        className="sr-only"
                      />
                      <span
                        className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                          active ? 'bg-[#00026E] border-[#00026E] text-[#FCCD03]' : 'border-slate-300 bg-white'
                        }`}
                      >
                        {active && <Check className="mti-check-pop h-3 w-3" />}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#00026E]">{p.title}</p>
                        <p className="text-[11px] font-mono font-bold text-slate-500 mt-0.5">Code: {p.code}</p>
                      </div>
                    </label>
                  );
                })}
              </div>

              <div className="flex gap-2.5">
                <div className="mti-field-box mti-input-colorful flex-1 relative rounded-xl">
                  <Sparkles className="h-4 w-4 text-blue-600/75 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={manualPromoInput}
                    onChange={(e) => setManualPromoInput(e.target.value)}
                    placeholder="Enter Coupon or VIP Code (e.g. DOMB1126)"
                    className="w-full min-h-[48px] rounded-xl bg-transparent pl-10 pr-3.5 py-2.5 text-sm font-mono font-bold uppercase text-slate-900 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleApplyFlightCoupon}
                  className="mti-btn-colorful rounded-xl bg-gradient-to-r from-[#00026E] to-blue-700 hover:brightness-110 px-6 py-2.5 text-sm font-extrabold text-white cursor-pointer shrink-0"
                >
                  Apply
                </button>
              </div>
              {promoFeedback && (
                <p className={`mti-panel-enter text-xs font-semibold ${activePromo ? 'text-emerald-700' : 'text-rose-600'}`}>
                  {promoFeedback}
                </p>
              )}
            </div>

            {/* Enter Traveller Details */}
            <div className="mti-fare-list-bg rounded-2xl border border-blue-200/80 p-5 sm:p-6 space-y-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-extrabold text-[#00026E]">
                    Enter Traveller Details ({passengers.length} {passengers.length === 1 ? 'Passenger' : 'Passengers'})
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                    {travelerFullSummary} — Given Name &amp; Surname automatically format in CAPITAL LETTERS matching passport / NID.
                  </p>
                </div>
              </div>

              <PassengerManifestForm
                passengers={passengers}
                onChange={setPassengers}
                savedTravelers={savedTravelers}
                travelDate={searchParams.departureDate}
                requireDob
                requirePassport={isPassportRequiredForBookingScope(bookingScope)}
                bookingScope={bookingScope}
                onBookingScopeChange={(nextScope) => {
                  setBookingScope(nextScope);
                  if (error) setError('');
                }}
                showFlightPreferences
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-200/70">
                <div>
                  <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">Confirmation Email *</label>
                  <div className="mti-field-box mti-input-colorful relative rounded-xl">
                    <Mail className="h-4 w-4 text-blue-600/75 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="traveler@example.com"
                      className="w-full min-h-[48px] rounded-xl bg-transparent pl-10 pr-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">Contact Phone Number *</label>
                  <div className="mti-field-box mti-input-colorful relative rounded-xl">
                    <Phone className="h-4 w-4 text-blue-600/75 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPhone(val.trim() === '' ? '+880' : val);
                      }}
                      placeholder="+880 1XXX-XXXXXX"
                      className="w-full min-h-[48px] rounded-xl bg-transparent pl-10 pr-3.5 py-2.5 text-sm font-bold tabular-nums text-[#00026E] focus:outline-none"
                    />
                  </div>
                  <p className="text-[10px] font-semibold text-slate-500 mt-1">
                    Default Bangladesh country code <span className="font-mono font-bold text-[#00026E]">+880</span> pre-filled for SMS e-ticket alerts.
                  </p>
                </div>
                <div className="sm:col-span-2 space-y-3 pt-2 border-t border-slate-200/70">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <label className="block text-sm font-extrabold text-[#00026E]">
                        Wheelchair &amp; Special Assistance Requests (Optional)
                      </label>
                      <p className="text-[11px] font-medium text-slate-600 mt-0.5">
                        Select any airline SSR assistance boxes below — all chosen requests attach to your booking &amp; E-Ticket PDF.
                      </p>
                    </div>
                    {specialRemarks.trim() && (
                      <button
                        type="button"
                        onClick={() => setSpecialRemarks('')}
                        className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        Clear All
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 gap-2.5">
                    {(
                      [
                        {
                          code: 'WCHR',
                          label: 'Wheelchair — Ramp / Gate',
                          desc: 'Walks short distances; needs chair across terminal & ramp',
                          token: 'WCHR (Wheelchair - Ramp)',
                          icon: Accessibility,
                          accent: 'from-blue-600 to-indigo-600',
                        },
                        {
                          code: 'WCHS',
                          label: 'Wheelchair — Cabin Steps',
                          desc: 'Cannot climb stairs; assistance up/down boarding steps',
                          token: 'WCHS (Wheelchair - Steps)',
                          icon: Accessibility,
                          accent: 'from-indigo-600 to-violet-600',
                        },
                        {
                          code: 'WCHC',
                          label: 'Wheelchair — Full Cabin Seat',
                          desc: 'Immobile traveler; full assist right to aircraft seat',
                          token: 'WCHC (Wheelchair - Cabin)',
                          icon: Accessibility,
                          accent: 'from-violet-600 to-purple-600',
                        },
                        {
                          code: 'MAAS',
                          label: 'Meet & Assist / Elderly Care',
                          desc: 'Airport escort through check-in, immigration & boarding',
                          token: 'MAAS (Meet & Assist)',
                          icon: HeartHandshake,
                          accent: 'from-teal-600 to-emerald-600',
                        },
                        {
                          code: 'BSCT',
                          label: 'Baby Bassinet Request',
                          desc: 'Bulkhead bassinet cot request for lap infant (<2 yrs)',
                          token: 'BSCT (Baby Bassinet)',
                          icon: Baby,
                          accent: 'from-sky-500 to-cyan-600',
                        },
                        {
                          code: 'SEAT',
                          label: 'Adjacent Family Seats',
                          desc: 'Request seats together for adults, children & infants',
                          token: 'Adjacent Seats',
                          icon: Armchair,
                          accent: 'from-amber-500 to-orange-500',
                        },
                        {
                          code: 'BLND',
                          label: 'Visual Assistance',
                          desc: 'Guided support for blind or visually impaired passengers',
                          token: 'BLND (Visual Assistance)',
                          icon: EyeOff,
                          accent: 'from-slate-600 to-slate-800',
                        },
                        {
                          code: 'DEAF',
                          label: 'Hearing Assistance',
                          desc: 'Visual gate & boarding alerts for deaf travelers',
                          token: 'DEAF (Hearing Assistance)',
                          icon: EarOff,
                          accent: 'from-cyan-600 to-blue-700',
                        },
                        {
                          code: 'MEDA',
                          label: 'Medical Assistance',
                          desc: 'Special medical clearance or mobility equipment notice',
                          token: 'MEDA (Medical Assistance)',
                          icon: Stethoscope,
                          accent: 'from-rose-500 to-red-600',
                        },
                        {
                          code: 'CORP',
                          label: 'Corporate Billing Desk',
                          desc: 'Priority invoice, GST/TIN & corporate desk support',
                          token: 'Corporate Billing Desk',
                          icon: Building2,
                          accent: 'from-[#00026E] to-blue-700',
                        },
                      ] as const
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const active = specialRemarks.toLowerCase().includes(opt.token.toLowerCase());
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          data-selected={active ? 'true' : 'false'}
                          onClick={() => {
                            const parts = specialRemarks
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean);
                            const nextParts = active
                              ? parts.filter((s) => s.toLowerCase() !== opt.token.toLowerCase())
                              : [...parts, opt.token];
                            setSpecialRemarks(nextParts.join(', '));
                          }}
                          className={`mti-option-card group relative rounded-xl border p-3 text-left flex items-start gap-3 transition-all cursor-pointer ${
                            active
                              ? 'border-[#00026E] bg-gradient-to-br from-blue-50/90 via-white to-indigo-50/80 ring-2 ring-[#00026E]/15 shadow-xs'
                              : 'border-slate-200/90 bg-white hover:border-blue-400 hover:bg-blue-50/20'
                          }`}
                        >
                          <span
                            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${opt.accent} text-white shadow-xs transition-transform group-hover:scale-105`}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-extrabold tracking-tight text-[#00026E]">
                                {opt.label}
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-extrabold tracking-wider ${
                                  active
                                    ? 'bg-[#00026E] text-[#FCCD03]'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {opt.code}
                              </span>
                            </span>
                            <span className="block text-[11px] leading-snug text-slate-600 mt-0.5">
                              {opt.desc}
                            </span>
                          </span>
                          <span
                            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border mt-0.5 transition-colors ${
                              active
                                ? 'bg-[#00026E] border-[#00026E] text-[#FCCD03]'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {active && <Check className="mti-check-pop h-3.5 w-3.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      Selected Requests &amp; Additional Desk Notes
                    </label>
                    <div className="mti-field-box mti-input-colorful relative rounded-xl">
                      <MessageSquare className="h-4 w-4 text-blue-600/75 absolute left-3.5 top-3.5 pointer-events-none" />
                      <textarea
                        rows={2}
                        maxLength={280}
                        value={specialRemarks}
                        onChange={(e) => setSpecialRemarks(e.target.value)}
                        placeholder="Selected assistance boxes appear here — or add custom airline / medical / bassinet notes..."
                        className="w-full rounded-xl bg-transparent pl-10 pr-3.5 py-2.5 text-sm font-semibold leading-relaxed text-[#00026E] placeholder:font-normal placeholder:text-slate-400 focus:outline-none resize-none"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Protection Add-ons */}
            <div className="mti-fare-list-bg rounded-2xl border border-blue-200/80 p-5 space-y-3 shadow-xs">
              <h3 className="text-base font-extrabold text-[#00026E] flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-[#00026E]" /> Travel Protection &amp; Flight Ancillaries
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  [
                    ['travelInsurance', 'Travel Insurance Coverage', 'Medical & delay shield abroad', 3.5],
                    ['refundProtection', '100% Refund Protection', 'Emergency cancellation coverage', 6],
                    ['baggageProtection', 'Lost Baggage Protection', 'Priority bag tracking & payout', 4.5],
                    ['smsWeather', 'SMS Flight & Weather Alerts', 'Real-time gate & schedule SMS', 0.5],
                  ] as const
                ).map(([key, label, sub, priceUsd]) => {
                  const active = addons[key];
                  return (
                    <label
                      key={key}
                      data-selected={active ? 'true' : 'false'}
                      className={`mti-option-card flex items-center justify-between gap-3 rounded-xl border p-4 cursor-pointer ${
                        active ? 'border-[#00026E] bg-blue-50/55' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => setAddons({ ...addons, [key]: !active })}
                        className="sr-only"
                      />
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                            active ? 'bg-[#00026E] border-[#00026E] text-[#FCCD03]' : 'border-slate-300 bg-white'
                          }`}
                        >
                          {active && <Check className="mti-check-pop h-3.5 w-3.5" />}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs font-extrabold text-[#00026E] truncate">{label}</span>
                          <span className="block text-[11px] text-slate-500 truncate">{sub}</span>
                        </span>
                      </span>
                      <span className="text-xs font-extrabold text-[#00026E] tabular-nums shrink-0">
                        +{formatPrice(priceUsd)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {error && (
              <div className="mti-panel-enter rounded-xl bg-rose-50 border border-rose-200 p-4 text-sm font-semibold text-rose-800">{error}</div>
            )}

            {/* Primary Submit CTA Strictly Below the Traveler & Ancillaries Form */}
            <div className="mti-profile-card-colorful rounded-2xl border border-blue-200/90 p-5 sm:p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="relative z-10 space-y-1">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  Step 2 of 3 · Verify Manifest &amp; Choose Settlement
                </p>
                <p className="text-lg sm:text-xl font-black text-[#00026E] tabular-nums">
                  Total Payable: {formatPrice(pricing.totalAmount, flight.currency)}
                </p>
                <p className="text-xs text-slate-600">
                  Review full itinerary, terminal details, and choose Main Balance instant issue or Payment Gateway.
                </p>
              </div>
              <button
                type="button"
                onClick={handleOpenReview}
                className="mti-cta-sheen mti-btn-colorful relative z-10 w-full sm:w-auto rounded-xl bg-gradient-to-r from-[#FCCD03] via-amber-300 to-[#FCCD03] hover:from-amber-300 hover:to-[#FCCD03] px-7 py-3.5 text-sm font-extrabold text-[#00026E] shadow-lg inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Review &amp; Proceed to Payment</span>
              </button>
            </div>
          </div>

          {/* Sticky Right Fare Summary & Main Balance Card */}
          <aside className="lg:col-span-4 space-y-4">
            <div className="sticky top-20 space-y-4">
              <div className="mti-price-box-animated rounded-2xl p-5 space-y-4 shadow-md">
                <h3 className="relative z-10 text-base font-extrabold text-[#00026E] border-b border-blue-200/70 pb-3">
                  Fare Summary
                </h3>
                <div className="relative z-10 space-y-2.5 text-xs text-slate-700">
                  <div className="rounded-lg bg-white/80 border border-blue-100 px-3 py-2 text-[11px] font-bold text-[#00026E] flex items-center justify-between gap-2">
                    <span>Travelers</span>
                    <span className="tabular-nums">{travelersCount} Pax ({travelerBreakdownLabel})</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Base Airfare ({travelersCount} Traveler{travelersCount > 1 ? 's' : ''})</span>
                    <span className="font-bold text-slate-900 tabular-nums">{formatPrice(pricing.baseAmount, flight.currency)}</span>
                  </div>
                  {pricing.agentDiscountAmount > 0 && (
                    <>
                      <div className="flex justify-between text-emerald-700 font-bold">
                        <span>Agent Discount (-{pricing.agentAppliedPercent}% on Base)</span>
                        <span className="tabular-nums">-{formatPrice(pricing.agentDiscountAmount, flight.currency)}</span>
                      </div>
                      <div className="flex justify-between text-emerald-900 font-semibold">
                        <span>Agent Net Base</span>
                        <span className="tabular-nums">{formatPrice(pricing.agentBaseAmount, flight.currency)}</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between">
                    <span>Taxes &amp; Carrier Fees</span>
                    <span className="font-bold text-slate-900 tabular-nums">{formatPrice(pricing.taxAmount, flight.currency)}</span>
                  </div>
                  {pricing.infantLapTotal > 0 && (
                    <p className="text-[10px] font-medium text-sky-700 -mt-1">
                      Includes {pricing.infantsCount} lap infant fare ({formatPrice(pricing.infantLapTotal, flight.currency)}).
                    </p>
                  )}
                  {pricing.addonsAmount > 0 && (
                    <div className="flex justify-between">
                      <span>Optional Protection Add-ons</span>
                      <span className="font-bold text-slate-900 tabular-nums">{formatPrice(pricing.addonsAmount, flight.currency)}</span>
                    </div>
                  )}
                  {pricing.promoDiscountAmount > 0 && (
                    <div className="flex justify-between text-emerald-700 font-bold">
                      <span>Promo Discount ({activePromo?.code})</span>
                      <span className="tabular-nums">-{formatPrice(pricing.promoDiscountAmount, flight.currency)}</span>
                    </div>
                  )}
                  <div className="pt-3 border-t border-blue-200 flex justify-between items-center text-sm font-extrabold text-[#00026E]">
                    <span>{pricing.agentDiscountAmount > 0 ? 'Final Agent Net Total' : 'Total Payable'}</span>
                    <span className="text-xl font-black tabular-nums">{formatPrice(pricing.totalAmount, flight.currency)}</span>
                  </div>
                  <p className="text-[10px] font-semibold text-emerald-700 flex items-center gap-1">
                    <CheckCircle2 className="h-3 w-3 shrink-0" />
                    <span>
                      {pricing.agentDiscountAmount > 0
                        ? 'Agent Net locked: (Base − %) + Taxes = Booking Total'
                        : 'Exact match with selected search fare (zero hidden markup)'}
                    </span>
                  </p>
                </div>
              </div>

              {/* Main Balance Preview Card */}
              <div className="mti-fare-list-bg rounded-2xl border border-indigo-200/90 p-5 space-y-3 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#00026E]">
                    <Wallet className="h-4 w-4 text-blue-600" />
                    Main Balance
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
                      firebaseUser && walletBalance + 0.01 >= pricing.totalAmount
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {!firebaseUser
                      ? 'Sign In Needed'
                      : walletBalance + 0.01 >= pricing.totalAmount
                        ? 'Ready for Instant Issue'
                        : 'Top-Up Available'}
                  </span>
                </div>
                <p className="text-xl font-black text-[#00026E] tabular-nums">
                  {formatPrice(firebaseUser ? walletBalance : 0)}
                </p>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  {firebaseUser && walletBalance + 0.01 >= pricing.totalAmount
                    ? 'Your Advance Deposit Main Balance covers this booking completely for 1-click confirmed issuance inside the Review step.'
                    : 'Deposit advance funds to your MTI Main Balance anytime, or combine/pay directly via cards, MFS, and bank transfer.'}
                </p>
                {onOpenDeposit && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenDeposit(
                        Math.max(10, Math.ceil((pricing.totalAmount - (firebaseUser ? walletBalance : 0)) * 100) / 100),
                      )
                    }
                    className="mti-option-card w-full rounded-xl border border-blue-300 bg-white hover:border-[#00026E] py-2 text-xs font-extrabold text-[#00026E] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5 text-blue-600" />
                    <span>Add Advance Deposit</span>
                  </button>
                )}
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* Enlarged, Detailed Review & Direct Settlement Modal (Viewport Portal) */}
      {reviewModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="flight-review-modal-title"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/65 backdrop-blur-[3px] p-3 sm:p-5 overflow-hidden"
          onClick={() => !payingWithWallet && setReviewModalOpen(false)}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 330, damping: 26 }}
            className="mti-modal-colorful w-full max-w-3xl max-h-[90dvh] rounded-2xl flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mti-colorful-top-ribbon shrink-0" aria-hidden="true" />
            <div className="mti-drawer-header-colorful text-white px-6 py-4 sm:py-5 flex items-start justify-between gap-4 shrink-0">
              <div className="relative z-10 min-w-0">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#FCCD03] flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" />
                  Final Pre-Payment Verification · {formatFlightRouteChain(flight)}
                </p>
                <h3 id="flight-review-modal-title" className="text-lg sm:text-xl font-extrabold text-white mt-0.5">
                  Review Complete Flight, Traveler &amp; Payment Details
                </h3>
                <p className="text-xs text-blue-100 mt-0.5">
                  Confirm every traveler name, DOB, passport ID, and segment matches your government documents before issuing or paying.
                </p>
              </div>
              <button
                type="button"
                disabled={payingWithWallet}
                onClick={() => setReviewModalOpen(false)}
                aria-label="Close review modal"
                className="relative z-10 p-2 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-7 space-y-5 text-xs">
              {/* Flight Legs & Fare Basis Details */}
              <div className="mti-profile-card-colorful rounded-2xl border border-blue-200 p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 pb-2.5">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#00026E] flex items-center gap-1.5">
                    <Plane className="h-4 w-4 text-blue-600" />
                    Flight Segments &amp; Fare Rules
                  </h4>
                  <span className="rounded-lg bg-[#00026E] text-[#FCCD03] px-2.5 py-1 text-[10px] font-extrabold">
                    {fare.tierName}{fare.rbd ? ` · Class ${fare.rbd}` : ''}{fare.fareBasis ? ` · ${fare.fareBasis}` : ''}
                  </span>
                </div>

                {flight.multiLegs && flight.multiLegs.length > 0 ? (
                  flight.multiLegs.map((leg, lIdx) => (
                    <div key={`rev_mleg_${lIdx}`} className="rounded-xl bg-white/95 border border-blue-100 p-3.5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <AirlineLogo code={leg.airlineCode} name={leg.airline} size="sm" />
                          <strong className="text-sm text-[#00026E]">
                            {leg.legLabel || `Leg ${lIdx + 1}`}: {leg.origin} → {leg.destination}
                          </strong>
                          <span className="font-mono font-bold text-slate-600">({leg.flightNumber})</span>
                        </div>
                        <span className="font-bold text-slate-600 tabular-nums">
                          {formatDurationMinutes(leg.durationMinutes)} · {formatFlightDistance(resolveLegDistanceKm(leg), true)}
                        </span>
                      </div>
                      <p className="text-slate-600 tabular-nums">
                        <strong>Departure:</strong> {leg.departureTime} → <strong>Arrival:</strong> {leg.arrivalTime}
                      </p>
                      <p className="text-[11px] text-blue-800 font-medium">{formatTerminalCorridorLabel(leg)}</p>
                      <p className="text-[11px] text-slate-500">
                        Baggage: <strong>{leg.checkedBaggage || fare.checkedBaggage}</strong> · Carry-On: {fare.carryOn}
                      </p>
                    </div>
                  ))
                ) : (
                  <div className="space-y-2.5">
                    <div className="rounded-xl bg-white/95 border border-blue-100 p-3.5 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <AirlineLogo code={flight.airlineCode} name={flight.airline} size="sm" />
                          <strong className="text-sm text-[#00026E]">
                            {flight.returnLeg ? 'Outbound: ' : ''}
                            {flight.origin} → {flight.destination} · {flight.airline}
                          </strong>
                          <span className="font-mono font-bold text-slate-600">({flight.flightNumber})</span>
                        </div>
                        <span className="font-bold text-slate-600 tabular-nums">
                          {formatDurationMinutes(flight.durationMinutes)} · {formatFlightDistance(resolveLegDistanceKm(flight), true)}
                        </span>
                      </div>
                      <p className="text-slate-600 tabular-nums">
                        <strong>Departure:</strong> {flight.departureTime} → <strong>Arrival:</strong> {flight.arrivalTime} · <strong>Aircraft:</strong> {flight.aircraft}
                      </p>
                      <p className="text-[11px] text-blue-800 font-medium">{formatTerminalCorridorLabel(flight)}</p>
                      <p className="text-[11px] text-slate-500">
                        Checked: <strong>{fare.checkedBaggage}</strong> · Carry-On: <strong>{fare.carryOn}</strong> · {fare.refundable ? 'Refundable' : 'Standard Fare Rule'}
                      </p>
                    </div>
                    {flight.returnLeg && (
                      <div className="rounded-xl bg-white/95 border border-blue-100 p-3.5 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <AirlineLogo code={flight.returnLeg.airlineCode} name={flight.returnLeg.airline} size="sm" />
                            <strong className="text-sm text-blue-800">
                              Return: {flight.returnLeg.origin} → {flight.returnLeg.destination} · {flight.returnLeg.airline}
                            </strong>
                            <span className="font-mono font-bold text-slate-600">({flight.returnLeg.flightNumber})</span>
                          </div>
                          <span className="font-bold text-slate-600 tabular-nums">
                            {formatDurationMinutes(flight.returnLeg.durationMinutes)} · {formatFlightDistance(resolveLegDistanceKm(flight.returnLeg), true)}
                          </span>
                        </div>
                        <p className="text-slate-600 tabular-nums">
                          <strong>Departure:</strong> {flight.returnLeg.departureTime} → <strong>Arrival:</strong> {flight.returnLeg.arrivalTime}
                        </p>
                        <p className="text-[11px] text-blue-800 font-medium">{formatTerminalCorridorLabel(flight.returnLeg)}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Traveler Manifest Cards */}
              <div className="mti-fare-list-bg rounded-2xl border border-indigo-200 p-4 sm:p-5 space-y-3">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#00026E] flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-blue-600" />
                  Passenger Manifest ({passengers.length} {passengers.length === 1 ? 'Traveler' : 'Travelers'})
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {passengers.map((p, idx) => (
                    <div key={`rev_p_${idx}`} className="rounded-xl bg-white border border-slate-200 p-3.5 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-extrabold text-[#00026E]">
                          {idx + 1}. {p.title} {p.firstName} {p.lastName}
                        </p>
                        <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-extrabold text-[#00026E]">
                          {p.paxType}
                        </span>
                      </div>
                      <p className="text-slate-600 tabular-nums">
                        <strong>DOB:</strong> {p.dob || '—'} · <strong>Gender:</strong> {p.gender || '—'}
                      </p>
                      <p className="text-slate-600">
                        <strong>Nationality:</strong> {p.nationality || '—'} · <strong>Issuing:</strong> {p.passportCountry || p.nationality || '—'}
                      </p>
                      <p className="font-mono text-slate-700">
                        <strong>Passport / ID:</strong> {p.passportNumber || 'Not Provided'}
                        {p.passportExpiry ? ` (Exp: ${p.passportExpiry})` : ''}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Seat: {p.seatPreference || 'Any'} · Meal: {p.mealPreference || 'Standard'}
                        {p.frequentFlyer ? ` · FFN: ${p.frequentFlyer}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Contact, Protection & Price Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-white border border-slate-200 p-4 space-y-2">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#00026E]">
                    Contact &amp; Special Remarks
                  </h4>
                  <p className="text-slate-700"><strong>Email:</strong> {email}</p>
                  <p className="text-slate-700 tabular-nums"><strong>Phone:</strong> {phone}</p>
                  {specialRemarks.trim() && (
                    <p className="text-slate-600"><strong>Remarks:</strong> {specialRemarks}</p>
                  )}
                  <p className="text-slate-600">
                    <strong>Protection Add-ons:</strong>{' '}
                    {Object.entries(addons).filter(([, v]) => v).map(([k]) => k).join(', ') || 'None selected'}
                  </p>
                </div>

                <div className="mti-price-box-animated rounded-2xl p-4 space-y-2">
                  <h4 className="relative z-10 text-xs font-extrabold uppercase tracking-wider text-[#00026E]">
                    Payment &amp; Main Balance Summary
                  </h4>
                  <div className="relative z-10 flex justify-between text-slate-700">
                    <span>Base Airfare ({travelersCount} Pax)</span>
                    <span className="font-bold tabular-nums">
                      {formatPrice(pricing.baseAmount, flight.currency)}
                    </span>
                  </div>
                  {pricing.agentDiscountAmount > 0 && (
                    <div className="relative z-10 flex justify-between text-emerald-700 font-bold">
                      <span>Agent Discount (-{pricing.agentAppliedPercent}% on Base)</span>
                      <span className="tabular-nums">-{formatPrice(pricing.agentDiscountAmount, flight.currency)}</span>
                    </div>
                  )}
                  <div className="relative z-10 flex justify-between text-slate-700">
                    <span>Taxes &amp; Carrier Fees</span>
                    <span className="font-bold tabular-nums">
                      {formatPrice(pricing.taxAmount, flight.currency)}
                    </span>
                  </div>
                  {pricing.addonsAmount > 0 && (
                    <div className="relative z-10 flex justify-between text-slate-700">
                      <span>Optional Add-ons</span>
                      <span className="font-bold tabular-nums">
                        {formatPrice(pricing.addonsAmount, flight.currency)}
                      </span>
                    </div>
                  )}
                  {pricing.promoDiscountAmount > 0 && (
                    <div className="relative z-10 flex justify-between text-emerald-700 font-bold">
                      <span>Promo Discount ({activePromo?.code})</span>
                      <span className="tabular-nums">-{formatPrice(pricing.promoDiscountAmount, flight.currency)}</span>
                    </div>
                  )}
                  <div className="relative z-10 flex justify-between items-center pt-2 border-t border-blue-200 text-sm font-black text-[#00026E]">
                    <span>{pricing.agentDiscountAmount > 0 ? 'Final Agent Net Total' : 'Total Payable'}</span>
                    <span className="text-lg tabular-nums">{formatPrice(pricing.totalAmount, flight.currency)}</span>
                  </div>
                  <div className="relative z-10 pt-2 border-t border-blue-200/70 flex items-center justify-between text-[11px]">
                    <span className="font-bold text-slate-700">Your Main Balance:</span>
                    <span className="font-extrabold text-[#00026E] tabular-nums">
                      {formatPrice(firebaseUser ? walletBalance : 0)}
                    </span>
                  </div>
                  {firebaseUser && walletBalance + 0.01 < pricing.totalAmount && (
                    <p className="relative z-10 text-[11px] font-semibold text-amber-800">
                      Shortfall of {formatPrice(Math.max(0, pricing.totalAmount - walletBalance))} for Main Balance issue — pay via Gateway or{' '}
                      {onOpenDeposit && (
                        <button
                          type="button"
                          onClick={() => {
                            setReviewModalOpen(false);
                            onOpenDeposit(Math.max(10, Math.ceil((pricing.totalAmount - walletBalance) * 100) / 100));
                          }}
                          className="underline font-extrabold text-[#00026E] cursor-pointer"
                        >
                          Add Advance Deposit
                        </button>
                      )}
                      .
                    </p>
                  )}
                </div>
              </div>

              {error && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800">
                  {error}
                </div>
              )}
            </div>

            {/* Pinned Multi-Option Settlement Footer */}
            <div className="mti-drawer-footer-colorful shrink-0 border-t border-blue-200 px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2.5">
              <button
                type="button"
                disabled={payingWithWallet}
                onClick={() => setReviewModalOpen(false)}
                className="mti-option-card relative z-10 rounded-xl border border-slate-300 bg-white hover:border-[#00026E] px-4 py-2.5 text-xs font-extrabold text-slate-700 cursor-pointer disabled:opacity-50"
              >
                ← Edit Details
              </button>

              <div className="relative z-10 flex flex-wrap items-center gap-2.5">
                {firebaseUser && walletBalance + 0.01 >= pricing.totalAmount ? (
                  <button
                    type="button"
                    disabled={payingWithWallet}
                    onClick={() => void handleIssueWithMainBalance()}
                    className="mti-btn-colorful mti-cta-sheen rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 px-5 py-2.5 text-xs sm:text-sm font-extrabold text-white inline-flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-60"
                  >
                    {payingWithWallet ? <InlineSpinner size="xs" tone="gold" /> : <Wallet className="h-4 w-4 text-[#FCCD03]" />}
                    <span>
                      {payingWithWallet
                        ? 'Issuing Booking...'
                        : `Confirm & Issue with Main Balance`}
                    </span>
                  </button>
                ) : (
                  onOpenDeposit && (
                    <button
                      type="button"
                      onClick={() => {
                        setReviewModalOpen(false);
                        onOpenDeposit(Math.max(10, Math.ceil((pricing.totalAmount - (firebaseUser ? walletBalance : 0)) * 100) / 100));
                      }}
                      className="mti-option-card rounded-xl border border-blue-300 bg-white hover:border-[#00026E] px-4 py-2.5 text-xs font-extrabold text-[#00026E] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Wallet className="h-3.5 w-3.5 text-blue-600" />
                      <span>Add Advance Deposit</span>
                    </button>
                  )
                )}

                <button
                  type="button"
                  disabled={payingWithWallet}
                  onClick={handleConfirmBooking}
                  className="mti-btn-colorful mti-cta-sheen rounded-xl bg-gradient-to-r from-[#00026E] via-blue-700 to-indigo-700 px-5 py-2.5 text-xs sm:text-sm font-extrabold text-white inline-flex items-center gap-2 shadow-md cursor-pointer disabled:opacity-60"
                >
                  <CreditCard className="h-4 w-4 text-[#FCCD03]" />
                  <span>Proceed to Payment Gateway</span>
                </button>
              </div>
            </div>
          </motion.div>
        </div>,
        document.body,
      )}
    </div>
  );
}
