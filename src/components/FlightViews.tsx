import React, { useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  Award,
  Bookmark,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Cpu,
  CreditCard,
  Eye,
  EyeOff,
  Globe,
  Info,
  Layers,
  Luggage,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Plane,
  Plus,
  Radio,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Trash2,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { buildChannelFaresForFlight } from '../lib/apihiver.ts';
import {
  calculateAgentFlightFare,
  calculateBookingPricing,
  calculatePromoDiscount,
  canViewAgentFlightPrices,
  formatUserFacingError,
  generateBookingRef,
  validateBookingInput,
  WALLET_PAYMENT_LABEL,
} from '../lib/businessLogic.ts';
import { fetchUserTravelers, payBookingWithMainBalance } from '../lib/firestoreService.ts';
import { buildFlightItineraryMeta } from '../lib/eticketPdf.ts';
import { formatFlightDistance, resolveFlightSegmentDistance } from '../lib/iataDirectory.ts';
import { formatDurationMinutes } from '../lib/travelNormalizers.ts';
import type {
  Booking,
  BookingPassenger,
  FlightChannelFare,
  FlightFareOption,
  FlightResult,
  FlightScope,
  GdsBookingClassAvailability,
  GdsChannelKey,
  Promotion,
  SavedTraveler,
  SearchEngineMeta,
} from '../lib/types.ts';
import { AirlineLogo } from './AirlineLogo.tsx';
import { FloatingPopover } from './AnimatedFormControls.tsx';
import { AviationLoader, InlineSpinner } from './BrandEmblems.tsx';
import {
  buildInitialPassengerList,
  PassengerManifestForm,
  validatePassengerManifest,
} from './PassengerManifestForm.tsx';
import { FlightLocationCombobox, TravelDatePicker } from './SearchControls.tsx';
import type { FlightSearchParams } from './HomeStorefront.tsx';

const DOMESTIC_AIRPORT_CODES = new Set(['DAC', 'CXB', 'CGP', 'ZYL', 'SPD', 'JSR', 'BZL', 'RJH']);

function resolveFlightScope(f: FlightResult): FlightScope {
  if (f.flightScope) return f.flightScope;
  return DOMESTIC_AIRPORT_CODES.has(f.origin.toUpperCase()) &&
    DOMESTIC_AIRPORT_CODES.has(f.destination.toUpperCase())
    ? 'domestic'
    : 'international';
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
  onReSearch,
  onSelectFare,
  onOpenAuth,
}: FlightResultsViewProps) {
  const { firebaseUser, userProfile, userRole, promotions, settings, formatPrice, savedItems, toggleSavedItem } = useAuth();
  const agentPricingEligible = canViewAgentFlightPrices(userProfile, userRole, settings);
  const [showAgentPrice, setShowAgentPrice] = useState(true);
  const [sortBy, setSortBy] = useState<'cheapest' | 'fastest'>('cheapest');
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
  const [drawerFlight, setDrawerFlight] = useState<FlightResult | null>(null);
  const [drawerTab, setDrawerTab] = useState<'itinerary' | 'seats' | 'baggage' | 'breakdown'>('itinerary');
  const [showScheduleList, setShowScheduleList] = useState(false);
  const [showSeatAnalysis, setShowSeatAnalysis] = useState(false);
  const [fareDetailModal, setFareDetailModal] = useState<{ flight: FlightResult; fare: FlightFareOption; tab: 'baggage' | 'policies' | 'breakdown' } | null>(null);
  const [exploreFaresModal, setExploreFaresModal] = useState<'table' | 'graph' | null>(null);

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
    const classes = flight.gdsClasses ?? [];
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
    setQuickCabin(searchParams.cabinClass);
  }, [searchParams]);

  const airlineEntries = useMemo(() => {
    const map = new Map<string, { code: string; count: number }>();
    for (const r of results) {
      const existing = map.get(r.airline);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(r.airline, { code: r.airlineCode, count: 1 });
      }
    }
    return Array.from(map.entries()).map(([name, meta]) => ({ name, code: meta.code, count: meta.count }));
  }, [results]);

  const stopCountsAll = useMemo(() => {
    let direct = 0;
    let oneStop = 0;
    let twoPlus = 0;
    for (const f of results) {
      if (f.stops === 0) direct += 1;
      else if (f.stops === 1) oneStop += 1;
      else twoPlus += 1;
    }
    return { direct, oneStop, twoPlus };
  }, [results]);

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

    for (const f of results) {
      let row = map.get(f.airline);
      if (!row) {
        row = {
          name: f.airline,
          code: f.airlineCode,
          flightsCount: 0,
          directCount: 0,
          oneStopCount: 0,
          twoStopCount: 0,
          lowestFare: f.basePrice,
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
      const flightMinFare = Math.min(
        f.basePrice,
        ...(f.gdsClasses ?? []).map((g) => g.totalPrice),
      );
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
  }, [results]);

  const lowestFare = useMemo(() => {
    if (results.length === 0) return 41;
    return Math.min(
      ...results.map((r) =>
        Math.min(
          r.basePrice,
          ...(r.gdsClasses ?? []).map((g) => g.totalPrice),
          ...(r.channelFares ?? []).map((c) => c.totalPrice),
        ),
      ),
    );
  }, [results]);

  const sliderMaxPrice = useMemo(() => {
    if (results.length === 0) return 2500;
    const peak = Math.max(
      ...results.map((r) =>
        Math.max(r.basePrice, ...(r.gdsClasses ?? []).map((g) => g.totalPrice)),
      ),
    );
    return Math.max(2500, Math.ceil(peak / 100) * 100);
  }, [results]);

  React.useEffect(() => {
    setMaxPriceLimit(sliderMaxPrice);
  }, [sliderMaxPrice]);

  // 7-day lowest fare strip around departureDate
  const dateStrip = useMemo(() => {
    const baseMs = Date.parse(searchParams.departureDate) || Date.now();
    return [-2, -1, 0, 1, 2, 3, 4].map((offset) => {
      const d = new Date(baseMs + offset * 86400000);
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-US', { day: '2-digit', month: 'short' });
      const variance = offset === 0 ? 1 : 1 + ((Math.abs(offset) * 7) % 15) / 100;
      return { iso, label, price: Math.round(lowestFare * variance * 100) / 100 };
    });
  }, [searchParams.departureDate, lowestFare]);

  const filteredResults = useMemo(() => {
    const getEffectiveLowest = (f: FlightResult) =>
      Math.min(
        f.basePrice,
        ...(f.gdsClasses ?? []).map((g) => g.totalPrice),
        ...(f.channelFares ?? []).map((c) => c.totalPrice),
      );

    const list = results.filter((f) => {
      if (scopeFilter !== 'all' && resolveFlightScope(f) !== scopeFilter) return false;
      if (selectedAirlines.length > 0 && !selectedAirlines.includes(f.airline)) return false;
      if (stopsFilter === 'nonstop' && f.stops !== 0) return false;
      if (stopsFilter === '1stop' && f.stops !== 1) return false;
      if (stopsFilter === '2stop' && f.stops < 2) return false;
      if (getEffectiveLowest(f) > maxPriceLimit) return false;
      if (timeSlot !== 'all') {
        const hourMatch = f.departureTime.match(/(\d{1,2}):\d{2}/);
        const hour = hourMatch ? Number(hourMatch[1]) : 12;
        if (timeSlot === 'morning' && hour >= 12) return false;
        if (timeSlot === 'afternoon' && (hour < 12 || hour >= 18)) return false;
        if (timeSlot === 'evening' && hour < 18) return false;
      }
      return true;
    });
    return list.sort((a, b) =>
      sortBy === 'fastest'
        ? a.durationMinutes - b.durationMinutes
        : getEffectiveLowest(a) - getEffectiveLowest(b),
    );
  }, [results, scopeFilter, selectedAirlines, stopsFilter, maxPriceLimit, timeSlot, sortBy]);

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
              {results.length} {results.length === 1 ? 'Flight' : 'Flights'} Available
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
                <span className="block text-sm font-extrabold text-white truncate mt-0.5">
                  {quickAdults + searchParams.children} Pax · {quickCabin}
                </span>
                <span className="block text-[11px] text-blue-200/90 truncate">
                  {quickCabin === 'BUS' ? 'Business' : quickCabin === 'FST' ? 'First' : quickCabin === 'PEC' ? 'Prem. Eco' : 'Economy'}
                </span>
              </button>
              <FloatingPopover
                anchorRef={quickTravelerAnchorRef}
                open={quickTravelerOpen}
                onClose={() => setQuickTravelerOpen(false)}
                align="right"
                minWidth={280}
                maxWidth={310}
                estimatedHeight={280}
                className="p-4 space-y-3"
              >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-[#00026E]">Adults (12+ yrs)</span>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => setQuickAdults(Math.max(1, quickAdults - 1))} className="mti-btn-colorful h-7 w-7 rounded-lg border border-blue-200 bg-white hover:border-blue-500 font-bold text-[#00026E] cursor-pointer">-</button>
                      <span className="w-5 text-center text-xs font-extrabold tabular-nums text-[#00026E]">{quickAdults}</span>
                      <button type="button" onClick={() => setQuickAdults(Math.min(9, quickAdults + 1))} className="mti-btn-colorful h-7 w-7 rounded-lg border border-blue-200 bg-white hover:border-blue-500 font-bold text-[#00026E] cursor-pointer">+</button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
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
                    className="w-full rounded-xl bg-[#FCCD03] hover:bg-[#eec100] py-2 text-xs font-extrabold text-[#00026E] cursor-pointer"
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

      {/* 7-Day Lowest Fare Strip + Explore Fares */}
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 mt-4">
        <div className="rounded-xl bg-white border border-slate-200 p-2 flex items-center gap-2 overflow-x-auto">
          {dateStrip.map((d) => {
            const active = d.iso === searchParams.departureDate;
            return (
              <button
                key={d.iso}
                type="button"
                onClick={() => {
                  const nextParams = buildAdjustedDateParams(d.iso);
                  setQuickDate(nextParams.departureDate);
                  setQuickReturnDate(nextParams.returnDate);
                  onReSearch(nextParams);
                }}
                className={`min-w-[104px] rounded-lg px-3 py-2 text-center border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#00026E] text-white border-[#00026E]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-[#00026E]'
                }`}
              >
                <span className="block text-[11px] font-semibold">{d.label}</span>
                <span className="block text-xs font-extrabold tabular-nums mt-0.5">
                  {formatPrice(d.price)}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setExploreFaresModal('table')}
            className="ml-auto shrink-0 rounded-lg border border-[#00026E] px-3.5 py-2.5 text-xs font-bold text-[#00026E] hover:bg-[#00026E] hover:text-white transition-colors cursor-pointer"
          >
            Explore Fares
          </button>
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
                <p className="text-sm font-extrabold text-[#00026E] tabular-nums">
                  {loading
                    ? 'Searching available flights...'
                    : `${filteredResults.length}${filteredResults.length !== results.length ? ` of ${results.length}` : ''} Flights Found`}
                </p>
                <p className="text-xs text-slate-600 tabular-nums">
                  {formatSearchRouteChain(searchParams)}
                  {' · '}
                  {searchParams.tripType === 'multicity'
                    ? `Multi-City (${1 + (searchParams.extraLegs?.length ?? 0)} Legs · ${searchParams.departureDate} to ${searchParams.extraLegs?.[searchParams.extraLegs.length - 1]?.departureDate || searchParams.departureDate})`
                    : searchParams.tripType === 'roundway'
                      ? `Round Way (${searchParams.departureDate} to ${searchParams.returnDate})`
                      : `One Way (${searchParams.departureDate})`}
                  {!loading && results.length > 0 && (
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

            {!loading && results.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50/90 p-0.5 text-[11px] font-bold">
                  {(
                    [
                      ['all', `All (${results.length})`],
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
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 mt-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left Sidebar Filters */}
        <aside className="lg:col-span-3 space-y-4">
          <div className="mti-fare-list-bg rounded-2xl border border-slate-200/90 p-4 space-y-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-extrabold text-[#00026E] flex items-center gap-1.5">
                <SlidersHorizontal className="h-4 w-4" /> Filters
              </h3>
              <button
                type="button"
                onClick={() => {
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
            </div>

            {agentPricingEligible && (
              <div className="rounded-xl border border-emerald-300/85 bg-gradient-to-br from-emerald-50 via-teal-50/80 to-cyan-50/75 p-3 space-y-2 shadow-2xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-extrabold text-emerald-900 flex items-center gap-1">
                      <Sparkles className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>Agent Price View</span>
                    </p>
                    <p className="text-[10px] font-semibold text-emerald-700 truncate">
                      {userProfile?.agencyName ? `${userProfile.agencyName} · ` : ''}
                      {calculateAgentFlightFare(100, settings.agentDiscountPercent ?? 6, userProfile?.agentCommissionPercent).appliedPercent}% B2B Net
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showAgentPrice}
                    aria-label="Toggle Agent Price display"
                    onClick={() => setShowAgentPrice((prev) => !prev)}
                    className={`mti-option-card inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold border cursor-pointer shrink-0 transition-all ${
                      showAgentPrice
                        ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-white text-slate-600 border-slate-300'
                    }`}
                  >
                    {showAgentPrice ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                    <span>{showAgentPrice ? 'ON' : 'OFF'}</span>
                  </button>
                </div>
                <p className="text-[10px] text-emerald-800/85 leading-snug">
                  Toggle Net Agent fares on or off when presenting Gross vs Agent pricing.
                </p>
              </div>
            )}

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
                  ['all', 'All Flights', results.length],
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
        </aside>

        {/* Right Flight Cards Column */}
        <div className="lg:col-span-9 space-y-4">
          {/* Cheapest | Fastest Sort Bar */}
          <div className="rounded-xl bg-[#00026E] text-white grid grid-cols-2 overflow-hidden shadow-xs">
            <button
              type="button"
              onClick={() => setSortBy('cheapest')}
              className={`py-3 px-4 text-left border-b-4 transition-colors cursor-pointer ${
                sortBy === 'cheapest' ? 'border-[#FCCD03] bg-white/10' : 'border-transparent hover:bg-white/5'
              }`}
            >
              <span className="block text-xs font-extrabold">Cheapest</span>
              <span className="block text-[11px] text-blue-200">Lowest available fares first</span>
            </button>
            <button
              type="button"
              onClick={() => setSortBy('fastest')}
              className={`py-3 px-4 text-left border-b-4 transition-colors cursor-pointer ${
                sortBy === 'fastest' ? 'border-[#FCCD03] bg-white/10' : 'border-transparent hover:bg-white/5'
              }`}
            >
              <span className="block text-xs font-extrabold">Fastest</span>
              <span className="block text-[11px] text-blue-200">Shortest flight duration first</span>
            </button>
          </div>

          {/* Animated GDS · NDC Direct · Sabre GDS Fare Channel Switcher & Guide */}
          <div className="mti-fare-list-bg rounded-2xl border border-slate-200/90 p-3.5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-8 w-8 rounded-lg bg-[#00026E] text-[#FCCD03] flex items-center justify-center shrink-0">
                  <Layers className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-[#00026E] truncate">
                    Live Fare Channels · APIHiver Aviation Telemetry
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    Cheapest fare channel automatically pre-selected first across Sabre GDS, IATA NDC Direct &amp; Global GDS
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowChannelGuide((s) => !s)}
                className="mti-option-card inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white/90 hover:bg-slate-50 px-3 py-1.5 text-[11px] font-extrabold text-[#00026E] whitespace-nowrap cursor-pointer"
              >
                <Info className="h-3.5 w-3.5" />
                <span>{showChannelGuide ? 'Hide Fare Guide' : 'GDS vs NDC vs Sabre Guide'}</span>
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
            filteredResults.map((flight) => {
              const expanded = expandedFlightId === flight.id;
              const fares = [...(flight.fareOptions ?? [])].sort((a, b) => a.totalPrice - b.totalPrice);
              const gdsClasses = getSortedGdsClasses(flight);
              const lowestGds = getLowestGdsClass(flight);
              const activeGds = getActiveGdsClass(flight);
              const channelFares = resolveFlightChannels(flight);
              const activeChannel = resolveActiveChannelForFlight(flight);
              const isLowestActive = Boolean(
                (activeChannel.isLowest || activeChannel.channelKey === channelFares[0]?.channelKey) &&
                  (!lowestGds || !activeGds || activeGds.rbd === lowestGds.rbd),
              );
              const displayPrice = resolveChannelScaledPrice(activeChannel, activeGds, flight.basePrice);
              const displaySeats = activeChannel.seatsAvailable ?? (activeGds ? activeGds.seatsAvailable : (flight.availableSeats ?? 9));
              const displayRbd = activeGds ? activeGds.rbd : activeChannel.rbd || flight.bookingCode || 'Y';
              const displayCabinName = activeGds ? activeGds.cabinName : activeChannel.cabinName || flight.cabinName || flight.cabinClass;
              const displayChecked = activeGds ? activeGds.checkedBaggage : activeChannel.baggageAllowance || flight.baggageSummary?.checked || '30kg Checked';
              const displayCarryOn = activeGds ? activeGds.carryOn : activeChannel.carryOn || flight.baggageSummary?.carryOn || '7kg Cabin';
              const displayRefundable = activeChannel.refundable ?? (activeGds ? activeGds.refundable : flight.refundable);
              const savedId = `flight_${flight.id}`.replace(/[^a-zA-Z0-9_-]/g, '_');
              const isSaved = savedItems.some((s) => s.id === savedId);

              return (
                <motion.div
                  key={flight.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                  className="mti-card-interactive mti-flight-result-colorful rounded-2xl border border-blue-200/85 shadow-sm overflow-hidden"
                >
                  <div className="mti-colorful-top-ribbon" aria-hidden="true" />
                  {/* Main Itinerary Row (Supports One Way, Round Way Outbound + Return, and Multi-City Leg 1..N) */}
                  <div className="relative z-10 p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
                    <div className="md:col-span-8 space-y-3.5">
                      {flight.multiLegs && flight.multiLegs.length > 0 ? (
                        flight.multiLegs.map((mLeg, mIdx) => {
                          const legGds = activeGds?.legBreakdown?.[mIdx];
                          const legRbd = legGds?.rbd ?? displayRbd;
                          const legSeats = legGds?.seatsAvailable ?? displaySeats;
                          const legFareBasis = legGds?.fareBasis;
                          const legCabin = legGds?.cabinName ?? displayCabinName;
                          const legBaggage = legGds?.checkedBaggage ?? mLeg.checkedBaggage ?? displayChecked;
                          return (
                            <div
                              key={`${flight.id}_mleg_${mIdx}`}
                              className={`${mIdx > 0 ? 'pt-3 border-t border-dashed border-slate-200' : ''} space-y-2`}
                            >
                              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                                <div className="sm:col-span-5 flex items-center gap-3.5">
                                  <AirlineLogo code={mLeg.airlineCode} name={mLeg.airline} size={mIdx === 0 ? 'xl' : 'lg'} />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#00026E]">
                                        {mLeg.legLabel || `Leg ${mIdx + 1}`} of {flight.multiLegs?.length}
                                      </span>
                                      <span className="text-slate-300">·</span>
                                      <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                                        {mLeg.departureTime.split(' ')[0]}
                                      </span>
                                    </div>
                                    <p className="text-sm font-extrabold text-[#00026E] truncate">{mLeg.airline}</p>
                                    <p className="text-[11px] text-slate-500 truncate">
                                      {mLeg.flightNumber} · {mLeg.aircraft} · {resolveFlightScope({ ...flight, origin: mLeg.origin, destination: mLeg.destination }) === 'domestic' ? 'Domestic' : 'Int\'l'}
                                    </p>
                                  </div>
                                </div>

                                <div className="sm:col-span-7 grid grid-cols-3 items-center text-center">
                                  <div>
                                    <p className="text-base font-extrabold text-[#00026E] tabular-nums">
                                      {mLeg.departureTime.split(' ').pop()}
                                    </p>
                                    <p className="text-xs font-bold text-slate-800">{mLeg.origin}</p>
                                    <p className="text-[10px] text-slate-500 truncate">{mLeg.originCity}</p>
                                    {(mLeg.originTerminal || mLeg.segments?.[0]?.originTerminal) && (
                                      <p className="text-[10px] font-semibold text-blue-700 truncate">
                                        {mLeg.originTerminal || mLeg.segments?.[0]?.originTerminal}
                                      </p>
                                    )}
                                  </div>
                                  <div>
                                    <p className="text-[11px] font-semibold text-slate-500 tabular-nums">
                                      {formatDurationMinutes(mLeg.durationMinutes)}
                                    </p>
                                    <div className="flex items-center gap-1 my-1">
                                      <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />
                                      <span className="flex-1 h-px bg-slate-300" />
                                      <Plane className="h-3.5 w-3.5 text-[#00026E] shrink-0" />
                                      <span className="flex-1 h-px bg-slate-300" />
                                      <span className="h-1.5 w-1.5 rounded-full bg-[#00026E]" />
                                    </div>
                                    <p className={`text-[10px] font-extrabold ${mLeg.stops === 0 ? 'text-emerald-700' : mLeg.stops === 1 ? 'text-[#00026E]' : 'text-amber-700'}`}>
                                      {mLeg.stops === 0 ? 'Direct Non-Stop' : `${mLeg.stops} ${mLeg.stops === 1 ? 'Stop' : 'Stops'}`}
                                    </p>
                                    <p className="text-[10px] font-semibold text-slate-600 tabular-nums">
                                      {formatFlightDistance(resolveLegDistanceKm(mLeg))}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-base font-extrabold text-[#00026E] tabular-nums">
                                      {mLeg.arrivalTime.split(' ').pop()}
                                    </p>
                                    <p className="text-xs font-bold text-slate-800">{mLeg.destination}</p>
                                    <p className="text-[10px] text-slate-500 truncate">{mLeg.destinationCity}</p>
                                    {(mLeg.destinationTerminal || mLeg.segments?.[mLeg.segments.length - 1]?.destinationTerminal) && (
                                      <p className="text-[10px] font-semibold text-blue-700 truncate">
                                        {mLeg.destinationTerminal || mLeg.segments?.[mLeg.segments.length - 1]?.destinationTerminal}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="rounded-lg bg-blue-50/50 border border-blue-100 px-3 py-1.5 text-[11px] text-slate-700 flex items-start gap-2">
                                <MapPin className="h-3.5 w-3.5 text-[#00026E] shrink-0 mt-0.5" />
                                <p className="leading-snug">
                                  <span className="font-extrabold text-[#00026E]">Terminal &amp; Route: </span>
                                  <span>{formatTerminalCorridorLabel(mLeg)}</span>
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50/90 border border-slate-200/80 px-3 py-1.5 text-[11px] tabular-nums">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <span className="font-bold text-[#00026E]">
                                    {mLeg.legLabel || `Leg ${mIdx + 1}`}: {legCabin} · Class {legRbd}
                                  </span>
                                  {legFareBasis && (
                                    <>
                                      <span className="text-slate-300">·</span>
                                      <span className="font-mono text-[10px] text-slate-500">{legFareBasis}</span>
                                    </>
                                  )}
                                  <span className="text-slate-300">·</span>
                                  <span className={`font-bold ${legSeats <= 3 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                    {legSeats >= 9 ? '9+ Seats' : `${legSeats} Left`}
                                  </span>
                                </div>
                                <div className="flex items-center gap-2 text-slate-600 font-medium">
                                  <span>{legBaggage}</span>
                                  {typeof legGds?.legTotalPrice === 'number' && (
                                    <>
                                      <span className="text-slate-300">·</span>
                                      <span className="font-bold text-[#00026E]">{formatPrice(legGds.legTotalPrice, flight.currency)}</span>
                                    </>
                                  )}
                                </div>
                              </div>

                              {mLeg.stops > 0 && mLeg.transitSummary && (
                                <div className="rounded-lg bg-amber-50/70 border border-amber-200/80 px-3 py-1.5 text-[11px] text-slate-700 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                                  <span className="font-extrabold text-amber-800">
                                    {mLeg.legLabel || `Leg ${mIdx + 1}`} Transit:
                                  </span>
                                  <span className="font-medium text-slate-800">{mLeg.transitSummary}</span>
                                </div>
                              )}
                            </div>
                          );
                        })
                      ) : (
                        <>
                          {/* Outbound Leg */}
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                            <div className="sm:col-span-5 flex items-center gap-3.5">
                              <AirlineLogo code={flight.airlineCode} name={flight.airline} size="xl" />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#00026E]">
                                    {flight.returnLeg ? 'Outbound' : 'Departure'}
                                  </span>
                                  <span className="text-slate-300">·</span>
                                  <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                                    {flight.departureTime.split(' ')[0]}
                                  </span>
                                </div>
                                <p className="text-sm font-extrabold text-[#00026E] truncate">{flight.airline}</p>
                                <p className="text-[11px] text-slate-500 truncate">
                                  {flight.flightNumber} · {flight.aircraft} · {resolveFlightScope(flight) === 'domestic' ? 'Domestic' : 'Int\'l'}
                                </p>
                                <div className="mt-1 flex flex-wrap items-center gap-1">
                                  <span className="inline-flex items-center gap-1 rounded bg-[#00026E]/8 px-1.5 py-0.5 text-[9px] font-extrabold text-[#00026E]">
                                    <Radio className="h-2.5 w-2.5 text-[#00026E]" />
                                    {flight.gdsMeta?.gdsSystem || 'Sabre GDS'}
                                  </span>
                                  {flight.gdsMeta?.airlineIcao && (
                                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-700">
                                      {flight.gdsMeta.airlineIcao}{flight.gdsMeta.airlineCallsign ? ` · ${flight.gdsMeta.airlineCallsign}` : ''}
                                    </span>
                                  )}
                                  {flight.gdsMeta?.originIcao && flight.gdsMeta?.destIcao && (
                                    <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-800">
                                      <Compass className="h-2.5 w-2.5" />
                                      {flight.gdsMeta.originIcao}→{flight.gdsMeta.destIcao}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="sm:col-span-7 grid grid-cols-3 items-center text-center">
                              <div>
                                <p className="text-base font-extrabold text-[#00026E] tabular-nums">
                                  {flight.departureTime.split(' ').pop()}
                                </p>
                                <p className="text-xs font-bold text-slate-800">{flight.origin}</p>
                                <p className="text-[10px] text-slate-500 truncate">{flight.originCity}</p>
                                {(flight.originTerminal || flight.segments?.[0]?.originTerminal) && (
                                  <p className="text-[10px] font-semibold text-blue-700 truncate">
                                    {flight.originTerminal || flight.segments?.[0]?.originTerminal}
                                  </p>
                                )}
                              </div>
                              <div>
                                <p className="text-[11px] font-semibold text-slate-500 tabular-nums">
                                  {formatDurationMinutes(flight.durationMinutes)}
                                </p>
                                <div className="flex items-center gap-1 my-1">
                                  <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />
                                  <span className="flex-1 h-px bg-slate-300" />
                                  <Plane className="h-3.5 w-3.5 text-[#00026E] shrink-0" />
                                  <span className="flex-1 h-px bg-slate-300" />
                                  <span className="h-1.5 w-1.5 rounded-full bg-[#00026E]" />
                                </div>
                                <p className={`text-[10px] font-extrabold ${flight.stops === 0 ? 'text-emerald-700' : flight.stops === 1 ? 'text-[#00026E]' : 'text-amber-700'}`}>
                                  {flight.stops === 0 ? 'Direct Non-Stop' : `${flight.stops} ${flight.stops === 1 ? 'Stop' : 'Stops'}`}
                                </p>
                                <p className="text-[10px] font-semibold text-slate-600 tabular-nums">
                                  {formatFlightDistance(resolveLegDistanceKm(flight))}
                                </p>
                              </div>
                              <div>
                                <p className="text-base font-extrabold text-[#00026E] tabular-nums">
                                  {flight.arrivalTime.split(' ').pop()}
                                </p>
                                <p className="text-xs font-bold text-slate-800">{flight.destination}</p>
                                <p className="text-[10px] text-slate-500 truncate">{flight.destinationCity}</p>
                                {(flight.destinationTerminal || flight.segments?.[flight.segments.length - 1]?.destinationTerminal) && (
                                  <p className="text-[10px] font-semibold text-blue-700 truncate">
                                    {flight.destinationTerminal || flight.segments?.[flight.segments.length - 1]?.destinationTerminal}
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="rounded-lg bg-blue-50/50 border border-blue-100 px-3 py-1.5 text-[11px] text-slate-700 flex items-start gap-2">
                            <MapPin className="h-3.5 w-3.5 text-[#00026E] shrink-0 mt-0.5" />
                            <p className="leading-snug">
                              <span className="font-extrabold text-[#00026E]">
                                {flight.returnLeg ? 'Outbound Terminal & Route: ' : 'Terminal & Route: '}
                              </span>
                              <span>{formatTerminalCorridorLabel(flight)}</span>
                            </p>
                          </div>

                          {/* Outbound GDS Class Line (for Round Way clarity) */}
                          {flight.returnLeg && activeGds?.legBreakdown?.[0] && (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50/90 border border-slate-200/80 px-3 py-1.5 text-[11px] tabular-nums">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="font-bold text-[#00026E]">
                                  Outbound: {activeGds.legBreakdown[0].cabinName} · Class {activeGds.legBreakdown[0].rbd}
                                </span>
                                <span className="text-slate-300">·</span>
                                <span className="font-mono text-[10px] text-slate-500">{activeGds.legBreakdown[0].fareBasis}</span>
                                <span className="text-slate-300">·</span>
                                <span className={`font-bold ${activeGds.legBreakdown[0].seatsAvailable <= 3 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                  {activeGds.legBreakdown[0].seatsAvailable >= 9 ? '9+ Seats' : `${activeGds.legBreakdown[0].seatsAvailable} Left`}
                                </span>
                              </div>
                              <span className="font-bold text-[#00026E]">
                                {formatPrice(activeGds.legBreakdown[0].legTotalPrice, flight.currency)}
                              </span>
                            </div>
                          )}

                          {/* Outbound Transit & Layover Summary Line */}
                          {flight.stops > 0 && (
                            <div className="rounded-lg bg-amber-50/70 border border-amber-200/80 px-3 py-1.5 text-[11px] text-slate-700 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                              <span className="font-extrabold text-amber-800">
                                {flight.stops === 1 ? '1 Transit Stop:' : `${flight.stops} Transit Stops:`}
                              </span>
                              <span className="font-medium text-slate-800">
                                {flight.transitSummary || `${flight.stops} connecting stop(s)`}
                              </span>
                            </div>
                          )}

                          {/* Return Leg (when Round Way) */}
                          {flight.returnLeg && (
                            <div className="pt-3 border-t border-dashed border-slate-200 space-y-2.5">
                              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                                <div className="sm:col-span-5 flex items-center gap-3.5">
                                  <AirlineLogo
                                    code={flight.returnLeg.airlineCode}
                                    name={flight.returnLeg.airline}
                                    size="lg"
                                  />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-700">
                                        Return
                                      </span>
                                      <span className="text-slate-300">·</span>
                                      <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
                                        {flight.returnLeg.departureTime.split(' ')[0]}
                                      </span>
                                    </div>
                                    <p className="text-sm font-bold text-[#00026E] truncate">
                                      {flight.returnLeg.airline}
                                    </p>
                                    <p className="text-[11px] text-slate-500 truncate">
                                      {flight.returnLeg.flightNumber} · {flight.returnLeg.aircraft}
                                    </p>
                                  </div>
                                </div>

                                <div className="sm:col-span-7 grid grid-cols-3 items-center text-center">
                                  <div>
                                    <p className="text-base font-extrabold text-[#00026E] tabular-nums">
                                      {flight.returnLeg.departureTime.split(' ').pop()}
                                    </p>
                                    <p className="text-xs font-bold text-slate-800">{flight.returnLeg.origin}</p>
                                    <p className="text-[10px] text-slate-500 truncate">{flight.returnLeg.originCity}</p>
                                    {(flight.returnLeg.originTerminal || flight.returnLeg.segments?.[0]?.originTerminal) && (
                                      <p className="text-[10px] font-semibold text-blue-700 truncate">
                                        {flight.returnLeg.originTerminal || flight.returnLeg.segments?.[0]?.originTerminal}
                                      </p>
                                    )}
                                  </div>
                                  <div>
                                    <p className="text-[11px] font-semibold text-slate-500 tabular-nums">
                                      {formatDurationMinutes(flight.returnLeg.durationMinutes)}
                                    </p>
                                    <div className="flex items-center gap-1 my-1">
                                      <span className="h-1.5 w-1.5 rounded-full bg-slate-300" />
                                      <span className="flex-1 h-px bg-slate-300" />
                                      <Plane className="h-3.5 w-3.5 text-blue-700 rotate-180 shrink-0" />
                                      <span className="flex-1 h-px bg-slate-300" />
                                      <span className="h-1.5 w-1.5 rounded-full bg-blue-700" />
                                    </div>
                                    <p className={`text-[10px] font-extrabold ${flight.returnLeg.stops === 0 ? 'text-emerald-700' : flight.returnLeg.stops === 1 ? 'text-blue-800' : 'text-amber-700'}`}>
                                      {flight.returnLeg.stops === 0 ? 'Direct Non-Stop' : `${flight.returnLeg.stops} ${flight.returnLeg.stops === 1 ? 'Stop' : 'Stops'}`}
                                    </p>
                                    <p className="text-[10px] font-semibold text-slate-600 tabular-nums">
                                      {formatFlightDistance(resolveLegDistanceKm(flight.returnLeg))}
                                    </p>
                                  </div>
                                  <div>
                                    <p className="text-base font-extrabold text-[#00026E] tabular-nums">
                                      {flight.returnLeg.arrivalTime.split(' ').pop()}
                                    </p>
                                    <p className="text-xs font-bold text-slate-800">{flight.returnLeg.destination}</p>
                                    <p className="text-[10px] text-slate-500 truncate">{flight.returnLeg.destinationCity}</p>
                                    {(flight.returnLeg.destinationTerminal || flight.returnLeg.segments?.[flight.returnLeg.segments.length - 1]?.destinationTerminal) && (
                                      <p className="text-[10px] font-semibold text-blue-700 truncate">
                                        {flight.returnLeg.destinationTerminal || flight.returnLeg.segments?.[flight.returnLeg.segments.length - 1]?.destinationTerminal}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="rounded-lg bg-blue-50/40 border border-blue-100 px-3 py-1.5 text-[11px] text-slate-700 flex items-start gap-2">
                                <MapPin className="h-3.5 w-3.5 text-blue-700 shrink-0 mt-0.5" />
                                <p className="leading-snug">
                                  <span className="font-extrabold text-blue-800">Return Terminal &amp; Route: </span>
                                  <span>{formatTerminalCorridorLabel(flight.returnLeg)}</span>
                                </p>
                              </div>

                              {activeGds?.legBreakdown?.[1] && (
                                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-blue-50/50 border border-blue-200/70 px-3 py-1.5 text-[11px] tabular-nums">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    <span className="font-bold text-blue-800">
                                      Return: {activeGds.legBreakdown[1].cabinName} · Class {activeGds.legBreakdown[1].rbd}
                                    </span>
                                    <span className="text-slate-300">·</span>
                                    <span className="font-mono text-[10px] text-slate-500">{activeGds.legBreakdown[1].fareBasis}</span>
                                    <span className="text-slate-300">·</span>
                                    <span className={`font-bold ${activeGds.legBreakdown[1].seatsAvailable <= 3 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                      {activeGds.legBreakdown[1].seatsAvailable >= 9 ? '9+ Seats' : `${activeGds.legBreakdown[1].seatsAvailable} Left`}
                                    </span>
                                  </div>
                                  <span className="font-bold text-blue-900">
                                    {formatPrice(activeGds.legBreakdown[1].legTotalPrice, flight.currency)}
                                  </span>
                                </div>
                              )}

                              {flight.returnLeg.stops > 0 && flight.returnLeg.transitSummary && (
                                <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-1.5 text-[11px] text-slate-700 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                                  <span className="font-bold text-blue-800">Return Transit:</span>
                                  <span>{flight.returnLeg.transitSummary}</span>
                                </div>
                              )}
                            </div>
                          )}
                        </>
                      )}

                      {/* Active Booking Class, Seat Inventory & Baggage Strip */}
                      <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 tabular-nums">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="font-bold text-[#00026E]">
                            {displayCabinName} · Class {displayRbd}
                          </span>
                          {activeGds?.fareBasis && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="font-mono text-[10px] text-slate-500">
                                {activeGds.fareBasis}
                              </span>
                            </>
                          )}
                          <span className="text-slate-300">·</span>
                          <span className={`font-bold ${displaySeats <= 4 ? 'text-rose-700' : 'text-emerald-700'}`}>
                            {displaySeats >= 9 ? '9+ Seats Available' : `${displaySeats} ${displaySeats === 1 ? 'Seat' : 'Seats'} Left`}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-slate-700 font-medium">
                          <Luggage className="h-3.5 w-3.5 text-[#00026E] shrink-0" />
                          <span>
                            {displayChecked} · {displayCarryOn}
                          </span>
                        </div>
                      </div>

                      {/* Interactive GDS · NDC Direct · Sabre GDS Fare Channel Selector Cards */}
                      <div className="pt-2.5 border-t border-slate-100 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                          <span className="font-extrabold uppercase tracking-wider text-[#00026E] flex items-center gap-1.5">
                            <Cpu className="h-3.5 w-3.5 text-[#00026E]" />
                            Distribution Channels · {activeChannel.channelLabel} Active
                          </span>
                          <span className="text-[10px] font-semibold text-slate-500 tabular-nums">
                            {flight.gdsMeta?.apiHiverVerified
                              ? `APIHiver Verified · ${flight.gdsMeta.airlineIcao || flight.airlineCode} (${flight.gdsMeta.originIcao || flight.origin}→${flight.gdsMeta.destIcao || flight.destination})`
                              : 'IATA Multi-Channel Tariff Feed'}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {channelFares.map((ch, cIdx) => {
                            const isPicked = activeChannel.channelKey === ch.channelKey;
                            const scaledPrice = resolveChannelScaledPrice(ch, activeGds, flight.basePrice);
                            const sabreCh = channelFares.find((c) => c.channelKey === 'sabre') ?? ch;
                            const sabreScaled = resolveChannelScaledPrice(sabreCh, activeGds, flight.basePrice);
                            const isNdc = ch.channelKey === 'ndc';
                            const isSabre = ch.channelKey === 'sabre';
                            const savingsLabel = resolveChannelSavingsLabel(ch, scaledPrice, sabreScaled, flight.currency);
                            return (
                              <motion.button
                                key={`${flight.id}_ch_${ch.channelKey}`}
                                type="button"
                                data-selected={isPicked ? 'true' : 'false'}
                                whileTap={{ scale: 0.985 }}
                                onClick={() => {
                                  setSelectedChannelByFlight((prev) => ({ ...prev, [flight.id]: ch.channelKey }));
                                  setSelectedTierIdByFlight((prev) => {
                                    if (!prev[flight.id]) return prev;
                                    const next = { ...prev };
                                    delete next[flight.id];
                                    return next;
                                  });
                                }}
                                className={`mti-option-card relative rounded-xl border p-2.5 text-left transition-all cursor-pointer ${
                                  isPicked
                                    ? 'border-[#00026E] bg-[#00026E]/[0.05] ring-1 ring-[#00026E]/25 shadow-xs'
                                    : 'border-slate-200 bg-white/90 hover:border-[#00026E]/50 hover:bg-slate-50/70'
                                }`}
                              >
                                {isPicked && (
                                  <motion.span
                                    layoutId={`mtiChActive_${flight.id}`}
                                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                                    className="pointer-events-none absolute inset-0 rounded-xl border-2 border-[#00026E]"
                                  />
                                )}
                                <div className="flex items-center justify-between gap-1.5">
                                  <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#00026E] truncate">
                                    {isSabre ? (
                                      <Radio className="h-3 w-3 shrink-0 text-[#00026E]" />
                                    ) : isNdc ? (
                                      <Zap className="h-3 w-3 shrink-0 text-emerald-600" />
                                    ) : (
                                      <Globe className="h-3 w-3 shrink-0 text-blue-700" />
                                    )}
                                    <span className="truncate">{ch.channelLabel}</span>
                                  </span>
                                  {isPicked ? (
                                    <span className="inline-flex items-center gap-1 text-[9px] font-extrabold uppercase text-emerald-700 whitespace-nowrap">
                                      {(cIdx === 0 || ch.isLowest) && <span>LOWEST ·</span>}
                                      <CheckCircle2 className="h-3.5 w-3.5 text-[#00026E] shrink-0" />
                                    </span>
                                  ) : (cIdx === 0 || ch.isLowest) ? (
                                    <span className="text-[9px] font-extrabold uppercase text-emerald-700 whitespace-nowrap">
                                      Lowest 1st
                                    </span>
                                  ) : null}
                                </div>

                                <div className="mt-1 flex items-baseline justify-between gap-2 tabular-nums">
                                  <span className="text-sm font-extrabold text-[#00026E]">
                                    {formatPrice(scaledPrice, flight.currency)}
                                  </span>
                                  <span className="font-mono text-[10px] text-slate-500 truncate">
                                    {ch.fareBasis}
                                  </span>
                                </div>

                                <p className={`mt-0.5 text-[10px] font-bold truncate ${
                                  isNdc ? 'text-emerald-700' : isSabre ? 'text-[#00026E]/80' : 'text-blue-800'
                                }`}>
                                  {savingsLabel}
                                </p>
                                <p className="text-[10px] text-slate-500 truncate mt-0.5">
                                  {ch.ticketingMode}
                                </p>
                              </motion.button>
                            );
                          })}
                        </div>

                        {/* Animated Active Channel Protocol, Policy & Benefit Inspector */}
                        <AnimatePresence mode="wait">
                          <motion.div
                            key={`${flight.id}_active_${activeChannel.channelKey}`}
                            initial={{ opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -4 }}
                            transition={{ duration: 0.18, ease: 'easeOut' }}
                            className="rounded-xl border border-slate-200 bg-white/85 px-3 py-2 text-[11px] text-slate-700 space-y-1 shadow-2xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-extrabold text-[#00026E]">
                                {activeChannel.channelLabel} · {activeChannel.protocol}
                              </span>
                              <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                                Class {activeChannel.rbd} · {activeChannel.seatsAvailable} seats left
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-600">
                              <span>{activeChannel.refundRule}</span>
                              <span aria-hidden="true">·</span>
                              <span>{activeChannel.reissueRule}</span>
                              <span aria-hidden="true">·</span>
                              <span>{activeChannel.seatSelectionRule}</span>
                            </div>
                            {activeChannel.highlights && activeChannel.highlights.length > 0 && (
                              <p className="text-[10px] font-medium text-[#00026E]/80">
                                {activeChannel.highlights.join(' · ')}
                              </p>
                            )}
                          </motion.div>
                        </AnimatePresence>
                      </div>

                      {/* GDS Interactive RBD Booking-Class Availability & Pricing Strip */}
                      {showGdsMatrix && gdsClasses.length > 0 && (
                        <div className="mti-fare-list-bg rounded-xl border border-slate-200 p-3 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                            <span className="font-extrabold uppercase tracking-wider text-[#00026E]">
                              GDS Seat Classes ({gdsClasses.length} RBDs · Lowest Default: Class {lowestGds?.rbd || gdsClasses[0].rbd})
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setDrawerTab('seats');
                                setDrawerFlight(flight);
                              }}
                              className="font-bold text-blue-700 hover:underline cursor-pointer"
                            >
                              Full GDS Seat Matrix →
                            </button>
                          </div>
                          <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-7 gap-1.5">
                            {gdsClasses.map((gds, gIdx) => {
                              const isSelected = activeGds?.rbd === gds.rbd;
                              const isFirstLowest = gIdx === 0;
                              const lowSeats = gds.seatsAvailable <= 3;
                              const rbdScaledPrice = resolveChannelScaledPrice(activeChannel, gds, flight.basePrice);
                              return (
                                <button
                                  key={`${flight.id}_rbd_${gds.rbd}`}
                                  type="button"
                                  data-selected={isSelected ? 'true' : 'false'}
                                  onClick={() => {
                                    setSelectedGdsByFlight((prev) => ({ ...prev, [flight.id]: gds.rbd }));
                                    setSelectedTierIdByFlight((prev) => {
                                      if (!prev[flight.id]) return prev;
                                      const next = { ...prev };
                                      delete next[flight.id];
                                      return next;
                                    });
                                  }}
                                  title={`${gds.cabinName} · Class ${gds.rbd} (${gds.fareBasis}) · ${gds.seatStatusText} · ${gds.checkedBaggage}`}
                                  className={`mti-option-card rounded-lg border px-2 py-1.5 text-left transition-colors cursor-pointer tabular-nums ${
                                    isSelected
                                      ? 'border-[#00026E] bg-[#00026E] text-white shadow-xs'
                                      : isFirstLowest
                                        ? 'border-emerald-300 bg-emerald-50/70 hover:border-[#00026E]/60 text-slate-800'
                                        : 'border-slate-200 bg-white hover:border-[#00026E]/50 text-slate-800'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1 font-mono text-[11px] font-extrabold leading-tight">
                                    <span>{gds.rbd}{gds.seatsAvailable}</span>
                                    <span className={`text-[9px] font-sans font-bold ${
                                      isSelected
                                        ? 'text-[#FCCD03]'
                                        : isFirstLowest
                                          ? 'text-emerald-700'
                                          : lowSeats
                                            ? 'text-rose-700'
                                            : 'text-slate-500'
                                    }`}>
                                      {isFirstLowest ? '1ST' : gds.cabinCode}
                                    </span>
                                  </div>
                                  <div className={`text-[10px] font-bold mt-0.5 truncate ${
                                    isSelected ? 'text-blue-100' : 'text-[#00026E]'
                                  }`}>
                                    {formatPrice(rbdScaledPrice, flight.currency)}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="md:col-span-4 md:border-l md:border-slate-200/70 md:pl-4 flex flex-col justify-center">
                      <div className="mti-price-box-animated rounded-2xl p-4 w-full space-y-3">
                        <div className="relative z-10 text-right space-y-1">
                          <div className="flex items-center justify-end gap-1.5 flex-wrap">
                            {isLowestActive && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-emerald-800">
                                <Sparkles className="h-3 w-3 text-emerald-700" /> Lowest Selected 1st
                              </span>
                            )}
                            <span className="text-[10px] uppercase tracking-wider font-extrabold text-[#00026E]/80">
                              {activeChannel.shortLabel}
                              {' · '}
                              {flight.multiLegs && flight.multiLegs.length > 0
                                ? `Multi-City (${flight.multiLegs.length} Legs) · Class ${displayRbd}`
                                : flight.returnLeg
                                  ? `Round Trip · Class ${displayRbd}`
                                  : `Class ${displayRbd}`}
                            </span>
                          </div>
                          <AnimatePresence mode="wait">
                            <motion.div
                              key={`${flight.id}_${activeChannel.channelKey}_${displayRbd}_${displayPrice}`}
                              initial={{ opacity: 0, y: 5, scale: 0.98 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: -5, scale: 0.98 }}
                              transition={{ duration: 0.18, ease: 'easeOut' }}
                              className="text-2xl font-extrabold text-[#00026E] tabular-nums tracking-tight"
                            >
                              {formatPrice(displayPrice, flight.currency)}
                            </motion.div>
                          </AnimatePresence>
                          {agentPricingEligible && showAgentPrice && (() => {
                            const agentFare = calculateAgentFlightFare(
                              displayPrice,
                              settings.agentDiscountPercent ?? 6,
                              userProfile?.agentCommissionPercent,
                            );
                            return (
                              <motion.div
                                initial={{ opacity: 0, y: 4 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="mt-1.5 rounded-xl bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 border border-emerald-300/90 px-2.5 py-2 text-right shadow-2xs"
                              >
                                <div className="flex items-center justify-between gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-800">
                                  <span className="inline-flex items-center gap-1">
                                    <Sparkles className="h-3 w-3 text-emerald-600" />
                                    Agent Net Price
                                  </span>
                                  <span className="rounded bg-emerald-600 text-white px-1.5 py-0.5 text-[9px] tabular-nums">
                                    -{agentFare.appliedPercent}%
                                  </span>
                                </div>
                                <div className="text-base font-black text-emerald-900 tabular-nums mt-0.5">
                                  {formatPrice(agentFare.agentPriceUsd, flight.currency)}
                                </div>
                                <div className="text-[10px] font-semibold text-emerald-700 tabular-nums">
                                  Save {formatPrice(agentFare.savingsUsd, flight.currency)} vs Gross
                                </div>
                              </motion.div>
                            );
                          })()}
                          <p className="text-[10px] font-semibold text-slate-600 truncate">
                            {activeChannel.protocol}
                          </p>
                          <p className="inline-flex items-center justify-end gap-1 text-[10px] font-bold text-amber-800 w-full tabular-nums">
                            <Award className="h-3 w-3" /> +{flight.loyaltyPoints ?? 120} pts
                            {displayRefundable ? ' · Refundable' : ' · Non-Ref'}
                          </p>
                        </div>

                        <div className="relative z-10 pt-2 border-t border-slate-200/80 space-y-2">
                          <div className="flex items-center justify-end gap-2">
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
                                  subtitle: `${activeChannel.shortLabel} · ${flight.multiLegs?.length ? flight.multiLegs.map((lg) => lg.flightNumber).join(' / ') : flight.flightNumber} · Class ${displayRbd} · ${flight.departureTime}`,
                                  price: displayPrice,
                                  currency: flight.currency,
                                });
                              }}
                              className={`mti-option-card p-2 rounded-lg border cursor-pointer ${
                                isSaved
                                  ? 'bg-amber-50 border-amber-300 text-amber-700'
                                  : 'bg-white/90 border-slate-200 text-slate-600 hover:bg-white'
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
                              className="mti-option-card flex-1 rounded-lg border border-slate-200 bg-white/90 hover:bg-white px-3 py-2 text-xs font-bold text-[#00026E] whitespace-nowrap cursor-pointer"
                            >
                              Flight Details
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onSelectFare(
                                flight,
                                buildFareOptionFromChannel(activeChannel, activeGds, flight.basePrice),
                              )
                            }
                            className="mti-cta-sheen w-full rounded-xl bg-[#00026E] hover:bg-[#05088f] px-3.5 py-2.5 text-xs font-extrabold text-white whitespace-nowrap shadow-xs cursor-pointer"
                          >
                            Book {activeChannel.shortLabel} ({displayRbd})
                          </button>
                          <button
                            type="button"
                            onClick={() => setExpandedFlightId(expanded ? null : flight.id)}
                            className="mti-cta-sheen w-full rounded-xl bg-[#FCCD03] hover:bg-[#eec100] px-4 py-2 text-xs font-extrabold text-[#00026E] inline-flex items-center justify-center gap-1 whitespace-nowrap cursor-pointer"
                          >
                            <span>Compare Fares</span>
                            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Expandable Select Your Fare Grid (Sabre / NDC / Global GDS + 4 Class-Based Tiers + Full All-Class GDS Seat Inventory) */}
                  <AnimatePresence initial={false}>
                  {expanded && (channelFares.length > 0 || fares.length > 0 || gdsClasses.length > 0) && (
                    <motion.div
                      initial={{ opacity: 0, y: -6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.2, ease: 'easeOut' }}
                      className="mti-fare-list-bg border-t border-slate-200 p-4 space-y-5"
                    >
                      {/* Animated 3-Column Channel Comparison: Sabre GDS vs NDC Direct vs Global GDS */}
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                          <div>
                            <h4 className="text-xs font-extrabold text-[#00026E]">
                              Sabre GDS · NDC Direct · Global GDS Fare Architecture (Class {displayRbd})
                            </h4>
                            <p className="text-[11px] text-slate-500">
                              Full protocol, refund, reissue, and baggage comparison across all 3 distribution engines
                            </p>
                          </div>
                          {flight.gdsMeta?.apiHiverVerified && (
                            <span className="text-[11px] font-mono font-bold text-emerald-700 tabular-nums">
                              APIHiver ICAO Verified: {flight.gdsMeta.originIcao || flight.origin} → {flight.gdsMeta.destIcao || flight.destination}
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          {channelFares.map((ch, cIdx) => {
                            const isPickedChannel = activeChannel.channelKey === ch.channelKey;
                            const scaledTotal = resolveChannelScaledPrice(ch, activeGds, flight.basePrice);
                            const sabreRefCh = channelFares.find((c) => c.channelKey === 'sabre') ?? ch;
                            const sabreScaledTotal = resolveChannelScaledPrice(sabreRefCh, activeGds, flight.basePrice);
                            const savingsLabel = resolveChannelSavingsLabel(ch, scaledTotal, sabreScaledTotal, flight.currency);
                            const taxPortion = Math.round(scaledTotal * (ch.channelKey === 'ndc' ? 0.23 : 0.25) * 100) / 100;
                            const basePortion = Math.round((scaledTotal - taxPortion) * 100) / 100;
                            return (
                              <motion.div
                                key={`${flight.id}_exp_ch_${ch.channelKey}`}
                                data-selected={isPickedChannel ? 'true' : 'false'}
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ duration: 0.2, delay: cIdx * 0.04 }}
                                className={`mti-option-card rounded-xl bg-white p-4 flex flex-col justify-between transition-all ${
                                  isPickedChannel
                                    ? 'border-2 border-[#00026E] shadow-sm'
                                    : 'border border-slate-200 hover:border-[#00026E]/45'
                                }`}
                              >
                                <div className="space-y-2.5">
                                  <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                                    <div>
                                      <p className="text-xs font-extrabold text-[#00026E] flex items-center gap-1.5">
                                        {ch.channelKey === 'sabre' ? (
                                          <Radio className="h-3.5 w-3.5 text-[#00026E]" />
                                        ) : ch.channelKey === 'ndc' ? (
                                          <Zap className="h-3.5 w-3.5 text-emerald-600" />
                                        ) : (
                                          <Globe className="h-3.5 w-3.5 text-blue-700" />
                                        )}
                                        <span>{ch.channelLabel}</span>
                                      </p>
                                      <p className="text-[10px] font-mono text-slate-500 mt-0.5">{ch.protocol}</p>
                                    </div>
                                    <span className={`text-[10px] font-bold tabular-nums whitespace-nowrap ${
                                      ch.isLowest ? 'text-emerald-700' : 'text-[#00026E]'
                                    }`}>
                                      {ch.isLowest ? 'Lowest Fare' : `${ch.seatsAvailable} Left`}
                                    </span>
                                  </div>

                                  <div>
                                    <p className="text-lg font-extrabold text-[#00026E] tabular-nums">
                                      {formatPrice(scaledTotal, flight.currency)}
                                    </p>
                                    <p className="text-[10px] text-slate-500 tabular-nums">
                                      Base {formatPrice(basePortion, flight.currency)} + Tax {formatPrice(taxPortion, flight.currency)} · {ch.fareBasis}
                                    </p>
                                    <p className={`text-[11px] font-bold mt-1 ${
                                      ch.channelKey === 'ndc' ? 'text-emerald-700' : 'text-[#00026E]'
                                    }`}>
                                      {savingsLabel}
                                    </p>
                                  </div>

                                  <div className="space-y-1.5 text-[11px] text-slate-600 border-t border-slate-100 pt-2">
                                    <p><strong className="text-[#00026E]">Ticketing:</strong> {ch.ticketingMode}</p>
                                    <p><strong className="text-[#00026E]">Baggage:</strong> {ch.baggageAllowance} · {ch.carryOn}</p>
                                    <p><strong className="text-[#00026E]">Seats:</strong> {ch.seatSelectionRule}</p>
                                    <p><strong className="text-[#00026E]">Refund:</strong> {ch.refundRule}</p>
                                    <p><strong className="text-[#00026E]">Reissue:</strong> {ch.reissueRule}</p>
                                  </div>

                                  <ul className="space-y-1 pt-1 text-[10px] text-slate-600">
                                    {ch.highlights.map((hl) => (
                                      <li key={hl} className="flex items-start gap-1.5">
                                        <Check className="h-3 w-3 text-emerald-600 shrink-0 mt-0.5" />
                                        <span>{hl}</span>
                                      </li>
                                    ))}
                                  </ul>
                                </div>

                                <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-2 gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSelectedChannelByFlight((prev) => ({ ...prev, [flight.id]: ch.channelKey }))
                                    }
                                    className={`mti-option-card rounded-lg border py-2 text-[11px] font-bold whitespace-nowrap cursor-pointer ${
                                      isPickedChannel
                                        ? 'border-[#00026E] bg-blue-50 text-[#00026E]'
                                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                                    }`}
                                  >
                                    {isPickedChannel ? 'Active Channel' : 'Preview'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onSelectFare(
                                        flight,
                                        buildFareOptionFromChannel(ch, activeGds, flight.basePrice),
                                      )
                                    }
                                    className="mti-cta-sheen rounded-lg bg-[#FCCD03] hover:bg-[#eec100] py-2 text-[11px] font-extrabold text-[#00026E] whitespace-nowrap cursor-pointer"
                                  >
                                    Book {ch.shortLabel}
                                  </button>
                                </div>
                              </motion.div>
                            );
                          })}
                        </div>
                      </div>

                      {fares.length > 0 && (
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                            <div>
                              <h4 className="text-xs font-extrabold text-[#00026E]">
                                Select Fare by Class &amp; Seat Availability ({fares.length} Tiers · Lowest Selected First)
                              </h4>
                              <p className="text-[11px] text-slate-500">
                                Each fare package maps to its GDS booking class (RBD), remaining seats, baggage allowance, and tariff price
                              </p>
                            </div>
                            {lowestGds && (
                              <span className="text-[11px] font-mono font-bold text-emerald-700 tabular-nums">
                                1st Default: Class {lowestGds.rbd} · {formatPrice(lowestGds.totalPrice, flight.currency)}
                              </span>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            {fares.map((fare, idx) => {
                              const isFirstLowest = idx === 0;
                              const isPickedFare = activeGds?.rbd && fare.rbd ? activeGds.rbd === fare.rbd : isFirstLowest;
                              const seatsRemaining = fare.seatsAvailable ?? (isFirstLowest ? lowestGds?.seatsAvailable : undefined) ?? flight.availableSeats ?? 9;
                              return (
                                <div
                                  key={fare.id}
                                  data-selected={isPickedFare ? 'true' : 'false'}
                                  className={`mti-option-card rounded-xl bg-white p-4 flex flex-col justify-between transition-all ${
                                    isPickedFare
                                      ? 'border-2 border-[#00026E] shadow-sm'
                                      : 'border border-slate-200 hover:border-[#00026E]/40'
                                  }`}
                                >
                                  <div>
                                    <div className="flex items-center justify-between gap-1.5 text-[10px] font-mono uppercase tracking-wider pb-2 border-b border-slate-100">
                                      <span className={`font-extrabold ${isFirstLowest ? 'text-emerald-700' : 'text-[#00026E]'}`}>
                                        {fare.rbd ? `Class ${fare.rbd}` : `Tier ${idx + 1}`}
                                        {isFirstLowest ? ' · 1st Lowest' : ''}
                                      </span>
                                      <span className={`font-bold tabular-nums ${seatsRemaining <= 3 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                        {seatsRemaining >= 9 ? '9+ Seats' : `${seatsRemaining} Left`}
                                      </span>
                                    </div>
                                    <p className="text-xs font-extrabold text-[#00026E] mt-2">{fare.tierName}</p>
                                    {fare.fareBasis && (
                                      <p className="text-[10px] font-mono text-slate-500 mt-0.5">
                                        Fare Basis: {fare.fareBasis} · {fare.cabinCode || 'ECO'}
                                      </p>
                                    )}
                                    <div className="mt-2.5 space-y-1.5 text-[11px] text-slate-600">
                                      <p className="flex items-center gap-1.5">
                                        <Briefcase className="h-3.5 w-3.5 text-slate-400 shrink-0" /> Carry-on: {fare.carryOn}
                                      </p>
                                      <p className="flex items-center gap-1.5">
                                        <Luggage className="h-3.5 w-3.5 text-slate-400 shrink-0" /> Baggage: {fare.checkedBaggage}
                                      </p>
                                      <p className="flex items-center gap-1.5">
                                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                        {fare.refundable ? 'Refundable' : 'Non-Refundable'} · {fare.changeable ? 'Changeable' : 'Fixed'}
                                      </p>
                                      <p className="text-[10px] text-slate-500 tabular-nums pt-0.5">
                                        Base {formatPrice(fare.baseFare, flight.currency)} + Tax {formatPrice(fare.taxFare, flight.currency)}
                                      </p>
                                    </div>
                                  </div>
                                  <div className="mt-4 pt-3 border-t border-slate-100">
                                    <div className="flex items-center justify-between mb-2">
                                      <span className="text-base font-extrabold text-[#00026E] tabular-nums">
                                        {formatPrice(fare.totalPrice, flight.currency)}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setFareDetailModal({ flight, fare, tab: 'baggage' })}
                                        className="text-[11px] font-bold text-blue-700 hover:underline cursor-pointer"
                                      >
                                        View More
                                      </button>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => onSelectFare(flight, fare)}
                                      className={`w-full rounded-lg py-2 text-xs font-extrabold cursor-pointer transition-colors ${
                                        isPickedFare
                                          ? 'bg-[#00026E] hover:bg-[#05088f] text-white'
                                          : 'bg-[#FCCD03] hover:bg-[#eec100] text-[#00026E]'
                                      }`}
                                    >
                                      {fare.rbd ? `Select Class ${fare.rbd}` : 'Select Fare'}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {gdsClasses.length > 0 && (
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                            <div>
                              <h4 className="text-xs font-extrabold text-[#00026E]">
                                All GDS Seat Classes &amp; Tariff Table ({gdsClasses.length} Booking Classes)
                              </h4>
                              <p className="text-[11px] text-slate-500">
                                Ordered from lowest fare first — click Pick to preview or Book to reserve any class
                              </p>
                            </div>
                            <span className="text-[11px] font-mono font-bold text-slate-600">
                              {flight.aircraft} · {flight.multiLegs && flight.multiLegs.length > 0 ? `Multi-City (${flight.multiLegs.length} Legs) Tariff` : flight.returnLeg ? 'Round-Trip Tariff' : 'One-Way Tariff'}
                            </span>
                          </div>
                          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                            <table className="w-full text-xs text-left">
                              <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 border-b border-slate-200">
                                <tr>
                                  <th className="py-2 px-3">RBD</th>
                                  <th className="py-2 px-3">Cabin</th>
                                  <th className="py-2 px-3">Fare Basis</th>
                                  <th className="py-2 px-3">Seats Left</th>
                                  <th className="py-2 px-3">Baggage</th>
                                  <th className="py-2 px-3">Rules</th>
                                  <th className="py-2 px-3 text-right">Total Fare</th>
                                  <th className="py-2 px-3 text-right">Action</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100 tabular-nums">
                                {gdsClasses.map((gds, gIdx) => {
                                  const isPicked = activeGds?.rbd === gds.rbd;
                                  return (
                                    <tr
                                      key={`exp_gds_${flight.id}_${gds.rbd}`}
                                      className={isPicked ? 'bg-blue-50/70' : 'hover:bg-slate-50/70'}
                                    >
                                      <td className="py-2 px-3 font-mono font-extrabold text-[#00026E]">
                                        {gds.rbd}
                                        {gIdx === 0 && (
                                          <span className="ml-1.5 text-[9px] font-sans font-extrabold text-emerald-700 uppercase">
                                            1st Lowest
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 font-semibold text-slate-800">
                                        {gds.cabinName}
                                      </td>
                                      <td className="py-2 px-3 font-mono text-[11px] text-slate-500">
                                        {gds.fareBasis}
                                      </td>
                                      <td className={`py-2 px-3 font-bold ${gds.seatsAvailable <= 3 ? 'text-rose-700' : 'text-emerald-700'}`}>
                                        <span>{gds.seatStatusText}</span>
                                        {gds.legBreakdown && gds.legBreakdown.length > 1 && (
                                          <span className="block text-[10px] font-mono font-normal text-slate-500 mt-0.5">
                                            {gds.legBreakdown.map((lb) => `${lb.legLabel}: ${lb.rbd}${lb.seatsAvailable}`).join(' · ')}
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 text-[11px] text-slate-600">
                                        {gds.checkedBaggage} · {gds.carryOn}
                                      </td>
                                      <td className="py-2 px-3 text-[11px] text-slate-600">
                                        {gds.refundable ? 'Refundable' : 'Non-Ref'} · {gds.changeable ? 'Changeable' : 'Fixed'}
                                      </td>
                                      <td className="py-2 px-3 text-right font-extrabold text-[#00026E]">
                                        <span>{formatPrice(gds.totalPrice, flight.currency)}</span>
                                        {agentPricingEligible && showAgentPrice && (
                                          <span className="block text-[10px] font-extrabold text-emerald-700">
                                            Agent: {formatPrice(calculateAgentFlightFare(gds.totalPrice, settings.agentDiscountPercent ?? 6, userProfile?.agentCommissionPercent).agentPriceUsd, flight.currency)}
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 text-right">
                                        <div className="inline-flex items-center gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setSelectedGdsByFlight((prev) => ({ ...prev, [flight.id]: gds.rbd }))
                                            }
                                            className={`rounded-md border px-2 py-1 text-[10px] font-bold cursor-pointer ${
                                              isPicked
                                                ? 'border-[#00026E] bg-[#00026E] text-white'
                                                : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                                            }`}
                                          >
                                            {isPicked ? 'Active' : 'Pick'}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              onSelectFare(
                                                flight,
                                                buildFareOptionFromGds(gds, activeChannel, flight.basePrice),
                                              )
                                            }
                                            className="rounded-md bg-[#FCCD03] hover:bg-[#eec100] px-2.5 py-1 text-[11px] font-extrabold text-[#00026E] cursor-pointer"
                                          >
                                            Book {gds.rbd}
                                          </button>
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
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
        const activeDrawerGds = getActiveGdsClass(drawerFlight);
        const drawerChannel = resolveActiveChannelForFlight(drawerFlight);
        const drawerGdsList = getSortedGdsClasses(drawerFlight);
        const drawerChannels = resolveFlightChannels(drawerFlight);
        const sortedDrawerTiers = [...(drawerFlight.fareOptions ?? [])].sort((a, b) => a.totalPrice - b.totalPrice);
        const pickedTierId = selectedTierIdByFlight[drawerFlight.id];
        const activeDrawerTier = pickedTierId
          ? sortedDrawerTiers.find((t) => t.id === pickedTierId)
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
        const drawerPrice = effectiveDrawerFare.totalPrice;
        const drawerTravelerCount = Math.max(1, searchParams.adults + searchParams.children);
        const drawerTotalPrice = Math.round(drawerPrice * drawerTravelerCount * 100) / 100;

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
                    <AirlineLogo code={drawerFlight.airlineCode} name={drawerFlight.airline} size="xl" />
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
                      ['itinerary', 'Itinerary & Transits'],
                      ['seats', 'GDS Seats & Fares'],
                      ['baggage', 'Baggage & Fares'],
                      ['breakdown', 'Fare Summary'],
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
                          Select channel, booking class, or baggage tier below — live price updates in the bottom booking bar.
                        </p>
                      </div>
                      <span className="rounded-lg bg-[#00026E] text-[#FCCD03] px-2.5 py-1 text-[10px] font-extrabold tabular-nums">
                        Active: {formatPrice(drawerPrice, drawerFlight.currency)}
                      </span>
                    </div>

                    {/* 1. Distribution Channel Switcher */}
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

                    {/* 2. GDS Booking Class (RBD) Switcher */}
                    {drawerGdsList.length > 0 && (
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
                            3. Fare Packages &amp; Flexibility Tiers
                          </span>
                          {activeDrawerTier && (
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
                                  <AirlineLogo code={seg.airlineCode} name={seg.airline} size="sm" />
                                  <div>
                                    <p className="font-bold text-[#00026E]">
                                      {seg.airline} · {seg.flightNumber}
                                    </p>
                                    <p className="text-[11px] text-slate-500">
                                      {seg.aircraft || drawerFlight.aircraft} · {group.legCabin} ({group.legRbd}){group.legFareBasis ? ` · ${group.legFareBasis}` : ''}
                                    </p>
                                  </div>
                                </div>
                                <div className="text-right text-[11px] tabular-nums">
                                  <span className="font-bold text-emerald-700 block">
                                    {group.legSeats} seats left
                                  </span>
                                  <span className="text-slate-500">
                                    {group.legChecked}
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

                                <div className="py-1 px-3 rounded-lg bg-white border border-slate-200 inline-flex items-center gap-2 text-[11px] font-semibold text-slate-600 tabular-nums">
                                  <Clock className="h-3.5 w-3.5 text-[#00026E]" />
                                  Flight Segment {segIdx + 1}: {formatDurationMinutes(seg.durationMinutes)} ·{' '}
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

                                <div className="relative">
                                  <span className="absolute -left-[19px] top-1 h-2.5 w-2.5 rounded-full bg-emerald-600 ring-4 ring-white" />
                                  <div className="flex items-baseline justify-between gap-2">
                                    <span className="text-sm font-extrabold text-[#00026E] tabular-nums">
                                      {seg.arrivalTime.split(' ').pop()}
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
                        {resolveFlightScope(drawerFlight) === 'domestic' ? 'Bangladesh Domestic' : 'International Route'}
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

              {drawerTab === 'breakdown' && (
                <div className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-extrabold text-[#00026E] text-sm">
                      {drawerFlight.multiLegs && drawerFlight.multiLegs.length > 0
                        ? `Multi-City (${drawerFlight.multiLegs.length} Legs) Fare Breakdown`
                        : drawerFlight.returnLeg
                          ? 'Round-Trip Base Breakdown'
                          : 'One-Way Fare Breakdown'}
                    </h4>
                    <span className="text-[11px] font-mono font-bold text-[#00026E]">
                      Class {drawerRbd}{activeDrawerGds?.fareBasis ? ` · ${activeDrawerGds.fareBasis}` : ''}
                    </span>
                  </div>
                  <div className="space-y-2 text-xs">
                    {activeDrawerGds?.legBreakdown && activeDrawerGds.legBreakdown.length > 1 && (
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-3 space-y-1.5 mb-2">
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                          Per-Leg Fare Allocation (Class {drawerRbd})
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
                      <span className="text-slate-600">Base Airfare (1 Adult · Class {drawerRbd})</span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {formatPrice(effectiveDrawerFare.baseFare, drawerFlight.currency)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Airport Taxes &amp; Carrier Fees</span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {formatPrice(effectiveDrawerFare.taxFare, drawerFlight.currency)}
                      </span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-slate-200 font-extrabold text-[#00026E]">
                      <span>Total ({drawerTravelerCount} Traveler{drawerTravelerCount > 1 ? 's' : ''})</span>
                      <span className="tabular-nums">
                        {formatPrice(drawerTotalPrice, drawerFlight.currency)}
                      </span>
                    </div>
                    {agentPricingEligible && showAgentPrice && (() => {
                      const drwAgent = calculateAgentFlightFare(
                        drawerTotalPrice,
                        settings.agentDiscountPercent ?? 6,
                        userProfile?.agentCommissionPercent,
                      );
                      return (
                        <div className="flex justify-between items-center rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-emerald-900 font-extrabold">
                          <span>Agent Net Total (-{drwAgent.appliedPercent}%)</span>
                          <span className="tabular-nums">{formatPrice(drwAgent.agentPriceUsd, drawerFlight.currency)}</span>
                        </div>
                      );
                    })()}
                  </div>
                  <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                    {effectiveDrawerFare.refundable
                      ? 'Eligible for partial refund and date modification subject to airline policy.'
                      : 'Promotional non-refundable fare tier.'}
                  </p>
                </div>
              )}
            </div>

            {/* Colorful Animated Sticky Drawer Booking Footer */}
            <div className="mti-drawer-footer-colorful shrink-0 border-t border-blue-200/90 px-4 sm:px-6 py-3.5 sm:py-4 flex flex-wrap items-center justify-between gap-3">
              <div className="relative z-10 min-w-0 flex-1">
                <p className="text-[10px] uppercase tracking-wider font-extrabold text-blue-800 truncate">
                  {activeDrawerTier ? activeDrawerTier.tierName : drawerChannel.shortLabel}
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
                      Agent Net: {formatPrice(calculateAgentFlightFare(drawerTotalPrice, settings.agentDiscountPercent ?? 6, userProfile?.agentCommissionPercent).agentPriceUsd, drawerFlight.currency)}
                    </span>
                  )}
                  <span className="mti-check-pop inline-flex items-center gap-1 rounded-md bg-emerald-600/10 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600" /> Live Fare Locked
                  </span>
                  {drawerTravelerCount > 1 && (
                    <span className="text-[11px] font-bold text-slate-700 tabular-nums">
                      ({formatPrice(drawerPrice, drawerFlight.currency)}/adult × {drawerTravelerCount})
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
                {fareDetailModal.tab === 'policies' && (
                  <div className="mti-profile-card-colorful rounded-xl border border-blue-200 p-4 space-y-2">
                    <p><strong>Refund Policy:</strong> {fareDetailModal.fare.refundPolicyNote}</p>
                    <p><strong>Date Change:</strong> Allowed subject to fare difference &amp; airline reissue fee.</p>
                  </div>
                )}
                {fareDetailModal.tab === 'breakdown' && (
                  <div className="mti-price-box-animated space-y-2 rounded-xl p-4">
                    <div className="flex justify-between">
                      <span>Base Fare</span>
                      <span className="font-bold tabular-nums">{formatPrice(fareDetailModal.fare.baseFare)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Taxes &amp; Fees</span>
                      <span className="font-bold tabular-nums">{formatPrice(fareDetailModal.fare.taxFare)}</span>
                    </div>
                    <div className="flex justify-between pt-2 border-t border-blue-200 font-extrabold text-[#00026E]">
                      <span>Total per Adult</span>
                      <span className="tabular-nums">{formatPrice(fareDetailModal.fare.totalPrice)}</span>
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

      {/* Explore Fares Modal (Fare Table | Fare Graph) - Viewport Portal */}
      {exploreFaresModal && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 backdrop-blur-[3px] p-3 sm:p-5 overflow-hidden" onClick={() => setExploreFaresModal(null)}>
          <div className="mti-modal-colorful w-full max-w-2xl max-h-[90dvh] rounded-2xl flex flex-col overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mti-colorful-top-ribbon shrink-0" aria-hidden="true" />
            <div className="mti-drawer-header-colorful text-white px-6 py-4 flex items-center justify-between gap-3 shrink-0">
              <div className="relative z-10 min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#FCCD03]">Flexible Date Calendar</p>
                <h3 className="text-base sm:text-lg font-extrabold truncate">
                  Explore Fares — {formatSearchRouteChain(searchParams)}
                </h3>
              </div>
              <button type="button" onClick={() => setExploreFaresModal(null)} className="relative z-10 p-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white cursor-pointer"><X className="h-5 w-5" /></button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6">
              <div className="flex gap-2">
                {(['table', 'graph'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setExploreFaresModal(mode)}
                    className={`mti-option-card px-4 py-2 rounded-xl text-xs font-extrabold capitalize cursor-pointer border ${
                      exploreFaresModal === mode
                        ? 'bg-gradient-to-r from-[#00026E] to-blue-700 text-white border-[#00026E]'
                        : 'bg-white text-slate-600 border-blue-200 hover:border-blue-400'
                    }`}
                  >
                    Fare {mode}
                  </button>
                ))}
              </div>
              {exploreFaresModal === 'table' ? (
                <div className="mt-4 overflow-x-auto rounded-xl border border-blue-100 bg-white/90">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-blue-50/70 text-[#00026E]">
                      <tr>
                        <th className="p-3 font-extrabold">Date</th>
                        <th className="p-3 font-extrabold">Lowest Price</th>
                        <th className="p-3 font-extrabold">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dateStrip.map((d) => (
                        <tr key={d.iso} className="hover:bg-blue-50/40">
                          <td className="p-3 font-semibold">{d.label} ({d.iso})</td>
                          <td className="p-3 font-extrabold text-[#00026E] tabular-nums">{formatPrice(d.price)}</td>
                          <td className="p-3">
                            <button
                              type="button"
                              onClick={() => {
                                setExploreFaresModal(null);
                                const nextParams = buildAdjustedDateParams(d.iso);
                                setQuickDate(nextParams.departureDate);
                                setQuickReturnDate(nextParams.returnDate);
                                onReSearch(nextParams);
                              }}
                              className="rounded-lg bg-blue-50 hover:bg-[#00026E] text-blue-700 hover:text-white px-3 py-1 font-bold transition-colors cursor-pointer"
                            >
                              Select Date
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="mt-6 flex items-end justify-between gap-3 h-52 pt-6 border-b border-slate-200 px-2">
                  {dateStrip.map((d) => {
                    const pct = Math.max(25, Math.min(100, Math.round((d.price / (lowestFare * 1.25)) * 100)));
                    return (
                      <div key={d.iso} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                        <span className="text-[10px] font-bold text-[#00026E] tabular-nums">{formatPrice(d.price)}</span>
                        <div
                          className="w-full max-w-[38px] rounded-t-lg bg-gradient-to-t from-[#00026E] via-blue-600 to-cyan-500 hover:from-[#FCCD03] hover:to-amber-400 transition-colors cursor-pointer"
                          style={{ height: `${pct}%` }}
                          onClick={() => {
                            setExploreFaresModal(null);
                            const nextParams = buildAdjustedDateParams(d.iso);
                            setQuickDate(nextParams.departureDate);
                            setQuickReturnDate(nextParams.returnDate);
                            onReSearch(nextParams);
                          }}
                        />
                        <span className="text-[10px] text-slate-600 font-semibold">{d.label}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>,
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
    walletBalance,
    refreshProfile,
    settings,
    promotions,
    formatPrice,
  } = useAuth();
  const [payingWithWallet, setPayingWithWallet] = useState(false);
  const [savedTravelers, setSavedTravelers] = useState<SavedTraveler[]>([]);
  const totalPassengers = Math.max(1, searchParams.adults + searchParams.children);
  const [passengers, setPassengers] = useState<BookingPassenger[]>(() =>
    buildInitialPassengerList({
      count: totalPassengers,
      adults: searchParams.adults,
      children: searchParams.children,
      userProfile,
      fallbackEmailName: firebaseUser?.displayName || firebaseUser?.email?.split('@')[0],
    }),
  );
  const [email, setEmail] = useState(userProfile?.email || firebaseUser?.email || '');
  const [phone, setPhone] = useState(userProfile?.phone || '');
  const [specialRemarks, setSpecialRemarks] = useState('');

  const [selectedPromoCode, setSelectedPromoCode] = useState('');
  const [manualPromoInput, setManualPromoInput] = useState('');
  const [promoFeedback, setPromoFeedback] = useState('');
  const [addons, setAddons] = useState({
    travelInsurance: false,
    refundProtection: false,
    baggageProtection: false,
    smsWeather: true,
  });
  const [reviewModalOpen, setReviewModalOpen] = useState(false);
  const [error, setError] = useState('');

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
        firstName: p0.firstName || userProfile?.firstName || userProfile?.displayName?.split(' ')[0] || '',
        lastName: p0.lastName || userProfile?.lastName || userProfile?.displayName?.split(' ').slice(1).join(' ') || '',
        dob: p0.dob || userProfile?.dob || '',
        gender: p0.gender || userProfile?.gender || 'Male',
        nationality: p0.nationality || userProfile?.nationality || 'Bangladesh',
        passportNumber: p0.passportNumber || userProfile?.passportNumber || '',
        passportExpiry: p0.passportExpiry || userProfile?.passportExpiry || '',
        passportCountry: p0.passportCountry || userProfile?.passportCountry || 'Bangladesh',
      };
      return [next0, ...prev.slice(1)];
    });
    if (!email && (userProfile?.email || firebaseUser?.email)) {
      setEmail(userProfile?.email || firebaseUser?.email || '');
    }
    if (!phone && userProfile?.phone) setPhone(userProfile.phone);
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

  const travelersCount = Math.max(1, searchParams.adults + searchParams.children);
  const pricing = useMemo(
    () =>
      calculateBookingPricing({
        unitBasePrice: fare.totalPrice,
        bookingType: 'flight',
        travelersCount,
        settings,
        addonsTotal: addonsTotalUsd,
        promo: activePromo,
      }),
    [fare.totalPrice, travelersCount, settings, addonsTotalUsd, activePromo],
  );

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
    const preEstimate = fare.totalPrice * travelersCount + addonsTotalUsd;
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
    const lead = passengers[0];
    const fullName = `${lead.title} ${lead.firstName} ${lead.lastName}`.trim();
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
    const leadDocSummary = [
      lead.passportNumber ? `Passport: ${lead.passportNumber}` : '',
      lead.passportExpiry ? `Exp: ${lead.passportExpiry}` : '',
      lead.mealPreference && lead.mealPreference !== 'Standard' ? `Meal: ${lead.mealPreference}` : '',
      lead.seatPreference && lead.seatPreference !== 'Any' ? `Seat: ${lead.seatPreference}` : '',
    ]
      .filter(Boolean)
      .join(' | ');
    const combinedNotes = [tripSummaryNote, leadDocSummary, specialRemarks.trim()]
      .filter(Boolean)
      .join(' ')
      .slice(0, 490);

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
      passengers,
      baseAmount: pricing.baseAmount,
      markupAmount: pricing.markupAmount,
      taxAmount: pricing.taxAmount,
      discountAmount: pricing.discountAmount,
      totalAmount: pricing.totalAmount,
      currency: 'USD',
      provider: flight.provider,
      ticketDeliveryStatus: 'pending',
      promoCode: activePromo?.code || '',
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
      requirePassport: flight.flightScope === 'international',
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
                  <p className="text-xs text-slate-600 mt-0.5">
                    Provide full passport identity (Given Name, Surname, DOB, Nationality, Passport Number &amp; Expiry) for smooth check-in.
                  </p>
                </div>
              </div>

              <PassengerManifestForm
                passengers={passengers}
                onChange={setPassengers}
                savedTravelers={savedTravelers}
                travelDate={searchParams.departureDate}
                requireDob
                requirePassport={flight.flightScope === 'international'}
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
                      type="text"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+880 1XXX-XXXXXX"
                      className="w-full min-h-[48px] rounded-xl bg-transparent pl-10 pr-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="sm:col-span-2 space-y-2.5">
                  <label className="block text-xs font-extrabold text-[#00026E]">
                    Special Remarks / Quick Assistance Options (Optional)
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {['Wheelchair Assistance', 'Adjacent Seats', 'Bassinet Request', 'Corporate Billing Desk'].map((tag) => {
                      const active = specialRemarks.toLowerCase().includes(tag.toLowerCase());
                      return (
                        <button
                          key={tag}
                          type="button"
                          data-selected={active ? 'true' : 'false'}
                          onClick={() => {
                            const parts = specialRemarks
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean);
                            const nextParts = active
                              ? parts.filter((s) => s.toLowerCase() !== tag.toLowerCase())
                              : [...parts, tag];
                            setSpecialRemarks(nextParts.join(', '));
                          }}
                          className={`mti-option-card inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer ${
                            active
                              ? 'bg-gradient-to-r from-[#00026E] to-blue-700 text-white border-[#00026E]'
                              : 'bg-white text-slate-700 border-blue-200/80 hover:text-[#00026E]'
                          }`}
                        >
                          {active && <Check className="mti-check-pop h-3.5 w-3.5 text-[#FCCD03]" />}
                          <span>{tag}</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="mti-field-box mti-input-colorful relative rounded-xl">
                    <MessageSquare className="h-4 w-4 text-blue-600/75 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      maxLength={220}
                      value={specialRemarks}
                      onChange={(e) => setSpecialRemarks(e.target.value)}
                      placeholder="Special assistance, bassinet request, or corporate desk remark"
                      className="w-full min-h-[48px] rounded-xl bg-transparent pl-10 pr-3.5 py-2.5 text-sm font-medium text-slate-900 focus:outline-none"
                    />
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
                  Total Payable: {formatPrice(pricing.totalAmount)}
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
                  <div className="flex justify-between">
                    <span>Base Fare ({travelersCount} Traveler{travelersCount > 1 ? 's' : ''})</span>
                    <span className="font-bold text-slate-900 tabular-nums">{formatPrice(pricing.baseAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Service &amp; Add-ons</span>
                    <span className="font-bold text-slate-900 tabular-nums">{formatPrice(pricing.markupAmount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Taxes &amp; Surcharges</span>
                    <span className="font-bold text-slate-900 tabular-nums">{formatPrice(pricing.taxAmount)}</span>
                  </div>
                  {pricing.discountAmount > 0 && (
                    <div className="flex justify-between text-emerald-700 font-bold">
                      <span>Promo Discount ({activePromo?.code})</span>
                      <span className="tabular-nums">-{formatPrice(pricing.discountAmount)}</span>
                    </div>
                  )}
                  <div className="pt-3 border-t border-blue-200 flex justify-between items-center text-sm font-extrabold text-[#00026E]">
                    <span>Total Payable</span>
                    <span className="text-xl font-black tabular-nums">{formatPrice(pricing.totalAmount)}</span>
                  </div>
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
                    <span>Base + Markup + Taxes</span>
                    <span className="font-bold tabular-nums">
                      {formatPrice(pricing.baseAmount + pricing.markupAmount + pricing.taxAmount)}
                    </span>
                  </div>
                  {pricing.discountAmount > 0 && (
                    <div className="relative z-10 flex justify-between text-emerald-700 font-bold">
                      <span>Promo Discount ({activePromo?.code})</span>
                      <span className="tabular-nums">-{formatPrice(pricing.discountAmount)}</span>
                    </div>
                  )}
                  <div className="relative z-10 flex justify-between items-center pt-2 border-t border-blue-200 text-sm font-black text-[#00026E]">
                    <span>Total Payable</span>
                    <span className="text-lg tabular-nums">{formatPrice(pricing.totalAmount)}</span>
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
