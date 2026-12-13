import { findAirlineByCode, resolveFlightSegmentDistance } from './iataDirectory.ts';
import type {
  AirportLocation,
  ApiHiverAirlineSummary,
  ApiHiverAirportSummary,
  FlightChannelFare,
  FlightLeg,
  FlightResult,
  FlightSegment,
  GdsChannelKey,
  GdsDistributionMeta,
} from './types.ts';

export const APIHIVER_AIRPORT_AIRLINE_HOST = 'airport-airline-lookup.p.apihiver.com';

const NDC_PREFERRED_CARRIERS = new Set([
  'EK',
  'QR',
  'EY',
  'SQ',
  'LH',
  'BA',
  'AF',
  'KL',
  'TK',
  'AA',
  'UA',
  'QF',
  'CX',
  'NH',
  'JL',
]);

export function buildApiHiverQueryUrl(resource: 'airports' | 'airlines', query: string): string {
  const clean = (query || '').trim();
  return `https://${APIHIVER_AIRPORT_AIRLINE_HOST}/v1/${resource}?q=${encodeURIComponent(clean)}`;
}

export function buildApiHiverDetailUrl(resource: 'airports' | 'airlines', code: string): string {
  const clean = (code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return `https://${APIHIVER_AIRPORT_AIRLINE_HOST}/v1/${resource}/${encodeURIComponent(clean)}`;
}

function asFiniteNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const num = Number(val);
    if (Number.isFinite(num)) return num;
  }
  return undefined;
}

export function normalizeApiHiverAirport(raw: unknown): ApiHiverAirportSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const iata = String(r.iata ?? r.code ?? '').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(iata)) return null;

  const icaoRaw = String(r.icao ?? '').trim().toUpperCase();
  const icao = /^[A-Z0-9]{4}$/.test(icaoRaw) ? icaoRaw : undefined;
  const name = String(r.name ?? `${iata} Airport`).trim() || `${iata} Airport`;
  const city = String(r.city ?? '').trim();
  const countryCode = String(r.country_code ?? r.countryCode ?? '').trim().toUpperCase();
  const country = String(r.country ?? '').trim();
  const regionCode = String(r.region_code ?? r.regionCode ?? '').trim() || undefined;
  const type = String(r.type ?? '').trim() || undefined;
  const lat = asFiniteNumber(r.lat);
  const lon = asFiniteNumber(r.lon);
  const elevationFt = asFiniteNumber(r.elevation_ft ?? r.elevationFt);
  const scheduledRaw = r.scheduled_service ?? r.scheduledService;
  const scheduledService =
    typeof scheduledRaw === 'boolean'
      ? scheduledRaw
      : typeof scheduledRaw === 'string'
        ? scheduledRaw.toLowerCase() === 'yes' || scheduledRaw.toLowerCase() === 'true'
        : undefined;
  const website = typeof r.website === 'string' && r.website.trim() ? r.website.trim() : undefined;
  const wikipedia = typeof r.wikipedia === 'string' && r.wikipedia.trim() ? r.wikipedia.trim() : undefined;

  return {
    iata,
    icao,
    name,
    type,
    city: city || name,
    countryCode,
    country,
    regionCode,
    lat,
    lon,
    elevationFt,
    scheduledService,
    website,
    wikipedia,
  };
}

export function normalizeApiHiverAirportsResponse(payload: unknown): ApiHiverAirportSummary[] {
  if (!payload) return [];
  const rawList: unknown[] = Array.isArray(payload)
    ? payload
    : typeof payload === 'object' && Array.isArray((payload as Record<string, unknown>).results)
      ? ((payload as Record<string, unknown>).results as unknown[])
      : typeof payload === 'object' && (payload as Record<string, unknown>).iata
        ? [payload]
        : [];

  const seen = new Set<string>();
  const out: ApiHiverAirportSummary[] = [];
  for (const item of rawList) {
    const normalized = normalizeApiHiverAirport(item);
    if (!normalized || seen.has(normalized.iata)) continue;
    seen.add(normalized.iata);
    out.push(normalized);
  }
  return out;
}

export function apiHiverAirportToLocation(summary: ApiHiverAirportSummary): AirportLocation {
  return {
    code: summary.iata,
    name: summary.name,
    city: summary.city,
    country: summary.country,
    countryCode: summary.countryCode || undefined,
    icao: summary.icao,
    type: summary.type,
    regionCode: summary.regionCode,
    lat: summary.lat,
    lon: summary.lon,
    elevationFt: summary.elevationFt,
    scheduledService: summary.scheduledService,
    source: 'apihiver',
  };
}

export function normalizeApiHiverAirline(raw: unknown): ApiHiverAirlineSummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const iata = String(r.iata ?? r.code ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z0-9]{2,3}$/.test(iata)) return null;

  const icaoRaw = String(r.icao ?? '').trim().toUpperCase();
  const icao = /^[A-Z0-9]{3,4}$/.test(icaoRaw) ? icaoRaw : undefined;
  const name = String(r.name ?? '').trim();
  if (!name) return null;

  const aliasRaw = String(r.alias ?? '').trim();
  const alias = aliasRaw && aliasRaw !== '\\N' ? aliasRaw : undefined;
  const callsignRaw = String(r.callsign ?? '').trim();
  const callsign = callsignRaw && callsignRaw !== '\\N' ? callsignRaw : undefined;
  const countryRaw = String(r.country ?? '').trim();
  const country = countryRaw && countryRaw !== '\\N' ? countryRaw : undefined;
  const activeRaw = r.active;
  const active =
    typeof activeRaw === 'boolean'
      ? activeRaw
      : typeof activeRaw === 'string'
        ? activeRaw.toUpperCase() === 'Y' || activeRaw.toLowerCase() === 'true'
        : true;

  return {
    iata,
    icao,
    name,
    alias,
    callsign,
    country,
    active,
  };
}

export function normalizeApiHiverAirlinesResponse(payload: unknown): ApiHiverAirlineSummary[] {
  if (!payload) return [];
  const rawList: unknown[] = Array.isArray(payload)
    ? payload
    : typeof payload === 'object' && Array.isArray((payload as Record<string, unknown>).results)
      ? ((payload as Record<string, unknown>).results as unknown[])
      : typeof payload === 'object' && (payload as Record<string, unknown>).iata
        ? [payload]
        : [];

  const seen = new Set<string>();
  const out: ApiHiverAirlineSummary[] = [];
  for (const item of rawList) {
    const normalized = normalizeApiHiverAirline(item);
    if (!normalized || seen.has(normalized.iata)) continue;
    seen.add(normalized.iata);
    out.push(normalized);
  }
  return out;
}

export function mergeAirportLocations(
  primary: AirportLocation[],
  secondary: AirportLocation[],
  limit = 40,
): AirportLocation[] {
  const byCode = new Map<string, AirportLocation>();
  const orderedCodes: string[] = [];

  const absorb = (item: AirportLocation) => {
    const code = (item.code || '').trim().toUpperCase();
    if (!code) return;
    const existing = byCode.get(code);
    if (!existing) {
      byCode.set(code, { ...item, code });
      orderedCodes.push(code);
      return;
    }
    byCode.set(code, {
      ...existing,
      name: existing.name || item.name,
      city: existing.city || item.city,
      country: existing.country || item.country,
      countryCode: existing.countryCode || item.countryCode,
      icao: existing.icao || item.icao,
      type: existing.type || item.type,
      regionCode: existing.regionCode || item.regionCode,
      lat: existing.lat ?? item.lat,
      lon: existing.lon ?? item.lon,
      elevationFt: existing.elevationFt ?? item.elevationFt,
      scheduledService: existing.scheduledService ?? item.scheduledService,
      source: existing.source === 'apihiver' ? 'apihiver' : item.source || existing.source,
    });
  };

  for (const item of primary) absorb(item);
  for (const item of secondary) absorb(item);

  return orderedCodes.slice(0, limit).map((code) => byCode.get(code)!);
}

function toCoords(airport?: ApiHiverAirportSummary | null): { lat: number; lon: number } | undefined {
  if (
    airport &&
    typeof airport.lat === 'number' &&
    Number.isFinite(airport.lat) &&
    typeof airport.lon === 'number' &&
    Number.isFinite(airport.lon)
  ) {
    return { lat: airport.lat, lon: airport.lon };
  }
  return undefined;
}

export function deriveGdsChannelMeta(params: {
  airlineCode: string;
  provider?: string;
  airlineIcao?: string;
  airlineCallsign?: string;
  airlineCountry?: string;
  airlineActive?: boolean;
  originAirport?: ApiHiverAirportSummary | null;
  destAirport?: ApiHiverAirportSummary | null;
  apiHiverVerified?: boolean;
}): GdsDistributionMeta {
  const code = (params.airlineCode || '').trim().toUpperCase();
  const localAirline = findAirlineByCode(code);
  const airlineIcao = localAirline?.icao || params.airlineIcao;
  const airlineCallsign =
    !localAirline?.icao || !params.airlineIcao || localAirline.icao === params.airlineIcao
      ? params.airlineCallsign
      : undefined;
  const airlineCountry = localAirline?.country || params.airlineCountry;
  const isNdc = NDC_PREFERRED_CARRIERS.has(code);
  const verified = Boolean(params.apiHiverVerified && (params.originAirport || params.destAirport || params.airlineIcao));

  let gdsSystem: GdsDistributionMeta['gdsSystem'] = 'Sabre GDS';
  let primaryChannelKey: GdsChannelKey = 'sabre';
  if (isNdc) {
    gdsSystem = 'NDC Direct';
    primaryChannelKey = 'ndc';
  } else if (params.provider && (params.provider.toLowerCase().includes('gds') || params.provider.toLowerCase().includes('mti'))) {
    gdsSystem = 'Sabre GDS';
    primaryChannelKey = 'sabre';
  }

  const distributionChannel = isNdc
    ? verified
      ? 'IATA NDC 21.3 Direct · APIHiver Telemetry'
      : 'IATA NDC 21.3 · Direct Carrier Feed'
    : verified
      ? 'Sabre Red 360 GDS · APIHiver Telemetry'
      : 'Sabre Red 360 GDS · IATA EDIFACT';

  return {
    gdsSystem,
    primaryChannelKey,
    distributionChannel,
    airlineIcao,
    airlineCallsign,
    airlineCountry,
    airlineActive: params.airlineActive ?? true,
    originIcao: params.originAirport?.icao,
    originElevationFt: params.originAirport?.elevationFt,
    originCoords: toCoords(params.originAirport),
    destIcao: params.destAirport?.icao,
    destElevationFt: params.destAirport?.elevationFt,
    destCoords: toCoords(params.destAirport),
    apiHiverVerified: verified,
  };
}

export function buildChannelFaresForFlight(flight: FlightResult, apiHiverVerified = false): FlightChannelFare[] {
  const baseReference = Math.max(25, Number(flight.basePrice || 0));
  const lowestGds = flight.gdsClasses && flight.gdsClasses.length > 0
    ? [...flight.gdsClasses].sort((a, b) => a.totalPrice - b.totalPrice)[0]
    : undefined;
  const cabinCode = (lowestGds?.cabinCode || (flight.cabinClass as 'ECO' | 'PEC' | 'BUS' | 'FST') || 'ECO');
  const cabinName = lowestGds?.cabinName || flight.cabinName || 'Economy Class';
  const rbd = lowestGds?.rbd || flight.bookingCode || 'L';
  const seats = Math.max(1, lowestGds?.seatsAvailable ?? flight.availableSeats ?? 7);
  const baseChecked = lowestGds?.checkedBaggage || flight.baggageSummary?.checked || '30kg (2 Pcs)';
  const baseCarry = lowestGds?.carryOn || flight.baggageSummary?.carryOn || '1 Pc × 7kg';
  const code = (flight.airlineCode || 'MT').slice(0, 3).toUpperCase();
  const isNdcCarrier = NDC_PREFERRED_CARRIERS.has(code);
  const fareBasisRoot = lowestGds?.fareBasis || `${rbd}OW${code}`;

  // 1. NDC Direct Fare (Continuous pricing, zero GDS distribution fee on NDC-enabled airlines)
  const ndcDiscountFactor = isNdcCarrier ? 0.945 : 0.975;
  const ndcTotal = Math.round(baseReference * ndcDiscountFactor * 100) / 100;
  const ndcTax = Math.round(ndcTotal * 0.23 * 100) / 100;
  const ndcBase = Math.round((ndcTotal - ndcTax) * 100) / 100;
  const ndcSaving = Math.max(1, Math.round((baseReference - ndcTotal) * 100) / 100);

  // 2. Sabre GDS Fare (Standard Sabre Red 360 EDIFACT published tariff with 24h GDS void protection)
  const sabreTotal = Math.round(baseReference * 100) / 100;
  const sabreTax = Math.round(sabreTotal * 0.25 * 100) / 100;
  const sabreBase = Math.round((sabreTotal - sabreTax) * 100) / 100;

  // 3. Global GDS Consolidator / Multi-Carrier Interline Fare (Net agency consolidator tariff with hold/reissue options)
  const gdsTotal = Math.round(baseReference * (flight.stops > 0 ? 0.985 : 1.028) * 100) / 100;
  const gdsTax = Math.round(gdsTotal * 0.25 * 100) / 100;
  const gdsBase = Math.round((gdsTotal - gdsTax) * 100) / 100;
  const gdsDelta = Math.round((gdsTotal - baseReference) * 100) / 100;

  const minPrice = Math.min(ndcTotal, sabreTotal, gdsTotal);

  const channels: FlightChannelFare[] = [
    {
      channelKey: 'sabre',
      channelLabel: 'Sabre GDS Fare',
      shortLabel: 'Sabre GDS',
      protocol: 'Sabre Red 360 · IATA EDIFACT',
      rbd,
      cabinCode,
      cabinName,
      fareBasis: `${fareBasisRoot}S`,
      baseFare: sabreBase,
      taxFare: sabreTax,
      channelFeeOrDiscount: 0,
      totalPrice: sabreTotal,
      savingsText: '24h Void Protection · Full GDS Plating',
      ticketingMode: 'Instant Sabre PNR & E-Ticket Issuance',
      baggageAllowance: baseChecked,
      carryOn: baseCarry,
      seatSelectionRule: 'Sabre Seat Map · Standard + Preferred Paid',
      refundRule: flight.refundable ? 'Partial Refund via Sabre Automated Refunds' : 'Changeable · Unused Tax Refundable',
      reissueRule: 'Automated Voluntary Reissue (ATC)',
      refundable: flight.refundable,
      changeable: true,
      seatsAvailable: seats,
      apiHiverVerified,
      isRecommended: !isNdcCarrier,
      isLowest: sabreTotal === minPrice,
      highlights: [
        'Sabre Red 360 live RBD inventory lock',
        'Same-day 24-hour GDS void eligibility',
        'Multi-airline interline plating & split PNR support',
      ],
    },
    {
      channelKey: 'ndc',
      channelLabel: 'NDC Direct Fare',
      shortLabel: 'NDC Direct',
      protocol: isNdcCarrier ? `IATA NDC 21.3 · ${flight.airline} Direct` : 'IATA NDC 21.3 · Direct Offer',
      rbd,
      cabinCode,
      cabinName,
      fareBasis: `${fareBasisRoot}N`,
      baseFare: ndcBase,
      taxFare: ndcTax,
      channelFeeOrDiscount: -ndcSaving,
      totalPrice: ndcTotal,
      savingsText: `Zero GDS Fee · Save $${ndcSaving.toFixed(0)}`,
      ticketingMode: 'Direct Carrier Order & Instant Airline PNR',
      baggageAllowance: `${baseChecked} + Rich Ancillary Option`,
      carryOn: baseCarry,
      seatSelectionRule: 'Free Standard Seat on Eligible NDC Bundles',
      refundRule: 'Direct Carrier Wallet / Card Refund',
      reissueRule: 'Carrier Direct Re-Shop & Instant Exchange',
      refundable: flight.refundable,
      changeable: true,
      seatsAvailable: Math.max(1, seats + (isNdcCarrier ? 2 : 0)),
      apiHiverVerified,
      isRecommended: isNdcCarrier,
      isLowest: ndcTotal === minPrice,
      highlights: [
        'Zero legacy GDS distribution surcharge applied',
        'Dynamic continuous fare & instant meal/seat ancillaries',
        'Real-time airline OrderID synced straight to carrier',
      ],
    },
    {
      channelKey: 'gds',
      channelLabel: 'Global GDS Fare',
      shortLabel: 'Global GDS',
      protocol: 'Global Consolidator GDS · Net Tariff',
      rbd,
      cabinCode,
      cabinName,
      fareBasis: `${fareBasisRoot}G`,
      baseFare: gdsBase,
      taxFare: gdsTax,
      channelFeeOrDiscount: gdsDelta,
      totalPrice: gdsTotal,
      savingsText: gdsDelta < 0 ? `Consolidator Net · Save $${Math.abs(gdsDelta).toFixed(0)}` : 'Extended Agency Hold · Interline Net',
      ticketingMode: 'GDS Consolidator PNR · 12h Hold Option',
      baggageAllowance: baseChecked,
      carryOn: baseCarry,
      seatSelectionRule: 'GDS Pre-Reserved Window / Aisle Request',
      refundRule: 'Agency BSP / ARC Standard Settlement Refund',
      reissueRule: 'Manual Desk Reissue + Reduced Consolidator Fee',
      refundable: true,
      changeable: true,
      seatsAvailable: Math.max(1, seats),
      apiHiverVerified,
      isRecommended: false,
      isLowest: gdsTotal === minPrice,
      highlights: [
        'Consolidated BSP agency net fare & mixed-carrier protection',
        'Supports multi-leg transit & extended PNR ticketing hold',
        'Dedicated MTI ticketing desk endorsement & fare lock',
      ],
    },
  ];

  channels.sort((a, b) => a.totalPrice - b.totalPrice);
  return channels;
}

function enrichSegments(
  segments: FlightSegment[] | undefined,
  airportsByCode: Record<string, ApiHiverAirportSummary>,
): FlightSegment[] | undefined {
  if (!segments || segments.length === 0) return segments;
  return segments.map((seg) => {
    const orig = airportsByCode[seg.origin?.toUpperCase() || ''];
    const dest = airportsByCode[seg.destination?.toUpperCase() || ''];
    const dist = resolveFlightSegmentDistance({
      origin: seg.origin,
      destination: seg.destination,
      durationMinutes: seg.durationMinutes,
      liveDistanceKm: seg.distanceKm,
      liveDistanceMiles: seg.distanceMiles,
      originCoords: toCoords(orig),
      destCoords: toCoords(dest),
    });
    return {
      ...seg,
      originAirport: seg.originAirport || orig?.name,
      originCity: seg.originCity || orig?.city,
      destinationAirport: seg.destinationAirport || dest?.name,
      destinationCity: seg.destinationCity || dest?.city,
      distanceKm: dist.distanceKm,
      distanceMiles: dist.distanceMiles,
    };
  });
}

function enrichLeg(
  leg: FlightLeg,
  airportsByCode: Record<string, ApiHiverAirportSummary>,
): FlightLeg {
  const orig = airportsByCode[leg.origin?.toUpperCase() || ''];
  const dest = airportsByCode[leg.destination?.toUpperCase() || ''];
  const dist = resolveFlightSegmentDistance({
    origin: leg.origin,
    destination: leg.destination,
    durationMinutes: leg.durationMinutes,
    liveDistanceKm: leg.distanceKm,
    liveDistanceMiles: leg.distanceMiles,
    originCoords: toCoords(orig),
    destCoords: toCoords(dest),
  });
  return {
    ...leg,
    originAirport: leg.originAirport || orig?.name,
    originCity: leg.originCity || orig?.city,
    destinationAirport: leg.destinationAirport || dest?.name,
    destinationCity: leg.destinationCity || dest?.city,
    distanceKm: dist.distanceKm,
    distanceMiles: dist.distanceMiles,
    segments: enrichSegments(leg.segments, airportsByCode),
  };
}

export function enrichFlightResultsWithApiHiver(
  flights: FlightResult[],
  context: {
    airportsByCode?: Record<string, ApiHiverAirportSummary>;
    airlinesByCode?: Record<string, ApiHiverAirlineSummary>;
    apiHiverVerified?: boolean;
  },
): FlightResult[] {
  const airportsByCode = context.airportsByCode || {};
  const airlinesByCode = context.airlinesByCode || {};

  return flights.map((flight) => {
    const originAirport = airportsByCode[flight.origin?.toUpperCase() || ''] || null;
    const destAirport = airportsByCode[flight.destination?.toUpperCase() || ''] || null;
    const airlineInfo = airlinesByCode[flight.airlineCode?.toUpperCase() || ''] || null;

    const originCoords = toCoords(originAirport);
    const destCoords = toCoords(destAirport);

    const updatedSegments = enrichSegments(flight.segments, airportsByCode);
    const updatedReturnLeg = flight.returnLeg ? enrichLeg(flight.returnLeg, airportsByCode) : undefined;
    const updatedMultiLegs = flight.multiLegs?.map((lg) => enrichLeg(lg, airportsByCode));

    let distanceKm = flight.distanceKm;
    let distanceMiles = flight.distanceMiles;
    if (originCoords && destCoords) {
      const computed = resolveFlightSegmentDistance({
        origin: flight.origin,
        destination: flight.destination,
        durationMinutes: flight.durationMinutes,
        originCoords,
        destCoords,
      });
      distanceKm = computed.distanceKm;
      distanceMiles = computed.distanceMiles;
    } else if (!distanceKm || distanceKm <= 0) {
      const computed = resolveFlightSegmentDistance({
        origin: flight.origin,
        destination: flight.destination,
        durationMinutes: flight.durationMinutes,
      });
      distanceKm = computed.distanceKm;
      distanceMiles = computed.distanceMiles;
    }

    const gdsMeta = deriveGdsChannelMeta({
      airlineCode: flight.airlineCode,
      provider: flight.provider,
      airlineIcao: airlineInfo?.icao,
      airlineCallsign: airlineInfo?.callsign,
      airlineCountry: airlineInfo?.country,
      airlineActive: airlineInfo?.active,
      originAirport,
      destAirport,
      apiHiverVerified: Boolean(context.apiHiverVerified && (originAirport || destAirport || airlineInfo)),
    });

    const enrichedFlight: FlightResult = {
      ...flight,
      originAirport: flight.originAirport || originAirport?.name,
      originCity: flight.originCity || originAirport?.city,
      destinationAirport: flight.destinationAirport || destAirport?.name,
      destinationCity: flight.destinationCity || destAirport?.city,
      distanceKm,
      distanceMiles,
      segments: updatedSegments,
      returnLeg: updatedReturnLeg,
      multiLegs: updatedMultiLegs,
      gdsMeta,
    };

    return {
      ...enrichedFlight,
      channelFares: buildChannelFaresForFlight(enrichedFlight, gdsMeta.apiHiverVerified),
    };
  });
}
