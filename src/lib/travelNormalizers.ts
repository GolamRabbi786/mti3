import type {
  AirportLocation,
  CabinClassSeatInfo,
  FlightBaggageSummary,
  FlightFareOption,
  FlightLeg,
  FlightResult,
  FlightSegment,
  GdsBookingClassAvailability,
  GdsLegClassDetail,
  HotelResult,
  HotelRoomOption,
  ManualFlight,
  MultiCityLegInput,
  Promotion,
  TravelPackage,
  VisaCountry,
} from './types.ts';
import {
  IATA_AIRPORTS,
  resolveAirportTerminalAndRoad,
  resolveFlightSegmentDistance,
} from './iataDirectory.ts';
import {
  buildChannelFaresForFlight,
  deriveGdsChannelMeta,
} from './apihiver.ts';
import { BD_DOMESTIC_MANUAL_FLIGHTS } from './bdDomesticSchedules.ts';
import {
  annotateAndRankFlights,
  classifyFlightCarrierPriority,
  estimateShortHaulBaseFare,
  getCountryRegionLabel,
  getGlobalNetworkAirlines,
  getHomeAndNearbyAirlines,
  isEuMemberCountry,
  pickCountryHub,
  resolveAirportCountryCode,
} from './countryFlightPriority.ts';

function extractNumCoord(obj: Record<string, unknown>, keys: string[]): number | undefined {
  for (const k of keys) {
    const n = Number(obj[k]);
    if (Number.isFinite(n) && Math.abs(n) <= 180 && n !== 0) return n;
  }
  return undefined;
}

function summarizeFlightSegmentDistances(
  segments: FlightSegment[],
  fallbackOrigin: string,
  fallbackDestination: string,
  fallbackDurationMinutes: number,
  liveSliceObj?: Record<string, unknown>,
): { distanceKm: number; distanceMiles: number } {
  const segSumKm = segments.reduce((sum, s) => sum + (Number(s.distanceKm) || 0), 0);
  if (segSumKm > 0) {
    const distanceKm = Math.round(segSumKm);
    return {
      distanceKm,
      distanceMiles: Math.max(1, Math.round(distanceKm * 0.621371)),
    };
  }
  const liveKm = Number(
    liveSliceObj?.distanceKm ?? liveSliceObj?.distanceInKm ?? liveSliceObj?.distance ?? 0,
  );
  const liveMiles = Number(
    liveSliceObj?.distanceInMiles ?? liveSliceObj?.distanceMiles ?? liveSliceObj?.miles ?? 0,
  );
  return resolveFlightSegmentDistance({
    origin: fallbackOrigin,
    destination: fallbackDestination,
    durationMinutes: fallbackDurationMinutes,
    liveDistanceKm: liveKm > 0 ? liveKm : undefined,
    liveDistanceMiles: liveMiles > 0 ? liveMiles : undefined,
  });
}

export const MAJOR_AIRPORTS: AirportLocation[] = IATA_AIRPORTS;

const BD_DOMESTIC_CODES = new Set(['DAC', 'CXB', 'CGP', 'ZYL', 'SPD', 'JSR', 'BZL', 'RJH']);

function buildRouteTerminalCorridor(segments: FlightSegment[]): string {
  if (!segments || segments.length === 0) return '';
  const stops: string[] = [];
  segments.forEach((seg, idx) => {
    if (idx === 0) {
      stops.push(`${seg.origin}${seg.originTerminal ? ` (${seg.originTerminal})` : ''}`);
    }
    stops.push(`${seg.destination}${seg.destinationTerminal ? ` (${seg.destinationTerminal})` : ''}`);
  });
  return stops.join(' -> ');
}

export function formatDurationMinutes(minutes: number): string {
  const safe = Math.max(15, Math.round(minutes || 0));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${m.toString().padStart(2, '0')}m`;
}

export function computeNightsBetween(checkInDate: string, checkOutDate: string): number {
  const start = Date.parse(checkInDate);
  const end = Date.parse(checkOutDate);
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
    return 1;
  }
  return Math.max(1, Math.min(60, Math.round((end - start) / (1000 * 60 * 60 * 24))));
}

function getCabinMeta(cabinCode: string) {
  const code = (cabinCode || 'ECO').toUpperCase();
  if (code === 'BUS') {
    return { code: 'BUS' as const, name: 'Business Class', rbd: 'J', multiplier: 2.2, carryOn: '2 Pcs × 7kg/Adult', checked: '40kg/Adult' };
  }
  if (code === 'FST') {
    return { code: 'FST' as const, name: 'First Class', rbd: 'F', multiplier: 3.4, carryOn: '2 Pcs × 10kg/Adult', checked: '50kg/Adult' };
  }
  if (code === 'PEC') {
    return { code: 'PEC' as const, name: 'Premium Economy', rbd: 'W', multiplier: 1.4, carryOn: '1 Pc × 10kg/Adult', checked: '25kg/Adult' };
  }
  return { code: 'ECO' as const, name: 'Economy Class', rbd: 'Y', multiplier: 1, carryOn: '1 Pc × 7kg/Adult', checked: '20kg/Adult' };
}

function buildFlightFareTiers(
  baseTotalUsd: number,
  cabinLabel: string,
  refundable: boolean,
  baggage?: FlightBaggageSummary,
  gdsClasses?: GdsBookingClassAvailability[],
  searchedCabin?: string,
): FlightFareOption[] {
  if (gdsClasses && gdsClasses.length > 0) {
    const normSearched = searchedCabin ? searchedCabin.trim().toUpperCase() : '';
    const matchingCabin = normSearched
      ? gdsClasses.filter((g) => g.cabinCode.toUpperCase() === normSearched)
      : [];
    const scopedClasses = matchingCabin.length > 0 ? matchingCabin : gdsClasses;
    const sorted = [...scopedClasses].sort((a, b) => a.totalPrice - b.totalPrice);
    const available = sorted.filter((g) => g.seatsAvailable > 0);
    const pool = available.length >= 2 ? available : sorted;

    const pickFirstUnused = (
      usedRbds: Set<string>,
      predicate: (g: GdsBookingClassAvailability) => boolean,
    ): GdsBookingClassAvailability | undefined => {
      return pool.find((g) => !usedRbds.has(g.rbd) && predicate(g));
    };

    const used = new Set<string>();
    const picked: GdsBookingClassAvailability[] = [];

    // 1st Tier: Absolute lowest-priced available GDS class (Default 1st Selection)
    const tier1 = pool[0];
    if (tier1) {
      used.add(tier1.rbd);
      picked.push(tier1);
    }

    // 2nd Tier: Mid-Economy Value/Flex class (prefer M, K, or B)
    const tier2 =
      pickFirstUnused(used, (g) => g.cabinCode === 'ECO' && ['M', 'K', 'B', 'Q'].includes(g.rbd)) ??
      pickFirstUnused(used, (g) => g.cabinCode === 'ECO') ??
      pickFirstUnused(used, () => true);
    if (tier2) {
      used.add(tier2.rbd);
      picked.push(tier2);
    }

    // 3rd Tier: Premium Economy (E/W) or Full-Flex Economy (Y)
    const tier3 =
      pickFirstUnused(used, (g) => g.cabinCode === 'PEC') ??
      pickFirstUnused(used, (g) => g.rbd === 'Y') ??
      pickFirstUnused(used, () => true);
    if (tier3) {
      used.add(tier3.rbd);
      picked.push(tier3);
    }

    // 4th Tier: Business (D/C/J) or First (A/F) or top available class
    const tier4 =
      pickFirstUnused(used, (g) => g.cabinCode === 'BUS') ??
      pickFirstUnused(used, (g) => g.cabinCode === 'FST') ??
      pickFirstUnused(used, () => true);
    if (tier4) {
      used.add(tier4.rbd);
      picked.push(tier4);
    }

    while (picked.length < Math.min(4, pool.length)) {
      const next = pickFirstUnused(used, () => true);
      if (!next) break;
      used.add(next.rbd);
      picked.push(next);
    }

    picked.sort((a, b) => a.totalPrice - b.totalPrice);

    return picked.map((gds, idx) => ({
      id: `fare_${gds.rbd}_${gds.cabinCode}`,
      tierName: idx === 0 ? `${gds.cabinName} · Class ${gds.rbd} (Lowest)` : `${gds.cabinName} · Class ${gds.rbd}`,
      rbd: gds.rbd,
      cabinCode: gds.cabinCode,
      fareBasis: gds.fareBasis,
      seatsAvailable: gds.seatsAvailable,
      baseFare: gds.baseFare,
      taxFare: gds.taxFare,
      totalPrice: gds.totalPrice,
      carryOn: gds.carryOn,
      checkedBaggage: gds.checkedBaggage,
      refundable: gds.refundable,
      changeable: gds.changeable,
      refundPolicyNote: `${gds.fareBasis} · ${gds.refundPolicyNote}`,
    }));
  }

  const tax = Math.round(baseTotalUsd * 0.25 * 100) / 100;
  const base = Math.round((baseTotalUsd - tax) * 100) / 100;
  const baseCarryOn = baggage?.carryOn || '1 Pc x 7kg/Adult';
  const baseChecked = baggage?.checked || '20kg/Adult';
  const extraWeightBase = baggage?.checkedWeightKg ?? 20;
  return [
    {
      id: 'tier_saver',
      tierName: `${cabinLabel}`,
      baseFare: base,
      taxFare: tax,
      totalPrice: Math.round(baseTotalUsd * 100) / 100,
      carryOn: baseCarryOn,
      checkedBaggage: baseChecked,
      refundable,
      changeable: true,
      refundPolicyNote: 'Partially refundable with airline cancellation fee + platform service charge.',
    },
    {
      id: 'tier_go',
      tierName: `${cabinLabel} | Star Go`,
      baseFare: Math.round(base * 1.18 * 100) / 100,
      taxFare: tax,
      totalPrice: Math.round((base * 1.18 + tax) * 100) / 100,
      carryOn: baseCarryOn,
      checkedBaggage: `${Math.max(25, extraWeightBase + 5)}kg/Adult`,
      refundable: true,
      changeable: true,
      refundPolicyNote: 'Flexible date change with reduced reissue fee.',
    },
    {
      id: 'tier_easy',
      tierName: `${cabinLabel} | Star Easy`,
      baseFare: Math.round(base * 1.38 * 100) / 100,
      taxFare: tax,
      totalPrice: Math.round((base * 1.38 + tax) * 100) / 100,
      carryOn: baseCarryOn,
      checkedBaggage: `${Math.max(30, extraWeightBase + 10)}kg/Adult`,
      refundable: true,
      changeable: true,
      refundPolicyNote: 'Priority boarding, extra baggage, and standard refund flexibility.',
    },
    {
      id: 'tier_prime',
      tierName: `${cabinLabel} | Star Prime`,
      baseFare: Math.round(base * 1.65 * 100) / 100,
      taxFare: tax,
      totalPrice: Math.round((base * 1.65 + tax) * 100) / 100,
      carryOn: '2 Pc x 7kg/Adult',
      checkedBaggage: `${Math.max(40, extraWeightBase + 20)}kg/Adult`,
      refundable: true,
      changeable: true,
      refundPolicyNote: 'Full flexibility with zero airline change penalty up to 6 hours prior.',
    },
  ];
}

function addDaysIso(isoDate: string, days: number): string {
  const ms = Date.parse(isoDate);
  const base = Number.isNaN(ms) ? Date.now() : ms;
  return new Date(base + days * 86400000).toISOString().slice(0, 10);
}

function deriveReturnFlightNumber(flightNumber: string): string {
  const m = flightNumber.match(/^([A-Z0-9]+-?)(\d+)$/i);
  if (!m) return `${flightNumber}R`;
  const num = Number(m[2]);
  return `${m[1]}${num % 2 === 0 ? Math.max(101, num - 1) : num + 1}`;
}

function shiftClock(hhmm: string, addHours: number): string {
  const m = hhmm.match(/(\d{1,2}):(\d{2})/);
  if (!m) return '18:45';
  const totalMins = (Number(m[1]) * 60 + Number(m[2]) + addHours * 60) % (24 * 60);
  const hh = Math.floor((totalMins < 0 ? totalMins + 1440 : totalMins) / 60);
  const mm = (totalMins < 0 ? totalMins + 1440 : totalMins) % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function addMinutesToDateTime(dateIso: string, hhmm: string, addMinutes: number): { date: string; time: string; dateTime: string } {
  const m = hhmm.match(/(\d{1,2}):(\d{2})/);
  const baseH = m ? Number(m[1]) : 9;
  const baseM = m ? Number(m[2]) : 0;
  const totalMins = baseH * 60 + baseM + Math.max(0, Math.round(addMinutes));
  const dayOffset = Math.floor(totalMins / (24 * 60));
  const remMins = totalMins % (24 * 60);
  const hh = Math.floor(remMins / 60);
  const mm = remMins % 60;
  const date = addDaysIso(dateIso, dayOffset);
  const time = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  return { date, time, dateTime: `${date} ${time}` };
}

function buildTransitSummaryText(segments: FlightSegment[]): string {
  if (!segments || segments.length <= 1) {
    return 'Direct Non-Stop';
  }
  const stopParts: string[] = [];
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i];
    const airportCode = seg.layoverAirportCode || seg.destination;
    const cityLabel = seg.layoverCity || seg.destinationCity || airportCode;
    const wait = seg.layoverMinutesAfter ? formatDurationMinutes(seg.layoverMinutesAfter) : '1h 45m';
    const nextClock = seg.nextDepartureTime ? ` · Next ${seg.nextDepartureTime.split(' ').pop()}` : '';
    stopParts.push(`${cityLabel} (${airportCode} · ${wait}${nextClock})`);
  }
  return `${stopParts.length} Stop${stopParts.length > 1 ? 's' : ''} via ${stopParts.join(' & ')}`;
}

function extractLiveBaggage(
  item: Record<string, unknown>,
  slice: Record<string, unknown>,
  seg: Record<string, unknown>,
  cabinCode: string,
  isDomestic: boolean,
): FlightBaggageSummary {
  const rawBag =
    (seg.baggageAllowance as Record<string, unknown> | undefined) ??
    (seg.baggage as Record<string, unknown> | undefined) ??
    (slice.baggageAllowance as Record<string, unknown> | undefined) ??
    (item.baggageAllowance as Record<string, unknown> | undefined) ??
    (item.baggage as Record<string, unknown> | undefined);

  const meta = getCabinMeta(cabinCode);
  let checkedWeightKg =
    cabinCode === 'FST'
      ? 50
      : cabinCode === 'BUS'
        ? 40
        : cabinCode === 'PEC'
          ? isDomestic
            ? 25
            : 35
          : isDomestic
            ? 20
            : 30;
  let checkedPieces = cabinCode === 'BUS' || cabinCode === 'FST' || !isDomestic ? 2 : 1;
  let checkedLabel = `${checkedWeightKg}kg (${checkedPieces} ${checkedPieces > 1 ? 'Pcs' : 'Pc'})`;
  let carryOnLabel = meta.carryOn;
  let sourceLabel = isDomestic ? 'Domestic Carrier Baggage Rule' : 'IATA Weight Concept Rule';

  if (rawBag && typeof rawBag === 'object') {
    const checkedObj = (rawBag.checked as Record<string, unknown> | undefined) ?? rawBag;
    const carryObj = rawBag.carryOn as Record<string, unknown> | undefined;
    const rawKg = Number(checkedObj.weightKg ?? checkedObj.weight ?? checkedObj.kg ?? 0);
    const rawPcs = Number(checkedObj.pieces ?? checkedObj.quantity ?? checkedObj.count ?? 0);
    if (Number.isFinite(rawKg) && rawKg > 0) {
      checkedWeightKg = rawKg;
      checkedLabel = rawPcs > 0 ? `${rawKg}kg (${rawPcs} ${rawPcs > 1 ? 'Pcs' : 'Pc'})` : `${rawKg}kg Checked`;
      sourceLabel = 'Live Carrier Baggage Feed';
    } else if (Number.isFinite(rawPcs) && rawPcs > 0) {
      checkedPieces = rawPcs;
      checkedWeightKg = rawPcs * 23;
      checkedLabel = `${rawPcs} ${rawPcs > 1 ? 'Pcs' : 'Pc'} × 23kg`;
      sourceLabel = 'Live Carrier Baggage Feed';
    } else if (typeof rawBag.checkedText === 'string' && rawBag.checkedText.trim()) {
      checkedLabel = rawBag.checkedText.trim();
      sourceLabel = 'Live Carrier Baggage Feed';
    }
    if (carryObj && typeof carryObj === 'object') {
      const cKg = Number(carryObj.weightKg ?? carryObj.kg ?? 7);
      const cPcs = Number(carryObj.pieces ?? carryObj.quantity ?? 1);
      if (Number.isFinite(cKg) && cKg > 0) {
        carryOnLabel = `${Math.max(1, cPcs)} ${cPcs > 1 ? 'Pcs' : 'Pc'} × ${cKg}kg Cabin`;
      }
    }
  } else {
    const incBags = seg.includedCheckedBags as Record<string, unknown> | undefined;
    if (incBags && typeof incBags === 'object') {
      const qty = Number(incBags.quantity ?? incBags.weight ?? 0);
      if (Number.isFinite(qty) && qty > 0) {
        checkedPieces = qty <= 4 ? qty : 1;
        checkedWeightKg = qty <= 4 ? qty * 23 : qty;
        checkedLabel = qty <= 4 ? `${qty} ${qty > 1 ? 'Pcs' : 'Pc'} × 23kg` : `${qty}kg Checked`;
        sourceLabel = 'Live Carrier Baggage Feed';
      }
    }
  }

  return {
    carryOn: carryOnLabel,
    checked: checkedLabel,
    checkedPieces,
    checkedWeightKg,
    sourceLabel,
  };
}

function buildSeatBreakdownForAircraft(params: {
  aircraft: string;
  searchedCabin: string;
  searchedSeats: number;
  baseEcoPrice: number;
  isDomestic: boolean;
  seed?: number;
}): CabinClassSeatInfo[] {
  const { aircraft, searchedCabin, searchedSeats, baseEcoPrice, isDomestic, seed = 1 } = params;
  const ac = (aircraft || '').toLowerCase();
  const isTurboprop = ac.includes('atr') || ac.includes('dash') || ac.includes('q400');
  const isWidebody = ac.includes('777') || ac.includes('a350') || ac.includes('787') || ac.includes('a380') || ac.includes('a330');

  const tiers: Array<{ code: 'ECO' | 'PEC' | 'BUS' | 'FST'; rbd: string; seats: number }> = isTurboprop
    ? [
        { code: 'ECO', rbd: 'Y', seats: 14 + ((seed * 5) % 18) },
        { code: 'PEC', rbd: 'W', seats: 4 + ((seed * 3) % 6) },
      ]
    : isWidebody && !isDomestic
      ? [
          { code: 'ECO', rbd: 'Y', seats: 18 + ((seed * 7) % 24) },
          { code: 'PEC', rbd: 'W', seats: 6 + ((seed * 3) % 8) },
          { code: 'BUS', rbd: 'J', seats: 4 + ((seed * 2) % 7) },
          { code: 'FST', rbd: 'F', seats: 2 + (seed % 3) },
        ]
      : [
          { code: 'ECO', rbd: 'Y', seats: 14 + ((seed * 7) % 20) },
          { code: 'PEC', rbd: 'W', seats: 5 + ((seed * 3) % 7) },
          { code: 'BUS', rbd: 'J', seats: 3 + ((seed * 2) % 5) },
        ];

  return tiers.map((t) => {
    const meta = getCabinMeta(t.code);
    const isSearched = t.code === searchedCabin.toUpperCase();
    const checked =
      t.code === 'FST'
        ? '50kg Checked'
        : t.code === 'BUS'
          ? '40kg Checked'
          : t.code === 'PEC'
            ? isDomestic
              ? '25kg Checked'
              : '35kg Checked'
            : isDomestic
              ? '20kg Checked'
              : '30kg Checked';
    return {
      cabinCode: t.code,
      cabinName: meta.name,
      bookingClass: t.rbd,
      availableSeats: isSearched ? Math.max(1, searchedSeats) : t.seats,
      pricePerAdult: Math.round(baseEcoPrice * meta.multiplier * 100) / 100,
      checkedBaggage: checked,
      carryOn: meta.carryOn,
    };
  });
}

export interface GdsLegInputMeta {
  legIndex: number;
  legLabel: string;
  route: string;
  flightNumber: string;
  airline: string;
  airlineCode: string;
  seatsBaseline?: number;
  weightShare: number;
  checkedBaggage?: string;
  carryOn?: string;
}

export function buildGdsClassesForFlight(params: {
  aircraft: string;
  airlineCode: string;
  searchedCabin: string;
  searchedRbd?: string;
  searchedPrice: number;
  searchedSeats: number;
  isDomestic: boolean;
  isRoundWay: boolean;
  isMultiCity?: boolean;
  refundable: boolean;
  baggage: FlightBaggageSummary;
  liveItem?: Record<string, unknown>;
  liveSlice?: Record<string, unknown>;
  legsMeta?: GdsLegInputMeta[];
  seed?: number;
}): GdsBookingClassAvailability[] {
  const {
    aircraft,
    airlineCode,
    searchedCabin,
    searchedRbd,
    searchedPrice,
    searchedSeats,
    isDomestic,
    isRoundWay,
    isMultiCity = false,
    refundable,
    baggage,
    liveItem,
    liveSlice,
    legsMeta,
    seed = 1,
  } = params;

  const searchedCode = (['ECO', 'PEC', 'BUS', 'FST'].includes(searchedCabin.toUpperCase())
    ? searchedCabin.toUpperCase()
    : 'ECO') as 'ECO' | 'PEC' | 'BUS' | 'FST';

  const ac = (aircraft || '').toLowerCase();
  const isTurboprop = ac.includes('atr') || ac.includes('dash') || ac.includes('q400');
  const isWidebody =
    ac.includes('777') || ac.includes('a350') || ac.includes('787') || ac.includes('a380') || ac.includes('a330');

  interface RbdSpec {
    rbd: string;
    cabinCode: 'ECO' | 'PEC' | 'BUS' | 'FST';
    multiplier: number;
    seats: number;
    refundable: boolean;
    changeable: boolean;
    note: string;
  }

  const ecoSpecs: RbdSpec[] = [
    { rbd: 'L', cabinCode: 'ECO', multiplier: 1.0, seats: 2 + (seed % 3), refundable: false, changeable: true, note: 'Saver RBD · Changeable with fee, non-refundable' },
    { rbd: 'Q', cabinCode: 'ECO', multiplier: 1.07, seats: 3 + ((seed * 2) % 4), refundable: refundable, changeable: true, note: 'Value RBD · Standard reissue & partial refund' },
    { rbd: 'K', cabinCode: 'ECO', multiplier: 1.15, seats: 5 + (seed % 4), refundable: true, changeable: true, note: 'Standard RBD · Reduced reissue penalty' },
    { rbd: 'M', cabinCode: 'ECO', multiplier: 1.24, seats: 7 + (seed % 3), refundable: true, changeable: true, note: 'Flex RBD · Free seat selection & flexible dates' },
    { rbd: 'B', cabinCode: 'ECO', multiplier: 1.33, seats: 8 + (seed % 2), refundable: true, changeable: true, note: 'Plus RBD · Priority boarding & higher baggage' },
    { rbd: 'Y', cabinCode: 'ECO', multiplier: 1.44, seats: 9, refundable: true, changeable: true, note: 'Full-Flex Economy · Zero change fee up to 6h prior' },
  ];

  const pecSpecs: RbdSpec[] = [
    { rbd: 'E', cabinCode: 'PEC', multiplier: 1.52, seats: 3 + (seed % 4), refundable: true, changeable: true, note: 'Premium Saver · Extra legroom & priority check-in' },
    { rbd: 'W', cabinCode: 'PEC', multiplier: 1.68, seats: 5 + (seed % 5), refundable: true, changeable: true, note: 'Full Premium Economy · Priority baggage & refund' },
  ];

  const busSpecs: RbdSpec[] = [
    { rbd: 'D', cabinCode: 'BUS', multiplier: 2.2, seats: 2 + (seed % 3), refundable: true, changeable: true, note: 'Business Value · Lounge access & lie-flat/recliner' },
    { rbd: 'C', cabinCode: 'BUS', multiplier: 2.45, seats: 4 + (seed % 4), refundable: true, changeable: true, note: 'Business Standard · Chauffeur/lounge & flexible refund' },
    { rbd: 'J', cabinCode: 'BUS', multiplier: 2.75, seats: 6 + (seed % 4), refundable: true, changeable: true, note: 'Full-Flex Business · Unrestricted date/route changes' },
  ];

  const fstSpecs: RbdSpec[] = [
    { rbd: 'A', cabinCode: 'FST', multiplier: 3.4, seats: 1 + (seed % 2), refundable: true, changeable: true, note: 'First Saver · Private suite & 50kg baggage' },
    { rbd: 'F', cabinCode: 'FST', multiplier: 3.85, seats: 2 + (seed % 3), refundable: true, changeable: true, note: 'Full First Class · Private dining & unrestricted refund' },
  ];

  const baseSpecs: RbdSpec[] = isTurboprop
    ? [...ecoSpecs, pecSpecs[1]]
    : isWidebody && !isDomestic
      ? [...ecoSpecs, ...pecSpecs, ...busSpecs, ...fstSpecs]
      : [...ecoSpecs, ...pecSpecs, ...busSpecs];

  const specs: RbdSpec[] =
    searchedCode === 'FST' && !baseSpecs.some((s) => s.cabinCode === 'FST')
      ? [...baseSpecs, ...fstSpecs]
      : searchedCode === 'BUS' && !baseSpecs.some((s) => s.cabinCode === 'BUS')
        ? [...baseSpecs, ...busSpecs]
        : searchedCode === 'PEC' && !baseSpecs.some((s) => s.cabinCode === 'PEC')
          ? [...baseSpecs, ...pecSpecs]
          : baseSpecs;

  const explicitSpec = searchedRbd ? specs.find((s) => s.rbd === searchedRbd.toUpperCase() && s.cabinCode === searchedCode) : undefined;
  const defaultAnchorSpec =
    searchedCode === 'ECO'
      ? specs[0]
      : searchedCode === 'PEC'
        ? (specs.find((s) => s.cabinCode === 'PEC') ?? specs[0])
        : searchedCode === 'BUS'
          ? (specs.find((s) => s.cabinCode === 'BUS') ?? specs[0])
          : (specs.find((s) => s.cabinCode === 'FST') ?? specs[0]);
  const anchorSpec = (liveItem && explicitSpec) ? explicitSpec : defaultAnchorSpec;
  const anchorRbd = anchorSpec.rbd;
  const calibratedBaseEco = Math.max(25, searchedPrice / anchorSpec.multiplier);

  // Extract any real live fare families / RBD entries when upstream flight API supplies them
  const liveOverrides = new Map<string, { price?: number; seats?: number; checked?: string; carryOn?: string; source: string }>();
  if (liveItem || liveSlice) {
    const rawFamilies = [
      ...(Array.isArray(liveItem?.fareFamilies) ? (liveItem.fareFamilies as Record<string, unknown>[]) : []),
      ...(Array.isArray(liveItem?.cabinClasses) ? (liveItem.cabinClasses as Record<string, unknown>[]) : []),
      ...(Array.isArray(liveItem?.bookingClasses) ? (liveItem.bookingClasses as Record<string, unknown>[]) : []),
      ...(Array.isArray(liveSlice?.cabins) ? (liveSlice.cabins as Record<string, unknown>[]) : []),
    ];
    for (const fam of rawFamilies) {
      if (!fam || typeof fam !== 'object') continue;
      const code = String(fam.bookingClass ?? fam.rbd ?? fam.classCode ?? '').slice(0, 2).toUpperCase();
      if (!code) continue;
      const famPrice = Number(fam.totalPrice ?? fam.price ?? fam.amount ?? 0);
      const famSeats = Number(fam.seatsAvailable ?? fam.seatCount ?? fam.availableSeats ?? 0);
      liveOverrides.set(code, {
        price: Number.isFinite(famPrice) && famPrice > 0 ? famPrice : undefined,
        seats: Number.isFinite(famSeats) && famSeats > 0 ? famSeats : undefined,
        source: 'Duffel Live Fare',
      });
    }
    liveOverrides.set(anchorRbd, {
      price: searchedPrice,
      seats: Math.max(1, searchedSeats),
      checked: baggage.checked,
      carryOn: baggage.carryOn,
      source: 'Duffel Live Fare',
    });
  }

  const tripTag = isMultiCity ? 'MC' : isRoundWay ? 'RT' : 'OW';
  const totalWeight =
    legsMeta && legsMeta.length > 0
      ? legsMeta.reduce((acc, l) => acc + Math.max(0.05, l.weightShare), 0)
      : 1;

  const mapped = specs.map((spec) => {
    const meta = getCabinMeta(spec.cabinCode);
    const override = liveOverrides.get(spec.rbd);
    const isAnchor = spec.rbd === anchorRbd;
    const rawTotal =
      override?.price ??
      (isAnchor ? searchedPrice : Math.round(calibratedBaseEco * spec.multiplier * 100) / 100);
    const totalPrice = Math.round(rawTotal * 100) / 100;
    const taxFare = Math.round(totalPrice * 0.25 * 100) / 100;
    const baseFare = Math.round((totalPrice - taxFare) * 100) / 100;

    const baseSeats =
      override?.seats ??
      (isAnchor ? Math.max(1, Math.min(99, searchedSeats)) : spec.seats);

    const checkedKg =
      spec.cabinCode === 'FST'
        ? Math.max(50, (baggage.checkedWeightKg ?? 30) + 20)
        : spec.cabinCode === 'BUS'
          ? Math.max(40, (baggage.checkedWeightKg ?? 30) + 10)
          : spec.cabinCode === 'PEC'
            ? isDomestic
              ? 25
              : Math.max(35, (baggage.checkedWeightKg ?? 30) + 5)
            : spec.rbd === 'B' || spec.rbd === 'Y'
              ? (baggage.checkedWeightKg ?? (isDomestic ? 20 : 30)) + 10
              : baggage.checkedWeightKg ?? (isDomestic ? 20 : 30);

    const checkedPieces =
      spec.cabinCode === 'BUS' || spec.cabinCode === 'FST' || !isDomestic ? 2 : 1;
    const checkedBaggage =
      override?.checked ??
      (isAnchor && spec.cabinCode === searchedCode
        ? baggage.checked
        : `${checkedKg}kg (${checkedPieces} ${checkedPieces > 1 ? 'Pcs' : 'Pc'})`);
    const carryOn = override?.carryOn ?? (isAnchor && spec.cabinCode === searchedCode ? baggage.carryOn : meta.carryOn);

    let legBreakdown: GdsLegClassDetail[] | undefined;
    let effectiveSeats = baseSeats;

    if (legsMeta && legsMeta.length > 0) {
      let runningLegSum = 0;
      legBreakdown = legsMeta.map((lm, lIdx) => {
        const isLast = lIdx === legsMeta.length - 1;
        const share = Math.max(0.05, lm.weightShare) / totalWeight;
        const legPrice = isLast
          ? Math.max(1, Math.round((totalPrice - runningLegSum) * 100) / 100)
          : Math.round(totalPrice * share * 100) / 100;
        runningLegSum += legPrice;

        const legBaseline = lm.seatsBaseline ?? baseSeats;
        const legSeats = Math.max(
          1,
          Math.min(99, lIdx === 0 ? baseSeats : Math.min(legBaseline, Math.max(1, baseSeats + (lIdx % 2 === 0 ? 1 : 0)))),
        );
        const legCarrier = (lm.airlineCode || airlineCode).slice(0, 2).toUpperCase();
        const legChecked =
          spec.cabinCode === searchedCode && lm.checkedBaggage
            ? lm.checkedBaggage
            : checkedBaggage;
        const legCarry =
          spec.cabinCode === searchedCode && lm.carryOn
            ? lm.carryOn
            : carryOn;

        return {
          legIndex: lm.legIndex,
          legLabel: lm.legLabel,
          route: lm.route,
          flightNumber: lm.flightNumber,
          airline: lm.airline,
          airlineCode: lm.airlineCode,
          rbd: spec.rbd,
          cabinCode: spec.cabinCode,
          cabinName: meta.name,
          fareBasis: `${spec.rbd}${tripTag}${legCarrier}${lm.legIndex}`,
          seatsAvailable: legSeats,
          checkedBaggage: legChecked,
          carryOn: legCarry,
          legTotalPrice: legPrice,
        };
      });
      effectiveSeats = Math.min(...legBreakdown.map((lb) => lb.seatsAvailable));
    }

    return {
      rbd: spec.rbd,
      cabinCode: spec.cabinCode,
      cabinName: meta.name,
      fareBasis: `${spec.rbd}${tripTag}${airlineCode.slice(0, 2).toUpperCase()}`,
      seatsAvailable: effectiveSeats,
      seatStatusText: effectiveSeats <= 0 ? 'Waitlist' : effectiveSeats >= 9 ? '9+ Seats' : `${effectiveSeats} ${effectiveSeats === 1 ? 'Seat' : 'Seats'} Left`,
      baseFare,
      taxFare,
      totalPrice,
      checkedBaggage,
      carryOn,
      refundable: spec.refundable,
      changeable: spec.changeable,
      refundPolicyNote: spec.note,
      isSearchedCabin: spec.cabinCode === searchedCode,
      source: override?.source ?? (liveItem ? (isMultiCity ? 'Live Multi-City RBD' : 'Live Fare Matrix') : (isMultiCity ? 'MTI Multi-City GDS' : 'MTI GDS Tariff')),
      legBreakdown,
    };
  });

  // Always order GDS classes from lowest price to highest so index 0 is the lowest-priced default selection
  return mapped.sort((a, b) => a.totalPrice - b.totalPrice);
}

const HOTEL_GALLERY_FALLBACKS = [
  '/src/assets/images/dest_dubai_hotel_1796657924950.jpg',
  '/src/assets/images/dest_london_suite_1796657926337.jpg',
  '/src/assets/images/dest_tokyo_skyline_1796657926199.jpg',
  '/src/assets/images/promo_hotel_resort_deal_1796684998662.jpg',
  '/src/assets/images/promo_boutique_hotel_stay_1796684998788.jpg',
  '/src/assets/images/hero_gozayaan_ocean_1796659113329.jpg',
];

function formatClock12h(raw?: string, fallback = '02:00 PM'): string {
  if (!raw) return fallback;
  const trimmed = String(raw).trim();
  if (/am|pm/i.test(trimmed)) return trimmed.toUpperCase();
  const m = trimmed.match(/^(\d{1,2}):(\d{2})/);
  if (!m) return fallback;
  const h = Number(m[1]);
  const min = m[2];
  if (!Number.isFinite(h) || h < 0 || h > 23) return fallback;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${min} ${suffix}`;
}

export function formatHotelMealPlanLabel(code: 'RO' | 'BB' | 'HB'): string {
  if (code === 'BB') return 'Breakfast Included (BB)';
  if (code === 'HB') return 'Half Board — Breakfast & Dinner (HB)';
  return 'Room Only (RO)';
}

export function applyMealPlanToRoom(
  room: HotelRoomOption,
  targetPlan: 'RO' | 'BB' | 'HB',
): HotelRoomOption {
  const currentPlan: 'RO' | 'BB' | 'HB' =
    room.mealPlanCode || (room.breakfastIncluded ? 'BB' : 'RO');
  if (currentPlan === targetPlan && room.mealPlanLabel) {
    return room;
  }

  const baseRate = Math.max(20, Number(room.discountedRate) || 50);
  const bbUp = Math.max(8, Number(room.breakfastUpgradePerNight) || Math.round(baseRate * 0.12));
  const hbUp = Math.max(
    bbUp + 8,
    Number(room.halfBoardUpgradePerNight) || Math.round(baseRate * 0.28),
  );

  let roRate = baseRate;
  if (currentPlan === 'BB') {
    roRate = Math.max(20, baseRate - bbUp);
  } else if (currentPlan === 'HB') {
    roRate = Math.max(20, baseRate - hbUp);
  }

  const nextRate =
    targetPlan === 'RO'
      ? Math.round(roRate)
      : targetPlan === 'BB'
        ? Math.round(roRate + bbUp)
        : Math.round(roRate + hbUp);

  const ratio = baseRate > 0 ? nextRate / baseRate : 1;
  const nextRack = Math.max(nextRate + 5, Math.round((room.rackRate || nextRate * 1.25) * ratio));

  return {
    ...room,
    discountedRate: nextRate,
    rackRate: nextRack,
    taxesAndFees: Math.round(nextRate * 0.117),
    breakfastIncluded: targetPlan !== 'RO',
    mealPlanCode: targetPlan,
    mealPlanLabel: formatHotelMealPlanLabel(targetPlan),
    breakfastUpgradePerNight: bbUp,
    halfBoardUpgradePerNight: hbUp,
  };
}

export function buildHotelRooms(
  hotelName: string,
  baseRate: number,
  img?: string,
  opts?: {
    breakfastDefault?: boolean;
    freeCancelDefault?: boolean;
    primaryRoomName?: string;
    city?: string;
  },
): HotelRoomOption[] {
  const safeBase = Math.max(25, Math.round(Number(baseRate) || 75));
  const defaultBb = opts?.breakfastDefault !== false;
  const defaultRefund = opts?.freeCancelDefault !== false;
  const bbUp = Math.max(8, Math.round(safeBase * 0.12));
  const hbUp = Math.max(18, Math.round(safeBase * 0.28));
  const cityHint = (opts?.city || '').toLowerCase();
  const isCoastal =
    cityHint.includes('cox') ||
    cityHint.includes('phuket') ||
    cityHint.includes('bali') ||
    cityHint.includes('male') ||
    cityHint.includes('dubai');
  const viewPrimary = isCoastal ? 'Ocean / Marina Balcony View' : 'City Skyline & Courtyard View';
  const viewSuite = isCoastal ? 'Panoramic Sea & Sunset Terrace' : 'Corner Executive Horizon View';

  return [
    {
      id: 'rm_deluxe_twin_balcony',
      name: opts?.primaryRoomName || 'Super Deluxe Twin with Balcony',
      bedConfig: '2 Twin Beds (Convertible to King) · Sofa Seating',
      maxGuests: 3,
      roomsLeft: 7,
      rackRate: Math.round(safeBase * 1.35),
      discountedRate: safeBase,
      taxesAndFees: Math.round(safeBase * 0.117),
      discountPercent: 26,
      refundable: defaultRefund,
      breakfastIncluded: defaultBb,
      mealPlanCode: defaultBb ? 'BB' : 'RO',
      mealPlanLabel: formatHotelMealPlanLabel(defaultBb ? 'BB' : 'RO'),
      breakfastUpgradePerNight: bbUp,
      halfBoardUpgradePerNight: hbUp,
      roomSizeSqm: 36,
      viewType: viewPrimary,
      instantConfirm: true,
      freeCancellationUntil: defaultRefund ? '00:01 before check-in day' : 'Non-refundable promotional rate',
      amenities: ['Private Balcony', 'High-Speed Wi-Fi', 'Rain Shower', 'Air Conditioning', 'Electric Kettle'],
      imageUrl: img || HOTEL_GALLERY_FALLBACKS[0],
    },
    {
      id: 'rm_premier_king',
      name: 'Premier Deluxe King Room',
      bedConfig: '1 Plush King Bed · Ergonomic Work Desk',
      maxGuests: 2,
      roomsLeft: 5,
      rackRate: Math.round(safeBase * 1.44),
      discountedRate: Math.round(safeBase * 1.08),
      taxesAndFees: Math.round(safeBase * 1.08 * 0.117),
      discountPercent: 25,
      refundable: true,
      breakfastIncluded: true,
      mealPlanCode: 'BB',
      mealPlanLabel: formatHotelMealPlanLabel('BB'),
      breakfastUpgradePerNight: bbUp,
      halfBoardUpgradePerNight: hbUp,
      roomSizeSqm: 40,
      viewType: viewPrimary,
      instantConfirm: true,
      freeCancellationUntil: '00:01 before check-in day',
      amenities: ['King Bed Setup', 'Complimentary Breakfast', 'Smart TV 55"', 'In-Room Safe', 'Mini Fridge'],
      imageUrl: HOTEL_GALLERY_FALLBACKS[1],
    },
    {
      id: 'rm_executive_lounge_suite',
      name: `Executive Club Suite — ${hotelName}`,
      bedConfig: '1 King Bed + Separate Living Parlor',
      maxGuests: 3,
      roomsLeft: 4,
      rackRate: Math.round(safeBase * 1.66),
      discountedRate: Math.round(safeBase * 1.28),
      taxesAndFees: Math.round(safeBase * 1.28 * 0.117),
      discountPercent: 23,
      refundable: true,
      breakfastIncluded: true,
      mealPlanCode: 'BB',
      mealPlanLabel: formatHotelMealPlanLabel('BB'),
      breakfastUpgradePerNight: bbUp,
      halfBoardUpgradePerNight: hbUp,
      roomSizeSqm: 52,
      viewType: viewSuite,
      instantConfirm: true,
      freeCancellationUntil: '00:01 before check-in day',
      amenities: ['Club Lounge Access', 'Bathtub & Rain Shower', 'Welcome Fruit Basket', 'Late Check-out (1 PM)'],
      imageUrl: HOTEL_GALLERY_FALLBACKS[2],
    },
    {
      id: 'rm_family_panorama_suite',
      name: `Grand Family 2-Bed Panorama Suite`,
      bedConfig: '1 King Bed + 2 Twin Beds · Connecting Family Wing',
      maxGuests: 5,
      roomsLeft: 2,
      rackRate: Math.round(safeBase * 1.95),
      discountedRate: Math.round(safeBase * 1.54),
      taxesAndFees: Math.round(safeBase * 1.54 * 0.117),
      discountPercent: 21,
      refundable: true,
      breakfastIncluded: true,
      mealPlanCode: 'HB',
      mealPlanLabel: formatHotelMealPlanLabel('HB'),
      breakfastUpgradePerNight: bbUp,
      halfBoardUpgradePerNight: hbUp,
      roomSizeSqm: 68,
      viewType: viewSuite,
      instantConfirm: true,
      freeCancellationUntil: '00:01 before check-in day',
      amenities: ['Accommodates 5 Guests', 'Half Board Dining Option', 'Dining Table', 'Airport Transfer Desk'],
      imageUrl: HOTEL_GALLERY_FALLBACKS[3],
    },
  ];
}

export function normalizeBookingHotels(
  raw: unknown,
  params: { city: string; nights: number; rooms?: number },
): HotelResult[] {
  if (!raw || typeof raw !== 'object') return [];
  const root = raw as Record<string, unknown>;
  const data = (root.data ?? root) as Record<string, unknown>;
  const hotelsList =
    (Array.isArray(data.hotels) ? data.hotels : null) ??
    (Array.isArray(data.result) ? data.result : null) ??
    (Array.isArray(root.result) ? (root.result as unknown[]) : null);

  if (!hotelsList || hotelsList.length === 0) return [];

  const nights = Math.max(1, params.nights || 1);
  const roomsReq = Math.max(1, Number(params.rooms || 1) || 1);
  const normalized: HotelResult[] = [];

  for (let i = 0; i < Math.min(hotelsList.length, 20); i++) {
    const item = hotelsList[i] as Record<string, unknown>;
    const prop = (item.property as Record<string, unknown> | undefined) ?? item;
    const priceBreakdown = (prop.priceBreakdown as Record<string, unknown> | undefined) ?? {};
    const grossPrice = (priceBreakdown.grossPrice as Record<string, unknown> | undefined) ?? {};
    const strikePrice = (priceBreakdown.strikethroughPrice as Record<string, unknown> | undefined) ?? {};
    const totalValue = Number(
      grossPrice.value ?? item.min_total_price ?? item.price ?? 0,
    );
    if (!Number.isFinite(totalValue) || totalValue <= 0) continue;

    // Booking searchHotels grossPrice covers nights x requested rooms
    const perRoomNight = Math.round((totalValue / (nights * roomsReq)) * 100) / 100;
    const strikeTotal = Number(strikePrice.value ?? 0);
    const rackPerNight =
      Number.isFinite(strikeTotal) && strikeTotal > totalValue
        ? Math.round((strikeTotal / (nights * roomsReq)) * 100) / 100
        : Math.round(perRoomNight * 1.28);
    const discountPct =
      rackPerNight > perRoomNight
        ? Math.min(60, Math.max(5, Math.round(((rackPerNight - perRoomNight) / rackPerNight) * 100)))
        : 22;

    const rawPhotos = Array.isArray(prop.photoUrls) ? prop.photoUrls.map((p) => String(p)) : [];
    const fallbackGallery = [
      ...rawPhotos,
      ...(typeof item.max_photo_url === 'string' ? [item.max_photo_url] : []),
      ...(typeof item.main_photo_url === 'string' ? [item.main_photo_url] : []),
      ...HOTEL_GALLERY_FALLBACKS,
    ].filter((u, idx, arr) => Boolean(u) && arr.indexOf(u) === idx);
    const imgUrl = fallbackGallery[0] || HOTEL_GALLERY_FALLBACKS[i % HOTEL_GALLERY_FALLBACKS.length];
    const galleryImages = fallbackGallery.slice(0, 6);

    const name = String(prop.name ?? item.hotel_name ?? 'Executive City Hotel');
    const rawScore = Number(prop.reviewScore ?? item.review_score ?? 8.6);
    const normalizedScore = Math.round((rawScore > 5 ? rawScore / 2 : rawScore) * 10) / 10;
    const checkinObj = (prop.checkin as Record<string, unknown> | undefined) ?? {};
    const checkoutObj = (prop.checkout as Record<string, unknown> | undefined) ?? {};
    const checkInTime = formatClock12h(
      String(checkinObj.fromTime ?? checkinObj.from ?? item.checkin_from ?? ''),
      '02:00 PM',
    );
    const checkOutTime = formatClock12h(
      String(checkoutObj.untilTime ?? checkoutObj.until ?? item.checkout_until ?? ''),
      '11:00 AM',
    );

    const districtLabel = String(
      item.address ??
        item.address_trans ??
        prop.wishlistName ??
        item.district ??
        `${params.city} Central District`,
    ).trim();
    const fullAddress = districtLabel.toLowerCase().includes(params.city.toLowerCase())
      ? districtLabel
      : `${districtLabel}, ${params.city}`;
    const distanceCc = Number(item.distance_to_cc ?? item.distance ?? 0);
    const freeCancellation = Boolean(item.is_free_cancellable ?? true);
    const breakfastIncluded = Boolean(item.hotel_include_breakfast ?? true);
    const starRating = Math.min(5, Math.max(1, Math.round(Number(prop.propertyClass ?? item.class ?? 4))));
    const lat = Number(prop.latitude ?? item.latitude ?? 0);
    const lon = Number(prop.longitude ?? item.longitude ?? 0);

    normalized.push({
      id: String(prop.id ?? item.hotel_id ?? `bk_${i}`),
      name,
      city: String(prop.wishlistName ?? item.city_trans ?? item.city ?? params.city),
      country: String(prop.countryCode ?? item.country_trans ?? '').toUpperCase() || undefined,
      address: fullAddress,
      starRating,
      reviewScore: normalizedScore,
      reviewCount: Number(prop.reviewCount ?? item.review_nr ?? 194),
      reviewLabel: String(prop.reviewScoreWord ?? item.review_score_word ?? (rawScore >= 8.5 ? 'Excellent' : 'Very Good')),
      pricePerNight: perRoomNight,
      rackRatePerNight: rackPerNight,
      discountPercent: discountPct,
      totalBasePrice: Math.round(perRoomNight * nights * roomsReq * 100) / 100,
      nights,
      requestedRooms: roomsReq,
      currency: String(grossPrice.currency ?? item.currency_code ?? 'USD'),
      freeCancellation,
      breakfastIncluded,
      coupleFriendly: true,
      badgeTag: i === 0 ? 'Top Selling' : i === 1 ? 'Popular' : i === 2 ? 'Verified Live' : undefined,
      roomsRemaining: 5 + (i % 4),
      roomType: breakfastIncluded ? 'Super Deluxe Twin with Balcony' : 'Superior Twin / King Room',
      checkInTime,
      checkOutTime,
      latitude: Number.isFinite(lat) && lat !== 0 ? lat : undefined,
      longitude: Number.isFinite(lon) && lon !== 0 ? lon : undefined,
      amenities: [
        ...(breakfastIncluded ? ['Breakfast Included'] : []),
        ...(freeCancellation ? ['Free Cancellation'] : []),
        'High-Speed Wi-Fi',
        '24h Front Desk',
        starRating >= 4 ? 'Fitness & Spa' : 'Express Check-in',
      ],
      nearbyLandmarks: [
        Number.isFinite(distanceCc) && distanceCc > 0
          ? `${distanceCc.toFixed(1)} km from ${params.city} City Center`
          : `Central ${params.city} Hospitality Quarter`,
        `Direct access to ${params.city} Airport & Transit Hub`,
      ],
      policies: [
        `Check-in from ${checkInTime} · Check-out until ${checkOutTime}`,
        freeCancellation
          ? 'Free cancellation before 00:01 on the day prior to check-in'
          : 'Standard hotel retention policy applies',
        'Valid Passport / NID and MTI Hotel Voucher printout required at reception',
      ],
      imageUrl: imgUrl,
      galleryImages,
      provider: 'Booking.com Live',
      rooms: buildHotelRooms(name, perRoomNight, imgUrl, {
        breakfastDefault: breakfastIncluded,
        freeCancelDefault: freeCancellation,
        city: params.city,
      }),
    });
  }

  return normalized;
}

export function mergeLiveHotelDetails(
  baseHotel: HotelResult,
  rawDetails?: unknown,
  rawPhotos?: unknown,
): HotelResult {
  const detailRoot =
    rawDetails && typeof rawDetails === 'object'
      ? (((rawDetails as Record<string, unknown>).data as Record<string, unknown>) ??
          (rawDetails as Record<string, unknown>))
      : null;

  const photoArr: string[] = [];
  if (rawPhotos && typeof rawPhotos === 'object') {
    const pData = (rawPhotos as Record<string, unknown>).data;
    if (Array.isArray(pData)) {
      pData.forEach((p) => {
        if (p && typeof p === 'object') {
          const obj = p as Record<string, unknown>;
          const u = String(obj.url ?? obj.url_max ?? obj.url_original ?? '');
          if (u) photoArr.push(u);
        }
      });
    }
  }

  const facilities: string[] = [...baseHotel.amenities];
  if (detailRoot) {
    const rawFac = Array.isArray(detailRoot.facilities_block)
      ? (detailRoot.facilities_block as Record<string, unknown>[])
      : Array.isArray(detailRoot.property_highlight_strip)
        ? (detailRoot.property_highlight_strip as Record<string, unknown>[])
        : [];
    rawFac.forEach((f) => {
      const lbl = String(f.name ?? '').trim();
      if (lbl && !facilities.includes(lbl)) facilities.push(lbl);
    });
  }

  const liveAddress =
    detailRoot && typeof detailRoot.address === 'string' && detailRoot.address.trim()
      ? `${detailRoot.address.trim()}${detailRoot.city ? `, ${String(detailRoot.city)}` : ''}`
      : baseHotel.address;

  const mergedGallery = [...photoArr, ...(baseHotel.galleryImages ?? []), baseHotel.imageUrl || '']
    .filter((u, idx, arr) => Boolean(u) && arr.indexOf(u) === idx)
    .slice(0, 8);

  return {
    ...baseHotel,
    address: liveAddress,
    amenities: facilities.slice(0, 12),
    galleryImages: mergedGallery.length > 0 ? mergedGallery : baseHotel.galleryImages,
    imageUrl: mergedGallery[0] || baseHotel.imageUrl,
    description:
      detailRoot && typeof detailRoot.hotel_important_information === 'string'
        ? detailRoot.hotel_important_information.slice(0, 320)
        : baseHotel.description,
  };
}

function pickSafeHub(candidates: string[], origin: string, dest: string, exclude: string[] = []): string {
  const blocked = new Set([origin.toUpperCase(), dest.toUpperCase(), ...exclude.map((x) => x.toUpperCase())]);
  for (const c of candidates) {
    if (!blocked.has(c.toUpperCase())) return c.toUpperCase();
  }
  const fallbackPool = ['DOH', 'DXB', 'IST', 'SIN', 'BAH', 'CGP', 'DEL', 'AUH', 'KUL'];
  for (const c of fallbackPool) {
    if (!blocked.has(c)) return c;
  }
  return 'DXB';
}

function buildMultiHopSegments(params: {
  airline: string;
  airlineCode: string;
  baseFlightNum: string;
  aircraft: string;
  origin: string;
  destination: string;
  dateIso: string;
  depClock: string;
  hubs: string[];
  legMinutesList: number[];
  layoverMinutesList: number[];
  cabinCode: string;
  baggage: FlightBaggageSummary;
  availableSeats: number;
}): {
  segments: FlightSegment[];
  arrivalTime: string;
  totalDuration: number;
  totalDistanceKm: number;
  totalDistanceMiles: number;
  transitSummary: string;
} {
  const {
    airline,
    airlineCode,
    baseFlightNum,
    aircraft,
    origin,
    destination,
    dateIso,
    depClock,
    hubs,
    legMinutesList,
    layoverMinutesList,
    cabinCode,
    baggage,
    availableSeats,
  } = params;

  const cabinMeta = getCabinMeta(cabinCode);
  const points = [origin, ...hubs, destination];
  const segCount = points.length - 1;
  const numMatch = baseFlightNum.match(/^([A-Z0-9]+-?)(\d+)$/i);
  const numPrefix = numMatch ? numMatch[1] : `${airlineCode}-`;
  const numBase = numMatch ? Number(numMatch[2]) : 200;

  let curDate = dateIso;
  let curClock = depClock;
  let totalDuration = 0;
  let totalDistanceKm = 0;
  const segments: FlightSegment[] = [];

  for (let i = 0; i < segCount; i++) {
    const segOrig = points[i];
    const segDest = points[i + 1];
    const origMeta = MAJOR_AIRPORTS.find((a) => a.code === segOrig);
    const destMeta = MAJOR_AIRPORTS.find((a) => a.code === segDest);
    const flightMinutes = legMinutesList[i] ?? 180;
    const depDt = `${curDate} ${curClock}`;
    const arrRes = addMinutesToDateTime(curDate, curClock, flightMinutes);
    totalDuration += flightMinutes;
    const segDist = resolveFlightSegmentDistance({
      origin: segOrig,
      destination: segDest,
      durationMinutes: flightMinutes,
    });
    totalDistanceKm += segDist.distanceKm;

    const segFlightNum = i === 0 ? baseFlightNum : `${numPrefix}${numBase + i * 2}`;
    const segDomestic = BD_DOMESTIC_CODES.has(segOrig) && BD_DOMESTIC_CODES.has(segDest);
    const origTerm = resolveAirportTerminalAndRoad({
      airportCode: segOrig,
      airlineCode,
      isDomestic: segDomestic,
      isTransitStop: i > 0,
    });
    const destTerm = resolveAirportTerminalAndRoad({
      airportCode: segDest,
      airlineCode,
      isDomestic: segDomestic,
      isTransitStop: i < segCount - 1,
    });

    const seg: FlightSegment = {
      flightNumber: segFlightNum,
      airline,
      airlineCode,
      aircraft,
      cabinClass: cabinMeta.name,
      bookingCode: cabinMeta.rbd,
      origin: segOrig,
      originCity: origMeta?.city ?? segOrig,
      originAirport: origMeta?.name ?? `${segOrig} International Airport`,
      originTerminal: origTerm.terminal,
      originTerminalRoad: origTerm.road,
      destination: segDest,
      destinationCity: destMeta?.city ?? segDest,
      destinationAirport: destMeta?.name ?? `${segDest} International Airport`,
      destinationTerminal: destTerm.terminal,
      destinationTerminalRoad: destTerm.road,
      departureTime: depDt,
      arrivalTime: arrRes.dateTime,
      durationMinutes: flightMinutes,
      distanceKm: segDist.distanceKm,
      distanceMiles: segDist.distanceMiles,
      baggageCarryOn: baggage.carryOn,
      baggageChecked: baggage.checked,
      seatsLeft: Math.max(2, availableSeats - i),
    };

    if (i < segCount - 1) {
      const waitMins = layoverMinutesList[i] ?? 110;
      const nextDep = addMinutesToDateTime(arrRes.date, arrRes.time, waitMins);
      const nextFlightNum = `${numPrefix}${numBase + (i + 1) * 2}`;
      seg.layoverMinutesAfter = waitMins;
      seg.layoverAirportCode = segDest;
      seg.layoverAirportName = destMeta?.name ?? `${segDest} International Airport`;
      seg.layoverCity = destMeta?.city ?? segDest;
      seg.nextFlightNumber = nextFlightNum;
      seg.nextDepartureTime = nextDep.dateTime;
      totalDuration += waitMins;
      curDate = nextDep.date;
      curClock = nextDep.time;
    }

    segments.push(seg);
  }

  return {
    segments,
    arrivalTime: segments[segments.length - 1]?.arrivalTime ?? `${dateIso} ${depClock}`,
    totalDuration,
    totalDistanceKm,
    totalDistanceMiles: Math.max(1, Math.round(totalDistanceKm * 0.621371)),
    transitSummary: buildTransitSummaryText(segments),
  };
}

export function buildFallbackFlights(params: {
  origin: string;
  destination: string;
  departureDate: string;
  returnDate?: string;
  tripType?: string;
  cabinClass: string;
  originCountryCode?: string;
  destCountryCode?: string;
  excludeAirlineCodes?: string[];
  onlyHomeAndNearby?: boolean;
  minResults?: number;
  expandSchedules?: boolean;
  maxResults?: number;
}): FlightResult[] {
  const o = (params.origin || 'DAC').toUpperCase().slice(0, 3);
  const d = (params.destination || 'CXB').toUpperCase().slice(0, 3);
  const isDomesticBd =
    ['DAC', 'CXB', 'CGP', 'ZYL', 'SPD', 'JSR', 'BZL', 'RJH'].includes(o) &&
    ['DAC', 'CXB', 'CGP', 'ZYL', 'SPD', 'JSR', 'BZL', 'RJH'].includes(d);
  const originCountryCode = resolveAirportCountryCode(o, params.originCountryCode || (isDomesticBd ? 'BD' : undefined));
  const destCountryCode = resolveAirportCountryCode(d, params.destCountryCode || (isDomesticBd ? 'BD' : undefined));
  const isDomesticAny = isDomesticBd || Boolean(originCountryCode && destCountryCode && originCountryCode === destCountryCode);
  const excludedCodes = new Set((params.excludeAirlineCodes ?? []).map((c) => c.trim().toUpperCase()));

  const isRoundWay = params.tripType === 'roundway' || Boolean(params.returnDate && params.returnDate.trim());
  const effectiveReturnDate = isRoundWay
    ? (params.returnDate && params.returnDate.trim() ? params.returnDate.trim() : addDaysIso(params.departureDate, 4))
    : undefined;

  const cabinMeta = getCabinMeta(params.cabinClass);
  const cabinMultiplier = cabinMeta.multiplier;
  const cabinDisplay = cabinMeta.name;

  const originMeta = MAJOR_AIRPORTS.find((a) => a.code === o);
  const destMeta = MAJOR_AIRPORTS.find((a) => a.code === d);
  const originCity = originMeta?.city ?? o;
  const originAirport = originMeta?.name ?? `${o} International Airport`;
  const destCity = destMeta?.city ?? d;
  const destAirport = destMeta?.name ?? `${d} International Airport`;

  const routeDistance = resolveFlightSegmentDistance({ origin: o, destination: d });
  const estDirectMins = Math.max(45, Math.round(30 + (routeDistance.distanceKm || 500) / 12.2));
  const estBaseUsd = estimateShortHaulBaseFare(routeDistance.distanceKm || 500, isDomesticAny);

  interface FallbackRouteTemplate {
    airline: string;
    code: string;
    num: string;
    retNum: string;
    aircraft: string;
    dep: string;
    retDep: string;
    hubs: string[];
    legMins: number[];
    layovers: number[];
    base: number;
    refundable: boolean;
    seatsLeft: number;
    baggageCheckedKg: number;
    baggagePieces: number;
  }

  const domHub1 = pickSafeHub(['CGP', 'DAC', 'ZYL'], o, d);
  const domesticAirlines: FallbackRouteTemplate[] = [
    { airline: 'US-Bangla Airlines', code: 'BS', num: 'BS-155', retNum: 'BS-156', aircraft: 'Boeing 737-800', dep: '16:10', retDep: '17:50', hubs: [], legMins: [65], layovers: [], base: 41, refundable: true, seatsLeft: 19, baggageCheckedKg: 20, baggagePieces: 1 },
    { airline: 'Air Astra', code: '2A', num: '2A-415', retNum: '2A-416', aircraft: 'ATR 72-600', dep: '13:45', retDep: '15:25', hubs: [], legMins: [65], layovers: [], base: 41, refundable: true, seatsLeft: 14, baggageCheckedKg: 20, baggagePieces: 1 },
    { airline: 'NOVOAIR', code: 'VQ', num: 'VQ-935', retNum: 'VQ-936', aircraft: 'ATR 72-500', dep: '19:25', retDep: '21:00', hubs: [], legMins: [65], layovers: [], base: 42, refundable: true, seatsLeft: 11, baggageCheckedKg: 20, baggagePieces: 1 },
    { airline: 'Biman Bangladesh Airlines', code: 'BG', num: 'BG-437', retNum: 'BG-438', aircraft: 'Dash 8-400', dep: '15:00', retDep: '16:45', hubs: [], legMins: [65], layovers: [], base: 44, refundable: true, seatsLeft: 16, baggageCheckedKg: 20, baggagePieces: 1 },
    { airline: 'US-Bangla Airlines', code: 'BS', num: 'BS-159', retNum: 'BS-160', aircraft: 'Boeing 737-800', dep: '18:30', retDep: '20:15', hubs: [], legMins: [65], layovers: [], base: 46, refundable: false, seatsLeft: 9, baggageCheckedKg: 20, baggagePieces: 1 },
    { airline: 'Air Astra', code: '2A', num: '2A-419', retNum: '2A-420', aircraft: 'ATR 72-600', dep: '17:00', retDep: '18:40', hubs: [], legMins: [65], layovers: [], base: 48, refundable: true, seatsLeft: 7, baggageCheckedKg: 20, baggagePieces: 1 },
    { airline: 'Biman Bangladesh Airlines', code: 'BG', num: 'BG-411', retNum: 'BG-412', aircraft: 'Dash 8-400', dep: '08:15', retDep: '12:30', hubs: [domHub1], legMins: [50, 55], layovers: [55], base: 39, refundable: true, seatsLeft: 12, baggageCheckedKg: 20, baggagePieces: 1 },
  ];

  const qrHub = pickSafeHub(['DOH', 'AUH', 'DXB'], o, d);
  const sqHub = pickSafeHub(['SIN', 'KUL', 'BKK'], o, d);
  const tkHub = pickSafeHub(['IST', 'DOH', 'DXB'], o, d);
  const gfHub1 = pickSafeHub(['BAH', 'KWI', 'MCT'], o, d);
  const gfHub2 = pickSafeHub(['DXB', 'IST', 'FRA'], o, d, [gfHub1]);
  const aiHub1 = pickSafeHub(['CCU', 'DEL', 'BOM'], o, d);
  const aiHub2 = pickSafeHub(['DEL', 'BOM', 'DXB'], o, d, [aiHub1]);

  const intlAirlines: FallbackRouteTemplate[] = [
    { airline: 'Emirates', code: 'EK', num: 'EK-583', retNum: 'EK-584', aircraft: 'Boeing 777-300ER', dep: '09:45', retDep: '15:40', hubs: [], legMins: [330], layovers: [], base: 495, refundable: true, seatsLeft: 14, baggageCheckedKg: 30, baggagePieces: 2 },
    { airline: 'Qatar Airways', code: 'QR', num: 'QR-641', retNum: 'QR-642', aircraft: 'Airbus A350-900', dep: '14:20', retDep: '20:55', hubs: [qrHub], legMins: [300, 390], layovers: [135], base: 448, refundable: true, seatsLeft: 11, baggageCheckedKg: 35, baggagePieces: 2 },
    { airline: 'Singapore Airlines', code: 'SQ', num: 'SQ-447', retNum: 'SQ-448', aircraft: 'Airbus A350', dep: '22:10', retDep: '09:15', hubs: [sqHub], legMins: [250, 410], layovers: [105], base: 525, refundable: false, seatsLeft: 8, baggageCheckedKg: 30, baggagePieces: 2 },
    { airline: 'Turkish Airlines', code: 'TK', num: 'TK-713', retNum: 'TK-714', aircraft: 'Airbus A330', dep: '06:30', retDep: '18:20', hubs: [tkHub], legMins: [460, 240], layovers: [145], base: 462, refundable: true, seatsLeft: 15, baggageCheckedKg: 30, baggagePieces: 2 },
    { airline: 'British Airways', code: 'BA', num: 'BA-108', retNum: 'BA-109', aircraft: 'Boeing 787-9', dep: '11:15', retDep: '19:30', hubs: [], legMins: [395], layovers: [], base: 560, refundable: true, seatsLeft: 6, baggageCheckedKg: 46, baggagePieces: 2 },
    { airline: 'Biman Bangladesh Airlines', code: 'BG', num: 'BG-201', retNum: 'BG-202', aircraft: 'Boeing 787-9 Dreamliner', dep: '12:30', retDep: '21:10', hubs: [], legMins: [375], layovers: [], base: 430, refundable: true, seatsLeft: 18, baggageCheckedKg: 30, baggagePieces: 2 },
    { airline: 'Gulf Air', code: 'GF', num: 'GF-251', retNum: 'GF-252', aircraft: 'Airbus A321neo', dep: '04:50', retDep: '11:30', hubs: [gfHub1, gfHub2], legMins: [295, 75, 360], layovers: [95, 110], base: 398, refundable: true, seatsLeft: 13, baggageCheckedKg: 30, baggagePieces: 2 },
    { airline: 'Air India', code: 'AI', num: 'AI-231', retNum: 'AI-232', aircraft: 'Boeing 787-8 Dreamliner', dep: '07:20', retDep: '14:45', hubs: [aiHub1, aiHub2], legMins: [65, 145, 480], layovers: [105, 130], base: 382, refundable: false, seatsLeft: 10, baggageCheckedKg: 25, baggagePieces: 2 },
  ];

  // Build dynamic country-aware schedules for any non-BD domestic route or any international route
  const buildCountryAwareTemplates = (): FallbackRouteTemplate[] => {
    const { homeAirlines, nearbyAirlines } = getHomeAndNearbyAirlines(originCountryCode, destCountryCode);
    const regionLabel =
      isEuMemberCountry(originCountryCode) || isEuMemberCountry(destCountryCode)
        ? 'European Union'
        : getCountryRegionLabel(originCountryCode || destCountryCode);
    const depSlots = [
      '05:45', '06:25', '07:10', '07:55', '08:30', '09:15', '10:05', '10:50',
      '11:35', '12:20', '13:15', '14:00', '14:50', '15:40', '16:25', '17:10',
      '17:55', '18:45', '19:30', '20:15', '21:05', '21:55', '22:40', '23:20',
    ];
    const retSlots = [
      '06:30', '07:20', '08:15', '09:10', '10:00', '10:45', '11:25', '12:15',
      '13:05', '13:45', '14:35', '15:20', '16:05', '16:55', '17:40', '18:20',
      '19:05', '19:50', '20:30', '21:15', '22:00', '22:45', '23:15', '05:55',
    ];
    const narrowbodies = ['Airbus A320neo', 'Airbus A321neo', 'Boeing 737-800', 'Airbus A319', 'Embraer E195', 'Boeing 737 MAX 8', 'Airbus A220-300'];
    const widebodies = ['Airbus A350-900', 'Boeing 787-9 Dreamliner', 'Boeing 777-300ER', 'Airbus A330-300', 'Airbus A350-1000', 'Boeing 787-10'];
    const isLongHaul = (routeDistance.distanceKm || 0) >= 3200;
    const fleet = isLongHaul ? widebodies : narrowbodies;
    const desiredTotal = params.minResults ? Math.max(8, Math.min(40, params.minResults)) : 26;

    const templates: FallbackRouteTemplate[] = [];
    const seenFlightNums = new Set<string>();
    const usedGlobalCodes = new Set<string>();

    const makeRow = (
      airlineName: string,
      code: string,
      idx: number,
      priceFactor: number,
      withStop: boolean,
      hubCountryCode?: string,
      twoStopHubs?: string[],
    ): FallbackRouteTemplate => {
      const fNumBase = 100 + ((code.charCodeAt(0) * 17 + (code.charCodeAt(1) || 65) * 11 + idx * 41) % 790);
      let num = `${code}-${fNumBase}`;
      let bump = 2;
      while (seenFlightNums.has(num)) {
        num = `${code}-${fNumBase + bump}`;
        bump += 2;
      }
      seenFlightNums.add(num);
      const retNum = `${code}-${Number(num.split('-')[1] || fNumBase) + 1}`;

      if (twoStopHubs && twoStopHubs.length === 2) {
        const leg1 = Math.max(55, Math.round(estDirectMins * 0.36));
        const leg2 = Math.max(50, Math.round(estDirectMins * 0.32));
        const leg3 = Math.max(55, Math.round(estDirectMins * 0.44));
        return {
          airline: airlineName,
          code,
          num,
          retNum,
          aircraft: fleet[idx % fleet.length],
          dep: depSlots[idx % depSlots.length],
          retDep: retSlots[idx % retSlots.length],
          hubs: twoStopHubs,
          legMins: [leg1, leg2, leg3],
          layovers: [80 + (idx % 3) * 15, 95 + (idx % 2) * 25],
          base: Math.max(isDomesticAny ? 36 : 54, Math.round(estBaseUsd * priceFactor)),
          refundable: idx % 3 !== 2,
          seatsLeft: 5 + ((idx * 3) % 15),
          baggageCheckedKg: isDomesticAny ? 23 : isLongHaul ? 30 : 23,
          baggagePieces: isLongHaul ? 2 : 1,
        };
      }

      const hub = withStop ? pickCountryHub(hubCountryCode || originCountryCode, o, d) : '';
      const leg1Mins = withStop ? Math.max(40, Math.round(estDirectMins * 0.58)) : estDirectMins;
      const leg2Mins = withStop ? Math.max(40, Math.round(estDirectMins * 0.56)) : 0;
      return {
        airline: airlineName,
        code,
        num,
        retNum,
        aircraft: fleet[idx % fleet.length],
        dep: depSlots[idx % depSlots.length],
        retDep: retSlots[idx % retSlots.length],
        hubs: withStop && hub ? [hub] : [],
        legMins: withStop && hub ? [leg1Mins, leg2Mins] : [estDirectMins],
        layovers: withStop && hub ? [55 + (idx % 4) * 20] : [],
        base: Math.max(isDomesticAny ? 36 : 48, Math.round(estBaseUsd * priceFactor)),
        refundable: idx % 3 !== 2,
        seatsLeft: 4 + ((idx * 3) % 16),
        baggageCheckedKg: isDomesticAny ? 23 : isLongHaul ? 30 : 23,
        baggagePieces: isLongHaul ? 2 : 1,
      };
    };

    const usableHome = homeAirlines.filter((al) => !excludedCodes.has(al.code.toUpperCase()));
    const usableNearby = nearbyAirlines.filter((al) => !excludedCodes.has(al.code.toUpperCase()));

    // 1. Home-country airlines FIRST (multiple time banks: morning, midday, evening)
    if (usableHome.length > 0) {
      const targetHomeCount = params.onlyHomeAndNearby
        ? Math.min(isDomesticAny ? 8 : 6, Math.max(usableHome.length, isDomesticAny ? 6 : 4))
        : isDomesticAny
          ? Math.min(10, Math.max(6, usableHome.length))
          : Math.min(7, Math.max(4, usableHome.length));
      for (let i = 0; i < targetHomeCount; i++) {
        const al = usableHome[i % usableHome.length];
        const code = al.code.toUpperCase();
        usedGlobalCodes.add(code);
        const isRepeatFreq = i >= usableHome.length;
        const withStop = isDomesticAny && i >= Math.max(4, usableHome.length - 1) && i % 3 === 2 && (routeDistance.distanceKm || 0) >= 350;
        const priceFactor = withStop ? 0.93 : isRepeatFreq ? 1.07 + (i % 4) * 0.04 : 0.95 + (i % 5) * 0.04;
        templates.push(
          makeRow(al.name, code, templates.length, priceFactor, withStop, al.countryCode),
        );
      }
    }

    // 2. Nearby neighboring-country & EU/regional airlines NEXT — strongly prioritize DIRECT non-stop flights
    const targetNearbyCount = Math.min(
      params.onlyHomeAndNearby ? 10 : isDomesticAny ? 10 : 12,
      usableNearby.length,
    );
    const allowDirectNearby = (routeDistance.distanceKm || 0) <= 5200;
    for (let i = 0; i < targetNearbyCount; i++) {
      const al = usableNearby[i];
      const code = al.code.toUpperCase();
      usedGlobalCodes.add(code);
      // Put direct non-stop flights FIRST for nearby airlines (70-80% direct across short & medium-haul corridors worldwide)
      const withStop = allowDirectNearby ? (i >= 2 && i % 4 === 3) : (i % 3 !== 0);
      const priceFactor = withStop ? 0.99 + (i % 5) * 0.04 : 1.0 + (i % 6) * 0.04;
      templates.push(
        makeRow(al.name, code, templates.length, priceFactor, withStop, al.countryCode),
      );
    }

    // 3. International network airlines & long-haul 2-stop budget connectors to hit 24-32+ rich results
    if (!params.onlyHomeAndNearby) {
      if (!isDomesticAny && isLongHaul && !templates.some((t) => t.hubs.length === 2)) {
        const twoStopFallback = intlAirlines.find(
          (f) => f.hubs.length === 2 && !excludedCodes.has(f.code.toUpperCase()) && !usedGlobalCodes.has(f.code.toUpperCase()),
        );
        if (twoStopFallback) {
          usedGlobalCodes.add(twoStopFallback.code.toUpperCase());
          templates.push({
            ...twoStopFallback,
            base: Math.max(85, Math.round(estBaseUsd * 0.92)),
          });
        }
      }

      const globalExclude = new Set<string>([...excludedCodes, ...usedGlobalCodes]);
      const globalPool = getGlobalNetworkAirlines(regionLabel, globalExclude, Math.max(8, desiredTotal - templates.length + 4));
      let gIdx = 0;
      while (templates.length < desiredTotal && gIdx < globalPool.length) {
        const al = globalPool[gIdx];
        gIdx += 1;
        const code = al.code.toUpperCase();
        if (usedGlobalCodes.has(code) || excludedCodes.has(code)) continue;
        usedGlobalCodes.add(code);
        const makeTwoStop = !isDomesticAny && isLongHaul && gIdx % 5 === 0;
        const twoHubs = makeTwoStop
          ? (() => {
              const h1 = pickCountryHub(al.countryCode || originCountryCode, o, d);
              const h2 = pickSafeHub(['IST', 'DOH', 'DXB', 'FRA', 'LHR', 'SIN'], o, d, [h1]);
              return [h1, h2];
            })()
          : undefined;
        // Include direct international flights on short/medium-haul and select long-haul trunk carriers
        const withStopGlobal = makeTwoStop ? true : (routeDistance.distanceKm || 0) <= 3500 ? (gIdx % 3 === 2) : (gIdx % 2 === 1);
        const priceFactor = 1.07 + (gIdx % 7) * 0.045;
        templates.push(
          makeRow(al.name, code, templates.length, priceFactor, withStopGlobal, al.countryCode, twoHubs),
        );
      }

      // If still below desiredTotal (e.g. very small carrier set), add extra departure-bank frequencies from home/nearby
      const extraBank = [...usableHome, ...usableNearby];
      let eIdx = 0;
      while (templates.length < desiredTotal && extraBank.length > 0 && eIdx < 16) {
        const al = extraBank[eIdx % extraBank.length];
        eIdx += 1;
        const code = al.code.toUpperCase();
        const withStop = eIdx % 3 === 0 && (routeDistance.distanceKm || 0) >= 260;
        templates.push(
          makeRow(al.name, code, templates.length, 1.08 + (eIdx % 5) * 0.04, withStop, al.countryCode),
        );
      }
    }

    return templates;
  };

  const baseList = isDomesticBd
    ? domesticAirlines
    : originCountryCode
      ? buildCountryAwareTemplates()
      : intlAirlines;
  const upperCabin = (params.cabinClass || 'ECO').toUpperCase();
  const list = (() => {
    if (isDomesticBd) {
      if (upperCabin === 'BUS') {
        const jets = baseList.filter((r) => !/atr|dash|q400/i.test(r.aircraft));
        const extraBusJets: FallbackRouteTemplate[] = [
          { airline: 'Biman Bangladesh Airlines', code: 'BG', num: 'BG-147', retNum: 'BG-148', aircraft: 'Boeing 737-800', dep: '10:30', retDep: '13:15', hubs: [], legMins: [65], layovers: [], base: 52, refundable: true, seatsLeft: 8, baggageCheckedKg: 30, baggagePieces: 2 },
          { airline: 'US-Bangla Airlines', code: 'BS', num: 'BS-161', retNum: 'BS-162', aircraft: 'Boeing 737-800', dep: '14:00', retDep: '16:10', hubs: [], legMins: [65], layovers: [], base: 54, refundable: true, seatsLeft: 6, baggageCheckedKg: 30, baggagePieces: 2 },
        ];
        return [...jets, ...extraBusJets];
      }
      if (upperCabin === 'FST') {
        return [
          { airline: 'Biman Bangladesh Airlines', code: 'BG', num: 'BG-001', retNum: 'BG-002', aircraft: 'Boeing 787-9 Dreamliner', dep: '09:15', retDep: '12:00', hubs: [], legMins: [60], layovers: [], base: 68, refundable: true, seatsLeft: 4, baggageCheckedKg: 40, baggagePieces: 2 },
          { airline: 'US-Bangla Airlines', code: 'BS', num: 'BS-151', retNum: 'BS-152', aircraft: 'Airbus A330-300', dep: '13:30', retDep: '16:00', hubs: [], legMins: [62], layovers: [], base: 72, refundable: true, seatsLeft: 3, baggageCheckedKg: 40, baggagePieces: 2 },
          { airline: 'Biman Bangladesh Airlines', code: 'BG', num: 'BG-005', retNum: 'BG-006', aircraft: 'Boeing 777-300ER', dep: '17:45', retDep: '20:10', hubs: [], legMins: [60], layovers: [], base: 75, refundable: true, seatsLeft: 4, baggageCheckedKg: 40, baggagePieces: 2 },
        ];
      }
      return baseList;
    }
    if (upperCabin === 'FST') {
      const widebodies = baseList.filter((r) => /777|a350|787|a380|a330/i.test(r.aircraft));
      return widebodies.length > 0 ? widebodies : baseList;
    }
    if (upperCabin === 'BUS') {
      const busCapable = baseList.filter((r) => !/atr|dash|q400/i.test(r.aircraft));
      return busCapable.length > 0 ? busCapable : baseList;
    }
    return baseList;
  })();
  const roundWayFactor = isRoundWay ? 1.88 : 1;

  const initialFlights: FlightResult[] = list.map((row, idx) => {
    const price = Math.round(row.base * cabinMultiplier * roundWayFactor * 100) / 100;
    const baseEcoPrice = Math.round(row.base * roundWayFactor * 100) / 100;
    const checkedKg =
      params.cabinClass === 'FST'
        ? Math.max(50, row.baggageCheckedKg + 20)
        : params.cabinClass === 'BUS'
          ? Math.max(40, row.baggageCheckedKg + 10)
          : params.cabinClass === 'PEC'
            ? Math.max(30, row.baggageCheckedKg + 5)
            : row.baggageCheckedKg;
    const checkedPieces =
      params.cabinClass === 'BUS' || params.cabinClass === 'FST' ? Math.max(2, row.baggagePieces) : row.baggagePieces;
    const baggageSummary: FlightBaggageSummary = {
      carryOn: cabinMeta.carryOn,
      checked: `${checkedKg}kg (${checkedPieces} ${checkedPieces > 1 ? 'Pcs' : 'Pc'})`,
      checkedPieces,
      checkedWeightKg: checkedKg,
      sourceLabel: isDomesticAny ? 'Domestic Carrier Baggage Rule' : 'Live Carrier Baggage Feed',
    };

    const outBuilt = buildMultiHopSegments({
      airline: row.airline,
      airlineCode: row.code,
      baseFlightNum: row.num,
      aircraft: row.aircraft,
      origin: o,
      destination: d,
      dateIso: params.departureDate,
      depClock: row.dep,
      hubs: row.hubs,
      legMinutesList: row.legMins,
      layoverMinutesList: row.layovers,
      cabinCode: params.cabinClass,
      baggage: baggageSummary,
      availableSeats: row.seatsLeft,
    });

    const retBuilt =
      isRoundWay && effectiveReturnDate
        ? buildMultiHopSegments({
            airline: row.airline,
            airlineCode: row.code,
            baseFlightNum: row.retNum,
            aircraft: row.aircraft,
            origin: d,
            destination: o,
            dateIso: effectiveReturnDate,
            depClock: row.retDep,
            hubs: [...row.hubs].reverse(),
            legMinutesList: [...row.legMins].reverse(),
            layoverMinutesList: [...row.layovers].reverse(),
            cabinCode: params.cabinClass,
            baggage: baggageSummary,
            availableSeats: Math.max(2, row.seatsLeft - 1),
          })
        : null;

    const fallbackLegsMeta: GdsLegInputMeta[] =
      isRoundWay && effectiveReturnDate && retBuilt
        ? [
            {
              legIndex: 1,
              legLabel: 'Outbound',
              route: `${o} → ${d}`,
              flightNumber: row.num,
              airline: row.airline,
              airlineCode: row.code,
              seatsBaseline: row.seatsLeft,
              weightShare: 0.52,
              checkedBaggage: baggageSummary.checked,
              carryOn: baggageSummary.carryOn,
            },
            {
              legIndex: 2,
              legLabel: 'Return',
              route: `${d} → ${o}`,
              flightNumber: row.retNum,
              airline: row.airline,
              airlineCode: row.code,
              seatsBaseline: Math.max(2, row.seatsLeft - 1),
              weightShare: 0.48,
              checkedBaggage: baggageSummary.checked,
              carryOn: baggageSummary.carryOn,
            },
          ]
        : [
            {
              legIndex: 1,
              legLabel: 'Outbound',
              route: `${o} → ${d}`,
              flightNumber: row.num,
              airline: row.airline,
              airlineCode: row.code,
              seatsBaseline: row.seatsLeft,
              weightShare: 1,
              checkedBaggage: baggageSummary.checked,
              carryOn: baggageSummary.carryOn,
            },
          ];

    const seatBreakdown = buildSeatBreakdownForAircraft({
      aircraft: row.aircraft,
      searchedCabin: params.cabinClass,
      searchedSeats: row.seatsLeft,
      baseEcoPrice,
      isDomestic: isDomesticBd,
      seed: idx + 1,
    });
    const gdsClasses = buildGdsClassesForFlight({
      aircraft: row.aircraft,
      airlineCode: row.code,
      searchedCabin: params.cabinClass,
      searchedRbd: cabinMeta.rbd,
      searchedPrice: price,
      searchedSeats: row.seatsLeft,
      isDomestic: isDomesticBd,
      isRoundWay,
      refundable: row.refundable,
      baggage: baggageSummary,
      legsMeta: fallbackLegsMeta,
      seed: idx + 1,
    });

    const cabinGdsPool = gdsClasses.filter((g) => g.cabinCode.toUpperCase() === upperCabin);
    const preferredGdsPool = cabinGdsPool.length > 0 ? cabinGdsPool : gdsClasses;
    const lowestGds = preferredGdsPool.find((g) => g.seatsAvailable > 0) ?? preferredGdsPool[0];
    const effectiveBookingRbd = lowestGds?.rbd ?? cabinMeta.rbd;
    const retLegDetail = lowestGds?.legBreakdown?.[1];

    const priorityInfo = classifyFlightCarrierPriority(
      {
        airlineCode: row.code,
        origin: o,
        destination: d,
        routeOriginCountryCode: originCountryCode,
        routeDestCountryCode: destCountryCode,
      },
      originCountryCode,
      destCountryCode,
    );

    return {
      id: `ref_flt_${o}_${d}_${isRoundWay ? 'rt' : 'ow'}_${idx}`,
      flightScope: isDomesticAny ? 'domestic' : 'international',
      tripType: isRoundWay ? 'roundway' : 'oneway',
      returnDate: effectiveReturnDate,
      carrierPriority: priorityInfo.carrierPriority,
      carrierCountryCode: priorityInfo.carrierCountryCode || undefined,
      carrierCountry: priorityInfo.carrierCountry || undefined,
      carrierRegion: priorityInfo.carrierRegion || undefined,
      isEuCarrier: priorityInfo.isEuCarrier,
      routeRegionLabel: priorityInfo.routeRegionLabel,
      routeOriginCountryCode: priorityInfo.routeOriginCountryCode || undefined,
      routeDestCountryCode: priorityInfo.routeDestCountryCode || undefined,
      isNearbyCountryFlight: priorityInfo.isNearbyCountryFlight,
      nearbyCountryLabel: priorityInfo.nearbyCountryLabel,
      airline: row.airline,
      airlineCode: row.code,
      flightNumber: row.num,
      aircraft: row.aircraft,
      origin: o,
      originCity,
      originAirport,
      originTerminal: outBuilt.segments[0]?.originTerminal,
      originTerminalRoad: outBuilt.segments[0]?.originTerminalRoad,
      destination: d,
      destinationCity: destCity,
      destinationAirport: destAirport,
      destinationTerminal: outBuilt.segments[outBuilt.segments.length - 1]?.destinationTerminal,
      destinationTerminalRoad: outBuilt.segments[outBuilt.segments.length - 1]?.destinationTerminalRoad,
      routeCorridor: buildRouteTerminalCorridor(outBuilt.segments),
      departureTime: `${params.departureDate} ${row.dep}`,
      arrivalTime: outBuilt.arrivalTime,
      durationMinutes: outBuilt.totalDuration,
      distanceKm: outBuilt.totalDistanceKm,
      distanceMiles: outBuilt.totalDistanceMiles,
      stops: row.hubs.length,
      transitSummary: outBuilt.transitSummary,
      segments: outBuilt.segments,
      returnLeg:
        isRoundWay && effectiveReturnDate && retBuilt
          ? {
              legIndex: 2,
              legLabel: 'Return',
              airline: row.airline,
              airlineCode: row.code,
              flightNumber: row.retNum,
              aircraft: row.aircraft,
              origin: d,
              originCity: destCity,
              originAirport: destAirport,
              originTerminal: retBuilt.segments[0]?.originTerminal,
              originTerminalRoad: retBuilt.segments[0]?.originTerminalRoad,
              destination: o,
              destinationCity: originCity,
              destinationAirport: originAirport,
              destinationTerminal: retBuilt.segments[retBuilt.segments.length - 1]?.destinationTerminal,
              destinationTerminalRoad: retBuilt.segments[retBuilt.segments.length - 1]?.destinationTerminalRoad,
              routeCorridor: buildRouteTerminalCorridor(retBuilt.segments),
              departureTime: `${effectiveReturnDate} ${row.retDep}`,
              arrivalTime: retBuilt.arrivalTime,
              durationMinutes: retBuilt.totalDuration,
              distanceKm: retBuilt.totalDistanceKm,
              distanceMiles: retBuilt.totalDistanceMiles,
              stops: row.hubs.length,
              bookingCode: retLegDetail?.rbd ?? effectiveBookingRbd,
              cabinName: retLegDetail?.cabinName ?? lowestGds?.cabinName ?? cabinDisplay,
              fareBasis: retLegDetail?.fareBasis ?? lowestGds?.fareBasis,
              availableSeats: retLegDetail?.seatsAvailable ?? Math.max(2, row.seatsLeft - 1),
              checkedBaggage: retLegDetail?.checkedBaggage ?? baggageSummary.checked,
              carryOn: retLegDetail?.carryOn ?? baggageSummary.carryOn,
              legFare: retLegDetail?.legTotalPrice ?? Math.round((lowestGds?.totalPrice ?? price) * 0.48 * 100) / 100,
              transitSummary: retBuilt.transitSummary,
              segments: retBuilt.segments,
            }
          : undefined,
      cabinClass: params.cabinClass,
      cabinName: cabinDisplay,
      bookingCode: effectiveBookingRbd,
      availableSeats: lowestGds?.seatsAvailable ?? row.seatsLeft,
      seatBreakdown,
      gdsClasses,
      baggageSummary,
      basePrice: lowestGds?.totalPrice ?? price,
      taxAmount: lowestGds?.taxFare ?? Math.round(price * 0.25 * 100) / 100,
      currency: 'USD',
      provider: 'MTI Fare Engine',
      refundable: lowestGds?.refundable ?? row.refundable,
      loyaltyPoints: Math.max(85, Math.round((lowestGds?.totalPrice ?? price) * 2.5)),
      fareOptions: buildFlightFareTiers(
        lowestGds?.totalPrice ?? price,
        cabinDisplay,
        lowestGds?.refundable ?? row.refundable,
        baggageSummary,
        gdsClasses,
        params.cabinClass,
      ),
      gdsMeta: deriveGdsChannelMeta({
        airlineCode: row.code,
        provider: 'MTI Fare Engine',
        apiHiverVerified: false,
      }),
      channelFares: buildChannelFaresForFlight(
        {
          id: `ref_flt_${o}_${d}_${isRoundWay ? 'rt' : 'ow'}_${idx}`,
          airline: row.airline,
          airlineCode: row.code,
          flightNumber: row.num,
          origin: o,
          destination: d,
          departureTime: `${params.departureDate} ${row.dep}`,
          arrivalTime: outBuilt.arrivalTime,
          durationMinutes: outBuilt.totalDuration,
          stops: row.hubs.length,
          cabinClass: params.cabinClass,
          cabinName: cabinDisplay,
          bookingCode: effectiveBookingRbd,
          availableSeats: lowestGds?.seatsAvailable ?? row.seatsLeft,
          gdsClasses,
          baggageSummary,
          basePrice: lowestGds?.totalPrice ?? price,
          currency: 'USD',
          provider: 'MTI Fare Engine',
          refundable: lowestGds?.refundable ?? row.refundable,
        },
        false,
      ),
    };
  });

  if (params.expandSchedules === false) {
    return initialFlights;
  }

  return expandDailyAirlineSchedules(initialFlights, {
    departureDate: params.departureDate,
    returnDate: effectiveReturnDate,
    maxTotalResults: params.maxResults ?? 110,
    originCountryCode,
    destCountryCode,
  });
}

function stableScheduleHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function extractClockMinutes(dt?: string): number {
  const m = String(dt || '').match(/(\d{1,2}):(\d{2})/);
  if (!m) return 8 * 60;
  return (Math.min(23, Math.max(0, Number(m[1]))) * 60) + Math.min(59, Math.max(0, Number(m[2])));
}

function formatMinutesAsClock(totalMinutes: number): string {
  const norm = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(norm / 60)).padStart(2, '0');
  const mm = String(norm % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function incrementFlightNumber(flightNumber: string, step: number): string {
  const clean = (flightNumber || 'MT-101').trim();
  const m = clean.match(/^([A-Z0-9]{2,3})[-\s]?(\d{1,4})$/i);
  if (!m) return `${clean}-${step}`;
  const prefix = m[1].toUpperCase();
  const num = Number(m[2]) || 100;
  const nextNum = 100 + ((num - 100 + step * 12) % 880 + 880) % 880;
  return `${prefix}-${nextNum}`;
}

function shiftDateTimeSigned(
  dateIso: string,
  hhmm: string,
  deltaMinutes: number,
): { date: string; time: string; dateTime: string } {
  const m = hhmm.match(/(\d{1,2}):(\d{2})/);
  const baseH = m ? Number(m[1]) : 9;
  const baseM = m ? Number(m[2]) : 0;
  const rawTotal = baseH * 60 + baseM + Math.round(deltaMinutes);
  const dayOffset = Math.floor(rawTotal / 1440);
  const remMins = ((rawTotal % 1440) + 1440) % 1440;
  const hh = Math.floor(remMins / 60);
  const mm = remMins % 60;
  const date = addDaysIso(dateIso, dayOffset);
  const time = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  return { date, time, dateTime: `${date} ${time}` };
}

function shiftSegmentsToDeparture(
  segments: FlightSegment[] | undefined,
  targetDateIso: string,
  deltaMinutes: number,
  flightNumberBase: string,
): { segments: FlightSegment[]; departureTime: string; arrivalTime: string } {
  if (!segments || segments.length === 0) {
    const dep = shiftDateTimeSigned(targetDateIso, '09:00', deltaMinutes);
    const arr = shiftDateTimeSigned(dep.date, dep.time, 90);
    return { segments: [], departureTime: dep.dateTime, arrivalTime: arr.dateTime };
  }
  const shifted: FlightSegment[] = segments.map((seg, idx) => {
    const origDepParts = String(seg.departureTime || `${targetDateIso} 09:00`).split(/[ T]/);
    const origDepDate = /^\d{4}-\d{2}-\d{2}$/.test(origDepParts[0]) ? origDepParts[0] : targetDateIso;
    const origDepClock = origDepParts[1]?.slice(0, 5) || '09:00';
    const nextDep = shiftDateTimeSigned(origDepDate, origDepClock, deltaMinutes);
    const segDur = Math.max(25, Number(seg.durationMinutes) || 90);
    const nextArr = shiftDateTimeSigned(nextDep.date, nextDep.time, segDur);
    const nextNum = idx === 0 ? flightNumberBase : incrementFlightNumber(flightNumberBase, idx);
    let nextDepAfter: string | undefined = seg.nextDepartureTime;
    if (seg.nextDepartureTime && seg.layoverMinutesAfter) {
      nextDepAfter = shiftDateTimeSigned(nextArr.date, nextArr.time, seg.layoverMinutesAfter).dateTime;
    }
    return {
      ...seg,
      flightNumber: nextNum,
      departureTime: nextDep.dateTime,
      arrivalTime: nextArr.dateTime,
      nextFlightNumber: seg.nextFlightNumber ? incrementFlightNumber(flightNumberBase, idx + 1) : seg.nextFlightNumber,
      nextDepartureTime: nextDepAfter,
    };
  });
  return {
    segments: shifted,
    departureTime: shifted[0].departureTime,
    arrivalTime: shifted[shifted.length - 1].arrivalTime,
  };
}

/**
 * Expands every airline present in a flight result set into multiple date-aware
 * daily scheduled departure times (early morning, morning, midday, afternoon,
 * evening, night) while keeping direct non-stop flights prioritized per tier.
 */
export function expandDailyAirlineSchedules(
  flights: FlightResult[],
  params: {
    departureDate: string;
    returnDate?: string;
    maxTotalResults?: number;
    originCountryCode?: string;
    destCountryCode?: string;
  },
): FlightResult[] {
  if (!Array.isArray(flights) || flights.length === 0) return flights;

  const dateIso = /^\d{4}-\d{2}-\d{2}$/.test(params.departureDate || '')
    ? params.departureDate
    : new Date().toISOString().slice(0, 10);
  const parsedDate = new Date(`${dateIso}T12:00:00Z`);
  const dayOfWeek = Number.isNaN(parsedDate.getTime()) ? 3 : parsedDate.getUTCDay();
  const isWeekendPeak = dayOfWeek === 5 || dayOfWeek === 0 || dayOfWeek === 6; // Fri, Sat, Sun
  const dateCompact = dateIso.replace(/-/g, '');
  const maxTotal = Math.max(flights.length, Math.min(140, params.maxTotalResults ?? 110));

  // Time bands across the 24-hour day (minutes from midnight)
  const dailyBands: Array<{ label: string; start: number; end: number; priceFactor: number }> = [
    { label: 'early', start: 5 * 60 + 30, end: 8 * 60 + 15, priceFactor: 0.96 },
    { label: 'morning', start: 8 * 60 + 45, end: 11 * 60 + 40, priceFactor: 1.0 },
    { label: 'midday', start: 12 * 60 + 10, end: 15 * 60 + 0, priceFactor: 1.02 },
    { label: 'afternoon', start: 15 * 60 + 30, end: 18 * 60 + 20, priceFactor: 1.05 },
    { label: 'evening', start: 18 * 60 + 50, end: 21 * 60 + 35, priceFactor: 1.03 },
    { label: 'night', start: 21 * 60 + 55, end: 23 * 60 + 35, priceFactor: 0.95 },
  ];

  // Group flights by airlineCode, keeping the best template (direct preferred, then lowest price)
  const byAirline = new Map<string, FlightResult[]>();
  const airlineOrder: string[] = [];
  for (const flt of flights) {
    const code = (flt.airlineCode || '').toUpperCase();
    if (!code || code === 'ZZ') continue;
    if (!byAirline.has(code)) {
      byAirline.set(code, []);
      airlineOrder.push(code);
    }
    byAirline.get(code)!.push(flt);
  }

  // Sort carrier processing order: home -> nearby -> global
  const tierRank = (c: FlightResult['carrierPriority']) => (c === 'home' ? 0 : c === 'nearby' ? 1 : 2);
  airlineOrder.sort((a, b) => {
    const fa = byAirline.get(a)![0];
    const fb = byAirline.get(b)![0];
    return tierRank(fa.carrierPriority) - tierRank(fb.carrierPriority);
  });

  const targetCountForAirline = (sample: FlightResult): number => {
    if (sample.flightScope === 'domestic' && sample.carrierPriority === 'home') return 4;
    if (sample.carrierPriority === 'home') return 4;
    if (sample.carrierPriority === 'nearby') return (sample.stops ?? 0) === 0 ? 3 : 2;
    return 2;
  };

  const occupiedMinutesByAirline = new Map<string, number[]>();
  const usedFlightNumbers = new Set<string>();
  const existingKeys = new Set<string>();

  for (const flt of flights) {
    const code = (flt.airlineCode || '').toUpperCase();
    const depMins = extractClockMinutes(flt.departureTime);
    if (!occupiedMinutesByAirline.has(code)) occupiedMinutesByAirline.set(code, []);
    occupiedMinutesByAirline.get(code)!.push(depMins);
    usedFlightNumbers.add((flt.flightNumber || '').toUpperCase());
    existingKeys.add(`${code}|${depMins}`);
  }

  const extras: FlightResult[] = [];

  // Round-robin across passes so EVERY airline gets 2 schedules before top carriers expand to 3-4
  for (let pass = 2; pass <= 5; pass++) {
    if (flights.length + extras.length >= maxTotal) break;
    for (const code of airlineOrder) {
      if (flights.length + extras.length >= maxTotal) break;
      const list = byAirline.get(code)!;
      // Prefer direct template first, then lowest basePrice
      const sortedTemplates = [...list].sort((a, b) => {
        const sd = ((a.stops ?? 0) === 0 ? 0 : 1) - ((b.stops ?? 0) === 0 ? 0 : 1);
        if (sd !== 0) return sd;
        return a.basePrice - b.basePrice;
      });
      const template = sortedTemplates[0];
      const desired = targetCountForAirline(template);
      const currentCount = list.length + extras.filter((e) => (e.airlineCode || '').toUpperCase() === code).length;
      if (currentCount >= desired || pass > desired) continue;

      const occupied = occupiedMinutesByAirline.get(code) ?? [];
      const seed = stableScheduleHash(`${template.origin}|${template.destination}|${dateIso}|${code}|${pass}`);

      // Pick a time band furthest from existing departure times for this airline
      const candidateBands = dailyBands
        .map((band, bIdx) => {
          const span = Math.max(15, band.end - band.start);
          const candidateMins = band.start + ((seed + bIdx * 37) % span);
          const minGap = occupied.length === 0
            ? 720
            : Math.min(...occupied.map((m) => Math.min(Math.abs(m - candidateMins), 1440 - Math.abs(m - candidateMins))));
          return { band, bIdx, candidateMins, minGap };
        })
        .sort((a, b) => b.minGap - a.minGap);

      const picked = candidateBands[0];
      if (!picked || picked.minGap < 95) continue;

      const newDepMins = picked.candidateMins;
      const newDepClock = formatMinutesAsClock(newDepMins);
      const baseDepMins = extractClockMinutes(template.departureTime);
      const rawDelta = newDepMins - baseDepMins;
      const baseDateIso = /^\d{4}-\d{2}-\d{2}/.test(template.departureTime || '')
        ? template.departureTime.slice(0, 10)
        : dateIso;

      // Ensure outbound date stays on the searched dateIso
      const templateDepDt = `${baseDateIso} ${formatMinutesAsClock(baseDepMins)}`;
      const outStartMins = extractClockMinutes(templateDepDt);
      const exactDelta = newDepMins - outStartMins;

      let nextFlightNum = incrementFlightNumber(template.flightNumber, pass - 1 + (dayOfWeek % 3));
      let guard = 0;
      while (usedFlightNumbers.has(nextFlightNum.toUpperCase()) && guard < 12) {
        nextFlightNum = incrementFlightNumber(nextFlightNum, 1);
        guard += 1;
      }
      usedFlightNumbers.add(nextFlightNum.toUpperCase());

      const outShifted = shiftSegmentsToDeparture(template.segments, dateIso, exactDelta, nextFlightNum);
      // Force the primary departure date to remain exact dateIso + newDepClock
      const firstDepMinutesAfter = outShifted.departureTime.startsWith(dateIso)
        ? 0
        : exactDelta;
      const finalOut =
        firstDepMinutesAfter === 0
          ? outShifted
          : shiftSegmentsToDeparture(template.segments, dateIso, newDepMins - extractClockMinutes(template.departureTime), nextFlightNum);

      // Recalculate arrival day offset
      const arrDateStr = finalOut.arrivalTime.slice(0, 10);
      const depDateMs = Date.parse(`${dateIso}T00:00:00Z`);
      const arrDateMs = Date.parse(`${arrDateStr}T00:00:00Z`);
      const arrivalDayOffset =
        !Number.isNaN(depDateMs) && !Number.isNaN(arrDateMs)
          ? Math.max(0, Math.round((arrDateMs - depDateMs) / 86400000))
          : template.arrivalDayOffset;

      // Realistic time-of-day + weekend + date-seed price adjustment
      const dayJitter = ((seed % 7) - 3) * 0.012; // -3.6% .. +3.6%
      const weekendBump = isWeekendPeak ? 0.04 : 0;
      const factor = Math.max(0.88, Math.min(1.22, picked.band.priceFactor + dayJitter + weekendBump));
      const newTotalPrice = Math.max(28, Math.round(template.basePrice * factor * 100) / 100);
      const taxRatio = template.basePrice > 0 ? Math.min(0.45, Math.max(0.12, (template.taxAmount || 0) / template.basePrice)) : 0.22;
      const newTaxAmount = Math.round(newTotalPrice * taxRatio * 100) / 100;
      const newSeats = Math.max(2, Math.min(28, ((template.availableSeats || 9) + pass * 3 + (seed % 7)) % 21 + 3));

      const scaleFareOptions = (opts?: FlightFareOption[]) =>
        opts?.map((opt) => {
          const scaledTotal = Math.max(25, Math.round(opt.totalPrice * factor * 100) / 100);
          const scaledTax = Math.round(scaledTotal * taxRatio * 100) / 100;
          return {
            ...opt,
            id: `${opt.id}_s${pass}`,
            totalPrice: scaledTotal,
            taxFare: scaledTax,
            baseFare: Math.max(10, Math.round((scaledTotal - scaledTax) * 100) / 100),
            seatsAvailable: Math.max(1, Math.min(newSeats, opt.seatsAvailable || newSeats)),
          };
        });

      const scaleGdsClasses = (gds?: GdsBookingClassAvailability[]) =>
        gds?.map((g) => {
          const scaledTotal = Math.max(25, Math.round(g.totalPrice * factor * 100) / 100);
          const scaledTax = Math.round(scaledTotal * taxRatio * 100) / 100;
          return {
            ...g,
            totalPrice: scaledTotal,
            taxFare: scaledTax,
            baseFare: Math.max(10, Math.round((scaledTotal - scaledTax) * 100) / 100),
            seatsAvailable: Math.max(1, Math.min(newSeats, g.seatsAvailable || newSeats)),
          };
        });

      const scaledGds = scaleGdsClasses(template.gdsClasses);
      const scaledFares = scaleFareOptions(template.fareOptions);

      let nextReturnLeg = template.returnLeg;
      if (template.returnLeg && params.returnDate) {
        const retNum = incrementFlightNumber(template.returnLeg.flightNumber || nextFlightNum, pass - 1);
        const retShifted = shiftSegmentsToDeparture(template.returnLeg.segments, params.returnDate, rawDelta, retNum);
        nextReturnLeg = {
          ...template.returnLeg,
          flightNumber: retNum,
          departureTime: retShifted.departureTime,
          arrivalTime: retShifted.arrivalTime,
          segments: retShifted.segments,
          availableSeats: Math.max(2, newSeats - 1),
          legFare: Math.round(newTotalPrice * 0.48 * 100) / 100,
        };
      }

      const newId = `${template.id}_sch_${dateCompact}_${pass}_${newDepClock.replace(':', '')}`;
      const cloned: FlightResult = {
        ...template,
        id: newId,
        flightNumber: nextFlightNum,
        departureTime: `${dateIso} ${newDepClock}`,
        arrivalTime: finalOut.arrivalTime,
        arrivalDayOffset,
        segments: finalOut.segments.length > 0 ? finalOut.segments : template.segments,
        returnLeg: nextReturnLeg,
        availableSeats: newSeats,
        basePrice: newTotalPrice,
        taxAmount: newTaxAmount,
        loyaltyPoints: Math.max(85, Math.round(newTotalPrice * 2.5)),
        fareOptions: scaledFares,
        gdsClasses: scaledGds,
        seatBreakdown: template.seatBreakdown?.map((s) => ({
          ...s,
          pricePerAdult: Math.round(s.pricePerAdult * factor * 100) / 100,
          availableSeats: s.cabinCode === template.cabinClass ? newSeats : s.availableSeats,
        })),
        channelFares: buildChannelFaresForFlight(
          {
            id: newId,
            airline: template.airline,
            airlineCode: template.airlineCode,
            flightNumber: nextFlightNum,
            origin: template.origin,
            destination: template.destination,
            departureTime: `${dateIso} ${newDepClock}`,
            arrivalTime: finalOut.arrivalTime,
            durationMinutes: template.durationMinutes,
            stops: template.stops,
            cabinClass: template.cabinClass,
            cabinName: template.cabinName,
            bookingCode: template.bookingCode,
            availableSeats: newSeats,
            gdsClasses: scaledGds,
            baggageSummary: template.baggageSummary,
            basePrice: newTotalPrice,
            currency: template.currency,
            provider: template.provider,
            refundable: template.refundable,
          },
          Boolean(template.duffelOfferId),
        ),
        // Clear Duffel single-offer ID on synthetic time-bank sibling so booking uses MTI fallback path cleanly
        duffelOfferId: undefined,
      };

      occupied.push(newDepMins);
      occupiedMinutesByAirline.set(code, occupied);
      existingKeys.add(`${code}|${newDepMins}`);
      extras.push(cloned);
    }
  }

  return annotateAndRankFlights(
    [...flights, ...extras],
    flights[0].origin,
    flights[0].destination,
    params.originCountryCode,
    params.destCountryCode,
  );
}

export const STARTER_MANUAL_FLIGHTS: ManualFlight[] = [
  ...BD_DOMESTIC_MANUAL_FLIGHTS,
  {
    id: 'mf_ek_585_dacdxb',
    flightScope: 'international',
    airline: 'Emirates',
    airlineCode: 'EK',
    flightNumber: 'EK-585',
    aircraft: 'Boeing 777-300ER',
    origin: 'DAC',
    originCity: 'Dhaka',
    originAirport: 'Hazrat Shahjalal International Airport',
    destination: 'DXB',
    destinationCity: 'Dubai',
    destinationAirport: 'Dubai International Airport',
    departureTime: '10:15',
    arrivalTime: '13:45',
    durationMinutes: 330,
    stops: 0,
    cabinClass: 'ECO',
    basePrice: 465,
    taxAmount: 116.25,
    currency: 'USD',
    refundable: true,
    baggageAllowance: '30kg Checked + 7kg Cabin',
    availableSeats: 19,
    active: true,
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'mf_qr_639_dacdoh',
    flightScope: 'international',
    airline: 'Qatar Airways',
    airlineCode: 'QR',
    flightNumber: 'QR-639',
    aircraft: 'Airbus A350-900',
    origin: 'DAC',
    originCity: 'Dhaka',
    originAirport: 'Hazrat Shahjalal International Airport',
    destination: 'DOH',
    destinationCity: 'Doha',
    destinationAirport: 'Hamad International Airport',
    departureTime: '03:50',
    arrivalTime: '06:40',
    durationMinutes: 350,
    stops: 0,
    cabinClass: 'BUS',
    basePrice: 1120,
    taxAmount: 280.0,
    currency: 'USD',
    refundable: true,
    baggageAllowance: '40kg Checked + 2x7kg Cabin',
    availableSeats: 8,
    active: true,
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'mf_sq_449_dacsin',
    flightScope: 'international',
    airline: 'Singapore Airlines',
    airlineCode: 'SQ',
    flightNumber: 'SQ-449',
    aircraft: 'Boeing 787-10 Dreamliner',
    origin: 'DAC',
    originCity: 'Dhaka',
    originAirport: 'Hazrat Shahjalal International Airport',
    destination: 'SIN',
    destinationCity: 'Singapore',
    destinationAirport: 'Singapore Changi Airport',
    departureTime: '23:55',
    arrivalTime: '06:10',
    durationMinutes: 255,
    stops: 0,
    cabinClass: 'ECO',
    basePrice: 398,
    taxAmount: 99.5,
    currency: 'USD',
    refundable: true,
    baggageAllowance: '30kg Checked + 7kg Cabin',
    availableSeats: 16,
    active: true,
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
];

export function mapManualFlightToResult(
  mf: ManualFlight,
  departureDate: string,
  opts?: {
    tripType?: 'oneway' | 'roundway';
    returnDate?: string;
    pairedReturn?: ManualFlight;
  },
): FlightResult {
  const cabinMeta = getCabinMeta(mf.cabinClass || 'ECO');
  const originMeta = MAJOR_AIRPORTS.find((a) => a.code === mf.origin);
  const destMeta = MAJOR_AIRPORTS.find((a) => a.code === mf.destination);
  const dep = mf.departureTime.includes('-') ? mf.departureTime : `${departureDate} ${mf.departureTime}`;
  const arr = mf.arrivalTime.includes('-') ? mf.arrivalTime : `${departureDate} ${mf.arrivalTime}`;
  const isRoundWay = opts?.tripType === 'roundway';
  const effectiveReturnDate = isRoundWay
    ? (opts?.returnDate && opts.returnDate.trim() ? opts.returnDate.trim() : addDaysIso(departureDate, 4))
    : undefined;

  const ret = opts?.pairedReturn;
  const originUpper = mf.origin.toUpperCase();
  const destUpper = mf.destination.toUpperCase();
  const originCity = mf.originCity || originMeta?.city || mf.origin;
  const originAirport = mf.originAirport || originMeta?.name || `${mf.origin} Airport`;
  const destCity = mf.destinationCity || destMeta?.city || mf.destination;
  const destAirport = mf.destinationAirport || destMeta?.name || `${mf.destination} Airport`;
  const aircraft = mf.aircraft || 'Commercial Jet';
  const isDomestic = mf.flightScope === 'domestic';

  const checkedText = mf.baggageAllowance || (isDomestic ? '20kg Checked' : '30kg Checked');
  const weightMatch = checkedText.match(/(\d+)\s*kg/i);
  const baggageSummary: FlightBaggageSummary = {
    carryOn: cabinMeta.carryOn,
    checked: checkedText,
    checkedWeightKg: weightMatch ? Number(weightMatch[1]) : isDomestic ? 20 : 30,
    checkedPieces: isDomestic ? 1 : 2,
    sourceLabel: 'MTI Direct Tariff',
  };

  const outOrigTerm = resolveAirportTerminalAndRoad({
    airportCode: originUpper,
    airlineCode: mf.airlineCode.toUpperCase(),
    isDomestic,
  });
  const outDestTerm = resolveAirportTerminalAndRoad({
    airportCode: destUpper,
    airlineCode: mf.airlineCode.toUpperCase(),
    isDomestic,
  });

  const outDist = resolveFlightSegmentDistance({
    origin: originUpper,
    destination: destUpper,
    durationMinutes: mf.durationMinutes,
  });

  const outSeg: FlightSegment = {
    flightNumber: mf.flightNumber.toUpperCase(),
    airline: mf.airline,
    airlineCode: mf.airlineCode.toUpperCase(),
    aircraft,
    cabinClass: cabinMeta.name,
    bookingCode: cabinMeta.rbd,
    origin: originUpper,
    originCity,
    originAirport,
    originTerminal: outOrigTerm.terminal,
    originTerminalRoad: outOrigTerm.road,
    destination: destUpper,
    destinationCity: destCity,
    destinationAirport: destAirport,
    destinationTerminal: outDestTerm.terminal,
    destinationTerminalRoad: outDestTerm.road,
    departureTime: dep,
    arrivalTime: arr,
    durationMinutes: mf.durationMinutes,
    distanceKm: outDist.distanceKm,
    distanceMiles: outDist.distanceMiles,
    baggageCarryOn: baggageSummary.carryOn,
    baggageChecked: baggageSummary.checked,
    seatsLeft: mf.availableSeats,
  };

  const retOrigCode = ret ? ret.origin.toUpperCase() : destUpper;
  const retDestCode = ret ? ret.destination.toUpperCase() : originUpper;
  const retOrigTerm = resolveAirportTerminalAndRoad({
    airportCode: retOrigCode,
    airlineCode: (ret?.airlineCode || mf.airlineCode).toUpperCase(),
    isDomestic,
  });
  const retDestTerm = resolveAirportTerminalAndRoad({
    airportCode: retDestCode,
    airlineCode: (ret?.airlineCode || mf.airlineCode).toUpperCase(),
    isDomestic,
  });
  const retDist = resolveFlightSegmentDistance({
    origin: retOrigCode,
    destination: retDestCode,
    durationMinutes: ret ? ret.durationMinutes : mf.durationMinutes,
  });

  const returnLeg: FlightResult['returnLeg'] =
    isRoundWay && effectiveReturnDate
      ? ret
        ? {
            airline: ret.airline,
            airlineCode: ret.airlineCode.toUpperCase(),
            flightNumber: ret.flightNumber.toUpperCase(),
            aircraft: ret.aircraft || aircraft,
            origin: retOrigCode,
            originCity: ret.originCity || destCity,
            originAirport: ret.originAirport || destAirport,
            originTerminal: retOrigTerm.terminal,
            originTerminalRoad: retOrigTerm.road,
            destination: retDestCode,
            destinationCity: ret.destinationCity || originCity,
            destinationAirport: ret.destinationAirport || originAirport,
            destinationTerminal: retDestTerm.terminal,
            destinationTerminalRoad: retDestTerm.road,
            routeCorridor: `${retOrigCode} (${retOrigTerm.terminal}) -> ${retDestCode} (${retDestTerm.terminal})`,
            departureTime: ret.departureTime.includes('-') ? ret.departureTime : `${effectiveReturnDate} ${ret.departureTime}`,
            arrivalTime: ret.arrivalTime.includes('-') ? ret.arrivalTime : `${effectiveReturnDate} ${ret.arrivalTime}`,
            durationMinutes: ret.durationMinutes,
            distanceKm: retDist.distanceKm,
            distanceMiles: retDist.distanceMiles,
            stops: ret.stops,
            transitSummary: 'Direct Non-Stop',
            segments: [
              {
                flightNumber: ret.flightNumber.toUpperCase(),
                airline: ret.airline,
                airlineCode: ret.airlineCode.toUpperCase(),
                aircraft: ret.aircraft || aircraft,
                cabinClass: cabinMeta.name,
                bookingCode: cabinMeta.rbd,
                origin: retOrigCode,
                originCity: ret.originCity || destCity,
                originAirport: ret.originAirport || destAirport,
                originTerminal: retOrigTerm.terminal,
                originTerminalRoad: retOrigTerm.road,
                destination: retDestCode,
                destinationCity: ret.destinationCity || originCity,
                destinationAirport: ret.destinationAirport || originAirport,
                destinationTerminal: retDestTerm.terminal,
                destinationTerminalRoad: retDestTerm.road,
                departureTime: ret.departureTime.includes('-') ? ret.departureTime : `${effectiveReturnDate} ${ret.departureTime}`,
                arrivalTime: ret.arrivalTime.includes('-') ? ret.arrivalTime : `${effectiveReturnDate} ${ret.arrivalTime}`,
                durationMinutes: ret.durationMinutes,
                distanceKm: retDist.distanceKm,
                distanceMiles: retDist.distanceMiles,
                baggageCarryOn: baggageSummary.carryOn,
                baggageChecked: baggageSummary.checked,
                seatsLeft: ret.availableSeats,
              },
            ],
          }
        : {
            airline: mf.airline,
            airlineCode: mf.airlineCode.toUpperCase(),
            flightNumber: deriveReturnFlightNumber(mf.flightNumber.toUpperCase()),
            aircraft,
            origin: destUpper,
            originCity: destCity,
            originAirport: destAirport,
            originTerminal: outDestTerm.terminal,
            originTerminalRoad: outDestTerm.road,
            destination: originUpper,
            destinationCity: originCity,
            destinationAirport: originAirport,
            destinationTerminal: outOrigTerm.terminal,
            destinationTerminalRoad: outOrigTerm.road,
            routeCorridor: `${destUpper} (${outDestTerm.terminal}) -> ${originUpper} (${outOrigTerm.terminal})`,
            departureTime: `${effectiveReturnDate} ${shiftClock(mf.arrivalTime, 2)}`,
            arrivalTime: `${effectiveReturnDate} ${shiftClock(mf.arrivalTime, 2 + Math.max(1, Math.round(mf.durationMinutes / 60)))}`,
            durationMinutes: mf.durationMinutes,
            distanceKm: outDist.distanceKm,
            distanceMiles: outDist.distanceMiles,
            stops: mf.stops,
            transitSummary: 'Direct Non-Stop',
            segments: [
              {
                flightNumber: deriveReturnFlightNumber(mf.flightNumber.toUpperCase()),
                airline: mf.airline,
                airlineCode: mf.airlineCode.toUpperCase(),
                aircraft,
                cabinClass: cabinMeta.name,
                bookingCode: cabinMeta.rbd,
                origin: destUpper,
                originCity: destCity,
                originAirport: destAirport,
                originTerminal: outDestTerm.terminal,
                originTerminalRoad: outDestTerm.road,
                destination: originUpper,
                destinationCity: originCity,
                destinationAirport: originAirport,
                destinationTerminal: outOrigTerm.terminal,
                destinationTerminalRoad: outOrigTerm.road,
                departureTime: `${effectiveReturnDate} ${shiftClock(mf.arrivalTime, 2)}`,
                arrivalTime: `${effectiveReturnDate} ${shiftClock(mf.arrivalTime, 2 + Math.max(1, Math.round(mf.durationMinutes / 60)))}`,
                durationMinutes: mf.durationMinutes,
                distanceKm: outDist.distanceKm,
                distanceMiles: outDist.distanceMiles,
                baggageCarryOn: baggageSummary.carryOn,
                baggageChecked: baggageSummary.checked,
                seatsLeft: mf.availableSeats,
              },
            ],
          }
      : undefined;

  const rawBase = isRoundWay
    ? ret
      ? mf.basePrice + ret.basePrice
      : mf.basePrice * 1.88
    : mf.basePrice;
  const base = Math.round(rawBase * 100) / 100;
  const baseEcoTotal = Math.round((base / cabinMeta.multiplier) * 100) / 100;

  const manualLegsMeta: GdsLegInputMeta[] =
    isRoundWay && effectiveReturnDate && returnLeg
      ? [
          {
            legIndex: 1,
            legLabel: 'Outbound',
            route: `${originUpper} → ${destUpper}`,
            flightNumber: mf.flightNumber.toUpperCase(),
            airline: mf.airline,
            airlineCode: mf.airlineCode.toUpperCase(),
            seatsBaseline: mf.availableSeats,
            weightShare: ret ? mf.basePrice / Math.max(1, mf.basePrice + ret.basePrice) : 0.52,
            checkedBaggage: baggageSummary.checked,
            carryOn: baggageSummary.carryOn,
          },
          {
            legIndex: 2,
            legLabel: 'Return',
            route: `${returnLeg.origin} → ${returnLeg.destination}`,
            flightNumber: returnLeg.flightNumber,
            airline: returnLeg.airline,
            airlineCode: returnLeg.airlineCode,
            seatsBaseline: ret ? ret.availableSeats : mf.availableSeats,
            weightShare: ret ? ret.basePrice / Math.max(1, mf.basePrice + ret.basePrice) : 0.48,
            checkedBaggage: baggageSummary.checked,
            carryOn: baggageSummary.carryOn,
          },
        ]
      : [
          {
            legIndex: 1,
            legLabel: 'Outbound',
            route: `${originUpper} → ${destUpper}`,
            flightNumber: mf.flightNumber.toUpperCase(),
            airline: mf.airline,
            airlineCode: mf.airlineCode.toUpperCase(),
            seatsBaseline: mf.availableSeats,
            weightShare: 1,
            checkedBaggage: baggageSummary.checked,
            carryOn: baggageSummary.carryOn,
          },
        ];

  const manualGdsClasses = buildGdsClassesForFlight({
    aircraft,
    airlineCode: mf.airlineCode.toUpperCase(),
    searchedCabin: mf.cabinClass || 'ECO',
    searchedRbd: cabinMeta.rbd,
    searchedPrice: base,
    searchedSeats: mf.availableSeats,
    isDomestic,
    isRoundWay,
    refundable: mf.refundable,
    baggage: baggageSummary,
    legsMeta: manualLegsMeta,
    seed: 3,
  });
  const manualLowestGds = manualGdsClasses.find((g) => g.seatsAvailable > 0) ?? manualGdsClasses[0];
  if (returnLeg) {
    const retLb = manualLowestGds?.legBreakdown?.[1];
    returnLeg.legIndex = 2;
    returnLeg.legLabel = 'Return';
    returnLeg.bookingCode = retLb?.rbd ?? manualLowestGds?.rbd ?? cabinMeta.rbd;
    returnLeg.cabinName = retLb?.cabinName ?? manualLowestGds?.cabinName ?? cabinMeta.name;
    returnLeg.fareBasis = retLb?.fareBasis ?? manualLowestGds?.fareBasis;
    returnLeg.availableSeats = retLb?.seatsAvailable ?? (ret ? ret.availableSeats : mf.availableSeats);
    returnLeg.checkedBaggage = retLb?.checkedBaggage ?? baggageSummary.checked;
    returnLeg.carryOn = retLb?.carryOn ?? baggageSummary.carryOn;
    returnLeg.legFare = retLb?.legTotalPrice;
  }

  return {
    id: isRoundWay ? `${mf.id}_rt` : mf.id,
    flightScope: mf.flightScope,
    tripType: isRoundWay ? 'roundway' : 'oneway',
    returnDate: effectiveReturnDate,
    airline: mf.airline,
    airlineCode: mf.airlineCode.toUpperCase(),
    flightNumber: mf.flightNumber.toUpperCase(),
    aircraft,
    origin: originUpper,
    originCity,
    originAirport,
    originTerminal: outOrigTerm.terminal,
    originTerminalRoad: outOrigTerm.road,
    destination: destUpper,
    destinationCity: destCity,
    destinationAirport: destAirport,
    destinationTerminal: outDestTerm.terminal,
    destinationTerminalRoad: outDestTerm.road,
    routeCorridor: buildRouteTerminalCorridor([outSeg]),
    departureTime: dep,
    arrivalTime: arr,
    durationMinutes: mf.durationMinutes,
    distanceKm: outDist.distanceKm,
    distanceMiles: outDist.distanceMiles,
    stops: mf.stops,
    transitSummary: mf.stops === 0 ? 'Direct Non-Stop' : `${mf.stops} Stop`,
    segments: [outSeg],
    returnLeg,
    cabinClass: mf.cabinClass || 'ECO',
    cabinName: cabinMeta.name,
    bookingCode: manualLowestGds?.rbd ?? cabinMeta.rbd,
    availableSeats: manualLowestGds?.seatsAvailable ?? mf.availableSeats,
    seatBreakdown: buildSeatBreakdownForAircraft({
      aircraft,
      searchedCabin: mf.cabinClass || 'ECO',
      searchedSeats: mf.availableSeats,
      baseEcoPrice: baseEcoTotal,
      isDomestic,
      seed: 3,
    }),
    gdsClasses: manualGdsClasses,
    baggageSummary,
    basePrice: manualLowestGds?.totalPrice ?? base,
    taxAmount: mf.taxAmount
      ? Math.round((isRoundWay ? mf.taxAmount * 1.88 : mf.taxAmount) * 100) / 100
      : Math.round((manualLowestGds?.totalPrice ?? base) * 0.25 * 100) / 100,
    currency: mf.currency || 'USD',
    provider: 'MTI Direct Fare',
    refundable: manualLowestGds?.refundable ?? mf.refundable,
    loyaltyPoints: Math.max(95, Math.round((manualLowestGds?.totalPrice ?? base) * 2.8)),
    fareOptions: buildFlightFareTiers(base, cabinMeta.name, mf.refundable, baggageSummary, manualGdsClasses).map((opt, idx) =>
      idx === 0 && mf.baggageAllowance ? { ...opt, checkedBaggage: mf.baggageAllowance } : opt,
    ),
    gdsMeta: deriveGdsChannelMeta({
      airlineCode: mf.airlineCode.toUpperCase(),
      provider: 'MTI Direct Fare',
      apiHiverVerified: false,
    }),
    channelFares: buildChannelFaresForFlight(
      {
        id: isRoundWay ? `${mf.id}_rt` : mf.id,
        airline: mf.airline,
        airlineCode: mf.airlineCode.toUpperCase(),
        flightNumber: mf.flightNumber.toUpperCase(),
        origin: originUpper,
        destination: destUpper,
        departureTime: dep,
        arrivalTime: arr,
        durationMinutes: mf.durationMinutes,
        stops: mf.stops,
        cabinClass: mf.cabinClass || 'ECO',
        cabinName: cabinMeta.name,
        bookingCode: manualLowestGds?.rbd ?? cabinMeta.rbd,
        availableSeats: manualLowestGds?.seatsAvailable ?? mf.availableSeats,
        gdsClasses: manualGdsClasses,
        baggageSummary,
        basePrice: manualLowestGds?.totalPrice ?? base,
        currency: mf.currency || 'USD',
        provider: 'MTI Direct Fare',
        refundable: manualLowestGds?.refundable ?? mf.refundable,
      },
      false,
    ),
  };
}

function toFlightLegFromResult(res: FlightResult, legIndex: number, legLabel: string): FlightLeg {
  const lowestGds = (res.gdsClasses ?? []).slice().sort((a, b) => a.totalPrice - b.totalPrice)[0];
  const legDist =
    res.distanceKm && res.distanceKm > 0
      ? { distanceKm: res.distanceKm, distanceMiles: res.distanceMiles ?? Math.max(1, Math.round(res.distanceKm * 0.621371)) }
      : summarizeFlightSegmentDistances(res.segments ?? [], res.origin, res.destination, res.durationMinutes);
  return {
    legIndex,
    legLabel,
    airline: res.airline,
    airlineCode: res.airlineCode,
    flightNumber: res.flightNumber,
    aircraft: res.aircraft,
    origin: res.origin,
    originCity: res.originCity,
    originAirport: res.originAirport,
    originTerminal: res.originTerminal ?? res.segments?.[0]?.originTerminal,
    originTerminalRoad: res.originTerminalRoad ?? res.segments?.[0]?.originTerminalRoad,
    destination: res.destination,
    destinationCity: res.destinationCity,
    destinationAirport: res.destinationAirport,
    destinationTerminal: res.destinationTerminal ?? res.segments?.[res.segments.length - 1]?.destinationTerminal,
    destinationTerminalRoad: res.destinationTerminalRoad ?? res.segments?.[res.segments.length - 1]?.destinationTerminalRoad,
    routeCorridor: res.routeCorridor ?? (res.segments ? buildRouteTerminalCorridor(res.segments) : undefined),
    departureTime: res.departureTime,
    arrivalTime: res.arrivalTime,
    durationMinutes: res.durationMinutes,
    distanceKm: legDist.distanceKm,
    distanceMiles: legDist.distanceMiles,
    stops: res.stops,
    bookingCode: lowestGds?.rbd ?? res.bookingCode,
    cabinName: lowestGds?.cabinName ?? res.cabinName,
    fareBasis: lowestGds?.fareBasis,
    availableSeats: lowestGds?.seatsAvailable ?? res.availableSeats,
    checkedBaggage: lowestGds?.checkedBaggage ?? res.baggageSummary?.checked,
    carryOn: lowestGds?.carryOn ?? res.baggageSummary?.carryOn,
    legFare: lowestGds?.totalPrice ?? res.basePrice,
    transitSummary: res.transitSummary,
    segments: res.segments,
    gdsClasses: res.gdsClasses,
  };
}

export function combineMultiCityFlightLegs(params: {
  legResultsMatrix: FlightResult[][];
  legs: MultiCityLegInput[];
  cabinClass: string;
  providerOverride?: string;
}): FlightResult[] {
  const { legResultsMatrix, legs, cabinClass, providerOverride } = params;
  if (legResultsMatrix.length < 2 || legResultsMatrix.some((arr) => arr.length === 0)) {
    return [];
  }

  const cabinMeta = getCabinMeta(cabinClass);
  const legCount = legResultsMatrix.length;
  const sortedPerLeg = legResultsMatrix.map((arr) =>
    [...arr].sort((a, b) => a.basePrice - b.basePrice),
  );

  // Build candidate combinations: prioritize same-airline through itineraries first, then cheapest/diverse interline pairings
  const combos: FlightResult[][] = [];
  const seenKey = new Set<string>();

  const pushCombo = (combo: FlightResult[]) => {
    const key = combo.map((c) => `${c.airlineCode}_${c.flightNumber}_${c.departureTime}`).join('|');
    if (seenKey.has(key)) return;
    seenKey.add(key);
    combos.push(combo);
  };

  // 1) Same-carrier combinations across all legs
  const firstLegAirlines = Array.from(new Set(sortedPerLeg[0].map((f) => f.airlineCode)));
  for (const code of firstLegAirlines) {
    const matched = sortedPerLeg.map((legList) => legList.find((f) => f.airlineCode === code));
    if (matched.every(Boolean)) {
      pushCombo(matched as FlightResult[]);
    }
  }

  // 2) Interline & ranked fare combinations (cheapest, fastest, direct-preferred, mixed airlines)
  const topCandidatesPerLeg = sortedPerLeg.map((legList) => {
    const directFirst = [...legList].sort((a, b) => (a.stops !== b.stops ? a.stops - b.stops : a.basePrice - b.basePrice));
    const merged: FlightResult[] = [];
    for (const f of [...legList.slice(0, 4), ...directFirst.slice(0, 3)]) {
      if (!merged.some((m) => m.id === f.id)) merged.push(f);
    }
    return merged.slice(0, 5);
  });

  for (let i = 0; i < topCandidatesPerLeg[0].length && combos.length < 10; i++) {
    const baseChoice = [topCandidatesPerLeg[0][i]];
    for (let lIdx = 1; lIdx < legCount; lIdx++) {
      const pool = topCandidatesPerLeg[lIdx];
      const sameCarrier = pool.find((f) => f.airlineCode === topCandidatesPerLeg[0][i].airlineCode);
      const picked = sameCarrier && i % 2 === 0 ? sameCarrier : pool[(i + lIdx - 1) % pool.length];
      baseChoice.push(picked);
    }
    pushCombo(baseChoice);
  }

  // 3) Extra fastest combination across legs
  const fastestCombo = sortedPerLeg.map((legList) =>
    [...legList].sort((a, b) => a.durationMinutes - b.durationMinutes)[0],
  );
  pushCombo(fastestCombo);

  return combos.slice(0, 10).map((combo, idx) => {
    const multiLegs: FlightLeg[] = combo.map((res, lIdx) =>
      toFlightLegFromResult(res, lIdx + 1, `Leg ${lIdx + 1}`),
    );
    const first = combo[0];
    const last = combo[combo.length - 1];
    const uniqueAirlines = Array.from(new Set(combo.map((c) => c.airline)));
    const isSingleCarrier = uniqueAirlines.length === 1;
    const isAllDomestic = combo.every((c) => c.flightScope === 'domestic');

    const rawLegPrices = combo.map((c) => Math.max(15, c.basePrice));
    const rawSum = rawLegPrices.reduce((s, p) => s + p, 0);
    // Multi-city through-ticket synergy discount (~5% for single carrier, ~2% for interline)
    const synergyFactor = isSingleCarrier ? 0.95 : 0.98;
    const totalPrice = Math.round(rawSum * synergyFactor * 100) / 100;

    const totalDuration = combo.reduce((s, c) => s + c.durationMinutes, 0);
    const totalStops = combo.reduce((s, c) => s + c.stops, 0);
    const totalDistanceKm = multiLegs.reduce((s, l) => s + (l.distanceKm || 0), 0);
    const totalDistanceMiles = totalDistanceKm > 0 ? Math.max(1, Math.round(totalDistanceKm * 0.621371)) : 0;
    const allRefundable = combo.every((c) => c.refundable);
    const minSeats = Math.max(1, Math.min(...combo.map((c) => c.availableSeats ?? 9)));
    const allLive = combo.every((c) => c.provider === 'Duffel API v2');

    const baggagePiecesMin = Math.min(...combo.map((c) => c.baggageSummary?.checkedPieces ?? (isAllDomestic ? 1 : 2)));
    const baggageKgMin = Math.min(...combo.map((c) => c.baggageSummary?.checkedWeightKg ?? (isAllDomestic ? 20 : 30)));
    const baggageSummary: FlightBaggageSummary = {
      carryOn: first.baggageSummary?.carryOn || cabinMeta.carryOn,
      checked: `${baggageKgMin}kg (${baggagePiecesMin} ${baggagePiecesMin > 1 ? 'Pcs' : 'Pc'})`,
      checkedPieces: baggagePiecesMin,
      checkedWeightKg: baggageKgMin,
      sourceLabel: allLive ? 'Live Multi-City Carrier Feed' : isSingleCarrier ? 'Through-Carrier Multi-City Rule' : 'Interline Multi-City Tariff',
    };

    const legsMeta: GdsLegInputMeta[] = multiLegs.map((leg, lIdx) => ({
      legIndex: lIdx + 1,
      legLabel: `Leg ${lIdx + 1}`,
      route: `${leg.origin} → ${leg.destination}`,
      flightNumber: leg.flightNumber,
      airline: leg.airline,
      airlineCode: leg.airlineCode,
      seatsBaseline: leg.availableSeats ?? 9,
      weightShare: rawLegPrices[lIdx] / Math.max(1, rawSum),
      checkedBaggage: leg.checkedBaggage,
      carryOn: leg.carryOn,
    }));

    const gdsClasses = buildGdsClassesForFlight({
      aircraft: first.aircraft || 'Commercial Jet',
      airlineCode: first.airlineCode,
      searchedCabin: cabinClass,
      searchedRbd: cabinMeta.rbd,
      searchedPrice: totalPrice,
      searchedSeats: minSeats,
      isDomestic: isAllDomestic,
      isRoundWay: false,
      isMultiCity: true,
      refundable: allRefundable,
      baggage: baggageSummary,
      liveItem: allLive ? {} : undefined,
      legsMeta,
      seed: idx + 2,
    });

    const mcCabinPool = gdsClasses.filter((g) => g.cabinCode.toUpperCase() === cabinClass.toUpperCase());
    const mcPreferredPool = mcCabinPool.length > 0 ? mcCabinPool : gdsClasses;
    const lowestGds = mcPreferredPool.find((g) => g.seatsAvailable > 0) ?? mcPreferredPool[0];
    const effectiveRbd = lowestGds?.rbd ?? cabinMeta.rbd;

    // Sync each leg's initial active RBD/fareBasis/fare from the lowest GDS class breakdown
    const syncedLegs: FlightLeg[] = multiLegs.map((leg, lIdx) => {
      const lb = lowestGds?.legBreakdown?.[lIdx];
      return {
        ...leg,
        bookingCode: lb?.rbd ?? effectiveRbd,
        cabinName: lb?.cabinName ?? lowestGds?.cabinName ?? leg.cabinName,
        fareBasis: lb?.fareBasis ?? lowestGds?.fareBasis,
        availableSeats: lb?.seatsAvailable ?? leg.availableSeats,
        checkedBaggage: lb?.checkedBaggage ?? leg.checkedBaggage,
        carryOn: lb?.carryOn ?? leg.carryOn,
        legFare: lb?.legTotalPrice ?? leg.legFare,
      };
    });

    const transitParts = syncedLegs
      .filter((l) => l.stops > 0 && l.transitSummary)
      .map((l) => `${l.legLabel} (${l.origin}→${l.destination}): ${l.transitSummary}`);
    const transitSummary =
      transitParts.length > 0
        ? transitParts.join(' | ')
        : `Direct Non-Stop across all ${syncedLegs.length} legs`;

    const baseEcoPrice = Math.round(((lowestGds?.totalPrice ?? totalPrice) / cabinMeta.multiplier) * 100) / 100;
    const seatBreakdown = buildSeatBreakdownForAircraft({
      aircraft: first.aircraft || 'Boeing 777-300ER',
      searchedCabin: cabinClass,
      searchedSeats: lowestGds?.seatsAvailable ?? minSeats,
      baseEcoPrice,
      isDomestic: isAllDomestic,
      seed: idx + 2,
    });

    const airlineLabel = isSingleCarrier
      ? first.airline
      : uniqueAirlines.length === 2
        ? `${uniqueAirlines[0]} + ${uniqueAirlines[1]}`
        : `${first.airline} + ${uniqueAirlines.length - 1} Partners`;

    const routeSlug = legs.map((l) => l.origin).concat(last.destination).join('_');

    return {
      id: `mc_${routeSlug}_${idx}_${first.airlineCode}`,
      flightScope: isAllDomestic ? 'domestic' : 'international',
      tripType: 'multicity',
      returnDate: legs[legs.length - 1]?.departureDate,
      airline: airlineLabel,
      airlineCode: first.airlineCode,
      flightNumber: syncedLegs.map((l) => l.flightNumber).join(' + '),
      aircraft: isSingleCarrier ? first.aircraft : 'Multi-Carrier Fleet',
      origin: first.origin,
      originCity: first.originCity,
      originAirport: first.originAirport,
      originTerminal: first.originTerminal,
      originTerminalRoad: first.originTerminalRoad,
      destination: last.destination,
      destinationCity: last.destinationCity,
      destinationAirport: last.destinationAirport,
      destinationTerminal: last.destinationTerminal,
      destinationTerminalRoad: last.destinationTerminalRoad,
      routeCorridor: syncedLegs
        .map((l) => l.routeCorridor || `${l.origin}${l.originTerminal ? ` (${l.originTerminal})` : ''} -> ${l.destination}${l.destinationTerminal ? ` (${l.destinationTerminal})` : ''}`)
        .join(' | '),
      departureTime: first.departureTime,
      arrivalTime: last.arrivalTime,
      durationMinutes: totalDuration,
      distanceKm: totalDistanceKm,
      distanceMiles: totalDistanceMiles,
      stops: totalStops,
      transitSummary,
      segments: first.segments,
      multiLegs: syncedLegs,
      cabinClass,
      cabinName: lowestGds?.cabinName ?? cabinMeta.name,
      bookingCode: effectiveRbd,
      availableSeats: lowestGds?.seatsAvailable ?? minSeats,
      seatBreakdown,
      gdsClasses,
      baggageSummary,
      basePrice: lowestGds?.totalPrice ?? totalPrice,
      taxAmount: lowestGds?.taxFare ?? Math.round(totalPrice * 0.25 * 100) / 100,
      currency: first.currency || 'USD',
      provider: providerOverride ?? (allLive ? 'Duffel API v2' : 'MTI Fare Engine'),
      refundable: lowestGds?.refundable ?? allRefundable,
      loyaltyPoints: Math.max(150, Math.round((lowestGds?.totalPrice ?? totalPrice) * 2.6)),
      fareOptions: buildFlightFareTiers(
        lowestGds?.totalPrice ?? totalPrice,
        lowestGds?.cabinName ?? cabinMeta.name,
        allRefundable,
        baggageSummary,
        gdsClasses,
      ),
      gdsMeta: deriveGdsChannelMeta({
        airlineCode: first.airlineCode,
        provider: providerOverride ?? (allLive ? 'Duffel API v2' : 'MTI Fare Engine'),
        apiHiverVerified: false,
      }),
      channelFares: buildChannelFaresForFlight(
        {
          id: `mc_${routeSlug}_${idx}_${first.airlineCode}`,
          airline: airlineLabel,
          airlineCode: first.airlineCode,
          flightNumber: syncedLegs.map((lg) => lg.flightNumber).join(' + '),
          origin: first.origin,
          destination: last.destination,
          departureTime: first.departureTime,
          arrivalTime: last.arrivalTime,
          durationMinutes: totalDuration,
          stops: totalStops,
          cabinClass,
          cabinName: lowestGds?.cabinName ?? cabinMeta.name,
          bookingCode: effectiveRbd,
          availableSeats: lowestGds?.seatsAvailable ?? minSeats,
          gdsClasses,
          baggageSummary,
          basePrice: lowestGds?.totalPrice ?? totalPrice,
          currency: first.currency || 'USD',
          provider: providerOverride ?? (allLive ? 'Duffel API v2' : 'MTI Fare Engine'),
          refundable: lowestGds?.refundable ?? allRefundable,
        },
        false,
      ),
    };
  });
}

export function buildMultiCityFallbackFlights(params: {
  legs: MultiCityLegInput[];
  cabinClass: string;
}): FlightResult[] {
  const cleanLegs = params.legs.filter(
    (l) => l.origin && l.destination && l.origin.toUpperCase() !== l.destination.toUpperCase() && l.departureDate,
  );
  if (cleanLegs.length < 2) return [];
  const matrix = cleanLegs.map((leg) =>
    buildFallbackFlights({
      origin: leg.origin.toUpperCase(),
      destination: leg.destination.toUpperCase(),
      departureDate: leg.departureDate,
      tripType: 'oneway',
      cabinClass: params.cabinClass,
    }),
  );
  return combineMultiCityFlightLegs({
    legResultsMatrix: matrix,
    legs: cleanLegs,
    cabinClass: params.cabinClass,
    providerOverride: 'MTI Fare Engine',
  });
}

export function buildMultiCityManualFlights(params: {
  manualFlights: ManualFlight[];
  legs: MultiCityLegInput[];
  cabinClass: string;
}): FlightResult[] {
  const cleanLegs = params.legs.filter(
    (l) => l.origin && l.destination && l.origin.toUpperCase() !== l.destination.toUpperCase() && l.departureDate,
  );
  if (cleanLegs.length < 2) return [];

  const matrix = cleanLegs.map((leg) =>
    params.manualFlights
      .filter(
        (mf) =>
          mf.active &&
          mf.origin.toUpperCase() === leg.origin.toUpperCase() &&
          mf.destination.toUpperCase() === leg.destination.toUpperCase(),
      )
      .map((mf) => mapManualFlightToResult(mf, leg.departureDate, { tripType: 'oneway' })),
  );

  if (matrix.some((arr) => arr.length === 0)) return [];
  return combineMultiCityFlightLegs({
    legResultsMatrix: matrix,
    legs: cleanLegs,
    cabinClass: params.cabinClass,
    providerOverride: 'MTI Direct Fare',
  });
}

export function buildFallbackHotels(params: {
  city: string;
  checkInDate: string;
  checkOutDate: string;
  rooms?: number;
  adults?: number;
}): HotelResult[] {
  const cityLabel = (params.city || "Cox's Bazar").trim();
  const lower = cityLabel.toLowerCase();
  const nights = computeNightsBetween(params.checkInDate, params.checkOutDate);
  const roomsReq = Math.max(1, Number(params.rooms || 1) || 1);

  type HotelTemplate = {
    name: string;
    address: string;
    country?: string;
    stars: number;
    score: number;
    reviews: number;
    label: string;
    rate: number;
    discount: number;
    badge: string;
    roomsLeft: number;
    freeCancel: boolean;
    breakfast: boolean;
    room: string;
    img: string;
    amenities: string[];
    landmarks?: string[];
  };

  const coxTemplates: HotelTemplate[] = [
    {
      name: 'Sayeman Beach Resort',
      address: "Marine Drive Road, Kolatoli, Cox's Bazar",
      country: 'BD',
      stars: 5,
      score: 4.6,
      reviews: 214,
      label: 'Excellent',
      rate: 78,
      discount: 26,
      badge: 'Top Selling',
      roomsLeft: 7,
      freeCancel: true,
      breakfast: true,
      room: 'Super Deluxe Twin with Balcony',
      img: HOTEL_GALLERY_FALLBACKS[5],
      amenities: ['Infinity Pool', 'Private Beach Access', 'Buffet Breakfast', 'Oceanfront Lounge', 'Airport Shuttle'],
      landmarks: ["0.08 km from Kolatoli Beach", "4.4 km from Radiant Fish World", "4.6 km from Cox's Bazar Airport"],
    },
    {
      name: 'Sayeman Heritage Residence',
      address: "Kolatoli Road, Cox's Bazar",
      country: 'BD',
      stars: 4,
      score: 4.5,
      reviews: 126,
      label: 'Excellent',
      rate: 54,
      discount: 32,
      badge: 'Popular',
      roomsLeft: 5,
      freeCancel: true,
      breakfast: true,
      room: 'Executive Heritage Twin',
      img: HOTEL_GALLERY_FALLBACKS[1],
      amenities: ['24-Hour Security', 'Rooftop Dining', 'Air Conditioning', 'Spa & Wellness'],
    },
    {
      name: 'Hotel The Cox Today',
      address: "Plot-7, Road-02, Hotel Motel Zone, Kolatoli, Cox's Bazar",
      country: 'BD',
      stars: 5,
      score: 4.2,
      reviews: 98,
      label: 'Very Good',
      rate: 62,
      discount: 18,
      badge: 'Verified Stay',
      roomsLeft: 6,
      freeCancel: true,
      breakfast: true,
      room: 'Deluxe Hill View Suite',
      img: HOTEL_GALLERY_FALLBACKS[3],
      amenities: ['Swimming Pool', 'Complimentary Breakfast', 'Fitness Center', 'Banquet Hall'],
    },
    {
      name: 'Mermaid Beach Resort',
      address: "Marine Drive Road, Pechardwip, Cox's Bazar",
      country: 'BD',
      stars: 5,
      score: 4.5,
      reviews: 84,
      label: 'Excellent',
      rate: 118,
      discount: 15,
      badge: 'Trending',
      roomsLeft: 4,
      freeCancel: true,
      breakfast: true,
      room: 'Private Beachfront Villa',
      img: HOTEL_GALLERY_FALLBACKS[4],
      amenities: ['Eco Resort Private Cove', 'Swimming Pool', 'Fresh Seafood Grill', 'Airport Transfer'],
    },
    {
      name: "Long Beach Hotel Cox's Bazar",
      address: "14 Kalatoli Hotel-Motel Zone, Cox's Bazar",
      country: 'BD',
      stars: 4,
      score: 4.4,
      reviews: 162,
      label: 'Very Good',
      rate: 64,
      discount: 24,
      badge: 'Best Value',
      roomsLeft: 8,
      freeCancel: true,
      breakfast: true,
      room: 'Deluxe Twin City & Sea View',
      img: HOTEL_GALLERY_FALLBACKS[2],
      amenities: ['Indoor Swimming Pool', 'Health Club', 'Buffet Breakfast', 'Lobby Lounge'],
    },
    {
      name: "Royal Tulip Sea Pearl Beach Resort",
      address: "Jaliapalong, Inani Marine Drive, Cox's Bazar",
      country: 'BD',
      stars: 5,
      score: 4.7,
      reviews: 248,
      label: 'Outstanding',
      rate: 109,
      discount: 22,
      badge: 'Top Luxury',
      roomsLeft: 6,
      freeCancel: true,
      breakfast: true,
      room: 'Superior Sea View Suite',
      img: HOTEL_GALLERY_FALLBACKS[0],
      amenities: ['Private Inani Beach', 'Water Park', 'Infinity Pool', 'Full Spa', 'Airport Transfer'],
    },
  ];

  const dhakaTemplates: HotelTemplate[] = [
    {
      name: 'Pan Pacific Sonargaon Dhaka',
      address: '107 Kazi Nazrul Islam Avenue, Karwan Bazar, Dhaka',
      country: 'BD',
      stars: 5,
      score: 4.7,
      reviews: 342,
      label: 'Excellent',
      rate: 145,
      discount: 22,
      badge: 'Top Selling',
      roomsLeft: 6,
      freeCancel: true,
      breakfast: true,
      room: 'Premier Deluxe King Room',
      img: HOTEL_GALLERY_FALLBACKS[0],
      amenities: ['Resort Pool', 'Health Club & Spa', 'Executive Lounge', 'Buffet Breakfast', 'Airport Limousine'],
      landmarks: ['1.2 km from Hatirjheel Promenade', '3.5 km from Banani MTI Center', '12.5 km from Hazrat Shahjalal Int\'l Airport'],
    },
    {
      name: 'InterContinental Dhaka',
      address: '1 Minto Road, Shahbagh, Dhaka',
      country: 'BD',
      stars: 5,
      score: 4.8,
      reviews: 295,
      label: 'Outstanding',
      rate: 168,
      discount: 20,
      badge: 'Luxury Pick',
      roomsLeft: 5,
      freeCancel: true,
      breakfast: true,
      room: 'Super Deluxe Twin with Balcony',
      img: HOTEL_GALLERY_FALLBACKS[1],
      amenities: ['Temperature-Controlled Pool', 'Club InterContinental', '24h Gym', 'Fine Dining'],
    },
    {
      name: 'Amari Dhaka Gulshan',
      address: '47 Road No 41, Gulshan-2, Dhaka',
      country: 'BD',
      stars: 5,
      score: 4.4,
      reviews: 178,
      label: 'Very Good',
      rate: 118,
      discount: 25,
      badge: 'Popular',
      roomsLeft: 7,
      freeCancel: true,
      breakfast: true,
      room: 'Superior Skyline Room',
      img: HOTEL_GALLERY_FALLBACKS[4],
      amenities: ['Lakeside Rooftop Deck', 'Breeze Spa', 'Free Fiber Wi-Fi', 'Breakfast Included'],
    },
  ];

  const guangzhouTemplates: HotelTemplate[] = [
    {
      name: 'Guangzhou Marina Grand Resort',
      address: 'Marina Promenade 14, Zhujiang New Town, Guangzhou',
      country: 'CN',
      stars: 5,
      score: 4.7,
      reviews: 412,
      label: 'Excellent',
      rate: 195,
      discount: 24,
      badge: 'Top Selling',
      roomsLeft: 7,
      freeCancel: true,
      breakfast: true,
      room: 'Super Deluxe Twin with Balcony',
      img: HOTEL_GALLERY_FALLBACKS[0],
      amenities: ['Pearl River View', 'Complimentary Breakfast', 'Executive Business Lounge', 'High-Speed Wi-Fi', 'Canton Fair Shuttle'],
      landmarks: ['0.6 km from Zhujiang New Town Metro', '1.8 km from Canton Tower', '4.2 km from Pazhou Canton Fair Complex'],
    },
    {
      name: 'The Canton Heritage Suites',
      address: '108 Tianhe North Road, Tianhe District, Guangzhou',
      country: 'CN',
      stars: 4,
      score: 4.5,
      reviews: 198,
      label: 'Excellent',
      rate: 142,
      discount: 20,
      badge: 'Popular',
      roomsLeft: 6,
      freeCancel: true,
      breakfast: true,
      room: 'Premier Tianhe King Room',
      img: HOTEL_GALLERY_FALLBACKS[1],
      amenities: ['24h Concierge', 'Metro Access', 'Fitness Studio', 'Halal-Friendly Dining'],
    },
    {
      name: 'Shamian Island Mandarin Boutique',
      address: '52 Shamian South Street, Liwan, Guangzhou',
      country: 'CN',
      stars: 5,
      score: 4.6,
      reviews: 164,
      label: 'Outstanding',
      rate: 174,
      discount: 18,
      badge: 'Trending',
      roomsLeft: 4,
      freeCancel: true,
      breakfast: true,
      room: 'Heritage Riverside Corner Suite',
      img: HOTEL_GALLERY_FALLBACKS[2],
      amenities: ['Historic Promenade', 'Indoor Heated Pool', 'Airport Express Pickup', 'Tea Sommelier Lounge'],
    },
  ];

  const dubaiTemplates: HotelTemplate[] = [
    {
      name: 'Address Dubai Marina Crescent',
      address: 'Al Marsa Street 66, Dubai Marina, Dubai',
      country: 'AE',
      stars: 5,
      score: 4.8,
      reviews: 520,
      label: 'Outstanding',
      rate: 235,
      discount: 22,
      badge: 'Top Selling',
      roomsLeft: 5,
      freeCancel: true,
      breakfast: true,
      room: 'Super Deluxe Marina Balcony',
      img: HOTEL_GALLERY_FALLBACKS[0],
      amenities: ['Infinity Pool', 'Direct Mall Link', 'Halal Fine Dining', 'Airport Chauffeur'],
      landmarks: ['0.4 km from JBR Beach', '0.9 km from Marina Metro Station', '28 km from DXB International Airport'],
    },
    {
      name: 'JW Marriott Marquis Downtown',
      address: 'Sheikh Zayed Road, Business Bay, Dubai',
      country: 'AE',
      stars: 5,
      score: 4.7,
      reviews: 448,
      label: 'Excellent',
      rate: 210,
      discount: 25,
      badge: 'Popular',
      roomsLeft: 8,
      freeCancel: true,
      breakfast: true,
      room: 'Premier Burj Skyline Room',
      img: HOTEL_GALLERY_FALLBACKS[2],
      amenities: ['Saray Spa', '12 Signature Restaurants', 'Executive Pool Deck', 'Burj Khalifa View'],
    },
    {
      name: 'Al Seef Heritage Creek Hotel',
      address: 'Al Seef Promenade, Deira Creek, Dubai',
      country: 'AE',
      stars: 4,
      score: 4.4,
      reviews: 216,
      label: 'Very Good',
      rate: 128,
      discount: 28,
      badge: 'Best Value',
      roomsLeft: 9,
      freeCancel: true,
      breakfast: false,
      room: 'Courtyard Heritage Twin',
      img: HOTEL_GALLERY_FALLBACKS[4],
      amenities: ['Creekside Walk', 'Gold Souk Shuttle', 'Complimentary Wi-Fi', '24h Reception'],
    },
  ];

  const genericTemplates: HotelTemplate[] = [
    {
      name: `${cityLabel} Marina Grand Resort`,
      address: `Marina Promenade 14, ${cityLabel}`,
      stars: 5,
      score: 4.6,
      reviews: 284,
      label: 'Excellent',
      rate: 195,
      discount: 25,
      badge: 'Top Selling',
      roomsLeft: 7,
      freeCancel: true,
      breakfast: true,
      room: 'Super Deluxe Twin with Balcony',
      img: HOTEL_GALLERY_FALLBACKS[0],
      amenities: ['Infinity Pool', 'Business Lounge', 'Airport Shuttle', 'Breakfast Included'],
    },
    {
      name: `The ${cityLabel} Heritage Suites`,
      address: `Financial District Plaza 8, ${cityLabel}`,
      stars: 4,
      score: 4.4,
      reviews: 142,
      label: 'Excellent',
      rate: 138,
      discount: 18,
      badge: 'Popular',
      roomsLeft: 8,
      freeCancel: true,
      breakfast: true,
      room: 'Premier King Room',
      img: HOTEL_GALLERY_FALLBACKS[1],
      amenities: ['Fiber Wi-Fi', '24h Gym', 'Meeting Rooms', 'Express Check-in'],
    },
    {
      name: `Skyline Horizon ${cityLabel}`,
      address: `Central Avenue 105, ${cityLabel}`,
      stars: 5,
      score: 4.7,
      reviews: 190,
      label: 'Outstanding',
      rate: 215,
      discount: 20,
      badge: 'Trending',
      roomsLeft: 4,
      freeCancel: true,
      breakfast: true,
      room: 'Executive Horizon Corner Studio',
      img: HOTEL_GALLERY_FALLBACKS[2],
      amenities: ['Panoramic Lounge', 'Spa Access', 'Valet Parking', 'Room Service 24/7'],
    },
    {
      name: `${cityLabel} Boutique Boulevard`,
      address: `diplomatic Enclave 22, ${cityLabel}`,
      stars: 4,
      score: 4.3,
      reviews: 118,
      label: 'Very Good',
      rate: 108,
      discount: 24,
      badge: 'Smart Deal',
      roomsLeft: 9,
      freeCancel: true,
      breakfast: false,
      room: 'Superior Urban Deluxe',
      img: HOTEL_GALLERY_FALLBACKS[4],
      amenities: ['High-Speed Wi-Fi', 'Airport Express Desk', 'Coffee Lounge', 'In-room Safe'],
    },
  ];

  const templates = lower.includes('cox')
    ? coxTemplates
    : lower.includes('dhaka')
      ? dhakaTemplates
      : lower.includes('guangzhou') || lower.includes('canton')
        ? guangzhouTemplates
        : lower.includes('dubai')
          ? dubaiTemplates
          : genericTemplates;

  return templates.map((t, idx) => {
    const gallerySlice = [
      t.img,
      ...HOTEL_GALLERY_FALLBACKS.slice(idx % HOTEL_GALLERY_FALLBACKS.length),
      ...HOTEL_GALLERY_FALLBACKS,
    ]
      .filter((u, i, arr) => Boolean(u) && arr.indexOf(u) === i)
      .slice(0, 6);

    return {
      id: `ref_htl_${cityLabel.toLowerCase().replace(/[^a-z0-9]/g, '')}_${idx}`,
      name: t.name,
      city: cityLabel,
      country: t.country,
      address: t.address,
      starRating: t.stars,
      reviewScore: t.score,
      reviewCount: t.reviews,
      reviewLabel: t.label,
      pricePerNight: t.rate,
      rackRatePerNight: Math.round(t.rate / (1 - t.discount / 100)),
      discountPercent: t.discount,
      totalBasePrice: Math.round(t.rate * nights * roomsReq),
      nights,
      requestedRooms: roomsReq,
      currency: 'USD',
      freeCancellation: t.freeCancel,
      breakfastIncluded: t.breakfast,
      coupleFriendly: true,
      badgeTag: t.badge,
      roomsRemaining: t.roomsLeft,
      roomType: t.room,
      checkInTime: '02:00 PM',
      checkOutTime: '11:00 AM',
      amenities: t.amenities,
      nearbyLandmarks: t.landmarks ?? [
        `0.4 km from ${cityLabel} Central Business District`,
        `3.2 km from ${cityLabel} Convention & Shopping Hub`,
        `11.5 km from ${cityLabel} International Airport`,
      ],
      policies: [
        'Standard Check-in: 02:00 PM · Check-out: 11:00 AM (local time)',
        'Free cancellation up to 00:01 before check-in day (destination time)',
        'Valid Passport / NID and MTI Hotel Confirmation Voucher required at check-in',
      ],
      imageUrl: t.img,
      galleryImages: gallerySlice,
      provider: 'MTI Hotel Inventory',
      rooms: buildHotelRooms(t.name, t.rate, t.img, {
        breakfastDefault: t.breakfast,
        freeCancelDefault: t.freeCancel,
        primaryRoomName: t.room,
        city: cityLabel,
      }),
    };
  });
}

export const STARTER_PROMOTIONS: Promotion[] = [
  {
    id: 'promo_domb1126',
    code: 'DOMB1126',
    title: '7% Discount on bKash Payment',
    subtitle: 'Up to 7% savings on base fare for all domestic flight bookings via bKash.',
    badgeText: '7% Discount',
    imageUrl: '/src/assets/images/promo_flight_mobile_deal_1796684997999.jpg',
    category: 'flight',
    section: 'hot_deal',
    discountType: 'percent',
    discountValue: 7,
    minSpend: 20,
    maxDiscount: 45,
    validUntil: '31 Dec 2026',
    terms: 'Applicable on domestic flights on Maliha Travels International (MTI) when paying via bKash.',
    active: true,
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'promo_domfly1126',
    code: 'DOMFLY1126',
    title: '6% Discount for Selected Bank Cards',
    subtitle: '6% instant discount for BRAC, City AMEX, Commercial Bank, EBL, MTB & UCB cards.',
    badgeText: '6% Discount',
    imageUrl: '/src/assets/images/hero_aviation_lounge_1796657925060.jpg',
    category: 'flight',
    section: 'hot_deal',
    discountType: 'percent',
    discountValue: 6,
    minSpend: 20,
    maxDiscount: 60,
    validUntil: '31 Dec 2026',
    terms: 'Valid on eligible domestic cards issued in Bangladesh.',
    active: true,
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'promo_flydom1126',
    code: 'FLYDOM1126',
    title: '6% Discount for Mobile Banking',
    subtitle: '6% instant discount for Nagad, Tap, Upay & Rocket flight payments.',
    badgeText: '6% Discount',
    imageUrl: '/src/assets/images/promo_flight_mobile_deal_1796684997999.jpg',
    category: 'flight',
    section: 'hot_deal',
    discountType: 'percent',
    discountValue: 6,
    minSpend: 15,
    maxDiscount: 40,
    validUntil: '31 Dec 2026',
    terms: 'Instant cashback/discount applied at checkout.',
    active: true,
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'promo_intstay1126',
    code: 'INTSTAY1126',
    title: "Up to 68% Off on Domestic & Int'l Hotels",
    subtitle: 'Extra 5% card discount on top of seasonal luxury resort & hotel deals worldwide.',
    badgeText: '68% Discount',
    imageUrl: '/src/assets/images/promo_hotel_resort_deal_1796684998662.jpg',
    category: 'hotel',
    section: 'hot_deal',
    discountType: 'percent',
    discountValue: 5,
    minSpend: 30,
    maxDiscount: 120,
    validUntil: '31 Dec 2026',
    terms: 'Applicable on room rate for any card payment.',
    active: true,
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'promo_staylux26',
    code: 'STAYLUX26',
    title: 'Boutique Suites & Beach Resorts — Flat 12% Off',
    subtitle: 'Instant 12% savings on 5-star suites in Cox’s Bazar, Dhaka, Dubai & Bangkok.',
    badgeText: '12% Hotel Deal',
    imageUrl: '/src/assets/images/promo_boutique_hotel_stay_1796684998788.jpg',
    category: 'hotel',
    section: 'hot_deal',
    discountType: 'percent',
    discountValue: 12,
    minSpend: 40,
    maxDiscount: 95,
    validUntil: '31 Dec 2026',
    terms: 'Valid on prepaid hotel stays with breakfast included.',
    active: true,
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'promo_visa2026',
    code: 'VISA2026',
    title: '3% Discount for All VISA Cards',
    subtitle: 'Use code VISA2026 on domestic and international flights or hotels.',
    badgeText: '3% Discount',
    imageUrl: '/src/assets/images/dest_dubai_hotel_1796657924950.jpg',
    category: 'other',
    section: 'hot_deal',
    discountType: 'percent',
    discountValue: 3,
    minSpend: 20,
    maxDiscount: 50,
    validUntil: '31 Dec 2026',
    terms: 'Valid across VISA debit and credit cards.',
    active: true,
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'promo_tourmt26',
    code: 'TOURMT26',
    title: '10% Discount on Domestic Tours',
    subtitle: 'Save 10% on Cox’s Bazar, Sajek, Bandarban & Sylhet curated tour packages.',
    badgeText: '10% Discount',
    imageUrl: '/src/assets/images/hero_gozayaan_ocean_1796659113329.jpg',
    category: 'tour',
    section: 'hot_deal',
    discountType: 'percent',
    discountValue: 10,
    minSpend: 25,
    maxDiscount: 80,
    validUntil: '31 Dec 2026',
    terms: 'Valid on confirmed group or private tour reservations.',
    active: true,
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'offer_airindia',
    code: 'AIRINDIA22',
    title: 'Air India — Up to 22% Off European Routes',
    subtitle: 'Special partner fare on Dhaka–London, Paris & Frankfurt connections.',
    badgeText: 'Partner Airline',
    imageUrl: '/src/assets/images/promo_europe_airline_offer_1796684998588.jpg',
    category: 'flight',
    section: 'special_offer',
    discountType: 'percent',
    discountValue: 12,
    minSpend: 200,
    maxDiscount: 150,
    validUntil: '30 Sep 2027',
    terms: 'Valid on Economy and Business round-way bookings.',
    active: true,
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'offer_tropical_daisy',
    code: 'DAISYSTAY',
    title: 'Hotel Tropical Daisy, Dhaka — Deal of the Day',
    subtitle: 'Enjoy BDT 3,873 per night without VAT & service charges in Gulshan-2.',
    badgeText: 'Hotel Deal',
    imageUrl: '/src/assets/images/promo_boutique_hotel_stay_1796684998788.jpg',
    category: 'hotel',
    section: 'special_offer',
    discountType: 'flat',
    discountValue: 12,
    minSpend: 30,
    maxDiscount: 12,
    validUntil: '31 Dec 2026',
    terms: 'Subject to room availability.',
    active: true,
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'offer_singapore_air',
    code: 'SQSPECIAL',
    title: 'Singapore Airlines Special Fare Offer',
    subtitle: 'Complimentary Changi transit voucher & preferred seat rates.',
    badgeText: 'Airline Special',
    imageUrl: '/src/assets/images/promo_singapore_transit_offer_1796684998328.jpg',
    category: 'flight',
    section: 'special_offer',
    discountType: 'percent',
    discountValue: 8,
    minSpend: 180,
    maxDiscount: 90,
    validUntil: '31 Dec 2026',
    terms: 'Applies to Singapore, Tokyo, and Sydney routes.',
    active: true,
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'offer_idp_ielts',
    code: 'IDPFLIGHT',
    title: 'MTI x IDP IELTS Student Flight Voucher',
    subtitle: 'Get BDT 6,000 off your international student flight booking.',
    badgeText: 'Student Offer',
    imageUrl: '/src/assets/images/promo_student_travel_offer_1796684998063.jpg',
    category: 'other',
    section: 'special_offer',
    discountType: 'flat',
    discountValue: 50,
    minSpend: 300,
    maxDiscount: 50,
    validUntil: '31 Dec 2026',
    terms: 'Requires valid IELTS registration or university offer letter.',
    secret: false,
    active: true,
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'promo_secret_mtivip15',
    code: 'MTIVIP15',
    title: 'VIP Priority Privilege — 15% Instant Off',
    subtitle: 'Private concierge discount unlocked with exclusive member code MTIVIP15.',
    badgeText: '15% VIP',
    category: 'other',
    section: 'hot_deal',
    discountType: 'percent',
    discountValue: 15,
    minSpend: 35,
    maxDiscount: 150,
    validUntil: '31 Dec 2027',
    terms: 'Exclusive invitation code valid on flights, hotels, and curated tours.',
    secret: true,
    active: true,
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'promo_secret_fly10',
    code: 'FLYSECRET10',
    title: 'Insider Airfare Rebate — 10% Off',
    subtitle: 'Hidden airfare discount for returning flyers.',
    badgeText: '10% Secret',
    category: 'flight',
    section: 'hot_deal',
    discountType: 'percent',
    discountValue: 10,
    minSpend: 30,
    maxDiscount: 90,
    validUntil: '31 Dec 2027',
    terms: 'Applies to domestic and international tickets issued via MTI.',
    secret: true,
    active: true,
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'promo_secret_maliha20',
    code: 'MALIHA20',
    title: 'MTI Executive Flat $20 Rebate',
    subtitle: 'Flat $20 (BDT 2,400) savings on eligible itineraries.',
    badgeText: '$20 VIP Off',
    category: 'other',
    section: 'special_offer',
    discountType: 'flat',
    discountValue: 20,
    minSpend: 80,
    maxDiscount: 20,
    validUntil: '31 Dec 2027',
    terms: 'Valid once per booking above minimum spend.',
    secret: true,
    active: true,
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
];

export const STARTER_PACKAGES: TravelPackage[] = [
  {
    id: 'tour_coxs_honeymoon',
    code: 'CXB-HNY-3D',
    title: "Cox's Bazar Honeymoon Special - 2 Nights with Flights, Candlelight Dinner & Marine Drive",
    category: 'honeymoon',
    origin: 'DAC',
    destination: "Cox's Bazar",
    durationDays: 3,
    basePrice: 207,
    currency: 'USD',
    availableSlots: 24,
    featured: true,
    active: true,
    imageUrl: '/src/assets/images/dest_dubai_hotel_1796657924950.jpg',
    description:
      "Plan your honeymoon in Cox's Bazar with round-way Dhaka flights, 2 nights oceanfront hotel stay, candlelight dinner, and half-day Marine Drive sightseeing.",
    inclusions: 'Dhaka–Cox’s Bazar round-way flight tickets, 2 nights accommodation, Breakfast, Candlelight dinner, Airport shuttle, Half-day Marine Drive sedan',
    exclusions: 'Tips, lunch, personal expenses, extra water sports',
    timingInfo: 'Three Days and Two Nights · 80% refund if cancelled 21+ days prior',
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'tour_sea_paradise_escape',
    code: 'CXB-PAR-3D',
    title: 'Honeymoon Escape at Sea Paradise - Sea View Stay with Flights & Marine Drive Sightseeing',
    category: 'tour_dayout',
    origin: 'DAC',
    destination: "Cox's Bazar",
    durationDays: 3,
    basePrice: 228,
    currency: 'USD',
    availableSlots: 18,
    featured: true,
    active: true,
    imageUrl: '/src/assets/images/dest_london_suite_1796657926337.jpg',
    description:
      'Relax by Inani and Himchori with guaranteed sea-view balcony room, private airport transfers, and guided sunset drive.',
    inclusions: 'Round-trip airfare, Sea-view room, Daily breakfast, Marine Drive guided sightseeing',
    exclusions: 'Lunch, personal shopping, peak blackout surcharges',
    timingInfo: '3 Days · From 2 to 50 people',
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'tour_sajek_valley',
    code: 'SJK-ADV-3D',
    title: 'Sajek - Package Tour (2 Nights and 3 Days) Cloud Valley & Konglak Trek',
    category: 'tour_adventure',
    origin: 'DAC',
    destination: 'Sajek',
    durationDays: 3,
    basePrice: 54,
    currency: 'USD',
    availableSlots: 30,
    featured: true,
    active: true,
    imageUrl: '/src/assets/images/hero_gozayaan_ocean_1796659113329.jpg',
    description:
      'Experience the clouds above Sajek Valley with AC coach transport from Dhaka, Chander Gari jeep transfers, resort cottage stay, and Konglak Hill sunrise walk.',
    inclusions: 'Dhaka–Khagrachari AC transport, Chander Gari 4x4, Resort stay, All meals',
    exclusions: 'Entry tickets, personal tips',
    timingInfo: '2 Nights 3 Days · Weekend & weekday departures',
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'tour_kathmandu_nepal',
    code: 'KTM-INT-7D',
    title: 'Kathmandu, Pokhara & Nagarkot - 6 Nights 7 Days Himalayan Package',
    category: 'tour_attraction',
    origin: 'DAC',
    destination: 'Kathmandu',
    durationDays: 7,
    basePrice: 410,
    currency: 'USD',
    availableSlots: 14,
    featured: true,
    active: true,
    imageUrl: '/src/assets/images/dest_tokyo_skyline_1796657926199.jpg',
    description:
      'Guided Himalayan cultural and mountain sunrise tour across Kathmandu, lakeside Pokhara, and Nagarkot with domestic transfers and 4-star hotels.',
    inclusions: '6 nights 4-star stays, Daily breakfast, Airport transfers, Pokhara & Nagarkot excursions',
    exclusions: 'International airfare, Nepal arrival visa fee, lunches',
    timingInfo: '6 Nights 7 Days · Daily departures',
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'tour_sylhet_sreemangal',
    code: 'ZYL-TEA-2D',
    title: 'Sylhet - Embrace the Sreemangal and Manipuri Lifestyle',
    category: 'tour_dayout',
    origin: 'DAC',
    destination: 'Sylhet',
    durationDays: 2,
    basePrice: 48,
    currency: 'USD',
    availableSlots: 20,
    featured: false,
    active: true,
    imageUrl: '/src/assets/images/hero_aviation_lounge_1796657925060.jpg',
    description:
      'Explore Lawachara Rainforest, emerald tea estates, Madhabpur Lake, and authentic 7-layer tea with eco-resort accommodation.',
    inclusions: 'Eco-resort room, Tea estate guided tour, Transport & breakfast',
    exclusions: 'Personal meals and souvenirs',
    timingInfo: '2 Days 1 Night · Flexible schedule',
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
];

export const STARTER_VISA_COUNTRIES: VisaCountry[] = [
  {
    id: 'visa_my',
    countryCode: 'MY',
    countryName: 'Malaysia',
    visaType: 'Tourist Visa (E-Visa)',
    processingTime: '10 to 12 working days (from the date of submission)',
    processingFee: 46,
    currency: 'USD',
    requirementsSummary:
      'For Job Holders: Valid passport (min 7 months), 2 recent studio white-background photos (35x45mm), 6-month bank statement + solvency certificate (min BDT 80,000), NOC from employer, employee ID card.\nFor Business Owners: Trade license (notarized English), Memorandum/TIN certificate, office pad.\nFor Students: Student ID copy, birth certificate, parent bank solvency.\nFor Other Relations: Marriage certificate / Nikahnama, return air ticket copy.',
    importantNotes:
      'Refrain from booking flight tickets until visa confirmation letter is received.\nMaliha Travels International (MTI) cannot guarantee visa approval as it depends solely on the embassy.\nAll documents must be accurate and passport valid for at least 7 months.',
    active: true,
    updatedBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'visa_th',
    countryCode: 'TH',
    countryName: 'Thailand',
    visaType: 'Tourist Visa (E-Visa)',
    processingTime: '10 to 15 working days (from the date of submission)',
    processingFee: 54,
    currency: 'USD',
    requirementsSummary:
      'For Job Holders: Passport valid 7+ months + old passports, 2 white-background photos (35x45mm), 6-month bank statement (min BDT 80,000/applicant or 160,000 family), NOC from employer, visiting card.\nFor Business Owners: Updated trade license (English notarized), TIN, company bank statement.\nFor Students: Student ID, leave approval, birth certificate.',
    importantNotes:
      'Passport must have at least 2 blank pages.\nVisa processing times vary depending on embassy workload.',
    active: true,
    updatedBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'visa_sg',
    countryCode: 'SG',
    countryName: 'Singapore',
    visaType: 'Tourist E-Visa',
    processingTime: '7 to 10 working days (from the date of submission)',
    processingFee: 44,
    currency: 'USD',
    requirementsSummary:
      'Authorized Singapore LOI / Visa Form 14A, valid passport (7+ months), 2 recent matte white-background studio photos (35x45mm), 6-month bank statement & solvency, NOC or Trade License, confirmed hotel & flight itinerary.',
    importantNotes:
      'All documents must be submitted in physical form in person or via Banani / Motijheel / Chattogram Experience Center.',
    active: true,
    updatedBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'visa_cn',
    countryCode: 'CN',
    countryName: 'China',
    visaType: 'Tourist & Business Visa',
    processingTime: '10 to 15 working days (from the date of submission)',
    processingFee: 104,
    currency: 'USD',
    requirementsSummary:
      'Tiered Tourist Fee: BDT 12,500 (prior China/Singapore/Malaysia/Japan/First World travel, no interview), BDT 13,500 (SAARC/Asian travel history), BDT 15,000 (fresh passport, interview required).\nBusiness Visa: Processing time 10-15 working days, invitation letter (China Govt. approved), trade license & NOC.',
    importantNotes:
      'Applicants with fresh passports are required to attend an in-person embassy fingerprint & interview session.',
    active: true,
    updatedBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'visa_lk',
    countryCode: 'LK',
    countryName: 'Sri Lanka',
    visaType: 'Tourist ETA',
    processingTime: '3 to 5 working days',
    processingFee: 35,
    currency: 'USD',
    requirementsSummary:
      'Scanned passport bio page (6+ months validity), return ticket reservation, hotel confirmation, 1 passport-size photo.',
    importantNotes: 'Fast electronic approval delivered directly to your registered email.',
    active: true,
    updatedBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
];
