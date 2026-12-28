import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Armchair,
  Baby,
  BookUser,
  Calendar,
  CheckCircle2,
  Globe,
  Plane,
  ShieldCheck,
  User,
  UserCheck,
  Utensils,
} from 'lucide-react';
import type { BookingPassenger, SavedTraveler, UserProfile } from '../lib/types.ts';
import {
  AnimatedCountryField,
  AnimatedGenderSelector,
  AnimatedSelectField,
  AnimatedTitleSelector,
  FieldDatePicker,
  type AnimatedSelectOption,
} from './AnimatedFormControls.tsx';

export function buildInitialPassengerList(params: {
  count: number;
  adults?: number;
  children?: number;
  infants?: number;
  userProfile?: UserProfile | null;
  fallbackEmailName?: string;
}): BookingPassenger[] {
  const adults = Math.max(1, Math.min(20, Math.floor(params.adults ?? params.count ?? 1)));
  const children = Math.max(0, Math.min(20, Math.floor(params.children ?? 0)));
  const infants = Math.max(0, Math.min(adults, Math.floor(params.infants ?? 0)));
  const explicitSum =
    params.adults !== undefined || params.children !== undefined || params.infants !== undefined
      ? adults + children + infants
      : 0;
  const total = Math.max(1, Math.min(20, explicitSum > 0 ? Math.max(params.count || 0, explicitSum) : params.count || 1));
  const nameParts = (params.userProfile?.displayName || params.fallbackEmailName || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const firstDefault = (params.userProfile?.firstName || nameParts[0] || '').toUpperCase();
  const lastDefault = (params.userProfile?.lastName || nameParts.slice(1).join(' ') || '').toUpperCase();

  return Array.from({ length: total }, (_, idx): BookingPassenger => {
    const paxType: BookingPassenger['paxType'] =
      idx < adults
        ? 'ADULT'
        : idx < adults + children
          ? 'CHILD'
          : idx < adults + children + infants
            ? 'INFANT'
            : 'CHILD';
    const defaultTitle: BookingPassenger['title'] =
      paxType === 'INFANT' || paxType === 'CHILD' ? 'MSTR.' : 'MR.';
    if (idx === 0) {
      return {
        title: defaultTitle,
        paxType,
        firstName: firstDefault,
        lastName: lastDefault,
        dob: params.userProfile?.dob || '',
        gender: params.userProfile?.gender || 'Male',
        nationality: params.userProfile?.nationality || 'Bangladesh',
        passportNumber: (params.userProfile?.passportNumber || '').toUpperCase(),
        passportExpiry: params.userProfile?.passportExpiry || '',
        passportCountry: params.userProfile?.passportCountry || params.userProfile?.nationality || 'Bangladesh',
        frequentFlyer: params.userProfile?.frequentFlyer || '',
        mealPreference: params.userProfile?.mealPreference || 'Standard',
        seatPreference: params.userProfile?.seatPreference || 'Any',
      };
    }
    return {
      title: defaultTitle,
      paxType,
      firstName: '',
      lastName: '',
      dob: '',
      gender: 'Male',
      nationality: params.userProfile?.nationality || 'Bangladesh',
      passportNumber: '',
      passportExpiry: '',
      passportCountry: params.userProfile?.passportCountry || 'Bangladesh',
      frequentFlyer: '',
      mealPreference: 'Standard',
      seatPreference: 'Any',
    };
  });
}

export function resizePassengerList(
  current: BookingPassenger[],
  targetCount: number,
  adultsCount?: number,
  childrenCount?: number,
  infantsCount?: number,
): BookingPassenger[] {
  const adults = Math.max(1, Math.min(20, adultsCount ?? targetCount));
  const children = Math.max(0, Math.min(20, childrenCount ?? 0));
  const infants = Math.max(0, Math.min(adults, infantsCount ?? 0));
  const total = Math.max(1, Math.min(20, targetCount || adults + children + infants || 1));
  if (current.length === total) return current;
  if (current.length > total) return current.slice(0, total);
  const next = current.slice();
  for (let i = current.length; i < total; i++) {
    const paxType: BookingPassenger['paxType'] =
      i < adults
        ? 'ADULT'
        : i < adults + children
          ? 'CHILD'
          : i < adults + children + infants
            ? 'INFANT'
            : 'CHILD';
    next.push({
      title: paxType === 'INFANT' || paxType === 'CHILD' ? 'MSTR.' : 'MR.',
      paxType,
      firstName: '',
      lastName: '',
      dob: '',
      gender: 'Male',
      nationality: current[0]?.nationality || 'Bangladesh',
      passportNumber: '',
      passportExpiry: '',
      passportCountry: current[0]?.passportCountry || 'Bangladesh',
      frequentFlyer: '',
      mealPreference: 'Standard',
      seatPreference: 'Any',
    });
  }
  return next;
}

export function validatePassengerManifest(
  passengers: BookingPassenger[],
  options?: { requirePassport?: boolean; requireDob?: boolean; travelDate?: string },
): string | null {
  if (!passengers.length) return 'At least one passenger record is required.';
  for (let i = 0; i < passengers.length; i++) {
    const p = passengers[i];
    const label = `Traveler ${i + 1}`;
    if (!p.firstName?.trim() || p.firstName.trim().length < 2) {
      return `${label}: Please enter Given Name (as on Passport / NID).`;
    }
    if (!p.lastName?.trim() || p.lastName.trim().length < 1) {
      return `${label}: Please enter Surname / Last Name (as on Passport / NID).`;
    }
    if (options?.requireDob && !p.dob?.trim()) {
      return `${label}: Please enter Date of Birth for airline/reservation records.`;
    }
    if (options?.requirePassport && !p.passportNumber?.trim()) {
      return `${label}: Please enter Passport / Government ID number.`;
    }
    if (p.passportNumber?.trim() && options?.requirePassport && !p.passportExpiry?.trim()) {
      return `${label}: Please enter Passport Expiry Date.`;
    }
    if (p.passportExpiry?.trim()) {
      const expMs = Date.parse(p.passportExpiry);
      const refMs = options?.travelDate ? Date.parse(options.travelDate) : Date.now();
      if (!Number.isNaN(expMs) && !Number.isNaN(refMs) && expMs <= refMs) {
        return `${label}: Passport expiry date cannot be on or before the travel date.`;
      }
    }
  }
  return null;
}

function isPassportNearExpiry(expiry: string | undefined, travelDate?: string): boolean {
  if (!expiry) return false;
  const expMs = Date.parse(expiry);
  const baseMs = travelDate ? Date.parse(travelDate) : Date.now();
  if (Number.isNaN(expMs) || Number.isNaN(baseMs)) return false;
  const sixMonthsMs = 180 * 86400000;
  return expMs > baseMs && expMs - baseMs < sixMonthsMs;
}

export function isPassportRequiredForBookingScope(
  scope: 'international' | 'domestic',
): boolean {
  return scope !== 'domestic';
}

interface PassengerManifestFormProps {
  passengers: BookingPassenger[];
  onChange: (next: BookingPassenger[]) => void;
  savedTravelers?: SavedTraveler[];
  travelDate?: string;
  requireDob?: boolean;
  requirePassport?: boolean;
  showFlightPreferences?: boolean;
  compact?: boolean;
  bookingScope?: 'international' | 'domestic';
  onBookingScopeChange?: (scope: 'international' | 'domestic') => void;
}

const TITLES: ReadonlyArray<BookingPassenger['title']> = ['MR.', 'MS.', 'MRS.', 'MSTR.', 'MISS'];

const PAX_TYPE_OPTIONS: AnimatedSelectOption[] = [
  { value: 'ADULT', label: 'ADULT', description: '12+ years', badge: 'ADT', icon: <User className="h-3.5 w-3.5" /> },
  { value: 'CHILD', label: 'CHILD', description: '2 – 11 years', badge: 'CHD', icon: <UserCheck className="h-3.5 w-3.5" /> },
  { value: 'INFANT', label: 'INFANT', description: 'Under 2 years', badge: 'INF', icon: <Baby className="h-3.5 w-3.5" /> },
];

const MEAL_OPTIONS: AnimatedSelectOption[] = [
  { value: 'Standard', label: 'Standard Meal', description: 'Default airline catering', badge: 'STD', icon: <Utensils className="h-3.5 w-3.5" /> },
  { value: 'Halal', label: 'Muslim / Halal', description: 'Certified halal preparation', badge: 'MOML', icon: <Utensils className="h-3.5 w-3.5" /> },
  { value: 'Vegetarian', label: 'Asian Vegetarian', description: 'Plant-based & dairy', badge: 'AVML', icon: <Utensils className="h-3.5 w-3.5" /> },
  { value: 'Vegan', label: 'Strict Vegan', description: '100% plant-derived', badge: 'VGML', icon: <Utensils className="h-3.5 w-3.5" /> },
  { value: 'Child Meal', label: 'Child Meal', description: 'Kid-friendly portions', badge: 'CHML', icon: <Utensils className="h-3.5 w-3.5" /> },
  { value: 'Diabetic', label: 'Diabetic / Low Sugar', description: 'Low glycemic menu', badge: 'DBML', icon: <Utensils className="h-3.5 w-3.5" /> },
];

const SEAT_OPTIONS: AnimatedSelectOption[] = [
  { value: 'Any', label: 'No Preference', description: 'Best available cabin seat', badge: 'ANY', icon: <Armchair className="h-3.5 w-3.5" /> },
  { value: 'Window', label: 'Window Seat', description: 'Scenic view & wall rest', badge: 'WIN', icon: <Armchair className="h-3.5 w-3.5" /> },
  { value: 'Aisle', label: 'Aisle Seat', description: 'Easy legroom & exit access', badge: 'AIS', icon: <Armchair className="h-3.5 w-3.5" /> },
  { value: 'Forward Cabin', label: 'Forward Cabin', description: 'Front rows · quick deplaning', badge: 'FWD', icon: <Armchair className="h-3.5 w-3.5" /> },
];

export function PassengerManifestForm({
  passengers,
  onChange,
  savedTravelers = [],
  travelDate,
  requireDob = true,
  requirePassport = false,
  showFlightPreferences = true,
  compact = false,
  bookingScope = 'international',
  onBookingScopeChange,
}: PassengerManifestFormProps) {
  const [selectedSavedMap, setSelectedSavedMap] = useState<Record<number, string>>({});
  const effectiveRequirePassport = onBookingScopeChange
    ? isPassportRequiredForBookingScope(bookingScope)
    : requirePassport;
  const isDomesticMode = onBookingScopeChange
    ? bookingScope === 'domestic'
    : !requirePassport;

  const savedTravelerOptions = useMemo<AnimatedSelectOption[]>(
    () =>
      savedTravelers.map((t) => ({
        value: t.id,
        label: `${t.title} ${t.firstName} ${t.lastName}`,
        description: t.passportNumber ? `${t.nationality} · ${t.passportNumber}` : t.nationality,
        icon: <BookUser className="h-3.5 w-3.5" />,
      })),
    [savedTravelers],
  );

  const updateAt = (index: number, patch: Partial<BookingPassenger>) => {
    const next = passengers.map((item, idx) => (idx === index ? { ...item, ...patch } : item));
    onChange(next);
  };

  return (
    <div className="space-y-4">
      {onBookingScopeChange && (
        <div
          data-testid="booking-scope-selector"
          className="mti-panel-enter rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50/90 via-sky-50/90 to-emerald-50/80 p-3.5 sm:p-4 shadow-2xs space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p className="text-xs font-extrabold text-[#00026E] flex items-center gap-1.5">
                <Plane className="h-3.5 w-3.5 text-indigo-600" />
                <span>Flight Booking Form Type</span>
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                International Flight (default) requires passport details. Switch to Domestic Flight to book without passport number or expiry.
              </p>
            </div>
            <div
              role="tablist"
              aria-label="Flight booking form type"
              className="relative grid grid-cols-2 rounded-xl bg-white/90 border border-indigo-200/80 p-1 shadow-inner shrink-0 min-w-[270px] sm:min-w-[300px]"
            >
              {(
                [
                  {
                    value: 'international' as const,
                    label: 'International',
                    sub: 'Passport required',
                    icon: <Globe className="h-3.5 w-3.5 shrink-0" />,
                    activeBg: 'from-[#00026E] via-indigo-700 to-violet-600',
                  },
                  {
                    value: 'domestic' as const,
                    label: 'Domestic',
                    sub: 'No passport needed',
                    icon: <Plane className="h-3.5 w-3.5 shrink-0" />,
                    activeBg: 'from-emerald-600 via-teal-600 to-cyan-600',
                  },
                ]
              ).map((opt) => {
                const active = bookingScope === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    data-testid={`booking-scope-${opt.value}`}
                    onClick={() => onBookingScopeChange(opt.value)}
                    className={`relative z-10 flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-extrabold transition-colors cursor-pointer ${
                      active ? 'text-white' : 'text-[#00026E] hover:text-indigo-700'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="mti-booking-scope-pill"
                        transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                        className={`absolute inset-0 -z-10 rounded-lg bg-gradient-to-r ${opt.activeBg} shadow-md`}
                      />
                    )}
                    {opt.icon}
                    <span className="whitespace-nowrap">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {isDomesticMode ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-300/80 bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 px-3 py-2 text-[11px] font-bold text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>
                Domestic Flight Selected — Passport Number &amp; Passport Expiry are not required. Complete all other passenger details as usual.
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-xl border border-indigo-200/80 bg-white/75 px-3 py-2 text-[11px] font-semibold text-[#00026E]">
              <Globe className="h-4 w-4 text-indigo-600 shrink-0" />
              <span>
                International Flight Selected (Default) — Please provide valid Passport Number &amp; Passport Expiry matching your travel document.
              </span>
            </div>
          )}
        </div>
      )}

      {passengers.map((p, idx) => {
        const nearExpiry = !isDomesticMode && isPassportNearExpiry(p.passportExpiry, travelDate);
        const isInfant = p.paxType === 'INFANT';
        const isChild = p.paxType === 'CHILD';
        return (
          <div
            key={`pax_${idx}`}
            style={{ animationDelay: `${Math.min(idx, 5) * 45}ms` }}
            className={`mti-panel-enter mti-fare-list-bg rounded-2xl border ${
              isInfant
                ? 'border-sky-300 ring-1 ring-sky-200/70'
                : isChild
                  ? 'border-teal-300/90'
                  : 'border-indigo-200/80'
            } ${compact ? 'p-3.5 sm:p-4' : 'p-4 sm:p-5'} space-y-4 shadow-2xs`}
          >
            {/* Card Header with Animated Pax Type & Saved Traveler Selectors */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-indigo-200/70">
              <div className="flex items-center gap-2.5">
                <span
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs font-extrabold shadow-xs ${
                    isInfant
                      ? 'bg-gradient-to-br from-sky-500 to-cyan-600 text-white'
                      : isChild
                        ? 'bg-gradient-to-br from-teal-500 to-emerald-600 text-white'
                        : 'bg-gradient-to-br from-[#00026E] to-blue-700 text-[#FCCD03]'
                  }`}
                >
                  {isInfant ? <Baby className="h-4 w-4" /> : idx + 1}
                </span>
                <div>
                  <p className="text-xs font-extrabold text-[#00026E] flex items-center gap-1.5 flex-wrap">
                    <span>
                      {idx === 0
                        ? 'Primary Traveler / Lead Passenger'
                        : isInfant
                          ? `Infant ${idx + 1} (On Lap)`
                          : isChild
                            ? `Child Traveler ${idx + 1}`
                            : `Adult Traveler ${idx + 1}`}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide ${
                        isInfant
                          ? 'bg-sky-100 text-sky-800 border border-sky-200'
                          : isChild
                            ? 'bg-teal-100 text-teal-800 border border-teal-200'
                            : 'bg-blue-100 text-[#00026E] border border-blue-200'
                      }`}
                    >
                      {isInfant ? 'INF · <2 YRS' : isChild ? 'CHD · 2–11 YRS' : 'ADT · 12+ YRS'}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {isInfant
                      ? 'Travels on an accompanying adult’s lap (names auto-format in CAPITAL LETTERS)'
                      : 'Enter exact name matching passport or NID (auto-formats in CAPITAL LETTERS)'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                <div className="w-full sm:w-auto min-w-[205px]">
                  <AnimatedSelectField
                    ariaLabel={`Passenger ${idx + 1} type`}
                    size="md"
                    value={p.paxType}
                    onChange={(val) => updateAt(idx, { paxType: val as BookingPassenger['paxType'] })}
                    options={PAX_TYPE_OPTIONS}
                    align="right"
                    dropdownMinWidth={230}
                  />
                </div>

                {savedTravelers.length > 0 && (
                  <div className="w-full sm:w-auto min-w-[235px]">
                    <AnimatedSelectField
                      ariaLabel={`Fill traveler ${idx + 1} from saved`}
                      size="md"
                      placeholder="Fill from Saved Travelers"
                      leadingIcon={<BookUser className="h-3.5 w-3.5" />}
                      value={selectedSavedMap[idx] || ''}
                      onChange={(chosenId) => {
                        setSelectedSavedMap((prev) => ({ ...prev, [idx]: chosenId }));
                        const chosen = savedTravelers.find((t) => t.id === chosenId);
                        if (chosen) {
                          updateAt(idx, {
                            title: chosen.title,
                            firstName: (chosen.firstName || '').toUpperCase(),
                            lastName: (chosen.lastName || '').toUpperCase(),
                            dob: chosen.dob || p.dob || '',
                            nationality: chosen.nationality || p.nationality || 'Bangladesh',
                            passportNumber: (chosen.passportNumber || '').toUpperCase(),
                            passportExpiry: chosen.passportExpiry || '',
                            passportCountry: chosen.nationality || p.passportCountry || 'Bangladesh',
                            frequentFlyer: chosen.frequentFlyer || '',
                          });
                        }
                      }}
                      options={savedTravelerOptions}
                      align="right"
                      dropdownMinWidth={270}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Title selector */}
            <div className="space-y-1.5">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Title / Salutation
              </span>
              <AnimatedTitleSelector
                value={p.title}
                options={TITLES}
                onChange={(t) => updateAt(idx, { title: t })}
              />
            </div>

            {/* Name + DOB + Gender */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div>
                <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                  Given Name (First) <span className="text-rose-600">*</span>
                </label>
                <div className="mti-field-box mti-input-colorful relative rounded-xl">
                  <User className="h-4 w-4 text-blue-600/75 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={p.firstName}
                    onChange={(e) => updateAt(idx, { firstName: e.target.value.toUpperCase() })}
                    placeholder="E.G. MOHAMMAD RAHIM"
                    autoCapitalize="characters"
                    spellCheck={false}
                    className="w-full min-h-[46px] rounded-xl bg-transparent pl-10 pr-3.5 py-2.5 text-sm font-bold uppercase tracking-wide text-[#00026E] placeholder:font-normal placeholder:tracking-normal focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[#00026E] mb-1.5">
                  Last Name (Surname) <span className="text-rose-600">*</span>
                </label>
                <div className="mti-field-box mti-input-colorful relative rounded-xl">
                  <User className="h-4 w-4 text-blue-600/75 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={p.lastName}
                    onChange={(e) => updateAt(idx, { lastName: e.target.value.toUpperCase() })}
                    placeholder="E.G. UDDIN"
                    autoCapitalize="characters"
                    spellCheck={false}
                    className="w-full min-h-[46px] rounded-xl bg-transparent pl-10 pr-3.5 py-2.5 text-sm font-bold uppercase tracking-wide text-[#00026E] placeholder:font-normal placeholder:tracking-normal focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[#00026E] mb-1.5 flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-blue-600" />
                  <span>Date of Birth {requireDob && <span className="text-rose-600">*</span>}</span>
                </label>
                <FieldDatePicker
                  variant="dob"
                  required={requireDob}
                  value={p.dob || ''}
                  onChange={(iso) => updateAt(idx, { dob: iso })}
                  ariaLabel={`Traveler ${idx + 1} Date of Birth`}
                  align="left"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[#00026E] mb-1.5 flex items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5 text-blue-600" />
                  <span>Gender</span>
                </label>
                <AnimatedGenderSelector
                  value={p.gender || 'Male'}
                  onChange={(genderVal) => updateAt(idx, { gender: genderVal })}
                  align="right"
                />
              </div>
            </div>

            {/* Passport & Nationality details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
              <div>
                <label className="block text-xs font-extrabold text-[#00026E] mb-1.5 flex items-center gap-1.5">
                  <Globe className="h-3.5 w-3.5 text-blue-600" />
                  <span>Nationality</span>
                </label>
                <AnimatedCountryField
                  value={p.nationality || ''}
                  onChange={(country) => updateAt(idx, { nationality: country })}
                  placeholder="Select nationality"
                  ariaLabel={`Traveler ${idx + 1} Nationality`}
                />
              </div>

              {isDomesticMode ? (
                <div className="rounded-xl border border-emerald-200/80 bg-gradient-to-r from-emerald-50/90 to-cyan-50/80 px-3.5 py-2.5 flex items-start gap-2.5 min-h-[46px] self-end">
                  <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <p className="text-[11px] font-semibold text-emerald-900 leading-snug">
                    Passport Number &amp; Expiry skipped for <span className="font-extrabold">Domestic Flight</span> booking.
                  </p>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-extrabold text-[#00026E] mb-1.5 flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-blue-600" />
                      <span>Passport / NID No {effectiveRequirePassport && <span className="text-rose-600">*</span>}</span>
                    </label>
                    <div className="mti-field-box mti-input-colorful relative rounded-xl">
                      <ShieldCheck className="h-4 w-4 text-blue-600/75 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        required={effectiveRequirePassport}
                        value={p.passportNumber || ''}
                        onChange={(e) => updateAt(idx, { passportNumber: e.target.value.toUpperCase() })}
                        placeholder="e.g. A09283741"
                        className="w-full min-h-[46px] rounded-xl bg-transparent pl-10 pr-3.5 py-2.5 text-sm font-mono font-bold uppercase text-slate-900 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-[#00026E] mb-1.5 flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-blue-600" />
                      <span>Passport Expiry {effectiveRequirePassport && <span className="text-rose-600">*</span>}</span>
                    </label>
                    <FieldDatePicker
                      variant="expiry"
                      required={effectiveRequirePassport}
                      value={p.passportExpiry || ''}
                      referenceDate={travelDate}
                      onChange={(iso) => updateAt(idx, { passportExpiry: iso })}
                      ariaLabel={`Traveler ${idx + 1} Passport Expiry`}
                      align="left"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-[#00026E] mb-1.5 flex items-center gap-1.5">
                      <Globe className="h-3.5 w-3.5 text-blue-600" />
                      <span>Issuing Country</span>
                    </label>
                    <AnimatedCountryField
                      value={p.passportCountry || ''}
                      onChange={(country) => updateAt(idx, { passportCountry: country })}
                      placeholder="Issuing country"
                      ariaLabel={`Traveler ${idx + 1} Issuing Country`}
                      align="right"
                    />
                  </div>
                </>
              )}
            </div>

            {nearExpiry && (
              <div className="mti-panel-enter flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs font-semibold text-amber-800">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                <span>
                  Heads up: Passport expires within 6 months of departure. Most international destinations require 6+ months passport validity.
                </span>
              </div>
            )}

            {showFlightPreferences && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-3 border-t border-slate-200/70">
                <div>
                  <label className="block text-xs font-extrabold text-[#00026E] mb-1.5 flex items-center gap-1.5">
                    <Plane className="h-3.5 w-3.5 text-blue-600" />
                    <span>Frequent Flyer No (Optional)</span>
                  </label>
                  <div className="mti-field-box mti-input-colorful relative rounded-xl">
                    <Plane className="h-4 w-4 text-blue-600/75 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={p.frequentFlyer || ''}
                      onChange={(e) => updateAt(idx, { frequentFlyer: e.target.value.toUpperCase() })}
                      placeholder="Airline loyalty member ID"
                      className="w-full min-h-[46px] rounded-xl bg-transparent pl-10 pr-3.5 py-2.5 text-sm font-mono font-bold text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-[#00026E] mb-1.5 flex items-center gap-1.5">
                    <Utensils className="h-3.5 w-3.5 text-blue-600" />
                    <span>Meal Preference</span>
                  </label>
                  <AnimatedSelectField
                    ariaLabel={`Traveler ${idx + 1} Meal Preference`}
                    value={p.mealPreference || 'Standard'}
                    onChange={(val) => updateAt(idx, { mealPreference: val })}
                    options={MEAL_OPTIONS}
                    align="left"
                  />
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-[#00026E] mb-1.5 flex items-center gap-1.5">
                    <Armchair className="h-3.5 w-3.5 text-blue-600" />
                    <span>Seat Preference</span>
                  </label>
                  <AnimatedSelectField
                    ariaLabel={`Traveler ${idx + 1} Seat Preference`}
                    value={p.seatPreference || 'Any'}
                    onChange={(val) => updateAt(idx, { seatPreference: val })}
                    options={SEAT_OPTIONS}
                    align="right"
                  />
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
