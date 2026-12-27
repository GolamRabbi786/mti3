import type { ManualFlight } from './types.ts';

interface BdAirportMeta {
  code: 'DAC' | 'CXB' | 'CGP' | 'ZYL' | 'RJH' | 'JSR' | 'SPD' | 'BZL';
  city: string;
  airport: string;
}

export const BD_DOMESTIC_AIRPORTS: Record<BdAirportMeta['code'], BdAirportMeta> = {
  DAC: {
    code: 'DAC',
    city: 'Dhaka',
    airport: 'Hazrat Shahjalal International Airport',
  },
  CXB: {
    code: 'CXB',
    city: "Cox's Bazar",
    airport: "Cox's Bazar Airport",
  },
  CGP: {
    code: 'CGP',
    city: 'Chattogram',
    airport: 'Shah Amanat International Airport',
  },
  ZYL: {
    code: 'ZYL',
    city: 'Sylhet',
    airport: 'Osmani International Airport',
  },
  RJH: {
    code: 'RJH',
    city: 'Rajshahi',
    airport: 'Shah Makhdum Airport',
  },
  JSR: {
    code: 'JSR',
    city: 'Jashore',
    airport: 'Jashore Airport',
  },
  SPD: {
    code: 'SPD',
    city: 'Saidpur',
    airport: 'Saidpur Airport',
  },
  BZL: {
    code: 'BZL',
    city: 'Barishal',
    airport: 'Barishal Airport',
  },
};

type BdAirlineCode = 'BG' | 'BS' | '2A' | 'VQ';

const BD_AIRLINE_NAMES: Record<BdAirlineCode, string> = {
  BG: 'Biman Bangladesh Airlines',
  BS: 'US-Bangla Airlines',
  '2A': 'Air Astra',
  VQ: 'NOVOAIR',
};

interface BdRouteTuple {
  airlineCode: BdAirlineCode;
  outFlight: string;
  retFlight: string;
  dest: Exclude<BdAirportMeta['code'], 'DAC'>;
  outDep: string;
  retDep: string;
  durationMinutes: number;
  aircraft: string;
  basePriceUsd: number;
  seatsOut: number;
  seatsRet: number;
  /** Preserve legacy starter IDs for outbound flights to avoid duplicates. */
  outIdOverride?: string;
}

function addMinutesToHHMM(hhmm: string, minutesToAdd: number): string {
  const [hStr, mStr] = hhmm.split(':');
  const total = Number(hStr) * 60 + Number(mStr) + minutesToAdd;
  const wrapped = ((total % 1440) + 1440) % 1440;
  const hh = String(Math.floor(wrapped / 60)).padStart(2, '0');
  const mm = String(wrapped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function makeFlightId(flightNumber: string, origin: string, dest: string): string {
  const cleanFn = flightNumber.toLowerCase().replace(/[^a-z0-9]/g, '_');
  return `mf_${cleanFn}_${origin.toLowerCase()}${dest.toLowerCase()}`;
}

function makeBdLeg(opts: {
  id: string;
  airlineCode: BdAirlineCode;
  flightNumber: string;
  aircraft: string;
  origin: BdAirportMeta['code'];
  destination: BdAirportMeta['code'];
  departureTime: string;
  durationMinutes: number;
  basePriceUsd: number;
  availableSeats: number;
}): ManualFlight {
  const orig = BD_DOMESTIC_AIRPORTS[opts.origin];
  const dest = BD_DOMESTIC_AIRPORTS[opts.destination];
  const basePrice = Math.round(opts.basePriceUsd * 100) / 100;
  const taxAmount = Math.round(basePrice * 0.25 * 100) / 100;

  return {
    id: opts.id,
    flightScope: 'domestic',
    airline: BD_AIRLINE_NAMES[opts.airlineCode],
    airlineCode: opts.airlineCode,
    flightNumber: opts.flightNumber,
    aircraft: opts.aircraft,
    origin: orig.code,
    originCity: orig.city,
    originAirport: orig.airport,
    destination: dest.code,
    destinationCity: dest.city,
    destinationAirport: dest.airport,
    departureTime: opts.departureTime,
    arrivalTime: addMinutesToHHMM(opts.departureTime, opts.durationMinutes),
    durationMinutes: opts.durationMinutes,
    stops: 0,
    cabinClass: 'ECO',
    basePrice,
    taxAmount,
    currency: 'USD',
    refundable: true,
    baggageAllowance: '20kg Checked + 7kg Cabin',
    availableSeats: opts.availableSeats,
    active: true,
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  };
}

/**
 * Curated standard daily Bangladesh domestic schedules across all 4 active
 * carriers (BG, BS, 2A, VQ) and all 8 active domestic airports
 * (DAC, CXB, CGP, ZYL, RJH, JSR, SPD, BZL). Both outbound (from DAC) and
 * return (to DAC) legs are included so one-way, round-trip, and multi-city
 * searches return complete schedules.
 *
 * Admins can edit prices, seat counts, timings, or toggle active status
 * directly inside Business Admin Panel -> Flight Inventory.
 */
const BD_DOMESTIC_PAIRS: BdRouteTuple[] = [
  // =========================================================================
  // 1. Biman Bangladesh Airlines (BG) — 16 pairs / 32 flights (all 8 airports)
  // =========================================================================
  // DAC <-> CXB (Cox's Bazar)
  { airlineCode: 'BG', outFlight: 'BG-433', retFlight: 'BG-434', dest: 'CXB', outDep: '08:00', retDep: '09:40', durationMinutes: 70, aircraft: 'Boeing 737-800', basePriceUsd: 43, seatsOut: 38, seatsRet: 36 },
  { airlineCode: 'BG', outFlight: 'BG-435', retFlight: 'BG-436', dest: 'CXB', outDep: '11:15', retDep: '12:50', durationMinutes: 65, aircraft: 'Dash 8-400', basePriceUsd: 41, seatsOut: 28, seatsRet: 30, outIdOverride: 'mf_bg_435_daccxb' },
  { airlineCode: 'BG', outFlight: 'BG-437', retFlight: 'BG-438', dest: 'CXB', outDep: '15:00', retDep: '16:35', durationMinutes: 65, aircraft: 'Dash 8-400', basePriceUsd: 42, seatsOut: 32, seatsRet: 29 },
  // DAC <-> CGP (Chattogram)
  { airlineCode: 'BG', outFlight: 'BG-411', retFlight: 'BG-412', dest: 'CGP', outDep: '07:30', retDep: '08:55', durationMinutes: 55, aircraft: 'Dash 8-400', basePriceUsd: 37, seatsOut: 34, seatsRet: 32 },
  { airlineCode: 'BG', outFlight: 'BG-415', retFlight: 'BG-416', dest: 'CGP', outDep: '12:10', retDep: '13:35', durationMinutes: 55, aircraft: 'Boeing 737-800', basePriceUsd: 39, seatsOut: 44, seatsRet: 40 },
  { airlineCode: 'BG', outFlight: 'BG-417', retFlight: 'BG-418', dest: 'CGP', outDep: '17:15', retDep: '18:40', durationMinutes: 55, aircraft: 'Dash 8-400', basePriceUsd: 38, seatsOut: 30, seatsRet: 28 },
  // DAC <-> ZYL (Sylhet)
  { airlineCode: 'BG', outFlight: 'BG-601', retFlight: 'BG-602', dest: 'ZYL', outDep: '08:15', retDep: '09:35', durationMinutes: 50, aircraft: 'Dash 8-400', basePriceUsd: 36, seatsOut: 32, seatsRet: 34 },
  { airlineCode: 'BG', outFlight: 'BG-603', retFlight: 'BG-604', dest: 'ZYL', outDep: '13:45', retDep: '15:05', durationMinutes: 50, aircraft: 'Boeing 737-800', basePriceUsd: 38, seatsOut: 42, seatsRet: 38 },
  { airlineCode: 'BG', outFlight: 'BG-605', retFlight: 'BG-606', dest: 'ZYL', outDep: '18:30', retDep: '19:50', durationMinutes: 50, aircraft: 'Dash 8-400', basePriceUsd: 37, seatsOut: 29, seatsRet: 31 },
  // DAC <-> RJH (Rajshahi)
  { airlineCode: 'BG', outFlight: 'BG-491', retFlight: 'BG-492', dest: 'RJH', outDep: '10:20', retDep: '11:40', durationMinutes: 50, aircraft: 'Dash 8-400', basePriceUsd: 35, seatsOut: 30, seatsRet: 28 },
  { airlineCode: 'BG', outFlight: 'BG-493', retFlight: 'BG-494', dest: 'RJH', outDep: '16:10', retDep: '17:30', durationMinutes: 50, aircraft: 'Dash 8-400', basePriceUsd: 36, seatsOut: 26, seatsRet: 28 },
  // DAC <-> JSR (Jashore)
  { airlineCode: 'BG', outFlight: 'BG-461', retFlight: 'BG-462', dest: 'JSR', outDep: '09:00', retDep: '10:10', durationMinutes: 40, aircraft: 'Dash 8-400', basePriceUsd: 34, seatsOut: 34, seatsRet: 32 },
  { airlineCode: 'BG', outFlight: 'BG-465', retFlight: 'BG-466', dest: 'JSR', outDep: '15:30', retDep: '16:40', durationMinutes: 40, aircraft: 'Dash 8-400', basePriceUsd: 35, seatsOut: 30, seatsRet: 27 },
  // DAC <-> SPD (Saidpur)
  { airlineCode: 'BG', outFlight: 'BG-495', retFlight: 'BG-496', dest: 'SPD', outDep: '08:45', retDep: '10:15', durationMinutes: 60, aircraft: 'Dash 8-400', basePriceUsd: 38, seatsOut: 29, seatsRet: 27 },
  { airlineCode: 'BG', outFlight: 'BG-497', retFlight: 'BG-498', dest: 'SPD', outDep: '14:50', retDep: '16:20', durationMinutes: 60, aircraft: 'Dash 8-400', basePriceUsd: 39, seatsOut: 31, seatsRet: 30 },
  // DAC <-> BZL (Barishal)
  { airlineCode: 'BG', outFlight: 'BG-471', retFlight: 'BG-472', dest: 'BZL', outDep: '09:50', retDep: '11:10', durationMinutes: 50, aircraft: 'Dash 8-400', basePriceUsd: 33, seatsOut: 28, seatsRet: 26 },

  // =========================================================================
  // 2. US-Bangla Airlines (BS) — 19 pairs / 38 flights (all 8 airports)
  // =========================================================================
  // DAC <-> CXB (Cox's Bazar)
  { airlineCode: 'BS', outFlight: 'BS-141', retFlight: 'BS-142', dest: 'CXB', outDep: '07:10', retDep: '08:45', durationMinutes: 65, aircraft: 'ATR 72-600', basePriceUsd: 40, seatsOut: 36, seatsRet: 34 },
  { airlineCode: 'BS', outFlight: 'BS-143', retFlight: 'BS-144', dest: 'CXB', outDep: '07:50', retDep: '09:25', durationMinutes: 65, aircraft: 'Boeing 737-800', basePriceUsd: 42, seatsOut: 44, seatsRet: 40 },
  { airlineCode: 'BS', outFlight: 'BS-153', retFlight: 'BS-154', dest: 'CXB', outDep: '08:30', retDep: '13:30', durationMinutes: 65, aircraft: 'Boeing 737-800', basePriceUsd: 39, seatsOut: 42, seatsRet: 38, outIdOverride: 'mf_bs_153_daccxb' },
  { airlineCode: 'BS', outFlight: 'BS-145', retFlight: 'BS-146', dest: 'CXB', outDep: '15:50', retDep: '17:25', durationMinutes: 65, aircraft: 'ATR 72-600', basePriceUsd: 41, seatsOut: 32, seatsRet: 30 },
  // DAC <-> CGP (Chattogram)
  { airlineCode: 'BS', outFlight: 'BS-101', retFlight: 'BS-102', dest: 'CGP', outDep: '07:45', retDep: '09:10', durationMinutes: 55, aircraft: 'ATR 72-600', basePriceUsd: 36, seatsOut: 38, seatsRet: 36 },
  { airlineCode: 'BS', outFlight: 'BS-103', retFlight: 'BS-104', dest: 'CGP', outDep: '10:15', retDep: '11:40', durationMinutes: 55, aircraft: 'Boeing 737-800', basePriceUsd: 38, seatsOut: 46, seatsRet: 42 },
  { airlineCode: 'BS', outFlight: 'BS-107', retFlight: 'BS-108', dest: 'CGP', outDep: '14:40', retDep: '16:05', durationMinutes: 55, aircraft: 'ATR 72-600', basePriceUsd: 37, seatsOut: 34, seatsRet: 31 },
  { airlineCode: 'BS', outFlight: 'BS-115', retFlight: 'BS-116', dest: 'CGP', outDep: '19:15', retDep: '20:40', durationMinutes: 55, aircraft: 'ATR 72-600', basePriceUsd: 35, seatsOut: 30, seatsRet: 33 },
  // DAC <-> ZYL (Sylhet)
  { airlineCode: 'BS', outFlight: 'BS-533', retFlight: 'BS-534', dest: 'ZYL', outDep: '08:10', retDep: '09:30', durationMinutes: 50, aircraft: 'ATR 72-600', basePriceUsd: 35, seatsOut: 34, seatsRet: 32 },
  { airlineCode: 'BS', outFlight: 'BS-535', retFlight: 'BS-536', dest: 'ZYL', outDep: '13:15', retDep: '14:35', durationMinutes: 50, aircraft: 'ATR 72-600', basePriceUsd: 36, seatsOut: 32, seatsRet: 30 },
  { airlineCode: 'BS', outFlight: 'BS-537', retFlight: 'BS-538', dest: 'ZYL', outDep: '18:10', retDep: '19:30', durationMinutes: 50, aircraft: 'Boeing 737-800', basePriceUsd: 37, seatsOut: 40, seatsRet: 38 },
  // DAC <-> RJH (Rajshahi)
  { airlineCode: 'BS', outFlight: 'BS-161', retFlight: 'BS-162', dest: 'RJH', outDep: '10:00', retDep: '11:20', durationMinutes: 50, aircraft: 'ATR 72-600', basePriceUsd: 34, seatsOut: 32, seatsRet: 30 },
  { airlineCode: 'BS', outFlight: 'BS-163', retFlight: 'BS-164', dest: 'RJH', outDep: '16:40', retDep: '18:00', durationMinutes: 50, aircraft: 'ATR 72-600', basePriceUsd: 35, seatsOut: 28, seatsRet: 29 },
  // DAC <-> JSR (Jashore)
  { airlineCode: 'BS', outFlight: 'BS-121', retFlight: 'BS-122', dest: 'JSR', outDep: '08:30', retDep: '09:40', durationMinutes: 40, aircraft: 'ATR 72-600', basePriceUsd: 33, seatsOut: 36, seatsRet: 34 },
  { airlineCode: 'BS', outFlight: 'BS-123', retFlight: 'BS-124', dest: 'JSR', outDep: '17:45', retDep: '18:55', durationMinutes: 40, aircraft: 'ATR 72-600', basePriceUsd: 34, seatsOut: 31, seatsRet: 28 },
  // DAC <-> SPD (Saidpur)
  { airlineCode: 'BS', outFlight: 'BS-181', retFlight: 'BS-182', dest: 'SPD', outDep: '11:10', retDep: '12:40', durationMinutes: 60, aircraft: 'ATR 72-600', basePriceUsd: 37, seatsOut: 32, seatsRet: 30 },
  { airlineCode: 'BS', outFlight: 'BS-191', retFlight: 'BS-192', dest: 'SPD', outDep: '19:00', retDep: '20:30', durationMinutes: 60, aircraft: 'ATR 72-600', basePriceUsd: 38, seatsOut: 29, seatsRet: 27 },
  // DAC <-> BZL (Barishal)
  { airlineCode: 'BS', outFlight: 'BS-171', retFlight: 'BS-172', dest: 'BZL', outDep: '09:30', retDep: '10:40', durationMinutes: 40, aircraft: 'ATR 72-600', basePriceUsd: 32, seatsOut: 30, seatsRet: 28 },
  { airlineCode: 'BS', outFlight: 'BS-173', retFlight: 'BS-174', dest: 'BZL', outDep: '15:20', retDep: '16:30', durationMinutes: 40, aircraft: 'ATR 72-600', basePriceUsd: 33, seatsOut: 27, seatsRet: 26 },

  // =========================================================================
  // 3. Air Astra (2A) — 11 pairs / 22 flights (CXB, CGP, ZYL, SPD)
  // =========================================================================
  // DAC <-> CXB (Cox's Bazar)
  { airlineCode: '2A', outFlight: '2A-441', retFlight: '2A-442', dest: 'CXB', outDep: '07:15', retDep: '08:50', durationMinutes: 65, aircraft: 'ATR 72-600', basePriceUsd: 38, seatsOut: 34, seatsRet: 32 },
  { airlineCode: '2A', outFlight: '2A-443', retFlight: '2A-444', dest: 'CXB', outDep: '11:15', retDep: '12:50', durationMinutes: 65, aircraft: 'ATR 72-600', basePriceUsd: 39, seatsOut: 30, seatsRet: 29 },
  { airlineCode: '2A', outFlight: '2A-451', retFlight: '2A-452', dest: 'CXB', outDep: '14:45', retDep: '16:20', durationMinutes: 65, aircraft: 'ATR 72-600', basePriceUsd: 40, seatsOut: 32, seatsRet: 30 },
  // DAC <-> CGP (Chattogram)
  { airlineCode: '2A', outFlight: '2A-421', retFlight: '2A-422', dest: 'CGP', outDep: '08:00', retDep: '09:25', durationMinutes: 55, aircraft: 'ATR 72-600', basePriceUsd: 35, seatsOut: 33, seatsRet: 31 },
  { airlineCode: '2A', outFlight: '2A-423', retFlight: '2A-424', dest: 'CGP', outDep: '13:30', retDep: '14:55', durationMinutes: 55, aircraft: 'ATR 72-600', basePriceUsd: 36, seatsOut: 29, seatsRet: 28 },
  { airlineCode: '2A', outFlight: '2A-425', retFlight: '2A-426', dest: 'CGP', outDep: '17:45', retDep: '19:10', durationMinutes: 55, aircraft: 'ATR 72-600', basePriceUsd: 36, seatsOut: 28, seatsRet: 26 },
  // DAC <-> ZYL (Sylhet)
  { airlineCode: '2A', outFlight: '2A-431', retFlight: '2A-432', dest: 'ZYL', outDep: '07:20', retDep: '08:40', durationMinutes: 50, aircraft: 'ATR 72-600', basePriceUsd: 34, seatsOut: 31, seatsRet: 30 },
  { airlineCode: '2A', outFlight: '2A-401', retFlight: '2A-402', dest: 'ZYL', outDep: '14:15', retDep: '15:35', durationMinutes: 50, aircraft: 'ATR 72-600', basePriceUsd: 35, seatsOut: 30, seatsRet: 29, outIdOverride: 'mf_2a_401_daczyl' },
  { airlineCode: '2A', outFlight: '2A-433', retFlight: '2A-434', dest: 'ZYL', outDep: '18:00', retDep: '19:20', durationMinutes: 50, aircraft: 'ATR 72-600', basePriceUsd: 35, seatsOut: 27, seatsRet: 26 },
  // DAC <-> SPD (Saidpur)
  { airlineCode: '2A', outFlight: '2A-471', retFlight: '2A-472', dest: 'SPD', outDep: '10:20', retDep: '11:50', durationMinutes: 60, aircraft: 'ATR 72-600', basePriceUsd: 36, seatsOut: 30, seatsRet: 28 },
  { airlineCode: '2A', outFlight: '2A-473', retFlight: '2A-474', dest: 'SPD', outDep: '16:00', retDep: '17:30', durationMinutes: 60, aircraft: 'ATR 72-600', basePriceUsd: 37, seatsOut: 28, seatsRet: 27 },

  // =========================================================================
  // 4. NOVOAIR (VQ) — 12 pairs / 24 flights (CXB, CGP, ZYL, JSR, SPD, RJH)
  // =========================================================================
  // DAC <-> CXB (Cox's Bazar)
  { airlineCode: 'VQ', outFlight: 'VQ-921', retFlight: 'VQ-922', dest: 'CXB', outDep: '07:15', retDep: '08:50', durationMinutes: 65, aircraft: 'ATR 72-500', basePriceUsd: 39, seatsOut: 32, seatsRet: 30 },
  { airlineCode: 'VQ', outFlight: 'VQ-925', retFlight: 'VQ-926', dest: 'CXB', outDep: '10:30', retDep: '12:05', durationMinutes: 65, aircraft: 'ATR 72-500', basePriceUsd: 40, seatsOut: 30, seatsRet: 29 },
  { airlineCode: 'VQ', outFlight: 'VQ-931', retFlight: 'VQ-932', dest: 'CXB', outDep: '15:00', retDep: '16:35', durationMinutes: 65, aircraft: 'ATR 72-500', basePriceUsd: 41, seatsOut: 28, seatsRet: 27 },
  // DAC <-> CGP (Chattogram)
  { airlineCode: 'VQ', outFlight: 'VQ-901', retFlight: 'VQ-902', dest: 'CGP', outDep: '07:45', retDep: '09:10', durationMinutes: 55, aircraft: 'ATR 72-500', basePriceUsd: 35, seatsOut: 34, seatsRet: 32 },
  { airlineCode: 'VQ', outFlight: 'VQ-911', retFlight: 'VQ-912', dest: 'CGP', outDep: '10:00', retDep: '11:25', durationMinutes: 55, aircraft: 'ATR 72-500', basePriceUsd: 36, seatsOut: 34, seatsRet: 30, outIdOverride: 'mf_vq_911_daccgp' },
  { airlineCode: 'VQ', outFlight: 'VQ-915', retFlight: 'VQ-916', dest: 'CGP', outDep: '17:00', retDep: '18:25', durationMinutes: 55, aircraft: 'ATR 72-500', basePriceUsd: 36, seatsOut: 29, seatsRet: 28 },
  // DAC <-> ZYL (Sylhet)
  { airlineCode: 'VQ', outFlight: 'VQ-985', retFlight: 'VQ-986', dest: 'ZYL', outDep: '13:50', retDep: '15:10', durationMinutes: 50, aircraft: 'ATR 72-500', basePriceUsd: 35, seatsOut: 30, seatsRet: 28 },
  // DAC <-> JSR (Jashore)
  { airlineCode: 'VQ', outFlight: 'VQ-941', retFlight: 'VQ-942', dest: 'JSR', outDep: '07:30', retDep: '08:40', durationMinutes: 40, aircraft: 'ATR 72-500', basePriceUsd: 33, seatsOut: 32, seatsRet: 30 },
  { airlineCode: 'VQ', outFlight: 'VQ-943', retFlight: 'VQ-944', dest: 'JSR', outDep: '10:30', retDep: '11:40', durationMinutes: 40, aircraft: 'ATR 72-500', basePriceUsd: 34, seatsOut: 28, seatsRet: 27 },
  { airlineCode: 'VQ', outFlight: 'VQ-951', retFlight: 'VQ-952', dest: 'JSR', outDep: '19:30', retDep: '20:40', durationMinutes: 40, aircraft: 'ATR 72-500', basePriceUsd: 33, seatsOut: 26, seatsRet: 25 },
  // DAC <-> SPD (Saidpur)
  { airlineCode: 'VQ', outFlight: 'VQ-967', retFlight: 'VQ-968', dest: 'SPD', outDep: '16:30', retDep: '18:00', durationMinutes: 60, aircraft: 'ATR 72-500', basePriceUsd: 37, seatsOut: 29, seatsRet: 28 },
  // DAC <-> RJH (Rajshahi)
  { airlineCode: 'VQ', outFlight: 'VQ-971', retFlight: 'VQ-972', dest: 'RJH', outDep: '15:40', retDep: '17:00', durationMinutes: 50, aircraft: 'ATR 72-500', basePriceUsd: 35, seatsOut: 28, seatsRet: 26 },
];

export const BD_DOMESTIC_MANUAL_FLIGHTS: ManualFlight[] = BD_DOMESTIC_PAIRS.flatMap((pair) => [
  makeBdLeg({
    id: pair.outIdOverride ?? makeFlightId(pair.outFlight, 'DAC', pair.dest),
    airlineCode: pair.airlineCode,
    flightNumber: pair.outFlight,
    aircraft: pair.aircraft,
    origin: 'DAC',
    destination: pair.dest,
    departureTime: pair.outDep,
    durationMinutes: pair.durationMinutes,
    basePriceUsd: pair.basePriceUsd,
    availableSeats: pair.seatsOut,
  }),
  makeBdLeg({
    id: makeFlightId(pair.retFlight, pair.dest, 'DAC'),
    airlineCode: pair.airlineCode,
    flightNumber: pair.retFlight,
    aircraft: pair.aircraft,
    origin: pair.dest,
    destination: 'DAC',
    departureTime: pair.retDep,
    durationMinutes: pair.durationMinutes,
    basePriceUsd: pair.basePriceUsd,
    availableSeats: pair.seatsRet,
  }),
]);
