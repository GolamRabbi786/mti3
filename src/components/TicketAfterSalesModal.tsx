import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Ticket,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  canCancelBooking,
  canRequestTicketService,
  formatUserFacingError,
  getCustomerTicketDisplay,
  getTicketServiceSummaryMeta,
} from '../lib/businessLogic.ts';
import { resolveAirlineCodeForBooking } from '../lib/iataDirectory.ts';
import { cancelBookingCustomer, submitTicketServiceRequestCustomer } from '../lib/firestoreService.ts';
import { updateLocalBooking } from '../lib/localBookings.ts';
import { getActiveClientUser, isServerAuthUid } from '../lib/serverAuthSession.ts';
import type { Booking, TicketServiceType } from '../lib/types.ts';
import { AirlineLogo } from './AirlineLogo.tsx';
import { FieldDatePicker } from './AnimatedFormControls.tsx';
import { InlineSpinner } from './BrandEmblems.tsx';

interface TicketAfterSalesModalProps {
  booking: Booking | null;
  initialServiceType?: Exclude<TicketServiceType, 'none'>;
  onClose: () => void;
  onUpdated: (updated: Booking) => void;
}

const SERVICE_OPTIONS: ReadonlyArray<{
  id: Exclude<TicketServiceType, 'none'>;
  label: string;
  shortLabel: string;
  badge: string;
  sla: string;
  summary: string;
  presets: ReadonlyArray<string>;
  icon: typeof ShieldAlert;
}> = [
  {
    id: 'void',
    label: 'Ticket Void',
    shortLabel: 'Void',
    badge: 'Same-Day',
    sla: 'Same-day issuance window (prior to airline reporting cut-off)',
    summary:
      'Submit a same-day void request for a newly issued e-ticket with minimal agency handling fee where airline fare rules permit.',
    presets: [
      'Passenger name spelling correction needed',
      'Same-day mistake in departure flight selection',
      'Duplicate ticket issued in error',
    ],
    icon: ShieldAlert,
  },
  {
    id: 'refund',
    label: 'Ticket Refund',
    shortLabel: 'Refund',
    badge: 'Carrier Rule',
    sla: 'Calculated per airline fare rules & government tax recovery (5–14 banking days)',
    summary:
      'Request cancellation & fare refund for an issued or confirmed ticket. Our desk reviews airline penalty and net refundable balance.',
    presets: [
      'Travel plans postponed indefinitely',
      'Flight schedule changed by airline',
      'Medical or visa delay prevents departure',
    ],
    icon: RotateCcw,
  },
  {
    id: 'reissue',
    label: 'Ticket Reissue',
    shortLabel: 'Reissue',
    badge: 'Date Change',
    sla: 'Fare difference + airline date-change fee calculated by MTI ticketing desk',
    summary:
      'Reschedule your departure or return travel date while retaining your existing ticket credit and updated airline PNR.',
    presets: [
      'Need to move departure to an earlier or later date',
      'Extend stay duration and shift return leg',
      'Visa appointment moved to new travel window',
    ],
    icon: CalendarClock,
  },
];

export function TicketAfterSalesModal({
  booking,
  initialServiceType = 'reissue',
  onClose,
  onUpdated,
}: TicketAfterSalesModalProps) {
  const [serviceType, setServiceType] = useState<Exclude<TicketServiceType, 'none'>>(initialServiceType);
  const [reason, setReason] = useState('');
  const [reissueDate, setReissueDate] = useState('');
  const [reissueReturnDate, setReissueReturnDate] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedOk, setSubmittedOk] = useState(false);

  useEffect(() => {
    if (!booking) return;
    const existingType =
      booking.ticketServiceType && booking.ticketServiceType !== 'none'
        ? booking.ticketServiceType
        : initialServiceType;
    setServiceType(existingType);
    setReason(booking.ticketServiceReason || '');
    setReissueDate(booking.ticketServiceReissueDate || booking.checkInDate || '');
    setReissueReturnDate(booking.ticketServiceReissueReturnDate || booking.checkOutDate || '');
    setError(null);
    setSubmittedOk(false);
  }, [booking, initialServiceType]);

  useEffect(() => {
    if (!booking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [booking, submitting, onClose]);

  const activeConfig = SERVICE_OPTIONS.find((opt) => opt.id === serviceType) ?? SERVICE_OPTIONS[2];
  const serviceAllowed = booking ? canRequestTicketService(booking) : false;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!booking) return;
    setError(null);

    if (!serviceAllowed) {
      setError('Payment accepted — please wait until your Ticket Number and Reservation / Airline PNR are delivered before requesting Void, Refund, or Reissue.');
      return;
    }

    if (serviceType === 'reissue' && !reissueDate) {
      setError('Please pick your preferred new departure date for the reissue request.');
      return;
    }

    setSubmitting(true);
    try {
      const updated = await submitTicketServiceRequestCustomer(booking, {
        serviceType,
        reason: reason.trim() || activeConfig.presets[0],
        reissueDate: serviceType === 'reissue' ? reissueDate : '',
        reissueReturnDate: serviceType === 'reissue' ? reissueReturnDate : '',
      });
      setSubmittedOk(true);
      onUpdated(updated);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to submit ticket service request.'));
    } finally {
      setSubmitting(false);
    }
  };

  const afterSalesNode = (
    <AnimatePresence>
      {booking && (
        <motion.div
          key="ticket-aftersales-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="aftersales-modal-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/65 backdrop-blur-[3px] p-3 sm:p-5 overflow-hidden"
          onClick={() => !submitting && onClose()}
        >
          <motion.div
            key={`ticket-aftersales-dialog-${booking.id}`}
            initial={{ opacity: 0, scale: 0.94, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ type: 'spring', stiffness: 340, damping: 26 }}
            onClick={(e) => e.stopPropagation()}
            className="mti-modal-colorful w-full max-w-xl rounded-2xl overflow-hidden max-h-[90dvh] flex flex-col shadow-2xl"
          >
            {/* Header */}
            <div className="mti-colorful-top-ribbon shrink-0" aria-hidden="true" />
            <div className="mti-drawer-header-colorful text-white px-6 py-4 sm:py-5 flex items-start justify-between gap-4 shrink-0">
              <div className="flex items-start gap-3 min-w-0 relative z-10">
                {booking.bookingType === 'flight' ? (
                  <div className="rounded-xl bg-white p-1 shrink-0 shadow-xs">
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
                    <Ticket className="h-5 w-5" />
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#FCCD03] flex items-center gap-1">
                    <Sparkles className="h-3 w-3" /> Post-Confirmation Ticket Support
                  </p>
                  <h2 id="aftersales-modal-title" className="text-lg font-extrabold leading-snug mt-0.5">
                    Ticket Void, Refund &amp; Reissue
                  </h2>
                  <p className="text-xs text-blue-100/85 font-mono truncate mt-0.5">
                    {booking.bookingRef} · {booking.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                aria-label="Close ticket support modal"
                className="relative z-10 p-1.5 rounded-xl bg-white/10 hover:bg-white/25 text-white cursor-pointer shrink-0 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mti-fare-list-bg flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-5">
              {/* Ticket Credentials Strip */}
              {(() => {
                const ticketInfo = getCustomerTicketDisplay(booking);
                const existingSummary = getTicketServiceSummaryMeta(booking);
                return (
                  <>
                    <div className="rounded-xl bg-white/90 border border-slate-200 p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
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
                        <span className="font-mono font-extrabold text-emerald-700 break-all">
                          {ticketInfo.ticketNumber}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Current Travel</span>
                        <span className="font-mono font-bold text-slate-800">{booking.checkInDate || 'TBD'}</span>
                      </div>
                    </div>

                    {!serviceAllowed && (
                      <div className="mti-processing-banner rounded-xl border border-amber-300 p-3.5 text-xs text-amber-950 flex items-start gap-2.5">
                        <Lock className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-extrabold">
                            Processing — Ticket # &amp; PNR Required Before Void, Refund or Reissue
                          </p>
                          <p className="text-[11px] text-amber-900/90 mt-0.5">
                            Your payment is accepted, and MTI Desk is issuing your Ticket Number &amp; PNR. After-sales requests unlock automatically once issued.
                          </p>
                        </div>
                      </div>
                    )}

                    {existingSummary && (
                      <div className={`rounded-xl border p-3.5 text-xs space-y-1 ${existingSummary.badgeClass}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-extrabold uppercase tracking-wider text-[11px]">
                            Current Desk Status: {existingSummary.headline}
                          </span>
                          {typeof booking.ticketServiceFee === 'number' && booking.ticketServiceFee > 0 && (
                            <span className="font-mono font-extrabold">
                              Desk Fee: {booking.currency} {booking.ticketServiceFee.toLocaleString()}
                            </span>
                          )}
                        </div>
                        {booking.ticketServiceDeskNote && (
                          <p className="text-xs font-medium opacity-90">
                            <strong>Desk Reply:</strong> {booking.ticketServiceDeskNote}
                          </p>
                        )}
                      </div>
                    )}
                  </>
                );
              })()}

              {submittedOk ? (
                <motion.div
                  initial={{ opacity: 0, scale: 0.96, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  className="rounded-2xl bg-emerald-50 border border-emerald-200 p-6 text-center space-y-3"
                >
                  <div className="h-12 w-12 rounded-full bg-emerald-600 text-white flex items-center justify-center mx-auto shadow-md">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <h3 className="text-base font-extrabold text-emerald-950">
                    {activeConfig.label} Request Submitted
                  </h3>
                  <p className="text-xs text-emerald-800 leading-relaxed max-w-md mx-auto">
                    Your <strong>{activeConfig.label}</strong> request for{' '}
                    <strong className="font-mono">{booking.bookingRef}</strong> has been logged directly to the MTI Admin, Manager &amp; Ticketing Staff queue for fare-rule calculation and approval.
                  </p>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-5 py-2.5 rounded-xl bg-[#00026E] hover:bg-[#0B1D8F] text-white text-xs font-extrabold cursor-pointer"
                  >
                    Return to Trips
                  </button>
                </motion.div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  {/* Animated 3-tab Type Switcher */}
                  <div>
                    <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-2">
                      Select Ticket Service Type
                    </label>
                    <div className="grid grid-cols-3 gap-2 rounded-2xl bg-slate-100 p-1.5 border border-slate-200">
                      {SERVICE_OPTIONS.map((opt) => {
                        const active = serviceType === opt.id;
                        const Icon = opt.icon;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            data-selected={active ? 'true' : 'false'}
                            onClick={() => {
                              setServiceType(opt.id);
                              setError(null);
                            }}
                            className={`mti-option-card relative rounded-xl px-2.5 py-2.5 text-left cursor-pointer transition-colors ${
                              active ? 'text-white' : 'text-slate-700 hover:text-[#00026E]'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="aftersales-type-pill"
                                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                className="absolute inset-0 rounded-xl bg-[#00026E] shadow-sm"
                              />
                            )}
                            <span className="relative z-10 flex flex-col gap-0.5">
                              <span className="flex items-center justify-between gap-1">
                                <Icon className={`h-4 w-4 ${active ? 'text-[#FCCD03]' : 'text-[#00026E]'}`} />
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                                    active ? 'bg-[#FCCD03] text-[#00026E]' : 'bg-white text-slate-600'
                                  }`}
                                >
                                  {opt.badge}
                                </span>
                              </span>
                              <span className="text-xs font-extrabold mt-1">{opt.label}</span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Policy / SLA Box */}
                  <motion.div
                    key={activeConfig.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.18 }}
                    className="rounded-xl bg-blue-50/75 border border-blue-200 p-3.5 text-xs space-y-1"
                  >
                    <p className="font-extrabold text-[#00026E] flex items-center gap-1.5">
                      <RefreshCw className="h-3.5 w-3.5 text-blue-700" />
                      {activeConfig.label} Policy &amp; SLA
                    </p>
                    <p className="text-slate-700 leading-relaxed">{activeConfig.summary}</p>
                    <p className="text-[11px] font-semibold text-blue-900">SLA: {activeConfig.sla}</p>
                  </motion.div>

                  {/* Animated Full Readable Date Pickers for Reissue */}
                  <AnimatePresence>
                    {serviceType === 'reissue' && (
                      <motion.div
                        key="reissue-date-section"
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.22 }}
                        className="overflow-visible grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3.5"
                      >
                        <div>
                          <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                            New Departure Date *
                          </label>
                          <FieldDatePicker
                            variant="travel"
                            required
                            ariaLabel="Preferred new departure date"
                            value={reissueDate}
                            onChange={(iso) => {
                              setReissueDate(iso);
                              if (reissueReturnDate && iso && reissueReturnDate < iso) {
                                setReissueReturnDate('');
                              }
                            }}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-extrabold uppercase tracking-wider text-slate-500 mb-1">
                            New Return Date (Optional)
                          </label>
                          <FieldDatePicker
                            variant="travel"
                            ariaLabel="Preferred new return date"
                            minDate={reissueDate || undefined}
                            value={reissueReturnDate}
                            onChange={setReissueReturnDate}
                            placeholder="One-way / unchanged"
                          />
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Reason Presets + Textarea */}
                  <div className="space-y-2">
                    <label htmlFor="aftersales-reason-input" className="block text-xs font-extrabold text-[#00026E]">
                      Reason &amp; Special Instructions
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {activeConfig.presets.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          data-selected={reason === preset ? 'true' : 'false'}
                          onClick={() => setReason(preset)}
                          className={`mti-option-card rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                            reason === preset
                              ? 'bg-[#00026E] text-white border-[#00026E]'
                              : 'bg-white border-slate-200 text-slate-600 hover:border-[#00026E]'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <textarea
                      id="aftersales-reason-input"
                      rows={3}
                      maxLength={300}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Describe your Void, Refund, or Reissue preference (flight time, segment, or traveler notes)..."
                      className="mti-field-box w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-900"
                    />
                  </div>

                  {error && (
                    <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-semibold text-rose-800">
                      {error}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-2 border-t border-blue-100">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={onClose}
                      className="mti-option-card px-4 py-2.5 rounded-xl border border-slate-200 bg-white/90 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || !serviceAllowed}
                      className="mti-btn-colorful mti-cta-sheen inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#00026E] via-[#1d4ed8] to-[#0d9488] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 shadow-md"
                    >
                      {submitting && <InlineSpinner size="xs" tone="gold" />}
                      {!serviceAllowed && <Lock className="h-3.5 w-3.5" />}
                      <span>
                        {!serviceAllowed
                          ? 'Awaiting Ticket # & PNR'
                          : submitting
                            ? 'Submitting Request...'
                            : `Submit ${activeConfig.shortLabel} Request`}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(afterSalesNode, document.body) : afterSalesNode;
}

interface CancelPendingBookingModalProps {
  booking: Booking | null;
  onClose: () => void;
  onCancelled: (cancelledBooking: Booking) => void;
}

export function CancelPendingBookingModal({
  booking,
  onClose,
  onCancelled,
}: CancelPendingBookingModalProps) {
  const [reason, setReason] = useState('Cancelled by traveler before confirmation');
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!booking) return;
    setReason('Cancelled by traveler before confirmation');
    setError(null);
  }, [booking]);

  useEffect(() => {
    if (!booking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !cancelling) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [booking, cancelling, onClose]);

  const isPendingEligible = booking ? canCancelBooking(booking) : false;

  const handleConfirm = async () => {
    if (!booking || !isPendingEligible) return;
    setError(null);
    setCancelling(true);
    const reasonText = reason.trim() || 'Cancelled by traveler before confirmation';
    try {
      const mergedCancelNotes = [booking.notes, reasonText].filter(Boolean).join(' | ');
      const updated: Booking = {
        ...booking,
        status: 'cancelled',
        notes: mergedCancelNotes,
        updatedAt: new Date().toISOString(),
      };
      updateLocalBooking(booking.id, {
        status: 'cancelled',
        notes: mergedCancelNotes,
      }, booking.bookingRef);

      const activeUser = getActiveClientUser();
      if (
        activeUser &&
        (activeUser.emailVerified || isServerAuthUid(activeUser.uid)) &&
        !booking.id.startsWith('bk_local_')
      ) {
        await cancelBookingCustomer(booking.id, reasonText).catch(() => undefined);
      }
      onCancelled(updated);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to cancel reservation.'));
    } finally {
      setCancelling(false);
    }
  };

  const cancelModalNode = (
    <AnimatePresence>
      {booking && (
        <motion.div
          key="cancel-pending-backdrop"
          role="dialog"
          aria-modal="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/65 backdrop-blur-[3px] p-3 sm:p-5 overflow-hidden"
          onClick={() => !cancelling && onClose()}
        >
          <motion.div
            key={`cancel-pending-dialog-${booking.id}`}
            initial={{ opacity: 0, scale: 0.93, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ type: 'spring', stiffness: 340, damping: 26 }}
            className="mti-modal-colorful w-full max-w-md max-h-[90dvh] rounded-2xl p-6 shadow-2xl space-y-4 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="h-10 w-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-base font-extrabold text-[#00026E]">Cancel Pending Reservation?</h3>
                  <p className="text-[11px] font-mono font-bold text-slate-500">
                    {booking.bookingRef} · {booking.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={cancelling}
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                aria-label="Close cancel confirmation"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!isPendingEligible ? (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900">
                This booking is already confirmed or ticketed. Direct cancellation is disabled — please use{' '}
                <strong>Ticket Void, Refund, or Reissue</strong> instead.
              </div>
            ) : (
              <>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Reservation <strong className="text-[#00026E]">{booking.bookingRef}</strong> has not been confirmed or ticketed yet, so you can cancel it immediately with zero ticket penalty.
                </p>

                <div className="space-y-2">
                  <label htmlFor="cancel-pending-reason" className="block text-xs font-bold text-slate-700">
                    Reason (optional)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {['Schedule changed', 'Booked wrong dates', 'Found alternative itinerary'].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setReason(preset)}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                          reason === preset
                            ? 'bg-[#00026E] text-white border-[#00026E]'
                            : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-[#00026E]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <input
                    id="cancel-pending-reason"
                    type="text"
                    maxLength={200}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="mti-field-box w-full min-h-[42px] px-3 py-2 text-xs font-medium border border-slate-200 rounded-xl bg-white"
                  />
                </div>
              </>
            )}

            {error && (
              <div role="alert" className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={cancelling}
                onClick={onClose}
                className="mti-option-card px-4 py-2 rounded-xl border border-slate-200 bg-white/90 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                Keep Booking
              </button>
              {isPendingEligible && (
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={() => void handleConfirm()}
                  className="mti-btn-colorful inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-amber-600 text-xs font-extrabold text-white cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0 shadow-md"
                >
                  {cancelling && <InlineSpinner size="xs" tone="gold" />}
                  <span>{cancelling ? 'Cancelling...' : 'Confirm Cancellation'}</span>
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(cancelModalNode, document.body) : cancelModalNode;
}
