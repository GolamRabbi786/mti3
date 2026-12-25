import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Calculator,
  CalendarClock,
  CheckCircle2,
  Lock,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Ticket,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  buildNormalizedPassengerTicketRows,
  formatCombinedPassengerTickets,
  formatUserFacingError,
  getCustomerTicketDisplay,
  getTicketServiceSummaryMeta,
  hasBookingTicketAndPnr,
  sanitizeBookingPassengers,
} from '../lib/businessLogic.ts';
import { persistDeskBookingUpdate } from '../lib/firestoreService.ts';
import { resolveAirlineCodeForBooking } from '../lib/iataDirectory.ts';
import type {
  Booking,
  BookingPassenger,
  CurrencyCode,
  TicketServiceStatus,
  TicketServiceType,
} from '../lib/types.ts';
import { AirlineLogo } from './AirlineLogo.tsx';
import { AnimatedSelectField, FieldDatePicker } from './AnimatedFormControls.tsx';
import { InlineSpinner } from './BrandEmblems.tsx';
import { PassengerTicketsEditor } from './PassengerTicketsEditor.tsx';

function formatReadableDate(raw?: string): string {
  if (!raw) return 'TBD';
  const match = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    }
  }
  return raw;
}

interface DeskTicketServiceModalProps {
  booking: Booking | null;
  roleLabel: string;
  formatPrice: (usdAmount: number, sourceCurrency?: CurrencyCode) => string;
  onClose: () => void;
  onSaved: (updated: Booking) => void;
}

export function DeskTicketServiceModal({
  booking,
  roleLabel,
  formatPrice,
  onClose,
  onSaved,
}: DeskTicketServiceModalProps) {
  const [serviceType, setServiceType] = useState<TicketServiceType>('refund');
  const [serviceStatus, setServiceStatus] = useState<TicketServiceStatus>('processing');
  const [serviceFee, setServiceFee] = useState<number>(0);
  const [deskNote, setDeskNote] = useState('');
  const [reissueDate, setReissueDate] = useState('');
  const [reissueReturnDate, setReissueReturnDate] = useState('');
  const [applyToSchedule, setApplyToSchedule] = useState(true);
  const [settleAsRefunded, setSettleAsRefunded] = useState(true);
  const [resPnr, setResPnr] = useState('');
  const [airPnr, setAirPnr] = useState('');
  const [ticketNum, setTicketNum] = useState('');
  const [passengersDraft, setPassengersDraft] = useState<BookingPassenger[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!booking) return;
    const nextType: TicketServiceType =
      booking.ticketServiceType && booking.ticketServiceType !== 'none'
        ? booking.ticketServiceType
        : 'reissue';
    const nextStatus: TicketServiceStatus =
      booking.ticketServiceStatus && booking.ticketServiceStatus !== 'none'
        ? booking.ticketServiceStatus
        : 'processing';
    const normalizedPax = buildNormalizedPassengerTicketRows(booking);
    setServiceType(nextType);
    setServiceStatus(nextStatus);
    setServiceFee(Number(booking.ticketServiceFee ?? 0));
    setDeskNote(booking.ticketServiceDeskNote ?? '');
    setReissueDate(booking.ticketServiceReissueDate || booking.checkInDate || '');
    setReissueReturnDate(booking.ticketServiceReissueReturnDate || booking.checkOutDate || '');
    setResPnr(booking.reservationPnr ?? '');
    setAirPnr(booking.airlinePnr ?? '');
    setPassengersDraft(normalizedPax);
    setTicketNum(formatCombinedPassengerTickets(normalizedPax, booking.ticketNumber ?? '', 400));
    setApplyToSchedule(true);
    setSettleAsRefunded(true);
    setError('');
  }, [booking]);

  useEffect(() => {
    if (!booking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [booking, saving, onClose]);

  const hasValidTicketAndPnrForRefund = Boolean(
    booking &&
      booking.paymentStatus === 'paid' &&
      hasBookingTicketAndPnr({
        ticketNumber: ticketNum.trim() || booking.ticketNumber,
        passengers: passengersDraft.length > 0 ? passengersDraft : booking.passengers,
        reservationPnr: resPnr.trim() || booking.reservationPnr,
        airlinePnr: airPnr.trim() || booking.airlinePnr,
      }),
  );

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!booking) return;
    setError('');

    const wantsRefundSettlement =
      (serviceType === 'void' || serviceType === 'refund') &&
      serviceStatus === 'completed' &&
      settleAsRefunded;
    if (wantsRefundSettlement && !hasValidTicketAndPnrForRefund) {
      setError('Refund settlement activates only after payment is Paid and both Ticket Number & Reservation/Airline PNR are issued.');
      return;
    }

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const updates: Parameters<typeof persistDeskBookingUpdate>[1] = {
        ticketServiceType: serviceType,
        ticketServiceStatus: serviceType === 'none' ? 'none' : serviceStatus,
        ticketServiceFee: Number.isFinite(Number(serviceFee)) ? Math.max(0, Number(serviceFee)) : 0,
        ticketServiceDeskNote: deskNote.trim(),
        ticketServiceReissueDate: serviceType === 'reissue' ? reissueDate : booking.ticketServiceReissueDate ?? '',
        ticketServiceReissueReturnDate:
          serviceType === 'reissue' ? reissueReturnDate : booking.ticketServiceReissueReturnDate ?? '',
        ticketServiceRequestedAt: booking.ticketServiceRequestedAt || nowIso,
        ticketServiceUpdatedAt: nowIso,
      };

      if (
        (serviceType === 'void' || serviceType === 'refund') &&
        serviceStatus === 'completed' &&
        settleAsRefunded &&
        hasValidTicketAndPnrForRefund
      ) {
        updates.status = 'cancelled';
        updates.paymentStatus = 'refunded';
      } else if (serviceType === 'reissue' && serviceStatus === 'completed') {
        updates.status = 'confirmed';
        if (applyToSchedule && reissueDate) {
          updates.checkInDate = reissueDate;
          if (reissueReturnDate) {
            updates.checkOutDate = reissueReturnDate;
          }
        }
        if (resPnr.trim()) updates.reservationPnr = resPnr.trim().toUpperCase();
        if (airPnr.trim()) updates.airlinePnr = airPnr.trim().toUpperCase();
        const cleanedPax = sanitizeBookingPassengers(passengersDraft);
        const combinedTkt = formatCombinedPassengerTickets(cleanedPax, ticketNum, 400);
        if (cleanedPax.some((p) => Boolean(p.ticketNumber?.trim()))) {
          updates.passengers = cleanedPax;
        }
        if (combinedTkt) {
          updates.ticketNumber = combinedTkt;
          updates.ticketDeliveryStatus = 'delivered';
          updates.ticketDeliveredAt = booking.ticketDeliveredAt || nowIso;
        }
      }

      const saved = await persistDeskBookingUpdate(booking, updates);
      onSaved(saved);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to update Void / Refund / Reissue decision.'));
    } finally {
      setSaving(false);
    }
  };

  const totalPaid = Number(booking?.totalAmount ?? 0);
  const netRefundEstimate = Math.max(0, totalPaid - Math.max(0, Number(serviceFee || 0)));
  const newAdjustedTotal = totalPaid + Math.max(0, Number(serviceFee || 0));

  const modalContent = (
    <AnimatePresence>
      {booking && (
        <motion.div
          key="desk-aftersales-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="desk-aftersales-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/65 backdrop-blur-[3px] p-3 sm:p-5 overflow-hidden"
          onClick={() => !saving && onClose()}
        >
          <motion.div
            key={`desk-aftersales-dialog-${booking.id}`}
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ type: 'spring', stiffness: 330, damping: 26 }}
            onClick={(e) => e.stopPropagation()}
            className="mti-modal-colorful w-full max-w-2xl rounded-2xl overflow-hidden max-h-[90dvh] flex flex-col shadow-2xl"
          >
            {/* Header */}
            <div className="mti-drawer-header-colorful text-white px-6 py-4 flex items-start justify-between gap-4 shrink-0">
              <div className="flex items-start gap-3 min-w-0 relative z-10">
                {booking.bookingType === 'flight' ? (
                  <div className="rounded-xl bg-white p-1 shrink-0">
                    <AirlineLogo
                      code={resolveAirlineCodeForBooking({
                        title: booking.title,
                        subtitle: booking.subtitle,
                        provider: booking.provider,
                      })}
                      name={booking.title}
                      size="sm"
                    />
                  </div>
                ) : (
                  <span className="h-10 w-10 rounded-xl bg-white/15 text-[#FCCD03] flex items-center justify-center shrink-0">
                    <RotateCcw className="h-5 w-5" />
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#FCCD03] flex items-center gap-1">
                    <Sparkles className="h-3 w-3" /> {roleLabel} · Ticket After-Sales Desk
                  </p>
                  <h2 id="desk-aftersales-title" className="text-lg font-extrabold mt-0.5">
                    Void, Refund &amp; Reissue Analysis
                  </h2>
                  <p className="text-xs text-blue-100 font-mono truncate">
                    {booking.bookingRef} · {booking.customerName} · {booking.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                aria-label="Close desk ticket service dialog"
                className="relative z-10 p-1.5 rounded-xl bg-white/10 hover:bg-white/25 text-white cursor-pointer shrink-0 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mti-fare-list-bg flex-1 min-h-0 overflow-y-auto p-6 space-y-5 text-xs">
              {/* Customer Request Snapshot + Live Analysis Metrics */}
              {(() => {
                const ticketInfo = getCustomerTicketDisplay(booking);
                const summaryMeta = getTicketServiceSummaryMeta(booking);
                return (
                  <div className="space-y-3">
                    <div className="rounded-xl bg-white/90 border border-slate-200 p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Reservation PNR</span>
                        <span className="font-mono font-extrabold text-[#00026E]">{ticketInfo.reservationPnr}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Airline PNR</span>
                        <span className="font-mono font-extrabold text-[#00026E]">{ticketInfo.airlinePnr}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">E-Ticket #</span>
                        <span className="font-mono font-extrabold text-emerald-700 break-all">{ticketInfo.ticketNumber}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Current Travel</span>
                        <span className="font-mono font-bold text-slate-800">
                          {formatReadableDate(booking.checkInDate)}
                        </span>
                      </div>
                    </div>

                    {summaryMeta && (
                      <div className={`rounded-xl border p-3.5 space-y-1 ${summaryMeta.badgeClass}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-extrabold uppercase tracking-wider">
                            Traveler Request: {summaryMeta.headline}
                          </span>
                          {booking.ticketServiceRequestedAt && (
                            <span className="font-mono text-[11px] opacity-85">
                              Requested {formatReadableDate(booking.ticketServiceRequestedAt)}
                            </span>
                          )}
                        </div>
                        {booking.ticketServiceReason && (
                          <p>
                            <strong>Traveler Reason:</strong> {booking.ticketServiceReason}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Financial Impact Calculator */}
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                      <div className="flex items-center gap-2">
                        <Calculator className="h-4 w-4 text-indigo-700 shrink-0" />
                        <div>
                          <span className="text-[10px] font-bold uppercase text-indigo-800 block">Booking Total Paid</span>
                          <strong className="text-sm font-extrabold text-[#00026E] tabular-nums">
                            {formatPrice(totalPaid, booking.currency)}
                          </strong>
                        </div>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-indigo-800 block">
                          Airline Penalty / Handling Fee
                        </span>
                        <strong className="text-sm font-extrabold text-amber-800 tabular-nums">
                          {formatPrice(Math.max(0, Number(serviceFee || 0)), booking.currency)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-indigo-800 block">
                          {serviceType === 'reissue' ? 'Revised Ticket Value' : 'Net Customer Refund'}
                        </span>
                        <strong className="text-sm font-extrabold text-emerald-700 tabular-nums">
                          {formatPrice(
                            serviceType === 'reissue' ? newAdjustedTotal : netRefundEstimate,
                            booking.currency,
                          )}
                        </strong>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Decision Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Service Classification
                  </label>
                  <AnimatedSelectField
                    ariaLabel="Service classification"
                    value={serviceType}
                    onChange={(v) => setServiceType(v as TicketServiceType)}
                    options={[
                      { value: 'void', label: 'Ticket Void', description: 'Same-day void prior to cut-off' },
                      { value: 'refund', label: 'Ticket Refund', description: 'Cancel & recover net fare' },
                      { value: 'reissue', label: 'Ticket Reissue', description: 'Date / flight modification' },
                      { value: 'none', label: 'Clear / None', description: 'Close & reset request' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Desk Workflow Status
                  </label>
                  <AnimatedSelectField
                    ariaLabel="Desk workflow status"
                    value={serviceStatus}
                    onChange={(v) => setServiceStatus(v as TicketServiceStatus)}
                    options={[
                      { value: 'requested', label: 'Requested', description: 'In traveler queue' },
                      { value: 'processing', label: 'Desk Analyzing', description: 'Checking airline fare rules' },
                      { value: 'approved', label: 'Approved', description: 'Quote & settlement cleared' },
                      {
                        value: 'completed',
                        label: 'Completed',
                        description: 'Processed with carrier',
                        disabled: (serviceType === 'void' || serviceType === 'refund') && !hasValidTicketAndPnrForRefund,
                        disabledReason: 'Requires Paid + Ticket # & PNR',
                      },
                      { value: 'rejected', label: 'Declined', description: 'Non-refundable / restricted' },
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                    Penalty / Handling Fee ({booking.currency})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={serviceFee}
                    onChange={(e) => setServiceFee(Math.max(0, Number(e.target.value)))}
                    className="mti-field-box w-full min-h-[42px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-extrabold text-[#00026E] tabular-nums"
                  />
                </div>
              </div>

              {/* Reissue Date Pickers & Updated PNR/Ticket Inputs */}
              {serviceType === 'reissue' && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <p className="font-extrabold text-[#00026E] flex items-center gap-1.5">
                    <CalendarClock className="h-4 w-4" /> Reissue Schedule &amp; Updated Ticket Credentials
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        New Departure Date
                      </label>
                      <FieldDatePicker
                        variant="travel"
                        ariaLabel="Reissue departure date"
                        value={reissueDate}
                        onChange={setReissueDate}
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">
                        New Return Date (Optional)
                      </label>
                      <FieldDatePicker
                        variant="travel"
                        ariaLabel="Reissue return date"
                        minDate={reissueDate || undefined}
                        value={reissueReturnDate}
                        onChange={setReissueReturnDate}
                        placeholder="Optional return date"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Reservation PNR</label>
                      <input
                        type="text"
                        value={resPnr}
                        onChange={(e) => setResPnr(e.target.value.toUpperCase())}
                        placeholder="e.g. X8K4LM"
                        className="mti-field-box w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono font-bold uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Airline PNR</label>
                      <input
                        type="text"
                        value={airPnr}
                        onChange={(e) => setAirPnr(e.target.value.toUpperCase())}
                        placeholder="e.g. EK7R29"
                        className="mti-field-box w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono font-bold uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 mb-1">Combined E-Ticket #(s)</label>
                      <input
                        type="text"
                        value={ticketNum}
                        onChange={(e) => {
                          const val = e.target.value;
                          setTicketNum(val);
                          if (passengersDraft.length === 1) {
                            setPassengersDraft([{ ...passengersDraft[0], ticketNumber: val.toUpperCase() }]);
                          }
                        }}
                        placeholder="e.g. 176-9988123456"
                        className="mti-field-box w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono font-bold"
                      />
                    </div>
                  </div>
                  {(booking.bookingType === 'flight' || booking.travelersCount > 1 || passengersDraft.length > 1) && (
                    <PassengerTicketsEditor
                      compact
                      travelersCount={booking.travelersCount}
                      passengers={passengersDraft}
                      customerName={booking.customerName}
                      sharedTicketNumber={ticketNum}
                      airlineHint={booking.title}
                      onChange={(nextPax, combined) => {
                        setPassengersDraft(nextPax);
                        setTicketNum(combined);
                      }}
                    />
                  )}
                  {serviceStatus === 'completed' && (
                    <label className="inline-flex items-center gap-2 font-semibold text-[#00026E] cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={applyToSchedule}
                        onChange={(e) => setApplyToSchedule(e.target.checked)}
                        className="rounded border-slate-300 text-[#00026E]"
                      />
                      Apply reissued travel dates directly to booking schedule &amp; e-ticket
                    </label>
                  )}
                </div>
              )}

              {(serviceType === 'void' || serviceType === 'refund') && !hasValidTicketAndPnrForRefund && (
                <div className="mti-processing-banner rounded-xl border border-amber-300 p-3.5 flex items-start gap-2.5 text-amber-950">
                  <Lock className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-extrabold">Refund Settlement Locked Until Payment, Ticket # &amp; PNR Are Confirmed</p>
                    <p className="text-[11px] text-amber-900/90 mt-0.5">
                      Ensure payment status is <strong>Paid</strong> and both Ticket Number and Reservation / Airline PNR are saved before completing a Void or Refund settlement.
                    </p>
                  </div>
                </div>
              )}

              {(serviceType === 'void' || serviceType === 'refund') && serviceStatus === 'completed' && (
                <label
                  className={`rounded-xl border p-3.5 flex items-start gap-2.5 font-semibold ${
                    hasValidTicketAndPnrForRefund
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-950 cursor-pointer'
                      : 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={!hasValidTicketAndPnrForRefund}
                    checked={hasValidTicketAndPnrForRefund && settleAsRefunded}
                    onChange={(e) => setSettleAsRefunded(e.target.checked)}
                    className="rounded border-emerald-400 text-[#00026E] mt-0.5"
                  />
                  <span>
                    Set booking status to <strong>Cancelled</strong>, mark payment{' '}
                    <strong>Refunded</strong>, and automatically credit{' '}
                    <strong>{formatPrice(netRefundEstimate, booking.currency)}</strong> to traveler&apos;s{' '}
                    <strong>Main Balance (Advance Deposit)</strong> wallet upon completion.
                  </span>
                </label>
              )}

              {/* Desk Analysis Reply & Quick Templates */}
              <div className="space-y-2">
                <label htmlFor="desk-aftersales-note" className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                  Desk Analysis Note (Visible to Traveler on My Trips &amp; Money Receipt)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Fare rule checked — ready for customer confirmation.',
                    'Same-day void approved with zero airline penalty.',
                    'Refund processed to original payment channel (5–7 business days).',
                    'Reissue completed — updated e-ticket & PNR attached.',
                  ].map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      data-selected={deskNote === tpl ? 'true' : 'false'}
                      onClick={() => setDeskNote(tpl)}
                      className={`mti-option-card rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        deskNote === tpl
                          ? 'bg-[#00026E] text-white border-[#00026E]'
                          : 'border-slate-200 bg-white hover:border-[#00026E] text-slate-700'
                      }`}
                    >
                      {tpl}
                    </button>
                  ))}
                </div>
                <textarea
                  id="desk-aftersales-note"
                  rows={3}
                  maxLength={400}
                  value={deskNote}
                  onChange={(e) => setDeskNote(e.target.value)}
                  placeholder="Enter fare-rule breakdown, refund timeline, or reissue confirmation note..."
                  className="mti-field-box w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
                />
              </div>

              {error && (
                <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 font-semibold text-rose-800">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-blue-100">
                <button
                  type="button"
                  disabled={saving}
                  onClick={onClose}
                  className="mti-option-card px-4 py-2.5 rounded-xl border border-slate-200 bg-white/90 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="mti-btn-colorful mti-cta-sheen inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#00026E] via-[#1d4ed8] to-[#0d9488] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 shadow-md"
                >
                  {saving ? <InlineSpinner size="xs" tone="gold" /> : <CheckCircle2 className="h-3.5 w-3.5 text-[#FCCD03]" />}
                  <span>{saving ? 'Saving Decision...' : 'Save Void / Refund / Reissue Decision'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(modalContent, document.body);
}
