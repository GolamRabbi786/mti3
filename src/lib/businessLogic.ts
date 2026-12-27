import type {
  AgentApplicationInput,
  AgentApprovalStatus,
  Booking,
  BookingPassenger,
  BookingStatus,
  BookingType,
  BusinessSettings,
  CustomProfileField,
  CustomProfileTheme,
  FlightResult,
  GdsBookingClassAvailability,
  GdsChannelKey,
  ManualPaymentGateway,
  ManualPaymentGatewayAudience,
  ManualPaymentGatewayTheme,
  ManualPaymentGatewayType,
  PackageCategory,
  PaymentStatus,
  PaymentVerificationStatus,
  Promotion,
  TicketServiceStatus,
  TicketServiceType,
  TravelPackage,
  UserProfile,
  UserRole,
  WalletTransaction,
  WalletTransactionType,
} from './types.ts';

export const WALLET_PAYMENT_LABEL = 'Main Balance (Advance Deposit)';

export const MANUAL_GATEWAY_METHOD_PREFIX = 'manual:';

export const MANUAL_PAYMENT_GATEWAY_THEMES: Record<
  ManualPaymentGatewayTheme,
  {
    label: string;
    gradient: string;
    softBg: string;
    border: string;
    accentHex: string;
    badgeBg: string;
    ring: string;
  }
> = {
  navy: {
    label: 'Royal Navy',
    gradient: 'from-[#00026E] via-[#1338B8] to-[#0284C7]',
    softBg: 'from-blue-50/95 via-indigo-50/75 to-sky-50/85',
    border: 'border-indigo-300',
    accentHex: '#00026E',
    badgeBg: 'bg-indigo-100 text-[#00026E]',
    ring: 'ring-indigo-400',
  },
  emerald: {
    label: 'Emerald Teal',
    gradient: 'from-emerald-700 via-teal-600 to-cyan-600',
    softBg: 'from-emerald-50/95 via-teal-50/75 to-cyan-50/85',
    border: 'border-emerald-300',
    accentHex: '#059669',
    badgeBg: 'bg-emerald-100 text-emerald-800',
    ring: 'ring-emerald-400',
  },
  rose: {
    label: 'Magenta Rose',
    gradient: 'from-rose-600 via-pink-600 to-fuchsia-600',
    softBg: 'from-rose-50/95 via-pink-50/75 to-fuchsia-50/85',
    border: 'border-rose-300',
    accentHex: '#E11D48',
    badgeBg: 'bg-rose-100 text-rose-800',
    ring: 'ring-rose-400',
  },
  amber: {
    label: 'Sunset Gold',
    gradient: 'from-amber-500 via-orange-500 to-rose-500',
    softBg: 'from-amber-50/95 via-orange-50/75 to-yellow-50/85',
    border: 'border-amber-300',
    accentHex: '#D97706',
    badgeBg: 'bg-amber-100 text-amber-900',
    ring: 'ring-amber-400',
  },
  violet: {
    label: 'Royal Violet',
    gradient: 'from-violet-700 via-purple-600 to-fuchsia-600',
    softBg: 'from-violet-50/95 via-purple-50/75 to-fuchsia-50/85',
    border: 'border-violet-300',
    accentHex: '#7C3AED',
    badgeBg: 'bg-violet-100 text-violet-900',
    ring: 'ring-violet-400',
  },
  cyan: {
    label: 'Ocean Cyan',
    gradient: 'from-cyan-700 via-sky-600 to-blue-700',
    softBg: 'from-cyan-50/95 via-sky-50/75 to-blue-50/85',
    border: 'border-cyan-300',
    accentHex: '#0284C7',
    badgeBg: 'bg-cyan-100 text-cyan-900',
    ring: 'ring-cyan-400',
  },
  indigo: {
    label: 'Electric Indigo',
    gradient: 'from-indigo-700 via-blue-600 to-violet-600',
    softBg: 'from-indigo-50/95 via-blue-50/75 to-violet-50/85',
    border: 'border-indigo-300',
    accentHex: '#4338CA',
    badgeBg: 'bg-indigo-100 text-indigo-900',
    ring: 'ring-indigo-400',
  },
};

export const DEFAULT_MANUAL_PAYMENT_GATEWAYS: ManualPaymentGateway[] = [
  {
    id: 'gw_brac_bank',
    label: 'BRAC Bank PLC (Corporate)',
    type: 'bank',
    providerName: 'BRAC Bank PLC',
    accountName: 'Maliha Travels International',
    accountNumber: '1501203948120001',
    branch: 'Banani Branch, Dhaka',
    routingNumber: '060260434',
    swiftCode: 'BRAKBDDH',
    instructions: 'Send via NPSB, RTGS, BEFTN or BRAC Astha, then enter your TrxID/UTR and attach the transfer slip.',
    badge: 'Corporate',
    theme: 'navy',
    audience: 'all',
    requireTrxId: true,
    requireSlip: true,
    active: true,
    displayOrder: 0,
    logoBrand: 'brac',
  },
  {
    id: 'gw_ebl_bank',
    label: 'Eastern Bank PLC (Corporate)',
    type: 'bank',
    providerName: 'Eastern Bank PLC',
    accountName: 'Maliha Travels International',
    accountNumber: '1041070441298',
    branch: 'Gulshan Branch, Dhaka',
    routingNumber: '095261724',
    swiftCode: 'EBLDBDDH',
    instructions: 'Send via NPSB, RTGS, BEFTN or EBL Skybanking, then enter your reference ID and attach the deposit slip.',
    badge: 'Instant',
    theme: 'amber',
    audience: 'all',
    requireTrxId: true,
    requireSlip: true,
    active: true,
    displayOrder: 1,
    logoBrand: 'ebl',
  },
];

const VALID_MANUAL_GW_TYPES = new Set<ManualPaymentGatewayType>(['bank', 'mfs', 'card', 'other']);
const VALID_MANUAL_GW_AUDIENCES = new Set<ManualPaymentGatewayAudience>(['all', 'customer', 'agent']);
const VALID_MANUAL_GW_THEMES = new Set<ManualPaymentGatewayTheme>([
  'navy',
  'emerald',
  'rose',
  'amber',
  'violet',
  'cyan',
  'indigo',
]);

export function makeManualGatewayMethodId(gatewayId: string): string {
  return `${MANUAL_GATEWAY_METHOD_PREFIX}${gatewayId.trim()}`;
}

export function isManualGatewayMethodId(methodId?: string | null): boolean {
  return (methodId ?? '').trim().toLowerCase().startsWith(MANUAL_GATEWAY_METHOD_PREFIX);
}

export function extractManualGatewayId(methodId?: string | null): string {
  const raw = (methodId ?? '').trim();
  return raw.toLowerCase().startsWith(MANUAL_GATEWAY_METHOD_PREFIX)
    ? raw.slice(MANUAL_GATEWAY_METHOD_PREFIX.length)
    : '';
}

export function sanitizeManualPaymentGateway(
  input: Partial<ManualPaymentGateway> | null | undefined,
  fallbackIndex = 0,
): ManualPaymentGateway | null {
  if (!input || typeof input !== 'object') return null;
  const label = clampFieldStr(input.label ?? input.providerName, 80);
  const providerName = clampFieldStr(input.providerName ?? input.label, 80);
  const accountNumber = clampFieldStr(input.accountNumber, 64);
  if (!label || !accountNumber) return null;

  const rawId = clampFieldStr(input.id, 64)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const id = rawId || `gw_${providerName.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24)}_${fallbackIndex}`;
  const type: ManualPaymentGatewayType = VALID_MANUAL_GW_TYPES.has(input.type as ManualPaymentGatewayType)
    ? (input.type as ManualPaymentGatewayType)
    : 'bank';
  const audience: ManualPaymentGatewayAudience = VALID_MANUAL_GW_AUDIENCES.has(
    input.audience as ManualPaymentGatewayAudience,
  )
    ? (input.audience as ManualPaymentGatewayAudience)
    : 'all';
  const theme: ManualPaymentGatewayTheme = VALID_MANUAL_GW_THEMES.has(input.theme as ManualPaymentGatewayTheme)
    ? (input.theme as ManualPaymentGatewayTheme)
    : type === 'mfs'
      ? 'rose'
      : type === 'bank'
        ? 'navy'
        : 'violet';
  const orderNum = Number(input.displayOrder);
  const displayOrder = Number.isFinite(orderNum) ? Math.max(0, Math.min(999, Math.round(orderNum))) : fallbackIndex;

  return {
    id,
    label,
    type,
    providerName: providerName || label,
    accountName: clampFieldStr(input.accountName, 100) || DEFAULT_BUSINESS_SETTINGS.companyName,
    accountNumber,
    branch: clampFieldStr(input.branch, 100),
    routingNumber: clampFieldStr(input.routingNumber, 40),
    swiftCode: clampFieldStr(input.swiftCode, 32).toUpperCase(),
    instructions: clampFieldStr(input.instructions, 320),
    badge: clampFieldStr(input.badge, 24) || (type === 'bank' ? 'Bank' : type === 'mfs' ? 'MFS' : 'Manual'),
    theme,
    audience,
    requireTrxId: input.requireTrxId !== false,
    requireSlip: input.requireSlip !== false,
    active: input.active !== false,
    displayOrder,
    logoBrand: clampFieldStr(input.logoBrand, 24).toLowerCase(),
  };
}

export function sanitizeManualPaymentGateways(list: unknown): ManualPaymentGateway[] {
  if (!Array.isArray(list)) return DEFAULT_MANUAL_PAYMENT_GATEWAYS.map((g) => ({ ...g }));
  const seen = new Set<string>();
  const out: ManualPaymentGateway[] = [];
  for (let i = 0; i < list.length && out.length < 30; i += 1) {
    const clean = sanitizeManualPaymentGateway(list[i] as Partial<ManualPaymentGateway>, i);
    if (!clean || seen.has(clean.id)) continue;
    seen.add(clean.id);
    out.push({ ...clean, displayOrder: out.length });
  }
  return out;
}

export function getEffectiveManualPaymentGateways(
  settings?: Pick<BusinessSettings, 'manualPaymentGateways'> | null,
): ManualPaymentGateway[] {
  if (!settings || !Array.isArray(settings.manualPaymentGateways)) {
    return DEFAULT_MANUAL_PAYMENT_GATEWAYS.map((g) => ({ ...g }));
  }
  return sanitizeManualPaymentGateways(settings.manualPaymentGateways);
}

export function getVisibleManualPaymentGateways(
  settings?: Pick<BusinessSettings, 'manualPaymentGateways'> | null,
  options: { isAgent?: boolean; type?: ManualPaymentGatewayType } = {},
): ManualPaymentGateway[] {
  const isAgent = Boolean(options.isAgent);
  return getEffectiveManualPaymentGateways(settings)
    .filter((gw) => {
      if (!gw.active) return false;
      if (options.type && gw.type !== options.type) return false;
      if (gw.audience === 'agent' && !isAgent) return false;
      if (gw.audience === 'customer' && isAgent) return false;
      return true;
    })
    .sort((a, b) => a.displayOrder - b.displayOrder);
}

export function validateManualPaymentGatewayInput(
  input: Partial<ManualPaymentGateway>,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!input.label || input.label.trim().length < 2) {
    errors.push('Gateway display name must be at least 2 characters.');
  }
  if (!input.providerName || input.providerName.trim().length < 2) {
    errors.push('Bank / provider name must be at least 2 characters.');
  }
  if (!input.accountNumber || input.accountNumber.trim().length < 4) {
    errors.push('Account / wallet number must be at least 4 characters.');
  }
  if (input.type === 'bank' && (!input.accountName || input.accountName.trim().length < 2)) {
    errors.push('Account holder name is required for bank accounts.');
  }
  return { valid: errors.length === 0, errors };
}

export const DEFAULT_BUSINESS_SETTINGS: BusinessSettings = {
  id: 'global',
  companyName: 'Maliha Travels International (MTI)',
  brandShortName: 'MTI',
  supportEmail: 'info@malihatravels.com',
  supportPhone: '+88 09678 332211',
  whatsappNumber: '+880 1711-000000',
  bankAccountInfo:
    'BRAC Bank PLC — Maliha Travels International (MTI) · Banani Branch · A/C: 1501203948120001 · Routing: 060260434 · SWIFT: BRAKBDDH\nEastern Bank PLC — Maliha Travels International (MTI) · Gulshan Branch · A/C: 1041070441298 · Routing: 095261724 · SWIFT: EBLDBDDH',
  officeAddress1: 'Banani Experience Center: Sheltech Ayaan, House 58, Road 6 & 11, Block C, Banani, Dhaka',
  officeAddress2: 'Motijheel Experience Center: Showroom C, Rupayan Red Crescent Tower, 86/87 Motijheel C/A, Dhaka-1000',
  officeAddress3: 'Chattogram Experience Center: 1952 Rise Tower, Golpahar Circle, Mehedibag, Chattogram',
  heroHeadline: 'Find Flights, Hotels, Tours & Visa Worldwide',
  heroSubtitle: 'Live global airfare, verified hotel inventory, curated holiday packages, and end-to-end visa assistance with Maliha Travels International.',
  storyTag: 'MTI Stories',
  storyTitle: 'Season of Travel',
  storySubtitle: 'Real traveler diaries, executive itineraries, and curated escapes crafted by Maliha Travels International.',
  enableFlights: true,
  enableMultiCityFlights: true,
  multiCityMaxLegs: 4,
  enableGdsClassMatrix: true,
  gdsDefaultSortOrder: 'lowest_first',
  enableHotels: true,
  enableTours: true,
  enableVisa: true,
  enableGiftCards: true,
  enabledPaymentMethods: ['card', 'bkash', 'nagad', 'upay', 'rocket', 'tap', 'npsb', 'netbanking', 'emi'],
  enabledCardNetworks: ['visa', 'mastercard', 'amex', 'nexus', 'other'],
  paymentGatewayNote: '256-bit SSL encrypted checkout. Instant e-ticket & voucher confirmation across Bangladesh and global gateways.',
  manualPaymentGateways: DEFAULT_MANUAL_PAYMENT_GATEWAYS,
  defaultCurrency: 'BDT',
  exchangeRateBdt: 120,
  flightMarkupPercent: 4.5,
  hotelMarkupPercent: 6.0,
  serviceFeeFlat: 2,
  taxPercent: 5.0,
  enableAgentProgram: true,
  agentDiscountPercent: 6.0,
  announcementBanner: '',
  maintenanceMode: false,
  allowNewRegistrations: true,
  apiRoutingMode: 'priority_cascade',
  apiAutoFailover: true,
  apiPreferProvider: 'auto',
  apiSlotOverrides: [],
  updatedBy: 'system',
  updatedAt: new Date().toISOString(),
};

export interface PricingBreakdown {
  baseAmount: number;
  markupAmount: number;
  taxAmount: number;
  discountAmount: number;
  totalAmount: number;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculatePromoDiscount(promo: Promotion | null | undefined, subtotal: number): number {
  if (!promo || !promo.active || subtotal <= 0) return 0;
  if (promo.minSpend && subtotal < promo.minSpend) return 0;
  let discount = 0;
  if (promo.discountType === 'percent') {
    discount = subtotal * (Math.max(0, Math.min(100, promo.discountValue)) / 100);
  } else {
    discount = Math.max(0, promo.discountValue);
  }
  if (promo.maxDiscount && promo.maxDiscount > 0) {
    discount = Math.min(discount, promo.maxDiscount);
  }
  return roundMoney(Math.min(subtotal, discount));
}

export function calculateBookingPricing(params: {
  unitBasePrice: number;
  bookingType: BookingType;
  travelersCount: number;
  settings: BusinessSettings;
  addonsTotal?: number;
  promo?: Promotion | null;
  applyAgentDiscount?: boolean;
  agentDiscountPercent?: number;
}): PricingBreakdown & {
  agentBaseAmount: number;
  agentDiscountAmount: number;
  agentAppliedPercent: number;
  promoDiscountAmount: number;
  grossTotalAmount: number;
} {
  const travelers = Math.max(1, Math.min(20, Math.floor(params.travelersCount || 1)));
  const unitPrice = Math.max(0, Number(params.unitBasePrice) || 0);
  const multiplier = params.bookingType === 'hotel' || params.bookingType === 'giftcard' ? 1 : travelers;
  const baseAmount = roundMoney(unitPrice * multiplier);

  const markupRate =
    params.bookingType === 'flight'
      ? params.settings.flightMarkupPercent
      : params.bookingType === 'giftcard'
        ? 0
        : params.settings.hotelMarkupPercent;

  const serviceFee = params.bookingType === 'giftcard' ? 0 : Math.max(0, params.settings.serviceFeeFlat);
  const markupAmount = roundMoney(
    baseAmount * (Math.max(0, markupRate) / 100) + serviceFee + Math.max(0, params.addonsTotal ?? 0),
  );
  const subtotal = baseAmount + markupAmount;
  const taxRate = params.bookingType === 'giftcard' ? 0 : Math.max(0, params.settings.taxPercent);
  const taxAmount = roundMoney(subtotal * (taxRate / 100));
  const grossTotalAmount = roundMoney(subtotal + taxAmount);

  const canApplyAgent =
    Boolean(params.applyAgentDiscount) &&
    params.bookingType !== 'giftcard' &&
    typeof params.agentDiscountPercent === 'number' &&
    Number.isFinite(params.agentDiscountPercent) &&
    params.agentDiscountPercent > 0;
  const agentAppliedPercent = canApplyAgent
    ? roundMoney(Math.max(0, Math.min(50, params.agentDiscountPercent!)))
    : 0;
  const agentDiscountAmount = canApplyAgent
    ? roundMoney(baseAmount * (agentAppliedPercent / 100))
    : 0;
  const agentBaseAmount = roundMoney(Math.max(0, baseAmount - agentDiscountAmount));
  const afterAgentTotal = roundMoney(Math.max(0, grossTotalAmount - agentDiscountAmount));
  const promoDiscountAmount = calculatePromoDiscount(params.promo, afterAgentTotal);
  const discountAmount = roundMoney(Math.min(grossTotalAmount, agentDiscountAmount + promoDiscountAmount));
  const totalAmount = roundMoney(Math.max(0, grossTotalAmount - discountAmount));

  return {
    baseAmount,
    markupAmount,
    taxAmount,
    discountAmount,
    totalAmount,
    agentBaseAmount,
    agentDiscountAmount,
    agentAppliedPercent,
    promoDiscountAmount,
    grossTotalAmount,
  };
}

export interface FlightGroupFareBreakdown extends PricingBreakdown {
  adultsCount: number;
  childrenCount: number;
  infantsCount: number;
  payingCount: number;
  totalCount: number;
  addonsAmount: number;
  unitTotalPrice: number;
  unitBaseFare: number;
  unitTaxFare: number;
  infantLapTotal: number;
  airfareTotal: number;
  grossTotalAmount: number;
  agentBaseAmount: number;
  agentAirfareTotal: number;
  agentDiscountAmount: number;
  agentAppliedPercent: number;
  promoDiscountAmount: number;
}

export function formatTravelerBreakdownLabel(params: {
  adults?: number;
  children?: number;
  infants?: number;
}): string {
  const adults = Math.max(1, Math.floor(params.adults || 1));
  const children = Math.max(0, Math.floor(params.children || 0));
  const infants = Math.max(0, Math.min(adults, Math.floor(params.infants || 0)));
  const parts = [`${adults} ADT`];
  if (children > 0) parts.push(`${children} CHD`);
  if (infants > 0) parts.push(`${infants} INF`);
  return parts.join(' · ');
}

export function formatTravelerFullSummary(params: {
  adults?: number;
  children?: number;
  infants?: number;
}): string {
  const adults = Math.max(1, Math.floor(params.adults || 1));
  const children = Math.max(0, Math.floor(params.children || 0));
  const infants = Math.max(0, Math.min(adults, Math.floor(params.infants || 0)));
  const parts = [`${adults} Adult${adults > 1 ? 's' : ''}`];
  if (children > 0) parts.push(`${children} Child${children > 1 ? 'ren' : ''}`);
  if (infants > 0) parts.push(`${infants} Infant${infants > 1 ? 's' : ''}`);
  return parts.join(', ');
}

export function calculateFlightGroupFare(params: {
  unitTotalPrice: number;
  unitBaseFare?: number;
  unitTaxFare?: number;
  adults?: number;
  children?: number;
  infants?: number;
  isDuffelOffer?: boolean;
  duffelTotalAmount?: number;
  duffelBaseAmount?: number;
  duffelTaxAmount?: number;
  useExactDuffelAggregate?: boolean;
  infantLapRatio?: number;
  addonsTotal?: number;
  promo?: Promotion | null;
  applyAgentDiscount?: boolean;
  agentDiscountPercent?: number;
}): FlightGroupFareBreakdown {
  const adultsCount = Math.max(1, Math.floor(params.adults || 1));
  const childrenCount = Math.max(0, Math.floor(params.children || 0));
  const infantsCount = Math.max(0, Math.min(adultsCount, Math.floor(params.infants || 0)));
  const payingCount = adultsCount + childrenCount;
  const totalCount = payingCount + infantsCount;

  const safeUnitTotal = roundMoney(Math.max(0, Number(params.unitTotalPrice) || 0));
  const rawTax =
    typeof params.unitTaxFare === 'number' && Number.isFinite(params.unitTaxFare) && params.unitTaxFare >= 0
      ? params.unitTaxFare
      : safeUnitTotal * 0.22;
  const rawBase =
    typeof params.unitBaseFare === 'number' && Number.isFinite(params.unitBaseFare) && params.unitBaseFare >= 0
      ? params.unitBaseFare
      : Math.max(0, safeUnitTotal - rawTax);
  const rawSum = rawBase + rawTax;
  const safeUnitTax =
    rawSum > 0 && Math.abs(rawSum - safeUnitTotal) > 0.01
      ? roundMoney(Math.min(safeUnitTotal, safeUnitTotal * (rawTax / rawSum)))
      : roundMoney(Math.min(safeUnitTotal, rawTax));
  const safeUnitBase = roundMoney(Math.max(0, safeUnitTotal - safeUnitTax));

  const useDuffelExact =
    Boolean(params.isDuffelOffer) &&
    params.useExactDuffelAggregate !== false &&
    typeof params.duffelTotalAmount === 'number' &&
    Number.isFinite(params.duffelTotalAmount) &&
    params.duffelTotalAmount > 0;

  let baseAmount = 0;
  let taxAmount = 0;
  let airfareTotal = 0;
  let infantLapTotal = 0;

  if (useDuffelExact) {
    airfareTotal = roundMoney(params.duffelTotalAmount!);
    if (
      typeof params.duffelBaseAmount === 'number' &&
      Number.isFinite(params.duffelBaseAmount) &&
      params.duffelBaseAmount > 0 &&
      params.duffelBaseAmount <= airfareTotal
    ) {
      baseAmount = roundMoney(params.duffelBaseAmount);
      taxAmount = roundMoney(Math.max(0, airfareTotal - baseAmount));
    } else if (
      typeof params.duffelTaxAmount === 'number' &&
      Number.isFinite(params.duffelTaxAmount) &&
      params.duffelTaxAmount >= 0 &&
      params.duffelTaxAmount <= airfareTotal
    ) {
      taxAmount = roundMoney(params.duffelTaxAmount);
      baseAmount = roundMoney(Math.max(0, airfareTotal - taxAmount));
    } else {
      taxAmount = roundMoney(Math.min(airfareTotal, safeUnitTax * payingCount));
      baseAmount = roundMoney(Math.max(0, airfareTotal - taxAmount));
    }
  } else {
    const lapRatio = params.isDuffelOffer ? 0 : Math.max(0, Math.min(1, params.infantLapRatio ?? 0.1));
    infantLapTotal = infantsCount > 0 && lapRatio > 0 ? roundMoney(safeUnitTotal * lapRatio * infantsCount) : 0;
    const payingTotal = roundMoney(safeUnitTotal * payingCount);
    airfareTotal = roundMoney(payingTotal + infantLapTotal);
    const payingTax = roundMoney(Math.min(payingTotal, safeUnitTax * payingCount));
    const payingBase = roundMoney(Math.max(0, payingTotal - payingTax));
    baseAmount = roundMoney(payingBase + infantLapTotal);
    taxAmount = roundMoney(Math.max(0, airfareTotal - baseAmount));
  }

  const addonsAmount = roundMoney(Math.max(0, Number(params.addonsTotal) || 0));
  const markupAmount = addonsAmount;
  const grossTotalAmount = roundMoney(baseAmount + taxAmount + markupAmount);

  // Agent discount applies strictly to Base Airfare only — never to Taxes & Carrier Fees or Add-ons
  const canApplyAgent =
    Boolean(params.applyAgentDiscount) &&
    typeof params.agentDiscountPercent === 'number' &&
    Number.isFinite(params.agentDiscountPercent) &&
    params.agentDiscountPercent > 0;
  const agentAppliedPercent = canApplyAgent
    ? roundMoney(Math.max(0, Math.min(50, params.agentDiscountPercent!)))
    : 0;
  const agentDiscountAmount = canApplyAgent
    ? roundMoney(baseAmount * (agentAppliedPercent / 100))
    : 0;
  const agentBaseAmount = roundMoney(Math.max(0, baseAmount - agentDiscountAmount));
  const agentAirfareTotal = roundMoney(agentBaseAmount + taxAmount);

  const afterAgentTotal = roundMoney(Math.max(0, grossTotalAmount - agentDiscountAmount));
  const promoDiscountAmount = calculatePromoDiscount(params.promo, afterAgentTotal);
  const discountAmount = roundMoney(Math.min(grossTotalAmount, agentDiscountAmount + promoDiscountAmount));
  const totalAmount = roundMoney(Math.max(0, grossTotalAmount - discountAmount));

  return {
    adultsCount,
    childrenCount,
    infantsCount,
    payingCount,
    totalCount,
    addonsAmount,
    unitTotalPrice: safeUnitTotal,
    unitBaseFare: safeUnitBase,
    unitTaxFare: safeUnitTax,
    infantLapTotal,
    airfareTotal,
    baseAmount,
    markupAmount,
    taxAmount,
    discountAmount,
    totalAmount,
    grossTotalAmount,
    agentBaseAmount,
    agentAirfareTotal,
    agentDiscountAmount,
    agentAppliedPercent,
    promoDiscountAmount,
  };
}

export interface PaginationInput<T> {
  items: T[];
  search?: string;
  searchFields?: (item: T) => string[];
  filterFn?: (item: T) => boolean;
  sortFn?: (a: T, b: T) => number;
  page?: number;
  pageSize?: number;
}

export interface PaginationResult<T> {
  items: T[];
  totalItems: number;
  totalPages: number;
  currentPage: number;
}

export function filterAndPaginate<T>(input: PaginationInput<T>): PaginationResult<T> {
  const queryText = (input.search ?? '').trim().toLowerCase();
  let filtered = input.items.slice();

  if (input.filterFn) {
    filtered = filtered.filter(input.filterFn);
  }

  if (queryText && input.searchFields) {
    filtered = filtered.filter((item) =>
      input
        .searchFields!(item)
        .some((val) => (val ?? '').toLowerCase().includes(queryText)),
    );
  }

  if (input.sortFn) {
    filtered.sort(input.sortFn);
  }

  const pageSize = Math.max(1, Math.floor(input.pageSize ?? 8));
  const totalItems = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const currentPage = Math.min(Math.max(1, Math.floor(input.page ?? 1)), totalPages);
  const start = (currentPage - 1) * pageSize;

  return {
    items: filtered.slice(start, start + pageSize),
    totalItems,
    totalPages,
    currentPage,
  };
}

export interface AdminMetrics {
  totalRevenue: number;
  paidRevenue: number;
  markupRevenue: number;
  totalBookings: number;
  pendingCount: number;
  confirmedCount: number;
  cancelledCount: number;
  activeUsersCount: number;
  suspendedUsersCount: number;
  activePackagesCount: number;
  avgBookingValue: number;
  revenueByType: {
    flight: number;
    hotel: number;
    package: number;
    tour: number;
    giftcard: number;
  };
}

export function computeAdminMetrics(
  bookings: Booking[],
  users: UserProfile[],
  packages: TravelPackage[],
): AdminMetrics {
  let totalRevenue = 0;
  let paidRevenue = 0;
  let markupRevenue = 0;
  let pendingCount = 0;
  let confirmedCount = 0;
  let cancelledCount = 0;
  const revenueByType = { flight: 0, hotel: 0, package: 0, tour: 0, giftcard: 0 };

  for (const b of bookings) {
    if (b.status === 'cancelled') {
      cancelledCount += 1;
      continue;
    }
    if (b.status === 'pending') pendingCount += 1;
    if (b.status === 'confirmed' || b.status === 'checked_in' || b.status === 'completed') {
      confirmedCount += 1;
    }
    totalRevenue += b.totalAmount || 0;
    markupRevenue += b.markupAmount || 0;
    if (b.paymentStatus === 'paid') {
      paidRevenue += b.totalAmount || 0;
    }
    const key = b.bookingType in revenueByType ? b.bookingType : 'package';
    revenueByType[key] += b.totalAmount || 0;
  }

  const nonCancelled = bookings.length - cancelledCount;
  const activeUsersCount = users.filter((u) => u.accountStatus === 'active').length;
  const suspendedUsersCount = users.filter((u) => u.accountStatus === 'suspended').length;
  const activePackagesCount = packages.filter((p) => p.active).length;

  return {
    totalRevenue: roundMoney(totalRevenue),
    paidRevenue: roundMoney(paidRevenue),
    markupRevenue: roundMoney(markupRevenue),
    totalBookings: bookings.length,
    pendingCount,
    confirmedCount,
    cancelledCount,
    activeUsersCount,
    suspendedUsersCount,
    activePackagesCount,
    avgBookingValue: nonCancelled > 0 ? roundMoney(totalRevenue / nonCancelled) : 0,
    revenueByType: {
      flight: roundMoney(revenueByType.flight),
      hotel: roundMoney(revenueByType.hotel),
      package: roundMoney(revenueByType.package),
      tour: roundMoney(revenueByType.tour),
      giftcard: roundMoney(revenueByType.giftcard),
    },
  };
}

export function validateBookingInput(input: {
  customerName: string;
  customerEmail: string;
  checkInDate: string;
  travelersCount: number;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!input.customerName || input.customerName.trim().length < 2) {
    errors.push('Traveler full name is required (at least 2 characters).');
  }
  if (!input.customerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.customerEmail.trim())) {
    errors.push('A valid traveler email address is required.');
  }
  if (!input.checkInDate || input.checkInDate.trim().length < 4) {
    errors.push('Check-in or departure date is required.');
  }
  if (!Number.isInteger(input.travelersCount) || input.travelersCount < 1 || input.travelersCount > 20) {
    errors.push('Travelers count must be between 1 and 20.');
  }
  return { valid: errors.length === 0, errors };
}

export function validatePackageInput(input: {
  code: string;
  title: string;
  category: PackageCategory;
  destination: string;
  durationDays: number;
  basePrice: number;
  availableSlots: number;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!input.code || input.code.trim().length < 2 || input.code.trim().length > 32) {
    errors.push('Package code must be 2 to 32 characters.');
  }
  if (!input.title || input.title.trim().length < 2 || input.title.trim().length > 160) {
    errors.push('Package title must be 2 to 160 characters.');
  }
  if (!input.destination || input.destination.trim().length < 2) {
    errors.push('Destination is required.');
  }
  if (!Number.isFinite(input.durationDays) || input.durationDays < 1 || input.durationDays > 90) {
    errors.push('Duration must be between 1 and 90 days.');
  }
  if (!Number.isFinite(input.basePrice) || input.basePrice < 0 || input.basePrice > 1000000) {
    errors.push('Base price must be between 0 and 1,000,000.');
  }
  if (!Number.isFinite(input.availableSlots) || input.availableSlots < 0 || input.availableSlots > 10000) {
    errors.push('Available slots must be between 0 and 10,000.');
  }
  return { valid: errors.length === 0, errors };
}

export function validateManualFlightInput(input: {
  airline: string;
  airlineCode: string;
  flightNumber: string;
  origin: string;
  destination: string;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  basePrice: number;
  availableSeats: number;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!input.airline || input.airline.trim().length < 2) {
    errors.push('Airline name is required.');
  }
  if (!input.airlineCode || input.airlineCode.trim().length < 2 || input.airlineCode.trim().length > 4) {
    errors.push('Airline IATA code must be 2 to 4 characters.');
  }
  if (!input.flightNumber || input.flightNumber.trim().length < 2) {
    errors.push('Flight number is required.');
  }
  if (!input.origin || input.origin.trim().length !== 3 || !input.destination || input.destination.trim().length !== 3) {
    errors.push('Origin and Destination must be valid 3-letter airport IATA codes.');
  }
  if (input.origin.trim().toUpperCase() === input.destination.trim().toUpperCase()) {
    errors.push('Origin and Destination airports must differ.');
  }
  if (!input.departureTime.trim() || !input.arrivalTime.trim()) {
    errors.push('Departure and Arrival times are required.');
  }
  if (!Number.isFinite(input.durationMinutes) || input.durationMinutes < 20 || input.durationMinutes > 2400) {
    errors.push('Flight duration must be between 20 and 2,400 minutes.');
  }
  if (!Number.isFinite(input.basePrice) || input.basePrice < 5 || input.basePrice > 100000) {
    errors.push('Base fare must be between 5 and 100,000 USD.');
  }
  if (!Number.isFinite(input.availableSeats) || input.availableSeats < 0 || input.availableSeats > 600) {
    errors.push('Available seats must be between 0 and 600.');
  }
  return { valid: errors.length === 0, errors };
}

export function validateSettingsInput(input: {
  companyName: string;
  supportEmail: string;
  flightMarkupPercent: number;
  hotelMarkupPercent: number;
  serviceFeeFlat: number;
  taxPercent: number;
  multiCityMaxLegs?: number;
  agentDiscountPercent?: number;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!input.companyName || input.companyName.trim().length < 2) {
    errors.push('Company name is required.');
  }
  if (!input.supportEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.supportEmail.trim())) {
    errors.push('Support email must be valid.');
  }
  if (input.flightMarkupPercent < 0 || input.flightMarkupPercent > 100) {
    errors.push('Flight markup must be between 0% and 100%.');
  }
  if (input.hotelMarkupPercent < 0 || input.hotelMarkupPercent > 100) {
    errors.push('Hotel markup must be between 0% and 100%.');
  }
  if (input.serviceFeeFlat < 0 || input.serviceFeeFlat > 5000) {
    errors.push('Service fee must be between 0 and 5,000.');
  }
  if (input.taxPercent < 0 || input.taxPercent > 50) {
    errors.push('Tax rate must be between 0% and 50%.');
  }
  if (
    input.multiCityMaxLegs !== undefined &&
    (!Number.isFinite(input.multiCityMaxLegs) || input.multiCityMaxLegs < 2 || input.multiCityMaxLegs > 4)
  ) {
    errors.push('Multi-city maximum legs must be between 2 and 4.');
  }
  if (
    input.agentDiscountPercent !== undefined &&
    (!Number.isFinite(input.agentDiscountPercent) || input.agentDiscountPercent < 0 || input.agentDiscountPercent > 50)
  ) {
    errors.push('Agent default flight discount must be between 0% and 50%.');
  }
  return { valid: errors.length === 0, errors };
}

export function formatMoneyDisplay(
  amountUsd: number,
  displayCurrency = 'BDT',
  exchangeRateBdt = 120,
  sourceCurrency = 'USD',
): string {
  const safeAmount = Number(amountUsd) || 0;
  let converted = safeAmount;
  if (sourceCurrency === 'USD' && displayCurrency === 'BDT') {
    converted = Math.round(safeAmount * (exchangeRateBdt || 120));
  } else if (sourceCurrency === 'BDT' && displayCurrency === 'USD') {
    converted = roundMoney(safeAmount / (exchangeRateBdt || 120));
  }
  if (displayCurrency === 'BDT') {
    return `BDT ${Math.round(converted).toLocaleString('en-US')}`;
  }
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: displayCurrency || 'USD',
      maximumFractionDigits: 2,
    }).format(converted);
  } catch {
    return `${displayCurrency} ${converted.toFixed(2)}`;
  }
}

export function formatCurrency(amount: number, currency = 'USD'): string {
  if (currency === 'BDT') {
    return `BDT ${Math.round(amount || 0).toLocaleString('en-US')}`;
  }
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD',
      maximumFractionDigits: 2,
    }).format(amount || 0);
  } catch {
    return `${currency} ${(amount || 0).toFixed(2)}`;
  }
}

export function generateBookingRef(): string {
  const rand = Math.floor(10000000 + Math.random() * 90000000);
  return `INVWE${rand}`;
}

export function formatUserFacingError(
  err: unknown,
  fallback = 'Operation failed. Please try again.',
  options?: { isVerified?: boolean },
): string {
  let raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : fallback;

  if (!raw || !raw.trim()) return fallback;

  if (raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: string; operationType?: string };
      if (parsed?.error) raw = parsed.error;
    } catch {
      // Keep original text if JSON parse fails
    }
  }

  const lower = raw.toLowerCase();
  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    if (options?.isVerified) {
      return 'Permission check failed while saving this booking. Click "Refresh Session & Retry" or verify your booking details.';
    }
    return 'You do not have permission for this action. Please sign in with a verified account or contact support.';
  }
  if (lower.includes('failed-precondition') || lower.includes('requires an index')) {
    return 'This query is syncing its index. Please refresh in a moment.';
  }
  if (lower.includes('unavailable') || lower.includes('client is offline') || lower.includes('network')) {
    return 'Network connection interrupted. Please check your connection and try again.';
  }
  if (lower.includes('invalid-argument')) {
    return 'One or more fields contain invalid values. Please review and try again.';
  }
  if (lower.includes('popup-closed-by-user')) {
    return 'Sign-in popup was closed before completing authentication.';
  }
  if (lower.includes('unauthorized-domain')) {
    return 'This domain is not authorized for sign-in yet. Contact support or use email sign-in.';
  }

  return raw.replace(/^Firebase:\s*/i, '').replace(/\s*\(auth\/[^)]+\)\.?$/i, '').trim() || fallback;
}

export function canAccessAdminConsole(role: UserRole | undefined | null, isBootstrapOrAdminRecord = false): boolean {
  return isBootstrapOrAdminRecord || role === 'admin';
}

export function canAccessManagerPortal(role: UserRole | undefined | null, isBootstrapOrAdminRecord = false): boolean {
  return canAccessAdminConsole(role, isBootstrapOrAdminRecord) || role === 'manager';
}

export function canAccessStaffDesk(role: UserRole | undefined | null, isBootstrapOrAdminRecord = false): boolean {
  return canAccessManagerPortal(role, isBootstrapOrAdminRecord) || role === 'staff';
}

export function resolveEffectiveUserAccess(params: {
  profile:
    | Pick<UserProfile, 'role' | 'accountStatus' | 'agentStatus' | 'roleLockedByAdmin'>
    | null
    | undefined;
  hasAdminDoc: boolean;
  isBootstrappedAdmin: boolean;
}): {
  isSuspended: boolean;
  userRole: UserRole;
  isAdmin: boolean;
  isManager: boolean;
  isStaff: boolean;
  isStaffOrAdmin: boolean;
  isAgent: boolean;
  isApprovedAgent: boolean;
  isPendingAgent: boolean;
  hasActiveAdminAccess: boolean;
} {
  const { profile, hasAdminDoc, isBootstrappedAdmin } = params;
  const isSuspended = profile?.accountStatus === 'suspended';
  const effectiveRole = isSuspended ? undefined : profile?.role;
  const roleExplicitlyLocked = Boolean(profile?.roleLockedByAdmin);
  const hasLockedNonAdminRole = Boolean(
    roleExplicitlyLocked && effectiveRole && effectiveRole !== 'admin',
  );
  const hasActiveAdminAccess = Boolean(
    !isSuspended &&
      !hasLockedNonAdminRole &&
      ((!roleExplicitlyLocked && hasAdminDoc) ||
        (isBootstrappedAdmin && (!roleExplicitlyLocked || effectiveRole === 'admin')) ||
        effectiveRole === 'admin'),
  );

  const adminRole = canAccessAdminConsole(effectiveRole, hasActiveAdminAccess);
  const managerRole = canAccessManagerPortal(effectiveRole, hasActiveAdminAccess);
  const staffRole = canAccessStaffDesk(effectiveRole, hasActiveAdminAccess);
  const agentRole = !isSuspended && effectiveRole === 'agent';
  const approvedAgent = isApprovedAgent(profile);
  const pendingAgent = Boolean(!isSuspended && isPendingOrRejectedAgent(profile));
  const userRole: UserRole = adminRole
    ? 'admin'
    : managerRole
      ? 'manager'
      : staffRole
        ? 'staff'
        : agentRole
          ? 'agent'
          : 'customer';

  return {
    isSuspended,
    userRole,
    isAdmin: adminRole,
    isManager: managerRole,
    isStaff: staffRole,
    isStaffOrAdmin: staffRole,
    isAgent: agentRole,
    isApprovedAgent: approvedAgent,
    isPendingAgent: pendingAgent,
    hasActiveAdminAccess,
  };
}

export function isApprovedAgent(profile: Pick<UserProfile, 'role' | 'agentStatus' | 'accountStatus'> | null | undefined): boolean {
  return Boolean(
    profile &&
      profile.role === 'agent' &&
      profile.agentStatus === 'approved' &&
      profile.accountStatus === 'active',
  );
}

export function isPendingOrRejectedAgent(
  profile: Pick<UserProfile, 'role' | 'agentStatus'> | null | undefined,
): boolean {
  return Boolean(profile && profile.role === 'agent' && profile.agentStatus !== 'approved');
}

export function canViewAgentFlightPrices(
  profile: Pick<UserProfile, 'role' | 'agentStatus' | 'accountStatus'> | null | undefined,
  effectiveRole: UserRole | undefined | null,
  settings?: Pick<BusinessSettings, 'enableAgentProgram'> | null,
): boolean {
  if (settings && settings.enableAgentProgram === false) {
    return false;
  }
  return (
    isApprovedAgent(profile) ||
    effectiveRole === 'admin' ||
    effectiveRole === 'manager' ||
    effectiveRole === 'staff'
  );
}

export const canViewAgentPrices = canViewAgentFlightPrices;

export interface AgentNetFareBreakdown {
  grossBaseUsd: number;
  grossTaxUsd: number;
  grossTotalUsd: number;
  agentBaseUsd: number;
  agentTaxUsd: number;
  agentPriceUsd: number;
  savingsUsd: number;
  appliedPercent: number;
}

export function resolveEffectiveAgentDiscountPercent(
  defaultDiscountPercent = 6,
  userCommissionPercent?: number,
): number {
  const rawPct =
    typeof userCommissionPercent === 'number' && Number.isFinite(userCommissionPercent) && userCommissionPercent > 0
      ? userCommissionPercent
      : Number(defaultDiscountPercent) || 0;
  return roundMoney(Math.max(0, Math.min(50, rawPct)));
}

/**
 * Base-only agent net pricing formula:
 * - Discount applies strictly to Base Fare / Room Base Rate
 * - Taxes, carrier fees, and service fees are added back unchanged
 * - agentBase = base - (base * appliedPercent / 100)
 * - agentTotal = agentBase + tax
 */
export function calculateAgentNetFare(params: {
  baseFareUsd: number;
  taxUsd: number;
  grossTotalUsd?: number;
  defaultDiscountPercent?: number;
  userCommissionPercent?: number;
}): AgentNetFareBreakdown {
  const rawBase = roundMoney(Math.max(0, Number(params.baseFareUsd) || 0));
  const rawTax = roundMoney(Math.max(0, Number(params.taxUsd) || 0));
  const hasGross =
    typeof params.grossTotalUsd === 'number' &&
    Number.isFinite(params.grossTotalUsd) &&
    params.grossTotalUsd >= 0;
  const targetGross = hasGross ? roundMoney(params.grossTotalUsd!) : roundMoney(rawBase + rawTax);

  let effectiveBase = rawBase;
  let effectiveTax = rawTax;
  if (hasGross && targetGross > 0 && Math.abs(rawBase + rawTax - targetGross) > 0.01) {
    effectiveTax = roundMoney(Math.min(targetGross, rawTax));
    effectiveBase = roundMoney(Math.max(0, targetGross - effectiveTax));
  }

  const appliedPercent = resolveEffectiveAgentDiscountPercent(
    params.defaultDiscountPercent,
    params.userCommissionPercent,
  );
  const savingsUsd = roundMoney(effectiveBase * (appliedPercent / 100));
  const agentBaseUsd = roundMoney(Math.max(0, effectiveBase - savingsUsd));
  const agentPriceUsd = roundMoney(agentBaseUsd + effectiveTax);

  return {
    grossBaseUsd: effectiveBase,
    grossTaxUsd: effectiveTax,
    grossTotalUsd: roundMoney(effectiveBase + effectiveTax),
    agentBaseUsd,
    agentTaxUsd: effectiveTax,
    agentPriceUsd,
    savingsUsd,
    appliedPercent,
  };
}

export function calculateAgentFlightFare(
  grossFareUsd: number,
  defaultDiscountPercent = 6,
  userCommissionPercent?: number,
  baseFareUsd?: number,
  taxFareUsd?: number,
): AgentNetFareBreakdown {
  const safeGross = roundMoney(Math.max(0, Number(grossFareUsd) || 0));
  const hasBase = typeof baseFareUsd === 'number' && Number.isFinite(baseFareUsd) && baseFareUsd >= 0;
  const hasTax = typeof taxFareUsd === 'number' && Number.isFinite(taxFareUsd) && taxFareUsd >= 0;

  let resolvedBase = 0;
  let resolvedTax = 0;
  if (hasBase && hasTax) {
    resolvedBase = roundMoney(baseFareUsd!);
    resolvedTax = roundMoney(taxFareUsd!);
  } else if (hasBase) {
    resolvedBase = roundMoney(Math.min(safeGross, baseFareUsd!));
    resolvedTax = roundMoney(Math.max(0, safeGross - resolvedBase));
  } else if (hasTax) {
    resolvedTax = roundMoney(Math.min(safeGross, taxFareUsd!));
    resolvedBase = roundMoney(Math.max(0, safeGross - resolvedTax));
  } else {
    // Fallback when caller omits explicit split: standard 78% base / 22% tax so taxes remain untouched
    resolvedTax = roundMoney(safeGross * 0.22);
    resolvedBase = roundMoney(Math.max(0, safeGross - resolvedTax));
  }

  return calculateAgentNetFare({
    baseFareUsd: resolvedBase,
    taxUsd: resolvedTax,
    grossTotalUsd: safeGross > 0 ? safeGross : roundMoney(resolvedBase + resolvedTax),
    defaultDiscountPercent,
    userCommissionPercent,
  });
}

export function calculateAgentHotelFare(params: {
  baseRoomAmountUsd: number;
  settings: BusinessSettings;
  defaultDiscountPercent?: number;
  userCommissionPercent?: number;
  promo?: Promotion | null;
}): ReturnType<typeof calculateBookingPricing> & {
  agentPriceUsd: number;
  savingsUsd: number;
  appliedPercent: number;
} {
  const appliedPercent = resolveEffectiveAgentDiscountPercent(
    params.defaultDiscountPercent ?? params.settings.agentDiscountPercent ?? 6,
    params.userCommissionPercent,
  );
  const pricing = calculateBookingPricing({
    unitBasePrice: params.baseRoomAmountUsd,
    bookingType: 'hotel',
    travelersCount: 1,
    settings: params.settings,
    promo: params.promo,
    applyAgentDiscount: appliedPercent > 0,
    agentDiscountPercent: appliedPercent,
  });
  return {
    ...pricing,
    agentPriceUsd: pricing.totalAmount,
    savingsUsd: pricing.agentDiscountAmount,
    appliedPercent: pricing.agentAppliedPercent,
  };
}

export function validateAgentSignupInput(
  input: Partial<AgentApplicationInput>,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!input.agencyName || input.agencyName.trim().length < 2) {
    errors.push('Travel Agency Name is required (minimum 2 characters).');
  }
  if (!input.tradeLicenseNumber || input.tradeLicenseNumber.trim().length < 3) {
    errors.push('Valid Trade License Number is required.');
  }
  if (!input.ownerName || input.ownerName.trim().length < 2) {
    errors.push('Proprietor / Authorized Person Name is required.');
  }
  if (!input.phone || input.phone.trim().replace(/[^0-9+]/g, '').length < 6) {
    errors.push('Valid Business Mobile / WhatsApp number is required.');
  }
  if (!input.businessAddress || input.businessAddress.trim().length < 4) {
    errors.push('Registered Office Address is required.');
  }
  if (!input.businessCity || input.businessCity.trim().length < 2) {
    errors.push('Business City / District is required.');
  }
  return { valid: errors.length === 0, errors };
}

export function isCustomerTicketReady(
  booking: Pick<Booking, 'ticketDeliveryStatus' | 'ticketNumber' | 'reservationPnr' | 'airlinePnr' | 'passengers'>,
): boolean {
  const delivery = booking.ticketDeliveryStatus ?? 'pending';
  if (delivery !== 'delivered' && delivery !== 'issued') {
    return false;
  }
  const hasPassengerTicket = Array.isArray(booking.passengers)
    ? booking.passengers.some((p) => Boolean(p?.ticketNumber && p.ticketNumber.trim()))
    : false;
  return Boolean(
    hasPassengerTicket ||
      (booking.ticketNumber && booking.ticketNumber.trim()) ||
      (booking.reservationPnr && booking.reservationPnr.trim()) ||
      (booking.airlinePnr && booking.airlinePnr.trim()),
  );
}

const AIRLINE_TICKET_PREFIX_MAP: Record<string, string> = {
  EK: '176',
  BG: '997',
  BS: '779',
  VQ: '804',
  QR: '157',
  SV: '065',
  TK: '235',
  SQ: '618',
  MH: '232',
  EY: '607',
  TG: '217',
  CX: '160',
  LH: '220',
  BA: '125',
  AI: '098',
  KU: '229',
  GF: '072',
  WY: '910',
  FZ: '141',
  G9: '514',
  UL: '603',
  MH1: '232',
};

export function resolveCarrierTicketPrefix(airlineCodeOrText?: string): string {
  const raw = (airlineCodeOrText || '').trim().toUpperCase();
  if (!raw) return '176';
  if (AIRLINE_TICKET_PREFIX_MAP[raw]) return AIRLINE_TICKET_PREFIX_MAP[raw];
  const codeMatch = raw.match(/\b([A-Z0-9]{2})(?:[-\s]?\d{1,4})?\b/);
  if (codeMatch?.[1] && AIRLINE_TICKET_PREFIX_MAP[codeMatch[1]]) {
    return AIRLINE_TICKET_PREFIX_MAP[codeMatch[1]];
  }
  if (raw.includes('BIMAN')) return '997';
  if (raw.includes('US-BANGLA') || raw.includes('USBANGLA')) return '779';
  if (raw.includes('NOVOAIR')) return '804';
  if (raw.includes('QATAR')) return '157';
  if (raw.includes('EMIRATES')) return '176';
  if (raw.includes('SAUDIA')) return '065';
  if (raw.includes('TURKISH')) return '235';
  if (raw.includes('SINGAPORE')) return '618';
  if (raw.includes('ETIHAD')) return '607';
  if (raw.includes('MALAYSIA')) return '232';
  if (raw.includes('AIR INDIA')) return '098';
  if (raw.includes('BRITISH')) return '125';
  if (raw.includes('LUFTHANSA')) return '220';
  return '176';
}

export function incrementTicketNumber(seedTicket: string, offset: number): string {
  const clean = (seedTicket || '').trim();
  if (!clean || offset <= 0) return clean;
  const match = clean.match(/^(.*?)(\d+)$/);
  if (!match) return `${clean}-${offset + 1}`;
  const [, prefix, digits] = match;
  try {
    const nextDigits = (BigInt(digits) + BigInt(offset)).toString().padStart(digits.length, '0');
    return `${prefix}${nextDigits}`;
  } catch {
    return `${clean}-${offset + 1}`;
  }
}

export function generateSequentialPassengerTickets(
  count: number,
  options?: { seedTicket?: string; airlineHint?: string },
): string[] {
  const total = Math.max(1, Math.min(20, Math.round(Number(count) || 1)));
  const seedRaw = (options?.seedTicket || '').trim();
  let baseTicket = seedRaw;
  if (!baseTicket) {
    const prefix = resolveCarrierTicketPrefix(options?.airlineHint);
    const randStart =
      Math.floor(1000000000 + Math.random() * 8800000000)
        .toString()
        .slice(0, 10);
    baseTicket = `${prefix}-${randStart}`;
  }
  return Array.from({ length: total }, (_, idx) =>
    idx === 0 ? baseTicket : incrementTicketNumber(baseTicket, idx),
  );
}

export function formatCombinedPassengerTickets(
  passengers: BookingPassenger[] | undefined,
  fallbackTicketNumber?: string,
  maxLength = 400,
): string {
  const seen = new Set<string>();
  const collected: string[] = [];
  if (Array.isArray(passengers)) {
    for (const pax of passengers) {
      const tkt = (pax?.ticketNumber ?? '').trim().toUpperCase();
      if (tkt && !seen.has(tkt)) {
        seen.add(tkt);
        collected.push(tkt);
      }
    }
  }
  const raw = collected.length > 0 ? collected.join(', ') : (fallbackTicketNumber ?? '').trim();
  return clampFieldStr(raw, maxLength);
}

export function buildNormalizedPassengerTicketRows(booking: {
  travelersCount?: number;
  passengers?: BookingPassenger[];
  customerName?: string;
  ticketNumber?: string;
}): BookingPassenger[] {
  const existing = Array.isArray(booking.passengers) ? sanitizeBookingPassengers(booking.passengers) : [];
  const total = Math.max(1, Math.min(20, Number(booking.travelersCount) || 1), existing.length);
  const ticketParts = (booking.ticketNumber ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const nameTokens = (booking.customerName ?? 'Traveler Guest').trim().split(/\s+/).filter(Boolean);
  const leadFirst = nameTokens[0] || 'Traveler';
  const leadLast = nameTokens.slice(1).join(' ') || 'Guest';

  return Array.from({ length: total }, (_, idx): BookingPassenger => {
    const src = existing[idx];
    const resolvedTicket =
      (src?.ticketNumber ?? '').trim() ||
      ticketParts[idx] ||
      '';
    if (src) {
      return {
        ...src,
        ...(resolvedTicket ? { ticketNumber: resolvedTicket } : {}),
      };
    }
    return {
      title: 'MR.',
      paxType: 'ADULT',
      firstName: idx === 0 ? leadFirst : `Traveler`,
      lastName: idx === 0 ? leadLast : `${idx + 1}`,
      nationality: 'Bangladesh',
      ...(resolvedTicket ? { ticketNumber: resolvedTicket } : {}),
    };
  });
}

export function resolvePassengerTicketNumber(
  booking: Pick<Booking, 'ticketDeliveryStatus' | 'ticketNumber' | 'reservationPnr' | 'airlinePnr' | 'passengers'>,
  passengerIndex: number,
  options?: { forceShowUnmasked?: boolean; fallback?: string },
): string {
  const ready = options?.forceShowUnmasked ? true : isCustomerTicketReady(booking);
  if (!ready) {
    return options?.fallback || 'Pending Desk Issuance';
  }
  const paxList = Array.isArray(booking.passengers) ? booking.passengers : [];
  const direct = paxList[passengerIndex]?.ticketNumber?.trim();
  if (direct) return direct;

  const rawTkt = (booking.ticketNumber ?? '').trim();
  const ticketParts = rawTkt
    ? rawTkt.split(',').map((s) => s.trim()).filter(Boolean)
    : [];
  if (ticketParts[passengerIndex]) return ticketParts[passengerIndex];
  if (paxList.length <= 1 && ticketParts[0]) return ticketParts[0];
  return options?.fallback || ticketParts[0] || 'Pending Desk Issuance';
}

export function getCustomerTicketDisplay(booking: Booking): {
  ready: boolean;
  isReady: boolean;
  deliveryStatus: 'pending' | 'issued' | 'delivered';
  deliveryLabel: string;
  reservationPnr: string;
  airlinePnr: string;
  ticketNumber: string;
} {
  const ready = isCustomerTicketReady(booking);
  const deliveryStatus: 'pending' | 'issued' | 'delivered' = ready
    ? (booking.ticketDeliveryStatus === 'delivered' ? 'delivered' : 'issued')
    : 'pending';
  if (!ready) {
    return {
      ready: false,
      isReady: false,
      deliveryStatus,
      deliveryLabel: 'Pending Issuance — Awaiting MTI Desk Delivery',
      reservationPnr: 'Pending Desk Issuance',
      airlinePnr: 'Pending Desk Issuance',
      ticketNumber: 'Pending Desk Issuance',
    };
  }
  const resolvedTickets = formatCombinedPassengerTickets(booking.passengers, booking.ticketNumber);
  return {
    ready: true,
    isReady: true,
    deliveryStatus,
    deliveryLabel: booking.ticketDeliveryStatus === 'delivered' ? 'E-Ticket Delivered' : 'PNR Issued',
    reservationPnr: booking.reservationPnr || booking.externalRef || 'Assigned',
    airlinePnr: booking.airlinePnr || 'Assigned',
    ticketNumber: resolvedTickets || 'Issued at Desk',
  };
}

export type ResolvedPaymentBrandKey =
  | 'visa'
  | 'mastercard'
  | 'amex'
  | 'nexus'
  | 'bkash'
  | 'nagad'
  | 'rocket'
  | 'upay'
  | 'tap'
  | 'npsb'
  | 'brac'
  | 'ebl'
  | 'emi'
  | 'wallet'
  | 'netbanking'
  | 'other'
  | 'card';

export function resolvePaymentBrandKey(method?: string): ResolvedPaymentBrandKey {
  const m = (method || '').toLowerCase();
  if (!m) return 'card';
  if (m.includes('main balance') || m.includes('advance deposit') || m.includes('wallet')) return 'wallet';
  if (m.includes('bkash')) return 'bkash';
  if (m.includes('nagad')) return 'nagad';
  if (m.includes('rocket')) return 'rocket';
  if (m.includes('upay')) return 'upay';
  if (m.includes('tap')) return 'tap';
  if (m.includes('mastercard')) return 'mastercard';
  if (m.includes('american express') || m.includes('amex')) return 'amex';
  if (m.includes('nexus') || m.includes('dbbl')) return 'nexus';
  if (m.includes('brac')) return 'brac';
  if (m.includes('eastern') || m.includes('ebl')) return 'ebl';
  if (m.includes('npsb') || m.includes('rtgs') || m.includes('bank transfer') || m.includes('city bank') || m.includes('islami') || m.includes('sonali') || m.includes('prime bank') || m.includes('mtb') || m.includes('ucb') || m.includes('standard chartered') || m.includes('hsbc')) return 'npsb';
  if (m.includes('net banking')) return 'netbanking';
  if (m.includes('emi')) return 'emi';
  if (m.includes('visa')) return 'visa';
  if (
    m.includes('other') ||
    m.includes('unionpay') ||
    m.includes('jcb') ||
    m.includes('discover') ||
    m.includes('rupay') ||
    m.includes('bank card')
  ) {
    return 'other';
  }
  return 'card';
}

export function extractPaymentTransactionRef(notes?: string): string {
  const raw = (notes || '').trim();
  if (!raw) return '';
  const trxMatch = raw.match(/\bTrxID\s+([A-Z0-9-]{4,32})/i);
  if (trxMatch?.[1]) return `TrxID ${trxMatch[1].toUpperCase()}`;
  const bankMatch = raw.match(/\bRef:\s*([A-Z0-9-]{4,32})/i);
  if (bankMatch?.[1]) return `Ref ${bankMatch[1]}`;
  const endingMatch = raw.match(/ending\s+(\d{4})/i);
  if (endingMatch?.[1]) return `Card •••• ${endingMatch[1]}`;
  return '';
}

export function extractPaymentReference(paymentMethod?: string, paymentTrxId?: string): string {
  const directTrx = (paymentTrxId ?? '').trim();
  if (directTrx) return `TrxID ${directTrx.toUpperCase()}`;
  const raw = (paymentMethod ?? '').trim();
  if (!raw) return '';
  const trxMatch = raw.match(/\bTrxID:\s*([A-Z0-9-]{4,32})/i);
  if (trxMatch?.[1]) return `TrxID ${trxMatch[1].toUpperCase()}`;
  const bankMatch = raw.match(/\bRef:\s*([A-Z0-9-]{4,32})/i);
  if (bankMatch?.[1]) return `Ref ${bankMatch[1]}`;
  const endingMatch = raw.match(/ending\s+(\d{4})/i);
  if (endingMatch?.[1]) return `Card •••• ${endingMatch[1]}`;
  return '';
}

export interface PaymentChannelSummary {
  channel: string;
  brandKey: ResolvedPaymentBrandKey;
  count: number;
  amount: number;
}

export interface PaymentLedgerSummary {
  totalTransactions: number;
  paidRevenue: number;
  unpaidDue: number;
  refundedAmount: number;
  totalDiscountsSaved: number;
  paidCount: number;
  unpaidCount: number;
  refundedCount: number;
  channelBreakdown: PaymentChannelSummary[];
}

export function computePaymentLedgerSummary(bookings: Booking[]): PaymentLedgerSummary {
  let paidRevenue = 0;
  let unpaidDue = 0;
  let refundedAmount = 0;
  let totalDiscountsSaved = 0;
  let paidCount = 0;
  let unpaidCount = 0;
  let refundedCount = 0;

  const channelMap = new Map<string, PaymentChannelSummary>();

  for (const b of bookings) {
    const amt = Number(b.totalAmount) || 0;
    const disc = Number(b.discountAmount) || 0;

    if (b.paymentStatus === 'paid') {
      paidRevenue += amt;
      paidCount += 1;
      totalDiscountsSaved += disc;
    } else if (b.paymentStatus === 'refunded') {
      refundedAmount += amt;
      refundedCount += 1;
    } else if (b.status !== 'cancelled') {
      unpaidDue += amt;
      unpaidCount += 1;
      totalDiscountsSaved += disc;
    }

    const brandKey = resolvePaymentBrandKey(b.paymentMethod);
    const channelLabel =
      brandKey === 'wallet'
        ? 'Main Balance'
        : brandKey === 'bkash'
          ? 'bKash'
          : brandKey === 'nagad'
            ? 'Nagad'
            : brandKey === 'emi'
              ? '0% EMI'
              : brandKey === 'npsb' || brandKey === 'netbanking' || brandKey === 'brac' || brandKey === 'ebl'
                ? 'Bank / NPSB'
                : brandKey === 'rocket' || brandKey === 'upay' || brandKey === 'tap'
                  ? 'Other MFS'
                  : 'Cards';

    const existing = channelMap.get(channelLabel) ?? {
      channel: channelLabel,
      brandKey: brandKey === 'other' ? 'card' : brandKey,
      count: 0,
      amount: 0,
    };
    existing.count += 1;
    if (b.paymentStatus === 'paid') {
      existing.amount = roundMoney(existing.amount + amt);
    }
    channelMap.set(channelLabel, existing);
  }

  const channelBreakdown = Array.from(channelMap.values()).sort((a, b) => b.amount - a.amount || b.count - a.count);

  return {
    totalTransactions: bookings.length,
    paidRevenue: roundMoney(paidRevenue),
    unpaidDue: roundMoney(unpaidDue),
    refundedAmount: roundMoney(refundedAmount),
    totalDiscountsSaved: roundMoney(totalDiscountsSaved),
    paidCount,
    unpaidCount,
    refundedCount,
    channelBreakdown,
  };
}

function clampFieldStr(value: string | undefined, max: number): string {
  return (value ?? '').trim().slice(0, max);
}

export function sanitizeFirestoreDocId(value: string | undefined, fallbackPrefix = 'doc', max = 128): string {
  const clean = (value ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, max);
  if (clean.length >= 1) return clean;
  return `${fallbackPrefix}_${Date.now()}`.slice(0, max);
}

function clampBoundedInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function clampBoundedNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function ensureMinStr(value: string | undefined, min: number, max: number, fallback: string): string {
  const clean = clampFieldStr(value, max);
  return clean.length >= min ? clean : fallback.slice(0, max);
}

export const VALID_PASSENGER_TITLES = new Set(['MR.', 'MS.', 'MRS.', 'MSTR.', 'MISS']);
export const VALID_SAVED_TRAVELER_TITLES = new Set(['MR.', 'MS.', 'MRS.', 'MSTR.', 'MISS']);
export const VALID_PAX_TYPES = new Set(['ADULT', 'CHILD', 'INFANT']);
export const VALID_BOOKING_TYPES = new Set<Booking['bookingType']>(['flight', 'hotel', 'package', 'tour', 'giftcard']);
export const VALID_BOOKING_STATUSES = new Set<BookingStatus>(['pending', 'confirmed', 'checked_in', 'completed', 'cancelled']);
export const VALID_PAYMENT_STATUSES = new Set<PaymentStatus>(['unpaid', 'paid', 'refunded']);
export const VALID_PAYMENT_VERIFICATION_STATUSES = new Set<PaymentVerificationStatus>([
  'none',
  'processing',
  'confirmed',
  'rejected',
]);

export const MFS_PAYMENT_METHOD_IDS = new Set(['bkash', 'nagad', 'rocket', 'upay', 'tap']);
export const SLIP_REQUIRED_METHOD_IDS = new Set(['bkash', 'nagad', 'rocket', 'upay', 'tap', 'npsb', 'netbanking', 'emi']);
export const MAX_PAYMENT_SLIP_DATA_URL_LENGTH = 800_000;
export const ALLOWED_PAYMENT_SLIP_MIME_REGEX =
  /^data:(image\/(png|jpeg|jpg|webp|gif)|application\/pdf);base64,[A-Za-z0-9+/=]+$/i;

export function isMfsPaymentMethodId(methodId?: string | null): boolean {
  return MFS_PAYMENT_METHOD_IDS.has((methodId ?? '').trim().toLowerCase());
}

export function isMerchantPromptBlocked(methodId?: string | null, mfsMode?: string | null): boolean {
  return isMfsPaymentMethodId(methodId) && (mfsMode ?? 'trxid').trim().toLowerCase() === 'prompt';
}

export function requiresPaymentSlipForMethod(
  methodId?: string | null,
  mfsMode?: string | null,
  manualGateway?: Pick<ManualPaymentGateway, 'requireSlip'> | null,
): boolean {
  const cleanId = (methodId ?? '').trim().toLowerCase();
  if (!cleanId || cleanId === 'wallet') return false;
  if (isManualGatewayMethodId(cleanId)) {
    return manualGateway ? manualGateway.requireSlip !== false : true;
  }
  if (isMfsPaymentMethodId(cleanId)) {
    return (mfsMode ?? 'trxid').trim().toLowerCase() !== 'prompt';
  }
  return SLIP_REQUIRED_METHOD_IDS.has(cleanId);
}

export function isInstantWalletMethod(methodId?: string | null): boolean {
  return (methodId ?? '').trim().toLowerCase() === 'wallet';
}

export function canDeskConfirmDeposit(role?: string | null): boolean {
  const r = (role ?? '').trim().toLowerCase();
  return r === 'admin' || r === 'manager';
}

export function canDeskConfirmBookingPayment(role?: string | null): boolean {
  const r = (role ?? '').trim().toLowerCase();
  return r === 'admin' || r === 'manager' || r === 'staff';
}

export function sanitizePaymentSlipDataUrl(value?: string | null): string {
  const raw = (value ?? '').trim();
  if (!raw) return '';
  if (raw.length > MAX_PAYMENT_SLIP_DATA_URL_LENGTH) return '';
  if (!ALLOWED_PAYMENT_SLIP_MIME_REGEX.test(raw)) return '';
  return raw;
}

export function validatePaymentSlipFileInput(params: {
  mimeType?: string;
  sizeBytes?: number;
  dataUrl?: string;
}): { ok: boolean; error?: string } {
  const mime = (params.mimeType ?? '').trim().toLowerCase();
  const isImage =
    mime === 'image/png' ||
    mime === 'image/jpeg' ||
    mime === 'image/jpg' ||
    mime === 'image/webp' ||
    mime === 'image/gif';
  const isPdf = mime === 'application/pdf';
  if (mime && !isImage && !isPdf) {
    return {
      ok: false,
      error: 'Only JPG, PNG, WebP, GIF images or PDF transaction slips are supported.',
    };
  }
  if (typeof params.sizeBytes === 'number' && Number.isFinite(params.sizeBytes)) {
    const maxRawBytes = isPdf ? 580_000 : 12 * 1024 * 1024;
    if (params.sizeBytes > maxRawBytes) {
      return {
        ok: false,
        error: isPdf
          ? 'PDF transaction slip must be under 580 KB. Please upload a smaller PDF or screenshot image.'
          : 'Slip image exceeds the 12 MB upload limit.',
      };
    }
  }
  if (params.dataUrl !== undefined) {
    const clean = sanitizePaymentSlipDataUrl(params.dataUrl);
    if (!clean) {
      return {
        ok: false,
        error: 'Transaction slip could not be validated or exceeds storage limits (max ~600 KB encoded).',
      };
    }
  }
  return { ok: true };
}

export interface PaymentVerificationMeta {
  status: PaymentVerificationStatus;
  label: string;
  badgeClass: string;
  isProcessing: boolean;
  isConfirmed: boolean;
  isRejected: boolean;
}

export function getPaymentVerificationStatusMeta(
  booking: Pick<Booking, 'paymentStatus' | 'paymentVerificationStatus' | 'paymentTrxId' | 'paymentSlipDataUrl'>,
): PaymentVerificationMeta {
  const explicit = booking.paymentVerificationStatus;
  if (booking.paymentStatus === 'paid' && explicit !== 'processing' && explicit !== 'rejected') {
    return {
      status: 'confirmed',
      label: 'PAYMENT CONFIRMED',
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      isProcessing: false,
      isConfirmed: true,
      isRejected: false,
    };
  }
  if (explicit === 'rejected') {
    return {
      status: 'rejected',
      label: 'PROOF REJECTED',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
      isProcessing: false,
      isConfirmed: false,
      isRejected: true,
    };
  }
  if (
    explicit === 'processing' ||
    (booking.paymentStatus === 'unpaid' && Boolean((booking.paymentTrxId ?? '').trim() || (booking.paymentSlipDataUrl ?? '').trim()))
  ) {
    return {
      status: 'processing',
      label: 'PROCESSING REVIEW',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
      isProcessing: true,
      isConfirmed: false,
      isRejected: false,
    };
  }
  return {
    status: 'none',
    label: booking.paymentStatus === 'refunded' ? 'REFUNDED' : 'AWAITING PAYMENT',
    badgeClass:
      booking.paymentStatus === 'refunded'
        ? 'bg-sky-50 text-sky-700 border-sky-200'
        : 'bg-slate-100 text-slate-700 border-slate-200',
    isProcessing: false,
    isConfirmed: false,
    isRejected: false,
  };
}
export const VALID_TICKET_DELIVERY_STATUSES = new Set<'pending' | 'issued' | 'delivered'>([
  'pending',
  'issued',
  'delivered',
]);
export const VALID_TICKET_SERVICE_TYPES = new Set<TicketServiceType>(['none', 'void', 'refund', 'reissue']);
export const VALID_TICKET_SERVICE_STATUSES = new Set<TicketServiceStatus>([
  'none',
  'requested',
  'processing',
  'approved',
  'completed',
  'rejected',
]);

export function canCancelBooking(booking: Pick<Booking, 'status' | 'paymentStatus' | 'ticketDeliveryStatus'>): boolean {
  return (
    booking.status === 'pending' &&
    booking.paymentStatus !== 'paid' &&
    booking.paymentStatus !== 'refunded' &&
    (booking.ticketDeliveryStatus ?? 'pending') === 'pending'
  );
}

export function hasBookingTicketAndPnr(
  booking: Pick<Booking, 'ticketNumber' | 'reservationPnr' | 'airlinePnr'> & {
    passengers?: Booking['passengers'];
  },
): boolean {
  const hasCombinedTicket = Boolean((booking.ticketNumber ?? '').trim());
  const hasPassengerTicket = Array.isArray(booking.passengers)
    ? booking.passengers.some((p) => Boolean(p?.ticketNumber && p.ticketNumber.trim()))
    : false;
  const hasTicket = hasCombinedTicket || hasPassengerTicket;
  const hasResPnr = Boolean((booking.reservationPnr ?? '').trim());
  const hasAirPnr = Boolean((booking.airlinePnr ?? '').trim());
  return hasTicket && (hasResPnr || hasAirPnr);
}

export function canRequestTicketService(
  booking: Pick<
    Booking,
    'status' | 'paymentStatus' | 'ticketDeliveryStatus' | 'ticketNumber' | 'reservationPnr' | 'airlinePnr'
  > & { passengers?: Booking['passengers'] },
): boolean {
  if (booking.status === 'cancelled' || booking.status === 'completed') {
    return false;
  }
  const delivery = booking.ticketDeliveryStatus ?? 'pending';
  return (
    booking.paymentStatus === 'paid' &&
    (booking.status === 'confirmed' || booking.status === 'checked_in') &&
    (delivery === 'issued' || delivery === 'delivered') &&
    hasBookingTicketAndPnr(booking)
  );
}

export function isBookingTicketProcessing(
  booking: Pick<
    Booking,
    'status' | 'paymentStatus' | 'ticketDeliveryStatus' | 'ticketNumber' | 'reservationPnr' | 'airlinePnr'
  > & { passengers?: Booking['passengers'] },
): boolean {
  if (booking.status === 'cancelled' || booking.status === 'completed') {
    return false;
  }
  return booking.paymentStatus === 'paid' && !canRequestTicketService(booking);
}

export function canAdminRefundBooking(
  booking: Pick<Booking, 'paymentStatus' | 'ticketNumber' | 'reservationPnr' | 'airlinePnr'> & {
    passengers?: Booking['passengers'];
  },
): boolean {
  return booking.paymentStatus === 'paid' && hasBookingTicketAndPnr(booking);
}

export function hasActiveTicketService(
  booking: Pick<Booking, 'ticketServiceType' | 'ticketServiceStatus'>,
): boolean {
  const type = booking.ticketServiceType ?? 'none';
  const status = booking.ticketServiceStatus ?? 'none';
  return type !== 'none' && status !== 'none';
}

export interface TicketServiceSummaryMeta {
  typeLabel: string;
  shortTypeLabel: string;
  statusLabel: string;
  badgeClass: string;
  headline: string;
  isOpenRequest: boolean;
}

export function getTicketServiceSummaryMeta(
  booking: Pick<Booking, 'ticketServiceType' | 'ticketServiceStatus' | 'ticketServiceReissueDate'>,
): TicketServiceSummaryMeta | null {
  const type = booking.ticketServiceType ?? 'none';
  const status = booking.ticketServiceStatus ?? 'none';
  if (type === 'none' && status === 'none') return null;

  const shortMap: Record<TicketServiceType, string> = {
    none: 'None',
    void: 'Ticket Void',
    refund: 'Ticket Refund',
    reissue: 'Ticket Reissue',
  };
  const typeLabelMap: Record<TicketServiceType, string> = {
    none: 'No Request',
    void: 'Same-Day Ticket Void',
    refund: 'Ticket Refund Request',
    reissue: 'Flight / Date Reissue',
  };
  const statusLabelMap: Record<TicketServiceStatus, string> = {
    none: 'None',
    requested: 'Requested',
    processing: 'Desk Analyzing',
    approved: 'Approved',
    completed: 'Completed',
    rejected: 'Declined',
  };
  const badgeClassMap: Record<TicketServiceStatus, string> = {
    none: 'bg-slate-100 text-slate-700 border-slate-200',
    requested: 'bg-amber-50 text-amber-800 border-amber-200',
    processing: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    approved: 'bg-sky-50 text-sky-800 border-sky-200',
    completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    rejected: 'bg-rose-50 text-rose-800 border-rose-200',
  };

  const shortTypeLabel = shortMap[type] ?? 'Ticket Service';
  const typeLabel = typeLabelMap[type] ?? 'Ticket Service';
  const statusLabel = statusLabelMap[status] ?? 'Requested';
  const headline =
    type === 'reissue' && booking.ticketServiceReissueDate
      ? `${shortTypeLabel} (${statusLabel}) · New Date ${booking.ticketServiceReissueDate}`
      : `${shortTypeLabel} · ${statusLabel}`;

  return {
    typeLabel,
    shortTypeLabel,
    statusLabel,
    badgeClass: badgeClassMap[status] ?? badgeClassMap.requested,
    headline,
    isOpenRequest: status === 'requested' || status === 'processing',
  };
}

export interface TicketServiceAnalyticsSummary {
  totalRequests: number;
  openQueueCount: number;
  requestedCount: number;
  processingCount: number;
  approvedCount: number;
  completedCount: number;
  rejectedCount: number;
  voidCount: number;
  refundCount: number;
  reissueCount: number;
  totalServiceFeesCollected: number;
}

export function computeTicketServiceAnalytics(bookings: Booking[]): TicketServiceAnalyticsSummary {
  let totalRequests = 0;
  let openQueueCount = 0;
  let requestedCount = 0;
  let processingCount = 0;
  let approvedCount = 0;
  let completedCount = 0;
  let rejectedCount = 0;
  let voidCount = 0;
  let refundCount = 0;
  let reissueCount = 0;
  let totalServiceFeesCollected = 0;

  for (const b of bookings) {
    if (!hasActiveTicketService(b)) continue;
    totalRequests += 1;
    const type = b.ticketServiceType ?? 'none';
    const status = b.ticketServiceStatus ?? 'none';
    if (type === 'void') voidCount += 1;
    else if (type === 'refund') refundCount += 1;
    else if (type === 'reissue') reissueCount += 1;

    if (status === 'requested') {
      requestedCount += 1;
      openQueueCount += 1;
    } else if (status === 'processing') {
      processingCount += 1;
      openQueueCount += 1;
    } else if (status === 'approved') {
      approvedCount += 1;
    } else if (status === 'completed') {
      completedCount += 1;
    } else if (status === 'rejected') {
      rejectedCount += 1;
    }

    if (typeof b.ticketServiceFee === 'number' && Number.isFinite(b.ticketServiceFee) && b.ticketServiceFee > 0) {
      totalServiceFeesCollected += b.ticketServiceFee;
    }
  }

  return {
    totalRequests,
    openQueueCount,
    requestedCount,
    processingCount,
    approvedCount,
    completedCount,
    rejectedCount,
    voidCount,
    refundCount,
    reissueCount,
    totalServiceFeesCollected: roundMoney(totalServiceFeesCollected),
  };
}

export const VALID_SAVED_ITEM_TYPES = new Set(['flight', 'hotel', 'tour']);
export const VALID_INQUIRY_TYPES = new Set([
  'visa_assistance',
  'tour_consultation',
  'custom_tour',
  'support_chat',
]);
export const VALID_INQUIRY_STATUSES = new Set(['new', 'contacted', 'in_progress', 'resolved']);
export const VALID_REVIEW_TARGET_TYPES = new Set(['hotel', 'tour', 'flight']);
export const VALID_REVIEW_STATUSES = new Set(['published', 'hidden']);
export const VALID_PACKAGE_CATEGORIES = new Set<PackageCategory>([
  'flight_bundle',
  'hotel_stay',
  'corporate_retreat',
  'visa_concierge',
  'tour_attraction',
  'tour_adventure',
  'tour_dayout',
  'honeymoon',
]);
export const VALID_PROMOTION_CATEGORIES = new Set(['flight', 'hotel', 'tour', 'visa', 'other']);
export const VALID_PROMOTION_SECTIONS = new Set(['hot_deal', 'special_offer']);
export const VALID_PROMOTION_DISCOUNT_TYPES = new Set(['percent', 'flat']);
export const VALID_FLIGHT_SCOPES = new Set(['domestic', 'international']);
export const VALID_CABIN_CLASSES = new Set(['ECO', 'PEC', 'BUS', 'FST']);
export const VALID_USER_ROLES = new Set<UserRole>(['customer', 'agent', 'staff', 'manager', 'admin']);
export const VALID_AGENT_STATUSES = new Set<AgentApprovalStatus>(['none', 'pending', 'approved', 'rejected']);
export const VALID_ACCOUNT_STATUSES = new Set(['active', 'suspended']);
export const VALID_LOYALTY_TIERS = new Set(['Bronze', 'Silver', 'Gold', 'Platinum']);

export function sanitizeBookingPassengers(
  passengers: BookingPassenger[] | undefined,
  options?: { stripTicketNumbers?: boolean },
): BookingPassenger[] {
  if (!Array.isArray(passengers) || passengers.length === 0) return [];
  return passengers.slice(0, 20).map((p) => {
    const titleRaw = String(p.title ?? 'MR.').toUpperCase();
    const title = (VALID_PASSENGER_TITLES.has(titleRaw) ? titleRaw : 'MR.') as BookingPassenger['title'];
    const paxRaw = String(p.paxType ?? 'ADULT').toUpperCase();
    const paxType = (VALID_PAX_TYPES.has(paxRaw) ? paxRaw : 'ADULT') as BookingPassenger['paxType'];
    const clean: BookingPassenger = {
      title,
      paxType,
      firstName: (clampFieldStr(p.firstName, 80) || 'TRAVELER').toUpperCase(),
      lastName: (clampFieldStr(p.lastName, 80) || 'GUEST').toUpperCase(),
    };
    if (p.dob) clean.dob = clampFieldStr(p.dob, 32);
    if (p.gender) clean.gender = clampFieldStr(p.gender, 24);
    if (p.nationality) clean.nationality = clampFieldStr(p.nationality, 80);
    if (p.passportNumber) clean.passportNumber = clampFieldStr(p.passportNumber, 40).toUpperCase();
    if (p.passportExpiry) clean.passportExpiry = clampFieldStr(p.passportExpiry, 32);
    if (p.passportCountry) clean.passportCountry = clampFieldStr(p.passportCountry, 80);
    if (p.frequentFlyer) clean.frequentFlyer = clampFieldStr(p.frequentFlyer, 60);
    if (p.mealPreference) clean.mealPreference = clampFieldStr(p.mealPreference, 40);
    if (p.seatPreference) clean.seatPreference = clampFieldStr(p.seatPreference, 40);
    if (!options?.stripTicketNumbers && p.ticketNumber) {
      const cleanTkt = clampFieldStr(p.ticketNumber, 60).toUpperCase();
      if (cleanTkt) clean.ticketNumber = cleanTkt;
    }
    return clean;
  });
}

export function sanitizeBookingCreatePayload(
  id: string,
  input: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>,
  fallbackUid?: string | null,
  options?: { stripPassengerTicketNumbers?: boolean },
): Record<string, unknown> {
  const cleanPassengers = sanitizeBookingPassengers(input.passengers, {
    stripTicketNumbers: options?.stripPassengerTicketNumbers,
  });
  const rawUid = clampFieldStr(input.userId, 128);
  const resolvedUidSource =
    rawUid && rawUid !== 'guest' && rawUid !== 'manager_desk' && rawUid !== 'admin_manual'
      ? rawUid
      : clampFieldStr(fallbackUid ?? '', 128) || rawUid || 'guest';
  const userId = sanitizeFirestoreDocId(resolvedUidSource, 'guest', 128);
  const bookingRef = ensureMinStr(input.bookingRef, 4, 32, `INVWE${Date.now().toString().slice(-8)}`);
  const title = ensureMinStr(input.title, 2, 180, 'Travel Booking');
  const provider = ensureMinStr(input.provider, 2, 60, 'MTI Desk');
  const rawCurrency = clampFieldStr(input.currency, 8).toUpperCase();
  const currency = rawCurrency.length >= 3 ? rawCurrency : 'USD';
  const checkInDate = ensureMinStr(input.checkInDate, 4, 32, new Date().toISOString().slice(0, 10));
  const customerEmail = ensureMinStr(input.customerEmail, 3, 200, 'traveler@malihatravels.com').toLowerCase();
  const bookingType = VALID_BOOKING_TYPES.has(input.bookingType) ? input.bookingType : 'flight';
  const status = VALID_BOOKING_STATUSES.has(input.status) ? input.status : 'pending';
  const paymentStatus = VALID_PAYMENT_STATUSES.has(input.paymentStatus) ? input.paymentStatus : 'unpaid';

  const payload: Record<string, unknown> = {
    id: sanitizeFirestoreDocId(id, 'bk', 128),
    bookingRef,
    userId,
    customerName: clampFieldStr(input.customerName, 100) || 'Traveler',
    customerEmail,
    customerPhone: clampFieldStr(input.customerPhone, 32),
    bookingType,
    title,
    subtitle: clampFieldStr(input.subtitle, 220),
    origin: clampFieldStr(input.origin, 80),
    destination: clampFieldStr(input.destination, 120) || 'Global',
    checkInDate,
    checkOutDate: clampFieldStr(input.checkOutDate, 32),
    travelersCount: clampBoundedInt(input.travelersCount, 1, 20, 1),
    baseAmount: clampBoundedNumber(input.baseAmount, 0, 100000000, 0),
    markupAmount: clampBoundedNumber(input.markupAmount, 0, 50000000, 0),
    taxAmount: clampBoundedNumber(input.taxAmount, 0, 50000000, 0),
    discountAmount: clampBoundedNumber(input.discountAmount, 0, 50000000, 0),
    totalAmount: clampBoundedNumber(input.totalAmount, 0, 200000000, 0),
    currency,
    provider,
    externalRef: clampFieldStr(input.externalRef, 120),
    promoCode: clampFieldStr(input.promoCode, 40),
    paymentMethod: clampFieldStr(input.paymentMethod, 120),
    ...(input.paymentTrxId ? { paymentTrxId: clampFieldStr(input.paymentTrxId, 120) } : {}),
    ...(sanitizePaymentSlipDataUrl(input.paymentSlipDataUrl)
      ? { paymentSlipDataUrl: sanitizePaymentSlipDataUrl(input.paymentSlipDataUrl) }
      : {}),
    ...(input.paymentSlipName ? { paymentSlipName: clampFieldStr(input.paymentSlipName, 120) } : {}),
    ...(input.paymentVerificationStatus && VALID_PAYMENT_VERIFICATION_STATUSES.has(input.paymentVerificationStatus)
      ? { paymentVerificationStatus: input.paymentVerificationStatus }
      : {}),
    ...(input.paymentSubmittedAt ? { paymentSubmittedAt: clampFieldStr(input.paymentSubmittedAt, 40) } : {}),
    ...(input.paymentVerifiedAt ? { paymentVerifiedAt: clampFieldStr(input.paymentVerifiedAt, 40) } : {}),
    ...(input.paymentVerifiedByUid ? { paymentVerifiedByUid: sanitizeFirestoreDocId(input.paymentVerifiedByUid, 'usr', 128) } : {}),
    ...(input.paymentVerifiedByEmail ? { paymentVerifiedByEmail: clampFieldStr(input.paymentVerifiedByEmail, 200) } : {}),
    ...(input.paymentVerificationNote ? { paymentVerificationNote: clampFieldStr(input.paymentVerificationNote, 300) } : {}),
    ...(input.walletTxId ? { walletTxId: sanitizeFirestoreDocId(input.walletTxId, 'wtx', 128) } : {}),
    addonsSummary: clampFieldStr(input.addonsSummary, 240),
    status,
    paymentStatus,
    notes: clampFieldStr(input.notes, 500),
  };
  if (cleanPassengers.length > 0) payload.passengers = cleanPassengers;
  if (input.itineraryMeta) {
    const cleanMeta = clampFieldStr(input.itineraryMeta, 2400);
    if (cleanMeta) payload.itineraryMeta = cleanMeta;
  }
  if (input.reservationPnr) payload.reservationPnr = clampFieldStr(input.reservationPnr, 40).toUpperCase();
  if (input.airlinePnr) payload.airlinePnr = clampFieldStr(input.airlinePnr, 40).toUpperCase();
  if (input.ticketNumber || (!options?.stripPassengerTicketNumbers && cleanPassengers.some((p) => p.ticketNumber))) {
    const combinedTickets = formatCombinedPassengerTickets(cleanPassengers, input.ticketNumber, 400);
    if (combinedTickets) payload.ticketNumber = combinedTickets;
  }
  if (input.airlineManageUrl) payload.airlineManageUrl = clampFieldStr(input.airlineManageUrl, 500);
  if (input.airlineTicketUrl) payload.airlineTicketUrl = clampFieldStr(input.airlineTicketUrl, 500);
  if (
    input.ticketDeliveryStatus &&
    VALID_TICKET_DELIVERY_STATUSES.has(input.ticketDeliveryStatus) &&
    input.ticketDeliveryStatus !== 'pending'
  ) {
    payload.ticketDeliveryStatus = input.ticketDeliveryStatus;
  }
  if (input.ticketDeliveredAt) payload.ticketDeliveredAt = clampFieldStr(input.ticketDeliveredAt, 40);
  if (
    input.ticketServiceType &&
    VALID_TICKET_SERVICE_TYPES.has(input.ticketServiceType) &&
    input.ticketServiceType !== 'none'
  ) {
    payload.ticketServiceType = input.ticketServiceType;
  }
  if (
    input.ticketServiceStatus &&
    VALID_TICKET_SERVICE_STATUSES.has(input.ticketServiceStatus) &&
    input.ticketServiceStatus !== 'none'
  ) {
    payload.ticketServiceStatus = input.ticketServiceStatus;
  }
  if (input.ticketServiceReason) payload.ticketServiceReason = clampFieldStr(input.ticketServiceReason, 300);
  if (input.ticketServiceReissueDate) {
    payload.ticketServiceReissueDate = clampFieldStr(input.ticketServiceReissueDate, 32);
  }
  if (input.ticketServiceReissueReturnDate) {
    payload.ticketServiceReissueReturnDate = clampFieldStr(input.ticketServiceReissueReturnDate, 32);
  }
  if (input.ticketServiceFee !== undefined && Number(input.ticketServiceFee) > 0) {
    payload.ticketServiceFee = clampBoundedNumber(input.ticketServiceFee, 0, 50000000, 0);
  }
  if (input.ticketServiceDeskNote) payload.ticketServiceDeskNote = clampFieldStr(input.ticketServiceDeskNote, 400);
  if (input.ticketServiceRequestedAt) payload.ticketServiceRequestedAt = clampFieldStr(input.ticketServiceRequestedAt, 40);
  if (input.ticketServiceUpdatedAt) payload.ticketServiceUpdatedAt = clampFieldStr(input.ticketServiceUpdatedAt, 40);
  return payload;
}

const VALID_CUSTOM_PROFILE_THEMES = new Set<CustomProfileTheme>([
  'aurora',
  'sunset',
  'emerald',
  'ocean',
  'royal',
]);

export function sanitizeCustomProfileTheme(theme?: string): CustomProfileTheme {
  const raw = clampFieldStr(theme, 24).toLowerCase() as CustomProfileTheme;
  return VALID_CUSTOM_PROFILE_THEMES.has(raw) ? raw : 'aurora';
}

export function sanitizeCustomProfileFields(
  fields?: Array<{ label?: string; value?: string }>,
): CustomProfileField[] {
  if (!Array.isArray(fields)) return [];
  const cleaned: CustomProfileField[] = [];
  for (const item of fields) {
    if (!item || typeof item !== 'object') continue;
    const label = clampFieldStr(item.label, 40);
    const value = clampFieldStr(item.value, 120);
    if (!label) continue;
    cleaned.push({ label, value });
    if (cleaned.length >= 8) break;
  }
  return cleaned;
}

export function sanitizeSavedTravelerPayload(input: {
  id: string;
  userId: string;
  profileLabel?: string;
  profileCategory?: string;
  title?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  dob?: string;
  gender?: string;
  nid?: string;
  nationality?: string;
  passportNumber?: string;
  passportExpiry?: string;
  passportCountry?: string;
  frequentFlyer?: string;
  seatPreference?: string;
  mealPreference?: string;
  homeAirport?: string;
  company?: string;
  notes?: string;
  colorTheme?: string;
  isDefault?: boolean;
  customFields?: Array<{ label?: string; value?: string }>;
}): Record<string, unknown> {
  const titleRaw = String(input.title ?? 'MR.').toUpperCase();
  const title = VALID_SAVED_TRAVELER_TITLES.has(titleRaw) ? titleRaw : 'MR.';
  return {
    id: sanitizeFirestoreDocId(input.id, 'trv', 128),
    userId: sanitizeFirestoreDocId(input.userId, 'usr', 128),
    profileLabel: clampFieldStr(input.profileLabel, 60),
    profileCategory: clampFieldStr(input.profileCategory, 32) || 'Personal',
    title,
    firstName: ensureMinStr(input.firstName, 1, 80, 'Traveler'),
    lastName: ensureMinStr(input.lastName, 1, 80, 'Guest'),
    email: clampFieldStr(input.email, 160),
    phone: clampFieldStr(input.phone, 32),
    dob: clampFieldStr(input.dob, 32),
    gender: clampFieldStr(input.gender, 24),
    nid: clampFieldStr(input.nid, 40),
    nationality: ensureMinStr(input.nationality, 1, 80, 'Bangladesh'),
    passportNumber: clampFieldStr(input.passportNumber, 40).toUpperCase(),
    passportExpiry: clampFieldStr(input.passportExpiry, 32),
    passportCountry: clampFieldStr(input.passportCountry, 80) || 'Bangladesh',
    frequentFlyer: clampFieldStr(input.frequentFlyer, 60),
    seatPreference: clampFieldStr(input.seatPreference, 40),
    mealPreference: clampFieldStr(input.mealPreference, 40),
    homeAirport: clampFieldStr(input.homeAirport, 16).toUpperCase(),
    company: clampFieldStr(input.company, 120),
    notes: clampFieldStr(input.notes, 300),
    colorTheme: sanitizeCustomProfileTheme(input.colorTheme),
    isDefault: Boolean(input.isDefault),
    customFields: sanitizeCustomProfileFields(input.customFields),
  };
}

export function sanitizeSavedItemPayload(input: {
  id: string;
  userId: string;
  itemType?: string;
  title?: string;
  subtitle?: string;
  price?: number;
  currency?: string;
  imageUrl?: string;
}): Record<string, unknown> {
  const itemType = VALID_SAVED_ITEM_TYPES.has(String(input.itemType)) ? String(input.itemType) : 'hotel';
  const rawCurrency = clampFieldStr(input.currency, 8).toUpperCase();
  return {
    id: sanitizeFirestoreDocId(input.id, 'sav', 128),
    userId: sanitizeFirestoreDocId(input.userId, 'usr', 128),
    itemType,
    title: ensureMinStr(input.title, 1, 180, 'Saved Travel Item'),
    subtitle: clampFieldStr(input.subtitle, 220),
    price: clampBoundedNumber(input.price, 0, 100000000, 0),
    currency: rawCurrency.length >= 3 ? rawCurrency : 'USD',
    imageUrl: clampFieldStr(input.imageUrl, 500),
  };
}

export function sanitizeInquiryCreatePayload(
  id: string,
  input: {
    userId?: string;
    inquiryType?: string;
    name?: string;
    email?: string;
    phone?: string;
    countryOrDestination?: string;
    preferredDate?: string;
    message?: string;
  },
  fallbackUid?: string | null,
): Record<string, unknown> {
  const inquiryType = VALID_INQUIRY_TYPES.has(String(input.inquiryType))
    ? String(input.inquiryType)
    : 'support_chat';
  return {
    id: sanitizeFirestoreDocId(id, 'inq', 128),
    userId: sanitizeFirestoreDocId(clampFieldStr(input.userId, 128) || fallbackUid || 'guest', 'guest', 128),
    inquiryType,
    name: ensureMinStr(input.name, 1, 100, 'Traveler'),
    email: ensureMinStr(input.email, 3, 200, 'traveler@malihatravels.com').toLowerCase(),
    phone: clampFieldStr(input.phone, 32),
    countryOrDestination: clampFieldStr(input.countryOrDestination, 120),
    preferredDate: clampFieldStr(input.preferredDate, 40),
    message: clampFieldStr(input.message, 1000),
    status: 'new',
  };
}

export function sanitizeReviewCreatePayload(
  id: string,
  input: {
    userId?: string;
    authorName?: string;
    targetType?: string;
    targetTitle?: string;
    rating?: number;
    comment?: string;
  },
  fallbackUid?: string | null,
): Record<string, unknown> {
  const targetType = VALID_REVIEW_TARGET_TYPES.has(String(input.targetType))
    ? String(input.targetType)
    : 'hotel';
  return {
    id: sanitizeFirestoreDocId(id, 'rev', 128),
    userId: sanitizeFirestoreDocId(clampFieldStr(input.userId, 128) || fallbackUid || 'guest', 'guest', 128),
    authorName: ensureMinStr(input.authorName, 1, 100, 'Traveler'),
    targetType,
    targetTitle: ensureMinStr(input.targetTitle, 2, 160, 'MTI Travel Experience'),
    rating: clampBoundedNumber(input.rating, 1, 5, 5),
    comment: ensureMinStr(input.comment, 2, 600, 'Verified traveler review.'),
    status: 'published',
  };
}

export function sanitizePackagePayload(
  id: string,
  input: {
    code?: string;
    title?: string;
    category?: PackageCategory;
    origin?: string;
    destination?: string;
    durationDays?: number;
    basePrice?: number;
    currency?: string;
    availableSlots?: number;
    featured?: boolean;
    active?: boolean;
    imageUrl?: string;
    description?: string;
    inclusions?: string;
    exclusions?: string;
    timingInfo?: string;
  },
  createdBy: string,
): Record<string, unknown> {
  const category = input.category && VALID_PACKAGE_CATEGORIES.has(input.category)
    ? input.category
    : 'corporate_retreat';
  const rawCurrency = clampFieldStr(input.currency, 8).toUpperCase();
  return {
    id: sanitizeFirestoreDocId(id, 'pkg', 128),
    code: ensureMinStr(input.code, 2, 32, 'MTIPKG').toUpperCase(),
    title: ensureMinStr(input.title, 2, 160, 'Curated Travel Package'),
    category,
    origin: clampFieldStr(input.origin, 80),
    destination: ensureMinStr(input.destination, 2, 120, 'Dhaka'),
    durationDays: clampBoundedInt(input.durationDays, 1, 90, 3),
    basePrice: clampBoundedNumber(input.basePrice, 0, 100000000, 0),
    currency: rawCurrency.length >= 3 ? rawCurrency : 'USD',
    availableSlots: clampBoundedInt(input.availableSlots, 0, 10000, 0),
    featured: Boolean(input.featured),
    active: input.active !== false,
    imageUrl: clampFieldStr(input.imageUrl, 500),
    description: clampFieldStr(input.description, 1200),
    inclusions: clampFieldStr(input.inclusions, 600),
    exclusions: clampFieldStr(input.exclusions, 600),
    timingInfo: clampFieldStr(input.timingInfo, 160),
    createdBy: sanitizeFirestoreDocId(createdBy, 'admin', 128),
  };
}

export function sanitizePromotionPayload(
  id: string,
  input: {
    code?: string;
    title?: string;
    subtitle?: string;
    badgeText?: string;
    imageUrl?: string;
    category?: string;
    section?: string;
    discountType?: string;
    discountValue?: number;
    minSpend?: number;
    maxDiscount?: number;
    validUntil?: string;
    terms?: string;
    secret?: boolean;
    active?: boolean;
  },
  createdBy: string,
): Record<string, unknown> {
  return {
    id: sanitizeFirestoreDocId(id, 'promo', 128),
    code: ensureMinStr(input.code, 2, 40, 'MTIDEAL').toUpperCase(),
    title: ensureMinStr(input.title, 2, 160, 'MTI Special Offer'),
    subtitle: clampFieldStr(input.subtitle, 240),
    badgeText: clampFieldStr(input.badgeText, 60),
    imageUrl: clampFieldStr(input.imageUrl, 500),
    category: VALID_PROMOTION_CATEGORIES.has(String(input.category)) ? String(input.category) : 'flight',
    section: VALID_PROMOTION_SECTIONS.has(String(input.section)) ? String(input.section) : 'hot_deal',
    discountType: VALID_PROMOTION_DISCOUNT_TYPES.has(String(input.discountType))
      ? String(input.discountType)
      : 'percent',
    discountValue: clampBoundedNumber(input.discountValue, 0, 1000000, 0),
    minSpend: clampBoundedNumber(input.minSpend, 0, 10000000, 0),
    maxDiscount: clampBoundedNumber(input.maxDiscount, 0, 10000000, 0),
    validUntil: clampFieldStr(input.validUntil, 40),
    terms: clampFieldStr(input.terms, 600),
    secret: Boolean(input.secret),
    active: input.active !== false,
    createdBy: sanitizeFirestoreDocId(createdBy, 'admin', 128),
  };
}

export function sanitizeManualFlightPayload(
  id: string,
  input: {
    flightScope?: string;
    airline?: string;
    airlineCode?: string;
    flightNumber?: string;
    aircraft?: string;
    origin?: string;
    originCity?: string;
    originAirport?: string;
    destination?: string;
    destinationCity?: string;
    destinationAirport?: string;
    departureTime?: string;
    arrivalTime?: string;
    durationMinutes?: number;
    stops?: number;
    cabinClass?: string;
    basePrice?: number;
    taxAmount?: number;
    currency?: string;
    refundable?: boolean;
    baggageAllowance?: string;
    availableSeats?: number;
    active?: boolean;
  },
  createdBy: string,
): Record<string, unknown> {
  const basePrice = clampBoundedNumber(input.basePrice, 0, 1000000, 50);
  const taxAmount =
    input.taxAmount !== undefined
      ? clampBoundedNumber(input.taxAmount, 0, 1000000, 0)
      : clampBoundedNumber(Math.round(basePrice * 0.25 * 100) / 100, 0, 1000000, 0);
  const rawCurrency = clampFieldStr(input.currency, 8).toUpperCase();
  const origin = ensureMinStr(input.origin, 3, 4, 'DAC').toUpperCase();
  const destination = ensureMinStr(input.destination, 3, 4, 'CXB').toUpperCase();

  return {
    id: sanitizeFirestoreDocId(id, 'flt', 128),
    flightScope: VALID_FLIGHT_SCOPES.has(String(input.flightScope)) ? String(input.flightScope) : 'domestic',
    airline: ensureMinStr(input.airline, 2, 80, 'MTI Airways'),
    airlineCode: ensureMinStr(input.airlineCode, 2, 4, 'MT').toUpperCase(),
    flightNumber: ensureMinStr(input.flightNumber, 2, 20, 'MT101').toUpperCase(),
    aircraft: clampFieldStr(input.aircraft, 60),
    origin,
    originCity: clampFieldStr(input.originCity, 80),
    originAirport: clampFieldStr(input.originAirport, 140),
    destination,
    destinationCity: clampFieldStr(input.destinationCity, 80),
    destinationAirport: clampFieldStr(input.destinationAirport, 140),
    departureTime: ensureMinStr(input.departureTime, 1, 40, '09:00'),
    arrivalTime: ensureMinStr(input.arrivalTime, 1, 40, '10:05'),
    durationMinutes: clampBoundedInt(input.durationMinutes, 20, 2400, 65),
    stops: clampBoundedInt(input.stops, 0, 5, 0),
    cabinClass: VALID_CABIN_CLASSES.has(String(input.cabinClass)) ? String(input.cabinClass) : 'ECO',
    basePrice,
    taxAmount,
    currency: rawCurrency.length >= 3 ? rawCurrency : 'USD',
    refundable: Boolean(input.refundable),
    baggageAllowance: clampFieldStr(input.baggageAllowance, 80),
    availableSeats: clampBoundedInt(input.availableSeats, 0, 600, 30),
    active: input.active !== false,
    createdBy: sanitizeFirestoreDocId(createdBy, 'admin', 128),
  };
}

export function sanitizeVisaCountryPayload(
  id: string,
  input: {
    countryCode?: string;
    countryName?: string;
    visaType?: string;
    processingTime?: string;
    processingFee?: number;
    currency?: string;
    requirementsSummary?: string;
    importantNotes?: string;
    active?: boolean;
  },
  updatedBy: string,
): Record<string, unknown> {
  const rawCurrency = clampFieldStr(input.currency, 8).toUpperCase();
  return {
    id: sanitizeFirestoreDocId(id, 'visa', 64),
    countryCode: ensureMinStr(input.countryCode, 2, 8, 'BD').toUpperCase(),
    countryName: ensureMinStr(input.countryName, 2, 80, 'International'),
    visaType: ensureMinStr(input.visaType, 2, 60, 'Tourist Visa'),
    processingTime: ensureMinStr(input.processingTime, 2, 80, '5-7 Working Days'),
    processingFee: clampBoundedNumber(input.processingFee, 0, 1000000, 0),
    currency: rawCurrency.length >= 3 ? rawCurrency : 'USD',
    requirementsSummary: clampFieldStr(input.requirementsSummary, 2000),
    importantNotes: clampFieldStr(input.importantNotes, 1000),
    active: input.active !== false,
    updatedBy: sanitizeFirestoreDocId(updatedBy, 'admin', 128),
  };
}

export function sanitizeGlobalSettingsPayload(
  settings: BusinessSettings,
  updatedBy: string,
): {
  corePayload: Record<string, unknown>;
  flightEngineCfg: Record<string, unknown>;
  paymentGatewaysCfg: { manualPaymentGateways: ManualPaymentGateway[] };
} {
  const rawCurrency = clampFieldStr(settings.defaultCurrency, 8).toUpperCase();
  const flightEngineCfg = {
    enableMultiCityFlights: settings.enableMultiCityFlights !== false,
    multiCityMaxLegs: clampBoundedInt(settings.multiCityMaxLegs ?? 4, 2, 4, 4),
    enableGdsClassMatrix: settings.enableGdsClassMatrix !== false,
    gdsDefaultSortOrder: settings.gdsDefaultSortOrder === 'cabin_order' ? 'cabin_order' : 'lowest_first',
  };
  const paymentGatewaysCfg = {
    manualPaymentGateways: getEffectiveManualPaymentGateways(settings),
  };
  const corePayload: Record<string, unknown> = {
    id: 'global',
    companyName: ensureMinStr(settings.companyName, 2, 100, DEFAULT_BUSINESS_SETTINGS.companyName),
    brandShortName: clampFieldStr(settings.brandShortName ?? 'MTI', 24) || 'MTI',
    supportEmail: ensureMinStr(settings.supportEmail, 3, 200, DEFAULT_BUSINESS_SETTINGS.supportEmail),
    supportPhone: clampFieldStr(settings.supportPhone ?? DEFAULT_BUSINESS_SETTINGS.supportPhone, 40),
    whatsappNumber: clampFieldStr(settings.whatsappNumber ?? DEFAULT_BUSINESS_SETTINGS.whatsappNumber, 40),
    bankAccountInfo: clampFieldStr(settings.bankAccountInfo ?? DEFAULT_BUSINESS_SETTINGS.bankAccountInfo, 400),
    officeAddress1: clampFieldStr(settings.officeAddress1 ?? DEFAULT_BUSINESS_SETTINGS.officeAddress1, 240),
    officeAddress2: clampFieldStr(settings.officeAddress2 ?? DEFAULT_BUSINESS_SETTINGS.officeAddress2, 240),
    officeAddress3: clampFieldStr(settings.officeAddress3 ?? DEFAULT_BUSINESS_SETTINGS.officeAddress3, 240),
    heroHeadline: clampFieldStr(settings.heroHeadline ?? DEFAULT_BUSINESS_SETTINGS.heroHeadline, 160),
    heroSubtitle: clampFieldStr(settings.heroSubtitle ?? DEFAULT_BUSINESS_SETTINGS.heroSubtitle, 300),
    storyTag: clampFieldStr(settings.storyTag ?? DEFAULT_BUSINESS_SETTINGS.storyTag, 60),
    storyTitle: clampFieldStr(settings.storyTitle ?? DEFAULT_BUSINESS_SETTINGS.storyTitle, 120),
    storySubtitle: clampFieldStr(settings.storySubtitle ?? DEFAULT_BUSINESS_SETTINGS.storySubtitle, 300),
    enableFlights: settings.enableFlights !== false,
    enableHotels: settings.enableHotels !== false,
    enableTours: settings.enableTours !== false,
    enableVisa: settings.enableVisa !== false,
    enableGiftCards: settings.enableGiftCards !== false,
    enabledPaymentMethods: Array.isArray(settings.enabledPaymentMethods)
      ? settings.enabledPaymentMethods.map((item) => clampFieldStr(item, 32)).filter(Boolean).slice(0, 20)
      : DEFAULT_BUSINESS_SETTINGS.enabledPaymentMethods,
    enabledCardNetworks: Array.isArray(settings.enabledCardNetworks)
      ? settings.enabledCardNetworks.map((item) => clampFieldStr(item, 32)).filter(Boolean).slice(0, 12)
      : DEFAULT_BUSINESS_SETTINGS.enabledCardNetworks,
    paymentGatewayNote: clampFieldStr(
      settings.paymentGatewayNote ?? DEFAULT_BUSINESS_SETTINGS.paymentGatewayNote,
      400,
    ),
    defaultCurrency: rawCurrency.length >= 3 ? rawCurrency : 'BDT',
    exchangeRateBdt: clampBoundedNumber(settings.exchangeRateBdt, 1, 1000, DEFAULT_BUSINESS_SETTINGS.exchangeRateBdt ?? 120),
    flightMarkupPercent: clampBoundedNumber(
      settings.flightMarkupPercent,
      0,
      100,
      DEFAULT_BUSINESS_SETTINGS.flightMarkupPercent,
    ),
    hotelMarkupPercent: clampBoundedNumber(
      settings.hotelMarkupPercent,
      0,
      100,
      DEFAULT_BUSINESS_SETTINGS.hotelMarkupPercent,
    ),
    serviceFeeFlat: clampBoundedNumber(settings.serviceFeeFlat, 0, 5000, DEFAULT_BUSINESS_SETTINGS.serviceFeeFlat),
    taxPercent: clampBoundedNumber(settings.taxPercent, 0, 50, DEFAULT_BUSINESS_SETTINGS.taxPercent),
    enableAgentProgram: settings.enableAgentProgram !== false,
    agentDiscountPercent: clampBoundedNumber(
      settings.agentDiscountPercent,
      0,
      50,
      DEFAULT_BUSINESS_SETTINGS.agentDiscountPercent ?? 6,
    ),
    announcementBanner: clampFieldStr(settings.announcementBanner ?? '', 240),
    maintenanceMode: Boolean(settings.maintenanceMode),
    allowNewRegistrations: Boolean(settings.allowNewRegistrations),
    apiRoutingMode:
      settings.apiRoutingMode === 'quota_balanced' || settings.apiRoutingMode === 'round_robin'
        ? settings.apiRoutingMode
        : 'priority_cascade',
    apiAutoFailover: settings.apiAutoFailover !== false,
    apiPreferProvider:
      settings.apiPreferProvider === 'apihiver' || settings.apiPreferProvider === 'duffel'
        ? settings.apiPreferProvider
        : (settings.apiPreferProvider as string) === 'priceline'
          ? 'duffel'
          : 'auto',
    apiSlotOverrides: Array.isArray(settings.apiSlotOverrides)
      ? settings.apiSlotOverrides
          .map((item) => clampFieldStr(item, 40))
          .filter((item) => /^[a-z0-9_]{3,24}:\d{1,2}:(on|off)$/.test(item))
          .slice(0, 16)
      : [],
    updatedBy: sanitizeFirestoreDocId(updatedBy, 'admin', 128),
  };
  return { corePayload, flightEngineCfg, paymentGatewaysCfg };
}

export function sanitizeWalletAmount(value: unknown, min = 0, max = 10000000): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return min;
  const bounded = Math.max(min, Math.min(max, num));
  return roundMoney(bounded);
}

export function computeNetRefundUsd(
  booking: Pick<Booking, 'totalAmount' | 'ticketServiceFee'>,
  overrideServiceFee?: number,
): number {
  const gross = Math.max(0, Number(booking.totalAmount) || 0);
  const fee = Math.max(0, Number(overrideServiceFee ?? booking.ticketServiceFee ?? 0) || 0);
  return roundMoney(Math.max(0, gross - fee));
}

export function formatWalletTxTypeLabel(type: WalletTransactionType): string {
  switch (type) {
    case 'deposit':
      return 'Advance Deposit';
    case 'booking_payment':
      return 'Ticket / Booking Payment';
    case 'refund_credit':
      return 'Ticket Refund Credit';
    case 'admin_adjustment':
      return 'Desk Adjustment';
    default:
      return 'Wallet Entry';
  }
}

export function sanitizeWalletTransactionPayload(input: {
  id: string;
  userId: string;
  userEmail: string;
  userName?: string;
  type: WalletTransactionType;
  status?: 'pending' | 'completed' | 'rejected';
  amount: number;
  displayCurrency?: string;
  displayAmount?: number;
  balanceBefore: number;
  balanceAfter: number;
  paymentMethod?: string;
  paymentRef?: string;
  paymentTrxId?: string;
  paymentSlipDataUrl?: string;
  paymentSlipName?: string;
  reviewedByUid?: string;
  reviewedByEmail?: string;
  reviewedAt?: string;
  reviewNote?: string;
  bookingId?: string;
  bookingRef?: string;
  note?: string;
  actorUid?: string;
  actorEmail?: string;
}): Record<string, unknown> {
  const amount = Math.max(0.01, sanitizeWalletAmount(input.amount, 0.01, 10000000));
  const balanceBefore = sanitizeWalletAmount(input.balanceBefore, 0, 100000000);
  const balanceAfter = sanitizeWalletAmount(input.balanceAfter, 0, 100000000);
  const safeEmail = clampFieldStr(input.userEmail, 200).toLowerCase();
  const safeSlip = sanitizePaymentSlipDataUrl(input.paymentSlipDataUrl);

  return {
    id: sanitizeFirestoreDocId(input.id, 'wtx', 128),
    userId: sanitizeFirestoreDocId(input.userId, 'usr', 128),
    userEmail: safeEmail.length >= 3 ? safeEmail : 'traveler@malihatravels.com',
    userName: clampFieldStr(input.userName, 100),
    type: input.type,
    status: input.status ?? 'completed',
    amount,
    currency: 'USD',
    ...(input.displayCurrency ? { displayCurrency: clampFieldStr(input.displayCurrency, 8).toUpperCase() } : {}),
    ...(typeof input.displayAmount === 'number' && Number.isFinite(input.displayAmount)
      ? { displayAmount: sanitizeWalletAmount(input.displayAmount, 0, 1000000000) }
      : {}),
    balanceBefore,
    balanceAfter,
    ...(input.paymentMethod ? { paymentMethod: clampFieldStr(input.paymentMethod, 120) } : {}),
    ...(input.paymentRef ? { paymentRef: clampFieldStr(input.paymentRef, 120) } : {}),
    ...(input.paymentTrxId ? { paymentTrxId: clampFieldStr(input.paymentTrxId, 120) } : {}),
    ...(safeSlip ? { paymentSlipDataUrl: safeSlip } : {}),
    ...(input.paymentSlipName ? { paymentSlipName: clampFieldStr(input.paymentSlipName, 120) } : {}),
    ...(input.reviewedByUid ? { reviewedByUid: sanitizeFirestoreDocId(input.reviewedByUid, 'usr', 128) } : {}),
    ...(input.reviewedByEmail ? { reviewedByEmail: clampFieldStr(input.reviewedByEmail, 200) } : {}),
    ...(input.reviewedAt ? { reviewedAt: clampFieldStr(input.reviewedAt, 40) } : {}),
    ...(input.reviewNote ? { reviewNote: clampFieldStr(input.reviewNote, 300) } : {}),
    ...(input.bookingId ? { bookingId: sanitizeFirestoreDocId(input.bookingId, 'bk', 128) } : {}),
    ...(input.bookingRef ? { bookingRef: clampFieldStr(input.bookingRef, 32) } : {}),
    ...(input.note ? { note: clampFieldStr(input.note, 300) } : {}),
    ...(input.actorUid ? { actorUid: sanitizeFirestoreDocId(input.actorUid, 'usr', 128) } : {}),
    ...(input.actorEmail ? { actorEmail: clampFieldStr(input.actorEmail, 200) } : {}),
  };
}

const SYNTHETIC_DESK_OR_GUEST_IDS = new Set([
  '',
  'guest',
  'admin_manual',
  'manager_desk',
  'staff_desk',
]);

export function isSyntheticGuestOrDeskUserId(uid?: string | null): boolean {
  const clean = (uid ?? '').trim().toLowerCase();
  return SYNTHETIC_DESK_OR_GUEST_IDS.has(clean);
}

export function doesBookingBelongToAccount(
  booking: Pick<Booking, 'userId'> | null | undefined,
  accountUid?: string | null,
): boolean {
  if (!booking) return false;
  const targetUid = (accountUid ?? '').trim();
  if (!targetUid || isSyntheticGuestOrDeskUserId(targetUid)) return false;
  const bookingUid = (booking.userId ?? '').trim();
  if (!bookingUid || isSyntheticGuestOrDeskUserId(bookingUid)) return false;
  return bookingUid === targetUid;
}

export function filterBookingsForAccount(
  bookings: Booking[],
  accountUid?: string | null,
): Booking[] {
  const targetUid = (accountUid ?? '').trim();
  if (!targetUid || isSyntheticGuestOrDeskUserId(targetUid)) return [];
  return bookings.filter((b) => doesBookingBelongToAccount(b, targetUid));
}

export function filterWalletTransactionsForAccount(
  txs: WalletTransaction[],
  accountUid?: string | null,
): WalletTransaction[] {
  const targetUid = (accountUid ?? '').trim();
  if (!targetUid || isSyntheticGuestOrDeskUserId(targetUid)) return [];
  return txs.filter((t) => {
    const txUid = (t.userId ?? '').trim();
    return Boolean(txUid) && !isSyntheticGuestOrDeskUserId(txUid) && txUid === targetUid;
  });
}

export interface AccountAttribution {
  accountUid: string;
  shortAccountUid: string;
  accountName: string;
  accountEmail: string;
  accountRole: UserRole | 'guest';
  roleLabel: string;
  isRegisteredAccount: boolean;
  isDeskCreated: boolean;
  agencyName: string;
}

export function resolveAccountAttribution(
  userId: string | undefined,
  usersByUid: ReadonlyMap<string, UserProfile> | Record<string, UserProfile> | undefined,
  fallbackName?: string,
  fallbackEmail?: string,
): AccountAttribution {
  const rawUid = (userId ?? '').trim();
  const isSynthetic = isSyntheticGuestOrDeskUserId(rawUid);
  const matchedUser =
    !isSynthetic && rawUid && usersByUid
      ? typeof (usersByUid as ReadonlyMap<string, UserProfile>).get === 'function'
        ? (usersByUid as ReadonlyMap<string, UserProfile>).get(rawUid)
        : (usersByUid as Record<string, UserProfile>)[rawUid]
      : undefined;

  const accountUid = rawUid || 'unassigned';
  const shortAccountUid =
    accountUid.length > 14
      ? `${accountUid.slice(0, 6)}…${accountUid.slice(-4)}`
      : accountUid;

  const accountRole: UserRole | 'guest' =
    matchedUser?.role ?? (isSynthetic ? 'guest' : 'customer');

  const roleLabelMap: Record<UserRole | 'guest', string> = {
    admin: 'Super Admin',
    manager: 'Manager',
    staff: 'Staff Desk',
    agent: 'Partner Agent',
    customer: 'Customer',
    guest: 'Guest / Desk',
  };

  const accountName =
    (matchedUser?.displayName ?? '').trim() ||
    (matchedUser?.agencyName ?? '').trim() ||
    (fallbackName ?? '').trim() ||
    'Traveler Account';

  const accountEmail =
    (matchedUser?.email ?? '').trim() || (fallbackEmail ?? '').trim();

  const isDeskCreated =
    isSynthetic ||
    accountRole === 'admin' ||
    accountRole === 'manager' ||
    accountRole === 'staff';

  return {
    accountUid,
    shortAccountUid,
    accountName,
    accountEmail,
    accountRole,
    roleLabel: roleLabelMap[accountRole] ?? 'Customer',
    isRegisteredAccount: Boolean(matchedUser),
    isDeskCreated,
    agencyName: (matchedUser?.agencyName ?? '').trim(),
  };
}

export type CanonicalCabinCode = 'ECO' | 'PEC' | 'BUS' | 'FST';

export const CABIN_CLASS_DISPLAY_META: Record<
  CanonicalCabinCode,
  { code: CanonicalCabinCode; label: string; shortLabel: string; badgeClass: string; duffel: string }
> = {
  ECO: {
    code: 'ECO',
    label: 'Economy Class',
    shortLabel: 'Economy',
    badgeClass: 'bg-blue-50 text-[#00026E] border-blue-200',
    duffel: 'economy',
  },
  PEC: {
    code: 'PEC',
    label: 'Premium Economy',
    shortLabel: 'Prem. Economy',
    badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-200',
    duffel: 'premium_economy',
  },
  BUS: {
    code: 'BUS',
    label: 'Business Class',
    shortLabel: 'Business',
    badgeClass: 'bg-amber-50 text-amber-900 border-amber-300',
    duffel: 'business',
  },
  FST: {
    code: 'FST',
    label: 'First Class',
    shortLabel: 'First',
    badgeClass: 'bg-purple-50 text-purple-900 border-purple-300',
    duffel: 'first',
  },
};

export function normalizeCabinCode(raw?: string | null): CanonicalCabinCode {
  const clean = String(raw ?? '').trim().toUpperCase();
  if (clean === 'PEC' || clean === 'PREMIUM_ECONOMY' || clean === 'PREMIUM ECONOMY' || clean === 'W') {
    return 'PEC';
  }
  if (clean === 'BUS' || clean === 'BUSINESS' || clean === 'BUSINESS CLASS' || clean === 'J' || clean === 'C' || clean === 'D') {
    return 'BUS';
  }
  if (clean === 'FST' || clean === 'FIRST' || clean === 'FIRST CLASS' || clean === 'F' || clean === 'A') {
    return 'FST';
  }
  return 'ECO';
}

export function flightMatchesCabinClass(
  flight: Pick<FlightResult, 'cabinClass'>,
  requestedCabin?: string | null,
): boolean {
  if (!requestedCabin) return true;
  return normalizeCabinCode(flight.cabinClass) === normalizeCabinCode(requestedCabin);
}

export function isDuffelAirwaysCarrier(
  code?: string | null,
  name?: string | null,
): boolean {
  const cleanCode = String(code ?? '').trim().toUpperCase();
  const cleanName = String(name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (cleanCode === 'ZZ') return true;
  if (
    cleanName &&
    (cleanName.includes('duffel airway') || cleanName === 'duffel air' || cleanName === 'duffel')
  ) {
    return true;
  }
  return false;
}

export function isDuffelAirwaysFlight(
  flight: Pick<
    FlightResult,
    'airline' | 'airlineCode' | 'flightNumber' | 'segments' | 'returnLeg' | 'multiLegs'
  >,
): boolean {
  if (isDuffelAirwaysCarrier(flight.airlineCode, flight.airline)) return true;
  const fn = String(flight.flightNumber ?? '').trim().toUpperCase();
  if (/^ZZ[\s-]?\d/.test(fn)) return true;
  if (
    flight.segments?.some(
      (s) =>
        isDuffelAirwaysCarrier(s.airlineCode, s.airline) ||
        isDuffelAirwaysCarrier(s.operatingCarrierCode, s.operatingCarrierName) ||
        /^ZZ[\s-]?\d/.test(String(s.flightNumber ?? '').trim().toUpperCase()),
    )
  ) {
    return true;
  }
  if (flight.returnLeg) {
    if (isDuffelAirwaysCarrier(flight.returnLeg.airlineCode, flight.returnLeg.airline)) return true;
    if (/^ZZ[\s-]?\d/.test(String(flight.returnLeg.flightNumber ?? '').trim().toUpperCase())) return true;
    if (
      flight.returnLeg.segments?.some(
        (s) =>
          isDuffelAirwaysCarrier(s.airlineCode, s.airline) ||
          isDuffelAirwaysCarrier(s.operatingCarrierCode, s.operatingCarrierName) ||
          /^ZZ[\s-]?\d/.test(String(s.flightNumber ?? '').trim().toUpperCase()),
      )
    ) {
      return true;
    }
  }
  if (flight.multiLegs) {
    for (const leg of flight.multiLegs) {
      if (isDuffelAirwaysCarrier(leg.airlineCode, leg.airline)) return true;
      if (/^ZZ[\s-]?\d/.test(String(leg.flightNumber ?? '').trim().toUpperCase())) return true;
      if (
        leg.segments?.some(
          (s) =>
            isDuffelAirwaysCarrier(s.airlineCode, s.airline) ||
            isDuffelAirwaysCarrier(s.operatingCarrierCode, s.operatingCarrierName) ||
            /^ZZ[\s-]?\d/.test(String(s.flightNumber ?? '').trim().toUpperCase()),
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

export function excludeDuffelAirwaysFlights<
  T extends Pick<
    FlightResult,
    'airline' | 'airlineCode' | 'flightNumber' | 'segments' | 'returnLeg' | 'multiLegs'
  >,
>(flights: readonly T[]): T[] {
  return flights.filter((f) => !isDuffelAirwaysFlight(f));
}

export function getGdsClassesForCabin(
  flight: Pick<FlightResult, 'gdsClasses' | 'cabinClass'>,
  requestedCabin?: string | null,
): GdsBookingClassAvailability[] {
  const all = flight.gdsClasses ?? [];
  if (all.length === 0) return [];
  const target = normalizeCabinCode(requestedCabin ?? flight.cabinClass);
  const exact = all.filter((g) => normalizeCabinCode(g.cabinCode) === target);
  return exact.length > 0 ? exact : all;
}

export function getFlightPriceForCabinAndChannel(
  flight: FlightResult,
  requestedCabin?: string | null,
  preferredChannelKey?: GdsChannelKey,
): number {
  const targetCabin = normalizeCabinCode(requestedCabin ?? flight.cabinClass);
  const matchingTiers = (flight.fareOptions ?? []).filter(
    (t) => !t.cabinCode || normalizeCabinCode(t.cabinCode) === targetCabin,
  );
  const tierPrices = matchingTiers
    .map((t) => t.totalPrice)
    .filter((p) => Number.isFinite(p) && p > 0);
  const lowestTier = tierPrices.length > 0 ? Math.min(...tierPrices) : undefined;

  if (flight.duffelOfferId) {
    if (lowestTier !== undefined) return lowestTier;
    return Number.isFinite(flight.basePrice) ? flight.basePrice : 0;
  }

  const matchingGds = getGdsClassesForCabin(flight, targetCabin);
  const availGds = matchingGds.filter((g) => g.seatsAvailable > 0);
  const gdsPool = availGds.length > 0 ? availGds : matchingGds;
  const gdsPrices = gdsPool
    .map((g) => g.totalPrice)
    .filter((p) => Number.isFinite(p) && p > 0);
  const lowestGdsPrice = gdsPrices.length > 0 ? Math.min(...gdsPrices) : undefined;

  const baseForChannel =
    lowestGdsPrice !== undefined
      ? lowestGdsPrice
      : lowestTier !== undefined
        ? lowestTier
        : Number.isFinite(flight.basePrice)
          ? flight.basePrice
          : 0;

  if (flight.channelFares && flight.channelFares.length > 0) {
    const channelMatch = preferredChannelKey
      ? flight.channelFares.find((c) => c.channelKey === preferredChannelKey)
      : [...flight.channelFares].sort((a, b) => a.totalPrice - b.totalPrice)[0];
    if (channelMatch && Number.isFinite(channelMatch.totalPrice) && channelMatch.totalPrice > 0) {
      if (Number.isFinite(flight.basePrice) && flight.basePrice > 0) {
        const ratio = channelMatch.totalPrice / flight.basePrice;
        return Math.max(1, roundMoney(baseForChannel * ratio));
      }
      return roundMoney(channelMatch.totalPrice);
    }
  }

  return roundMoney(Math.max(0, baseForChannel));
}

export function sortFlightsByMode(
  flights: FlightResult[],
  mode: 'cheapest' | 'fastest',
  requestedCabin?: string | null,
  preferredChannelKey?: GdsChannelKey,
  prioritizeHomeCarriers = false,
): FlightResult[] {
  const priceMap = new Map<string, number>();
  for (const f of flights) {
    priceMap.set(f.id, getFlightPriceForCabinAndChannel(f, requestedCabin, preferredChannelKey));
  }
  const priorityRank = (f: FlightResult): number => {
    if (f.carrierPriority === 'home') return 0;
    if (f.carrierPriority === 'nearby') return 1;
    return 2;
  };
  return [...flights].sort((a, b) => {
    const priceA = priceMap.get(a.id) ?? a.basePrice;
    const priceB = priceMap.get(b.id) ?? b.basePrice;
    const durA = Number.isFinite(a.durationMinutes) && a.durationMinutes > 0 ? a.durationMinutes : 99999;
    const durB = Number.isFinite(b.durationMinutes) && b.durationMinutes > 0 ? b.durationMinutes : 99999;
    if (mode === 'fastest') {
      if (durA !== durB) return durA - durB;
      if ((a.stops ?? 0) !== (b.stops ?? 0)) return (a.stops ?? 0) - (b.stops ?? 0);
      if (priceA !== priceB) return priceA - priceB;
      return String(a.departureTime).localeCompare(String(b.departureTime));
    }
    if (prioritizeHomeCarriers) {
      const prA = priorityRank(a);
      const prB = priorityRank(b);
      if (prA !== prB) return prA - prB;
      const directA = (a.stops ?? 0) === 0 ? 0 : 1;
      const directB = (b.stops ?? 0) === 0 ? 0 : 1;
      if (directA !== directB) return directA - directB;
    }
    if (priceA !== priceB) return priceA - priceB;
    if (durA !== durB) return durA - durB;
    if ((a.stops ?? 0) !== (b.stops ?? 0)) return (a.stops ?? 0) - (b.stops ?? 0);
    return String(a.departureTime).localeCompare(String(b.departureTime));
  });
}

export interface FlexibleDateOption {
  iso: string;
  dayNum: string;
  monthShort: string;
  weekdayShort: string;
  label: string;
  price: number;
  isSelected: boolean;
  isCheapest: boolean;
  priceRatio: number;
  tier: 'low' | 'mid' | 'high';
  diffFromSelected: number;
}

export function buildExploreDateOffsets(daysAfter = 30, daysBefore = 3): number[] {
  const safeBefore = Math.max(0, Math.min(14, Math.floor(Number(daysBefore) || 0)));
  const safeAfter = Math.max(7, Math.min(90, Math.floor(Number(daysAfter) || 30)));
  const offsets: number[] = [];
  for (let i = -safeBefore; i <= safeAfter; i++) {
    offsets.push(i);
  }
  return offsets;
}

export function buildFlexibleDateStrip(
  departureDate: string,
  baseLowestFare: number,
  cabinClass?: string | null,
  offsets: readonly number[] = [-2, -1, 0, 1, 2, 3, 4],
): FlexibleDateOption[] {
  const safeBaseFare = Number.isFinite(baseLowestFare) && baseLowestFare > 0 ? baseLowestFare : 41;
  const parsed = Date.parse(`${departureDate}T00:00:00Z`);
  const baseMs = Number.isNaN(parsed) ? Date.now() : parsed;
  const cabinCode = normalizeCabinCode(cabinClass);
  const cabinSeed = cabinCode === 'FST' ? 17 : cabinCode === 'BUS' ? 11 : cabinCode === 'PEC' ? 5 : 2;

  const rawItems = offsets.map((offset) => {
    const d = new Date(baseMs + offset * 86400000);
    const iso = d.toISOString().slice(0, 10);
    const dayNum = d.toLocaleDateString('en-US', { day: '2-digit', timeZone: 'UTC' });
    const monthShort = d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
    const weekdayShort = d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
    const label = `${dayNum} ${monthShort}`;
    const dow = d.getUTCDay();
    const isWeekend = dow === 5 || dow === 6;

    let price = safeBaseFare;
    if (offset !== 0) {
      let hash = cabinSeed;
      for (let i = 0; i < iso.length; i++) {
        hash = (hash * 31 + iso.charCodeAt(i)) % 997;
      }
      const wave = ((hash % 23) - 8) / 100;
      const weekendBump = isWeekend ? 0.05 : 0;
      const factor = Math.max(0.88, Math.min(1.24, 1 + wave + weekendBump));
      price = Math.round(safeBaseFare * factor * 100) / 100;
    }

    return {
      iso,
      dayNum,
      monthShort,
      weekdayShort,
      label,
      price,
      isSelected: offset === 0,
    };
  });

  const minPrice = Math.min(...rawItems.map((i) => i.price));
  const maxPrice = Math.max(...rawItems.map((i) => i.price));
  const span = Math.max(0.01, maxPrice - minPrice);

  return rawItems.map((item) => {
    const norm = maxPrice === minPrice ? 0.35 : (item.price - minPrice) / span;
    const isCheapest = Math.abs(item.price - minPrice) < 0.01;
    const tier: 'low' | 'mid' | 'high' = isCheapest || norm <= 0.33 ? 'low' : norm <= 0.68 ? 'mid' : 'high';
    return {
      ...item,
      isCheapest,
      priceRatio: Math.round((0.28 + norm * 0.72) * 100) / 100,
      tier,
      diffFromSelected: Math.round((item.price - safeBaseFare) * 100) / 100,
    };
  });
}







