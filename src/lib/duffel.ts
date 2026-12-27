import type {
  AirportLocation,
  CabinClassSeatInfo,
  FlightBaggageSummary,
  FlightCabinAmenities,
  FlightFareOption,
  FlightLeg,
  FlightResult,
  FlightRuleCondition,
  FlightSegment,
  FlightTechnicalStop,
  GdsBookingClassAvailability,
  GdsLegClassDetail,
  MultiCityLegInput,
} from './types.ts';
import {
  findAirportByCode,
  resolveAirportTerminalAndRoad,
  resolveFlightSegmentDistance,
} from './iataDirectory.ts';
import {
  buildChannelFaresForFlight,
  deriveGdsChannelMeta,
} from './apihiver.ts';
import { isDuffelAirwaysCarrier } from './businessLogic.ts';
import {
  classifyFlightCarrierPriority,
  resolveAirportCountryCode,
} from './countryFlightPriority.ts';

export const DUFFEL_API_HOST = 'api.duffel.com';
export const DUFFEL_API_BASE = 'https://api.duffel.com';
export const DUFFEL_API_VERSION = 'v2';
export const DUFFEL_OFFER_ID_REGEX = /^off_[A-Za-z0-9]+$/;

export type DuffelCabinClass = 'economy' | 'premium_economy' | 'business' | 'first';

const BD_DOMESTIC_CODES = new Set(['DAC', 'CXB', 'CGP', 'ZYL', 'SPD', 'JSR', 'BZL', 'RJH']);

const CABIN_CODE_META: Record<
  'ECO' | 'PEC' | 'BUS' | 'FST',
  { name: string; duffel: DuffelCabinClass; defaultRbd: string; carryOn: string; multiplier: number }
> = {
  ECO: { name: 'Economy Class', duffel: 'economy', defaultRbd: 'Y', carryOn: '1 Pc × 7kg', multiplier: 1 },
  PEC: { name: 'Premium Economy', duffel: 'premium_economy', defaultRbd: 'W', carryOn: '1 Pc × 8kg', multiplier: 1.48 },
  BUS: { name: 'Business Class', duffel: 'business', defaultRbd: 'J', carryOn: '2 Pcs × 7kg', multiplier: 2.6 },
  FST: { name: 'First Class', duffel: 'first', defaultRbd: 'F', carryOn: '2 Pcs × 10kg', multiplier: 4.1 },
};

export function buildDuffelHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token.trim()}`,
    'Duffel-Version': DUFFEL_API_VERSION,
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
}

export function mapCabinCodeToDuffel(cabinCode: string): DuffelCabinClass {
  const code = (cabinCode || 'ECO').trim().toUpperCase();
  if (code === 'PEC' || code === 'PREMIUM_ECONOMY' || code === 'W') return 'premium_economy';
  if (code === 'BUS' || code === 'BUSINESS' || code === 'J' || code === 'C') return 'business';
  if (code === 'FST' || code === 'FIRST' || code === 'F') return 'first';
  return 'economy';
}

export function mapDuffelCabinToCode(cabin: string | undefined | null): 'ECO' | 'PEC' | 'BUS' | 'FST' {
  const clean = (cabin || '').trim().toLowerCase();
  if (clean === 'premium_economy') return 'PEC';
  if (clean === 'business') return 'BUS';
  if (clean === 'first') return 'FST';
  return 'ECO';
}

/**
 * Parses ISO-8601 duration strings returned by Duffel (e.g. "PT5H17M", "P1DT2H5M", "PT45M")
 * into rounded integer minutes.
 */
export function parseIsoDurationMinutes(raw: string | undefined | null): number {
  if (!raw || typeof raw !== 'string') return 0;
  const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(raw.trim());
  if (!match) return 0;
  const days = Number(match[1] || 0);
  const hours = Number(match[2] || 0);
  const mins = Number(match[3] || 0);
  const secs = Number(match[4] || 0);
  const total = days * 1440 + hours * 60 + mins + Math.round(secs / 60);
  return Number.isFinite(total) && total > 0 ? total : 0;
}

function formatIsoClock(iso: string | undefined | null): string {
  if (!iso || typeof iso !== 'string') return '';
  return iso.trim().replace('T', ' ').slice(0, 16);
}

/**
 * Computes calendar day offset between departure and arrival local timestamps
 * (e.g. "2026-12-20 23:10" -> "2026-12-21 06:15" returns 1).
 */
export function computeArrivalDayOffset(depIso: string | undefined | null, arrIso: string | undefined | null): number {
  if (!depIso || !arrIso) return 0;
  const depDateMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(depIso.trim());
  const arrDateMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(arrIso.trim());
  if (!depDateMatch || !arrDateMatch) return 0;
  const depUtc = Date.UTC(Number(depDateMatch[1]), Number(depDateMatch[2]) - 1, Number(depDateMatch[3]));
  const arrUtc = Date.UTC(Number(arrDateMatch[1]), Number(arrDateMatch[2]) - 1, Number(arrDateMatch[3]));
  const diffDays = Math.round((arrUtc - depUtc) / 86400000);
  if (!Number.isFinite(diffDays) || diffDays <= 0) return 0;
  return Math.min(7, diffDays);
}

/**
 * Formats a Duffel offer `expires_at` ISO timestamp into a concise countdown label.
 */
export function formatOfferExpiryLabel(expiresAtIso: string | undefined | null, nowMs = Date.now()): string | null {
  if (!expiresAtIso || typeof expiresAtIso !== 'string') return null;
  const expMs = Date.parse(expiresAtIso.trim());
  if (Number.isNaN(expMs)) return null;
  const diffMs = expMs - nowMs;
  if (diffMs <= 0) return 'Offer expired';
  const totalMins = Math.max(1, Math.round(diffMs / 60000));
  if (totalMins < 60) return `Expires in ${totalMins}m`;
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hrs < 24) return mins > 0 ? `Expires in ${hrs}h ${mins}m` : `Expires in ${hrs}h`;
  const days = Math.floor(hrs / 24);
  return `Expires in ${days}d`;
}

function safeHttpsUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('https://')) return undefined;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

export interface DuffelOfferRequestInput {
  slices: Array<{
    origin: string;
    destination: string;
    departureDate: string;
  }>;
  adults: number;
  children?: number;
  infants?: number;
  cabinClass: string;
  maxConnections?: number;
}

export interface DuffelOfferRequestPayload {
  data: {
    slices: Array<{
      origin: string;
      destination: string;
      departure_date: string;
    }>;
    passengers: Array<{
      type: 'adult' | 'child' | 'infant_without_seat';
    }>;
    cabin_class: DuffelCabinClass;
    max_connections?: number;
  };
}

export function buildDuffelOfferRequestBody(input: DuffelOfferRequestInput): DuffelOfferRequestPayload {
  const validSlices = input.slices
    .slice(0, 4)
    .map((s) => ({
      origin: s.origin.trim().toUpperCase(),
      destination: s.destination.trim().toUpperCase(),
      departure_date: s.departureDate.trim(),
    }))
    .filter((s) => /^[A-Z]{3}$/.test(s.origin) && /^[A-Z]{3}$/.test(s.destination) && /^\d{4}-\d{2}-\d{2}$/.test(s.departure_date));

  if (validSlices.length === 0) {
    throw new Error('At least one valid flight slice is required.');
  }

  const adults = Math.min(9, Math.max(1, Math.floor(Number(input.adults) || 1)));
  const remainingSeats = Math.max(0, 9 - adults);
  const children = Math.min(remainingSeats, Math.max(0, Math.floor(Number(input.children) || 0)));
  const infants = Math.min(adults, Math.max(0, Math.floor(Number(input.infants) || 0)));

  const passengers: DuffelOfferRequestPayload['data']['passengers'] = [];
  for (let i = 0; i < adults; i++) passengers.push({ type: 'adult' });
  for (let i = 0; i < children; i++) passengers.push({ type: 'child' });
  for (let i = 0; i < infants; i++) passengers.push({ type: 'infant_without_seat' });

  const body: DuffelOfferRequestPayload = {
    data: {
      slices: validSlices,
      passengers,
      cabin_class: mapCabinCodeToDuffel(input.cabinClass),
    },
  };

  if (typeof input.maxConnections === 'number' && Number.isFinite(input.maxConnections) && input.maxConnections >= 0) {
    body.data.max_connections = Math.min(2, Math.floor(input.maxConnections));
  }

  return body;
}

export function parseDuffelErrors(payload: unknown): { code?: string; message: string; type?: string } {
  if (!payload || typeof payload !== 'object') {
    return { message: 'Duffel API returned an unexpected response.' };
  }
  const errors = (payload as { errors?: unknown }).errors;
  if (Array.isArray(errors) && errors.length > 0) {
    const first = errors[0] as Record<string, unknown>;
    const code = typeof first.code === 'string' ? first.code : undefined;
    const type = typeof first.type === 'string' ? first.type : undefined;
    const message =
      (typeof first.message === 'string' && first.message.trim()) ||
      (typeof first.title === 'string' && first.title.trim()) ||
      'Duffel API request failed.';
    return { code, type, message };
  }
  return { message: 'Duffel API request failed.' };
}

/**
 * Normalizes Duffel GET /places/suggestions?query=... responses into AirportLocation[].
 * Duffel returns both `airport` objects and `city` objects containing nested `airports[]`.
 */
export function normalizeDuffelPlaceSuggestions(raw: unknown): AirportLocation[] {
  if (!raw || typeof raw !== 'object') return [];
  const data = (raw as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];

  const seen = new Set<string>();
  const results: AirportLocation[] = [];

  const pushAirport = (item: Record<string, unknown>, fallbackCity?: string) => {
    const code = String(item.iata_code ?? '').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code) || seen.has(code)) return;
    seen.add(code);

    const localMeta = findAirportByCode(code);
    const cityName = String(item.city_name ?? fallbackCity ?? localMeta?.city ?? code).trim();
    const countryCode = String(item.iata_country_code ?? localMeta?.countryCode ?? '').trim().toUpperCase() || undefined;
    const name = String(item.name ?? localMeta?.name ?? `${cityName} Airport`).trim();
    const icao = typeof item.icao_code === 'string' && item.icao_code.trim() ? item.icao_code.trim().toUpperCase() : localMeta?.icao;
    const lat = Number(item.latitude);
    const lon = Number(item.longitude);

    results.push({
      code,
      name,
      city: cityName,
      country: localMeta?.country || countryCode || 'Global',
      countryCode,
      icao,
      type: typeof item.type === 'string' ? item.type : 'airport',
      lat: Number.isFinite(lat) && lat !== 0 ? lat : localMeta?.lat,
      lon: Number.isFinite(lon) && lon !== 0 ? lon : localMeta?.lon,
      scheduledService: true,
      source: 'duffel',
    });
  };

  for (const entry of data) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    if (obj.type === 'city' && Array.isArray(obj.airports) && obj.airports.length > 0) {
      const cityLabel = typeof obj.name === 'string' ? obj.name : typeof obj.city_name === 'string' ? obj.city_name : undefined;
      for (const child of obj.airports) {
        if (child && typeof child === 'object') {
          pushAirport(child as Record<string, unknown>, cityLabel);
        }
      }
    } else {
      pushAirport(obj);
    }
  }

  return results;
}

function summarizeBaggagesFromSegment(
  seg: Record<string, unknown>,
  cabinCode: 'ECO' | 'PEC' | 'BUS' | 'FST',
  isDomestic: boolean,
): FlightBaggageSummary {
  const paxList = Array.isArray(seg.passengers) ? (seg.passengers as Record<string, unknown>[]) : [];
  const firstPax = paxList[0];
  const baggages = Array.isArray(firstPax?.baggages) ? (firstPax.baggages as Record<string, unknown>[]) : [];

  let checkedPieces = 0;
  let carryOnPieces = 0;
  for (const bag of baggages) {
    const qty = Math.max(0, Math.floor(Number(bag?.quantity) || 0));
    const type = String(bag?.type || '').toLowerCase();
    if (type === 'checked') checkedPieces += qty;
    if (type === 'carry_on') carryOnPieces += qty;
  }

  const defaultCarry = CABIN_CODE_META[cabinCode].carryOn;
  const carryOn =
    carryOnPieces > 0
      ? `${carryOnPieces} ${carryOnPieces > 1 ? 'Pcs' : 'Pc'} × ${cabinCode === 'FST' ? 10 : cabinCode === 'PEC' ? 8 : 7}kg`
      : defaultCarry;

  if (checkedPieces > 0) {
    const perPcKg = cabinCode === 'BUS' || cabinCode === 'FST' ? 32 : isDomestic ? 20 : 23;
    const totalKg = checkedPieces * perPcKg;
    return {
      carryOn,
      checked: `${checkedPieces} ${checkedPieces > 1 ? 'Pcs' : 'Pc'} (${totalKg}kg)`,
      checkedPieces,
      checkedWeightKg: totalKg,
      sourceLabel: 'Duffel Live Baggage',
    };
  }

  return {
    carryOn,
    checked: baggages.length > 0 ? 'Hand Baggage Only' : isDomestic ? '20kg (1 Pc)' : '23kg (1 Pc)',
    checkedPieces: baggages.length > 0 ? 0 : 1,
    checkedWeightKg: baggages.length > 0 ? 0 : isDomestic ? 20 : 23,
    sourceLabel: baggages.length > 0 ? 'Duffel Live Baggage' : 'Carrier Standard',
  };
}

function extractCabinAmenities(seg: Record<string, unknown>): FlightCabinAmenities | undefined {
  const paxList = Array.isArray(seg.passengers) ? (seg.passengers as Record<string, unknown>[]) : [];
  const firstPax = paxList[0];
  const cabin = (firstPax?.cabin as Record<string, unknown> | undefined) ?? undefined;
  const rawAmenities = (cabin?.amenities as Record<string, unknown> | undefined) ?? undefined;
  if (!rawAmenities) return undefined;

  const result: FlightCabinAmenities = {};
  const wifi = (rawAmenities.wifi as Record<string, unknown> | undefined) ?? undefined;
  if (wifi && typeof wifi.available === 'boolean') {
    result.wifiAvailable = wifi.available;
    if (typeof wifi.cost === 'string' && wifi.cost.trim()) {
      result.wifiCost = wifi.cost.trim().toLowerCase();
    }
  }
  const power = (rawAmenities.power as Record<string, unknown> | undefined) ?? undefined;
  if (power && typeof power.available === 'boolean') {
    result.powerAvailable = power.available;
  }
  const seat = (rawAmenities.seat as Record<string, unknown> | undefined) ?? undefined;
  if (seat) {
    if (typeof seat.pitch === 'string' && seat.pitch.trim()) result.seatPitch = seat.pitch.trim();
    if (typeof seat.legroom === 'string' && seat.legroom.trim()) result.seatLegroom = seat.legroom.trim();
    if (typeof seat.type === 'string' && seat.type.trim()) result.seatType = seat.type.trim().replace(/_/g, ' ');
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

function extractTechnicalStops(seg: Record<string, unknown>): FlightTechnicalStop[] | undefined {
  const rawStops = Array.isArray(seg.stops) ? (seg.stops as Record<string, unknown>[]) : [];
  if (rawStops.length === 0) return undefined;
  const mapped: FlightTechnicalStop[] = [];
  for (const st of rawStops) {
    const airport = (st.airport as Record<string, unknown> | undefined) ?? {};
    const code = String(airport.iata_code ?? '').trim().toUpperCase();
    if (!code) continue;
    mapped.push({
      airportCode: code,
      airportName: typeof airport.name === 'string' ? airport.name.trim() : undefined,
      city: typeof airport.city_name === 'string' ? airport.city_name.trim() : undefined,
      arrivingAt: typeof st.arriving_at === 'string' ? formatIsoClock(st.arriving_at) : undefined,
      departingAt: typeof st.departing_at === 'string' ? formatIsoClock(st.departing_at) : undefined,
      durationMinutes: parseIsoDurationMinutes(typeof st.duration === 'string' ? st.duration : '') || undefined,
    });
  }
  return mapped.length > 0 ? mapped : undefined;
}

function parseDuffelSegments(
  rawSegments: Record<string, unknown>[],
  fallbackCarrierName: string,
  fallbackCarrierCode: string,
  cabinCode: 'ECO' | 'PEC' | 'BUS' | 'FST',
  isDomestic: boolean,
): {
  segments: FlightSegment[];
  baggage: FlightBaggageSummary;
  fareBasisCode?: string;
  cabinMarketingName?: string;
  amenities?: FlightCabinAmenities;
} {
  const cabinMeta = CABIN_CODE_META[cabinCode];
  const baggage = rawSegments[0]
    ? summarizeBaggagesFromSegment(rawSegments[0], cabinCode, isDomestic)
    : { carryOn: cabinMeta.carryOn, checked: isDomestic ? '20kg (1 Pc)' : '23kg (1 Pc)', checkedPieces: 1, checkedWeightKg: isDomestic ? 20 : 23, sourceLabel: 'Carrier Standard' };

  const firstPax = Array.isArray(rawSegments[0]?.passengers)
    ? ((rawSegments[0].passengers as Record<string, unknown>[])[0] ?? undefined)
    : undefined;
  const fareBasisCode = typeof firstPax?.fare_basis_code === 'string' && firstPax.fare_basis_code.trim()
    ? firstPax.fare_basis_code.trim().toUpperCase()
    : undefined;
  const cabinMarketingName = typeof firstPax?.cabin_class_marketing_name === 'string' && firstPax.cabin_class_marketing_name.trim()
    ? firstPax.cabin_class_marketing_name.trim()
    : cabinMeta.name;

  const mapped: FlightSegment[] = rawSegments.map((seg, idx) => {
    const mkt = (seg.marketing_carrier as Record<string, unknown> | undefined) ?? {};
    const segCode = String(mkt.iata_code ?? fallbackCarrierCode).trim().slice(0, 3).toUpperCase();
    const segAirline = String(mkt.name ?? fallbackCarrierName).trim();
    const rawNum = String(seg.marketing_carrier_flight_number ?? '').trim();
    const flightNumber = rawNum
      ? (/^(?:[A-Z]{2,3}-?\d+|[A-Z0-9]{2}-\d+|\d[A-Z]-?\d+|[A-Z]\d-?\d+)$/i.test(rawNum)
          ? rawNum.toUpperCase()
          : `${segCode}-${rawNum}`)
      : `${segCode}-${100 + idx}`;

    const origObj = (seg.origin as Record<string, unknown> | undefined) ?? {};
    const destObj = (seg.destination as Record<string, unknown> | undefined) ?? {};
    const origCode = String(origObj.iata_code ?? '').trim().toUpperCase();
    const destCode = String(destObj.iata_code ?? '').trim().toUpperCase();
    const origMeta = findAirportByCode(origCode);
    const destMeta = findAirportByCode(destCode);
    const segDomestic = BD_DOMESTIC_CODES.has(origCode) && BD_DOMESTIC_CODES.has(destCode);

    const origTerm = resolveAirportTerminalAndRoad({
      airportCode: origCode,
      airlineCode: segCode,
      isDomestic: segDomestic,
      liveTerminal: typeof seg.origin_terminal === 'string' && seg.origin_terminal.trim() ? seg.origin_terminal.trim() : undefined,
      isTransitStop: idx > 0,
    });
    const destTerm = resolveAirportTerminalAndRoad({
      airportCode: destCode,
      airlineCode: segCode,
      isDomestic: segDomestic,
      liveTerminal: typeof seg.destination_terminal === 'string' && seg.destination_terminal.trim() ? seg.destination_terminal.trim() : undefined,
      isTransitStop: idx < rawSegments.length - 1,
    });

    const depIso = String(seg.departing_at ?? '');
    const arrIso = String(seg.arriving_at ?? '');
    const parsedDur = parseIsoDurationMinutes(typeof seg.duration === 'string' ? seg.duration : '');
    const durationMinutes = parsedDur > 0 ? parsedDur : 120;

    const origLat = Number(origObj.latitude);
    const origLon = Number(origObj.longitude);
    const destLat = Number(destObj.latitude);
    const destLon = Number(destObj.longitude);
    const liveDistKm = Number(seg.distance);

    const dist = resolveFlightSegmentDistance({
      origin: origCode,
      destination: destCode,
      durationMinutes,
      liveDistanceKm: Number.isFinite(liveDistKm) && liveDistKm > 0 ? liveDistKm : undefined,
      originCoords: Number.isFinite(origLat) && Number.isFinite(origLon) ? { lat: origLat, lon: origLon } : undefined,
      destCoords: Number.isFinite(destLat) && Number.isFinite(destLon) ? { lat: destLat, lon: destLon } : undefined,
    });

    const segPax = Array.isArray(seg.passengers) ? ((seg.passengers as Record<string, unknown>[])[0] ?? undefined) : undefined;
    const segFareBasis = typeof segPax?.fare_basis_code === 'string' && segPax.fare_basis_code.trim()
      ? segPax.fare_basis_code.trim().toUpperCase()
      : undefined;
    const segRbd = segFareBasis ? segFareBasis[0] : cabinMeta.defaultRbd;
    const aircraftObj = (seg.aircraft as Record<string, unknown> | undefined) ?? undefined;
    const aircraftName = typeof aircraftObj?.name === 'string' && aircraftObj.name.trim()
      ? aircraftObj.name.trim()
      : 'Commercial Jet';

    const segBaggage = summarizeBaggagesFromSegment(seg, cabinCode, segDomestic);
    const segAmenities = extractCabinAmenities(seg);
    const techStops = extractTechnicalStops(seg);

    const op = (seg.operating_carrier as Record<string, unknown> | undefined) ?? undefined;
    const opCodeRaw = typeof op?.iata_code === 'string' ? op.iata_code.trim().slice(0, 3).toUpperCase() : '';
    const opNameRaw = typeof op?.name === 'string' ? op.name.trim() : '';
    const opNumRaw = typeof seg.operating_carrier_flight_number === 'string' ? seg.operating_carrier_flight_number.trim() : '';
    const isOperatedByDifferent =
      Boolean(opNameRaw && opNameRaw.toLowerCase() !== segAirline.toLowerCase()) ||
      Boolean(opCodeRaw && opCodeRaw !== segCode);
    const opFlightNumber = opNumRaw && opCodeRaw
      ? (/^(?:[A-Z]{2,3}-?\d+|[A-Z0-9]{2}-\d+|\d[A-Z]-?\d+|[A-Z]\d-?\d+)$/i.test(opNumRaw)
          ? opNumRaw.toUpperCase()
          : `${opCodeRaw}-${opNumRaw}`)
      : undefined;

    return {
      flightNumber,
      airline: segAirline,
      airlineCode: segCode,
      aircraft: aircraftName,
      cabinClass: typeof segPax?.cabin_class_marketing_name === 'string' && segPax.cabin_class_marketing_name.trim()
        ? segPax.cabin_class_marketing_name.trim()
        : cabinMeta.name,
      bookingCode: segRbd,
      origin: origCode,
      originCity: String(origObj.city_name ?? origMeta?.city ?? origCode),
      originAirport: String(origObj.name ?? origMeta?.name ?? `${origCode} Airport`),
      originTerminal: origTerm.terminal,
      originTerminalRoad: origTerm.road,
      destination: destCode,
      destinationCity: String(destObj.city_name ?? destMeta?.city ?? destCode),
      destinationAirport: String(destObj.name ?? destMeta?.name ?? `${destCode} Airport`),
      destinationTerminal: destTerm.terminal,
      destinationTerminalRoad: destTerm.road,
      departureTime: formatIsoClock(depIso),
      arrivalTime: formatIsoClock(arrIso),
      durationMinutes,
      distanceKm: dist.distanceKm,
      distanceMiles: dist.distanceMiles,
      baggageCarryOn: segBaggage.carryOn,
      baggageChecked: segBaggage.checked,
      seatsLeft: 9,
      operatingCarrierName: isOperatedByDifferent ? (opNameRaw || opCodeRaw) : undefined,
      operatingCarrierCode: isOperatedByDifferent ? opCodeRaw : undefined,
      operatingFlightNumber: isOperatedByDifferent ? opFlightNumber : undefined,
      technicalStops: techStops,
      amenities: segAmenities,
      arrivalDayOffset: computeArrivalDayOffset(depIso, arrIso),
    };
  });

  // Compute layover minutes between consecutive segments using exact ISO timestamps
  for (let i = 0; i < mapped.length - 1; i++) {
    const cur = mapped[i];
    const next = mapped[i + 1];
    const curArrMs = Date.parse(String(rawSegments[i]?.arriving_at ?? ''));
    const nextDepMs = Date.parse(String(rawSegments[i + 1]?.departing_at ?? ''));
    const diffMins =
      !Number.isNaN(curArrMs) && !Number.isNaN(nextDepMs) && nextDepMs > curArrMs
        ? Math.round((nextDepMs - curArrMs) / 60000)
        : 0;
    const layoverMins = diffMins > 0 && diffMins < 2880 ? diffMins : 90;
    cur.layoverMinutesAfter = layoverMins;
    cur.layoverAirportCode = cur.destination;
    cur.layoverAirportName = cur.destinationAirport;
    cur.layoverCity = cur.destinationCity;
    cur.nextFlightNumber = next.flightNumber;
    cur.nextDepartureTime = next.departureTime;
  }

  return {
    segments: mapped,
    baggage,
    fareBasisCode,
    cabinMarketingName,
    amenities: mapped.find((s) => s.amenities)?.amenities,
  };
}

function buildTransitSummaryText(segments: FlightSegment[]): string {
  if (segments.length <= 1) return 'Direct Non-Stop';
  const stops = segments.slice(0, -1).map((seg) => {
    const mins = seg.layoverMinutesAfter ?? 0;
    const hrs = Math.floor(mins / 60);
    const rem = mins % 60;
    const dur = mins > 0 ? `${hrs}h ${String(rem).padStart(2, '0')}m` : '';
    return dur ? `${seg.destination} (${dur})` : seg.destination;
  });
  return `${stops.length} Stop${stops.length > 1 ? 's' : ''} via ${stops.join(', ')}`;
}

function buildRouteTerminalCorridor(segments: FlightSegment[]): string {
  const stops: string[] = [];
  segments.forEach((seg, idx) => {
    if (idx === 0) stops.push(`${seg.origin}${seg.originTerminal ? ` (${seg.originTerminal})` : ''}`);
    stops.push(`${seg.destination}${seg.destinationTerminal ? ` (${seg.destinationTerminal})` : ''}`);
  });
  return stops.join(' -> ');
}

function formatPenaltyNote(
  label: string,
  cond: Record<string, unknown> | null | undefined,
  fallbackCurrency: string,
): FlightRuleCondition {
  if (!cond || typeof cond !== 'object') {
    return { allowed: false, note: `${label}: See airline fare rules` };
  }
  if (!cond.allowed) {
    return { allowed: false, note: `${label}: Not permitted` };
  }
  const amount = Number(cond.penalty_amount);
  const currency = typeof cond.penalty_currency === 'string' && cond.penalty_currency.trim()
    ? cond.penalty_currency.trim().toUpperCase()
    : fallbackCurrency;
  if (Number.isFinite(amount) && amount > 0) {
    return {
      allowed: true,
      penaltyAmount: Math.round(amount * 100) / 100,
      penaltyCurrency: currency,
      note: `${label}: ${currency} ${amount.toFixed(amount % 1 === 0 ? 0 : 2)} fee`,
    };
  }
  return { allowed: true, penaltyAmount: 0, penaltyCurrency: currency, note: `${label}: Free before departure` };
}

function buildDuffelSeatBreakdown(params: {
  cabinCode: 'ECO' | 'PEC' | 'BUS' | 'FST';
  perTravelerTotal: number;
  baggage: FlightBaggageSummary;
}): CabinClassSeatInfo[] {
  const baseEco = Math.max(25, params.perTravelerTotal / CABIN_CODE_META[params.cabinCode].multiplier);
  return (['ECO', 'PEC', 'BUS', 'FST'] as const).map((code) => {
    const meta = CABIN_CODE_META[code];
    const isSearched = code === params.cabinCode;
    return {
      cabinCode: code,
      cabinName: meta.name,
      bookingClass: meta.defaultRbd,
      availableSeats: 9,
      pricePerAdult: isSearched
        ? Math.round(params.perTravelerTotal * 100) / 100
        : Math.round(baseEco * meta.multiplier * 100) / 100,
      checkedBaggage: isSearched ? params.baggage.checked : code === 'BUS' || code === 'FST' ? '2 Pcs (64kg)' : '1 Pc (23kg)',
      carryOn: isSearched ? params.baggage.carryOn : meta.carryOn,
    };
  });
}

function buildDuffelGdsClasses(params: {
  airlineCode: string;
  cabinCode: 'ECO' | 'PEC' | 'BUS' | 'FST';
  rbd: string;
  fareBasis: string;
  baseFare: number;
  taxFare: number;
  totalPrice: number;
  refundable: boolean;
  changeable: boolean;
  policyNote: string;
  baggage: FlightBaggageSummary;
  legsMeta: Array<{
    legIndex: number;
    legLabel: string;
    route: string;
    flightNumber: string;
    airline: string;
    airlineCode: string;
    weightShare: number;
    checkedBaggage: string;
    carryOn: string;
  }>;
  fareBrandName?: string;
}): GdsBookingClassAvailability[] {
  const meta = CABIN_CODE_META[params.cabinCode];
  const totalWeight = params.legsMeta.reduce((sum, l) => sum + Math.max(0.05, l.weightShare), 0) || 1;
  let running = 0;
  const legBreakdown: GdsLegClassDetail[] = params.legsMeta.map((lm, idx) => {
    const isLast = idx === params.legsMeta.length - 1;
    const legPrice = isLast
      ? Math.max(1, Math.round((params.totalPrice - running) * 100) / 100)
      : Math.round(params.totalPrice * (Math.max(0.05, lm.weightShare) / totalWeight) * 100) / 100;
    running += legPrice;
    return {
      legIndex: lm.legIndex,
      legLabel: lm.legLabel,
      route: lm.route,
      flightNumber: lm.flightNumber,
      airline: lm.airline,
      airlineCode: lm.airlineCode,
      rbd: params.rbd,
      cabinCode: params.cabinCode,
      cabinName: params.fareBrandName ? `${meta.name} (${params.fareBrandName})` : meta.name,
      fareBasis: params.fareBasis,
      seatsAvailable: 9,
      checkedBaggage: lm.checkedBaggage,
      carryOn: lm.carryOn,
      legTotalPrice: legPrice,
    };
  });

  return [
    {
      rbd: params.rbd,
      cabinCode: params.cabinCode,
      cabinName: params.fareBrandName ? `${meta.name} (${params.fareBrandName})` : meta.name,
      fareBasis: params.fareBasis,
      seatsAvailable: 9,
      seatStatusText: '9+ Seats',
      baseFare: params.baseFare,
      taxFare: params.taxFare,
      totalPrice: params.totalPrice,
      checkedBaggage: params.baggage.checked,
      carryOn: params.baggage.carryOn,
      refundable: params.refundable,
      changeable: params.changeable,
      refundPolicyNote: params.policyNote,
      isSearchedCabin: true,
      source: 'Duffel API v2',
      legBreakdown,
    },
  ];
}

function toFlightLegFromSlice(params: {
  slice: Record<string, unknown>;
  legIndex: number;
  legLabel: string;
  fallbackCarrierName: string;
  fallbackCarrierCode: string;
  cabinCode: 'ECO' | 'PEC' | 'BUS' | 'FST';
  isDomestic: boolean;
  legFare?: number;
}): FlightLeg | null {
  const rawSegs = Array.isArray(params.slice.segments) ? (params.slice.segments as Record<string, unknown>[]) : [];
  if (rawSegs.length === 0) return null;

  const parsed = parseDuffelSegments(
    rawSegs,
    params.fallbackCarrierName,
    params.fallbackCarrierCode,
    params.cabinCode,
    params.isDomestic,
  );
  const firstSeg = parsed.segments[0];
  const lastSeg = parsed.segments[parsed.segments.length - 1];
  const sliceDur = parseIsoDurationMinutes(typeof params.slice.duration === 'string' ? params.slice.duration : '');
  const segDurSum = parsed.segments.reduce((s, seg) => s + seg.durationMinutes, 0);
  const durationMinutes = sliceDur > 0 ? sliceDur : segDurSum > 0 ? segDurSum : 120;
  const distanceKm = parsed.segments.reduce((s, seg) => s + (seg.distanceKm || 0), 0);
  const distanceMiles = distanceKm > 0 ? Math.max(1, Math.round(distanceKm * 0.621371)) : 0;

  const fareBrandName = typeof params.slice.fare_brand_name === 'string' && params.slice.fare_brand_name.trim()
    ? params.slice.fare_brand_name.trim()
    : undefined;
  const legDayOffset = computeArrivalDayOffset(firstSeg.departureTime, lastSeg.arrivalTime);
  const sliceConds = (params.slice.conditions as Record<string, unknown> | undefined) ?? undefined;
  const sliceRefund = sliceConds?.refund_before_departure
    ? formatPenaltyNote('Refund', sliceConds.refund_before_departure as Record<string, unknown>, 'USD')
    : undefined;
  const sliceChange = sliceConds?.change_before_departure
    ? formatPenaltyNote('Change', sliceConds.change_before_departure as Record<string, unknown>, 'USD')
    : undefined;

  return {
    legIndex: params.legIndex,
    legLabel: params.legLabel,
    airline: firstSeg.airline,
    airlineCode: firstSeg.airlineCode,
    flightNumber: firstSeg.flightNumber,
    aircraft: firstSeg.aircraft,
    origin: firstSeg.origin,
    originCity: firstSeg.originCity,
    originAirport: firstSeg.originAirport,
    originTerminal: firstSeg.originTerminal,
    originTerminalRoad: firstSeg.originTerminalRoad,
    destination: lastSeg.destination,
    destinationCity: lastSeg.destinationCity,
    destinationAirport: lastSeg.destinationAirport,
    destinationTerminal: lastSeg.destinationTerminal,
    destinationTerminalRoad: lastSeg.destinationTerminalRoad,
    routeCorridor: buildRouteTerminalCorridor(parsed.segments),
    departureTime: firstSeg.departureTime,
    arrivalTime: lastSeg.arrivalTime,
    durationMinutes,
    distanceKm,
    distanceMiles,
    stops: Math.max(0, parsed.segments.length - 1),
    bookingCode: firstSeg.bookingCode,
    cabinName: parsed.cabinMarketingName || CABIN_CODE_META[params.cabinCode].name,
    fareBasis: parsed.fareBasisCode,
    availableSeats: 9,
    checkedBaggage: parsed.baggage.checked,
    carryOn: parsed.baggage.carryOn,
    legFare: params.legFare,
    transitSummary: buildTransitSummaryText(parsed.segments),
    segments: parsed.segments,
    arrivalDayOffset: legDayOffset,
    fareBrandName,
    refundCondition: sliceRefund,
    changeCondition: sliceChange,
  };
}

export interface NormalizeDuffelOffersParams {
  origin?: string;
  destination?: string;
  departureDate?: string;
  returnDate?: string;
  tripType: 'oneway' | 'roundway' | 'multicity';
  cabinClass: string;
  /** Number of paying travelers (adults + children) used to convert Duffel aggregate totals into per-traveler FlightResult.basePrice */
  travelersCount: number;
  multiLegs?: MultiCityLegInput[];
  maxResults?: number;
}

export interface NormalizeDuffelOffersResult {
  offerRequestId?: string;
  liveMode: boolean;
  totalOffersReceived: number;
  flights: FlightResult[];
}

export function normalizeDuffelOffers(
  raw: unknown,
  params: NormalizeDuffelOffersParams,
): NormalizeDuffelOffersResult {
  if (!raw || typeof raw !== 'object') {
    return { liveMode: false, totalOffersReceived: 0, flights: [] };
  }
  const root = raw as Record<string, unknown>;
  const data = (root.data ?? root) as Record<string, unknown>;
  const offers = Array.isArray(data.offers)
    ? (data.offers as Record<string, unknown>[])
    : Array.isArray(root.offers)
      ? (root.offers as Record<string, unknown>[])
      : [];

  const offerRequestId = typeof data.id === 'string' && data.id.startsWith('orq_') ? data.id : undefined;
  const liveMode = Boolean(data.live_mode);

  if (offers.length === 0) {
    return { offerRequestId, liveMode, totalOffersReceived: 0, flights: [] };
  }

  const travelers = Math.max(1, Math.floor(Number(params.travelersCount) || 1));
  const cabinCode = mapDuffelCabinToCode(mapCabinCodeToDuffel(params.cabinClass));
  const cabinMeta = CABIN_CODE_META[cabinCode];
  const maxResults = Math.min(120, Math.max(10, params.maxResults ?? 90));

  // Sort all offers by ascending total_amount first so deduplication preserves cheapest offer per flight signature
  const sortedOffers = [...offers]
    .filter((o) => o && typeof o === 'object')
    .sort((a, b) => Number(a.total_amount || 0) - Number(b.total_amount || 0));

  const itineraryBuckets = new Map<
    string,
    {
      best: FlightResult;
      fareOptions: FlightFareOption[];
      seenFareKeys: Set<string>;
    }
  >();

  for (const offer of sortedOffers) {
    const offerId = typeof offer.id === 'string' ? offer.id : '';
    const slices = Array.isArray(offer.slices) ? (offer.slices as Record<string, unknown>[]) : [];
    if (slices.length === 0) continue;

    const aggregateTotal = Number(offer.total_amount ?? 0);
    if (!Number.isFinite(aggregateTotal) || aggregateTotal <= 0) continue;

    const aggregateBase = Number(offer.base_amount ?? 0);
    const aggregateTax = Number(offer.tax_amount ?? 0);
    const currency = String(offer.total_currency ?? 'USD').trim().toUpperCase() || 'USD';

    const perTravelerTotal = Math.round((aggregateTotal / travelers) * 100) / 100;
    const perTravelerTax =
      Number.isFinite(aggregateTax) && aggregateTax >= 0
        ? Math.round((aggregateTax / travelers) * 100) / 100
        : Math.round(perTravelerTotal * 0.22 * 100) / 100;
    const perTravelerBase =
      Number.isFinite(aggregateBase) && aggregateBase > 0
        ? Math.round((aggregateBase / travelers) * 100) / 100
        : Math.max(0, Math.round((perTravelerTotal - perTravelerTax) * 100) / 100);

    const owner = (offer.owner as Record<string, unknown> | undefined) ?? {};
    const ownerName = String(owner.name ?? 'Airline Carrier').trim();
    const ownerCode = String(owner.iata_code ?? 'XX').trim().slice(0, 3).toUpperCase();
    const airlineLogoUrl = safeHttpsUrl(owner.logo_symbol_url);

    // Exclude sandbox/test carrier "Duffel Airways" (ZZ) from all flight search results
    if (isDuffelAirwaysCarrier(ownerCode, ownerName)) {
      continue;
    }
    const containsDuffelAirwaysSegment = slices.some((sl) => {
      const segs = Array.isArray(sl.segments) ? (sl.segments as Record<string, unknown>[]) : [];
      return segs.some((sg) => {
        const mkt = (sg.marketing_carrier as Record<string, unknown> | undefined) ?? {};
        const op = (sg.operating_carrier as Record<string, unknown> | undefined) ?? {};
        return (
          isDuffelAirwaysCarrier(String(mkt.iata_code ?? ''), String(mkt.name ?? '')) ||
          isDuffelAirwaysCarrier(String(op.iata_code ?? ''), String(op.name ?? ''))
        );
      });
    });
    if (containsDuffelAirwaysSegment) {
      continue;
    }

    const firstSlice = slices[0];
    const firstRawSegs = Array.isArray(firstSlice.segments) ? (firstSlice.segments as Record<string, unknown>[]) : [];
    if (firstRawSegs.length === 0) continue;

    const firstSegOrigCode = String(((firstRawSegs[0].origin as Record<string, unknown> | undefined)?.iata_code) ?? params.origin ?? '').toUpperCase();
    const firstSegDestCode = String(((firstRawSegs[firstRawSegs.length - 1].destination as Record<string, unknown> | undefined)?.iata_code) ?? params.destination ?? '').toUpperCase();
    // Strictly enforce requested cabin class when Duffel reports cabin_class on segment passengers
    const reportedCabinRaw = (() => {
      for (const sl of slices) {
        const segs = Array.isArray(sl.segments) ? (sl.segments as Record<string, unknown>[]) : [];
        for (const sg of segs) {
          const paxList = Array.isArray(sg.passengers) ? (sg.passengers as Record<string, unknown>[]) : [];
          const pax0 = paxList[0];
          if (pax0 && typeof pax0.cabin_class === 'string' && pax0.cabin_class.trim()) {
            return pax0.cabin_class.trim().toLowerCase();
          }
        }
      }
      return '';
    })();
    if (reportedCabinRaw && mapDuffelCabinToCode(reportedCabinRaw) !== cabinCode) {
      continue;
    }

    const isAllDomestic = slices.every((sl) => {
      const segs = Array.isArray(sl.segments) ? (sl.segments as Record<string, unknown>[]) : [];
      if (segs.length === 0) return false;
      return segs.every((sg) => {
        const origObj = (sg.origin as Record<string, unknown> | undefined) ?? {};
        const destObj = (sg.destination as Record<string, unknown> | undefined) ?? {};
        const o = String(origObj.iata_code ?? '').toUpperCase();
        const d = String(destObj.iata_code ?? '').toUpperCase();
        if (BD_DOMESTIC_CODES.has(o) && BD_DOMESTIC_CODES.has(d)) return true;
        const oCc = resolveAirportCountryCode(o, typeof origObj.iata_country_code === 'string' ? origObj.iata_country_code : undefined);
        const dCc = resolveAirportCountryCode(d, typeof destObj.iata_country_code === 'string' ? destObj.iata_country_code : undefined);
        return Boolean(oCc && dCc && oCc === dCc);
      });
    });

    const firstRawOrigObj = (firstRawSegs[0].origin as Record<string, unknown> | undefined) ?? {};
    const lastRawDestObj = (firstRawSegs[firstRawSegs.length - 1].destination as Record<string, unknown> | undefined) ?? {};
    const offerOriginCountryCode = resolveAirportCountryCode(
      String(firstRawOrigObj.iata_code ?? params.origin ?? '').toUpperCase(),
      typeof firstRawOrigObj.iata_country_code === 'string' ? firstRawOrigObj.iata_country_code : undefined,
    );
    const offerDestCountryCode = resolveAirportCountryCode(
      firstSegDestCode,
      typeof lastRawDestObj.iata_country_code === 'string' ? lastRawDestObj.iata_country_code : undefined,
    );

    const parsedOut = parseDuffelSegments(firstRawSegs, ownerName, ownerCode, cabinCode, isAllDomestic);
    const outFirstSeg = parsedOut.segments[0];
    const outLastSeg = parsedOut.segments[parsedOut.segments.length - 1];
    const outSliceDur = parseIsoDurationMinutes(typeof firstSlice.duration === 'string' ? firstSlice.duration : '');
    const outSegDurSum = parsedOut.segments.reduce((sum, s) => sum + s.durationMinutes, 0);
    const outDurationMinutes = outSliceDur > 0 ? outSliceDur : outSegDurSum > 0 ? outSegDurSum : 120;
    const outDistanceKm = parsedOut.segments.reduce((sum, s) => sum + (s.distanceKm || 0), 0);
    const outDistanceMiles = outDistanceKm > 0 ? Math.max(1, Math.round(outDistanceKm * 0.621371)) : 0;

    const conditions = (offer.conditions as Record<string, unknown> | undefined) ?? {};
    const refundRule = formatPenaltyNote(
      'Refund',
      conditions.refund_before_departure as Record<string, unknown> | null | undefined,
      currency,
    );
    const changeRule = formatPenaltyNote(
      'Change',
      conditions.change_before_departure as Record<string, unknown> | null | undefined,
      currency,
    );
    const policyNote = `${refundRule.note} · ${changeRule.note}`;

    const fareBrandName = typeof firstSlice.fare_brand_name === 'string' && firstSlice.fare_brand_name.trim()
      ? firstSlice.fare_brand_name.trim()
      : undefined;
    const effectiveRbd = outFirstSeg.bookingCode || cabinMeta.defaultRbd;
    const effectiveFareBasis = parsedOut.fareBasisCode || `${effectiveRbd}${params.tripType === 'roundway' ? 'RT' : params.tripType === 'multicity' ? 'MC' : 'OW'}${ownerCode}`;
    const emissionsNum = Number(offer.total_emissions_kg);
    const offerEmissionsKg = Number.isFinite(emissionsNum) && emissionsNum > 0 ? Math.round(emissionsNum) : undefined;
    const offerExpiresAt = typeof offer.expires_at === 'string' && offer.expires_at.trim() ? offer.expires_at.trim() : undefined;
    const conditionsOfCarriageUrl = safeHttpsUrl(owner.conditions_of_carriage_url);

    const tierOption: FlightFareOption = {
      id: offerId || `duffel_fare_${Math.random().toString(36).slice(2, 8)}`,
      tierName: fareBrandName || parsedOut.cabinMarketingName || cabinMeta.name,
      channelKey: 'ndc',
      channelLabel: 'Duffel API v2',
      rbd: effectiveRbd,
      cabinCode,
      cabinMarketingName: parsedOut.cabinMarketingName || cabinMeta.name,
      fareBasis: effectiveFareBasis,
      seatsAvailable: 9,
      baseFare: perTravelerBase,
      taxFare: perTravelerTax,
      totalPrice: perTravelerTotal,
      carryOn: parsedOut.baggage.carryOn,
      checkedBaggage: parsedOut.baggage.checked,
      refundable: refundRule.allowed,
      changeable: changeRule.allowed,
      refundPolicyNote: policyNote,
      refundCondition: refundRule,
      changeCondition: changeRule,
      offerExpiresAt,
      emissionsKg: offerEmissionsKg,
      conditionsOfCarriageUrl,
      amenities: parsedOut.amenities,
    };

    // Build itinerary signature from exact flight numbers & departure times across all slices
    const signature = slices
      .map((sl) => {
        const segs = Array.isArray(sl.segments) ? (sl.segments as Record<string, unknown>[]) : [];
        return segs
          .map((sg) => {
            const m = (sg.marketing_carrier as Record<string, unknown> | undefined) ?? {};
            return `${String(m.iata_code ?? '')}${String(sg.marketing_carrier_flight_number ?? '')}@${String(sg.departing_at ?? '').slice(0, 16)}`;
          })
          .join('+');
      })
      .join('|');

    const existingBucket = itineraryBuckets.get(signature);
    if (existingBucket) {
      const fareKey = `${tierOption.tierName}|${tierOption.totalPrice}|${tierOption.checkedBaggage}|${refundRule.allowed}|${changeRule.allowed}`;
      if (!existingBucket.seenFareKeys.has(fareKey) && existingBucket.fareOptions.length < 6) {
        existingBucket.seenFareKeys.add(fareKey);
        existingBucket.fareOptions.push(tierOption);
      }
      continue;
    }

    if (itineraryBuckets.size >= maxResults) {
      continue;
    }

    const isMultiCity = params.tripType === 'multicity' && slices.length >= 2;
    const isRoundWay = !isMultiCity && (params.tripType === 'roundway' || slices.length === 2);

    let returnLeg: FlightLeg | undefined;
    let multiLegs: FlightLeg[] | undefined;

    if (isMultiCity) {
      const legsMapped = slices
        .map((sl, idx) =>
          toFlightLegFromSlice({
            slice: sl,
            legIndex: idx + 1,
            legLabel: `Leg ${idx + 1}`,
            fallbackCarrierName: ownerName,
            fallbackCarrierCode: ownerCode,
            cabinCode,
            isDomestic: isAllDomestic,
          }),
        )
        .filter((l): l is FlightLeg => Boolean(l));
      if (legsMapped.length >= 2) {
        multiLegs = legsMapped;
      }
    } else if (isRoundWay && slices[1]) {
      const retLeg = toFlightLegFromSlice({
        slice: slices[1],
        legIndex: 2,
        legLabel: 'Return',
        fallbackCarrierName: ownerName,
        fallbackCarrierCode: ownerCode,
        cabinCode,
        isDomestic: isAllDomestic,
        legFare: Math.round(perTravelerTotal * 0.48 * 100) / 100,
      });
      if (retLeg) {
        returnLeg = retLeg;
      }
    }

    const legsMeta = multiLegs
      ? multiLegs.map((l) => ({
          legIndex: l.legIndex ?? 1,
          legLabel: l.legLabel ?? 'Leg',
          route: `${l.origin} → ${l.destination}`,
          flightNumber: l.flightNumber,
          airline: l.airline,
          airlineCode: l.airlineCode,
          weightShare: 1 / multiLegs!.length,
          checkedBaggage: l.checkedBaggage || parsedOut.baggage.checked,
          carryOn: l.carryOn || parsedOut.baggage.carryOn,
        }))
      : returnLeg
        ? [
            {
              legIndex: 1,
              legLabel: 'Outbound',
              route: `${outFirstSeg.origin} → ${outLastSeg.destination}`,
              flightNumber: outFirstSeg.flightNumber,
              airline: outFirstSeg.airline,
              airlineCode: outFirstSeg.airlineCode,
              weightShare: 0.52,
              checkedBaggage: parsedOut.baggage.checked,
              carryOn: parsedOut.baggage.carryOn,
            },
            {
              legIndex: 2,
              legLabel: 'Return',
              route: `${returnLeg.origin} → ${returnLeg.destination}`,
              flightNumber: returnLeg.flightNumber,
              airline: returnLeg.airline,
              airlineCode: returnLeg.airlineCode,
              weightShare: 0.48,
              checkedBaggage: returnLeg.checkedBaggage || parsedOut.baggage.checked,
              carryOn: returnLeg.carryOn || parsedOut.baggage.carryOn,
            },
          ]
        : [
            {
              legIndex: 1,
              legLabel: 'Outbound',
              route: `${outFirstSeg.origin} → ${outLastSeg.destination}`,
              flightNumber: outFirstSeg.flightNumber,
              airline: outFirstSeg.airline,
              airlineCode: outFirstSeg.airlineCode,
              weightShare: 1,
              checkedBaggage: parsedOut.baggage.checked,
              carryOn: parsedOut.baggage.carryOn,
            },
          ];

    const gdsClasses = buildDuffelGdsClasses({
      airlineCode: ownerCode,
      cabinCode,
      rbd: effectiveRbd,
      fareBasis: effectiveFareBasis,
      baseFare: perTravelerBase,
      taxFare: perTravelerTax,
      totalPrice: perTravelerTotal,
      refundable: refundRule.allowed,
      changeable: changeRule.allowed,
      policyNote,
      baggage: parsedOut.baggage,
      legsMeta,
      fareBrandName,
    });

    const totalStops = multiLegs
      ? multiLegs.reduce((sum, l) => sum + l.stops, 0)
      : Math.max(0, parsedOut.segments.length - 1);
    const totalDurationMinutes = multiLegs
      ? multiLegs.reduce((sum, l) => sum + l.durationMinutes, 0)
      : outDurationMinutes;
    const totalDistanceKm = multiLegs
      ? multiLegs.reduce((sum, l) => sum + (l.distanceKm || 0), 0)
      : outDistanceKm;
    const totalDistanceMiles = totalDistanceKm > 0 ? Math.max(1, Math.round(totalDistanceKm * 0.621371)) : outDistanceMiles;

    const emissionsKg = offerEmissionsKg;
    const expiresAt = offerExpiresAt;
    const outDayOffset = computeArrivalDayOffset(outFirstSeg.departureTime, outLastSeg.arrivalTime);

    const lastOverallDest = multiLegs ? multiLegs[multiLegs.length - 1] : undefined;

    const priorityInfo = classifyFlightCarrierPriority(
      {
        airlineCode: ownerCode,
        origin: outFirstSeg.origin || firstSegOrigCode,
        destination: lastOverallDest?.destination || outLastSeg.destination || firstSegDestCode,
        routeOriginCountryCode: offerOriginCountryCode,
        routeDestCountryCode: offerDestCountryCode,
      },
      offerOriginCountryCode,
      offerDestCountryCode,
    );

    const baseFlight: FlightResult = {
      id: offerId || `duffel_${firstSegOrigCode}_${firstSegDestCode}_${itineraryBuckets.size}`,
      flightScope: isAllDomestic ? 'domestic' : 'international',
      tripType: isMultiCity ? 'multicity' : isRoundWay ? 'roundway' : 'oneway',
      returnDate: isMultiCity
        ? lastOverallDest?.departureTime?.slice(0, 10)
        : isRoundWay
          ? returnLeg?.departureTime?.slice(0, 10) || params.returnDate
          : undefined,
      airline: ownerName,
      airlineCode: ownerCode,
      flightNumber: multiLegs
        ? multiLegs.map((l) => l.flightNumber).join(' + ')
        : outFirstSeg.flightNumber,
      aircraft: outFirstSeg.aircraft,
      origin: outFirstSeg.origin || firstSegOrigCode,
      originCity: outFirstSeg.originCity,
      originAirport: outFirstSeg.originAirport,
      originTerminal: outFirstSeg.originTerminal,
      originTerminalRoad: outFirstSeg.originTerminalRoad,
      destination: lastOverallDest?.destination || outLastSeg.destination || firstSegDestCode,
      destinationCity: lastOverallDest?.destinationCity || outLastSeg.destinationCity,
      destinationAirport: lastOverallDest?.destinationAirport || outLastSeg.destinationAirport,
      destinationTerminal: lastOverallDest?.destinationTerminal || outLastSeg.destinationTerminal,
      destinationTerminalRoad: lastOverallDest?.destinationTerminalRoad || outLastSeg.destinationTerminalRoad,
      routeCorridor: multiLegs
        ? multiLegs.map((l) => l.routeCorridor || `${l.origin} -> ${l.destination}`).join(' | ')
        : buildRouteTerminalCorridor(parsedOut.segments),
      departureTime: outFirstSeg.departureTime,
      arrivalTime: lastOverallDest?.arrivalTime || outLastSeg.arrivalTime,
      durationMinutes: totalDurationMinutes,
      distanceKm: totalDistanceKm,
      distanceMiles: totalDistanceMiles,
      stops: totalStops,
      transitSummary: multiLegs
        ? multiLegs.map((l) => `${l.legLabel}: ${l.transitSummary}`).join(' | ')
        : buildTransitSummaryText(parsedOut.segments),
      segments: parsedOut.segments,
      returnLeg,
      multiLegs,
      cabinClass: cabinCode,
      cabinName: parsedOut.cabinMarketingName || cabinMeta.name,
      bookingCode: effectiveRbd,
      availableSeats: 9,
      seatBreakdown: buildDuffelSeatBreakdown({
        cabinCode,
        perTravelerTotal,
        baggage: parsedOut.baggage,
      }),
      gdsClasses,
      baggageSummary: parsedOut.baggage,
      basePrice: perTravelerTotal,
      taxAmount: perTravelerTax,
      currency,
      provider: 'Duffel API v2',
      refundable: refundRule.allowed,
      loyaltyPoints: Math.max(80, Math.round(perTravelerTotal * 1.5)),
      fareOptions: [tierOption],
      duffelOfferId: offerId || undefined,
      duffelOfferExpiresAt: expiresAt,
      duffelLiveMode: liveMode,
      duffelTotalAmount: Math.round(aggregateTotal * 100) / 100,
      duffelBaseAmount: Number.isFinite(aggregateBase) && aggregateBase > 0 ? Math.round(aggregateBase * 100) / 100 : undefined,
      duffelTaxAmount: Number.isFinite(aggregateTax) && aggregateTax >= 0 ? Math.round(aggregateTax * 100) / 100 : undefined,
      emissionsKg,
      fareBrandName,
      airlineLogoUrl,
      refundCondition: refundRule,
      changeCondition: changeRule,
      conditionsOfCarriageUrl,
      amenities: parsedOut.amenities,
      arrivalDayOffset: outDayOffset,
      carrierPriority: priorityInfo.carrierPriority,
      carrierCountryCode: priorityInfo.carrierCountryCode || undefined,
      carrierCountry: priorityInfo.carrierCountry || undefined,
      routeOriginCountryCode: priorityInfo.routeOriginCountryCode || undefined,
      routeDestCountryCode: priorityInfo.routeDestCountryCode || undefined,
      isNearbyCountryFlight: priorityInfo.isNearbyCountryFlight,
      nearbyCountryLabel: priorityInfo.nearbyCountryLabel,
    };

    baseFlight.gdsMeta = {
      ...deriveGdsChannelMeta({
        airlineCode: ownerCode,
        provider: 'Duffel API v2',
        apiHiverVerified: false,
      }),
      gdsSystem: 'Duffel NDC',
      primaryChannelKey: 'ndc',
      distributionChannel: liveMode ? 'Duffel API v2 · Live NDC & GDS' : 'Duffel API v2 · Sandbox NDC & GDS',
    };
    baseFlight.channelFares = buildChannelFaresForFlight(baseFlight, false);

    const seenFareKeys = new Set<string>([`${tierOption.tierName}|${tierOption.totalPrice}|${tierOption.checkedBaggage}|${refundRule.allowed}|${changeRule.allowed}`]);
    itineraryBuckets.set(signature, {
      best: baseFlight,
      fareOptions: [tierOption],
      seenFareKeys,
    });
  }

  const flights = [...itineraryBuckets.values()].map((bucket) => ({
    ...bucket.best,
    fareOptions: bucket.fareOptions,
  }));

  return {
    offerRequestId,
    liveMode,
    totalOffersReceived: offers.length,
    flights,
  };
}
