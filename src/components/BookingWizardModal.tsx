import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  calculateBookingPricing,
  formatCurrency,
  formatUserFacingError,
  generateBookingRef,
  validateBookingInput,
} from '../lib/businessLogic.ts';
import { getActiveClientUser, isServerAuthUid } from '../lib/serverAuthSession.ts';
import { createBookingDoc, fetchUserTravelers } from '../lib/firestoreService.ts';
import { buildHotelItineraryMeta } from '../lib/hotelVoucherPdf.ts';
import { upsertLocalBooking } from '../lib/localBookings.ts';
import { InlineSpinner } from './BrandEmblems.tsx';
import { FieldDatePicker } from './AnimatedFormControls.tsx';
import {
  buildInitialPassengerList,
  PassengerManifestForm,
  resizePassengerList,
  validatePassengerManifest,
} from './PassengerManifestForm.tsx';
import type {
  BookingPassenger,
  BookingType,
  FlightResult,
  HotelResult,
  SavedTraveler,
  TravelPackage,
} from '../lib/types.ts';

export type BookingDraftTarget =
  | { type: 'flight'; item: FlightResult; checkInDate: string; checkOutDate?: string; travelers: number }
  | { type: 'hotel'; item: HotelResult; checkInDate: string; checkOutDate: string; travelers: number }
  | { type: 'package'; item: TravelPackage; checkInDate: string; travelers: number };

interface BookingWizardModalProps {
  target: BookingDraftTarget | null;
  onClose: () => void;
  onSuccess: (bookingRef: string) => void;
  onRequireAuth?: () => void;
}

export function BookingWizardModal({
  target,
  onClose,
  onSuccess,
}: BookingWizardModalProps) {
  const { firebaseUser, userProfile, settings } = useAuth();
  const [savedTravelers, setSavedTravelers] = useState<SavedTraveler[]>([]);
  const [travelersCount, setTravelersCount] = useState(target?.travelers ?? 1);
  const [passengers, setPassengers] = useState<BookingPassenger[]>(() =>
    buildInitialPassengerList({
      count: target?.travelers ?? 1,
      adults: target?.travelers ?? 1,
      userProfile,
      fallbackEmailName: firebaseUser?.displayName || firebaseUser?.email?.split('@')[0],
    }),
  );
  const [customerEmail, setCustomerEmail] = useState(
    userProfile?.email || firebaseUser?.email || '',
  );
  const [customerPhone, setCustomerPhone] = useState(userProfile?.phone || '');
  const [checkInDate, setCheckInDate] = useState(
    target?.checkInDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
  );
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (firebaseUser) {
      void fetchUserTravelers(firebaseUser.uid).then(setSavedTravelers).catch(() => {});
    }
  }, [firebaseUser]);

  useEffect(() => {
    setPassengers((prev) => resizePassengerList(prev, travelersCount, travelersCount));
  }, [travelersCount]);

  useEffect(() => {
    setPassengers((prev) => {
      if (prev.length === 0) return prev;
      const p0 = prev[0];
      if (p0.firstName && p0.passportNumber) return prev;
      const next0: BookingPassenger = {
        ...p0,
        firstName: p0.firstName || userProfile?.firstName || userProfile?.displayName?.split(' ')[0] || '',
        lastName: p0.lastName || userProfile?.lastName || userProfile?.displayName?.split(' ').slice(1).join(' ') || '',
        dob: p0.dob || userProfile?.dob || '',
        gender: p0.gender || userProfile?.gender || 'Male',
        nationality: p0.nationality || userProfile?.nationality || 'Bangladesh',
        passportNumber: p0.passportNumber || userProfile?.passportNumber || '',
        passportExpiry: p0.passportExpiry || userProfile?.passportExpiry || '',
        passportCountry: p0.passportCountry || userProfile?.passportCountry || 'Bangladesh',
      };
      return [next0, ...prev.slice(1)];
    });
    if (!customerEmail && (userProfile?.email || firebaseUser?.email)) {
      setCustomerEmail(userProfile?.email || firebaseUser?.email || '');
    }
    if (!customerPhone && userProfile?.phone) {
      setCustomerPhone(userProfile.phone);
    }
  }, [userProfile, firebaseUser, customerEmail, customerPhone]);

  const summary = useMemo(() => {
    if (!target) return null;
    if (target.type === 'flight') {
      return {
        bookingType: 'flight' as BookingType,
        title: `${target.item.airline} ${target.item.flightNumber}`,
        subtitle: `${target.item.origin} to ${target.item.destination} · ${target.item.cabinClass}`,
        origin: target.item.origin,
        destination: target.item.destination,
        unitPrice: target.item.basePrice,
        currency: target.item.currency,
        provider: target.item.provider,
        externalRef: target.item.id,
        checkOutDate: target.checkOutDate ?? '',
      };
    }
    if (target.type === 'hotel') {
      return {
        bookingType: 'hotel' as BookingType,
        title: target.item.name,
        subtitle: `${target.item.roomType} · ${target.item.nights} night(s)`,
        origin: '',
        destination: target.item.city,
        unitPrice: target.item.totalBasePrice,
        currency: target.item.currency,
        provider: target.item.provider,
        externalRef: target.item.id,
        checkOutDate: target.checkOutDate,
      };
    }
    return {
      bookingType: 'package' as BookingType,
      title: target.item.title,
      subtitle: `${target.item.code} · ${target.item.durationDays} days`,
      origin: target.item.origin ?? '',
      destination: target.item.destination,
      unitPrice: target.item.basePrice,
      currency: target.item.currency,
      provider: 'Meridian Packages',
      externalRef: target.item.id,
      checkOutDate: '',
    };
  }, [target]);

  if (!target || !summary) return null;

  const pricing = calculateBookingPricing({
    unitBasePrice: summary.unitPrice,
    bookingType: summary.bookingType,
    travelersCount,
    settings,
  });

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (userProfile?.accountStatus === 'suspended') {
      setError('Your account is currently suspended. Contact operations support.');
      return;
    }

    const manifestErr = validatePassengerManifest(passengers, {
      requireDob: target.type === 'flight' || target.type === 'package',
      requirePassport: false,
      travelDate: checkInDate,
    });
    if (manifestErr) {
      setError(manifestErr);
      return;
    }
    const lead = passengers[0];
    const resolvedCustomerName = `${lead.title} ${lead.firstName} ${lead.lastName}`.trim();

    const validation = validateBookingInput({
      customerName: resolvedCustomerName,
      customerEmail,
      checkInDate,
      travelersCount,
    });
    if (!validation.valid) {
      setError(validation.errors[0]);
      return;
    }

    setSubmitting(true);
    try {
      const bookingRef = generateBookingRef();
      const activeUser = getActiveClientUser() ?? firebaseUser;
      const nowIso = new Date().toISOString();
      const itineraryMeta =
        target.type === 'hotel'
          ? buildHotelItineraryMeta({
              hotel: target.item,
              checkInDate,
              checkOutDate: summary.checkOutDate || checkInDate,
              baseAmountUsd: pricing.baseAmount,
              markupAmountUsd: pricing.markupAmount,
              taxAmountUsd: pricing.taxAmount,
              couponCode: 'MTI10',
            })
          : undefined;
      const payload = {
        bookingRef,
        userId: activeUser?.uid || 'guest',
        customerName: resolvedCustomerName,
        customerEmail: customerEmail.trim().toLowerCase(),
        customerPhone: customerPhone.trim(),
        bookingType: summary.bookingType,
        title: summary.title,
        subtitle: summary.subtitle,
        origin: summary.origin,
        destination: summary.destination,
        checkInDate,
        checkOutDate: summary.checkOutDate,
        travelersCount,
        passengers,
        baseAmount: pricing.baseAmount,
        markupAmount: pricing.markupAmount,
        taxAmount: pricing.taxAmount,
        totalAmount: pricing.totalAmount,
        currency: summary.currency || settings.defaultCurrency,
        provider: summary.provider,
        externalRef: summary.externalRef,
        ...(itineraryMeta ? { itineraryMeta } : {}),
        status: 'pending' as const,
        paymentStatus: 'unpaid' as const,
        notes: notes.trim(),
      };
      let savedId = `bk_local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      if (activeUser) {
        if (isServerAuthUid(activeUser.uid)) {
          savedId = await createBookingDoc({
            ...payload,
            userId: activeUser.uid,
          }).catch(() => savedId);
        } else {
          await activeUser.reload().catch(() => undefined);
          const tokenRes = await activeUser.getIdTokenResult(true).catch(() => null);
          if (activeUser.emailVerified && tokenRes?.claims?.email_verified === true) {
            savedId = await createBookingDoc({
              ...payload,
              userId: activeUser.uid,
            }).catch(() => savedId);
          }
        }
      }
      upsertLocalBooking({
        ...payload,
        id: savedId,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      onSuccess(bookingRef);
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to save booking.'));
    } finally {
      setSubmitting(false);
    }
  };

  const modalNode = (
    <AnimatePresence>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="booking-wizard-title"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/60 backdrop-blur-[3px] p-3 sm:p-5 overflow-hidden"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 12 }}
          transition={{ type: 'spring', stiffness: 320, damping: 26 }}
          className="mti-modal-colorful w-full max-w-3xl max-h-[90dvh] rounded-2xl flex flex-col overflow-hidden shadow-2xl"
        >
        <div className="mti-colorful-top-ribbon shrink-0" aria-hidden="true" />
        <div className="mti-drawer-header-colorful px-6 py-4 text-white flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0 relative z-10">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#FCCD03]">
              {summary.provider} · {summary.bookingType.toUpperCase()}
            </p>
            <h2 id="booking-wizard-title" className="text-xl font-extrabold text-white mt-0.5 truncate">
              {summary.title}
            </h2>
            <p className="text-xs text-blue-100 mt-0.5 truncate">{summary.subtitle}</p>
          </div>
          <button
            type="button"
            aria-label="Close booking dialog"
            onClick={onClose}
            className="relative z-10 p-2 text-blue-100 hover:text-white hover:bg-white/15 rounded-xl cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-7 space-y-5">
        {error && (
          <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleConfirm(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
            <div>
              <label htmlFor="bk-email" className="block text-xs font-bold text-slate-700 mb-1.5">
                Confirmation Email *
              </label>
              <input
                id="bk-email"
                type="email"
                required
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="traveler@company.com"
                className="mti-field-box mti-input-colorful w-full min-h-[46px] px-3.5 py-2.5 text-sm font-semibold rounded-xl text-[#00026E]"
              />
            </div>
            <div>
              <label htmlFor="bk-phone" className="block text-xs font-bold text-slate-700 mb-1.5">
                Contact Phone
              </label>
              <input
                id="bk-phone"
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="+880 1700 000000"
                className="mti-field-box mti-input-colorful w-full min-h-[46px] px-3.5 py-2.5 text-sm font-semibold rounded-xl text-[#00026E]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Start Date
              </label>
              <FieldDatePicker
                variant="travel"
                required
                value={checkInDate}
                onChange={setCheckInDate}
                ariaLabel="Start Date"
                align="left"
              />
            </div>
            <div>
              <label htmlFor="bk-travelers" className="block text-xs font-bold text-slate-700 mb-1.5">
                Travelers
              </label>
              <input
                id="bk-travelers"
                type="number"
                min={1}
                max={20}
                value={travelersCount}
                onChange={(e) => setTravelersCount(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
                className="mti-field-box mti-input-colorful w-full min-h-[46px] px-3.5 py-2.5 text-sm font-extrabold rounded-xl tabular-nums text-[#00026E]"
              />
            </div>
          </div>

          <PassengerManifestForm
            passengers={passengers}
            onChange={setPassengers}
            savedTravelers={savedTravelers}
            travelDate={checkInDate}
            requireDob={target.type === 'flight' || target.type === 'package'}
            requirePassport={false}
            showFlightPreferences={target.type === 'flight'}
            compact
          />

          <div>
            <label htmlFor="bk-notes" className="block text-xs font-medium text-slate-700 mb-1">
              Special Requests / Corporate Cost Center (optional)
            </label>
            <textarea
              id="bk-notes"
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Seat preference, airport pickup, or billing department reference"
              className="mti-field-box mti-input-colorful w-full px-3 py-2 text-sm rounded-xl text-[#00026E]"
            />
          </div>

          <div className="mti-fare-list-bg rounded-xl border border-indigo-200/80 p-4 space-y-2 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Base Fare / Rate</span>
              <span className="font-mono tabular-nums font-semibold text-[#00026E]">
                {formatCurrency(pricing.baseAmount, summary.currency)}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Service & Agency Markup</span>
              <span className="font-mono tabular-nums font-semibold text-[#00026E]">
                {formatCurrency(pricing.markupAmount, summary.currency)}
              </span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Taxes ({settings.taxPercent}%)</span>
              <span className="font-mono tabular-nums font-semibold text-[#00026E]">
                {formatCurrency(pricing.taxAmount, summary.currency)}
              </span>
            </div>
            <div className="flex justify-between items-center pt-2 border-t border-indigo-200/80 text-base font-extrabold text-[#00026E]">
              <span>Total Reservation Amount</span>
              <span className="mti-price-box-animated font-mono tabular-nums rounded-lg px-3 py-1">
                {formatCurrency(pricing.totalAmount, summary.currency)}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="mti-option-card px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-200 hover:border-[#00026E] rounded-xl cursor-pointer whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="mti-btn-colorful mti-cta-sheen inline-flex items-center gap-2 px-5 py-2.5 text-[#00026E] text-sm font-extrabold rounded-xl cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {submitting && <InlineSpinner size="sm" tone="navy" />}
              <span>{submitting ? 'Confirming Reservation...' : 'Confirm Reservation'}</span>
            </button>
          </div>
        </form>
        </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}
