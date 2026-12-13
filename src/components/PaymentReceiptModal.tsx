import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BadgeCheck,
  Calendar,
  Check,
  Copy,
  Download,
  FileText,
  MapPin,
  Plane,
  Printer,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import flightReceiptCover from '../assets/images/hero_aviation_lounge_1796657925060.jpg';
import hotelReceiptCover from '../assets/images/dest_dubai_hotel_1796657924950.jpg';
import tourReceiptCover from '../assets/images/hero_gozayaan_ocean_1796659113329.jpg';
import giftReceiptCover from '../assets/images/giftcard_luxury_gold_1796662525272.jpg';
import {
  extractPaymentTransactionRef,
  getCustomerTicketDisplay,
  getTicketServiceSummaryMeta,
  resolvePaymentBrandKey,
} from '../lib/businessLogic.ts';
import { downloadETicketPdf } from '../lib/eticketPdf.ts';
import { triggerSmartPrint } from '../lib/pdfDelivery.ts';
import { downloadPaymentReceiptPdf } from '../lib/receiptPdf.ts';
import { resolveAirlineCodeForBooking } from '../lib/iataDirectory.ts';
import type { Booking, BusinessSettings, CurrencyCode } from '../lib/types.ts';
import { AirlineLogo } from './AirlineLogo.tsx';
import { AirlineVerificationPanel } from './AirlineVerificationPanel.tsx';
import { MTIAirlineLogo } from './BrandEmblems.tsx';
import { PaymentLogo } from './PaymentLogos.tsx';

function formatReadableDate(raw?: string): string {
  if (!raw) return 'TBD';
  const match = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    }
  }
  const dt = new Date(raw);
  if (!Number.isNaN(dt.getTime())) {
    return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  return raw;
}

function formatReceiptTimestamp(raw?: string | number): string {
  if (raw === undefined || raw === null || raw === '') return 'Issued Now';
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) return String(raw);
  return dt.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function resolveCoverImage(type: Booking['bookingType']): string {
  if (type === 'hotel') return hotelReceiptCover;
  if (type === 'tour' || type === 'package') return tourReceiptCover;
  if (type === 'giftcard') return giftReceiptCover;
  return flightReceiptCover;
}

function resolveStampBadge(booking: Booking): {
  label: string;
  sublabel: string;
  pillClass: string;
  sealClass: string;
} {
  if (booking.paymentStatus === 'refunded') {
    return {
      label: 'REFUNDED',
      sublabel: 'Settlement Returned',
      pillClass: 'bg-sky-50 text-sky-900 border-sky-200',
      sealClass: 'border-sky-300/90 bg-sky-500/20 text-sky-100',
    };
  }
  if (booking.status === 'cancelled') {
    return {
      label: 'VOID / CANCELLED',
      sublabel: 'Closed Reservation',
      pillClass: 'bg-rose-50 text-rose-800 border-rose-200',
      sealClass: 'border-rose-300/90 bg-rose-500/20 text-rose-100',
    };
  }
  if (booking.paymentStatus === 'paid') {
    return {
      label: 'PAID & SETTLED',
      sublabel: 'Official Money Receipt',
      pillClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      sealClass: 'border-emerald-300/90 bg-emerald-500/25 text-emerald-50',
    };
  }
  return {
    label: 'PAYMENT PENDING',
    sublabel: 'Awaiting Settlement',
    pillClass: 'bg-amber-50 text-amber-800 border-amber-200',
    sealClass: 'border-amber-300/90 bg-amber-500/25 text-amber-50',
  };
}

interface PaymentReceiptSlipBodyProps {
  booking: Booking;
  settings: BusinessSettings;
  currency: CurrencyCode;
  formatPrice: (usdAmount: number, sourceCurrency?: CurrencyCode) => string;
  onPayNow?: (booking: Booking) => void;
  compact?: boolean;
}

export function PaymentReceiptSlipBody({
  booking,
  settings,
  currency,
  formatPrice,
  onPayNow,
  compact = false,
}: PaymentReceiptSlipBodyProps) {
  const [copiedField, setCopiedField] = useState('');
  const brandKey = resolvePaymentBrandKey(booking.paymentMethod);
  const trxRef = extractPaymentTransactionRef(booking.notes);
  const ticketInfo = getCustomerTicketDisplay(booking);
  const stamp = resolveStampBadge(booking);
  const afterSalesMeta = getTicketServiceSummaryMeta(booking);
  const coverSrc = resolveCoverImage(booking.bookingType);
  const airlineCode = resolveAirlineCodeForBooking({
    title: booking.title,
    subtitle: booking.subtitle,
    provider: booking.provider,
  });

  const stepCount =
    booking.paymentStatus === 'paid'
      ? ticketInfo.isReady
        ? 4
        : 3
      : booking.paymentMethod
        ? 2
        : 1;

  const serviceFee = Number(booking.ticketServiceFee || 0);
  const netSettledDisplay =
    booking.paymentStatus === 'refunded'
      ? Math.max(0, Number(booking.totalAmount || 0) - serviceFee)
      : Number(booking.totalAmount || 0);

  const handleCopy = (key: string, val: string) => {
    void navigator.clipboard?.writeText(val);
    setCopiedField(key);
    setTimeout(() => setCopiedField(''), 1800);
  };

  return (
    <div data-mti-printable="true" className="space-y-4 text-left">
      {/* Animated Illustrated Travel & Money Receipt Cover Banner */}
      <div className="relative rounded-2xl overflow-hidden border border-[#00026E]/15 shadow-sm">
        <img
          src={coverSrc}
          alt={`${booking.bookingType} settlement receipt cover`}
          className={`w-full object-cover ${compact ? 'h-36 sm:h-40' : 'h-40 sm:h-48'}`}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#00026E]/95 via-[#00026E]/80 to-[#0B1D8F]/55" />

        <div className="absolute inset-0 p-4 sm:p-5 flex flex-col justify-between text-white">
          <div className="flex items-start justify-between gap-3">
            <MTIAirlineLogo light compact brandShortName={settings.brandShortName || 'MTI'} />

            {/* Spring-Animated Official Stamp Seal */}
            <motion.div
              initial={{ opacity: 0, scale: 1.3, rotate: -14 }}
              animate={{ opacity: 1, scale: 1, rotate: -5 }}
              transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.1 }}
              className={`rounded-xl border-2 border-dashed px-3 py-1.5 text-center backdrop-blur-xs shadow-sm ${stamp.sealClass}`}
            >
              <span className="flex items-center justify-center gap-1 text-[10px] font-black uppercase tracking-widest">
                <BadgeCheck className="h-3.5 w-3.5" />
                {stamp.label}
              </span>
              <span className="block text-[9px] font-semibold opacity-90">{stamp.sublabel}</span>
            </motion.div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#FCCD03] flex items-center gap-1">
                <Sparkles className="h-3 w-3" /> Official Money Receipt · RCPT-{booking.bookingRef}
              </p>
              <h3 className="text-base sm:text-lg font-extrabold leading-tight mt-0.5 line-clamp-1">
                {booking.title}
              </h3>
              <p className="text-[11px] text-blue-100/90 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3 text-[#FCCD03]" />
                  {booking.origin ? `${booking.origin} → ${booking.destination}` : booking.destination}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3 w-3 text-[#FCCD03]" />
                  {formatReadableDate(booking.checkInDate)}
                  {booking.checkOutDate ? ` → ${formatReadableDate(booking.checkOutDate)}` : ''}
                </span>
              </p>
            </div>

            <div className="text-right">
              <span className="text-[10px] font-bold uppercase tracking-wider text-blue-200 block">
                {booking.paymentStatus === 'paid'
                  ? 'Settled Amount'
                  : booking.paymentStatus === 'refunded'
                    ? 'Net Refundable'
                    : 'Payable Amount'}
              </span>
              <span className="text-xl sm:text-2xl font-extrabold text-[#FCCD03] tabular-nums">
                {formatPrice(netSettledDisplay, booking.currency)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Animated Settlement Lifecycle Stepper */}
      <div className="mti-fare-list-bg rounded-xl border border-indigo-200/80 p-3.5 sm:p-4 space-y-2.5">
        <div className="flex items-center justify-between text-[11px] font-bold text-[#00026E]">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Settlement Verification Lifecycle
          </span>
          <span className="tabular-nums">Stage {stepCount} of 4</span>
        </div>
        <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
          <motion.div
            className="h-full bg-gradient-to-r from-[#00026E] via-[#1D4ED8] to-emerald-500 rounded-full"
            initial={{ width: 0 }}
            animate={{ width: `${(stepCount / 4) * 100}%` }}
            transition={{ duration: 0.55, ease: 'easeOut' }}
          />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] font-bold">
          {[
            ['1. Order Created', stepCount >= 1],
            ['2. Channel Verified', stepCount >= 2],
            ['3. Money Settled', stepCount >= 3],
            ['4. Ticket / Voucher Ready', stepCount >= 4],
          ].map(([lbl, active]) => (
            <div key={String(lbl)} className={`flex items-center gap-1 ${active ? 'text-[#00026E]' : 'text-slate-400'}`}>
              <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${active ? 'bg-emerald-500' : 'bg-slate-300'}`} />
              <span>{String(lbl)}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Payment Channel + Traveler & Carrier Crest Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22 }}
          className="mti-fare-list-bg rounded-xl border border-indigo-200/80 p-3.5 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Payment Channel &amp; Slip
            </span>
            <span className={`px-2 py-0.5 rounded border text-[10px] font-extrabold uppercase ${stamp.pillClass}`}>
              {stamp.label}
            </span>
          </div>
          <div className="flex items-center gap-2.5">
            <PaymentLogo id={brandKey} size="md" />
            <div className="min-w-0">
              <p className="font-extrabold text-[#00026E] truncate">
                {booking.paymentMethod || 'Pending Gateway Selection'}
              </p>
              {trxRef ? (
                <button
                  type="button"
                  onClick={() => handleCopy('receipt-trx', trxRef)}
                  className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  {trxRef}
                  {copiedField === 'receipt-trx' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                </button>
              ) : (
                <span className="text-[11px] text-slate-500 block">
                  {formatReceiptTimestamp(booking.updatedAt || booking.createdAt)}
                </span>
              )}
            </div>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, delay: 0.04 }}
          className="mti-fare-list-bg rounded-xl border border-indigo-200/80 p-3.5 space-y-2"
        >
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
            Traveler &amp; Issuing Carrier
          </span>
          <div className="flex items-center gap-2.5">
            {booking.bookingType === 'flight' ? (
              <AirlineLogo code={airlineCode} name={booking.title} size="sm" className="shrink-0" />
            ) : (
              <span className="h-9 w-9 rounded-lg bg-[#00026E]/10 text-[#00026E] flex items-center justify-center shrink-0">
                <Plane className="h-4 w-4" />
              </span>
            )}
            <div className="min-w-0">
              <p className="font-extrabold text-slate-900 truncate">{booking.customerName}</p>
              <p className="text-[11px] text-slate-500 truncate">{booking.customerEmail}</p>
              <p className="text-[11px] text-slate-600 inline-flex items-center gap-1">
                <Users className="h-3 w-3 text-[#00026E]" />
                {booking.travelersCount} Traveler{booking.travelersCount > 1 ? 's' : ''} · Ref{' '}
                <strong className="font-mono text-[#00026E]">{booking.bookingRef}</strong>
              </p>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Active After-Sales Request / Resolution Notice */}
      {afterSalesMeta && (
        <div className={`rounded-xl border p-3.5 text-xs space-y-1.5 ${afterSalesMeta.badgeClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-extrabold uppercase tracking-wider text-[11px]">
              After-Sales Update: {afterSalesMeta.headline}
            </span>
            {serviceFee > 0 && (
              <span className="font-mono font-extrabold">
                Service/Penalty Fee: {formatPrice(serviceFee, booking.currency)}
              </span>
            )}
          </div>
          {booking.ticketServiceReason && (
            <p className="text-xs opacity-90">
              <strong>Request Note:</strong> {booking.ticketServiceReason}
            </p>
          )}
          {booking.ticketServiceReissueDate && (
            <p className="text-xs font-bold">
              Requested Reissue Schedule: {formatReadableDate(booking.ticketServiceReissueDate)}
              {booking.ticketServiceReissueReturnDate
                ? ` → ${formatReadableDate(booking.ticketServiceReissueReturnDate)}`
                : ''}
            </p>
          )}
          {booking.ticketServiceDeskNote && (
            <p className="text-xs font-semibold">
              <strong>MTI Desk Resolution:</strong> {booking.ticketServiceDeskNote}
            </p>
          )}
        </div>
      )}

      {/* Itemized Financial Settlement Ledger */}
      <div className="mti-fare-list-bg rounded-xl border border-indigo-200/80 p-4 space-y-2 text-xs">
        <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
          <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
            Itemized Money Receipt Ledger
          </span>
          <span className="font-mono text-[10px] text-slate-500">
            {formatReceiptTimestamp(booking.updatedAt || booking.createdAt)}
          </span>
        </div>
        <div className="flex justify-between text-slate-600">
          <span>Base Fare / Package Rate</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {formatPrice(booking.baseAmount, booking.currency)}
          </span>
        </div>
        <div className="flex justify-between text-slate-600">
          <span>Service Fee, Add-ons &amp; Processing</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {formatPrice(booking.markupAmount, booking.currency)}
          </span>
        </div>
        <div className="flex justify-between text-slate-600">
          <span>Taxes &amp; Airport Surcharges</span>
          <span className="font-mono font-semibold text-slate-900 tabular-nums">
            {formatPrice(booking.taxAmount, booking.currency)}
          </span>
        </div>
        {(booking.discountAmount ?? 0) > 0 && (
          <div className="flex justify-between text-emerald-700 font-bold">
            <span>Promo Discount {booking.promoCode ? `(${booking.promoCode})` : ''}</span>
            <span className="font-mono tabular-nums">
              -{formatPrice(booking.discountAmount ?? 0, booking.currency)}
            </span>
          </div>
        )}
        {serviceFee > 0 && (
          <div className="flex justify-between text-amber-800 font-bold">
            <span>Void / Refund / Reissue Desk Fee</span>
            <span className="font-mono tabular-nums">
              {booking.paymentStatus === 'refunded' ? '-' : '+'}
              {formatPrice(serviceFee, booking.currency)}
            </span>
          </div>
        )}
        <div className="flex justify-between pt-2.5 border-t border-slate-200 text-sm font-extrabold text-[#00026E]">
          <span>
            {booking.paymentStatus === 'paid'
              ? 'Total Settled'
              : booking.paymentStatus === 'refunded'
                ? 'Net Refundable Value'
                : 'Total Payable'}
          </span>
          <span className="font-mono tabular-nums">{formatPrice(netSettledDisplay, booking.currency)}</span>
        </div>
      </div>

      {!compact && booking.notes && (
        <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-700">
          <span className="text-[10px] font-bold uppercase text-slate-400 block mb-1">
            Gateway Audit &amp; Remarks
          </span>
          {booking.notes}
        </div>
      )}

      {(booking.bookingType === 'flight' || ticketInfo.isReady) && (
        <AirlineVerificationPanel
          booking={booking}
          compact
          onDownloadPdf={(withPrice) =>
            void downloadETicketPdf(booking, settings, {
              withPrice,
              displayCurrency: currency,
              exchangeRateBdt: settings.exchangeRateBdt || 120,
            })
          }
        />
      )}

      {!compact && (
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100 print:hidden">
          {booking.paymentStatus === 'unpaid' && booking.status !== 'cancelled' && onPayNow && (
            <button
              type="button"
              onClick={() => onPayNow(booking)}
              className="mti-btn-colorful mti-cta-sheen px-4 py-2 rounded-xl text-xs font-extrabold text-[#00026E] cursor-pointer whitespace-nowrap shrink-0"
            >
              Complete Payment Now
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              void downloadPaymentReceiptPdf(booking, settings, {
                displayCurrency: currency,
                exchangeRateBdt: settings.exchangeRateBdt || 120,
              })
            }
            className="mti-btn-colorful mti-cta-sheen px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 hover:brightness-110 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
          >
            <Download className="h-3.5 w-3.5" /> Official E-Receipt PDF
          </button>
          <button
            type="button"
            onClick={() =>
              void downloadETicketPdf(booking, settings, {
                withPrice: true,
                displayCurrency: currency,
                exchangeRateBdt: settings.exchangeRateBdt || 120,
              })
            }
            className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#00026E] via-[#1338B8] to-[#0284C7] hover:brightness-110 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" /> {ticketInfo.isReady ? 'E-Ticket PDF' : 'Booking PDF'} (Price)
          </button>
          <button
            type="button"
            onClick={() =>
              void downloadETicketPdf(booking, settings, {
                withPrice: false,
                displayCurrency: currency,
                exchangeRateBdt: settings.exchangeRateBdt || 120,
              })
            }
            className="mti-option-card px-3.5 py-2 rounded-xl border border-indigo-200 bg-white text-[#00026E] hover:bg-blue-50/70 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileText className="h-3.5 w-3.5" /> {ticketInfo.isReady ? 'E-Ticket' : 'Booking'} (No Price)
          </button>
          <button
            type="button"
            onClick={() =>
              void triggerSmartPrint({
                title: `Official E-Receipt (${booking.bookingRef})`,
                booking,
                settings,
                currency,
                mode: 'receipt',
              })
            }
            className="mti-option-card px-3.5 py-2 rounded-xl border border-indigo-200 bg-white text-slate-700 hover:bg-blue-50/70 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="h-3.5 w-3.5" /> Print Slip
          </button>
        </div>
      )}
    </div>
  );
}

interface PaymentReceiptModalProps {
  booking: Booking | null;
  settings: BusinessSettings;
  currency: CurrencyCode;
  formatPrice: (usdAmount: number, sourceCurrency?: CurrencyCode) => string;
  onClose: () => void;
  onPayNow?: (booking: Booking) => void;
}

export function PaymentReceiptModal({
  booking,
  settings,
  currency,
  formatPrice,
  onClose,
  onPayNow,
}: PaymentReceiptModalProps) {
  const [copiedRef, setCopiedRef] = useState(false);

  useEffect(() => {
    if (!booking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [booking, onClose]);

  const receiptPortalNode = (
    <AnimatePresence>
      {booking && (
        <motion.div
          key="payment-receipt-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="payment-receipt-modal-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[85] bg-slate-950/65 backdrop-blur-[3px] flex items-center justify-center p-3 sm:p-5 overflow-hidden"
          onClick={onClose}
        >
          <motion.div
            key={`payment-receipt-modal-${booking.id}`}
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 14 }}
            transition={{ type: 'spring', stiffness: 330, damping: 26 }}
            onClick={(e) => e.stopPropagation()}
            className="mti-modal-colorful w-full max-w-2xl rounded-2xl shadow-2xl max-h-[90dvh] flex flex-col overflow-hidden"
          >
            <div className="mti-colorful-top-ribbon shrink-0 print:hidden" aria-hidden="true" />
            <div className="mti-drawer-header-colorful text-white px-6 py-4 flex items-center justify-between gap-4 shrink-0 print:hidden">
              <div className="min-w-0 relative z-10">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(booking.bookingRef);
                      setCopiedRef(true);
                      setTimeout(() => setCopiedRef(false), 1600);
                    }}
                    className="inline-flex items-center gap-1 font-mono text-xs font-extrabold text-[#FCCD03] hover:underline cursor-pointer"
                  >
                    {booking.bookingRef}
                    {copiedRef ? <Check className="h-3 w-3 text-emerald-300" /> : <Copy className="h-3 w-3 text-blue-200" />}
                  </button>
                  <span className="rounded bg-[#FCCD03] px-2 py-0.5 text-[10px] font-extrabold text-[#00026E] uppercase">
                    Money Receipt
                  </span>
                </div>
                <h2 id="payment-receipt-modal-title" className="text-lg font-extrabold text-white mt-0.5">
                  Payment Slip &amp; Settlement Receipt
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close payment receipt modal"
                onClick={onClose}
                className="relative z-10 p-2 rounded-xl text-blue-100 hover:bg-white/15 hover:text-white cursor-pointer shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6">
              <PaymentReceiptSlipBody
                booking={booking}
                settings={settings}
                currency={currency}
                formatPrice={formatPrice}
                onPayNow={(bk) => {
                  onClose();
                  onPayNow?.(bk);
                }}
              />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(receiptPortalNode, document.body) : receiptPortalNode;
}
