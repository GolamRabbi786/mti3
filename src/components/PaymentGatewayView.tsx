import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  Eye,
  EyeOff,
  FileText,
  Landmark,
  Lock,
  Plus,
  Printer,
  Receipt,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  Wallet,
  Wifi,
  XCircle,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  calculatePromoDiscount,
  extractManualGatewayId,
  getVisibleManualPaymentGateways,
  isManualGatewayMethodId,
  isMerchantPromptBlocked,
  isMfsPaymentMethodId,
  isSyntheticGuestOrDeskUserId,
  makeManualGatewayMethodId,
  MANUAL_PAYMENT_GATEWAY_THEMES,
  requiresPaymentSlipForMethod,
} from '../lib/businessLogic.ts';
import { downloadETicketPdf } from '../lib/eticketPdf.ts';
import { triggerSmartPrint } from '../lib/pdfDelivery.ts';
import { readAndCompressPaymentSlip } from '../lib/paymentSlipUpload.ts';
import { downloadDepositReceiptPdf, downloadPaymentReceiptPdf } from '../lib/receiptPdf.ts';
import { getActiveClientUser } from '../lib/serverAuthSession.ts';
import {
  createBookingDoc,
  payBookingWithMainBalance,
  submitAdvanceDeposit,
  submitBookingPaymentCustomer,
} from '../lib/firestoreService.ts';
import { upsertLocalBooking } from '../lib/localBookings.ts';
import type { Booking, ManualPaymentGateway } from '../lib/types.ts';
import { AnimatedSelectField, FieldDatePicker } from './AnimatedFormControls.tsx';
import { InlineSpinner } from './BrandEmblems.tsx';
import { PaymentLogo, type PaymentBrandId } from './PaymentLogos.tsx';
import { PaymentReceiptModal, PaymentReceiptSlipBody } from './PaymentReceiptModal.tsx';
import { PaymentSlipViewerModal, type PaymentSlipModalData } from './PaymentSlipViewerModal.tsx';

interface PaymentGatewayViewProps {
  /** 'booking' settles a booking/draft; 'deposit' loads funds into Main Balance */
  mode?: 'booking' | 'deposit';
  initialDepositAmountUsd?: number;
  /** Either an already-created Booking or a draft Booking ready to persist on payment submit */
  booking?: Booking;
  draftBooking?: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>;
  onCancel: () => void;
  onRequireAuth?: () => void;
  onSwitchToDeposit?: (suggestedUsd?: number) => void;
  onDepositDone?: (result: { txId: string; amountUsd: number; balanceAfter: number }) => void;
  onDone: (finalBooking: Booking) => void;
}

export const PAYMENT_METHODS: ReadonlyArray<{
  id: string;
  brandId: PaymentBrandId;
  label: string;
  sub: string;
  badge: string;
}> = [
  { id: 'wallet', brandId: 'wallet', label: 'Main Balance (Advance Deposit)', sub: 'Pay & issue immediately from wallet', badge: 'Balance' },
  { id: 'card', brandId: 'card', label: 'Credit / Debit Card', sub: 'VISA, Mastercard, AMEX, Nexus & Any Card', badge: 'Instant' },
  { id: 'bkash', brandId: 'bkash', label: 'bKash', sub: 'Instant MFS Wallet', badge: 'Popular' },
  { id: 'nagad', brandId: 'nagad', label: 'Nagad', sub: 'Instant MFS Wallet', badge: 'Instant' },
  { id: 'upay', brandId: 'upay', label: 'upay', sub: 'UCB Mobile Banking', badge: 'MFS' },
  { id: 'rocket', brandId: 'rocket', label: 'Rocket', sub: 'DBBL Mobile Banking', badge: 'MFS' },
  { id: 'tap', brandId: 'tap', label: 'Tap', sub: 'Trust Axiata Pay', badge: 'MFS' },
  { id: 'npsb', brandId: 'npsb', label: 'Bank Transfer (NPSB/RTGS)', sub: 'BRAC Bank · Eastern Bank', badge: 'Bank' },
  { id: 'netbanking', brandId: 'netbanking', label: 'Net Banking', sub: 'BRAC Astha, EBL Skybanking', badge: 'Online' },
  { id: 'emi', brandId: 'emi', label: 'EMI on Credit Card', sub: 'SSLCommerz 0% EMI up to 36m', badge: '0% EMI' },
];

export type CardNetwork = 'visa' | 'mastercard' | 'amex' | 'nexus' | 'other';

export const CARD_NETWORK_OPTIONS: ReadonlyArray<{
  id: CardNetwork;
  label: string;
  short: string;
  sub: string;
  gradient: string;
  placeholder: string;
  cvvDigits: number;
  luhnRequired: boolean;
}> = [
  {
    id: 'visa',
    label: 'VISA',
    short: 'VISA',
    sub: 'Global Debit / Credit',
    gradient: 'from-[#00026E] via-[#0B2A8F] to-[#1D4ED8]',
    placeholder: '4111 1111 1111 1111',
    cvvDigits: 3,
    luhnRequired: true,
  },
  {
    id: 'mastercard',
    label: 'Mastercard',
    short: 'MC',
    sub: 'World / Titanium',
    gradient: 'from-[#111827] via-[#7C1D26] to-[#B45309]',
    placeholder: '5412 7512 3412 3456',
    cvvDigits: 3,
    luhnRequired: true,
  },
  {
    id: 'amex',
    label: 'American Express',
    short: 'AMEX',
    sub: '15-Digit · 4-Digit CID',
    gradient: 'from-[#0F3D3E] via-[#0F766E] to-[#115E59]',
    placeholder: '3782 822463 10005',
    cvvDigits: 4,
    luhnRequired: true,
  },
  {
    id: 'nexus',
    label: 'DBBL Nexus',
    short: 'Nexus',
    sub: 'NexusPay / Local ATM',
    gradient: 'from-[#3B0764] via-[#6B21A8] to-[#00026E]',
    placeholder: '7018 0100 2233 4455',
    cvvDigits: 3,
    luhnRequired: false,
  },
  {
    id: 'other',
    label: 'Other Bank Card',
    short: 'ANY',
    sub: 'UnionPay, JCB, Discover, Local Bank',
    gradient: 'from-[#0F172A] via-[#1E293B] to-[#00026E]',
    placeholder: '6221 2600 0000 0000',
    cvvDigits: 3,
    luhnRequired: false,
  },
];

const OTHER_CARD_PRESETS = ['UnionPay', 'JCB', 'Discover', 'Diners Club', 'City Bank', 'Islami Bank', 'EBL Card'];

const MFS_THEMES: Record<
  string,
  { accent: string; softBg: string; border: string; merchantCode: string }
> = {
  bkash: {
    accent: '#E2136E',
    softBg: 'bg-pink-50/80',
    border: 'border-pink-200',
    merchantCode: '01711-000842',
  },
  nagad: {
    accent: '#F7941D',
    softBg: 'bg-orange-50/80',
    border: 'border-orange-200',
    merchantCode: '01811-000842',
  },
  rocket: {
    accent: '#8C3494',
    softBg: 'bg-purple-50/80',
    border: 'border-purple-200',
    merchantCode: '01711-000842-7',
  },
  upay: {
    accent: '#0072BC',
    softBg: 'bg-sky-50/80',
    border: 'border-sky-200',
    merchantCode: '01911-000842',
  },
  tap: {
    accent: '#00A651',
    softBg: 'bg-emerald-50/80',
    border: 'border-emerald-200',
    merchantCode: '01411-000842',
  },
};

const EMI_TENURES = [
  { value: '3', label: '3 Months', tag: '0% Interest' },
  { value: '6', label: '6 Months', tag: '0% Popular' },
  { value: '12', label: '12 Months', tag: '0% EMI' },
  { value: '24', label: '24 Months', tag: 'Bank Plan' },
  { value: '36', label: '36 Months', tag: 'Extended' },
] as const;

function detectCardNetwork(digits: string): CardNetwork | null {
  if (!digits) return null;
  if (digits.startsWith('4')) return 'visa';
  if (/^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d{2}|27[01]\d|2720)/.test(digits)) return 'mastercard';
  if (/^3[47]/.test(digits)) return 'amex';
  if (/^(70|60[13])/.test(digits)) return 'nexus';
  if (/^(62|35|30|36|38|65|81)/.test(digits)) return 'other';
  if (digits.startsWith('6')) return 'nexus';
  return null;
}

function formatCardNumberDisplay(raw: string, selectedNetwork: CardNetwork): string {
  const digits = raw.replace(/\D/g, '').slice(0, 19);
  if (selectedNetwork === 'amex' || /^3[47]/.test(digits)) {
    const p1 = digits.slice(0, 4);
    const p2 = digits.slice(4, 10);
    const p3 = digits.slice(10, 15);
    return [p1, p2, p3].filter(Boolean).join(' ');
  }
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ').trim();
}

function formatCardExpiryInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length === 0) return '';
  if (digits.length <= 2) {
    const first = Number(digits[0]);
    if (digits.length === 1 && first > 1) {
      return `0${digits}/`;
    }
    return digits;
  }
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}`;
}

function isFutureCardExpiry(mmYy: string): boolean {
  const match = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(mmYy.trim());
  if (!match) return false;
  const month = Number(match[1]);
  const year = 2000 + Number(match[2]);
  const now = new Date();
  const currYear = now.getFullYear();
  const currMonth = now.getMonth() + 1;
  return year > currYear || (year === currYear && month >= currMonth);
}

function isValidLuhn(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = Number(digits[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

function getMethodBrandId(methodId: string): PaymentBrandId {
  return PAYMENT_METHODS.find((m) => m.id === methodId)?.brandId ?? 'card';
}

function todayLocalIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function PaymentGatewayView({
  mode = 'booking',
  initialDepositAmountUsd,
  booking,
  draftBooking,
  onCancel,
  onRequireAuth,
  onSwitchToDeposit,
  onDepositDone,
  onDone,
}: PaymentGatewayViewProps) {
  const {
    firebaseUser,
    userProfile,
    walletBalance,
    currency,
    formatPrice,
    refreshProfile,
    settings,
    promotions,
  } = useAuth();
  const isDepositMode = mode === 'deposit';
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [slipViewerData, setSlipViewerData] = useState<PaymentSlipModalData | null>(null);
  const target = booking ?? draftBooking;

  const isAgentViewer = userProfile?.role === 'agent';
  const visibleManualGateways = useMemo(
    () => getVisibleManualPaymentGateways(settings, { isAgent: isAgentViewer }),
    [settings, isAgentViewer],
  );
  const visibleManualBanks = useMemo(
    () => visibleManualGateways.filter((gw) => gw.type === 'bank'),
    [visibleManualGateways],
  );
  const visibleManualDirectChannels = useMemo(
    () => visibleManualGateways.filter((gw) => gw.type !== 'bank'),
    [visibleManualGateways],
  );

  const availableMethods = useMemo(() => {
    const enabled = settings.enabledPaymentMethods;
    const baseRaw =
      !enabled || enabled.length === 0
        ? PAYMENT_METHODS
        : PAYMENT_METHODS.filter((m) => m.id === 'wallet' || enabled.includes(m.id));
    const bankSummary =
      visibleManualBanks.length > 0
        ? `${visibleManualBanks.length} Bank${visibleManualBanks.length > 1 ? 's' : ''}: ${visibleManualBanks
            .slice(0, 2)
            .map((b) => b.providerName.replace(/\s*PLC$/i, ''))
            .join(' · ')}${visibleManualBanks.length > 2 ? ` +${visibleManualBanks.length - 2}` : ''}`
        : 'Add bank in Admin Panel';
    const base: Array<{
      id: string;
      brandId: PaymentBrandId | string;
      label: string;
      sub: string;
      badge: string;
      manualGateway?: ManualPaymentGateway;
    }> = baseRaw.map((m) =>
      m.id === 'npsb' ? { ...m, sub: bankSummary } : { ...m },
    );
    const customEntries = visibleManualDirectChannels.map((gw) => ({
      id: makeManualGatewayMethodId(gw.id),
      brandId: gw.logoBrand || (gw.type === 'mfs' ? 'bkash' : gw.type === 'card' ? 'card' : 'bank'),
      label: gw.label,
      sub: `${gw.providerName} · ${gw.accountNumber}`,
      badge: gw.badge || (gw.type === 'mfs' ? 'MFS' : 'Manual'),
      manualGateway: gw,
    }));
    const combined = [...base, ...customEntries];
    if (isDepositMode) {
      const nonWallet = combined.filter((m) => m.id !== 'wallet');
      return nonWallet.length > 0 ? nonWallet : PAYMENT_METHODS.filter((m) => m.id !== 'wallet');
    }
    return combined.length > 0 ? combined : PAYMENT_METHODS;
  }, [settings.enabledPaymentMethods, isDepositMode, visibleManualBanks, visibleManualDirectChannels]);

  const availableCardNetworks = useMemo(() => {
    const enabled = settings.enabledCardNetworks;
    if (!enabled || enabled.length === 0) return CARD_NETWORK_OPTIONS;
    const filtered = CARD_NETWORK_OPTIONS.filter((c) => enabled.includes(c.id));
    return filtered.length > 0 ? filtered : CARD_NETWORK_OPTIONS;
  }, [settings.enabledCardNetworks]);

  const [selectedMethod, setSelectedMethod] = useState<string>(() => (isDepositMode ? 'card' : 'card'));
  useEffect(() => {
    if (isDepositMode && selectedMethod === 'wallet') {
      setSelectedMethod(availableMethods[0]?.id || 'card');
      return;
    }
    if (!availableMethods.some((m) => m.id === selectedMethod)) {
      setSelectedMethod(availableMethods[0]?.id || 'card');
    }
  }, [availableMethods, selectedMethod, isDepositMode]);

  const exchangeRate = settings.exchangeRateBdt || 120;
  const [depositInput, setDepositInput] = useState<string>(() => {
    if (initialDepositAmountUsd && initialDepositAmountUsd > 0) {
      return currency === 'BDT'
        ? String(Math.max(100, Math.ceil(initialDepositAmountUsd * exchangeRate)))
        : String(Math.max(10, Number(initialDepositAmountUsd.toFixed(2))));
    }
    return currency === 'BDT' ? '10000' : '100';
  });

  useEffect(() => {
    if (!isDepositMode) return;
    if (initialDepositAmountUsd && initialDepositAmountUsd > 0) {
      setDepositInput(
        currency === 'BDT'
          ? String(Math.max(100, Math.ceil(initialDepositAmountUsd * exchangeRate)))
          : String(Math.max(10, Number(initialDepositAmountUsd.toFixed(2)))),
      );
    }
  }, [isDepositMode, initialDepositAmountUsd, currency, exchangeRate]);

  const depositParsedAmount = useMemo(() => {
    const num = Number(depositInput);
    return Number.isFinite(num) && num > 0 ? num : 0;
  }, [depositInput]);

  const depositAmountUsd = useMemo(() => {
    if (depositParsedAmount <= 0) return 0;
    const usd = currency === 'BDT' ? depositParsedAmount / exchangeRate : depositParsedAmount;
    return Math.round((usd + Number.EPSILON) * 100) / 100;
  }, [depositParsedAmount, currency, exchangeRate]);

  const [depositReceipt, setDepositReceipt] = useState<{
    txId: string;
    amountUsd: number;
    displayAmount: number;
    displayCurrency: string;
    balanceBefore: number;
    balanceAfter: number;
    methodLabel: string;
    paymentRef: string;
    paymentTrxId: string;
    paymentSlipDataUrl?: string;
    paymentSlipName?: string;
    pendingVerification: boolean;
    createdAtLabel: string;
  } | null>(null);

  const [selectedCardNetwork, setSelectedCardNetwork] = useState<CardNetwork>('visa');
  const [customCardBrand, setCustomCardBrand] = useState('UnionPay');
  useEffect(() => {
    if (!availableCardNetworks.some((c) => c.id === selectedCardNetwork)) {
      setSelectedCardNetwork(availableCardNetworks[0]?.id || 'visa');
    }
  }, [availableCardNetworks, selectedCardNetwork]);

  const [secondsLeft, setSecondsLeft] = useState(19 * 60 + 55);
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [showCvv, setShowCvv] = useState(false);
  const [cardHolder, setCardHolder] = useState(target?.customerName || userProfile?.displayName || '');
  const [cardOrEmiTrxId, setCardOrEmiTrxId] = useState('');

  const [walletPhone, setWalletPhone] = useState(target?.customerPhone || userProfile?.phone || '');
  const [mfsMode, setMfsMode] = useState<'prompt' | 'trxid'>('trxid');
  const [mfsTrxId, setMfsTrxId] = useState('');

  const [bankTrxRef, setBankTrxRef] = useState('');
  const [bankTransferDate, setBankTransferDate] = useState(() => todayLocalIso());
  const [selectedBankCode, setSelectedBankCode] = useState<string>(
    () => visibleManualBanks[0]?.id ?? 'gw_brac_bank',
  );
  const [manualSenderInfo, setManualSenderInfo] = useState('');
  const [manualTrxId, setManualTrxId] = useState('');
  useEffect(() => {
    if (visibleManualBanks.length > 0 && !visibleManualBanks.some((b) => b.id === selectedBankCode)) {
      setSelectedBankCode(visibleManualBanks[0].id);
    }
  }, [visibleManualBanks, selectedBankCode]);
  const [copiedKey, setCopiedKey] = useState('');
  const [emiMonths, setEmiMonths] = useState('6');

  const [paymentSlipDataUrl, setPaymentSlipDataUrl] = useState('');
  const [paymentSlipName, setPaymentSlipName] = useState('');
  const [slipUploading, setSlipUploading] = useState(false);
  const slipInputRef = useRef<HTMLInputElement | null>(null);

  const [promoInput, setPromoInput] = useState(target?.promoCode || '');
  const [appliedPromoCode, setAppliedPromoCode] = useState(target?.promoCode || '');
  const [promoStatus, setPromoStatus] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [authStageIndex, setAuthStageIndex] = useState(0);
  const [error, setError] = useState('');
  const [statusScreen, setStatusScreen] = useState<'none' | 'submitted' | 'cancelled'>('none');
  const [savedBooking, setSavedBooking] = useState<Booking | null>(booking ?? null);
  const [walletSettledAfter, setWalletSettledAfter] = useState<number | null>(null);

  useEffect(() => {
    if (statusScreen === 'submitted' && typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [statusScreen]);

  useEffect(() => {
    setCardHolder(target?.customerName || userProfile?.displayName || '');
    setWalletPhone(target?.customerPhone || userProfile?.phone || '');
    setPromoInput(target?.promoCode || '');
    setAppliedPromoCode(target?.promoCode || '');
    setError('');
  }, [target?.bookingRef, target?.customerName, target?.customerPhone, target?.promoCode, userProfile?.displayName, userProfile?.phone]);

  useEffect(() => {
    if (statusScreen !== 'none') return;
    const timer = setInterval(() => {
      setSecondsLeft((s) => (s > 1 ? s - 1 : 15 * 60));
    }, 1000);
    return () => clearInterval(timer);
  }, [statusScreen]);

  useEffect(() => {
    if (!submitting) {
      setAuthStageIndex(0);
      return;
    }
    const id = setInterval(() => {
      setAuthStageIndex((prev) => (prev < 2 ? prev + 1 : 2));
    }, 320);
    return () => clearInterval(id);
  }, [submitting]);

  const preDiscountTotal = useMemo(() => {
    if (!target) return 0;
    return Number((target.baseAmount + target.markupAmount + target.taxAmount).toFixed(2));
  }, [target]);

  const appliedPromo = useMemo(() => {
    if (!appliedPromoCode) return null;
    return (
      promotions.find(
        (p) => p.active && p.code.toUpperCase() === appliedPromoCode.trim().toUpperCase(),
      ) ?? null
    );
  }, [promotions, appliedPromoCode]);

  const computedDiscount = useMemo(() => {
    if (!target) return 0;
    if (booking) return booking.discountAmount ?? 0;
    if (appliedPromo) {
      return calculatePromoDiscount(appliedPromo, preDiscountTotal);
    }
    return target.discountAmount ?? 0;
  }, [target, booking, appliedPromo, preDiscountTotal]);

  const computedPayable = useMemo(() => {
    if (isDepositMode) return depositAmountUsd;
    if (!target) return 0;
    if (booking) return booking.totalAmount;
    if (appliedPromo) {
      return Number(Math.max(0, preDiscountTotal - computedDiscount).toFixed(2));
    }
    return target.totalAmount;
  }, [isDepositMode, depositAmountUsd, target, booking, appliedPromo, preDiscountTotal, computedDiscount]);

  const cardDigits = useMemo(() => cardNumber.replace(/\D/g, ''), [cardNumber]);
  const detectedCardNetwork = useMemo(() => detectCardNetwork(cardDigits), [cardDigits]);
  const activeCardOption = useMemo(
    () => CARD_NETWORK_OPTIONS.find((c) => c.id === selectedCardNetwork) ?? CARD_NETWORK_OPTIONS[0],
    [selectedCardNetwork],
  );
  const cardDigitsValid = useMemo(() => {
    if (cardDigits.length < 12 || cardDigits.length > 19) return false;
    if (!activeCardOption.luhnRequired) return true;
    return isValidLuhn(cardDigits);
  }, [cardDigits, activeCardOption.luhnRequired]);

  if (!isDepositMode && !target) {
    return (
      <div className="mti-stage-animated min-h-screen py-16 px-4 flex items-center justify-center">
        <div className="mti-modal-colorful mti-modal-enter max-w-md w-full p-8 text-center shadow-lg space-y-4">
          <div className="mti-colorful-top-ribbon -mx-8 -mt-8 mb-3" aria-hidden="true" />
          <CreditCard className="h-12 w-12 text-[#00026E]/60 mx-auto" />
          <h2 className="text-lg font-extrabold text-[#00026E]">No Active Payment Session</h2>
          <p className="text-xs text-slate-600">
            Select a flight, hotel, tour, or unpaid booking from your account to open the secure payment terminal.
          </p>
          <button
            type="button"
            onClick={onCancel}
            className="w-full rounded-xl bg-gradient-to-r from-[#00026E] via-[#1338B8] to-[#0284C7] hover:brightness-110 py-3 text-xs font-extrabold text-white cursor-pointer"
          >
            Return to Booking
          </button>
        </div>
      </div>
    );
  }

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  const handleCopyValue = (key: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const handleMethodSelect = (methodId: string) => {
    setSelectedMethod(methodId);
    setError('');
  };

  const handleCardNetworkSelect = (networkId: CardNetwork) => {
    setSelectedCardNetwork(networkId);
    setError('');
    if (cardNumber.trim()) {
      setCardNumber(formatCardNumberDisplay(cardNumber, networkId));
    }
  };

  const handleCardNumberChange = (val: string) => {
    const clean = val.replace(/\D/g, '').slice(0, 19);
    const detected = detectCardNetwork(clean);
    let nextNet = selectedCardNetwork;
    if (
      detected &&
      selectedCardNetwork !== 'other' &&
      availableCardNetworks.some((c) => c.id === detected)
    ) {
      nextNet = detected;
      setSelectedCardNetwork(detected);
    }
    setCardNumber(formatCardNumberDisplay(val, nextNet));
  };

  const handleApplyPromo = () => {
    if (!draftBooking) return;
    const code = promoInput.trim().toUpperCase();
    if (!code) {
      setAppliedPromoCode('');
      setPromoStatus('');
      return;
    }
    const found = promotions.find((p) => p.active && p.code.toUpperCase() === code);
    if (!found) {
      setPromoStatus('Code not recognized or inactive.');
      return;
    }
    const discount = calculatePromoDiscount(found, preDiscountTotal);
    if (discount <= 0) {
      setPromoStatus(`Minimum order of $${found.minSpend ?? 0} required for ${found.code}.`);
      return;
    }
    setAppliedPromoCode(found.code);
    setPromoStatus(`${found.secret ? 'VIP code' : 'Promo'} ${found.code} applied!`);
  };

  const handleSlipFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setSlipUploading(true);
    try {
      const processed = await readAndCompressPaymentSlip(file);
      setPaymentSlipDataUrl(processed.dataUrl);
      setPaymentSlipName(processed.fileName);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to attach payment slip.');
    } finally {
      setSlipUploading(false);
      if (slipInputRef.current) slipInputRef.current.value = '';
    }
  };

  const handleClearSlip = () => {
    setPaymentSlipDataUrl('');
    setPaymentSlipName('');
    if (slipInputRef.current) slipInputRef.current.value = '';
  };

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const activeUser = getActiveClientUser() ?? firebaseUser;

    if (isDepositMode) {
      if (!activeUser) {
        setError('Please sign in to deposit funds into your Main Balance.');
        onRequireAuth?.();
        return;
      }
      if (depositParsedAmount <= 0 || depositAmountUsd < 1) {
        setError('Please enter a valid Advance Deposit amount (minimum $1 / equivalent).');
        return;
      }
    }

    if (isMerchantPromptBlocked(selectedMethod, mfsMode)) {
      setError(
        'Merchant Prompt is Coming Soon. Please select "Enter Paid TrxID" right beside Merchant Prompt and submit your TrxID & Transaction Slip.',
      );
      return;
    }

    if (selectedMethod === 'wallet') {
      if (!activeUser) {
        setError('Please sign in to pay using your Main Balance.');
        onRequireAuth?.();
        return;
      }
      if (!target) return;
      if (walletBalance + 0.02 < computedPayable) {
        setError(
          `Insufficient Main Balance (${formatPrice(walletBalance)}). Shortfall: ${formatPrice(
            Math.max(0, computedPayable - walletBalance),
          )}. Please add an Advance Deposit first or select another payment channel.`,
        );
        return;
      }
    } else if (selectedMethod === 'card' || selectedMethod === 'emi') {
      if (cardHolder.trim().length < 2) {
        setError('Please enter the cardholder name as printed on the card.');
        return;
      }
      if (cardDigits.length < 12 || cardDigits.length > 19 || !cardDigitsValid) {
        setError(
          activeCardOption.luhnRequired
            ? 'Please enter a valid 13–19 digit card number.'
            : 'Please enter a valid 12–19 digit card number.',
        );
        return;
      }
      if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(cardExpiry.trim())) {
        setError('Please enter card expiry in MM/YY format (e.g. 09/29).');
        return;
      }
      if (!isFutureCardExpiry(cardExpiry.trim())) {
        setError('This card expiry date is in the past. Please use an active card.');
        return;
      }
      const cvvDigits = cardCvv.replace(/\D/g, '');
      const requiredCvv = activeCardOption.cvvDigits;
      if (cvvDigits.length < requiredCvv || cvvDigits.length > 4) {
        setError(
          selectedCardNetwork === 'amex'
            ? 'American Express cards require a 4-digit CID/CVV.'
            : 'Please enter a valid 3 or 4 digit CVV/CVC.',
        );
        return;
      }
      if (selectedMethod === 'emi' && cardOrEmiTrxId.trim().length < 4) {
        setError('Please enter your 0% EMI Bank Authorization / Transaction TrxID (min 4 characters).');
        return;
      }
      if (isDepositMode && selectedMethod === 'card' && cardOrEmiTrxId.trim().length < 4) {
        setError('Please enter your Card Bank Authorization / TrxID reference (min 4 characters) for deposit verification.');
        return;
      }
    } else if (selectedMethod === 'npsb' || selectedMethod === 'netbanking') {
      if (bankTrxRef.trim().length < 4) {
        setError('Please enter your bank transfer slip, UTR, or transaction reference ID (min 4 characters).');
        return;
      }
    } else if (isManualGatewayMethodId(selectedMethod)) {
      const gwId = extractManualGatewayId(selectedMethod);
      const gw = visibleManualDirectChannels.find((item) => item.id === gwId);
      if (!gw) {
        setError('Selected payment gateway is no longer active. Please pick another channel.');
        return;
      }
      if (gw.requireTrxId && manualTrxId.trim().length < 4) {
        setError(`Please enter your ${gw.label} Transaction ID / Reference (minimum 4 characters).`);
        return;
      }
    } else {
      const phoneDigits = walletPhone.replace(/\D/g, '');
      if (phoneDigits.length < 10 || phoneDigits.length > 15) {
        setError('Please enter a valid registered mobile wallet number (e.g. +880 17XXXXXXXX).');
        return;
      }
      if (mfsTrxId.trim().length < 4) {
        setError('Please enter your paid MFS Transaction ID (TrxID, minimum 4 characters).');
        return;
      }
    }

    const activeManualGwForSubmit = isManualGatewayMethodId(selectedMethod)
      ? visibleManualDirectChannels.find((item) => item.id === extractManualGatewayId(selectedMethod)) ?? null
      : selectedMethod === 'npsb' || selectedMethod === 'netbanking'
        ? visibleManualBanks.find((b) => b.id === selectedBankCode) ?? visibleManualBanks[0] ?? null
        : null;

    if (requiresPaymentSlipForMethod(selectedMethod, mfsMode, activeManualGwForSubmit) && !paymentSlipDataUrl) {
      setError('Please upload your Payment Transaction Slip (image screenshot or PDF) so the MTI Desk can verify and confirm.');
      return;
    }

    const methodObj = availableMethods.find((m) => m.id === selectedMethod);
    const selectedBank =
      visibleManualBanks.find((b) => b.id === selectedBankCode) ?? visibleManualBanks[0] ?? null;
    const effectiveCardLabel =
      selectedCardNetwork === 'other'
        ? customCardBrand.trim() || 'Bank Card'
        : activeCardOption.label;
    const networkTag = ` (${effectiveCardLabel})`;
    const methodLabel = (
      selectedMethod === 'wallet'
        ? 'Main Balance (Advance Deposit)'
        : selectedMethod === 'emi'
          ? `Credit Card EMI (${effectiveCardLabel} · ${emiMonths}m)`
          : selectedMethod === 'card'
            ? `Card${networkTag}`
            : selectedMethod === 'npsb' || selectedMethod === 'netbanking'
              ? `${methodObj?.label} (${selectedBank?.providerName || selectedBank?.label || 'Bank'})`
              : isManualGatewayMethodId(selectedMethod) && activeManualGwForSubmit
                ? `${activeManualGwForSubmit.label}`
                : methodObj?.label || selectedMethod
    ).slice(0, 120);

    const last4 = cardDigits.slice(-4) || 'XXXX';
    const resolvedTrxId =
      selectedMethod === 'npsb' || selectedMethod === 'netbanking'
        ? bankTrxRef.trim().toUpperCase()
        : isManualGatewayMethodId(selectedMethod)
          ? (manualTrxId.trim().toUpperCase() || `MAN-${Date.now().toString().slice(-6)}`)
          : isMfsPaymentMethodId(selectedMethod)
            ? mfsTrxId.trim().toUpperCase()
            : selectedMethod === 'card' || selectedMethod === 'emi'
              ? (cardOrEmiTrxId.trim().toUpperCase() || `CARD-${last4}-${Date.now().toString().slice(-6)}`)
              : `WAL-${Date.now().toString().slice(-8)}`;

    const paymentNote =
      selectedMethod === 'wallet'
        ? 'Settled immediately via Main Balance'
        : selectedMethod === 'npsb' || selectedMethod === 'netbanking'
          ? `${selectedBank?.providerName || 'Bank'} A/C ${selectedBank?.accountNumber || ''} · Ref: ${resolvedTrxId} (${bankTransferDate})`
          : isManualGatewayMethodId(selectedMethod) && activeManualGwForSubmit
            ? `${activeManualGwForSubmit.providerName} (${activeManualGwForSubmit.accountNumber})${
                manualSenderInfo.trim() ? ` · From ${manualSenderInfo.trim()}` : ''
              } · TrxID: ${resolvedTrxId}`
            : selectedMethod === 'card' || selectedMethod === 'emi'
              ? `${effectiveCardLabel} ending ${last4}${
                  selectedMethod === 'emi' ? ` · ${emiMonths}m 0% EMI` : ''
                } · TrxID: ${resolvedTrxId}`
              : `Wallet ${walletPhone.trim()} · TrxID: ${resolvedTrxId}`;

    setSubmitting(true);
    try {
      await new Promise((r) => setTimeout(r, 450));
      if (activeUser) {
        await activeUser.reload().catch(() => undefined);
      }

      if (isDepositMode && activeUser) {
        const res = await submitAdvanceDeposit({
          userId: activeUser.uid,
          userEmail: activeUser.email || userProfile?.email || '',
          userName: userProfile?.displayName || cardHolder || activeUser.displayName || 'Traveler',
          amountUsd: depositAmountUsd,
          displayCurrency: currency,
          displayAmount: depositParsedAmount,
          paymentMethod: methodLabel,
          paymentRef: paymentNote,
          paymentTrxId: resolvedTrxId,
          paymentSlipDataUrl: paymentSlipDataUrl || undefined,
          paymentSlipName: paymentSlipName || undefined,
          note: `Pending verification · Advance Deposit (${formatPrice(depositAmountUsd)}) via ${methodLabel} (TrxID: ${resolvedTrxId})`,
        });
        await refreshProfile().catch(() => false);
        setDepositReceipt({
          txId: res.txId,
          amountUsd: depositAmountUsd,
          displayAmount: depositParsedAmount,
          displayCurrency: currency,
          balanceBefore: res.balanceBefore,
          balanceAfter: res.balanceAfter,
          methodLabel,
          paymentRef: paymentNote,
          paymentTrxId: resolvedTrxId,
          paymentSlipDataUrl: paymentSlipDataUrl || undefined,
          paymentSlipName: paymentSlipName || undefined,
          pendingVerification: true,
          createdAtLabel: new Date().toLocaleString('en-GB', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }),
        });
        setStatusScreen('submitted');
        return;
      }

      if (!target) return;

      if (selectedMethod === 'wallet' && activeUser) {
        const cleanEmail = (booking?.customerEmail || draftBooking?.customerEmail || activeUser.email || '')
          .trim()
          .toLowerCase();
        const res = await payBookingWithMainBalance({
          userId: activeUser.uid,
          userEmail: cleanEmail,
          userName: userProfile?.displayName || target.customerName,
          payableUsd: computedPayable,
          existingBooking: booking ?? null,
          draftBooking:
            !booking && draftBooking
              ? {
                  ...draftBooking,
                  customerEmail: cleanEmail,
                  promoCode: appliedPromo?.code || draftBooking.promoCode || '',
                  discountAmount: computedDiscount,
                  totalAmount: computedPayable,
                }
              : undefined,
          note: `Issued & confirmed via Main Balance (${target.bookingRef})`,
        });
        await refreshProfile().catch(() => false);
        setWalletSettledAfter(res.balanceAfter);
        const nowIso = new Date().toISOString();
        const mergedNotes = [
          target.notes?.trim(),
          `Main Balance (Advance Deposit): Tx ${res.walletTxId.toUpperCase()}`,
        ]
          .filter(Boolean)
          .join(' | ');
        const resolvedOwnerUid =
          booking && !isSyntheticGuestOrDeskUserId(booking.userId)
            ? booking.userId
            : activeUser.uid;
        const persisted: Booking = booking
          ? {
              ...booking,
              id: res.bookingId,
              userId: resolvedOwnerUid,
              customerEmail: cleanEmail,
              paymentMethod: 'Main Balance (Advance Deposit)',
              paymentVerificationStatus: 'confirmed',
              walletTxId: res.walletTxId,
              notes: mergedNotes,
              status: 'confirmed',
              paymentStatus: 'paid',
              updatedAt: nowIso,
            }
          : {
              ...(draftBooking as Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>),
              id: res.bookingId,
              userId: activeUser.uid,
              customerEmail: cleanEmail,
              promoCode: appliedPromo?.code || draftBooking?.promoCode || '',
              discountAmount: computedDiscount,
              totalAmount: computedPayable,
              paymentMethod: 'Main Balance (Advance Deposit)',
              paymentVerificationStatus: 'confirmed',
              walletTxId: res.walletTxId,
              notes: mergedNotes,
              ticketDeliveryStatus: draftBooking?.ticketDeliveryStatus || 'pending',
              status: 'confirmed',
              paymentStatus: 'paid',
              createdAt: nowIso,
              updatedAt: nowIso,
            };
        upsertLocalBooking(persisted);
        setSavedBooking(persisted);
        setStatusScreen('submitted');
        return;
      }

      // All non-wallet payment channels hold the booking in Processing Review until Desk confirms TrxID & slip.
      const tokenResult = activeUser
        ? await activeUser.getIdTokenResult(true).catch(() => null)
        : null;
      const canSyncFirestore = Boolean(
        activeUser && (activeUser.emailVerified || tokenResult?.claims?.email_verified === true),
      );
      const nowIso = new Date().toISOString();
      let persisted: Booking;

      if (booking) {
        const mergedNotes = [
          booking.notes?.trim(),
          `${methodLabel}: ${paymentNote} [PENDING VERIFICATION]`,
        ]
          .filter(Boolean)
          .join(' | ');
        const isLocalOnlyId = booking.id.startsWith('bk_local_');
        let resolvedBookingId = booking.id;
        if (canSyncFirestore && activeUser) {
          if (isLocalOnlyId) {
            try {
              const {
                id: _oldId,
                createdAt: _c,
                updatedAt: _u,
                reservationPnr: _rp,
                airlinePnr: _ap,
                ticketNumber: _tn,
                airlineManageUrl: _mu,
                airlineTicketUrl: _tu,
                ticketDeliveredAt: _td,
                ticketServiceType: _tst,
                ticketServiceStatus: _tss,
                ticketServiceReason: _tsr,
                ticketServiceReissueDate: _tsrd,
                ticketServiceReissueReturnDate: _tsrrd,
                ticketServiceFee: _tsf,
                ticketServiceDeskNote: _tsdn,
                ticketServiceRequestedAt: _tsra,
                ticketServiceUpdatedAt: _tsua,
                ...rest
              } = booking;
              resolvedBookingId = await createBookingDoc({
                ...rest,
                userId: activeUser.uid,
                customerEmail: booking.customerEmail.trim().toLowerCase(),
                paymentMethod: methodLabel,
                paymentTrxId: resolvedTrxId,
                paymentSlipDataUrl: paymentSlipDataUrl || undefined,
                paymentSlipName: paymentSlipName || undefined,
                paymentVerificationStatus: 'processing',
                paymentSubmittedAt: nowIso,
                notes: mergedNotes,
                status: 'pending',
                paymentStatus: 'unpaid',
                ticketDeliveryStatus: 'pending',
              });
            } catch {
              // Keep local id if Firestore/server rejects
            }
          } else if (booking.status === 'pending' && booking.paymentStatus === 'unpaid') {
            await submitBookingPaymentCustomer(booking.id, {
              paymentMethod: methodLabel,
              notes: mergedNotes,
              paymentTrxId: resolvedTrxId,
              paymentSlipDataUrl: paymentSlipDataUrl || undefined,
              paymentSlipName: paymentSlipName || undefined,
              paymentVerificationStatus: 'processing',
              paymentSubmittedAt: nowIso,
            }).catch(() => undefined);
          }
        }
        const resolvedOwnerUid = !isSyntheticGuestOrDeskUserId(booking.userId)
          ? booking.userId
          : activeUser?.uid || booking.userId;
        persisted = {
          ...booking,
          id: resolvedBookingId,
          userId: resolvedOwnerUid,
          customerEmail: booking.customerEmail.trim().toLowerCase(),
          paymentMethod: methodLabel,
          paymentTrxId: resolvedTrxId,
          paymentSlipDataUrl: paymentSlipDataUrl || booking.paymentSlipDataUrl,
          paymentSlipName: paymentSlipName || booking.paymentSlipName,
          paymentVerificationStatus: 'processing',
          paymentSubmittedAt: nowIso,
          notes: mergedNotes,
          status: 'pending',
          paymentStatus: 'unpaid',
          updatedAt: nowIso,
        };
      } else if (draftBooking) {
        const mergedNotes = [
          draftBooking.notes?.trim(),
          `${methodLabel} (${paymentNote}) [PENDING VERIFICATION]`,
        ]
          .filter(Boolean)
          .join(' | ');
        const cleanEmail = draftBooking.customerEmail.trim().toLowerCase();
        const resolvedUid = activeUser?.uid || draftBooking.userId || 'guest';
        let savedId = `bk_local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

        if (canSyncFirestore && activeUser) {
          const remotePayload: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'> = {
            ...draftBooking,
            userId: activeUser.uid,
            customerEmail: cleanEmail,
            promoCode: appliedPromo?.code || draftBooking.promoCode || '',
            discountAmount: computedDiscount,
            totalAmount: computedPayable,
            paymentMethod: methodLabel,
            paymentTrxId: resolvedTrxId,
            paymentSlipDataUrl: paymentSlipDataUrl || undefined,
            paymentSlipName: paymentSlipName || undefined,
            paymentVerificationStatus: 'processing',
            paymentSubmittedAt: nowIso,
            notes: mergedNotes,
            ticketDeliveryStatus: 'pending',
            status: 'pending',
            paymentStatus: 'unpaid',
          };
          try {
            savedId = await createBookingDoc(remotePayload);
          } catch {
            // Keep local pending verification record if remote creation fails
          }
        }

        persisted = {
          ...draftBooking,
          id: savedId,
          userId: resolvedUid,
          customerEmail: cleanEmail,
          promoCode: appliedPromo?.code || draftBooking.promoCode || '',
          discountAmount: computedDiscount,
          totalAmount: computedPayable,
          paymentMethod: methodLabel,
          paymentTrxId: resolvedTrxId,
          paymentSlipDataUrl: paymentSlipDataUrl || undefined,
          paymentSlipName: paymentSlipName || undefined,
          paymentVerificationStatus: 'processing',
          paymentSubmittedAt: nowIso,
          notes: mergedNotes,
          ticketDeliveryStatus: draftBooking.ticketDeliveryStatus || 'pending',
          status: 'pending',
          paymentStatus: 'unpaid',
          createdAt: nowIso,
          updatedAt: nowIso,
        };
      } else {
        return;
      }

      upsertLocalBooking(persisted);
      setSavedBooking(persisted);
      setStatusScreen('submitted');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process payment.');
    } finally {
      setSubmitting(false);
    }
  };

  if (statusScreen === 'cancelled') {
    return (
      <div className="mti-stage-animated min-h-screen py-16 px-4 flex items-center justify-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 320, damping: 24 }}
          className="mti-modal-colorful max-w-md w-full p-8 text-center shadow-lg space-y-4"
        >
          <div className="mti-colorful-top-ribbon -mx-8 -mt-8 mb-3" aria-hidden="true" />
          <div className="h-14 w-14 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center mx-auto">
            <XCircle className="h-9 w-9" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-[#00026E]">
              {isDepositMode ? 'Deposit Paused' : 'Payment Paused'}
            </h2>
            <p className="text-xs text-slate-600 mt-2 leading-relaxed">
              {isDepositMode
                ? 'Your Advance Deposit session was paused. No funds were charged.'
                : (
                  <>
                    Your payment session for reference{' '}
                    <strong className="font-mono text-[#00026E]">{target?.bookingRef}</strong> was paused. No charges have been finalized.
                  </>
                )}
            </p>
          </div>
          <div className="pt-2 space-y-2.5">
            <button
              type="button"
              onClick={() => setStatusScreen('none')}
              className="mti-btn-colorful mti-cta-sheen w-full rounded-xl py-3 text-xs font-extrabold text-[#00026E] cursor-pointer"
            >
              Resume {isDepositMode ? 'Advance Deposit' : 'Payment Session'}
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="mti-option-card w-full rounded-xl border border-indigo-200 bg-white hover:border-[#00026E] py-3 text-xs font-extrabold text-[#00026E] cursor-pointer"
            >
              {isDepositMode ? 'Return Back' : 'Return to Checkout'}
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  if (statusScreen === 'submitted' && isDepositMode && depositReceipt) {
    return (
      <div className="mti-stage-animated min-h-screen py-10 px-4 flex items-center justify-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 24 }}
          className="mti-modal-colorful max-w-2xl w-full p-6 sm:p-8 text-center shadow-xl space-y-5"
        >
          <div className="mti-colorful-top-ribbon -mx-6 sm:-mx-8 -mt-6 sm:-mt-8 mb-2" aria-hidden="true" />
          <div className="mti-pay-pulse h-16 w-16 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center mx-auto border border-amber-200">
            <Clock className="h-8 w-8" />
          </div>
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-[11px] font-extrabold text-amber-800">
              <ShieldCheck className="h-3.5 w-3.5" />
              Processing Verification · Admin / Manager Review
            </span>
            <h2 className="text-2xl font-extrabold text-[#00026E] mt-2">
              {formatPrice(depositReceipt.amountUsd)} Deposit Submitted!
            </h2>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Transaction <strong className="font-mono text-[#00026E]">{depositReceipt.txId.toUpperCase()}</strong> · TrxID{' '}
              <strong className="font-mono text-indigo-800">{depositReceipt.paymentTrxId}</strong> via{' '}
              <strong>{depositReceipt.methodLabel}</strong>. Your funds are held in <strong>Processing</strong> and will be credited to your Main Balance as soon as Admin or Operations Manager confirms your TrxID &amp; Transaction Slip.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <span className="block text-[10px] font-bold uppercase text-slate-400">Current Main Balance</span>
              <span className="text-sm font-extrabold text-slate-800 tabular-nums mt-0.5 block">
                {formatPrice(depositReceipt.balanceBefore)}
              </span>
            </div>
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5">
              <span className="block text-[10px] font-bold uppercase text-amber-800">Pending Deposit</span>
              <span className="text-sm font-extrabold text-amber-900 tabular-nums mt-0.5 block">
                {formatPrice(depositReceipt.amountUsd)} (Processing)
              </span>
            </div>
            <div className="rounded-xl bg-gradient-to-br from-[#00026E] to-indigo-800 text-white p-3.5">
              <span className="block text-[10px] font-bold uppercase text-[#FCCD03]">Balance After Approval</span>
              <span className="text-base font-extrabold tabular-nums mt-0.5 block">
                {formatPrice(depositReceipt.balanceBefore + depositReceipt.amountUsd)}
              </span>
            </div>
          </div>

          {depositReceipt.paymentSlipDataUrl && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-indigo-50/70 border border-indigo-200 px-4 py-2.5 text-left">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="h-4 w-4 text-indigo-700 shrink-0" />
                <span className="text-xs font-bold text-[#00026E] truncate">
                  Slip Attached: {depositReceipt.paymentSlipName || 'Transaction Proof'}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setSlipViewerData({
                    title: `Deposit Slip (${depositReceipt.txId.toUpperCase()})`,
                    subtitle: depositReceipt.methodLabel,
                    referenceCode: depositReceipt.txId.toUpperCase(),
                    paymentMethod: depositReceipt.methodLabel,
                    paymentTrxId: depositReceipt.paymentTrxId,
                    slipDataUrl: depositReceipt.paymentSlipDataUrl,
                    slipName: depositReceipt.paymentSlipName,
                    amountLabel: formatPrice(depositReceipt.amountUsd),
                    verificationStatus: 'pending',
                  })
                }
                className="rounded-lg bg-white border border-indigo-300 px-3 py-1 text-xs font-extrabold text-[#00026E] hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                View Slip
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="mti-option-card rounded-xl border border-indigo-200 bg-white px-4 py-3 text-xs font-extrabold text-[#00026E] cursor-pointer whitespace-nowrap shrink-0"
            >
              Back
            </button>
            <button
              type="button"
              onClick={() =>
                void downloadDepositReceiptPdf(depositReceipt, settings, {
                  name: userProfile?.displayName || firebaseUser?.displayName || cardHolder || 'Traveler',
                  email: userProfile?.email || firebaseUser?.email || '',
                })
              }
              className="mti-btn-colorful mti-cta-sheen rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 px-4 py-3 text-xs font-extrabold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" /> Download E-Receipt PDF
            </button>
            <button
              type="button"
              onClick={() =>
                void downloadDepositReceiptPdf(depositReceipt, settings, {
                  name: userProfile?.displayName || firebaseUser?.displayName || cardHolder || 'Traveler',
                  email: userProfile?.email || firebaseUser?.email || '',
                  preferPrint: true,
                })
              }
              className="mti-option-card rounded-xl border border-indigo-200 bg-white hover:border-[#00026E] px-4 py-3 text-xs font-extrabold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="h-4 w-4" /> Print E-Receipt
            </button>
            <button
              type="button"
              onClick={() => {
                if (onDepositDone) {
                  onDepositDone({
                    txId: depositReceipt.txId,
                    amountUsd: depositReceipt.amountUsd,
                    balanceAfter: depositReceipt.balanceBefore,
                  });
                } else {
                  onCancel();
                }
              }}
              className="mti-btn-colorful mti-cta-sheen rounded-xl py-3 px-5 text-sm font-extrabold text-[#00026E] cursor-pointer whitespace-nowrap shrink-0"
            >
              Continue to Account / Wallet
            </button>
          </div>
        </motion.div>

        <PaymentSlipViewerModal
          slip={slipViewerData}
          onClose={() => setSlipViewerData(null)}
        />
      </div>
    );
  }

  if (statusScreen === 'submitted' && savedBooking) {
    const isPaidInstant = savedBooking.paymentStatus === 'paid';
    return (
      <div className="mti-stage-animated min-h-screen py-8 sm:py-10 px-4 flex items-center justify-center">
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 24 }}
          data-mti-printable="true"
          className="mti-modal-colorful max-w-2xl w-full p-5 sm:p-7 text-center shadow-xl space-y-5"
        >
          <div className="mti-colorful-top-ribbon -mx-5 sm:-mx-7 -mt-5 sm:-mt-7 mb-2" aria-hidden="true" />
          <div
            className={`mti-pay-pulse h-14 w-14 rounded-full flex items-center justify-center mx-auto ${
              isPaidInstant ? 'bg-emerald-50 text-emerald-600' : 'bg-amber-50 text-amber-600 border border-amber-200'
            }`}
          >
            {isPaidInstant ? <CheckCircle2 className="h-8 w-8" /> : <Clock className="h-8 w-8" />}
          </div>

          <div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-extrabold ${
                isPaidInstant
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {isPaidInstant
                ? 'Payment Completed & Confirmed'
                : 'Processing Review · Pending Desk Confirmation'}
            </span>
            <h2 className="text-2xl font-extrabold text-[#00026E] mt-2">
              {isPaidInstant ? 'Booking Confirmed!' : 'Payment Proof Submitted!'}
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed mt-1">
              Reference{' '}
              <button
                type="button"
                onClick={() => handleCopyValue('receipt-ref', savedBooking.bookingRef)}
                className="inline-flex items-center gap-1 font-mono font-extrabold text-[#00026E] hover:underline cursor-pointer"
                title="Copy booking reference"
              >
                {savedBooking.bookingRef}
                {copiedKey === 'receipt-ref' ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3 text-slate-400" />
                )}
              </button>{' '}
              {isPaidInstant ? (
                <>
                  has been confirmed and saved to your {settings.brandShortName || 'MTI'} account via{' '}
                  <strong>{savedBooking.paymentMethod || 'Main Balance'}</strong>.
                </>
              ) : (
                <>
                  has been recorded with TrxID{' '}
                  <strong className="font-mono text-indigo-800">{savedBooking.paymentTrxId || 'SUBMITTED'}</strong> via{' '}
                  <strong>{savedBooking.paymentMethod || 'Online Payment'}</strong>. Your booking stays in{' '}
                  <strong>Processing</strong> until Admin / Manager / Staff verifies your TrxID &amp; Transaction Slip and confirms payment.
                </>
              )}
            </p>
          </div>

          {!isPaidInstant && savedBooking.paymentSlipDataUrl && (
            <div className="flex items-center justify-between gap-3 rounded-xl bg-indigo-50/70 border border-indigo-200 px-4 py-2.5 text-left">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="h-4 w-4 text-indigo-700 shrink-0" />
                <span className="text-xs font-bold text-[#00026E] truncate">
                  Uploaded Slip: {savedBooking.paymentSlipName || 'Transaction Proof'}
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setSlipViewerData({
                    title: `Booking Payment Slip (${savedBooking.bookingRef})`,
                    subtitle: savedBooking.title,
                    referenceCode: savedBooking.bookingRef,
                    paymentMethod: savedBooking.paymentMethod,
                    paymentTrxId: savedBooking.paymentTrxId,
                    slipDataUrl: savedBooking.paymentSlipDataUrl,
                    slipName: savedBooking.paymentSlipName,
                    amountLabel: formatPrice(savedBooking.totalAmount, savedBooking.currency),
                    verificationStatus: savedBooking.paymentVerificationStatus || 'processing',
                  })
                }
                className="rounded-lg bg-white border border-indigo-300 px-3 py-1 text-xs font-extrabold text-[#00026E] hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                View Slip
              </button>
            </div>
          )}

          <PaymentReceiptSlipBody
            booking={savedBooking}
            settings={settings}
            currency={currency}
            formatPrice={formatPrice}
            compact
          />

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1 print:hidden">
            <button
              type="button"
              onClick={() =>
                void downloadPaymentReceiptPdf(savedBooking, settings, {
                  displayCurrency: currency,
                  exchangeRateBdt: settings.exchangeRateBdt || 120,
                  walletBalanceAfter: walletSettledAfter ?? undefined,
                })
              }
              className="mti-btn-colorful mti-cta-sheen rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 px-4 py-3 text-xs font-extrabold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" /> Download E-Receipt PDF
            </button>
            <button
              type="button"
              onClick={() =>
                void downloadETicketPdf(savedBooking, settings, {
                  withPrice: true,
                  displayCurrency: currency,
                  exchangeRateBdt: settings.exchangeRateBdt || 120,
                })
              }
              className="mti-option-card rounded-xl border border-indigo-200 bg-white hover:bg-blue-50 px-4 py-3 text-xs font-extrabold text-[#00026E] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" /> Booking / E-Ticket PDF
            </button>
            <button
              type="button"
              onClick={() => setReceiptModalOpen(true)}
              className="mti-option-card rounded-xl border border-indigo-200 bg-white hover:bg-blue-50 px-4 py-3 text-xs font-extrabold text-[#00026E] inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Receipt className="h-3.5 w-3.5" /> Interactive E-Receipt
            </button>
            <button
              type="button"
              onClick={() =>
                void triggerSmartPrint({
                  title: `Payment E-Receipt (${savedBooking.bookingRef})`,
                  booking: savedBooking,
                  settings,
                  currency,
                  mode: 'receipt',
                })
              }
              className="mti-option-card rounded-xl border border-indigo-200 bg-white hover:border-[#00026E] px-4 py-3 text-xs font-extrabold text-slate-700 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="h-3.5 w-3.5" /> Print Slip
            </button>
            <button
              type="button"
              onClick={() => onDone(savedBooking)}
              className="mti-btn-colorful mti-cta-sheen rounded-xl py-3 px-5 text-sm font-extrabold text-[#00026E] cursor-pointer whitespace-nowrap shrink-0"
            >
              View Booking &amp; E-Ticket
            </button>
          </div>
        </motion.div>

        <PaymentReceiptModal
          booking={receiptModalOpen ? savedBooking : null}
          settings={settings}
          currency={currency}
          formatPrice={formatPrice}
          onClose={() => setReceiptModalOpen(false)}
        />
        <PaymentSlipViewerModal
          slip={slipViewerData}
          onClose={() => setSlipViewerData(null)}
        />
      </div>
    );
  }

  const activeMethodObj =
    availableMethods.find((m) => m.id === selectedMethod) ?? availableMethods[0] ?? PAYMENT_METHODS[0];
  const isCardMethod = selectedMethod === 'card' || selectedMethod === 'emi';
  const isBankTransferMethod = selectedMethod === 'npsb' || selectedMethod === 'netbanking';
  const isManualDirectMethod = isManualGatewayMethodId(selectedMethod);
  const activeManualDirectGateway = isManualDirectMethod
    ? visibleManualDirectChannels.find((gw) => gw.id === extractManualGatewayId(selectedMethod)) ?? null
    : null;
  const activeSelectedBank = isBankTransferMethod
    ? visibleManualBanks.find((b) => b.id === selectedBankCode) ?? visibleManualBanks[0] ?? null
    : null;
  const isMfsMethod = isMfsPaymentMethodId(selectedMethod);
  const promptBlocked = isMerchantPromptBlocked(selectedMethod, mfsMode);
  const slipRequiredNow = requiresPaymentSlipForMethod(
    selectedMethod,
    mfsMode,
    activeManualDirectGateway ?? activeSelectedBank,
  );
  const mfsTheme = MFS_THEMES[selectedMethod] ?? MFS_THEMES.bkash;
  const authStages = isDepositMode
    ? ['Validating TrxID & Slip...', 'Recording Pending Deposit...', 'Preparing Deposit Verification Slip...']
    : selectedMethod === 'wallet'
      ? ['Checking Main Balance...', 'Debiting Wallet & Issuing Confirm...', 'Generating MTI Receipt...']
      : ['Uploading Payment Proof...', 'Holding Booking for Verification...', 'Generating E-Receipt Copy...'];
  const paddedCardDigits = cardDigits.padEnd(selectedCardNetwork === 'amex' ? 15 : 16, '•');
  const cardPreviewNumber =
    selectedCardNetwork === 'amex'
      ? `${paddedCardDigits.slice(0, 4)} ${paddedCardDigits.slice(4, 10)} ${paddedCardDigits.slice(10, 15)}`
      : `${paddedCardDigits.slice(0, 4)} ${paddedCardDigits.slice(4, 8)} ${paddedCardDigits.slice(8, 12)} ${paddedCardDigits.slice(12, 16)}`;

  return (
    <div className="mti-stage-animated min-h-screen py-7 sm:py-9">
      <div className="max-w-[1180px] mx-auto px-4 sm:px-6 space-y-5">
        {/* Top Terminal Header */}
        <div className="mti-fare-list-bg rounded-2xl border border-indigo-200/80 px-5 py-4 shadow-xs flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onCancel}
              className="h-10 w-10 rounded-xl border border-indigo-200 bg-white hover:border-[#00026E] flex items-center justify-center text-[#00026E] cursor-pointer shrink-0"
              title="Back"
              aria-label="Back"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-extrabold text-[#00026E]">
                  {isDepositMode
                    ? `${settings.brandShortName || 'MTI'} Advance Deposit & Wallet Top-Up`
                    : `${settings.brandShortName || 'MTI'} Secure Payment Gateway`}
                </h1>
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700">
                  <Lock className="h-2.5 w-2.5" /> 256-Bit SSL
                </span>
              </div>
              {isDepositMode ? (
                <div className="flex items-center gap-2 text-xs text-slate-600 mt-0.5 flex-wrap">
                  <span>Current Main Balance:</span>
                  <strong className="font-mono font-extrabold text-emerald-700">
                    {formatPrice(walletBalance)}
                  </strong>
                  {userProfile?.email && (
                    <>
                      <span className="text-slate-300">|</span>
                      <span className="text-[11px]">{userProfile.email}</span>
                    </>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5 flex-wrap">
                  <span>Invoice Ref:</span>
                  <button
                    type="button"
                    onClick={() => handleCopyValue('inv-ref', target!.bookingRef)}
                    className="inline-flex items-center gap-1 font-mono font-bold text-[#00026E] hover:underline cursor-pointer"
                  >
                    {target!.bookingRef}
                    {copiedKey === 'inv-ref' ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3 text-slate-400" />
                    )}
                  </button>
                  <span className="hidden sm:inline text-slate-300">|</span>
                  <span className="hidden sm:inline text-[11px]">{target!.customerEmail}</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {!isDepositMode && (
              <div className="hidden md:flex items-center gap-2 text-[11px] font-bold bg-[#F5F7FA] border border-slate-200 rounded-xl px-3 py-1.5">
                <span className="inline-flex items-center gap-1 text-emerald-700">
                  <Check className="h-3 w-3" /> Method
                </span>
                <span className="text-slate-300">›</span>
                <span className="inline-flex items-center gap-1 text-[#00026E]">
                  <span className="h-2 w-2 rounded-full bg-[#FCCD03] ring-2 ring-[#00026E]/20" /> Complete Payment
                </span>
                <span className="text-slate-300">›</span>
                <span className="text-slate-400">E-Receipt</span>
              </div>
            )}

            <div className="inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-extrabold tabular-nums border bg-amber-50 text-amber-900 border-amber-200">
              <Clock className="h-4 w-4" />
              <span>{isDepositMode ? 'Wallet Deposit' : 'Checkout'} Active: {mm}:{ss}</span>
            </div>
          </div>
        </div>

        {/* Dual Settlement Switcher: Issue with Main Balance OR Direct Payment Options */}
        {!isDepositMode && target && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <button
              type="button"
              data-selected={selectedMethod === 'wallet' ? 'true' : 'false'}
              onClick={() => handleMethodSelect('wallet')}
              className={`mti-option-card rounded-2xl border p-4 text-left flex flex-col justify-between gap-2.5 cursor-pointer ${
                selectedMethod === 'wallet'
                  ? 'bg-gradient-to-r from-[#00026E] via-[#0F4C81] to-[#047857] text-white border-[#00026E] shadow-md'
                  : 'bg-gradient-to-r from-emerald-50/95 via-teal-50/85 to-cyan-50/85 text-[#00026E] border-emerald-300 hover:border-emerald-500'
              }`}
            >
              <div className="flex items-start justify-between gap-3 w-full">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                      selectedMethod === 'wallet'
                        ? 'bg-white/15 text-[#FCCD03]'
                        : 'bg-emerald-600 text-white'
                    }`}
                  >
                    <Wallet className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold">Issue with Main Balance</p>
                    <p
                      className={`text-[11px] font-semibold truncate ${
                        selectedMethod === 'wallet' ? 'text-emerald-200' : 'text-emerald-800'
                      }`}
                    >
                      Available: {formatPrice(walletBalance)} · Payable: {formatPrice(computedPayable, target.currency)}
                    </p>
                  </div>
                </div>
                <span
                  className={`rounded-lg px-2 py-0.5 text-[10px] font-extrabold uppercase shrink-0 ${
                    !firebaseUser
                      ? 'bg-amber-100 text-amber-900'
                      : walletBalance + 0.02 >= computedPayable
                        ? 'bg-emerald-500 text-white'
                        : 'bg-amber-400 text-[#00026E]'
                  }`}
                >
                  {!firebaseUser
                    ? 'Sign In Needed'
                    : walletBalance + 0.02 >= computedPayable
                      ? 'Full Balance Covered'
                      : 'Partial Balance'}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className={selectedMethod === 'wallet' ? 'text-blue-100' : 'text-slate-600'}>
                  {!firebaseUser
                    ? 'Sign in to settle directly using your Advance Deposit Main Balance.'
                    : walletBalance + 0.02 >= computedPayable
                      ? `Covers 100% of total · Remaining after issue: ${formatPrice(Math.max(0, walletBalance - computedPayable))}`
                      : `Shortfall ${formatPrice(Math.max(0, computedPayable - walletBalance))} — add deposit or choose Payment Options.`}
                </span>
                <span
                  className={`font-extrabold ${
                    selectedMethod === 'wallet' ? 'text-[#FCCD03]' : 'text-emerald-800'
                  }`}
                >
                  {selectedMethod === 'wallet' ? 'Selected ✓' : 'Select Wallet →'}
                </span>
              </div>
            </button>

            <button
              type="button"
              data-selected={selectedMethod !== 'wallet' ? 'true' : 'false'}
              onClick={() => {
                if (selectedMethod === 'wallet') {
                  handleMethodSelect(
                    availableMethods.find((m) => m.id !== 'wallet')?.id || 'card',
                  );
                }
              }}
              className={`mti-option-card rounded-2xl border p-4 text-left flex flex-col justify-between gap-2.5 cursor-pointer ${
                selectedMethod !== 'wallet'
                  ? 'bg-gradient-to-r from-[#00026E] via-[#1338B8] to-[#0284C7] text-white border-[#00026E] shadow-md'
                  : 'bg-gradient-to-r from-white via-blue-50/85 to-indigo-50/85 text-[#00026E] border-indigo-200 hover:border-[#00026E]'
              }`}
            >
              <div className="flex items-start justify-between gap-3 w-full">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                      selectedMethod !== 'wallet'
                        ? 'bg-white/15 text-[#FCCD03]'
                        : 'bg-[#00026E] text-[#FCCD03]'
                    }`}
                  >
                    <CreditCard className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold">Pay via Payment Options</p>
                    <p
                      className={`text-[11px] font-semibold truncate ${
                        selectedMethod !== 'wallet' ? 'text-sky-200' : 'text-slate-600'
                      }`}
                    >
                      Cards, bKash, Nagad, Rocket, Bank Transfer &amp; 0% EMI
                    </p>
                  </div>
                </div>
                <span
                  className={`rounded-lg px-2 py-0.5 text-[10px] font-extrabold uppercase shrink-0 ${
                    selectedMethod !== 'wallet'
                      ? 'bg-[#FCCD03] text-[#00026E]'
                      : 'bg-indigo-100 text-[#00026E]'
                  }`}
                >
                  E-Receipt Ready
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className={selectedMethod !== 'wallet' ? 'text-blue-100' : 'text-slate-600'}>
                  Instant gateway authorization &amp; official downloadable E-Receipt PDF on completion.
                </span>
                <span
                  className={`font-extrabold ${
                    selectedMethod !== 'wallet' ? 'text-[#FCCD03]' : 'text-[#00026E]'
                  }`}
                >
                  {selectedMethod !== 'wallet' ? 'Selected ✓' : 'Select Gateway →'}
                </span>
              </div>
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Payment Methods List with Official Brand Logos */}
          <div className="lg:col-span-4 space-y-2.5">
            <div className="mti-fare-list-bg rounded-2xl border border-indigo-200/80 p-3 space-y-2 shadow-xs">
              <div className="px-2 pt-1 pb-1 flex items-center justify-between">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                  {isDepositMode ? 'Choose Deposit Channel' : 'Choose Payment Channel'}
                </span>
                <span className="text-[10px] font-bold text-[#00026E]">
                  {availableMethods.length} Active
                </span>
              </div>
              {availableMethods.map((m, idx) => {
                const active = selectedMethod === m.id;
                const isWalletOpt = m.id === 'wallet';
                return (
                  <button
                    key={m.id}
                    type="button"
                    data-selected={active ? 'true' : 'false'}
                    onClick={() => handleMethodSelect(m.id)}
                    style={{ animationDelay: `${Math.min(idx, 8) * 20}ms` }}
                    className={`mti-option-card mti-option-enter w-full rounded-xl border p-3 text-left flex items-center justify-between gap-2.5 cursor-pointer ${
                      active
                        ? 'bg-gradient-to-r from-[#00026E] via-[#1338B8] to-[#0891B2] text-white border-[#00026E] shadow-sm'
                        : isWalletOpt
                          ? 'bg-gradient-to-r from-emerald-50/95 to-teal-50/90 text-emerald-950 border-emerald-300 hover:border-emerald-500'
                          : 'bg-white/90 text-slate-800 border-indigo-200/70 hover:border-[#00026E]/40'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <PaymentLogo id={m.brandId} size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold truncate">{m.label}</p>
                        <p className={`text-[11px] truncate ${active ? 'text-blue-200' : isWalletOpt ? 'text-emerald-700 font-bold' : 'text-slate-500'}`}>
                          {isWalletOpt ? `Available: ${formatPrice(walletBalance)}` : m.sub}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                          active
                            ? 'bg-[#FCCD03] text-[#00026E]'
                            : isWalletOpt
                              ? 'bg-emerald-600 text-white'
                              : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {m.badge}
                      </span>
                      {active && (
                        <span className="mti-check-pop h-4 w-4 rounded-full bg-emerald-400/20 text-[#FCCD03] flex items-center justify-center">
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {settings.paymentGatewayNote && (
              <div className="rounded-xl bg-blue-50 border border-blue-200 p-3.5 text-[11px] text-[#00026E] leading-relaxed flex items-start gap-2">
                <Sparkles className="h-4 w-4 shrink-0 text-[#00026E] mt-0.5" />
                <span>{settings.paymentGatewayNote}</span>
              </div>
            )}
          </div>

          {/* Selected Method Interactive Form */}
          <form
            onSubmit={handlePaySubmit}
            className="mti-fare-list-bg lg:col-span-5 rounded-2xl border border-indigo-200/80 p-5 sm:p-6 space-y-4 shadow-xs"
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
              <div>
                <h2 className="text-base font-extrabold text-[#00026E]">{activeMethodObj?.label}</h2>
                <p className="text-[11px] text-slate-500">
                  {isDepositMode ? 'Instant credit into your Main Balance account' : activeMethodObj?.sub}
                </p>
              </div>
              <PaymentLogo
                id={
                  isCardMethod
                    ? selectedCardNetwork
                    : activeMethodObj?.brandId ?? 'card'
                }
                size="md"
              />
            </div>

            {/* Direct Advance Deposit Amount Builder */}
            {isDepositMode && (
              <div className="rounded-2xl bg-gradient-to-br from-emerald-50/90 via-cyan-50/75 to-indigo-50/80 border border-emerald-200/80 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-900 inline-flex items-center gap-1.5">
                    <Wallet className="h-4 w-4 text-emerald-600" />
                    Advance Deposit Amount ({currency})
                  </span>
                  <span className="text-[11px] font-bold text-slate-600 tabular-nums">
                    USD Value: ${depositAmountUsd.toFixed(2)}
                  </span>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                  {(currency === 'BDT'
                    ? [5000, 10000, 25000, 50000, 100000]
                    : [50, 100, 250, 500, 1000]
                  ).map((preset) => {
                    const activePreset = Number(depositInput) === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setDepositInput(String(preset))}
                        className={`mti-option-card rounded-xl border py-2 px-1.5 text-[11px] font-extrabold tabular-nums cursor-pointer ${
                          activePreset
                            ? 'bg-gradient-to-r from-[#00026E] to-indigo-700 text-white border-[#00026E] shadow-xs'
                            : 'bg-white text-[#00026E] border-indigo-200/80'
                        }`}
                      >
                        {currency === 'BDT' ? `৳${preset.toLocaleString()}` : `$${preset}`}
                      </button>
                    );
                  })}
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                    Custom Deposit Amount ({currency}) *
                  </label>
                  <div className="mti-field-box mti-input-colorful min-h-[48px] rounded-xl px-3.5 py-2 flex items-center gap-2 bg-white">
                    <span className="text-sm font-extrabold text-emerald-700 shrink-0">
                      {currency}
                    </span>
                    <input
                      type="number"
                      min={currency === 'BDT' ? 120 : 1}
                      step="any"
                      required
                      value={depositInput}
                      onChange={(e) => setDepositInput(e.target.value)}
                      placeholder={currency === 'BDT' ? '10000' : '100'}
                      className="w-full text-lg font-extrabold font-mono text-[#00026E] bg-transparent outline-none focus:shadow-none"
                    />
                  </div>
                </div>
              </div>
            )}

            <AnimatePresence>
              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -6, scale: 0.98 }}
                  className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs font-medium text-rose-900"
                >
                  <div className="flex items-start gap-2">
                    <XCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                    <span>{error}</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Animated Authorization Progress Strip when submitting */}
            {submitting && (
              <div className="mti-panel-enter rounded-xl bg-[#00026E]/[0.04] border border-[#00026E]/20 p-3.5 space-y-2">
                <div className="flex items-center justify-between text-xs font-extrabold text-[#00026E]">
                  <span className="inline-flex items-center gap-2">
                    <InlineSpinner size="sm" tone="navy" />
                    {authStages[authStageIndex]}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">TLS 1.3</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                  <div className="mti-auth-bar h-full rounded-full bg-gradient-to-r from-[#00026E] via-blue-500 to-[#FCCD03]" />
                </div>
              </div>
            )}

            {/* 0. Main Balance (Advance Deposit) Settlement Panel */}
            {!isDepositMode && selectedMethod === 'wallet' && (
              <div key="wallet" className="mti-panel-enter space-y-3.5">
                <div className="rounded-2xl bg-gradient-to-br from-[#00026E] via-[#10268E] to-[#047857] text-white p-5 shadow-md space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-[#FCCD03]">
                      <Wallet className="h-4 w-4" /> MTI Main Balance Wallet
                    </span>
                    <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-extrabold">
                      Instant Issuance
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="rounded-xl bg-white/10 p-3">
                      <span className="block text-[10px] text-blue-200 uppercase font-bold">Available Balance</span>
                      <span className="text-lg font-extrabold tabular-nums block mt-0.5">
                        {formatPrice(walletBalance)}
                      </span>
                    </div>
                    <div className="rounded-xl bg-white/10 p-3">
                      <span className="block text-[10px] text-blue-200 uppercase font-bold">Booking Payable</span>
                      <span className="text-lg font-extrabold text-[#FCCD03] tabular-nums block mt-0.5">
                        {formatPrice(computedPayable, target?.currency)}
                      </span>
                    </div>
                  </div>
                  {firebaseUser ? (
                    walletBalance + 0.02 >= computedPayable ? (
                      <div className="rounded-xl bg-emerald-500/20 border border-emerald-300/40 px-3.5 py-2.5 text-xs flex items-center justify-between gap-2">
                        <span className="font-semibold text-emerald-100">Remaining Balance after issuance</span>
                        <strong className="font-mono font-extrabold text-white tabular-nums">
                          {formatPrice(Math.max(0, walletBalance - computedPayable))}
                        </strong>
                      </div>
                    ) : (
                      <div className="rounded-xl bg-amber-400/20 border border-amber-300/50 px-3.5 py-2.5 text-xs space-y-2">
                        <p className="font-bold text-amber-100">
                          Shortfall of {formatPrice(Math.max(0, computedPayable - walletBalance))} needed to complete with Main Balance.
                        </p>
                        {onSwitchToDeposit && (
                          <button
                            type="button"
                            onClick={() => onSwitchToDeposit(Math.max(10, Math.ceil(computedPayable - walletBalance)))}
                            className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-extrabold text-[#00026E] cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" /> Add Advance Deposit Now
                          </button>
                        )}
                      </div>
                    )
                  ) : (
                    <div className="rounded-xl bg-white/15 px-3.5 py-2.5 text-xs flex items-center justify-between gap-2">
                      <span>Sign in to settle using your Main Balance.</span>
                      {onRequireAuth && (
                        <button
                          type="button"
                          onClick={onRequireAuth}
                          className="rounded-lg bg-[#FCCD03] px-3 py-1 font-extrabold text-[#00026E] cursor-pointer"
                        >
                          Sign In
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 1. Credit / Debit Card & 0% EMI */}
            {isCardMethod && (
              <div key={selectedMethod} className="mti-panel-enter space-y-4">
                {/* Interactive Live Virtual Card Preview themed per network */}
                <div
                  className={`mti-card-3d rounded-2xl bg-gradient-to-br ${activeCardOption.gradient} text-white p-5 shadow-md transition-all duration-300`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="h-7 w-10 rounded-md bg-gradient-to-br from-[#FCCD03] to-amber-400/90 border border-amber-200/60 flex items-center justify-center">
                        <div className="h-4 w-6 rounded-xs border border-[#00026E]/30 grid grid-cols-2 gap-0.5 p-0.5">
                          <span className="bg-[#00026E]/20 rounded-xs" />
                          <span className="bg-[#00026E]/20 rounded-xs" />
                        </div>
                      </div>
                      <Wifi className="h-4 w-4 text-white/60 rotate-90" />
                      {selectedMethod === 'emi' && (
                        <span className="rounded-md bg-[#FCCD03] px-2 py-0.5 text-[10px] font-extrabold text-[#00026E]">
                          0% EMI · {emiMonths}M
                        </span>
                      )}
                    </div>
                    <div className="bg-white rounded-md px-1.5 py-0.5 shadow-xs">
                      <PaymentLogo
                        id={selectedCardNetwork}
                        size="sm"
                        className="h-5 w-14 border-0 px-0 py-0"
                      />
                    </div>
                  </div>

                  <p className="mt-5 font-mono text-base sm:text-lg font-bold tracking-[0.14em] tabular-nums truncate">
                    {cardPreviewNumber}
                  </p>

                  <div className="mt-4 flex items-end justify-between gap-3 text-[11px]">
                    <div className="min-w-0">
                      <span className="block text-[9px] uppercase tracking-wider text-blue-200/80">
                        {selectedCardNetwork === 'other'
                          ? `${customCardBrand.trim() || 'Bank'} Cardholder`
                          : `${activeCardOption.label} Holder`}
                      </span>
                      <span className="font-bold uppercase tracking-wide truncate block">
                        {cardHolder.trim() || target?.customerName || 'CARDHOLDER NAME'}
                      </span>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="block text-[9px] uppercase tracking-wider text-blue-200/80">
                        Expires
                      </span>
                      <span className="font-mono font-bold tabular-nums">
                        {cardExpiry.trim() || 'MM/YY'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Explicit Selectable Card Network Pills (All Cards Supported!) */}
                <div className="rounded-xl bg-[#F5F7FA] border border-slate-200 p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold text-[#00026E]">
                      Select Card Network (Any Bank Card)
                    </span>
                    <span className="text-[10px] font-bold text-slate-500">
                      {activeCardOption.label}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {availableCardNetworks.map((net, idx) => {
                      const active = selectedCardNetwork === net.id;
                      return (
                        <button
                          key={net.id}
                          type="button"
                          data-selected={active ? 'true' : 'false'}
                          onClick={() => handleCardNetworkSelect(net.id)}
                          style={{ animationDelay: `${idx * 25}ms` }}
                          className={`mti-option-card mti-option-enter rounded-xl border p-2 text-left cursor-pointer ${
                            active
                              ? 'bg-[#00026E] text-white border-[#00026E] shadow-xs'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-[#00026E]/40'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <PaymentLogo id={net.id} size="sm" className="h-5 w-12" />
                            {active && (
                              <span className="mti-check-pop h-4 w-4 rounded-full bg-[#FCCD03] text-[#00026E] flex items-center justify-center shrink-0">
                                <Check className="h-2.5 w-2.5" />
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-extrabold mt-1.5 truncate">{net.label}</p>
                          <p className={`text-[9px] truncate ${active ? 'text-blue-200' : 'text-slate-400'}`}>
                            {net.sub}
                          </p>
                        </button>
                      );
                    })}
                  </div>

                  {selectedCardNetwork === 'other' && (
                    <div className="mti-panel-enter pt-1 space-y-1.5">
                      <label className="block text-[11px] font-bold text-[#00026E]">
                        Card Brand / Issuing Bank Name
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {OTHER_CARD_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setCustomCardBrand(preset)}
                            className={`rounded-lg px-2 py-1 text-[10px] font-bold border cursor-pointer transition-colors ${
                              customCardBrand === preset
                                ? 'bg-[#00026E] text-white border-[#00026E]'
                                : 'bg-white text-slate-600 border-slate-200 hover:border-[#00026E]/40'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                      <input
                        type="text"
                        value={customCardBrand}
                        onChange={(e) => setCustomCardBrand(e.target.value)}
                        placeholder="e.g. UnionPay, JCB, Discover, Rupay, Local Bank"
                        className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-1.5 text-xs font-bold text-[#00026E]"
                      />
                    </div>
                  )}
                </div>

                {/* 0% EMI Tenure Interactive Grid + Select */}
                {selectedMethod === 'emi' && (
                  <div className="rounded-xl bg-white/80 border border-indigo-200/70 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-extrabold text-[#00026E]">
                        Choose 0% EMI Tenure
                      </label>
                      <span className="text-[11px] font-extrabold text-emerald-700 tabular-nums">
                        {formatPrice(computedPayable / Number(emiMonths || 6), target?.currency)} / mo
                      </span>
                    </div>
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                      {EMI_TENURES.map((t) => {
                        const active = emiMonths === t.value;
                        return (
                          <button
                            key={t.value}
                            type="button"
                            data-selected={active ? 'true' : 'false'}
                            onClick={() => setEmiMonths(t.value)}
                            className={`mti-option-card rounded-lg border px-2 py-2 text-center cursor-pointer ${
                              active
                                ? 'bg-gradient-to-r from-[#00026E] to-[#1338B8] text-white border-[#00026E]'
                                : 'bg-white text-slate-700 border-indigo-200/70'
                            }`}
                          >
                            <span className="block text-[11px] font-extrabold">{t.value}M</span>
                            <span className={`block text-[9px] ${active ? 'text-[#FCCD03]' : 'text-slate-400'}`}>
                              {t.tag}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    <AnimatedSelectField
                      ariaLabel="0% EMI Tenure"
                      value={emiMonths}
                      onChange={setEmiMonths}
                      size="sm"
                      options={EMI_TENURES.map((t) => ({
                        value: t.value,
                        label: `${t.label} (${t.tag})`,
                        description: `${formatPrice(computedPayable / Number(t.value), target?.currency)} / month`,
                        badge: `${t.value}M`,
                      }))}
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                    Cardholder Name
                  </label>
                  <div className="mti-field-box mti-input-colorful min-h-[48px] rounded-xl px-3.5 py-2.5 flex items-center gap-2">
                    <CreditCard className="h-4 w-4 text-[#00026E]/60 shrink-0" />
                    <input
                      type="text"
                      required
                      value={cardHolder}
                      onChange={(e) => setCardHolder(e.target.value)}
                      placeholder="Name as printed on card"
                      className="w-full text-sm font-bold text-[#00026E] bg-transparent outline-none focus:shadow-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-extrabold text-[#00026E]">Card Number</label>
                    {cardDigits.length >= 12 && (
                      <span
                        className={`text-[10px] font-extrabold ${
                          cardDigitsValid ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {cardDigitsValid ? '✓ Valid Card Format' : 'Check card digits'}
                      </span>
                    )}
                  </div>
                  <div className="mti-field-box mti-input-colorful min-h-[48px] rounded-xl px-3.5 py-2.5 flex items-center gap-2">
                    <Lock className="h-4 w-4 text-[#00026E]/60 shrink-0" />
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      value={cardNumber}
                      onChange={(e) => handleCardNumberChange(e.target.value)}
                      placeholder={activeCardOption.placeholder}
                      className="w-full text-sm font-mono font-bold text-[#00026E] bg-transparent outline-none focus:shadow-none"
                    />
                    <PaymentLogo
                      id={detectedCardNetwork || selectedCardNetwork}
                      size="sm"
                      className="h-5 w-11 shrink-0"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                      Expiry (MM/YY)
                    </label>
                    <div className="mti-field-box mti-input-colorful min-h-[48px] rounded-xl px-3.5 py-2.5 flex items-center">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={5}
                        required
                        value={cardExpiry}
                        onChange={(e) => setCardExpiry(formatCardExpiryInput(e.target.value))}
                        placeholder="09/29"
                        className="w-full text-sm font-mono font-bold text-[#00026E] bg-transparent outline-none focus:shadow-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                      {selectedCardNetwork === 'amex' ? 'CID / CVV (4 digits)' : 'CVV / CVC'}
                    </label>
                    <div className="mti-field-box mti-input-colorful min-h-[48px] rounded-xl px-3.5 py-2.5 flex items-center gap-1.5">
                      <input
                        type={showCvv ? 'text' : 'password'}
                        inputMode="numeric"
                        required
                        maxLength={4}
                        value={cardCvv}
                        onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder={selectedCardNetwork === 'amex' ? '••••' : '•••'}
                        className="w-full text-sm font-mono font-bold text-[#00026E] bg-transparent outline-none focus:shadow-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCvv((prev) => !prev)}
                        className="text-slate-400 hover:text-[#00026E] cursor-pointer"
                        aria-label={showCvv ? 'Hide CVV' : 'Show CVV'}
                      >
                        {showCvv ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                    {selectedMethod === 'emi'
                      ? 'EMI Bank Authorization / TrxID *'
                      : isDepositMode
                        ? 'Card Bank Authorization / TrxID *'
                        : 'Bank Authorization / TrxID (Optional)'}
                  </label>
                  <div className="mti-field-box mti-input-colorful min-h-[48px] rounded-xl px-3.5 py-2.5 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-indigo-600 shrink-0" />
                    <input
                      type="text"
                      required={selectedMethod === 'emi' || isDepositMode}
                      value={cardOrEmiTrxId}
                      onChange={(e) => setCardOrEmiTrxId(e.target.value.toUpperCase())}
                      placeholder={selectedMethod === 'emi' ? 'e.g. EMI-BRAC-882190' : 'e.g. AUTH-993102'}
                      className="w-full text-sm font-mono font-bold uppercase text-[#00026E] bg-transparent outline-none focus:shadow-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* 2. Bank Transfer / Net Banking */}
            {isBankTransferMethod && (
              <div key={selectedMethod} className="mti-panel-enter space-y-3.5 text-xs">
                <div className="rounded-xl bg-[#F5F7FA] border border-slate-200 p-3 flex items-start gap-2.5">
                  <Landmark className="h-4 w-4 text-[#00026E] shrink-0 mt-0.5" />
                  <p className="text-slate-600 leading-relaxed">
                    Select a beneficiary corporate bank account below, complete your {selectedMethod === 'npsb' ? 'NPSB / RTGS / BEFTN' : 'Net Banking'} transfer, and submit your reference ID.
                  </p>
                </div>

                <div className="space-y-2.5">
                  {visibleManualBanks.length === 0 ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs font-semibold text-amber-900">
                      No bank accounts are currently enabled for your account type. Please ask Admin to add a bank account in <strong>Admin Panel → Payment Gateways</strong>.
                    </div>
                  ) : (
                    visibleManualBanks.map((bank) => {
                      const isSelected = selectedBankCode === bank.id;
                      const theme = MANUAL_PAYMENT_GATEWAY_THEMES[bank.theme] ?? MANUAL_PAYMENT_GATEWAY_THEMES.navy;
                      return (
                        <div
                          key={bank.id}
                          role="button"
                          tabIndex={0}
                          data-selected={isSelected ? 'true' : 'false'}
                          onClick={() => setSelectedBankCode(bank.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedBankCode(bank.id);
                            }
                          }}
                          className={`mti-gw-card mti-option-card rounded-2xl border overflow-hidden cursor-pointer ${
                            isSelected
                              ? `${theme.border} bg-gradient-to-br ${theme.softBg} ring-2 ${theme.ring}`
                              : 'border-slate-200 bg-white hover:border-indigo-300'
                          }`}
                        >
                          <div className={`h-1.5 w-full bg-gradient-to-r ${theme.gradient}`} />
                          <div className="p-3.5">
                            <div className="flex items-center justify-between gap-2 mb-2.5">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <PaymentLogo id={bank.logoBrand || 'bank'} size="sm" />
                                <div className="min-w-0">
                                  <p className="font-extrabold text-[#00026E] text-xs truncate">{bank.label}</p>
                                  <p className="text-[11px] text-slate-600 truncate">
                                    {bank.providerName}{bank.branch ? ` · ${bank.branch}` : ''}
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {bank.badge && (
                                  <span className={`rounded-md px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase ${theme.badgeBg}`}>
                                    {bank.badge}
                                  </span>
                                )}
                                {isSelected ? (
                                  <span className={`mti-check-pop inline-flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-r ${theme.gradient} text-[#FCCD03]`}>
                                    <Check className="h-3 w-3" />
                                  </span>
                                ) : (
                                  <span className="h-5 w-5 rounded-full border border-slate-300 bg-white" />
                                )}
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] bg-white/95 rounded-xl border border-slate-200/80 p-2.5">
                              <div>
                                <span className="text-slate-400 block">Account Title</span>
                                <strong className="text-slate-800">{bank.accountName}</strong>
                              </div>
                              {(bank.swiftCode || bank.routingNumber) && (
                                <div className="flex items-start justify-between gap-1">
                                  <div>
                                    <span className="text-slate-400 block">SWIFT / Routing</span>
                                    <strong className="font-mono text-slate-800">
                                      {[bank.swiftCode, bank.routingNumber].filter(Boolean).join(' · ')}
                                    </strong>
                                  </div>
                                  {bank.routingNumber && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleCopyValue(`routing-${bank.id}`, bank.routingNumber || '');
                                      }}
                                      className="inline-flex items-center gap-0.5 rounded bg-indigo-50 hover:bg-indigo-100 px-1.5 py-0.5 text-[10px] font-bold text-[#00026E] cursor-pointer shrink-0"
                                    >
                                      {copiedKey === `routing-${bank.id}` ? (
                                        <Check className="h-2.5 w-2.5 text-emerald-600" />
                                      ) : (
                                        <Copy className="h-2.5 w-2.5" />
                                      )}
                                    </button>
                                  )}
                                </div>
                              )}
                              <div className="sm:col-span-2 pt-1.5 mt-0.5 border-t border-slate-100 flex items-center justify-between gap-2">
                                <div>
                                  <span className="text-slate-400 mr-1.5">A/C No:</span>
                                  <strong className="font-mono text-xs text-[#00026E]">{bank.accountNumber}</strong>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleCopyValue(`ac-${bank.id}`, bank.accountNumber);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 text-[10px] font-extrabold text-[#00026E] cursor-pointer"
                                >
                                  {copiedKey === `ac-${bank.id}` ? (
                                    <><Check className="h-3 w-3 text-emerald-600" /> Copied</>
                                  ) : (
                                    <><Copy className="h-3 w-3" /> Copy A/C</>
                                  )}
                                </button>
                              </div>
                            </div>
                            {bank.instructions && (
                              <p className="mt-2 text-[10.5px] text-slate-600 bg-white/70 rounded-lg px-2.5 py-1.5 border border-white">
                                {bank.instructions}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {settings.bankAccountInfo && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-[11px] text-slate-600 whitespace-pre-line font-mono">
                    {settings.bankAccountInfo}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      Transfer Date
                    </label>
                    <FieldDatePicker
                      value={bankTransferDate}
                      onChange={setBankTransferDate}
                      variant="travel"
                      minDate={daysAgoIso(30)}
                      maxDate={todayLocalIso()}
                      ariaLabel="Bank Transfer Date"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                      {selectedMethod === 'npsb' ? 'NPSB / RTGS Reference *' : 'Net Banking Trx ID *'}
                    </label>
                    <div className="mti-gw-input-shell">
                      <div className="mti-gw-input-inner">
                        <Building2 className="h-4 w-4 text-indigo-600 shrink-0" />
                        <input
                          type="text"
                          required
                          value={bankTrxRef}
                          onChange={(e) => setBankTrxRef(e.target.value)}
                          placeholder="Slip / UTR / Trx ID"
                          className="w-full text-sm font-mono font-bold text-[#00026E]"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 2b. Custom Admin-Added Manual Payment Gateway (MFS / Card Link / Other) */}
            {isManualDirectMethod && activeManualDirectGateway && (() => {
              const gw = activeManualDirectGateway;
              const gwTheme = MANUAL_PAYMENT_GATEWAY_THEMES[gw.theme] ?? MANUAL_PAYMENT_GATEWAY_THEMES.violet;
              return (
                <div key={gw.id} className="mti-panel-enter space-y-3.5">
                  <div className={`mti-gw-card rounded-2xl border-2 ${gwTheme.border} bg-gradient-to-br ${gwTheme.softBg} overflow-hidden shadow-sm`}>
                    <div className={`h-2 w-full bg-gradient-to-r ${gwTheme.gradient}`} />
                    <div className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <PaymentLogo id={gw.logoBrand || (gw.type === 'mfs' ? 'bkash' : 'card')} size="md" />
                          <div className="min-w-0">
                            <p className="text-sm font-extrabold text-[#00026E] truncate">{gw.label}</p>
                            <p className="text-[11px] font-semibold text-slate-600 truncate">{gw.providerName}</p>
                          </div>
                        </div>
                        <span className={`rounded-lg bg-gradient-to-r ${gwTheme.gradient} text-white px-2 py-0.5 text-[10px] font-extrabold uppercase shrink-0`}>
                          {gw.badge || gw.type}
                        </span>
                      </div>

                      <div className="rounded-xl bg-white/95 border border-white p-3 space-y-2 text-xs shadow-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400 text-[11px]">Account Title</span>
                          <strong className="text-[#00026E]">{gw.accountName}</strong>
                        </div>
                        <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                          <div>
                            <span className="block text-[10px] uppercase font-bold text-slate-400">
                              {gw.type === 'mfs' ? 'Wallet / Merchant Number' : 'Account / Payment Number'}
                            </span>
                            <strong className="font-mono text-sm text-[#00026E]">{gw.accountNumber}</strong>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyValue(`man-${gw.id}`, gw.accountNumber)}
                            className={`inline-flex items-center gap-1 rounded-xl bg-gradient-to-r ${gwTheme.gradient} text-white px-3 py-1.5 text-[11px] font-extrabold shadow-xs cursor-pointer`}
                          >
                            {copiedKey === `man-${gw.id}` ? (
                              <><Check className="h-3.5 w-3.5 text-[#FCCD03]" /> Copied</>
                            ) : (
                              <><Copy className="h-3.5 w-3.5" /> Copy</>
                            )}
                          </button>
                        </div>
                      </div>

                      {gw.instructions && (
                        <p className="text-[11.5px] text-slate-700 leading-relaxed bg-white/80 rounded-xl px-3 py-2 border border-white">
                          {gw.instructions}
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                      Your Sender Account / Mobile Number (Optional)
                    </label>
                    <div className="mti-gw-input-shell">
                      <div className="mti-gw-input-inner">
                        <Smartphone className="h-4 w-4 text-fuchsia-600 shrink-0" />
                        <input
                          type="text"
                          value={manualSenderInfo}
                          onChange={(e) => setManualSenderInfo(e.target.value)}
                          placeholder={gw.type === 'mfs' ? '+880 17XX-XXXXXX' : 'Sender account name or number'}
                          className="w-full text-sm font-bold text-[#00026E]"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                      {gw.label} Transaction ID / Reference {gw.requireTrxId ? '*' : '(Optional)'}
                    </label>
                    <div className="mti-gw-input-shell">
                      <div className="mti-gw-input-inner">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        <input
                          type="text"
                          required={gw.requireTrxId}
                          value={manualTrxId}
                          onChange={(e) => setManualTrxId(e.target.value.toUpperCase())}
                          placeholder="e.g. TXN8H92K4L0"
                          className="w-full text-sm font-mono font-bold uppercase text-[#00026E]"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* 3. MFS Mobile Wallets (bKash, Nagad, upay, Rocket, Tap) */}
            {!isCardMethod && !isBankTransferMethod && !isManualDirectMethod && selectedMethod !== 'wallet' && (
              <div key={selectedMethod} className="mti-panel-enter space-y-3.5">
                <div
                  className={`rounded-xl border ${mfsTheme.border} ${mfsTheme.softBg} p-3.5 flex items-center justify-between gap-3`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PaymentLogo id={getMethodBrandId(selectedMethod)} size="sm" />
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[#00026E]">
                        {activeMethodObj?.label} Merchant Checkout
                      </p>
                      <p className="text-[11px] text-slate-600 truncate">
                        Merchant Wallet: <strong className="font-mono">{mfsTheme.merchantCode}</strong>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyValue('mfs-merchant', mfsTheme.merchantCode)}
                    className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 px-2 py-1 text-[10px] font-bold text-[#00026E] cursor-pointer shrink-0"
                  >
                    {copiedKey === 'mfs-merchant' ? (
                      <><Check className="h-3 w-3 text-emerald-600" /> Copied</>
                    ) : (
                      <><Copy className="h-3 w-3" /> Copy</>
                    )}
                  </button>
                </div>

                {/* Guided Mode Toggle */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    { id: 'prompt' as const, title: 'Merchant Prompt', sub: 'Coming Soon · Automated Push' },
                    { id: 'trxid' as const, title: 'Enter Paid TrxID', sub: 'Submit TrxID & Payment Slip' },
                  ].map((modeOpt) => {
                    const active = mfsMode === modeOpt.id;
                    const isPrompt = modeOpt.id === 'prompt';
                    return (
                      <button
                        key={modeOpt.id}
                        type="button"
                        data-selected={active ? 'true' : 'false'}
                        onClick={() => {
                          setMfsMode(modeOpt.id);
                          setError('');
                        }}
                        className={`mti-option-card rounded-xl border px-2.5 py-2.5 text-left cursor-pointer ${
                          active
                            ? isPrompt
                              ? 'bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 text-white border-amber-600 shadow-sm'
                              : 'bg-gradient-to-r from-[#00026E] via-[#1338B8] to-[#0891B2] text-white border-[#00026E] shadow-sm'
                            : 'bg-white/90 text-slate-700 border-indigo-200/70'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="text-xs font-extrabold leading-tight">{modeOpt.title}</span>
                          {isPrompt && (
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[8.5px] font-extrabold uppercase tracking-tight whitespace-nowrap shrink-0 ${
                                active
                                  ? 'bg-white text-amber-700'
                                  : 'bg-amber-100 text-amber-800 border border-amber-200'
                              }`}
                            >
                              COMING SOON
                            </span>
                          )}
                        </div>
                        <span className={`block text-[10px] mt-1 ${active ? 'text-white/90' : 'text-slate-500'}`}>
                          {modeOpt.sub}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {promptBlocked ? (
                  <div className="mti-panel-enter rounded-2xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 via-orange-50 to-rose-50 p-4 space-y-3 shadow-xs">
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <p className="text-xs font-extrabold text-amber-950">
                          {activeMethodObj?.label} Merchant Prompt is Coming Soon!
                        </p>
                        <p className="text-[11px] text-amber-900 leading-relaxed">
                          Direct Merchant Prompt is not enabled right now. Please select{' '}
                          <strong>Enter Paid TrxID</strong> beside Merchant Prompt, send your payment to Merchant Wallet{' '}
                          <strong className="font-mono">{mfsTheme.merchantCode}</strong>, and submit your{' '}
                          <strong>TrxID</strong> along with your <strong>Transaction Slip</strong> for verification.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setMfsMode('trxid');
                        setError('');
                      }}
                      className="mti-btn-colorful mti-cta-sheen w-full rounded-xl py-2.5 px-4 text-xs font-extrabold text-[#00026E] cursor-pointer"
                    >
                      Switch to Enter Paid TrxID →
                    </button>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                        Registered {activeMethodObj?.label} Mobile Number *
                      </label>
                      <div className="mti-field-box mti-input-colorful min-h-[48px] rounded-xl px-3.5 py-2.5 flex items-center gap-2">
                        <Smartphone
                          className="h-4 w-4 shrink-0"
                          style={{ color: mfsTheme.accent }}
                        />
                        <input
                          type="tel"
                          required
                          value={walletPhone}
                          onChange={(e) => setWalletPhone(e.target.value)}
                          placeholder="+880 17XX-XXXXXX"
                          className="w-full text-sm font-mono font-bold text-[#00026E] bg-transparent outline-none focus:shadow-none"
                        />
                      </div>
                    </div>

                    <div className="mti-panel-enter">
                      <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                        {activeMethodObj?.label} Paid Transaction ID (TrxID) *
                      </label>
                      <div className="mti-field-box mti-input-colorful min-h-[48px] rounded-xl px-3.5 py-2.5 flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                        <input
                          type="text"
                          required
                          value={mfsTrxId}
                          onChange={(e) => setMfsTrxId(e.target.value.toUpperCase())}
                          placeholder="e.g. BGH7X92KL0"
                          className="w-full text-sm font-mono font-bold uppercase text-[#00026E] bg-transparent outline-none focus:shadow-none"
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Shared Payment Transaction Slip Uploader (MFS TrxID, NPSB, Net Banking, 0% EMI, Card) */}
            {selectedMethod !== 'wallet' && !promptBlocked && (
              <div className="mti-panel-enter rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 via-white to-cyan-50/60 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-xs font-extrabold text-[#00026E] inline-flex items-center gap-1.5">
                    <Upload className="h-4 w-4 text-indigo-600" />
                    Payment Transaction Slip (Screenshot / PDF){slipRequiredNow ? ' *' : ' (Optional)'}
                  </label>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase whitespace-nowrap shrink-0 ${
                      paymentSlipDataUrl
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                        : slipRequiredNow
                          ? 'bg-amber-100 text-amber-800 border border-amber-200'
                          : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {paymentSlipDataUrl ? 'Slip Ready' : slipRequiredNow ? 'Required Proof' : 'Optional'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  {isDepositMode
                    ? 'Upload your payment receipt or screenshot. Admin or Operations Manager will confirm your slip before crediting your Main Balance.'
                    : 'Upload your payment receipt or screenshot. Your booking stays in Processing until MTI Desk confirms the TrxID & slip.'}
                </p>

                <input
                  ref={slipInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif,application/pdf"
                  onChange={handleSlipFileChange}
                  className="hidden"
                  aria-label="Upload Payment Transaction Slip"
                />

                {!paymentSlipDataUrl ? (
                  <button
                    type="button"
                    disabled={slipUploading}
                    onClick={() => slipInputRef.current?.click()}
                    className="w-full rounded-xl border-2 border-dashed border-indigo-300 bg-white hover:border-[#00026E] hover:bg-indigo-50/50 py-3.5 px-4 flex items-center justify-center gap-2 text-xs font-extrabold text-[#00026E] transition-colors cursor-pointer"
                  >
                    {slipUploading ? (
                      <>
                        <InlineSpinner size="sm" tone="navy" />
                        <span>Optimizing Slip Proof...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="h-4 w-4 text-indigo-600" />
                        <span>Choose Transaction Slip Image or PDF</span>
                      </>
                    )}
                  </button>
                ) : (
                  <div className="rounded-xl bg-white border border-emerald-200 p-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {paymentSlipDataUrl.startsWith('data:application/pdf') ? (
                        <div className="h-11 w-11 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
                          <FileText className="h-5 w-5" />
                        </div>
                      ) : (
                        <img
                          src={paymentSlipDataUrl}
                          alt={paymentSlipName || 'Payment Slip Preview'}
                          className="h-11 w-11 rounded-lg object-cover border border-slate-200 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[#00026E] truncate">
                          {paymentSlipName || 'transaction-slip'}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            setSlipViewerData({
                              title: 'Attached Payment Slip Preview',
                              paymentMethod: activeMethodObj?.label,
                              paymentTrxId:
                                selectedMethod === 'npsb' || selectedMethod === 'netbanking'
                                  ? bankTrxRef
                                  : isMfsMethod
                                    ? mfsTrxId
                                    : cardOrEmiTrxId,
                              slipDataUrl: paymentSlipDataUrl,
                              slipName: paymentSlipName,
                              amountLabel: formatPrice(computedPayable, target?.currency),
                              verificationStatus: 'processing',
                            })
                          }
                          className="text-[11px] font-bold text-indigo-700 hover:underline cursor-pointer"
                        >
                          Preview Full Slip
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => slipInputRef.current?.click()}
                        className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-bold text-[#00026E] cursor-pointer"
                      >
                        Replace
                      </button>
                      <button
                        type="button"
                        onClick={handleClearSlip}
                        title="Remove slip"
                        aria-label="Remove uploaded slip"
                        className="rounded-lg border border-rose-200 bg-rose-50 p-1.5 text-rose-600 hover:bg-rose-100 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="pt-4 border-t border-indigo-200/70 flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStatusScreen('cancelled')}
                className="mti-option-card rounded-xl border border-indigo-200 bg-white hover:border-[#00026E] px-5 py-3.5 text-xs font-extrabold text-slate-700 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || promptBlocked}
                className="mti-btn-colorful mti-cta-sheen flex-1 rounded-xl py-3.5 text-sm font-extrabold text-[#00026E] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55 whitespace-nowrap shrink-0 shadow-md"
              >
                {submitting ? <InlineSpinner size="sm" tone="navy" /> : <ShieldCheck className="h-4 w-4" />}
                <span>
                  {promptBlocked
                    ? 'Select Enter Paid TrxID to Continue'
                    : submitting
                      ? isDepositMode
                        ? 'Submitting Deposit Proof...'
                        : selectedMethod === 'wallet'
                          ? 'Authorizing Main Balance...'
                          : 'Submitting Payment Proof...'
                      : isDepositMode
                        ? `Submit ${formatPrice(depositAmountUsd)} Deposit Proof`
                        : selectedMethod === 'wallet'
                          ? `Confirm & Issue (${formatPrice(computedPayable, target?.currency)})`
                          : `Submit Payment Proof (${formatPrice(computedPayable, target?.currency)})`}
                </span>
              </button>
            </div>
          </form>

          {/* Right Summary Card + Optional Secret/Public Promo Box */}
          <aside className="lg:col-span-3 space-y-4">
            {isDepositMode ? (
              <div className="mti-fare-list-bg rounded-2xl border border-indigo-200/80 p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between border-b border-indigo-200/60 pb-2.5">
                  <h3 className="text-sm font-extrabold text-[#00026E]">Deposit Summary</h3>
                  <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold uppercase text-amber-800 whitespace-nowrap shrink-0">
                    Desk Verified
                  </span>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Current Main Balance</span>
                    <span className="font-bold tabular-nums text-slate-800">{formatPrice(walletBalance)}</span>
                  </div>
                  <div className="flex justify-between text-amber-700 font-bold">
                    <span>Deposit Request</span>
                    <span className="tabular-nums">+{formatPrice(depositAmountUsd)}</span>
                  </div>
                  <div className="pt-2.5 border-t border-indigo-200 flex justify-between items-center font-extrabold text-[#00026E] text-sm">
                    <span>After Approval</span>
                    <span className="mti-price-box-animated tabular-nums rounded-lg px-2.5 py-1">
                      {formatPrice(walletBalance + depositAmountUsd)}
                    </span>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed">
                  Submitted deposits enter <strong>Processing</strong> and are added to your Main Balance as soon as Admin or Operations Manager confirms your TrxID &amp; Transaction Slip.
                </p>
              </div>
            ) : target ? (
              <div className="mti-fare-list-bg rounded-2xl border border-indigo-200/80 p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between border-b border-indigo-200/60 pb-2.5">
                  <h3 className="text-sm font-extrabold text-[#00026E]">Order Summary</h3>
                  <span className="rounded-md bg-[#00026E]/8 px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#00026E]">
                    {target.bookingType}
                  </span>
                </div>

                <div>
                  <p className="text-xs font-extrabold text-[#00026E]">{target.title}</p>
                  {target.subtitle && (
                    <p className="text-[11px] text-slate-500 mt-0.5">{target.subtitle}</p>
                  )}
                  {target.checkInDate && (
                    <p className="text-[11px] text-slate-600 mt-1.5 font-medium">
                      Schedule: {target.checkInDate}
                      {target.checkOutDate ? ` → ${target.checkOutDate}` : ''}
                    </p>
                  )}
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Travelers: <strong className="text-slate-700">{target.travelersCount}</strong>
                  </p>
                </div>

                {draftBooking && (
                  <div className="rounded-xl bg-white/80 border border-indigo-200/70 p-3 space-y-2">
                    <label className="text-[11px] font-bold text-[#00026E] flex items-center gap-1">
                      <Tag className="h-3 w-3" /> Promo / VIP Code
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value)}
                        placeholder="Enter code"
                        className="mti-field-box mti-input-colorful flex-1 min-w-0 min-h-[42px] rounded-xl px-2.5 py-1.5 text-xs uppercase font-mono font-bold text-[#00026E]"
                      />
                      <button
                        type="button"
                        onClick={handleApplyPromo}
                        className="rounded-xl bg-gradient-to-r from-[#00026E] to-[#1338B8] hover:brightness-110 px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Apply
                      </button>
                    </div>
                    {promoStatus && (
                      <p className={`text-[11px] font-semibold ${appliedPromo ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {promoStatus}
                      </p>
                    )}
                  </div>
                )}

                <div className="pt-3 border-t border-indigo-200/60 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Base Fare</span>
                    <span className="tabular-nums font-semibold">
                      {formatPrice(target.baseAmount, target.currency)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Fees &amp; Taxes</span>
                    <span className="tabular-nums font-semibold">
                      {formatPrice(target.markupAmount + target.taxAmount, target.currency)}
                    </span>
                  </div>
                  {computedDiscount > 0 && (
                    <div className="flex justify-between text-emerald-700 font-bold">
                      <span>
                        Promo {(appliedPromo?.code || target.promoCode) ? `(${appliedPromo?.code || target.promoCode})` : ''}
                      </span>
                      <span className="tabular-nums">
                        -{formatPrice(computedDiscount, target.currency)}
                      </span>
                    </div>
                  )}
                  <div className="pt-2.5 border-t border-indigo-200 flex justify-between items-center font-extrabold text-[#00026E] text-sm">
                    <span>Total Payable</span>
                    <span className="mti-price-box-animated tabular-nums rounded-lg px-2.5 py-1">
                      {formatPrice(computedPayable, target.currency)}
                    </span>
                  </div>
                </div>

                {onSwitchToDeposit && (
                  <div className="rounded-xl bg-emerald-50/90 border border-emerald-200 p-3 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="block text-[10px] font-bold uppercase text-emerald-700">Main Balance</span>
                      <strong className="font-mono text-emerald-950">{formatPrice(walletBalance)}</strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSwitchToDeposit(Math.max(25, Math.ceil(computedPayable - walletBalance)))}
                      className="mti-option-card rounded-lg bg-white border border-emerald-300 px-2.5 py-1 text-[11px] font-extrabold text-emerald-800 cursor-pointer"
                    >
                      + Add Deposit
                    </button>
                  </div>
                )}
              </div>
            ) : null}

            <div className="mti-fare-list-bg rounded-xl border border-indigo-200/80 p-3.5 text-[11px] text-slate-600 flex items-start gap-2.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span className="leading-relaxed">
                Protected by PCI-DSS compliant encryption across VISA, Mastercard, AMEX, DBBL Nexus, MFS, and global bank cards.
              </span>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
