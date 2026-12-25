import type {
  Booking,
  BusinessSettings,
  HotelMealPlanCode,
  HotelResult,
  HotelRoomOption,
} from './types.ts';
import { formatMoneyDisplay, isCustomerTicketReady } from './businessLogic.ts';
import {
  deliverPdfDocument,
  drawMtiBrandLogoInPdf,
  loadMtiBrandLogoDataUrl,
  notifyPdfError,
  notifyPdfPreparing,
  type MtiBrandLogoAsset,
  type PdfHotelPreviewMeta,
  type PdfPreviewData,
} from './pdfDelivery.ts';

type JsPdfInstance = InstanceType<typeof import('jspdf').jsPDF>;

export interface HotelRoomMetaBreakdown {
  /** Room category name */
  n: string;
  /** Meal plan label or code */
  m: string;
  /** Quantity of rooms */
  q: number;
  /** Max guests per room */
  g: number;
  /** Nightly USD rate per room */
  r: number;
}

export interface HotelItineraryMeta {
  kind: 'hotel_v1';
  hotelName: string;
  starRating: number;
  hotelAddress: string;
  city: string;
  propertyPhone: string;
  roomCategory: string;
  mealPlan: string;
  mealPlanCode?: HotelMealPlanCode;
  bedConfig?: string;
  nights: number;
  roomsCount: number;
  dailyRateUsd: number;
  extraChargesUsd: number;
  freeCancellationDeadline: string;
  refundable: boolean;
  checkInTimeText: string;
  checkOutTimeText: string;
  hotelConfirmationId: string;
  localRepresentative: string;
  couponCode: string;
  rb?: HotelRoomMetaBreakdown[];
}

export interface HotelVoucherRoomRow {
  roomLabel: string;
  roomCategory: string;
  mealPlan: string;
  checkInText: string;
  checkInTimeText: string;
  checkOutText: string;
  checkOutTimeText: string;
  nights: number;
  travelersLabel: string;
  dailyRateText: string;
  extraChargesText: string;
  totalText: string;
}

export interface HotelVoucherViewModel {
  fileName: string;
  withPrice: boolean;
  isConfirmedVoucher: boolean;
  agencyName: string;
  agencyAgentId: string;
  agencyAddress: string;
  agencyPhone: string;
  agencyEmail: string;
  hotelName: string;
  starRating: number;
  city: string;
  hotelAddress: string;
  propertyPhone: string;
  checkInDateText: string;
  checkInTimeText: string;
  checkOutDateText: string;
  checkOutTimeText: string;
  nights: number;
  roomsCount: number;
  guestsCount: number;
  roomCategory: string;
  mealPlan: string;
  bedConfig: string;
  hotelConfirmationId: string;
  hotelConfirmationDisplay: string;
  pnrDisplay: string;
  bookingDateText: string;
  statusWord: string;
  statusBadge: string;
  paymentStatusLabel: string;
  leadGuestName: string;
  contactLine: string;
  registeredGuestsSummary: string;
  requestsArrivalLine: string;
  guests: Array<{
    index: number;
    name: string;
    paxType: string;
    identityLine: string;
  }>;
  roomRows: HotelVoucherRoomRow[];
  fareSummary: {
    dailyRateText: string;
    roomSubtotalText: string;
    serviceFeesText: string;
    taxesFeesText: string;
    taxesText: string;
    discountText: string;
    hasDiscount: boolean;
    promoCode: string;
    grandTotalUsdText: string;
    grandTotalDisplayText: string;
    equivalentUsdText: string;
    displayCurrencyDiffers: boolean;
    displayCurrency: string;
  } | null;
  cancellationPolicyLines: string[];
  cancellationPolicyText: string;
  generalPolicyLines: string[];
  finePrintLines: string[];
  remarksText: string;
  localRepresentative: string;
  couponCode: string;
  couponHeadline: string;
  couponSubtext: string;
}

function toHotelPdfSafeText(input: string): string {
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

function convertMoneyValue(
  amount: number,
  targetCurrency: string,
  rateBdt: number,
  sourceCurrency = 'USD',
): number {
  const safeAmt = Number.isFinite(amount) ? amount : 0;
  const src = (sourceCurrency || 'USD').toUpperCase();
  const dst = (targetCurrency || 'USD').toUpperCase();
  const fx = Number.isFinite(rateBdt) && rateBdt > 0 ? rateBdt : 120;
  if (src === dst) return safeAmt;
  if (src === 'USD' && dst === 'BDT') return safeAmt * fx;
  if (src === 'BDT' && dst === 'USD') return safeAmt / fx;
  return safeAmt;
}

function formatVoucherCurrency(
  amount: number,
  displayCurrency: string,
  rateBdt: number,
  sourceCurrency = 'USD',
  opts?: { dollarSymbol?: boolean },
): string {
  const dst = (displayCurrency || 'USD').toUpperCase();
  const converted = convertMoneyValue(amount, dst, rateBdt, sourceCurrency);
  if (dst === 'BDT') {
    const rounded = Math.round(converted);
    return `BDT ${rounded.toLocaleString('en-US')}`;
  }
  if (opts?.dollarSymbol && dst === 'USD') {
    return `$${converted.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  const raw = formatMoneyDisplay(amount, dst, rateBdt, sourceCurrency)
    .replace(/\u09F3/g, 'BDT ')
    .replace(/\$/g, 'USD ');
  return toHotelPdfSafeText(raw);
}

function safeSplit(doc: JsPdfInstance, text: string, maxWidthMm: number): string[] {
  const safe = toHotelPdfSafeText(text);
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
    ? text.map((t) => toHotelPdfSafeText(t))
    : toHotelPdfSafeText(text);
  doc.text(payload, x, y, {
    align: align ?? 'left',
    charSpace: 0,
  });
}

function computeHotelNights(checkInDate?: string, checkOutDate?: string): number {
  if (!checkInDate || !checkOutDate) return 1;
  const start = new Date(checkInDate).getTime();
  const end = new Date(checkOutDate).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 1;
  return Math.max(1, Math.round((end - start) / 86400000));
}

function formatHotelDateDisplay(raw?: string | number): string {
  if (!raw) return 'Confirmed';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return toHotelPdfSafeText(String(raw));
  return d.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function buildPropertyPhone(city: string): string {
  const normalized = (city || '').toLowerCase();
  if (normalized.includes('dhaka') || normalized.includes('cox') || normalized.includes('sylhet')) {
    return '+880 2-5504-8820';
  }
  if (normalized.includes('dubai')) return '+971 4-409-8800';
  if (normalized.includes('singapore')) return '+65 6535-8800';
  if (normalized.includes('bangkok') || normalized.includes('phuket')) return '+66 2-656-8800';
  if (normalized.includes('kuala')) return '+60 3-2142-8800';
  if (normalized.includes('guangzhou') || normalized.includes('canton')) return '+86 20-8396-8800';
  if (normalized.includes('istanbul')) return '+90 212-334-8800';
  if (normalized.includes('london')) return '+44 20-7937-8800';
  return '+88 09678 332211';
}

function resolveMealPlanLabelFromSelected(
  selected: Array<{ room: HotelRoomOption; qty: number }>,
  defaultBreakfast?: boolean,
): { label: string; code: HotelMealPlanCode } {
  if (selected.length === 0) {
    return defaultBreakfast
      ? { label: 'Breakfast Included (BB)', code: 'BB' }
      : { label: 'Room Only (RO)', code: 'RO' };
  }
  const codes = Array.from(
    new Set(
      selected.map((s) => s.room.mealPlanCode || (s.room.breakfastIncluded ? 'BB' : 'RO')),
    ),
  );
  if (codes.length === 1) {
    const code = codes[0];
    const label =
      selected[0].room.mealPlanLabel ||
      (code === 'HB'
        ? 'Half Board — Breakfast & Dinner (HB)'
        : code === 'BB'
          ? 'Breakfast Included (BB)'
          : 'Room Only (RO)');
    return { label, code };
  }
  if (codes.includes('HB')) {
    return { label: 'Mixed Plan (Includes Half Board HB)', code: 'HB' };
  }
  if (codes.includes('BB')) {
    return { label: 'Mixed Plan (Includes Breakfast BB)', code: 'BB' };
  }
  return { label: 'Room Only (RO)', code: 'RO' };
}

export function buildHotelItineraryMeta(params: {
  hotel: Pick<
    HotelResult,
    | 'id'
    | 'name'
    | 'city'
    | 'address'
    | 'starRating'
    | 'nights'
    | 'roomType'
    | 'freeCancellation'
    | 'breakfastIncluded'
    | 'pricePerNight'
    | 'totalBasePrice'
    | 'checkInTime'
    | 'checkOutTime'
    | 'propertyPhone'
  >;
  selectedRooms?: Array<{ room: HotelRoomOption; qty: number }>;
  checkInDate: string;
  checkOutDate: string;
  baseAmountUsd: number;
  markupAmountUsd: number;
  taxAmountUsd: number;
  couponCode?: string;
  hotelConfirmationId?: string;
}): string {
  const nights = Math.max(
    1,
    params.hotel.nights || computeHotelNights(params.checkInDate, params.checkOutDate),
  );
  const selected = params.selectedRooms && params.selectedRooms.length > 0 ? params.selectedRooms : [];
  const roomsCount = Math.max(
    1,
    selected.reduce((sum, item) => sum + Math.max(1, item.qty), 0),
  );
  const roomCategory =
    selected.length > 0
      ? selected.map((r) => (r.qty > 1 ? `${r.qty}x ${r.room.name}` : r.room.name)).join(', ')
      : params.hotel.roomType || 'Super Deluxe Twin with Balcony';
  const bedConfig =
    selected.length > 0
      ? selected
          .map((r) => r.room.bedConfig)
          .filter(Boolean)
          .slice(0, 2)
          .join(' / ')
      : 'King or Twin Bedding (Subject to availability)';

  const mealMeta = resolveMealPlanLabelFromSelected(selected, params.hotel.breakfastIncluded);

  const refundable =
    selected.length > 0
      ? selected.every((r) => r.room.refundable)
      : Boolean(params.hotel.freeCancellation);
  const freeCancellationDeadline =
    selected.find((r) => r.room.freeCancellationUntil)?.room.freeCancellationUntil ||
    (refundable
      ? '00:01 before check-in day (destination time)'
      : 'Non-refundable promotional room rate');

  const safeBase = Math.max(0, Number(params.baseAmountUsd) || Number(params.hotel.totalBasePrice) || 0);
  const dailyRateUsd =
    safeBase > 0
      ? Math.round((safeBase / (nights * roomsCount)) * 100) / 100
      : Math.max(0, Number(params.hotel.pricePerNight) || 0);
  const extraChargesUsd =
    Math.round(((Number(params.markupAmountUsd) || 0) + (Number(params.taxAmountUsd) || 0)) * 100) / 100;

  const rb: HotelRoomMetaBreakdown[] =
    selected.length > 0
      ? selected.slice(0, 5).map((item) => ({
          n: String(item.room.name).slice(0, 50),
          m: String(item.room.mealPlanCode || (item.room.breakfastIncluded ? 'BB' : 'RO')),
          q: Math.max(1, item.qty),
          g: Math.max(1, item.room.maxGuests || 2),
          r: Math.round((Number(item.room.discountedRate) || dailyRateUsd) * 100) / 100,
        }))
      : [
          {
            n: String(params.hotel.roomType || 'Super Deluxe Twin with Balcony').slice(0, 50),
            m: mealMeta.code,
            q: roomsCount,
            g: 2,
            r: dailyRateUsd,
          },
        ];

  const meta: HotelItineraryMeta = {
    kind: 'hotel_v1',
    hotelName: String(params.hotel.name || 'Partner Hotel').slice(0, 120),
    starRating: Math.max(1, Math.min(5, Math.round(params.hotel.starRating || 4))),
    hotelAddress: String(params.hotel.address || `${params.hotel.city} City Center`).slice(0, 150),
    city: String(params.hotel.city || 'Destination').slice(0, 60),
    propertyPhone: String(params.hotel.propertyPhone || buildPropertyPhone(params.hotel.city || '')).slice(0, 32),
    roomCategory: roomCategory.slice(0, 140),
    mealPlan: mealMeta.label.slice(0, 80),
    mealPlanCode: mealMeta.code,
    bedConfig: bedConfig.slice(0, 90),
    nights,
    roomsCount,
    dailyRateUsd,
    extraChargesUsd,
    freeCancellationDeadline: freeCancellationDeadline.slice(0, 130),
    refundable,
    checkInTimeText: String(params.hotel.checkInTime || '02:00 PM').slice(0, 16),
    checkOutTimeText: String(params.hotel.checkOutTime || '11:00 AM').slice(0, 16),
    hotelConfirmationId: String(params.hotelConfirmationId || '').slice(0, 40),
    localRepresentative: 'MTI Global Hospitality Concierge',
    couponCode: (params.couponCode || 'MTI10').slice(0, 24),
    rb,
  };

  const json = JSON.stringify(meta);
  if (json.length <= 2350) return json;
  const compact = {
    ...meta,
    hotelAddress: meta.hotelAddress.slice(0, 80),
    roomCategory: meta.roomCategory.slice(0, 80),
    freeCancellationDeadline: meta.freeCancellationDeadline.slice(0, 80),
    rb: rb.slice(0, 3),
  };
  const compactJson = JSON.stringify(compact);
  if (compactJson.length <= 2350) return compactJson;
  const { rb: _omit, ...minimal } = compact;
  return JSON.stringify(minimal);
}

export function parseHotelItineraryMeta(raw?: string): HotelItineraryMeta | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<HotelItineraryMeta>;
    if (!parsed || parsed.kind !== 'hotel_v1') return null;
    return {
      kind: 'hotel_v1',
      hotelName: String(parsed.hotelName || 'Partner Hotel'),
      starRating: Math.max(1, Math.min(5, Number(parsed.starRating) || 4)),
      hotelAddress: String(parsed.hotelAddress || ''),
      city: String(parsed.city || ''),
      propertyPhone: String(parsed.propertyPhone || ''),
      roomCategory: String(parsed.roomCategory || 'Super Deluxe Twin with Balcony'),
      mealPlan: String(parsed.mealPlan || 'Room Only (RO)'),
      mealPlanCode: parsed.mealPlanCode,
      bedConfig: parsed.bedConfig ? String(parsed.bedConfig) : undefined,
      nights: Math.max(1, Number(parsed.nights) || 1),
      roomsCount: Math.max(1, Number(parsed.roomsCount) || 1),
      dailyRateUsd: Math.max(0, Number(parsed.dailyRateUsd) || 0),
      extraChargesUsd: Math.max(0, Number(parsed.extraChargesUsd) || 0),
      freeCancellationDeadline: String(parsed.freeCancellationDeadline || ''),
      refundable: Boolean(parsed.refundable),
      checkInTimeText: String(parsed.checkInTimeText || '02:00 PM'),
      checkOutTimeText: String(parsed.checkOutTimeText || '11:00 AM'),
      hotelConfirmationId: String(parsed.hotelConfirmationId || ''),
      localRepresentative: String(parsed.localRepresentative || 'MTI Global Hospitality Concierge'),
      couponCode: String(parsed.couponCode || 'MTI10'),
      rb: Array.isArray(parsed.rb) ? parsed.rb : undefined,
    };
  } catch {
    return null;
  }
}

export function buildHotelVoucherViewModel(
  booking: Booking,
  settings: Pick<
    BusinessSettings,
    | 'companyName'
    | 'brandShortName'
    | 'officeAddress1'
    | 'supportPhone'
    | 'supportEmail'
    | 'defaultCurrency'
    | 'exchangeRateBdt'
  >,
  options: {
    withPrice: boolean;
    forceShowUnmasked?: boolean;
    displayCurrency?: string;
    exchangeRateBdt?: number;
  },
): HotelVoucherViewModel {
  const meta = parseHotelItineraryMeta(booking.itineraryMeta);
  const nights = meta?.nights || computeHotelNights(booking.checkInDate, booking.checkOutDate);
  const roomsCount =
    meta?.roomsCount ||
    (() => {
      const match = String(booking.subtitle || '').match(/(\d+)\s*x/i);
      return match ? Math.max(1, Number(match[1]) || 1) : 1;
    })();
  const hotelName = toHotelPdfSafeText(meta?.hotelName || booking.title || 'Hotel Stay');
  const city = toHotelPdfSafeText(meta?.city || booking.destination || 'Destination');
  const hotelAddress = toHotelPdfSafeText(
    meta?.hotelAddress || `Marina Promenade 14, ${city}`,
  );
  const propertyPhone = toHotelPdfSafeText(meta?.propertyPhone || buildPropertyPhone(city));
  const starRating = meta?.starRating || 5;
  const roomCategory = toHotelPdfSafeText(
    meta?.roomCategory ||
      String(booking.subtitle || '')
        .replace(/^\d+\s*nights?\s*[·|-]\s*/i, '')
        .trim() ||
      'Super Deluxe Twin with Balcony',
  );
  const mealPlan = toHotelPdfSafeText(meta?.mealPlan || 'Breakfast Included (BB)');
  const bedConfig = toHotelPdfSafeText(meta?.bedConfig || 'King or Twin Bedding on Request');
  const checkInTimeText = toHotelPdfSafeText(meta?.checkInTimeText || '02:00 PM');
  const checkOutTimeText = toHotelPdfSafeText(meta?.checkOutTimeText || '11:00 AM');
  const checkInDateText = formatHotelDateDisplay(booking.checkInDate);
  const checkOutDateText = formatHotelDateDisplay(booking.checkOutDate || booking.checkInDate);

  const isConfirmedVoucher =
    booking.status === 'confirmed' ||
    booking.status === 'checked_in' ||
    booking.status === 'completed' ||
    booking.paymentStatus === 'paid';

  const deskReady = options.forceShowUnmasked ? true : isCustomerTicketReady(booking);
  const explicitConfirmation = toHotelPdfSafeText(
    booking.reservationPnr || meta?.hotelConfirmationId || '',
  );
  const hotelConfirmationId = explicitConfirmation || `HTL-${booking.bookingRef.slice(-6)}`;
  const hotelConfirmationDisplay =
    explicitConfirmation && (deskReady || isConfirmedVoucher)
      ? explicitConfirmation
      : 'Pending property confirmation.';
  const pnrDisplay =
    booking.airlinePnr && deskReady
      ? toHotelPdfSafeText(booking.airlinePnr)
      : booking.reservationPnr && deskReady
        ? toHotelPdfSafeText(booking.reservationPnr)
        : 'Pending property confirmation.';

  const passengers =
    Array.isArray(booking.passengers) && booking.passengers.length > 0
      ? booking.passengers
      : [
          {
            title: 'MR.' as const,
            paxType: 'ADULT' as const,
            firstName: booking.customerName || 'Guest',
            lastName: '',
          },
        ];

  const guests = passengers.map((p, idx) => {
    const full = toHotelPdfSafeText(
      `${p.title || ''} ${p.firstName || ''} ${p.lastName || ''}`.trim() || booking.customerName,
    );
    const idParts: string[] = [];
    if (p.nationality) idParts.push(`Nationality: ${p.nationality}`);
    if (p.passportNumber) idParts.push(`Passport/ID: ${p.passportNumber}`);
    if (p.mealPreference) idParts.push(`Preference: ${p.mealPreference}`);
    return {
      index: idx + 1,
      name: full,
      paxType: p.paxType || 'ADULT',
      identityLine: toHotelPdfSafeText(
        idParts.join(' | ') || 'Valid Government Photo ID / Passport at Check-in',
      ),
    };
  });

  const leadGuestName = guests[0]?.name || toHotelPdfSafeText(booking.customerName || 'Valued Guest');
  const registeredGuestsSummary = guests.map((g) => `${g.name} ${g.paxType}`).join(' | ');
  const contactLine = toHotelPdfSafeText(
    [booking.customerEmail, booking.customerPhone].filter(Boolean).join(' | ') ||
      settings.supportEmail ||
      'info@malihatravels.com',
  );
  const requestsArrivalLine = toHotelPdfSafeText(
    [
      booking.notes || 'Check-in Arrival: 14:00 - 18:00. Non-smoking room, High floor if available',
      booking.paymentMethod ? booking.paymentMethod : '',
    ]
      .filter(Boolean)
      .join(' | '),
  );

  const displayCurrency = (options.displayCurrency || settings.defaultCurrency || 'BDT').toUpperCase();
  const rate = options.exchangeRateBdt || settings.exchangeRateBdt || 120;
  const srcCurr = (booking.currency || 'USD').toUpperCase();
  const dailyRate =
    meta?.dailyRateUsd && meta.dailyRateUsd > 0
      ? meta.dailyRateUsd
      : Math.round((Math.max(0, booking.baseAmount) / Math.max(1, nights * roomsCount)) * 100) / 100;
  const taxesAndFeesVal = Math.max(
    0,
    (Number(booking.markupAmount) || 0) + (Number(booking.taxAmount) || 0),
  );
  const discountVal = Math.max(0, Number(booking.discountAmount) || 0);
  const guestsCount = Math.max(1, booking.travelersCount || guests.length);

  // Build individual room rows (`Room 1`, `Room 2`, ...) matching the multi-column Page 2 rate table
  const roomRows: HotelVoucherRoomRow[] = [];
  if (meta?.rb && meta.rb.length > 0) {
    let unitIndex = 1;
    let remainingGuests = guestsCount;
    const totalUnits = meta.rb.reduce((s, r) => s + Math.max(1, r.q), 0);
    meta.rb.forEach((entry) => {
      const qty = Math.max(1, entry.q);
      for (let u = 0; u < qty; u++) {
        const isLastUnit = unitIndex === totalUnits;
        const guestsForRoom = isLastUnit
          ? Math.max(1, remainingGuests)
          : Math.max(1, Math.min(remainingGuests - (totalUnits - unitIndex), entry.g || 2));
        remainingGuests = Math.max(1, remainingGuests - guestsForRoom);
        const unitDailyUsd = entry.r > 0 ? entry.r : dailyRate;
        const unitStayTotalUsd = unitDailyUsd * nights;
        roomRows.push({
          roomLabel: `Room ${unitIndex}`,
          roomCategory: entry.n,
          mealPlan: entry.m,
          checkInText: checkInDateText,
          checkInTimeText,
          checkOutText: checkOutDateText,
          checkOutTimeText,
          nights,
          travelersLabel: `${guestsForRoom} Guest${guestsForRoom > 1 ? 's' : ''}`,
          dailyRateText: options.withPrice
            ? formatVoucherCurrency(unitDailyUsd, displayCurrency, rate, srcCurr)
            : 'CONFIDENTIAL',
          extraChargesText: '(No Extra Charges)',
          totalText: options.withPrice
            ? formatVoucherCurrency(unitStayTotalUsd, displayCurrency, rate, srcCurr)
            : 'PAID',
        });
        unitIndex++;
      }
    });
  } else {
    const baseGuestsEach = Math.floor(guestsCount / roomsCount);
    const extraGuestRemainder = guestsCount % roomsCount;
    for (let u = 1; u <= roomsCount; u++) {
      const paxHere = Math.max(1, baseGuestsEach + (u <= extraGuestRemainder ? 1 : 0));
      const unitStayTotalUsd = dailyRate * nights;
      roomRows.push({
        roomLabel: `Room ${u}`,
        roomCategory,
        mealPlan,
        checkInText: checkInDateText,
        checkInTimeText,
        checkOutText: checkOutDateText,
        checkOutTimeText,
        nights,
        travelersLabel: `${paxHere} Guest${paxHere > 1 ? 's' : ''}`,
        dailyRateText: options.withPrice
          ? formatVoucherCurrency(dailyRate, displayCurrency, rate, srcCurr)
          : 'CONFIDENTIAL',
        extraChargesText: '(No Extra Charges)',
        totalText: options.withPrice
          ? formatVoucherCurrency(unitStayTotalUsd, displayCurrency, rate, srcCurr)
          : 'PAID',
      });
    }
  }

  const fareSummary = options.withPrice
    ? {
        dailyRateText: formatVoucherCurrency(dailyRate, displayCurrency, rate, srcCurr),
        roomSubtotalText: formatVoucherCurrency(booking.baseAmount, displayCurrency, rate, srcCurr),
        serviceFeesText: formatVoucherCurrency(booking.markupAmount, displayCurrency, rate, srcCurr),
        taxesFeesText: formatVoucherCurrency(taxesAndFeesVal, displayCurrency, rate, srcCurr),
        taxesText: formatVoucherCurrency(booking.taxAmount, displayCurrency, rate, srcCurr),
        discountText:
          discountVal > 0
            ? `-${formatVoucherCurrency(discountVal, displayCurrency, rate, srcCurr)}`
            : formatVoucherCurrency(0, displayCurrency, rate, srcCurr),
        hasDiscount: discountVal > 0,
        promoCode: toHotelPdfSafeText(booking.promoCode || ''),
        grandTotalUsdText: formatVoucherCurrency(booking.totalAmount, 'USD', rate, srcCurr, { dollarSymbol: true }),
        grandTotalDisplayText: formatVoucherCurrency(booking.totalAmount, displayCurrency, rate, srcCurr),
        equivalentUsdText:
          displayCurrency !== 'USD'
            ? formatVoucherCurrency(booking.totalAmount, 'USD', rate, srcCurr, { dollarSymbol: true })
            : formatVoucherCurrency(booking.totalAmount, 'BDT', rate, srcCurr),
        displayCurrencyDiffers: displayCurrency !== 'USD',
        displayCurrency,
      }
    : null;

  const agencyName = toHotelPdfSafeText(settings.companyName || 'Maliha Travels International (MTI)');
  const agencyAddress = toHotelPdfSafeText(
    settings.officeAddress1 || 'Banani Experience Center: Sheltech Ayaan, House 58, Road 6 & 11, Block C, Banani, Dhaka',
  );
  const formattedAgencyAddress = /^banani experience center/i.test(agencyAddress)
    ? agencyAddress
    : `Banani Experience Center: ${agencyAddress}`;
  const agencyPhone = toHotelPdfSafeText(settings.supportPhone || '+88 09678 332211');
  const agencyEmail = toHotelPdfSafeText(settings.supportEmail || 'info@malihatravels.com');

  const couponCode = toHotelPdfSafeText(meta?.couponCode || 'MTI10');
  const statusWord = isConfirmedVoucher ? 'CONFIRMED' : 'RESERVED HOLD';
  const statusBadge = isConfirmedVoucher
    ? 'CONFIRMED HOTEL VOUCHER | GUARANTEED ROOM ALLOCATION'
    : 'PRE-CONFIRMATION HOTEL HOLD | PAYMENT / DESK VERIFICATION';
  const paymentStatusLabel = toHotelPdfSafeText((booking.paymentStatus || 'unpaid').toUpperCase());

  const cancellationPolicyLines = meta?.refundable === false
    ? [
        'NON-REFUNDABLE PROMOTIONAL RATE: Cancellations, amendments, or No Show reservations are subject to full stay retention charges per hotel policy.',
        'You can request booking support or special property amendments through MTI Customer Support.',
      ]
    : [
        'FREE CANCELLATION (100% refund) if you cancel or amend this booking before 00:01 before check-in day (destination time). Cancellations or amendments made after 00:01 before check-in day (destination time) will be subject to a hotel fee equal to the booking amount for one night. If the booking is cancelled on the day of check-in or if the customer is No Show, total price for the reservation shall be forfeited.',
        'You can request cancellation or booking assistance through MTI Customer Support.',
      ];

  const fileSuffix = options.withPrice ? 'Hotel-Voucher' : 'Hotel-Voucher-NoPrice';

  return {
    fileName: `${fileSuffix}-${booking.bookingRef}.pdf`,
    withPrice: options.withPrice,
    isConfirmedVoucher,
    agencyName,
    agencyAgentId: 'MTI HOSPITALITY | IATA & ATAB ACCREDITED',
    agencyAddress: formattedAgencyAddress,
    agencyPhone,
    agencyEmail,
    hotelName,
    starRating,
    city,
    hotelAddress,
    propertyPhone,
    checkInDateText,
    checkInTimeText,
    checkOutDateText,
    checkOutTimeText,
    nights,
    roomsCount,
    guestsCount,
    roomCategory,
    mealPlan,
    bedConfig,
    hotelConfirmationId,
    hotelConfirmationDisplay,
    pnrDisplay,
    bookingDateText: formatHotelDateDisplay(booking.createdAt),
    statusWord,
    statusBadge,
    paymentStatusLabel,
    leadGuestName,
    contactLine,
    registeredGuestsSummary,
    requestsArrivalLine,
    guests,
    roomRows,
    fareSummary,
    cancellationPolicyLines,
    cancellationPolicyText: cancellationPolicyLines.join(' '),
    generalPolicyLines: [
      `The meal plan for your selected booking includes ${mealPlan}.`,
      'The primary guest checking in to the hotel must be at least 18 years of age. Children accompanying adults must be between 1-12 years.',
      'It is mandatory for guests to present valid photo identification (Passport or National ID) and address proof at the time of check-in. For direct-pay reservations, the hotel reserves the right to pre-authorize a credit card prior to check-in.',
      'Hotel reserves the right to charge a refundable security deposit at the time of check-in, refunded at check-out upon inspection.',
      'If your child requires additional bedding and/or breakfast options, please notify the property prior to arrival; any extra charges are settled locally per hotel policy.',
      `For any update, User shall pay applicable cancellation or modification charges subject to room availability and revised ${agencyName} & Hotel rates.`,
      'Any e-coupon or promotional discount applied on the original booking shall be forfeited in the event of cancellation or modification.',
      `Standard check-in time is ${checkInTimeText} local time and standard check-out time is ${checkOutTimeText} local time. Early check-in or late check-out is subject to availability and hotel charges.`,
      'The amount paid for the room does not include optional services and incidentals (room service, mini bar, laundry, airport transfers, or telephone calls), payable directly at check-out.',
      'Booking cannot be cancelled on or after the check-in date and time mentioned in this Hotel Confirmation Voucher.',
    ],
    finePrintLines: [
      'CHECK-IN & PROPERTY TERMS: Complimentary High-Speed Internet / Wi-Fi where included. Guests arriving via late flights or airport transfers should contact the hotel front desk or local representative prior to travel using the contact details below. Only registered guests are permitted in guestrooms.',
      `Please note ${agencyName} Global Hospitality Network provides verified confirmation guarantees and exclusive promo rewards on future stays.`,
    ],
    remarksText: toHotelPdfSafeText(
      [
        booking.notes ? `Guest Request: ${booking.notes}` : '',
        booking.addonsSummary ? `Selected Add-ons: ${booking.addonsSummary}` : '',
      ]
        .filter(Boolean)
        .join(' | '),
    ),
    localRepresentative: toHotelPdfSafeText(
      meta?.localRepresentative || 'MTI Global Hospitality Concierge',
    ),
    couponCode,
    couponHeadline: 'Use your Hotel booking ID as E-Coupon before payment.',
    couponSubtext: '*T&C apply. Valid on confirmed MTI stays worldwide. Not valid on cancelled bookings.',
  };
}

/** 6-segment multicolor ribbon matching the reference Hotel-Voucher PDF header */
function drawHotelSpectrumBar(doc: JsPdfInstance, width: number, y = 0, height = 3.0) {
  const stops: Array<[number, number, number]> = [
    [11, 102, 178],  // #0B66B2
    [0, 2, 110],     // #00026E
    [16, 185, 129],  // #10B981
    [245, 158, 11],  // #F59E0B
    [234, 88, 12],   // #EA580C
    [2, 132, 199],   // #0284C7
  ];
  const segW = width / stops.length;
  stops.forEach((rgb, i) => {
    doc.setFillColor(rgb[0], rgb[1], rgb[2]);
    doc.rect(i * segW, y, segW + 0.4, height, 'F');
  });
}

function drawInnerRainbowLine(doc: JsPdfInstance, x: number, y: number, w: number) {
  const stops: Array<[number, number, number]> = [
    [11, 102, 178],
    [0, 2, 110],
    [16, 185, 129],
    [245, 158, 11],
    [234, 88, 12],
    [2, 132, 199],
  ];
  const segW = w / stops.length;
  stops.forEach((rgb, i) => {
    doc.setFillColor(rgb[0], rgb[1], rgb[2]);
    doc.rect(x + i * segW, y, segW + 0.2, 0.85, 'F');
  });
}

function drawOuterPageFrame(doc: JsPdfInstance, pageWidth: number, pageHeight: number) {
  drawHotelSpectrumBar(doc, pageWidth, 0, 3.0);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.32);
  doc.roundedRect(7, 7, pageWidth - 14, pageHeight - 14, 1.6, 1.6, 'S');
}

/** Official MTI brand logo image fitted cleanly inside the Hotel Confirmation Voucher header */
function drawVoucherNavyLogo(
  doc: JsPdfInstance,
  x: number,
  y: number,
  caption: string,
  logoAsset?: MtiBrandLogoAsset | null,
) {
  const w = 36;
  const h = 18.5;
  drawMtiBrandLogoInPdf(doc, x, y, w, h, logoAsset, { align: 'right' });

  // Blue agency caption underneath
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.setTextColor(2, 132, 199);
  safeText(doc, caption, x + w, y + h + 3.2, 'right');
}

/** Split crimson + navy MTI Rewards emblem inside the Club Limitless promo card */
function drawRewardsSplitLogo(doc: JsPdfInstance, x: number, y: number) {
  doc.setFillColor(0, 2, 110);
  doc.roundedRect(x, y, 36, 11.4, 1.8, 1.8, 'F');

  doc.setFillColor(220, 38, 38);
  doc.roundedRect(x + 2.0, y + 1.6, 10.2, 8.2, 1.2, 1.2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(255, 255, 255);
  safeText(doc, 'MTI', x + 7.1, y + 6.9, 'center');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(96, 165, 250);
  safeText(doc, 'rewards', x + 14.4, y + 7.2);
}

/** Green circle checkmark badge for confirmed status */
function drawStatusCheckCircle(doc: JsPdfInstance, cx: number, cy: number, r: number, confirmed: boolean) {
  if (confirmed) {
    doc.setFillColor(16, 185, 129);
    doc.circle(cx, cy, r, 'F');
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.75);
    doc.line(cx - r * 0.42, cy + 0.1, cx - r * 0.1, cy + r * 0.34);
    doc.line(cx - r * 0.1, cy + r * 0.34, cx + r * 0.44, cy - r * 0.32);
  } else {
    doc.setFillColor(245, 158, 11);
    doc.circle(cx, cy, r, 'F');
    doc.setDrawColor(255, 255, 255);
    doc.setLineWidth(0.65);
    doc.line(cx, cy - r * 0.45, cx, cy + 0.2);
    doc.line(cx, cy + 0.2, cx + r * 0.36, cy + r * 0.2);
  }
}

function drawStarIcon(doc: JsPdfInstance, cx: number, cy: number, r: number, filled = true) {
  if (filled) {
    doc.setFillColor(245, 158, 11);
  } else {
    doc.setFillColor(226, 232, 240);
  }
  doc.triangle(cx, cy - r, cx - r * 0.58, cy + r * 0.72, cx + r * 0.58, cy + r * 0.72, 'F');
  doc.triangle(cx - r * 0.92, cy - r * 0.18, cx + r * 0.92, cy - r * 0.18, cx, cy + r * 0.5, 'F');
}

function drawSectionHeading(doc: JsPdfInstance, title: string, x: number, y: number, w: number): number {
  doc.setFillColor(250, 204, 21); // #FACC15
  doc.roundedRect(x, y - 4.2, 2.3, 5.2, 0.9, 0.9, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.0);
  doc.setTextColor(8, 145, 178); // #0891B2
  safeText(doc, title, x + 4.4, y);

  const lineY = y + 3.2;
  doc.setFillColor(8, 145, 178);
  doc.rect(x, lineY, w, 0.55, 'F');
  return lineY + 4.8;
}

function drawRunningHeader(doc: JsPdfInstance, x: number, w: number, bookingRef: string): number {
  const hy = 15.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(8, 145, 178);
  safeText(doc, 'HOTEL CONFIRMATION VOUCHER', x, hy);

  doc.setTextColor(51, 65, 85);
  safeText(doc, `MTI Booking ID - ${bookingRef}`, x + w, hy, 'right');

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.32);
  doc.line(x, hy + 4.2, x + w, hy + 4.2);
  return hy + 9.2;
}

function drawHollowTealBulletList(
  doc: JsPdfInstance,
  items: string[],
  x: number,
  startY: number,
  contentW: number,
  ensurePageSpace: (neededMm: number) => void,
): number {
  let y = startY;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const lineH = 3.85;

  items.forEach((item) => {
    const lines = safeSplit(doc, item, contentW - 8);
    const blockH = lines.length * lineH + 2.0;
    ensurePageSpace(blockH + 2);

    doc.setDrawColor(8, 145, 178);
    doc.setLineWidth(0.42);
    doc.circle(x + 2.5, y - 1.1, 0.85, 'S');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    lines.forEach((ln) => {
      safeText(doc, ln, x + 6.5, y);
      y += lineH;
    });
    y += 1.6;
  });
  return y;
}

function drawHotelPageFooter(
  doc: JsPdfInstance,
  pageWidth: number,
  pageHeight: number,
  agencyName: string,
  bookingRef: string,
) {
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.28);
    doc.line(12, pageHeight - 13.0, pageWidth - 12, pageHeight - 13.0);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    safeText(
      doc,
      `${agencyName} | Hotel Confirmation Voucher | ID: ${bookingRef}`,
      12,
      pageHeight - 8.6,
    );

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(51, 65, 85);
    safeText(doc, `${p}/${totalPages}`, pageWidth - 12, pageHeight - 8.6, 'right');
  }
}

export function renderHotelVoucherPdfDocument(
  doc: JsPdfInstance,
  booking: Booking,
  settings: Pick<
    BusinessSettings,
    | 'companyName'
    | 'brandShortName'
    | 'officeAddress1'
    | 'supportPhone'
    | 'supportEmail'
    | 'defaultCurrency'
    | 'exchangeRateBdt'
  >,
  options: {
    withPrice: boolean;
    forceShowUnmasked?: boolean;
    displayCurrency?: string;
    exchangeRateBdt?: number;
    logoAsset?: MtiBrandLogoAsset | null;
  },
): HotelVoucherViewModel {
  const vm = buildHotelVoucherViewModel(booking, settings, options);
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  // =========================================================================
  // PAGE 1 — Header, Rewards Card, Confirmation Text, Hotel Details
  // =========================================================================
  drawOuterPageFrame(doc, pageWidth, pageHeight);

  let y = 19.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17.5);
  doc.setTextColor(51, 65, 85);
  safeText(doc, 'Hotel Confirmation Voucher', marginX, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.4);
  doc.setTextColor(51, 65, 85);
  safeText(doc, `MTI Booking ID - ${booking.bookingRef}`, marginX, y + 6.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  safeText(doc, `Booking Date - ${vm.bookingDateText}`, marginX, y + 11.8);

  drawVoucherNavyLogo(doc, pageWidth - marginX - 36, 11.4, vm.agencyName, options.logoAsset);

  y = 37.5;
  drawInnerRainbowLine(doc, marginX, y, contentWidth);
  y += 7.2;

  // Greeting & Print Label
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(30, 41, 59);
  safeText(doc, `Dear ${vm.leadGuestName},`, marginX, y);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.6);
  doc.setTextColor(8, 145, 178);
  safeText(doc, 'PRINT BOOKING CONFIRMATION', pageWidth - marginX, y, 'right');

  y += 5.2;

  // Emerald / Amber Confirmation Banner
  const bannerFill: [number, number, number] = vm.isConfirmedVoucher ? [236, 253, 245] : [255, 251, 235];
  const bannerStroke: [number, number, number] = vm.isConfirmedVoucher ? [16, 185, 129] : [245, 158, 11];
  const bannerTextColor: [number, number, number] = vm.isConfirmedVoucher ? [5, 150, 105] : [180, 83, 9];
  doc.setFillColor(bannerFill[0], bannerFill[1], bannerFill[2]);
  doc.setDrawColor(bannerStroke[0], bannerStroke[1], bannerStroke[2]);
  doc.setLineWidth(0.42);
  doc.roundedRect(marginX, y, contentWidth, 12.6, 2.2, 2.2, 'FD');

  drawStatusCheckCircle(doc, marginX + 7.5, y + 6.3, 3.8, vm.isConfirmedVoucher);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.2);
  doc.setTextColor(bannerTextColor[0], bannerTextColor[1], bannerTextColor[2]);
  safeText(
    doc,
    vm.isConfirmedVoucher
      ? 'Your Booking is confirmed.'
      : 'Your Reservation is held — Payment & Desk Verification Pending.',
    marginX + 15.0,
    y + 7.7,
  );

  y += 16.4;

  // MTI Club Limitless Rewards Promo Box
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.32);
  doc.roundedRect(marginX, y, contentWidth, 17.5, 2.4, 2.4, 'FD');

  drawRewardsSplitLogo(doc, marginX + 4.5, y + 3.0);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(30, 41, 59);
  safeText(doc, 'MTI Club Limitless Rewards !', marginX + 46, y + 7.0);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.3);
  doc.setTextColor(71, 85, 105);
  safeText(
    doc,
    'Get Free Room Night with 4 Hotel Bookings | Earn Instant Travel Credit',
    marginX + 46,
    y + 12.2,
  );

  y += 23.8;

  // Confirmation Letter Paragraphs
  const narrativeParagraphs: Array<{ text: string; bold?: boolean }> = [
    { text: `Thank you for using ${vm.agencyName} to book your hotel accommodation.` },
    { text: `For your reference, your MTI Booking ID is ${booking.bookingRef}.` },
    { text: `The Hotel Confirmation ID is ${vm.hotelConfirmationDisplay}` },
    { text: `PNR is ${vm.pnrDisplay}` },
    {
      text: vm.isConfirmedVoucher
        ? `Kindly note, your booking is CONFIRMED and you are not required to contact the hotel or ${vm.agencyName} to reconfirm the same.`
        : `Kindly note, your booking is currently RESERVED ON HOLD pending payment settlement and ${vm.agencyName} Desk confirmation.`,
      bold: true,
    },
    {
      text: 'If your hotel booking includes a complimentary car transfer, please call the hotel directly to provide your travel details.',
    },
    { text: 'You will need to carry a printout of this voucher and present it at the hotel at the time of check-in.' },
    { text: `We hope you have a pleasant stay and look forward to assisting you again! Team ${vm.agencyName}.` },
  ];

  narrativeParagraphs.forEach((p) => {
    doc.setFont('helvetica', p.bold ? 'bold' : 'normal');
    doc.setFontSize(7.6);
    doc.setTextColor(p.bold ? 30 : 51, p.bold ? 41 : 65, p.bold ? 59 : 85);
    const lines = safeSplit(doc, p.text, contentWidth);
    lines.forEach((ln) => {
      safeText(doc, ln, marginX, y);
      y += 4.2;
    });
    y += 1.2;
  });

  y += 1.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(0, 2, 110);
  safeText(doc, 'THIS IS YOUR HOTEL CONFIRMATION VOUCHER.', pageWidth / 2, y, 'center');
  y += 4.5;
  safeText(
    doc,
    'A PRINTED COPY OF THIS MUST BE PRESENTED AT THE HOTEL AT THE TIME OF CHECK-IN.',
    pageWidth / 2,
    y,
    'center',
  );

  y += 9.5;

  // Hotel Details Section
  y = drawSectionHeading(doc, 'Hotel Details', marginX, y, contentWidth);
  y += 1.6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(30, 41, 59);
  safeText(doc, `${vm.hotelName}, ${vm.city.toUpperCase()}`, marginX, y);

  // 5 Star Icons on the right
  const starsToDraw = Math.max(1, Math.min(5, vm.starRating));
  const starGap = 4.2;
  const starStartX = pageWidth - marginX - 4 * starGap - 1.5;
  for (let s = 0; s < 5; s++) {
    drawStarIcon(doc, starStartX + s * starGap, y - 1.1, 1.55, s < starsToDraw);
  }

  y += 4.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(100, 116, 139);
  safeSplit(doc, vm.hotelAddress, contentWidth).forEach((ln) => {
    safeText(doc, ln, marginX, y);
    y += 3.8;
  });

  y += 3.0;

  // Clean 2-Column Metadata Table matching Page 1 of the reference PDF
  const metaLabelColW = 39;
  const metaValColW = contentWidth - metaLabelColW;
  const hotelDetailRows: Array<{ label: string; value: string; boldValue?: boolean }> = [
    { label: 'Primary Guest :', value: vm.leadGuestName, boldValue: true },
    { label: 'Guest Contact :', value: vm.contactLine },
    { label: 'Room Category :', value: vm.roomCategory },
    { label: 'Meal Plan :', value: vm.mealPlan },
    { label: 'Payment Status :', value: vm.paymentStatusLabel, boldValue: true },
    { label: 'Registered Guests :', value: vm.registeredGuestsSummary },
    { label: 'Requests / Arrival :', value: vm.requestsArrivalLine },
  ];

  hotelDetailRows.forEach((row) => {
    if (y > pageHeight - 20) return;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(51, 65, 85);
    safeText(doc, row.label, marginX, y);

    doc.setFont('helvetica', row.boldValue ? 'bold' : 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(row.boldValue ? 0 : 51, row.boldValue ? 2 : 65, row.boldValue ? 110 : 85);
    const valLines = safeSplit(doc, row.value, metaValColW);
    valLines.forEach((ln, idx) => {
      if (y + idx * 4.0 > pageHeight - 17) return;
      safeText(doc, ln, marginX + metaLabelColW, y + idx * 4.0);
    });
    y += Math.max(1, valLines.length) * 4.0 + 1.5;
  });

  // =========================================================================
  // PAGE 2 — Room Table, Totals, Cancellation Policy & General Hotel Policy
  // =========================================================================
  doc.addPage();
  drawOuterPageFrame(doc, pageWidth, pageHeight);
  y = drawRunningHeader(doc, marginX, contentWidth, booking.bookingRef);

  const ensurePageSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 18) {
      doc.addPage();
      drawOuterPageFrame(doc, pageWidth, pageHeight);
      y = drawRunningHeader(doc, marginX, contentWidth, booking.bookingRef);
    }
  };

  if (vm.fareSummary) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(71, 85, 105);
    safeText(
      doc,
      `All prices indicated below are in ${vm.fareSummary.displayCurrency}`,
      pageWidth - marginX,
      y,
      'right',
    );
    y += 3.5;

    // 8-column Room Rate Table matching Page 2 of the PDF
    // Total width = 182mm: [18, 30, 30, 14, 18, 23, 25, 24] = 182
    const cols = [17, 30, 30, 14, 18, 23, 26, contentWidth - 158];
    const headers = ['Room', 'Check In', 'Check Out', '#Nights', 'Travelers', 'Daily Rate', 'Extra Charges', 'Total'];

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.32);
    doc.rect(marginX, y, contentWidth, 8.2, 'F');
    doc.line(marginX, y, marginX + contentWidth, y);
    doc.line(marginX, y + 8.2, marginX + contentWidth, y + 8.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.3);
    doc.setTextColor(30, 41, 59);
    let tx = marginX;
    headers.forEach((h, i) => {
      safeText(doc, h, tx + 2.0, y + 5.3);
      tx += cols[i];
    });
    y += 8.2;

    vm.roomRows.forEach((r) => {
      const checkInLines = [r.checkInText, `(${r.checkInTimeText})`];
      const checkOutLines = [r.checkOutText, `(${r.checkOutTimeText})`];
      const rowH = 12.8;
      ensurePageSpace(rowH + 4);

      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.25);
      doc.line(marginX, y + rowH, marginX + contentWidth, y + rowH);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2);
      doc.setTextColor(51, 65, 85);

      let cx = marginX;
      safeText(doc, r.roomLabel, cx + 2.0, y + 5.2);
      cx += cols[0];

      checkInLines.forEach((ln, idx) => safeText(doc, ln, cx + 2.0, y + 4.8 + idx * 3.8));
      cx += cols[1];

      checkOutLines.forEach((ln, idx) => safeText(doc, ln, cx + 2.0, y + 4.8 + idx * 3.8));
      cx += cols[2];

      safeText(doc, String(r.nights), cx + 2.0, y + 5.2);
      cx += cols[3];

      safeText(doc, r.travelersLabel, cx + 2.0, y + 5.2);
      cx += cols[4];

      safeText(doc, r.dailyRateText, cx + 2.0, y + 5.2);
      cx += cols[5];

      safeText(doc, r.extraChargesText, cx + 2.0, y + 5.2);
      cx += cols[6];

      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 41, 59);
      safeText(doc, r.totalText, cx + 2.0, y + 5.2);

      y += rowH;
    });

    y += 6.5;
    ensurePageSpace(30);

    // Right-Aligned Financial Totals Block
    const labelAnchorX = marginX + contentWidth - 42;
    const valAnchorX = pageWidth - marginX - 1;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.0);
    doc.setTextColor(0, 2, 110);
    safeText(doc, 'Sub Total :', labelAnchorX, y, 'right');
    safeText(doc, vm.fareSummary.roomSubtotalText, valAnchorX, y, 'right');
    y += 6.2;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2);
    doc.setTextColor(71, 85, 105);
    safeText(doc, 'Taxes & Service Fees :', labelAnchorX, y, 'right');
    doc.setTextColor(51, 65, 85);
    safeText(doc, vm.fareSummary.taxesFeesText, valAnchorX, y, 'right');
    y += 5.4;

    if (vm.fareSummary.hasDiscount) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.0);
      doc.setTextColor(5, 150, 105);
      const isAgentDisc = /AGENT-/i.test(vm.fareSummary.promoCode || '');
      const discLabel = isAgentDisc
        ? vm.fareSummary.promoCode.includes('+')
          ? `Agent & Promo Discount (${vm.fareSummary.promoCode}) :`
          : `Agent Discount on Base (${vm.fareSummary.promoCode}) :`
        : `Promo Discount (${vm.fareSummary.promoCode || 'COUPON'}) :`;
      safeText(doc, discLabel, labelAnchorX, y, 'right');
      safeText(doc, vm.fareSummary.discountText, valAnchorX, y, 'right');
      y += 5.4;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.4);
    doc.setTextColor(0, 2, 110);
    safeText(doc, `Grand Total in ${vm.fareSummary.displayCurrency} :`, labelAnchorX, y, 'right');
    safeText(doc, vm.fareSummary.grandTotalDisplayText, valAnchorX, y, 'right');
    y += 5.8;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.0);
    doc.setTextColor(71, 85, 105);
    const equivLabel = vm.fareSummary.displayCurrencyDiffers ? 'Equivalent in USD :' : 'Equivalent in BDT :';
    safeText(doc, equivLabel, labelAnchorX, y, 'right');
    doc.setTextColor(51, 65, 85);
    safeText(doc, vm.fareSummary.equivalentUsdText, valAnchorX, y, 'right');
    y += 10.5;
  } else {
    // Non-price confidential guest/agent copy
    doc.setFillColor(240, 253, 250);
    doc.setDrawColor(8, 145, 178);
    doc.setLineWidth(0.35);
    doc.roundedRect(marginX, y, contentWidth, 16, 2.0, 2.0, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(0, 2, 110);
    safeText(
      doc,
      `PREPAID ROOM ALLOCATION — ${vm.roomsCount} ROOM(S), ${vm.nights} NIGHT(S), ${vm.guestsCount} GUEST(S)`,
      pageWidth / 2,
      y + 6.5,
      'center',
    );
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(51, 65, 85);
    safeText(
      doc,
      `${vm.checkInDateText} (${vm.checkInTimeText}) to ${vm.checkOutDateText} (${vm.checkOutTimeText}) | Confidential Rate Voucher`,
      pageWidth / 2,
      y + 11.8,
      'center',
    );
    y += 22.0;
  }

  // Hotel Cancellation Policy
  ensurePageSpace(38);
  y = drawSectionHeading(doc, 'Hotel Cancellation Policy', marginX, y, contentWidth);
  y += 1.6;
  y = drawHollowTealBulletList(doc, vm.cancellationPolicyLines, marginX, y, contentWidth, ensurePageSpace);
  y += 4.5;

  // General Hotel Policy
  ensurePageSpace(42);
  y = drawSectionHeading(doc, 'General Hotel Policy', marginX, y, contentWidth);
  y += 1.6;
  y = drawHollowTealBulletList(doc, vm.generalPolicyLines, marginX, y, contentWidth, ensurePageSpace);

  // =========================================================================
  // PAGE 3 — The Fine Print, MTI Contact Info, Local Contact Info & Coupon Card
  // =========================================================================
  doc.addPage();
  drawOuterPageFrame(doc, pageWidth, pageHeight);
  y = drawRunningHeader(doc, marginX, contentWidth, booking.bookingRef);

  y = drawSectionHeading(doc, 'The Fine Print', marginX, y, contentWidth);
  y += 1.6;
  const fineItems = vm.remarksText ? [...vm.finePrintLines, vm.remarksText] : vm.finePrintLines;
  y = drawHollowTealBulletList(doc, fineItems, marginX, y, contentWidth, ensurePageSpace);
  y += 5.0;

  // MTI Contact Info
  ensurePageSpace(36);
  y = drawSectionHeading(doc, 'MTI Contact Info', marginX, y, contentWidth);
  y += 1.8;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(30, 41, 59);
  safeText(doc, vm.agencyName, marginX, y);
  y += 4.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(71, 85, 105);
  safeSplit(doc, vm.agencyAddress, contentWidth).forEach((ln) => {
    safeText(doc, ln, marginX, y);
    y += 4.2;
  });
  y += 1.4;

  const contactLabelW = 35;
  [
    { label: 'Email :', value: vm.agencyEmail, bold: false },
    { label: 'Telephone :', value: vm.agencyPhone, bold: false },
    { label: 'Booking Status :', value: vm.statusWord, bold: true },
  ].forEach((row) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(51, 65, 85);
    safeText(doc, row.label, marginX, y);

    doc.setFont('helvetica', row.bold ? 'bold' : 'normal');
    doc.setTextColor(row.bold ? 0 : 51, row.bold ? 2 : 65, row.bold ? 110 : 85);
    safeText(doc, row.value, marginX + contactLabelW, y);
    y += 5.0;
  });

  y += 5.0;

  // Local Contact Info
  ensurePageSpace(28);
  y = drawSectionHeading(doc, 'Local Contact Info', marginX, y, contentWidth);
  y += 1.8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(71, 85, 105);
  safeText(
    doc,
    'In case you face any problems at the time of check-in, please contact our local representative:',
    marginX,
    y,
  );
  y += 5.2;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(30, 41, 59);
  safeText(doc, vm.localRepresentative, marginX, y);
  y += 5.4;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  safeText(doc, 'Telephone :', marginX, y);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(0, 2, 110);
  safeText(doc, `${vm.agencyPhone} (Property Direct: ${vm.propertyPhone})`, marginX + contactLabelW, y);
  y += 9.5;

  // Next-Booking 10% E-Coupon Promotional Card (Cream Yellow Fill + Crimson Border + Brown Left Badge)
  ensurePageSpace(38);
  const couponCardH = 26.5;
  doc.setFillColor(254, 249, 195); // #FEF9C3
  doc.setDrawColor(220, 38, 38);   // #DC2626
  doc.setLineWidth(0.48);
  doc.roundedRect(marginX, y, contentWidth, couponCardH, 2.4, 2.4, 'FD');

  // Left Amber-Brown Coupon Badge
  const leftBadgeX = marginX + 3.2;
  const leftBadgeY = y + 3.2;
  const leftBadgeW = 55;
  const leftBadgeH = couponCardH - 6.4;
  doc.setFillColor(146, 64, 14); // #92400E
  doc.roundedRect(leftBadgeX, leftBadgeY, leftBadgeW, leftBadgeH, 2.0, 2.0, 'F');

  // Gold dot + Crimson vertical accent stripe inside badge
  doc.setFillColor(250, 204, 21);
  doc.circle(leftBadgeX + 6.2, leftBadgeY + 4.8, 3.2, 'F');
  doc.setFillColor(220, 38, 38);
  doc.rect(leftBadgeX + 5.9, leftBadgeY + 2.0, 0.75, leftBadgeH - 4.0, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(255, 255, 255);
  safeText(doc, 'Get Flat 10% off on your next', leftBadgeX + 12.2, leftBadgeY + 6.8);
  safeText(doc, 'Hotel Booking on MTI', leftBadgeX + 12.2, leftBadgeY + 11.4);

  // Right-side E-Coupon Headline & Terms
  const rightCouponX = leftBadgeX + leftBadgeW + 5.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(120, 53, 15);
  safeText(doc, vm.couponHeadline, rightCouponX, y + 10.6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(120, 53, 15);
  safeText(
    doc,
    `${vm.couponSubtext} | Promo Code: ${vm.couponCode}`,
    rightCouponX,
    y + 17.5,
  );

  y += couponCardH + 7.5;

  // Final Bold Note below Coupon Box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(51, 65, 85);
  const noteText = `Note: Please keep this voucher available at check-in. For booking assistance, contact ${vm.agencyEmail} or ${vm.agencyPhone}; property confirmation remains separate from payment.`;
  safeSplit(doc, noteText, contentWidth).forEach((ln) => {
    safeText(doc, ln, marginX, y);
    y += 4.2;
  });

  drawHotelPageFooter(doc, pageWidth, pageHeight, vm.agencyName, booking.bookingRef);
  return vm;
}

export async function downloadHotelVoucherPdf(
  booking: Booking,
  settings: Pick<
    BusinessSettings,
    | 'companyName'
    | 'brandShortName'
    | 'officeAddress1'
    | 'supportPhone'
    | 'supportEmail'
    | 'defaultCurrency'
    | 'exchangeRateBdt'
  >,
  options: {
    withPrice: boolean;
    forceShowUnmasked?: boolean;
    displayCurrency?: string;
    exchangeRateBdt?: number;
    preferPrint?: boolean;
  },
): Promise<void> {
  const vm = buildHotelVoucherViewModel(booking, settings, options);
  const docTitle = vm.isConfirmedVoucher
    ? `Hotel Confirmation Voucher (${booking.bookingRef})`
    : `Hotel Reservation Slip (${booking.bookingRef})`;
  const docKind = vm.isConfirmedVoucher ? 'eticket' : 'booking';

  const hotelPreviewMeta: PdfHotelPreviewMeta = {
    hotelName: vm.hotelName,
    starRating: vm.starRating,
    city: vm.city,
    address: vm.hotelAddress,
    checkIn: vm.checkInDateText,
    checkInTime: vm.checkInTimeText,
    checkOut: vm.checkOutDateText,
    checkOutTime: vm.checkOutTimeText,
    nights: vm.nights,
    rooms: vm.roomsCount,
    roomCategory: vm.roomCategory,
    mealPlan: vm.mealPlan,
    voucherNo: vm.hotelConfirmationId,
    couponCode: vm.couponCode,
    isConfirmed: vm.isConfirmedVoucher,
  };

  const previewData: PdfPreviewData = {
    title: docTitle,
    subtitle: `${vm.hotelName} · ${vm.city} (${vm.nights} Night${vm.nights > 1 ? 's' : ''}, ${vm.roomsCount} Room${vm.roomsCount > 1 ? 's' : ''})`,
    badge: vm.isConfirmedVoucher ? 'HOTEL CONFIRMATION VOUCHER' : 'HOTEL RESERVATION HOLD',
    amountLabel: vm.fareSummary ? `Grand Total (${vm.fareSummary.displayCurrency})` : undefined,
    amountValue: vm.fareSummary?.grandTotalDisplayText,
    fields: [
      { label: 'MTI Booking ID', value: booking.bookingRef },
      { label: 'Hotel Confirmation ID', value: vm.hotelConfirmationDisplay },
      { label: 'Primary Guest', value: vm.leadGuestName },
      { label: 'Property & Rating', value: `${vm.hotelName} (${vm.starRating}-Star)` },
      { label: 'Check-In', value: `${vm.checkInDateText} (${vm.checkInTimeText})` },
      { label: 'Check-Out', value: `${vm.checkOutDateText} (${vm.checkOutTimeText})` },
      { label: 'Room & Meal Plan', value: `${vm.roomCategory} | ${vm.mealPlan}` },
      { label: 'Payment Status', value: vm.paymentStatusLabel },
    ],
    footerNote: `Printed copy required at hotel check-in | ${vm.statusBadge}`,
    hotelMeta: hotelPreviewMeta,
  };

  notifyPdfPreparing({
    title: docTitle,
    subtitle: `${vm.hotelName} (${vm.city})`,
    kind: docKind,
    fileName: vm.fileName,
    preferPrint: options.preferPrint,
    preview: previewData,
  });

  try {
    const [{ jsPDF }, mtiLogoAsset] = await Promise.all([
      import('jspdf'),
      loadMtiBrandLogoDataUrl(),
    ]);
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    renderHotelVoucherPdfDocument(doc, booking, settings, { ...options, logoAsset: mtiLogoAsset });

    await deliverPdfDocument(doc, {
      fileName: vm.fileName,
      title: docTitle,
      subtitle: `${vm.hotelName} · ${vm.city}`,
      kind: docKind,
      preferPrint: options.preferPrint,
      preview: previewData,
    });
  } catch (err) {
    notifyPdfError(
      docTitle,
      err instanceof Error ? err.message : 'Unable to generate Hotel Confirmation Voucher PDF.',
    );
    throw err;
  }
}
