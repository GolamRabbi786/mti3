import type { Booking, BusinessSettings, FlightFareOption, FlightResult } from './types.ts';
import {
  formatMoneyDisplay,
  getCustomerTicketDisplay,
  isCustomerTicketReady,
} from './businessLogic.ts';
import {
  findAirlineByCode,
  formatFlightDistance,
  getAirlineLogoPaths,
  hasLocalAirlineLogo,
  resolveAirlineCodeForBooking,
  resolveAirportTerminalAndRoad,
  resolveFlightSegmentDistance,
} from './iataDirectory.ts';
import {
  deliverPdfDocument,
  drawMtiBrandLogoInPdf,
  loadMtiBrandLogoDataUrl,
  notifyPdfError,
  notifyPdfPreparing,
  type PdfPreviewData,
} from './pdfDelivery.ts';

export interface ItineraryLegMeta {
  airline: string;
  airlineCode: string;
  flightNumber: string;
  aircraft?: string;
  origin: string;
  originCity?: string;
  originName?: string;
  originTerminal?: string;
  originTerminalRoad?: string;
  destination: string;
  destinationCity?: string;
  destinationName?: string;
  destinationTerminal?: string;
  destinationTerminalRoad?: string;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  distanceKm?: number;
  stops: number;
  cabin?: string;
  rbd?: string;
  baggage?: string;
  layoverNote?: string;
  layoverCity?: string;
  layoverMinutes?: number;
  sectorLabel?: string;
  isConnecting?: boolean;
  operatingCarrierName?: string;
  operatingFlightNumber?: string;
  arrivalDayOffset?: number;
}

export interface BookingItineraryMeta {
  v: 1;
  tripType: 'oneway' | 'roundway' | 'multicity';
  cabinLabel: string;
  rbd?: string;
  fareBasis?: string;
  carryOn: string;
  checkedBaggage: string;
  refundable: boolean;
  legs: ItineraryLegMeta[];
}

export interface ETicketFareRow {
  label: string;
  amountText: string;
  highlight?: boolean;
}

export interface ETicketReminderItem {
  icon: 'status' | 'id' | 'online' | 'baggage' | 'exit';
  title: string;
  body: string;
}

export interface ETicketPassengerRow {
  name: string;
  type: string;
  ticketNumber: string;
  checkedBaggage: string;
  cabinBaggage: string;
  title?: string;
  paxType: 'ADULT' | 'CHILD' | 'INFANT';
  firstName?: string;
  lastName?: string;
  dob?: string;
  gender?: string;
  nationality?: string;
  passportNumber?: string;
  passportExpiry?: string;
  passportCountry?: string;
  frequentFlyer?: string;
  mealPreference?: string;
  seatPreference?: string;
  documentSummaryLines: string[];
}

export interface ETicketViewModel {
  fileName: string;
  withPrice: boolean;
  isReleased: boolean;
  agencyName: string;
  agencyTagline: string;
  agencyAgentId: string;
  agencyAddress: string;
  agencyPhone: string;
  agencyEmail: string;
  agencyContact: string;
  routeHeadline: string;
  bannerRouteText: string;
  summaryRouteText: string;
  terminalRouteCorridor: string;
  stopsSummaryText: string;
  totalDistanceKm: number;
  totalDistanceText: string;
  cabinDisplayText: string;
  journeyDateText: string;
  bookingDateText: string;
  bookingDateTimeText: string;
  statusBadge: string;
  statusWord: string;
  metadataCells: Array<{ label: string; value: string; highlight?: boolean }>;
  passengers: ETicketPassengerRow[];
  legs: ItineraryLegMeta[];
  fareSummary: {
    paxTypeLabel: string;
    paxCount: number;
    baseFareText: string;
    tableTaxText: string;
    tableTotalText: string;
    currencyCode: string;
    rows: ETicketFareRow[];
    breakdownLines: Array<{ label: string; amountText: string; isDiscount?: boolean }>;
    grandTotalText: string;
  } | null;
  reminderItems: ETicketReminderItem[];
  reminders: string[];
  importantInfo: string[];
  notesText: string;
  addonsText: string;
}

const BD_DOMESTIC_CODES = new Set(['DAC', 'CXB', 'CGP', 'ZYL', 'SPD', 'JSR', 'BZL', 'RJH']);

const ADDON_DISPLAY_MAP: Record<string, string> = {
  travelInsurance: 'Travel Insurance',
  refundProtection: 'Refund Protection',
  baggageProtection: 'Baggage Protection',
  smsWeather: 'SMS & Weather Alerts',
};

/**
 * jsPDF built-in Helvetica only supports WinAnsi/ASCII glyph metrics cleanly.
 * Any non-WinAnsi Unicode character (like '→', '⇄', '•', '·') causes broken '!'' glyphs
 * and wide-spaced justification overflow. Always normalize strings before measuring/drawing.
 */
export function toPdfSafeText(input: string): string {
  return String(input || '')
    .replace(/[\u2192\u2794\u279C\u27A1]/g, '->')
    .replace(/[\u21C4\u2194]/g, '<->')
    .replace(/[\u00B7\u2022\u2219\u25CF]/g, '|')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/\u00D7/g, 'x')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\x20-\x7E\r\n]/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

function formatAddonsSummaryDisplay(raw: string | undefined): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  return clean
    .split(',')
    .map((part) => {
      const k = part.trim();
      return ADDON_DISPLAY_MAP[k] || k;
    })
    .filter(Boolean)
    .join(', ');
}

function formatDurationCompact(mins: number): string {
  const m = Math.max(0, Math.round(mins || 0));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return h > 0 ? `${h}h ${rem}m` : `${rem}m`;
}

function formatLayoverColon(mins: number): string {
  const m = Math.max(0, Math.round(mins || 0));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return `${h}h:${String(rem).padStart(2, '0')}m`;
}

export function buildFlightItineraryMeta(flight: FlightResult, fare: FlightFareOption): string {
  const legs: ItineraryLegMeta[] = [];

  const pushSegmentsOrLeg = (
    source: {
      airline: string;
      airlineCode: string;
      flightNumber: string;
      aircraft?: string;
      origin: string;
      originCity?: string;
      originAirport?: string;
      originTerminal?: string;
      originTerminalRoad?: string;
      destination: string;
      destinationCity?: string;
      destinationAirport?: string;
      destinationTerminal?: string;
      destinationTerminalRoad?: string;
      departureTime: string;
      arrivalTime: string;
      durationMinutes: number;
      distanceKm?: number;
      stops: number;
      cabinName?: string;
      bookingCode?: string;
      checkedBaggage?: string;
      transitSummary?: string;
      arrivalDayOffset?: number;
      segments?: FlightResult['segments'];
    },
    sectorLabel?: string,
  ) => {
    const segs = source.segments;
    if (segs && segs.length > 0) {
      segs.forEach((seg, idx) => {
        const hasNext = idx < segs.length - 1;
        const layoverMins = seg.layoverMinutesAfter;
        const layoverCity = seg.layoverCity || seg.destinationCity || seg.destination;
        const layoverNote =
          hasNext && (layoverMins || layoverCity)
            ? `Change of plane ${layoverMins ? `${formatLayoverColon(layoverMins)} ` : ''}Layover in ${layoverCity}`
            : undefined;
        const isDomestic = BD_DOMESTIC_CODES.has(seg.origin.toUpperCase()) && BD_DOMESTIC_CODES.has(seg.destination.toUpperCase());
        const origTerm = resolveAirportTerminalAndRoad({
          airportCode: seg.origin,
          airlineCode: seg.airlineCode || source.airlineCode,
          isDomestic,
          liveTerminal: seg.originTerminal || (idx === 0 ? source.originTerminal : undefined),
          isTransitStop: idx > 0,
        });
        const destTerm = resolveAirportTerminalAndRoad({
          airportCode: seg.destination,
          airlineCode: seg.airlineCode || source.airlineCode,
          isDomestic,
          liveTerminal: seg.destinationTerminal || (!hasNext ? source.destinationTerminal : undefined),
          isTransitStop: hasNext,
        });

        const segDistKm =
          typeof seg.distanceKm === 'number' && seg.distanceKm > 0
            ? Math.round(seg.distanceKm)
            : resolveFlightSegmentDistance({
                origin: seg.origin,
                destination: seg.destination,
                durationMinutes: seg.durationMinutes,
              }).distanceKm;

        legs.push({
          airline: seg.airline || source.airline,
          airlineCode: seg.airlineCode || source.airlineCode,
          flightNumber: seg.flightNumber || source.flightNumber,
          aircraft: seg.aircraft || source.aircraft,
          origin: seg.origin,
          originCity: seg.originCity,
          originName: seg.originAirport || seg.originCity,
          originTerminal: seg.originTerminal || origTerm.terminal,
          originTerminalRoad: seg.originTerminalRoad || (idx === 0 ? source.originTerminalRoad : undefined) || origTerm.road,
          destination: seg.destination,
          destinationCity: seg.destinationCity,
          destinationName: seg.destinationAirport || seg.destinationCity,
          destinationTerminal: seg.destinationTerminal || destTerm.terminal,
          destinationTerminalRoad: seg.destinationTerminalRoad || (!hasNext ? source.destinationTerminalRoad : undefined) || destTerm.road,
          departureTime: seg.departureTime,
          arrivalTime: seg.arrivalTime,
          durationMinutes: seg.durationMinutes,
          distanceKm: segDistKm,
          stops: segs.length > 1 ? segs.length - 1 : source.stops,
          cabin: seg.cabinClass || source.cabinName || fare.tierName,
          rbd: seg.bookingCode || source.bookingCode || fare.rbd,
          baggage: seg.baggageChecked || source.checkedBaggage || fare.checkedBaggage,
          layoverNote,
          layoverCity: hasNext ? layoverCity : undefined,
          layoverMinutes: hasNext ? layoverMins : undefined,
          sectorLabel: idx === 0 ? sectorLabel : undefined,
          isConnecting: segs.length > 1,
          operatingCarrierName: seg.operatingCarrierName || undefined,
          operatingFlightNumber: seg.operatingFlightNumber || undefined,
          arrivalDayOffset: !hasNext && source.arrivalDayOffset && source.arrivalDayOffset > 0 ? source.arrivalDayOffset : undefined,
        });
      });
    } else {
      const isDomestic = BD_DOMESTIC_CODES.has(source.origin.toUpperCase()) && BD_DOMESTIC_CODES.has(source.destination.toUpperCase());
      const origTerm = resolveAirportTerminalAndRoad({
        airportCode: source.origin,
        airlineCode: source.airlineCode,
        isDomestic,
        liveTerminal: source.originTerminal,
      });
      const destTerm = resolveAirportTerminalAndRoad({
        airportCode: source.destination,
        airlineCode: source.airlineCode,
        isDomestic,
        liveTerminal: source.destinationTerminal,
      });
      const legDistKm =
        typeof source.distanceKm === 'number' && source.distanceKm > 0
          ? Math.round(source.distanceKm)
          : resolveFlightSegmentDistance({
              origin: source.origin,
              destination: source.destination,
              durationMinutes: source.durationMinutes,
            }).distanceKm;

      legs.push({
        airline: source.airline,
        airlineCode: source.airlineCode,
        flightNumber: source.flightNumber,
        aircraft: source.aircraft,
        origin: source.origin,
        originCity: source.originCity,
        originName: source.originAirport || source.originCity,
        originTerminal: source.originTerminal || origTerm.terminal,
        originTerminalRoad: source.originTerminalRoad || origTerm.road,
        destination: source.destination,
        destinationCity: source.destinationCity,
        destinationName: source.destinationAirport || source.destinationCity,
        destinationTerminal: source.destinationTerminal || destTerm.terminal,
        destinationTerminalRoad: source.destinationTerminalRoad || destTerm.road,
        departureTime: source.departureTime,
        arrivalTime: source.arrivalTime,
        durationMinutes: source.durationMinutes,
        distanceKm: legDistKm,
        stops: source.stops,
        cabin: source.cabinName || fare.tierName,
        rbd: source.bookingCode || fare.rbd,
        baggage: source.checkedBaggage || fare.checkedBaggage,
        layoverNote: source.transitSummary,
        sectorLabel,
        isConnecting: source.stops > 0,
        arrivalDayOffset: source.arrivalDayOffset && source.arrivalDayOffset > 0 ? source.arrivalDayOffset : undefined,
      });
    }
  };

  if (flight.multiLegs && flight.multiLegs.length > 0) {
    flight.multiLegs.forEach((lg, idx) => {
      pushSegmentsOrLeg(lg, idx > 0 ? `Flight Sector ${idx + 1}` : undefined);
    });
  } else {
    pushSegmentsOrLeg(flight);
    if (flight.returnLeg) {
      pushSegmentsOrLeg(flight.returnLeg, 'Return Flight');
    }
  }

  const meta: BookingItineraryMeta = {
    v: 1,
    tripType:
      flight.tripType ??
      (flight.multiLegs?.length ? 'multicity' : flight.returnLeg ? 'roundway' : 'oneway'),
    cabinLabel: fare.tierName,
    rbd: fare.rbd,
    fareBasis: fare.fareBasis,
    carryOn: fare.carryOn || '7 kg Cabin',
    checkedBaggage: fare.checkedBaggage || '20 kg Checked',
    refundable: fare.refundable,
    legs: legs.slice(0, 8),
  };

  let encoded = JSON.stringify(meta);
  if (encoded.length > 2250) {
    // Strip redundant road strings first; buildETicketViewModel re-hydrates roads locally
    meta.legs = meta.legs.map((lg) => ({
      ...lg,
      originTerminalRoad: undefined,
      destinationTerminalRoad: undefined,
      originName: lg.originName?.slice(0, 36),
      destinationName: lg.destinationName?.slice(0, 36),
      layoverNote: lg.layoverNote?.slice(0, 62),
    }));
    encoded = JSON.stringify(meta);
  }
  if (encoded.length > 2350) {
    meta.legs = meta.legs.slice(0, 6).map((lg) => ({
      ...lg,
      originTerminalRoad: undefined,
      destinationTerminalRoad: undefined,
      originName: lg.originName?.slice(0, 26),
      destinationName: lg.destinationName?.slice(0, 26),
      layoverNote: lg.layoverNote?.slice(0, 48),
    }));
    encoded = JSON.stringify(meta);
  }
  if (encoded.length > 2350) {
    meta.legs = meta.legs.map((lg) => ({
      ...lg,
      distanceKm: undefined,
    }));
    encoded = JSON.stringify(meta);
  }
  return encoded.slice(0, 2380);
}

export function parseItineraryMeta(raw?: string): BookingItineraryMeta | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as BookingItineraryMeta;
    if (parsed && parsed.v === 1 && Array.isArray(parsed.legs) && parsed.legs.length > 0) {
      return parsed;
    }
  } catch {
    // fallback cleanly
  }
  return null;
}

function formatShortDate(val: string | number | undefined): string {
  if (!val) return new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatDateTime24(val: string | number | undefined): string {
  if (!val) return formatShortDate(val);
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  const datePart = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${datePart}, ${hh}:${mm}`;
}

function formatSegmentDateTime(raw: string, fallbackDate?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return fallbackDate ? formatShortDate(fallbackDate) : 'Scheduled';

  const clockOnly = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  const normalizedInput =
    clockOnly && fallbackDate
      ? `${fallbackDate.slice(0, 10)}T${clockOnly[1].padStart(2, '0')}:${clockOnly[2]}:00`
      : trimmed.match(/^\d{4}-\d{2}-\d{2}\s+\d{1,2}:\d{2}/)
        ? trimmed.replace(/\s+/, 'T')
        : trimmed;

  const d = new Date(normalizedInput);
  if (Number.isNaN(d.getTime())) {
    return trimmed;
  }
  const weekday = d.toLocaleDateString('en-US', { weekday: 'short' });
  const day = d.toLocaleDateString('en-GB', { day: '2-digit' });
  const month = d.toLocaleDateString('en-US', { month: 'short' });
  const year = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${weekday} ${day} ${month} ${year}, ${hh}:${mm}`;
}

function normalizeBaggageLabel(val: string): string {
  const clean = (val || '').trim();
  return clean || '20 kg Checked';
}

function buildAirportChain(legs: ItineraryLegMeta[], booking: Booking): string {
  if (legs.length === 0) {
    return booking.origin && booking.destination ? `${booking.origin}-${booking.destination}` : booking.title;
  }
  const codes: string[] = [];
  for (const leg of legs) {
    if (leg.origin && codes[codes.length - 1] !== leg.origin) {
      codes.push(leg.origin);
    }
    if (leg.destination && codes[codes.length - 1] !== leg.destination) {
      codes.push(leg.destination);
    }
  }
  return codes.join('-');
}

function buildTerminalRouteCorridor(legs: ItineraryLegMeta[]): string {
  if (legs.length === 0) return '';
  const stops: string[] = [];
  legs.forEach((leg, idx) => {
    const startLabel = `${leg.origin}${leg.originTerminal ? ` (${leg.originTerminal})` : ''}`;
    if (idx === 0 || stops[stops.length - 1] !== startLabel) {
      stops.push(startLabel);
    }
    const endLabel = `${leg.destination}${leg.destinationTerminal ? ` (${leg.destinationTerminal})` : ''}`;
    if (stops[stops.length - 1] !== endLabel) {
      stops.push(endLabel);
    }
  });
  return stops.join(' -> ');
}

function formatNumericAmount(
  amountUsd: number,
  displayCurrency: string,
  exchangeRateBdt: number,
  sourceCurrency: string,
): number {
  const safe = Number(amountUsd) || 0;
  if (sourceCurrency === 'USD' && displayCurrency === 'BDT') {
    return Math.round(safe * (exchangeRateBdt || 120) * 100) / 100;
  }
  if (sourceCurrency === 'BDT' && displayCurrency === 'USD') {
    return Math.round((safe / (exchangeRateBdt || 120)) * 100) / 100;
  }
  return Math.round(safe * 100) / 100;
}

function buildPassengerDocLines(p: {
  paxType?: 'ADULT' | 'CHILD' | 'INFANT';
  dob?: string;
  gender?: string;
  nationality?: string;
  passportNumber?: string;
  passportExpiry?: string;
  passportCountry?: string;
  frequentFlyer?: string;
  mealPreference?: string;
  seatPreference?: string;
}): string[] {
  const lines: string[] = [];
  if (p.paxType === 'INFANT') {
    lines.push('Traveler Status: Infant on Lap (Under 2 yrs · Accompanied by Adult)');
  }
  const line1Parts: string[] = [];
  if (p.dob) line1Parts.push(`DOB: ${p.dob}`);
  if (p.gender) line1Parts.push(`Gender: ${p.gender}`);
  if (p.nationality) line1Parts.push(`Nationality: ${p.nationality}`);
  if (line1Parts.length > 0) lines.push(line1Parts.join('  |  '));

  const line2Parts: string[] = [];
  if (p.passportNumber) line2Parts.push(`Passport / NID: ${p.passportNumber}`);
  if (p.passportExpiry) line2Parts.push(`Passport Expiry: ${p.passportExpiry}`);
  if (p.passportCountry) line2Parts.push(`Issuing Country: ${p.passportCountry}`);
  if (line2Parts.length > 0) lines.push(line2Parts.join('  |  '));

  const line3Parts: string[] = [];
  if (p.frequentFlyer) line3Parts.push(`Freq. Flyer: ${p.frequentFlyer}`);
  if (p.mealPreference) line3Parts.push(`Meal: ${p.mealPreference}`);
  if (p.seatPreference) line3Parts.push(`Seat: ${p.seatPreference}`);
  if (line3Parts.length > 0) lines.push(line3Parts.join('  |  '));

  return lines;
}

export function buildETicketViewModel(
  booking: Booking,
  settings: Pick<
    BusinessSettings,
    'companyName' | 'brandShortName' | 'officeAddress1' | 'supportPhone' | 'supportEmail' | 'defaultCurrency' | 'exchangeRateBdt'
  >,
  options: {
    withPrice: boolean;
    forceShowUnmasked?: boolean;
    displayCurrency?: string;
    exchangeRateBdt?: number;
  },
): ETicketViewModel {
  const meta = parseItineraryMeta(booking.itineraryMeta);
  const ready = options.forceShowUnmasked ? true : isCustomerTicketReady(booking);
  const ticketDisplay = getCustomerTicketDisplay(booking);

  const resPnr = ready ? booking.reservationPnr || booking.externalRef || 'Assigned' : 'Pending issuance';
  const airPnr = ready ? booking.airlinePnr || 'Assigned' : 'Pending issuance';
  const tktNum = ready ? ticketDisplay.ticketNumber || booking.ticketNumber || 'Assigned' : 'Pending issuance';

  const cabinLabel = meta?.cabinLabel || booking.subtitle?.split('·')[1]?.trim() || 'Economy';
  const checkedBaggage = meta?.checkedBaggage || '20 kg Checked';
  const cabinBaggage = meta?.carryOn || '7 kg Cabin';

  const fallbackCode = resolveAirlineCodeForBooking({
    airlineName: booking.title,
    flightNumber: booking.subtitle,
    title: booking.title,
    subtitle: booking.subtitle,
    provider: booking.provider,
  });
  const fallbackMeta = findAirlineByCode(fallbackCode);

  const rawLegs: ItineraryLegMeta[] =
    meta?.legs && meta.legs.length > 0
      ? meta.legs
      : [
          {
            airline:
              (booking.title.split('(')[0]?.trim() && !booking.title.includes('->')
                ? booking.title.split('(')[0]?.trim()
                : fallbackMeta?.name) ||
              booking.provider ||
              'Operating Carrier',
            airlineCode: fallbackCode,
            flightNumber: booking.subtitle?.split('·')[0]?.trim() || booking.bookingRef,
            origin: booking.origin || 'DAC',
            originCity: booking.origin || 'Dhaka',
            originName: booking.origin ? `${booking.origin} International Airport` : 'Origin Airport',
            destination: booking.destination || 'DXB',
            destinationCity: booking.destination || 'Destination',
            destinationName: booking.destination ? `${booking.destination} International Airport` : 'Destination Airport',
            departureTime: booking.checkInDate ? `${booking.checkInDate} 10:00` : 'Scheduled',
            arrivalTime: booking.checkOutDate ? `${booking.checkOutDate} 14:00` : 'See Carrier Schedule',
            durationMinutes: 180,
            stops: 0,
            cabin: cabinLabel,
            rbd: meta?.rbd,
            baggage: checkedBaggage,
            isConnecting: false,
          },
        ];

  // Hydrate missing airline codes/names plus airport terminal & road access dynamically
  const legs: ItineraryLegMeta[] = rawLegs.map((lg, idx) => {
    const resolvedAirlineCode = resolveAirlineCodeForBooking({
      airlineCode: lg.airlineCode,
      airlineName: lg.airline,
      flightNumber: lg.flightNumber,
      title: booking.title,
      subtitle: booking.subtitle,
      provider: booking.provider,
    });
    const airlineDirectoryMatch = findAirlineByCode(resolvedAirlineCode);
    const resolvedAirlineName =
      lg.airline &&
      !['Operating Carrier', 'Global Carrier', 'MTI Admin Desk', 'MTI Manager Desk'].includes(lg.airline.trim())
        ? lg.airline
        : airlineDirectoryMatch?.name || lg.airline || 'Operating Carrier';

    const isDom =
      BD_DOMESTIC_CODES.has((lg.origin || '').toUpperCase()) &&
      BD_DOMESTIC_CODES.has((lg.destination || '').toUpperCase());
    const origTerm = resolveAirportTerminalAndRoad({
      airportCode: lg.origin,
      airlineCode: resolvedAirlineCode,
      isDomestic: isDom,
      liveTerminal: lg.originTerminal,
      isTransitStop: idx > 0 && Boolean(lg.isConnecting) && !lg.sectorLabel,
    });
    const destTerm = resolveAirportTerminalAndRoad({
      airportCode: lg.destination,
      airlineCode: resolvedAirlineCode,
      isDomestic: isDom,
      liveTerminal: lg.destinationTerminal,
      isTransitStop: idx < rawLegs.length - 1 && Boolean(lg.layoverCity || lg.layoverMinutes),
    });
    const legDist = resolveFlightSegmentDistance({
      origin: lg.origin,
      destination: lg.destination,
      durationMinutes: lg.durationMinutes,
      liveDistanceKm: lg.distanceKm && lg.distanceKm > 0 ? lg.distanceKm : undefined,
    });
    return {
      ...lg,
      airline: resolvedAirlineName,
      airlineCode: resolvedAirlineCode,
      distanceKm: legDist.distanceKm,
      originTerminal: lg.originTerminal || origTerm.terminal,
      originTerminalRoad: lg.originTerminalRoad || origTerm.road,
      destinationTerminal: lg.destinationTerminal || destTerm.terminal,
      destinationTerminalRoad: lg.destinationTerminalRoad || destTerm.road,
    };
  });

  const totalDistanceKm = legs.reduce((sum, lg) => sum + (Number(lg.distanceKm) || 0), 0);
  const totalDistanceText = formatFlightDistance(totalDistanceKm);

  const routeHeadline =
    booking.origin && booking.destination ? `${booking.origin} -> ${booking.destination}` : booking.title;
  const airportChain = buildAirportChain(legs, booking);
  const terminalRouteCorridor = buildTerminalRouteCorridor(legs);
  const journeyDateText = formatShortDate(booking.checkInDate);
  const bannerRouteText = `${airportChain}  |  ${journeyDateText}`;

  const summaryOrigin = booking.origin || legs[0]?.origin || 'DAC';
  const summaryDestination = booking.destination || legs[legs.length - 1]?.destination || 'DXB';
  const summaryRouteText = `${summaryOrigin} - ${summaryDestination}`;
  const isMultiSectorTrip = meta?.tripType === 'roundway' || meta?.tripType === 'multicity';
  const totalStops = isMultiSectorTrip
    ? legs.filter((lg) => Boolean(lg.layoverCity || lg.layoverMinutes)).length
    : legs.length > 1
      ? legs.length - 1
      : Math.max(0, legs[0]?.stops ?? 0);
  const stopsSummaryText =
    isMultiSectorTrip && totalStops === 0
      ? 'Direct Sectors'
      : totalStops === 0
        ? 'Non-Stop'
        : `${totalStops} ${totalStops === 1 ? 'Stop' : 'Stops'}`;
  const cabinDisplayText = cabinLabel.toLowerCase().includes('class') ? cabinLabel : `${cabinLabel} Class`;

  const structuredPassengers = Array.isArray(booking.passengers) ? booking.passengers : [];
  const paxCount = Math.max(1, booking.travelersCount || 1, structuredPassengers.length);
  const ticketParts = tktNum.includes(',') ? tktNum.split(',').map((s) => s.trim()) : [tktNum];

  const rawPaxTicketList = structuredPassengers.map((p) => p?.ticketNumber?.trim() || '');
  const hasAnyStructuredPaxTicket = rawPaxTicketList.some(Boolean);
  const passengers: ETicketPassengerRow[] = Array.from({ length: paxCount }, (_, idx) => {
    const rawPax = structuredPassengers[idx];
    const displayFullName = rawPax
      ? [rawPax.title, rawPax.firstName, rawPax.lastName].filter(Boolean).join(' ').trim()
      : idx === 0
        ? booking.customerName
        : `${booking.customerName} (Traveler ${idx + 1})`;
    const paxType = rawPax?.paxType || 'ADULT';
    const docFields = {
      dob: rawPax?.dob?.trim() || undefined,
      gender: rawPax?.gender?.trim() || undefined,
      nationality: rawPax?.nationality?.trim() || undefined,
      passportNumber: rawPax?.passportNumber?.trim() || undefined,
      passportExpiry: rawPax?.passportExpiry?.trim() || undefined,
      passportCountry: rawPax?.passportCountry?.trim() || undefined,
      frequentFlyer: rawPax?.frequentFlyer?.trim() || undefined,
      mealPreference: rawPax?.mealPreference?.trim() || undefined,
      seatPreference: rawPax?.seatPreference?.trim() || undefined,
    };

    const resolvedPaxTicket = ready
      ? rawPax?.ticketNumber?.trim() ||
        ticketParts[idx] ||
        (!hasAnyStructuredPaxTicket ? ticketParts[0] : '') ||
        'Pending issuance'
      : 'Pending issuance';

    return {
      name: (displayFullName || booking.customerName || `TRAVELER ${idx + 1}`).toUpperCase(),
      type: paxType,
      paxType,
      title: rawPax?.title,
      firstName: rawPax?.firstName,
      lastName: rawPax?.lastName,
      ...docFields,
      ticketNumber: resolvedPaxTicket,
      checkedBaggage: normalizeBaggageLabel(checkedBaggage),
      cabinBaggage: normalizeBaggageLabel(cabinBaggage),
      documentSummaryLines: buildPassengerDocLines({ paxType, ...docFields }),
    };
  });

  const adultCount = passengers.filter((p) => p.paxType === 'ADULT').length;
  const childCount = passengers.filter((p) => p.paxType === 'CHILD').length;
  const infantCount = passengers.filter((p) => p.paxType === 'INFANT').length;
  const paxSummaryParts: string[] = [];
  if (adultCount > 0) paxSummaryParts.push(`${adultCount} Adult${adultCount > 1 ? 's' : ''}`);
  if (childCount > 0) paxSummaryParts.push(`${childCount} Child${childCount > 1 ? 'ren' : ''}`);
  if (infantCount > 0) paxSummaryParts.push(`${infantCount} Infant${infantCount > 1 ? 's' : ''}`);
  const paxSummaryLabel =
    paxSummaryParts.length > 0
      ? paxSummaryParts.join(', ')
      : `${paxCount} ${paxCount === 1 ? 'Person' : 'Persons'}`;

  const dispCurr = options.displayCurrency || settings.defaultCurrency || booking.currency || 'BDT';
  const rate = options.exchangeRateBdt || settings.exchangeRateBdt || 120;
  const srcCurr = booking.currency || 'USD';
  const fmt = (amt: number) => formatMoneyDisplay(amt, dispCurr, rate, srcCurr);
  const fmtRawNumber = (amt: number) =>
    formatNumericAmount(amt, dispCurr, rate, srcCurr).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const formattedAddons = formatAddonsSummaryDisplay(booking.addonsSummary);
  const fareRows: ETicketFareRow[] = [];
  const breakdownLines: Array<{ label: string; amountText: string; isDiscount?: boolean }> = [];
  if (options.withPrice) {
    fareRows.push({
      label: `Base Fare (${paxCount} Traveler${paxCount > 1 ? 's' : ''})`,
      amountText: fmt(booking.baseAmount),
    });
    fareRows.push({ label: 'Service Fee & Agency Handling', amountText: fmt(booking.markupAmount) });
    fareRows.push({ label: 'Airport & Government Taxes', amountText: fmt(booking.taxAmount) });
    if ((booking.discountAmount ?? 0) > 0) {
      const isAgentDisc = /AGENT-/i.test(booking.promoCode || '');
      fareRows.push({
        label: isAgentDisc
          ? booking.promoCode?.includes('+')
            ? `Agent & Promo Discount (${booking.promoCode})`
            : `Agent Discount on Base (${booking.promoCode})`
          : `Promotional Savings${booking.promoCode ? ` (${booking.promoCode})` : ''}`,
        amountText: `-${fmt(booking.discountAmount ?? 0)}`,
        highlight: true,
      });
    }

    breakdownLines.push({
      label: formattedAddons ? `Add-ons (${formattedAddons})` : 'Service & Agency Handling',
      amountText: `${fmtRawNumber(booking.markupAmount)} ${dispCurr}`,
    });
    breakdownLines.push({
      label: 'AIT & Airport Taxes',
      amountText: `${fmtRawNumber(booking.taxAmount)} ${dispCurr}`,
    });
    if ((booking.discountAmount ?? 0) > 0) {
      const isAgentDisc = /AGENT-/i.test(booking.promoCode || '');
      breakdownLines.push({
        label: isAgentDisc
          ? `Agent Discount${booking.promoCode ? ` (${booking.promoCode})` : ''}`
          : `Discount${booking.promoCode ? ` (${booking.promoCode})` : ''}`,
        amountText: `- ${fmtRawNumber(booking.discountAmount ?? 0)} ${dispCurr}`,
        isDiscount: true,
      });
    }
  }

  const bookingDateTimeText = formatDateTime24(booking.createdAt);
  const reminderItems: ETicketReminderItem[] = [
    {
      icon: 'status',
      title: 'Flight Status:',
      body: "Before your flight, please check your updated flight status by inputting airline PNR on the airline website or by calling the airline's customer support.",
    },
    {
      icon: 'id',
      title: 'Government ID:',
      body: 'Please carry a government issued photo ID card (passport or national ID) with your e-ticket for verification during check-in.',
    },
    {
      icon: 'online',
      title: 'Online Check-in:',
      body: 'Airline websites usually have online check-in available 24 to 48 hours before departure, which can be used as required.',
    },
    {
      icon: 'baggage',
      title: 'Baggage Drop:',
      body: 'Please ensure you arrive at the Check-in Bag Drop counter before it closes for document verification and to check in your baggage.',
    },
    {
      icon: 'exit',
      title: 'Emergency Exit:',
      body: 'Passengers occupying seats in the emergency exit row are required to adhere to safety regulations and fulfill necessary requirements.',
    },
  ];

  const agencyPhone = settings.supportPhone || '+88 09678 332211';
  const agencyEmail = settings.supportEmail || 'info@malihatravels.com';
  const grandTotalNumber = formatNumericAmount(booking.totalAmount, dispCurr, rate, srcCurr);

  return {
    fileName: `E-Ticket-${booking.bookingRef}${options.withPrice ? '-with-price' : ''}.pdf`,
    withPrice: options.withPrice,
    isReleased: ready,
    agencyName: (settings.companyName || 'Maliha Travels International').toUpperCase(),
    agencyTagline: `${settings.brandShortName || 'MTI'} | IATA Accredited Travel Concierge`,
    agencyAgentId: 'Agent ID: MTI-IATA-001077 | Airways & Holidays',
    agencyAddress: settings.officeAddress1 || 'Banani Experience Center, House 58, Road 6 & 11, Dhaka',
    agencyPhone,
    agencyEmail,
    agencyContact: `Hotline: ${agencyPhone}  |  Email: ${agencyEmail}`,
    routeHeadline,
    bannerRouteText,
    summaryRouteText,
    terminalRouteCorridor,
    stopsSummaryText,
    totalDistanceKm,
    totalDistanceText,
    cabinDisplayText,
    journeyDateText,
    bookingDateText: formatShortDate(booking.createdAt),
    bookingDateTimeText,
    statusBadge:
      booking.ticketServiceType &&
      booking.ticketServiceType !== 'none' &&
      booking.ticketServiceStatus === 'completed'
        ? `${booking.status.toUpperCase()} / ${
            booking.ticketServiceType === 'void'
              ? 'TICKET VOIDED'
              : booking.ticketServiceType === 'refund'
                ? 'REFUND COMPLETED'
                : 'REISSUED E-TICKET'
          }`
        : booking.ticketServiceType &&
            booking.ticketServiceType !== 'none' &&
            booking.ticketServiceStatus &&
            booking.ticketServiceStatus !== 'none'
          ? `${booking.status.toUpperCase()} / ${booking.ticketServiceType.toUpperCase()} ${booking.ticketServiceStatus.toUpperCase()}`
          : `${booking.status.toUpperCase()} / ${ready ? (booking.ticketDeliveryStatus === 'delivered' ? 'E-TICKET DELIVERED' : 'PNR ISSUED') : 'AWAITING DESK ISSUANCE'}`,
    statusWord: booking.status.toUpperCase(),
    metadataCells: [
      { label: 'BOOKING REFERENCE', value: booking.bookingRef, highlight: true },
      { label: 'RESERVATION PNR', value: resPnr, highlight: true },
      { label: 'AIRLINE PNR', value: airPnr, highlight: true },
      { label: 'BOOKING DATE', value: bookingDateTimeText },
      { label: 'JOURNEY DATE', value: journeyDateText },
      { label: 'PASSENGERS', value: paxSummaryLabel },
      { label: 'CABIN CLASS', value: meta?.rbd ? `${cabinLabel} (${meta.rbd})` : cabinLabel },
      { label: 'PAYMENT STATUS', value: booking.paymentStatus.toUpperCase() },
      { label: 'REFUNDABLE', value: meta ? (meta.refundable ? 'Yes' : 'Restricted') : 'As per Rule' },
    ],
    passengers,
    legs,
    fareSummary: options.withPrice
      ? {
          paxTypeLabel: paxSummaryParts.length > 0 ? paxSummaryParts.join(' / ').toUpperCase() : 'ADULT',
          paxCount,
          baseFareText: fmtRawNumber(booking.baseAmount),
          tableTaxText: fmtRawNumber(booking.taxAmount),
          tableTotalText: fmtRawNumber(booking.baseAmount + booking.taxAmount),
          currencyCode: dispCurr,
          rows: fareRows,
          breakdownLines,
          grandTotalText: `${grandTotalNumber.toLocaleString('en-US', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })} ${dispCurr}`,
        }
      : null,
    reminderItems,
    reminders: reminderItems.map((r, i) => `${i + 1}. ${r.title} ${r.body}`),
    importantInfo: [
      'This electronic ticket receipt / itinerary serves as your documentation for your electronic ticket and is an integral part of your contract of carriage. Your electronic ticket is securely stored in the airline computer reservation system. You may be required to present this receipt when entering the airport or to demonstrate return or onward travel to customs and immigration officials.',
      "We advise you to complete the check-in process 2-3 hours before your flight's departure time. Boarding typically commences at least 35 minutes prior to the scheduled departure, with gates closing 15 minutes before departure. Please consult the departure airport for any regulations concerning the transportation of liquids, aerosols, and gels in your hand baggage.",
    ],
    notesText: toPdfSafeText(
      [
        booking.notes || '',
        booking.ticketServiceType &&
        booking.ticketServiceType !== 'none' &&
        booking.ticketServiceStatus &&
        booking.ticketServiceStatus !== 'none'
          ? `After-Sales (${booking.ticketServiceType.toUpperCase()} - ${booking.ticketServiceStatus.toUpperCase()}): ${
              booking.ticketServiceDeskNote || booking.ticketServiceReason || ''
            }${
              booking.ticketServiceFee && booking.ticketServiceFee > 0
                ? ` · Fee USD ${booking.ticketServiceFee}`
                : ''
            }`
          : '',
      ]
        .filter(Boolean)
        .join(' | '),
    ),
    addonsText: formattedAddons,
  };
}

// ============================================================================
// Browser Raster Logo Preloader (Local /assets/airlines + CDN Fallback)
// ============================================================================

async function loadImageAsPngDataUrl(url: string, timeoutMs = 1800): Promise<string | null> {
  if (typeof window === 'undefined' || typeof Image === 'undefined' || typeof document === 'undefined') {
    return null;
  }

  const isCrossOrigin = /^https?:\/\//i.test(url) && !url.startsWith(window.location.origin);

  return new Promise<string | null>((resolve) => {
    let settled = false;
    const img = new Image();
    if (isCrossOrigin) {
      img.crossOrigin = 'anonymous';
    }

    const finish = (val: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(val);
    };

    const timer = window.setTimeout(() => finish(null), timeoutMs);

    img.onload = () => {
      try {
        const isSvgUrl = /\.svg(\?|$)/i.test(url);
        const natW = img.naturalWidth || img.width || (isSvgUrl ? 256 : 128);
        const natH = img.naturalHeight || img.height || (isSvgUrl ? 256 : 128);
        if (natW <= 1 || natH <= 1) {
          finish(null);
          return;
        }
        const size = 256;
        const padding = 12;
        const maxDraw = size - padding * 2;
        const ratio = Math.min(maxDraw / natW, maxDraw / natH);
        const drawW = natW * ratio;
        const drawH = natH * ratio;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(img, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);

        // Ensure CDN did not serve a blank/100% transparent image
        try {
          const sample = ctx.getImageData(0, 0, size, size).data;
          let visiblePixels = 0;
          for (let i = 3; i < sample.length; i += 16) {
            if (sample[i] > 10) {
              visiblePixels++;
              if (visiblePixels >= 12) break;
            }
          }
          if (visiblePixels < 4) {
            finish(null);
            return;
          }
        } catch {
          finish(null);
          return;
        }

        const pngDataUrl = canvas.toDataURL('image/png');
        finish(pngDataUrl);
      } catch {
        finish(null);
      }
    };

    img.onerror = () => finish(null);
    img.src = url;
  });
}

function renderFallbackAirlineCrestDataUrl(code: string): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const clean = (code || 'MT').trim().toUpperCase().slice(0, 3);
    const size = 160;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Navy rounded airline crest background with gold wing stripe
    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#00026E');
    grad.addColorStop(1, '#1D4ED8');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(4, 4, size - 8, size - 8, 24);
    ctx.fill();

    ctx.strokeStyle = '#FCCD03';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Tailfin silhouette in top-right accent
    ctx.fillStyle = 'rgba(252, 205, 3, 0.92)';
    ctx.beginPath();
    ctx.moveTo(size * 0.56, 22);
    ctx.lineTo(size * 0.86, 22);
    ctx.lineTo(size * 0.72, size * 0.44);
    ctx.lineTo(size * 0.48, size * 0.44);
    ctx.closePath();
    ctx.fill();

    // Subtle white wing swoosh
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(20, size * 0.78);
    ctx.quadraticCurveTo(size * 0.5, size * 0.62, size - 20, size * 0.82);
    ctx.stroke();

    // Bold IATA Carrier Code
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${clean.length > 2 ? 46 : 56}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(clean, size / 2, size * 0.62);

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

async function preloadAirlineLogos(codes: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (typeof window === 'undefined') return map;

  const uniqueCodes = Array.from(
    new Set(
      codes
        .map((c) => resolveAirlineCodeForBooking({ airlineCode: c }))
        .map((c) => (c || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, ''))
        .filter(Boolean),
    ),
  );

  await Promise.all(
    uniqueCodes.map(async (clean) => {
      const paths = getAirlineLogoPaths(clean);
      const localKnown = hasLocalAirlineLogo(clean);
      const isAirAstra = clean === '2A';
      const candidates = Array.from(
        new Set([
          ...(localKnown
            ? isAirAstra
              ? [`/assets/airlines/2A.svg?v=2026`]
              : [
                  `/assets/airlines/${clean}.svg?v=2026`,
                  `/assets/airlines/${clean}.png?v=2026`,
                ]
            : []),
          `/api/airline-logo/${clean}?v=2026`,
          ...(isAirAstra ? [] : [paths.cdnPrimary, paths.cdnSecondary]),
        ]),
      );

      for (const candidate of candidates) {
        const dataUrl = await loadImageAsPngDataUrl(candidate);
        if (dataUrl) {
          map.set(clean, dataUrl);
          return;
        }
      }

      const crest = renderFallbackAirlineCrestDataUrl(clean);
      if (crest) {
        map.set(clean, crest);
      }
    }),
  );

  return map;
}

// ============================================================================
// Pure Vector PDF Icons & Safe WinAnsi Text Helpers
// ============================================================================

type JsPdfInstance = InstanceType<typeof import('jspdf').jsPDF>;

function safeSplit(doc: JsPdfInstance, text: string, maxWidthMm: number): string[] {
  const safe = toPdfSafeText(text);
  if (!safe) return [];
  return doc.splitTextToSize(safe, maxWidthMm) as string[];
}

function safeText(
  doc: JsPdfInstance,
  text: string | string[],
  x: number,
  y: number,
  align?: 'left' | 'center' | 'right',
) {
  const payload = Array.isArray(text)
    ? text.map((t) => toPdfSafeText(t))
    : toPdfSafeText(text);
  doc.text(payload, x, y, {
    align: align ?? 'left',
    charSpace: 0,
  });
}

function drawSupportHeadsetBadge(doc: JsPdfInstance, cx: number, cy: number, r: number) {
  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(245, 158, 11);
  doc.setLineWidth(0.35);
  doc.circle(cx, cy, r, 'FD');

  doc.setDrawColor(30, 34, 87);
  doc.setLineWidth(0.5);
  doc.circle(cx, cy - 0.3, r * 0.48, 'S');
  doc.setFillColor(30, 34, 87);
  doc.roundedRect(cx - r * 0.58, cy - 0.4, 1.3, 2.3, 0.4, 0.4, 'F');
  doc.roundedRect(cx + r * 0.34, cy - 0.4, 1.3, 2.3, 0.4, 0.4, 'F');
}

function drawPlaneGlyph(
  doc: JsPdfInstance,
  cx: number,
  cy: number,
  scale: number,
  color: [number, number, number],
) {
  doc.setDrawColor(color[0], color[1], color[2]);
  doc.setFillColor(color[0], color[1], color[2]);
  doc.setLineWidth(0.35);

  doc.line(cx - 2.2 * scale, cy, cx + 2.2 * scale, cy);
  doc.triangle(
    cx + 1.5 * scale,
    cy - 0.55 * scale,
    cx + 2.5 * scale,
    cy,
    cx + 1.5 * scale,
    cy + 0.55 * scale,
    'F',
  );
  doc.triangle(
    cx - 0.6 * scale,
    cy - 2.1 * scale,
    cx + 0.8 * scale,
    cy,
    cx - 0.3 * scale,
    cy,
    'F',
  );
  doc.triangle(
    cx - 0.6 * scale,
    cy + 2.1 * scale,
    cx + 0.8 * scale,
    cy,
    cx - 0.3 * scale,
    cy,
    'F',
  );
  doc.triangle(
    cx - 2.1 * scale,
    cy - 1.1 * scale,
    cx - 1.2 * scale,
    cy,
    cx - 2.1 * scale,
    cy,
    'F',
  );
}

function drawCarrierBadgeBox(
  doc: JsPdfInstance,
  x: number,
  y: number,
  code: string,
  logoDataUrl?: string,
  boxSize = 11,
) {
  if (logoDataUrl) {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.32);
    doc.roundedRect(x, y, boxSize, boxSize, 1.5, 1.5, 'FD');
    try {
      doc.addImage(logoDataUrl, 'PNG', x + 0.7, y + 0.7, boxSize - 1.4, boxSize - 1.4);
      return;
    } catch {
      // fall back cleanly to vector airline tailfin badge
    }
  }

  doc.setFillColor(0, 2, 110);
  doc.setDrawColor(252, 205, 3);
  doc.setLineWidth(0.38);
  doc.roundedRect(x, y, boxSize, boxSize, 1.5, 1.5, 'FD');

  doc.setFillColor(252, 205, 3);
  doc.triangle(
    x + boxSize * 0.56,
    y + 1.2,
    x + boxSize - 1.2,
    y + 1.2,
    x + boxSize * 0.72,
    y + boxSize * 0.42,
    'F',
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(boxSize >= 10 ? 7.4 : 6.2);
  doc.setTextColor(255, 255, 255);
  safeText(doc, (code || 'MT').slice(0, 2).toUpperCase(), x + boxSize / 2, y + boxSize * 0.72, 'center');
}

function drawTicketSpectrumBar(doc: JsPdfInstance, width: number, y = 0, height = 2.8) {
  const stops: Array<[number, number, number]> = [
    [0, 2, 110],
    [37, 99, 235],
    [14, 165, 233],
    [16, 185, 129],
    [252, 205, 3],
    [245, 158, 11],
  ];
  const segW = width / stops.length;
  stops.forEach((rgb, i) => {
    doc.setFillColor(rgb[0], rgb[1], rgb[2]);
    doc.rect(i * segW, y, segW + 0.4, height, 'F');
  });
}

function drawTicketStatusSeal(
  doc: JsPdfInstance,
  cx: number,
  cy: number,
  topText: string,
  centerText: string,
  bottomText: string,
  isConfirmed: boolean,
) {
  const ring = isConfirmed ? [16, 185, 129] : [245, 158, 11];
  const fill = isConfirmed ? [6, 78, 59] : [120, 53, 15];
  const accent = [252, 205, 3];

  doc.setFillColor(fill[0], fill[1], fill[2]);
  doc.setDrawColor(ring[0], ring[1], ring[2]);
  doc.setLineWidth(0.55);
  doc.circle(cx, cy, 8.8, 'FD');

  doc.setLineWidth(0.26);
  doc.circle(cx, cy, 7.2, 'S');

  doc.setFillColor(ring[0], ring[1], ring[2]);
  doc.roundedRect(cx - 10.2, cy - 2.1, 20.4, 4.2, 1.0, 1.0, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.3);
  doc.setTextColor(255, 255, 255);
  safeText(doc, centerText, cx, cy + 0.8, 'center');

  doc.setFontSize(4.1);
  doc.setTextColor(accent[0], accent[1], accent[2]);
  safeText(doc, topText, cx, cy - 4.1, 'center');
  safeText(doc, bottomText, cx, cy + 5.3, 'center');
}

function drawTicketPageFooter(
  doc: JsPdfInstance,
  pageWidth: number,
  pageHeight: number,
  agencyName: string,
  bookingRef: string,
  statusBadge: string,
) {
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    drawTicketSpectrumBar(doc, pageWidth, pageHeight - 2.0, 2.0);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(12, pageHeight - 10.2, pageWidth - 12, pageHeight - 10.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.7);
    doc.setTextColor(100, 116, 139);
    safeText(
      doc,
      `${agencyName} | Ref: ${bookingRef} | ${statusBadge}`,
      12,
      pageHeight - 5.8,
    );

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 2, 110);
    safeText(doc, `Page ${p} of ${totalPages}`, pageWidth - 12, pageHeight - 5.8, 'right');
  }
}

function drawReminderIconBox(
  doc: JsPdfInstance,
  x: number,
  y: number,
  kind: ETicketReminderItem['icon'],
) {
  const s = 8.5;
  const palette =
    kind === 'status'
      ? { bg: [239, 246, 255], border: [147, 197, 253], stroke: [29, 78, 216] }
      : kind === 'id'
        ? { bg: [245, 243, 255], border: [196, 181, 253], stroke: [109, 40, 217] }
        : kind === 'online'
          ? { bg: [236, 254, 255], border: [103, 232, 249], stroke: [8, 145, 178] }
          : kind === 'baggage'
            ? { bg: [236, 253, 245], border: [110, 231, 183], stroke: [5, 150, 105] }
            : { bg: [255, 251, 235], border: [252, 211, 77], stroke: [217, 119, 6] };

  doc.setFillColor(palette.bg[0], palette.bg[1], palette.bg[2]);
  doc.setDrawColor(palette.border[0], palette.border[1], palette.border[2]);
  doc.setLineWidth(0.32);
  doc.roundedRect(x, y, s, s, 1.4, 1.4, 'FD');

  const cx = x + s / 2;
  const cy = y + s / 2;
  doc.setDrawColor(palette.stroke[0], palette.stroke[1], palette.stroke[2]);
  doc.setFillColor(palette.stroke[0], palette.stroke[1], palette.stroke[2]);
  doc.setLineWidth(0.35);

  if (kind === 'status') {
    doc.circle(cx, cy, 2.7, 'S');
    drawPlaneGlyph(doc, cx, cy, 0.72, [palette.stroke[0], palette.stroke[1], palette.stroke[2]]);
  } else if (kind === 'id') {
    doc.roundedRect(cx - 2.7, cy - 1.9, 5.4, 3.8, 0.5, 0.5, 'S');
    doc.circle(cx - 1.3, cy - 0.3, 0.7, 'F');
    doc.line(cx - 0.1, cy - 0.6, cx + 1.9, cy - 0.6);
    doc.line(cx - 0.1, cy + 0.5, cx + 1.5, cy + 0.5);
  } else if (kind === 'online') {
    doc.roundedRect(cx - 2.3, cy - 1.9, 4.6, 3.1, 0.4, 0.4, 'S');
    doc.line(cx - 2.9, cy + 1.7, cx + 2.9, cy + 1.7);
    doc.line(cx - 0.8, cy - 0.3, cx - 0.1, cy + 0.4);
    doc.line(cx - 0.1, cy + 0.4, cx + 1.1, cy - 1.0);
  } else if (kind === 'baggage') {
    doc.roundedRect(cx - 1.9, cy - 1.3, 3.8, 3.5, 0.5, 0.5, 'S');
    doc.line(cx - 0.9, cy - 1.3, cx - 0.9, cy - 2.2);
    doc.line(cx + 0.9, cy - 1.3, cx + 0.9, cy - 2.2);
    doc.line(cx - 0.9, cy - 2.2, cx + 0.9, cy - 2.2);
    doc.line(cx - 0.7, cy - 0.4, cx - 0.7, cy + 1.3);
    doc.line(cx + 0.7, cy - 0.4, cx + 0.7, cy + 1.3);
  } else {
    doc.roundedRect(cx - 2.1, cy - 2.3, 4.2, 4.6, 0.4, 0.4, 'S');
    doc.line(cx - 1.2, cy + 0.2, cx + 1.1, cy + 0.2);
    doc.triangle(cx + 0.6, cy - 0.6, cx + 1.5, cy + 0.2, cx + 0.6, cy + 1.0, 'F');
  }
}

export async function downloadETicketPdf(
  booking: Booking,
  settings: Pick<
    BusinessSettings,
    'companyName' | 'brandShortName' | 'officeAddress1' | 'supportPhone' | 'supportEmail' | 'defaultCurrency' | 'exchangeRateBdt'
  >,
  options: {
    withPrice: boolean;
    forceShowUnmasked?: boolean;
    displayCurrency?: string;
    exchangeRateBdt?: number;
    preferPrint?: boolean;
  },
): Promise<void> {
  if (booking.bookingType === 'hotel') {
    const { downloadHotelVoucherPdf } = await import('./hotelVoucherPdf.ts');
    return downloadHotelVoucherPdf(booking, settings, options);
  }
  const vm = buildETicketViewModel(booking, settings, options);
  const isConfirmedTicket =
    vm.isReleased ||
    booking.status === 'confirmed' ||
    booking.status === 'checked_in' ||
    booking.status === 'completed';
  const docTitle = isConfirmedTicket
    ? `E-Ticket PDF (${booking.bookingRef})`
    : `Booking Voucher PDF (${booking.bookingRef})`;
  const docKind = isConfirmedTicket ? 'eticket' : 'booking';

  const resPnrCell = vm.metadataCells.find((c) => c.label === 'RESERVATION PNR')?.value || 'Pending';
  const airPnrCell = vm.metadataCells.find((c) => c.label === 'AIRLINE PNR')?.value || 'Pending';
  const firstLeg = vm.legs[0];
  const ticketNums = Array.from(new Set(vm.passengers.map((p) => p.ticketNumber).filter(Boolean))).join(', ');
  const previewData: PdfPreviewData = {
    title: docTitle,
    subtitle: `${vm.bannerRouteText} · ${vm.cabinDisplayText}`,
    badge: isConfirmedTicket ? 'CONFIRMED E-TICKET' : 'BOOKING RESERVATION VOUCHER',
    amountLabel: vm.fareSummary ? 'Total Fare' : undefined,
    amountValue: vm.fareSummary?.grandTotalText,
    fields: [
      { label: 'Booking Ref', value: booking.bookingRef },
      { label: 'Reservation PNR', value: resPnrCell },
      { label: 'Airline PNR', value: airPnrCell },
      { label: 'Ticket Number(s)', value: ticketNums || 'Pending Issuance' },
      { label: 'Passenger(s)', value: vm.passengers.map((p) => p.name).join(', ') },
      { label: 'Journey Date', value: vm.journeyDateText },
      {
        label: 'Cabin & Baggage',
        value: `${vm.cabinDisplayText} · ${vm.passengers[0]?.checkedBaggage || '20 kg Checked'}`,
      },
      { label: 'Payment Status', value: booking.paymentStatus.toUpperCase() },
      ...(firstLeg
        ? [
            {
              label: 'Flight & Sector',
              value: `${firstLeg.airline} (${firstLeg.flightNumber}) · ${firstLeg.origin}${
                firstLeg.originTerminal ? ` (${firstLeg.originTerminal})` : ''
              } -> ${firstLeg.destination}${
                firstLeg.destinationTerminal ? ` (${firstLeg.destinationTerminal})` : ''
              }`,
            },
          ]
        : []),
    ],
    footerNote: vm.statusBadge,
  };

  notifyPdfPreparing({
    title: docTitle,
    subtitle: `${vm.bannerRouteText}`,
    kind: docKind,
    fileName: vm.fileName,
    preferPrint: options.preferPrint,
    preview: previewData,
  });

  try {
  const [{ jsPDF }, carrierLogos, mtiLogoAsset] = await Promise.all([
    import('jspdf'),
    preloadAirlineLogos(vm.legs.map((l) => l.airlineCode)),
    loadMtiBrandLogoDataUrl(),
  ]);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;
  let y = 9.5;

  drawTicketSpectrumBar(doc, pageWidth, 0, 2.8);

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 16) {
      doc.addPage();
      drawTicketSpectrumBar(doc, pageWidth, 0, 2.2);
      y = 12;
    }
  };

  // --- 1. Top 3-Column Agency Header ---
  drawMtiBrandLogoInPdf(doc, marginX, y - 0.8, 27, 18, mtiLogoAsset, { align: 'left' });

  const centerX = pageWidth / 2;
  const centerMaxW = 82;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.8);
  doc.setTextColor(0, 2, 110);
  const agencyNameLines = safeSplit(doc, vm.agencyName, centerMaxW);
  let cyHeader = y + 4.2;
  agencyNameLines.forEach((ln) => {
    safeText(doc, ln, centerX, cyHeader, 'center');
    cyHeader += 4.3;
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  const addrLines = safeSplit(doc, vm.agencyAddress, centerMaxW);
  addrLines.forEach((ln) => {
    safeText(doc, ln, centerX, cyHeader, 'center');
    cyHeader += 3.5;
  });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.0);
  doc.setTextColor(29, 78, 216);
  const agentIdLines = safeSplit(doc, vm.agencyAgentId, centerMaxW);
  agentIdLines.forEach((ln) => {
    safeText(doc, ln, centerX, cyHeader, 'center');
    cyHeader += 3.5;
  });

  // Right Support Pastel Pill Card
  const rightColMaxW = 44;
  doc.setFillColor(248, 250, 255);
  doc.setDrawColor(191, 219, 254);
  doc.setLineWidth(0.28);
  doc.roundedRect(pageWidth - marginX - 50, y, 50, 16.5, 2.0, 2.0, 'FD');

  drawSupportHeadsetBadge(doc, pageWidth - marginX - 44.2, y + 5.2, 3.6);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.1);
  doc.setTextColor(29, 78, 216);
  safeText(doc, 'AGENCY SUPPORT', pageWidth - marginX - 2.4, y + 4.1, 'right');

  let ryHeader = y + 7.9;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(15, 23, 42);
  const phoneLines = safeSplit(doc, vm.agencyPhone, rightColMaxW);
  phoneLines.forEach((ln) => {
    safeText(doc, ln, pageWidth - marginX - 2.4, ryHeader, 'right');
    ryHeader += 3.8;
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(71, 85, 105);
  const emailLines = safeSplit(doc, vm.agencyEmail, rightColMaxW);
  emailLines.forEach((ln) => {
    safeText(doc, ln, pageWidth - marginX - 2.4, ryHeader, 'right');
    ryHeader += 3.3;
  });

  y = Math.max(y + 18.0, cyHeader + 1.2, ryHeader + 1.5);
  doc.setFillColor(0, 2, 110);
  doc.rect(marginX, y, contentWidth * 0.55, 0.55, 'F');
  doc.setFillColor(14, 165, 233);
  doc.rect(marginX + contentWidth * 0.55, y, contentWidth * 0.25, 0.55, 'F');
  doc.setFillColor(16, 185, 129);
  doc.rect(marginX + contentWidth * 0.80, y, contentWidth * 0.20, 0.55, 'F');
  y += 3.6;

  // --- 2. Colorful Layered Banner (Distinguishes Confirmed E-Ticket vs Pending Booking Voucher) ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  const bannerLeftMaxW = contentWidth - 62;
  const bannerRouteLines = safeSplit(doc, vm.bannerRouteText, bannerLeftMaxW);
  const bannerH = Math.max(20.5, 12.2 + bannerRouteLines.length * 3.9);

  if (isConfirmedTicket) {
    doc.setFillColor(0, 2, 110);
    doc.roundedRect(marginX, y, contentWidth, bannerH, 2.4, 2.4, 'F');

    // Vibrant Cobalt & Teal decorative layers
    doc.setFillColor(29, 78, 216);
    doc.triangle(marginX, y, marginX + 54, y, marginX + 26, y + bannerH, 'F');
    doc.setFillColor(13, 148, 136);
    doc.triangle(
      marginX + contentWidth - 46,
      y,
      marginX + contentWidth,
      y,
      marginX + contentWidth,
      y + bannerH,
      'F',
    );
  } else {
    doc.setFillColor(49, 46, 129);
    doc.roundedRect(marginX, y, contentWidth, bannerH, 2.4, 2.4, 'F');

    // Indigo + Sky + Warm Amber accents for Hold / Pending Voucher
    doc.setFillColor(2, 132, 199);
    doc.triangle(marginX, y, marginX + 52, y, marginX + 24, y + bannerH, 'F');
    doc.setFillColor(180, 83, 9);
    doc.triangle(
      marginX + contentWidth - 46,
      y,
      marginX + contentWidth,
      y,
      marginX + contentWidth,
      y + bannerH,
      'F',
    );
  }

  // Gold bottom ribbon inside banner
  doc.setFillColor(252, 205, 3);
  doc.rect(marginX + 2, y + bannerH - 1.2, contentWidth - 4, 1.2, 'F');

  const bannerHeadline = isConfirmedTicket
    ? 'ELECTRONIC TICKET / ITINERARY'
    : 'BOOKING RESERVATION / ELECTRONIC ITINERARY';

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.0);
  safeText(doc, bannerHeadline, marginX + 4.8, y + 5.8);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(224, 242, 254);
  let bannerTextY = y + 10.2;
  bannerRouteLines.forEach((ln) => {
    safeText(doc, ln, marginX + 4.8, bannerTextY);
    bannerTextY += 3.8;
  });

  // Full Status Badge subline inside banner so release state is unmistakable
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(253, 224, 71);
  safeText(doc, vm.statusBadge, marginX + 4.8, y + bannerH - 3.0);

  // Right Vector Seal + Status Pill
  drawTicketStatusSeal(
    doc,
    pageWidth - marginX - 13.5,
    y + bannerH / 2 - 0.5,
    isConfirmedTicket ? 'MTI E-TICKET' : 'RESERVATION',
    isConfirmedTicket ? (vm.isReleased ? 'E-TICKET' : 'CONFIRMED') : 'HOLD SLIP',
    booking.bookingRef.slice(-6),
    isConfirmedTicket,
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  const safeStatus = toPdfSafeText(vm.statusWord);
  const statusW = Math.max(22, doc.getTextWidth(safeStatus) + 7);
  const statusX = pageWidth - marginX - 27 - statusW;
  const statusY = y + bannerH / 2 - 3.2;
  doc.setFillColor(isConfirmedTicket ? 252 : 254, isConfirmedTicket ? 205 : 240, isConfirmedTicket ? 3 : 138);
  doc.roundedRect(statusX, statusY, statusW, 6.2, 1.4, 1.4, 'F');
  doc.setTextColor(0, 2, 110);
  safeText(doc, safeStatus, statusX + statusW / 2, statusY + 4.2, 'center');

  y += bannerH + 3.4;

  // --- 3. Colorful Jewel-Topped 3x3 Metadata & PNR Grid ---
  const cellW = contentWidth / 3;
  const stdTopColors: Array<[number, number, number]> = [
    [37, 99, 235],
    [14, 165, 233],
    [16, 185, 129],
    [124, 58, 237],
    [245, 158, 11],
    [13, 148, 136],
  ];
  const highlightTopColors: Array<[number, number, number]> = [
    [0, 2, 110],
    [29, 78, 216],
    [13, 148, 136],
  ];

  for (let row = 0; row < 3; row++) {
    const rowCells = [0, 1, 2].map((col) => vm.metadataCells[row * 3 + col]).filter(Boolean);
    const wrappedPerCell = rowCells.map((cell) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(cell.highlight ? 9.2 : 8.0);
      return safeSplit(doc, String(cell.value), cellW - 5.4);
    });
    const maxLinesInRow = Math.max(1, ...wrappedPerCell.map((w) => w.length));
    const rowH = Math.max(12.5, 6.9 + maxLinesInRow * 4.2);

    ensureSpace(rowH + 1);

    rowCells.forEach((cell, col) => {
      const cx = marginX + col * cellW;
      const cy = y;
      const isHighlight = Boolean(cell.highlight);

      if (isHighlight) {
        const stripe = highlightTopColors[col % highlightTopColors.length];
        doc.setFillColor(238, 244, 255);
        doc.setDrawColor(147, 197, 253);
        doc.setLineWidth(0.45);
        doc.rect(cx, cy, cellW, rowH, 'FD');

        doc.setFillColor(stripe[0], stripe[1], stripe[2]);
        doc.rect(cx, cy, cellW, 1.5, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.4);
        doc.setTextColor(stripe[0], stripe[1], stripe[2]);
        safeText(doc, cell.label, cx + 2.7, cy + 4.8);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.2);
        doc.setTextColor(0, 2, 110);
        let valY = cy + 9.4;
        wrappedPerCell[col].forEach((ln) => {
          safeText(doc, ln, cx + 2.7, valY);
          valY += 4.2;
        });
      } else {
        const stdIdx = (row - 1) * 3 + col;
        const topRgb = stdTopColors[Math.max(0, stdIdx) % stdTopColors.length];
        const isPaidCell =
          cell.label === 'PAYMENT STATUS' && String(cell.value).toUpperCase().includes('PAID');

        doc.setFillColor(isPaidCell ? 236 : col % 2 === 0 ? 248 : 245, isPaidCell ? 253 : 250, isPaidCell ? 245 : 255);
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.28);
        doc.rect(cx, cy, cellW, rowH, 'FD');

        doc.setFillColor(topRgb[0], topRgb[1], topRgb[2]);
        doc.rect(cx, cy, cellW, 0.9, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.1);
        doc.setTextColor(100, 116, 139);
        safeText(doc, cell.label, cx + 2.7, cy + 4.3);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.0);
        doc.setTextColor(isPaidCell ? 4 : 15, isPaidCell ? 120 : 23, isPaidCell ? 87 : 42);
        let valY = cy + 8.7;
        wrappedPerCell[col].forEach((ln) => {
          safeText(doc, ln, cx + 2.7, valY);
          valY += 4.0;
        });
      }
    });

    y += rowH;
  }
  y += 6.0;

  // --- 4. Passenger Information ---
  ensureSpace(26);
  doc.setFillColor(16, 185, 129);
  doc.roundedRect(marginX, y - 3.6, 2.2, 4.4, 0.6, 0.6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(0, 2, 110);
  safeText(doc, 'Passenger Information', marginX + 4.0, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(29, 78, 216);
  safeText(doc, `Issued: ${vm.bookingDateTimeText}`, pageWidth - marginX, y, 'right');
  y += 3.2;

  const pCols = [54, 20, 48, 32, 32];
  const pHeaders = ['Passenger Name', 'Type', 'E-Ticket No', 'Check-in Bag', 'Cabin Bag'];
  doc.setFillColor(0, 2, 110);
  doc.rect(marginX, y, contentWidth, 8.2, 'F');
  doc.setFillColor(29, 78, 216);
  doc.rect(marginX + pCols[0] + pCols[1], y, pCols[2], 8.2, 'F');
  doc.setFillColor(252, 205, 3);
  doc.rect(marginX, y + 7.5, contentWidth, 0.7, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  let colX = marginX;
  pHeaders.forEach((h, i) => {
    safeText(doc, h, colX + 2.4, y + 5.2);
    colX += pCols[i];
  });
  y += 8.2;

  vm.passengers.forEach((p, paxIdx) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.9);
    const nameLines = safeSplit(doc, p.name, pCols[0] - 4.4);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    const typeLines = safeSplit(doc, p.type, pCols[1] - 3.6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    const tktLines = safeSplit(doc, p.ticketNumber, pCols[2] - 4.4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const chkLines = safeSplit(doc, p.checkedBaggage, pCols[3] - 4.0);
    const cabLines = safeSplit(doc, p.cabinBaggage, pCols[4] - 4.0);

    const topLines = Math.max(
      nameLines.length,
      typeLines.length,
      tktLines.length,
      chkLines.length,
      cabLines.length,
      1,
    );
    const topBandH = Math.max(9.2, 4.2 + topLines * 3.9);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.0);
    const docWrapped: string[] = [];
    p.documentSummaryLines.forEach((rawLine) => {
      docWrapped.push(...safeSplit(doc, rawLine, contentWidth - 8));
    });
    const docBandH = docWrapped.length > 0 ? docWrapped.length * 3.6 + 3.2 : 0;
    const totalRowH = topBandH + docBandH;

    ensureSpace(totalRowH + 2);

    doc.setFillColor(paxIdx % 2 === 0 ? 255 : 248, paxIdx % 2 === 0 ? 255 : 250, paxIdx % 2 === 0 ? 255 : 255);
    doc.setDrawColor(191, 219, 254);
    doc.setLineWidth(0.32);
    doc.rect(marginX, y, contentWidth, totalRowH, 'FD');

    const tktColX = marginX + pCols[0] + pCols[1];
    if (isConfirmedTicket) {
      doc.setFillColor(236, 253, 245);
      doc.setDrawColor(16, 185, 129);
    } else {
      doc.setFillColor(238, 242, 255);
      doc.setDrawColor(37, 99, 235);
    }
    doc.setLineWidth(0.4);
    doc.roundedRect(tktColX + 0.7, y + 0.8, pCols[2] - 1.4, topBandH - 1.6, 1.0, 1.0, 'FD');

    let x = marginX;
    const renderLines = (
      lines: string[],
      startX: number,
      fontStyle: 'bold' | 'normal',
      size: number,
      rgb: [number, number, number],
    ) => {
      doc.setFont('helvetica', fontStyle);
      doc.setFontSize(size);
      doc.setTextColor(rgb[0], rgb[1], rgb[2]);
      let ly = y + 5.2;
      lines.forEach((ln) => {
        safeText(doc, ln, startX, ly);
        ly += 3.9;
      });
    };

    renderLines(nameLines, x + 2.4, 'bold', 7.9, [15, 23, 42]);
    x += pCols[0];

    renderLines(typeLines, x + 2.0, 'bold', 7.3, [29, 78, 216]);
    x += pCols[1];

    renderLines(tktLines, x + 2.4, 'bold', 8.2, isConfirmedTicket ? [4, 120, 87] : [0, 2, 110]);
    x += pCols[2];

    renderLines(chkLines, x + 2.0, 'normal', 7.5, [30, 41, 59]);
    x += pCols[3];

    renderLines(cabLines, x + 2.0, 'normal', 7.5, [30, 41, 59]);

    if (docWrapped.length > 0) {
      const subY = y + topBandH;
      doc.setFillColor(241, 245, 255);
      doc.rect(marginX + 0.3, subY, contentWidth - 0.6, docBandH - 0.3, 'F');
      doc.setFillColor(14, 165, 233);
      doc.rect(marginX + 0.3, subY, 1.3, docBandH - 0.3, 'F');
      doc.setDrawColor(219, 234, 254);
      doc.setLineWidth(0.22);
      doc.line(marginX + 2, subY, pageWidth - marginX - 2, subY);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.0);
      doc.setTextColor(30, 41, 59);
      let dy = subY + 3.6;
      docWrapped.forEach((ln) => {
        safeText(doc, ln, marginX + 3.2, dy);
        dy += 3.6;
      });
    }

    y += totalRowH;
  });

  y += 6.2;

  // --- 5. Flight Itinerary (Airline Logos + Airport Terminals + Route Access) ---
  ensureSpace(34);
  doc.setFillColor(37, 99, 235);
  doc.roundedRect(marginX, y - 3.6, 2.2, 4.4, 0.6, 0.6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(0, 2, 110);
  safeText(doc, 'Flight Itinerary', marginX + 4.0, y);
  y += 3.2;

  const uniqueCarrierCodes = Array.from(
    new Set(
      vm.legs
        .map((l) => (l.airlineCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, ''))
        .filter(Boolean),
    ),
  ).slice(0, 3);
  const badgeClusterW = uniqueCarrierCodes.length > 0 ? uniqueCarrierCodes.length * 10.8 + 3 : 0;
  const stripTextMaxW = contentWidth - 15 - badgeClusterW;

  const stripText = `${vm.summaryRouteText}   |   ${vm.journeyDateText}   |   ${vm.stopsSummaryText}${vm.totalDistanceText ? `   |   ${vm.totalDistanceText}` : ''}   |   ${vm.cabinDisplayText}`;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.9);
  const stripLines = safeSplit(doc, stripText, stripTextMaxW);
  const stripCorridorText = vm.terminalRouteCorridor ? `Terminals & Route: ${vm.terminalRouteCorridor}` : '';
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  const stripCorridorLines = stripCorridorText ? safeSplit(doc, stripCorridorText, stripTextMaxW) : [];
  const stripH = Math.max(12.6, stripLines.length * 4.0 + stripCorridorLines.length * 3.6 + 4.4);

  doc.setFillColor(239, 246, 255);
  doc.setDrawColor(147, 197, 253);
  doc.setLineWidth(0.32);
  doc.roundedRect(marginX, y, contentWidth, stripH, 1.5, 1.5, 'FD');

  doc.setFillColor(14, 165, 233);
  doc.rect(marginX + 0.3, y + 0.4, 1.5, stripH - 0.8, 'F');

  doc.setFillColor(219, 234, 254);
  doc.roundedRect(marginX + 3.0, y + (stripH - 6.0) / 2, 6.0, 6.0, 1.0, 1.0, 'F');
  drawPlaneGlyph(doc, marginX + 6.0, y + stripH / 2, 0.88, [0, 2, 110]);

  let stripY = y + 5.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.9);
  doc.setTextColor(15, 23, 42);
  stripLines.forEach((ln) => {
    safeText(doc, ln, marginX + 11.4, stripY);
    stripY += 4.0;
  });

  if (stripCorridorLines.length > 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(29, 78, 216);
    stripCorridorLines.forEach((ln) => {
      safeText(doc, ln, marginX + 11.4, stripY);
      stripY += 3.6;
    });
  }

  if (uniqueCarrierCodes.length > 0) {
    const stripBadgeSize = 9.2;
    let bx = pageWidth - marginX - 2.4 - stripBadgeSize;
    const by = y + (stripH - stripBadgeSize) / 2;
    for (let i = uniqueCarrierCodes.length - 1; i >= 0; i--) {
      const code = uniqueCarrierCodes[i];
      drawCarrierBadgeBox(doc, bx, by, code, carrierLogos.get(code), stripBadgeSize);
      bx -= stripBadgeSize + 1.6;
    }
  }
  y += stripH + 3.8;

  const legAccentPalette: Array<[number, number, number]> = [
    [37, 99, 235],
    [13, 148, 136],
    [124, 58, 237],
    [217, 119, 6],
  ];

  vm.legs.forEach((leg, legIdx) => {
    const hasFollowingLeg = legIdx < vm.legs.length - 1;
    const nextLeg = hasFollowingLeg ? vm.legs[legIdx + 1] : null;
    const cleanCode = (leg.airlineCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const logoDataUrl = carrierLogos.get(cleanCode);
    const legAccent = legAccentPalette[legIdx % legAccentPalette.length];

    const carrierParts = [leg.airline, leg.flightNumber];
    if (leg.operatingCarrierName) {
      carrierParts.push(
        leg.operatingFlightNumber
          ? `Op. by ${leg.operatingCarrierName} (${leg.operatingFlightNumber})`
          : `Op. by ${leg.operatingCarrierName}`,
      );
    }
    if (leg.aircraft) carrierParts.push(leg.aircraft);
    if (leg.cabin || leg.rbd) {
      carrierParts.push(leg.rbd ? `${leg.cabin || 'Cabin'} (${leg.rbd})` : String(leg.cabin));
    }
    const carrierHeaderText = carrierParts.join('  |  ');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.0);
    const carrierHeaderLines = safeSplit(doc, carrierHeaderText, contentWidth - 8);

    const sideColMaxW = 51;
    const originTitle = leg.originCity ? `${leg.originCity} (${leg.origin})` : leg.origin;
    const destTitle = leg.destinationCity ? `${leg.destinationCity} (${leg.destination})` : leg.destination;
    const depFormatted = formatSegmentDateTime(leg.departureTime, booking.checkInDate);
    const rawArrFormatted = formatSegmentDateTime(leg.arrivalTime, booking.checkOutDate || booking.checkInDate);
    const arrFormatted =
      leg.arrivalDayOffset && leg.arrivalDayOffset > 0
        ? `${rawArrFormatted} (+${leg.arrivalDayOffset}d)`
        : rawArrFormatted;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    const originTitleLines = safeSplit(doc, originTitle, sideColMaxW);
    const destTitleLines = safeSplit(doc, destTitle, sideColMaxW);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    const depLines = safeSplit(doc, depFormatted, sideColMaxW);
    const arrLines = safeSplit(doc, arrFormatted, sideColMaxW);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    const originNameLines = leg.originName ? safeSplit(doc, leg.originName, sideColMaxW) : [];
    const destNameLines = leg.destinationName ? safeSplit(doc, leg.destinationName, sideColMaxW) : [];

    const origTermLineText = [leg.originTerminal, leg.originTerminalRoad].filter(Boolean).join(' | ');
    const destTermLineText = [leg.destinationTerminal, leg.destinationTerminalRoad].filter(Boolean).join(' | ');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.9);
    const originTermLines = origTermLineText ? safeSplit(doc, origTermLineText, sideColMaxW) : [];
    const destTermLines = destTermLineText ? safeSplit(doc, destTermLineText, sideColMaxW) : [];

    const legDistanceText = formatFlightDistance(leg.distanceKm);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.7);
    const centerDistanceLines = legDistanceText ? safeSplit(doc, legDistanceText, 48) : [];

    const leftBodyH =
      originTitleLines.length * 3.8 +
      depLines.length * 3.7 +
      originNameLines.length * 3.5 +
      originTermLines.length * 3.4 +
      2.2;
    const rightBodyH =
      destTitleLines.length * 3.8 +
      arrLines.length * 3.7 +
      destNameLines.length * 3.5 +
      destTermLines.length * 3.4 +
      2.2;
    const centerColH = 15.6 + centerDistanceLines.length * 3.3;
    const segBodyH = Math.max(18.5, leftBodyH, rightBodyH, centerColH);
    const sectorH = leg.sectorLabel ? 5.2 : 0;
    const headerH = carrierHeaderLines.length * 3.8 + 2.4;
    const cardH = headerH + segBodyH + 3.2;

    ensureSpace(sectorH + cardH + (hasFollowingLeg ? 12 : 4));

    if (leg.sectorLabel) {
      doc.setFillColor(legAccent[0], legAccent[1], legAccent[2]);
      const secText = leg.sectorLabel.toUpperCase();
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.1);
      const secW = Math.min(contentWidth, doc.getTextWidth(toPdfSafeText(secText)) + 6);
      doc.roundedRect(marginX, y - 3.3, secW, 4.6, 1.0, 1.0, 'F');
      doc.setTextColor(255, 255, 255);
      safeText(doc, secText, marginX + 3.0, y);
      y += 3.0;
    }

    // Soft tinted Segment Card container
    const cardTopY = y;
    doc.setFillColor(250, 252, 255);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.32);
    doc.roundedRect(marginX, cardTopY, contentWidth, cardH, 1.8, 1.8, 'FD');
    doc.setFillColor(legAccent[0], legAccent[1], legAccent[2]);
    doc.rect(marginX + 0.3, cardTopY + 0.6, 1.5, cardH - 1.2, 'F');

    let innerY = cardTopY + 4.4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.0);
    doc.setTextColor(30, 41, 59);
    carrierHeaderLines.forEach((ln) => {
      safeText(doc, ln, marginX + 4.2, innerY);
      innerY += 3.8;
    });
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.22);
    doc.line(marginX + 4.2, innerY - 1.2, pageWidth - marginX - 3.2, innerY - 1.2);
    innerY += 1.4;

    const leftBlockX = marginX + 19.2;
    drawCarrierBadgeBox(doc, marginX + 3.6, innerY + 0.2, leg.airlineCode, logoDataUrl, 13.4);

    // Left (Departure + Terminal & Road)
    let ly = innerY + 3.4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    originTitleLines.forEach((ln) => {
      safeText(doc, ln, leftBlockX, ly);
      ly += 3.8;
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    depLines.forEach((ln) => {
      safeText(doc, ln, leftBlockX, ly);
      ly += 3.7;
    });

    doc.setFontSize(7.1);
    doc.setTextColor(100, 116, 139);
    originNameLines.forEach((ln) => {
      safeText(doc, ln, leftBlockX, ly);
      ly += 3.5;
    });

    if (originTermLines.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.9);
      doc.setTextColor(29, 78, 216);
      originTermLines.forEach((ln) => {
        safeText(doc, ln, leftBlockX, ly);
        ly += 3.4;
      });
    }

    // Center Colorful Connector
    const centerConnectorX = marginX + contentWidth / 2;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(0, 2, 110);
    safeText(doc, formatDurationCompact(leg.durationMinutes), centerConnectorX, innerY + 3.4, 'center');

    const lineLeft = centerConnectorX - 15.0;
    const lineRight = centerConnectorX + 12.2;
    const lineY = innerY + 6.9;
    doc.setFillColor(37, 99, 235);
    doc.circle(lineLeft - 1.5, lineY, 1.15, 'F');
    doc.setDrawColor(14, 165, 233);
    doc.setLineWidth(0.45);
    for (let dx = lineLeft; dx < lineRight; dx += 2.2) {
      doc.line(dx, lineY, Math.min(dx + 1.2, lineRight), lineY);
    }
    doc.setFillColor(16, 185, 129);
    doc.circle(lineRight + 4.8, lineY, 1.15, 'F');
    drawPlaneGlyph(doc, lineRight + 1.8, lineY, 0.85, [0, 2, 110]);

    const legTypeLabel = leg.isConnecting || leg.stops > 0 ? 'Connecting' : 'Non-Stop';
    doc.setFillColor(224, 242, 254);
    doc.roundedRect(centerConnectorX - 11.5, innerY + 8.9, 23, 4.0, 1.2, 1.2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(3, 105, 161);
    safeText(doc, legTypeLabel, centerConnectorX, innerY + 11.7, 'center');

    if (centerDistanceLines.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.7);
      doc.setTextColor(13, 148, 136);
      let cDistY = innerY + 15.8;
      centerDistanceLines.forEach((ln) => {
        safeText(doc, ln, centerConnectorX, cDistY, 'center');
        cDistY += 3.3;
      });
    }

    // Right (Arrival + Terminal & Road)
    const rightEdgeX = pageWidth - marginX - 3.2;
    let ry = innerY + 3.4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(15, 23, 42);
    destTitleLines.forEach((ln) => {
      safeText(doc, ln, rightEdgeX, ry, 'right');
      ry += 3.8;
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    arrLines.forEach((ln) => {
      safeText(doc, ln, rightEdgeX, ry, 'right');
      ry += 3.7;
    });

    doc.setFontSize(7.1);
    doc.setTextColor(100, 116, 139);
    destNameLines.forEach((ln) => {
      safeText(doc, ln, rightEdgeX, ry, 'right');
      ry += 3.5;
    });

    if (destTermLines.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.9);
      doc.setTextColor(5, 150, 105);
      destTermLines.forEach((ln) => {
        safeText(doc, ln, rightEdgeX, ry, 'right');
        ry += 3.4;
      });
    }

    y = cardTopY + cardH + 2.2;

    // Centered Warm Amber Layover / Sector Pill Divider
    if (hasFollowingLeg) {
      const transitTermHint =
        leg.destinationTerminal && !String(leg.layoverNote || '').includes(leg.destinationTerminal)
          ? ` (${leg.destinationTerminal})`
          : '';
      const dividerLabel =
        (leg.layoverNote
          ? `${leg.layoverNote}${transitTermHint}`
          : nextLeg?.sectorLabel
            ? `${nextLeg.sectorLabel} | Check-in Required (${nextLeg.originTerminal || 'Main Terminal'})`
            : `Change of plane Layover in ${leg.destinationCity || leg.destination}${transitTermHint}`);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      const pillMaxTextW = contentWidth - 26;
      const pillLines = safeSplit(doc, dividerLabel, pillMaxTextW);
      const widestLineW = Math.max(...pillLines.map((l) => doc.getTextWidth(toPdfSafeText(l))), 42);
      const pillW = Math.min(contentWidth - 14, widestLineW + 11);
      const pillH = Math.max(6.4, pillLines.length * 3.6 + 2.8);
      const pillY = y + pillH / 2 + 0.4;

      doc.setDrawColor(245, 158, 11);
      doc.setLineWidth(0.32);
      for (let dx = marginX; dx < pageWidth - marginX; dx += 2.6) {
        doc.line(dx, pillY, Math.min(dx + 1.4, pageWidth - marginX), pillY);
      }

      const pillX = centerX - pillW / 2;
      doc.setFillColor(255, 251, 235);
      doc.setDrawColor(245, 158, 11);
      doc.roundedRect(pillX, pillY - pillH / 2, pillW, pillH, 2.8, 2.8, 'FD');

      doc.setTextColor(146, 64, 14);
      let py = pillY - ((pillLines.length - 1) * 3.6) / 2 + 1.0;
      pillLines.forEach((ln) => {
        safeText(doc, ln, centerX, py, 'center');
        py += 3.6;
      });
      y += pillH + 3.4;
    } else {
      y += 2.0;
    }
  });

  y += 2.2;

  // --- 6. Conditional Fare Summary (ONLY when withPrice === true) ---
  if (vm.fareSummary) {
    ensureSpace(48);
    doc.setFillColor(245, 158, 11);
    doc.roundedRect(marginX, y - 3.6, 2.2, 4.4, 0.6, 0.6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(0, 2, 110);
    safeText(doc, 'Fare Summary', marginX + 4.0, y);
    y += 3.2;

    const fCols = [44, 36, 32, 28, 46];
    const fHeaders = ['Passenger Type', 'Base Fare', 'Taxes', 'Total Pax', 'Total Fare'];
    doc.setFillColor(30, 41, 59);
    doc.rect(marginX, y, contentWidth, 8.0, 'F');
    doc.setFillColor(37, 99, 235);
    doc.rect(marginX + contentWidth - fCols[4], y, fCols[4], 8.0, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    doc.setTextColor(255, 255, 255);

    let fx = marginX;
    fHeaders.forEach((h, i) => {
      safeText(doc, h, fx + fCols[i] / 2, y + 5.2, 'center');
      fx += fCols[i];
    });
    y += 8.0;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.4);
    const paxTypeLines = safeSplit(doc, vm.fareSummary.paxTypeLabel, fCols[0] - 4);
    const fareRowH = Math.max(8.8, paxTypeLines.length * 3.8 + 4.4);

    doc.setFillColor(248, 250, 255);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.28);
    doc.rect(marginX, y, contentWidth, fareRowH, 'FD');

    doc.setTextColor(15, 23, 42);
    let ptxY = y + 5.1;
    paxTypeLines.forEach((ln) => {
      safeText(doc, ln, marginX + fCols[0] / 2, ptxY, 'center');
      ptxY += 3.8;
    });

    const rowVals = [
      vm.fareSummary.baseFareText,
      vm.fareSummary.tableTaxText,
      String(vm.fareSummary.paxCount),
      vm.fareSummary.tableTotalText,
    ];
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    fx = marginX + fCols[0];
    rowVals.forEach((v, i) => {
      doc.setTextColor(i === 3 ? 0 : 30, i === 3 ? 2 : 41, i === 3 ? 110 : 59);
      safeText(doc, v, fx + fCols[i + 1] / 2, y + 5.2, 'center');
      fx += fCols[i + 1];
    });
    y += fareRowH + 3.4;

    const rightSummaryLeft = marginX + contentWidth * 0.46;
    const labelMaxW = contentWidth * 0.32;
    for (const line of vm.fareSummary.breakdownLines) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.6);
      const wrappedLbl = safeSplit(doc, line.label, labelMaxW);
      const lineH = Math.max(4.8, wrappedLbl.length * 3.7 + 1.1);
      ensureSpace(lineH + 1);

      if (line.isDiscount) {
        doc.setFillColor(236, 253, 245);
        doc.roundedRect(rightSummaryLeft - 2, y - 3.2, pageWidth - marginX - rightSummaryLeft + 2, lineH, 0.8, 0.8, 'F');
      }

      doc.setTextColor(line.isDiscount ? 4 : 71, line.isDiscount ? 120 : 85, line.isDiscount ? 87 : 105);
      safeText(doc, wrappedLbl, rightSummaryLeft, y);

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(line.isDiscount ? 4 : 30, line.isDiscount ? 120 : 41, line.isDiscount ? 87 : 59);
      safeText(doc, line.amountText, pageWidth - marginX - 1.5, y, 'right');
      y += lineH;
    }

    y += 1.6;
    ensureSpace(11);
    const gtW = pageWidth - marginX - rightSummaryLeft + 2;
    doc.setFillColor(0, 2, 110);
    doc.setDrawColor(252, 205, 3);
    doc.setLineWidth(0.45);
    doc.roundedRect(rightSummaryLeft - 2, y - 1.6, gtW, 8.6, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.0);
    doc.setTextColor(253, 224, 71);
    safeText(doc, 'Grand Total', rightSummaryLeft + 1.5, y + 4.1);
    doc.setTextColor(255, 255, 255);
    safeText(doc, vm.fareSummary.grandTotalText, pageWidth - marginX - 2.5, y + 4.1, 'right');
    y += 11.2;
  }

  // --- 7. Reminders with 5 Colorful Vector Icons ---
  ensureSpace(18);
  doc.setFillColor(124, 58, 237);
  doc.roundedRect(marginX, y - 3.4, 2.2, 4.2, 0.6, 0.6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(0, 2, 110);
  safeText(doc, 'Reminders:', marginX + 4.0, y);
  y += 4.0;

  for (const item of vm.reminderItems) {
    const textWidth = contentWidth - 15;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    const fullLine = `${item.title} ${item.body}`;
    const wrapped = safeSplit(doc, fullLine, textWidth);
    const blockH = Math.max(9.6, wrapped.length * 3.8 + 2.4);
    ensureSpace(blockH + 1.8);

    doc.setFillColor(250, 252, 255);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.22);
    doc.roundedRect(marginX, y - 0.5, contentWidth, blockH + 0.6, 1.3, 1.3, 'FD');

    drawReminderIconBox(doc, marginX + 1.2, y + 0.3, item.icon);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    const firstLine = wrapped[0] || '';
    const safeTitle = toPdfSafeText(item.title);
    if (firstLine.startsWith(safeTitle)) {
      const restFirst = firstLine.slice(safeTitle.length);
      safeText(doc, safeTitle, marginX + 12.6, y + 3.9);
      const titleW = doc.getTextWidth(safeTitle);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      safeText(doc, restFirst, marginX + 12.6 + titleW, y + 3.9);
      for (let i = 1; i < wrapped.length; i++) {
        safeText(doc, wrapped[i], marginX + 12.6, y + 3.9 + i * 3.7);
      }
    } else {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(71, 85, 105);
      safeText(doc, wrapped, marginX + 12.6, y + 3.9);
    }

    y += blockH + 1.8;
  }

  // --- 8. Clean Bordered Remarks & Special Instructions Box ---
  const remarksCombinedParts: string[] = [];
  if (vm.notesText.trim()) remarksCombinedParts.push(toPdfSafeText(vm.notesText.trim()));
  if (vm.addonsText.trim()) remarksCombinedParts.push(`Selected Add-ons: ${toPdfSafeText(vm.addonsText.trim())}`);
  const combinedRemarkParagraph = remarksCombinedParts.join(' | ');

  if (combinedRemarkParagraph) {
    y += 2;
    const innerTextWidth = contentWidth - 13;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    const wrappedRemarks = safeSplit(doc, combinedRemarkParagraph, innerTextWidth);

    let cursor = 0;
    let partIdx = 0;
    while (cursor < wrappedRemarks.length) {
      const remainingLines = wrappedRemarks.length - cursor;
      const availableMm = pageHeight - 18 - y;
      const headerPadding = 9.0;
      const maxFitLines = Math.floor((availableMm - headerPadding - 3.5) / 3.8);

      if (maxFitLines < 2) {
        doc.addPage();
        drawTicketSpectrumBar(doc, pageWidth, 0, 2.2);
        y = 12;
        continue;
      }

      const chunkCount = Math.min(remainingLines, maxFitLines);
      const chunk = wrappedRemarks.slice(cursor, cursor + chunkCount);
      const boxH = headerPadding + chunk.length * 3.8 + 2.8;

      doc.setFillColor(245, 248, 255);
      doc.setDrawColor(147, 197, 253);
      doc.setLineWidth(0.35);
      doc.roundedRect(marginX, y, contentWidth, boxH, 1.5, 1.5, 'FD');

      doc.setFillColor(0, 2, 110);
      doc.rect(marginX, y + 0.3, 1.8, boxH - 0.6, 'F');
      doc.setFillColor(252, 205, 3);
      doc.rect(marginX + 1.8, y + 0.3, 0.8, boxH - 0.6, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(0, 2, 110);
      safeText(
        doc,
        partIdx === 0 ? 'Remarks & Special Instructions' : 'Remarks & Special Instructions (Continued)',
        marginX + 5.6,
        y + 5.1,
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.4);
      doc.setTextColor(51, 65, 85);
      let ryText = y + 9.2;
      chunk.forEach((ln) => {
        safeText(doc, ln, marginX + 5.6, ryText);
        ryText += 3.8;
      });

      y += boxH + 3.0;
      cursor += chunkCount;
      partIdx += 1;
    }
  }

  // --- 9. Important Information ---
  ensureSpace(26);
  y += 2.0;
  doc.setFillColor(13, 148, 136);
  doc.roundedRect(marginX, y - 3.4, 2.2, 4.2, 0.6, 0.6, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(0, 2, 110);
  safeText(doc, 'Important Information:', marginX + 4.0, y);
  y += 4.2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  for (const para of vm.importantInfo) {
    const lines = safeSplit(doc, para, contentWidth - 8);
    const paraH = lines.length * 3.6 + 4.0;
    ensureSpace(paraH + 1.5);
    doc.setFillColor(246, 253, 252);
    doc.setDrawColor(153, 246, 228);
    doc.setLineWidth(0.28);
    doc.roundedRect(marginX, y - 2.6, contentWidth, paraH, 1.3, 1.3, 'FD');

    doc.setTextColor(51, 65, 85);
    safeText(doc, lines, marginX + 4.0, y + 0.8);
    y += paraH + 1.8;
  }

  drawTicketPageFooter(
    doc,
    pageWidth,
    pageHeight,
    vm.agencyName,
    booking.bookingRef,
    vm.statusBadge,
  );

  await deliverPdfDocument(doc, {
    fileName: vm.fileName,
    title: docTitle,
    subtitle: `${vm.bannerRouteText} · ${vm.statusBadge}`,
    kind: docKind,
    preferPrint: options.preferPrint,
    preview: previewData,
  });
  } catch (err) {
    notifyPdfError(
      docTitle,
      err instanceof Error ? err.message : 'Unable to generate Booking / E-Ticket PDF.',
    );
    throw err;
  }
}
