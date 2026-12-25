import React, { useEffect, useMemo, useState } from 'react';
import {
  Bookmark,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  MapPin,
  ShieldCheck,
  Sparkles,
  Tag,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { AnimatedSelectField } from './AnimatedFormControls.tsx';
import {
  calculateBookingPricing,
  formatUserFacingError,
  generateBookingRef,
  validateBookingInput,
} from '../lib/businessLogic.ts';
import { getActiveClientUser, isServerAuthUid } from '../lib/serverAuthSession.ts';
import { createInquiryDoc, fetchUserTravelers } from '../lib/firestoreService.ts';
import type { Booking, BookingPassenger, Promotion, SavedTraveler, TravelPackage } from '../lib/types.ts';
import { TourDestinationCombobox } from './SearchControls.tsx';
import { FieldDatePicker } from './AnimatedFormControls.tsx';
import {
  buildInitialPassengerList,
  PassengerManifestForm,
  resizePassengerList,
  validatePassengerManifest,
} from './PassengerManifestForm.tsx';

interface TourResultsViewProps {
  initialQuery: string;
  initialCategory?: string;
  onSelectTour: (pkg: TravelPackage) => void;
  onOpenAuth: () => void;
}

export function TourResultsView({
  initialQuery,
  initialCategory = 'all',
  onSelectTour,
  onOpenAuth,
}: TourResultsViewProps) {
  const { firebaseUser, packages, formatPrice, savedItems, toggleSavedItem } = useAuth();
  const [searchText, setSearchText] = useState(initialQuery);
  const [categoryTab, setCategoryTab] = useState<string>(initialCategory || 'all');
  const sliderMaxDuration = useMemo(
    () => Math.max(14, ...packages.map((p) => p.durationDays || 1)),
    [packages],
  );
  const [maxDuration, setMaxDuration] = useState<number>(sliderMaxDuration);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  useEffect(() => {
    setSearchText(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    setCategoryTab(initialCategory || 'all');
  }, [initialCategory]);

  useEffect(() => {
    setMaxDuration(sliderMaxDuration);
  }, [sliderMaxDuration]);

  const categories = [
    { id: 'all', label: 'All Tours' },
    { id: 'honeymoon', label: 'Honeymoon' },
    { id: 'tour_attraction', label: 'Attractions & Shows' },
    { id: 'tour_dayout', label: 'Day Out Packages' },
    { id: 'tour_adventure', label: 'Adventure' },
    { id: 'corporate_retreat', label: 'Corporate & Custom' },
  ];

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return packages
      .filter((p) => {
        if (categoryTab !== 'all' && p.category !== categoryTab) return false;
        if (p.durationDays > maxDuration) return false;
        if (q && !`${p.title} ${p.destination} ${p.description ?? ''}`.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (sortOrder === 'asc' ? a.basePrice - b.basePrice : b.basePrice - a.basePrice));
  }, [packages, categoryTab, maxDuration, searchText, sortOrder]);

  return (
    <div className="mti-stage-animated bg-[#F5F7FA] min-h-screen pb-12">
      <div className="mti-drawer-header-colorful text-white py-5 shadow-md border-b border-white/15">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 flex flex-wrap items-center gap-3">
          <TourDestinationCombobox
            value={searchText}
            onChange={(dest) => setSearchText(dest)}
            packages={packages}
            label="Destination"
            variant="header"
            className="flex-1 min-w-[240px]"
          />
          <button
            type="button"
            onClick={() => {
              setSearchText('');
              setCategoryTab('all');
            }}
            className="mti-btn-colorful mti-cta-sheen rounded-xl bg-gradient-to-r from-[#FCCD03] to-amber-400 hover:from-[#eec100] hover:to-amber-500 px-5 py-3 text-xs font-extrabold text-[#00026E] whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
          >
            Show All
          </button>
        </div>
      </div>

      {/* Category Strip */}
      <div className="bg-gradient-to-r from-white via-blue-50/60 to-amber-50/40 border-b border-indigo-200/70">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-3 flex items-center gap-2 overflow-x-auto">
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              data-selected={categoryTab === c.id ? 'true' : 'false'}
              onClick={() => setCategoryTab(c.id)}
              className={`mti-option-card px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer border ${
                categoryTab === c.id
                  ? 'bg-gradient-to-r from-[#00026E] to-blue-700 text-white border-blue-700 shadow-sm'
                  : 'bg-white/85 text-slate-700 border-indigo-200/75 hover:text-[#00026E]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <aside className="lg:col-span-3 space-y-4">
          <div className="mti-fare-list-bg rounded-xl border border-indigo-200/75 p-4 space-y-4 shadow-xs">
            <h3 className="text-sm font-extrabold text-[#00026E]">Filter Tours</h3>
            <div>
              <div className="flex justify-between text-xs font-bold text-[#00026E] mb-1">
                <span>Max Duration</span>
                <span>{maxDuration} Days</span>
              </div>
              <input
                type="range"
                min={1}
                max={sliderMaxDuration}
                value={maxDuration}
                onChange={(e) => setMaxDuration(Number(e.target.value))}
                className="w-full accent-[#00026E]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#00026E] mb-1">Sort Price</label>
              <AnimatedSelectField
                value={sortOrder}
                onChange={(val) => setSortOrder(val as 'asc' | 'desc')}
                ariaLabel="Sort tours by price"
                size="sm"
                options={[
                  { value: 'asc', label: 'Low to High' },
                  { value: 'desc', label: 'High to Low' },
                ]}
              />
            </div>
          </div>
        </aside>

        <div className="lg:col-span-9 space-y-4">
          <p className="text-xs font-bold text-[#00026E]">{filtered.length} Tours Found</p>
          {filtered.map((pkg) => {
            const savedId = `tour_${pkg.id}`.replace(/[^a-zA-Z0-9_-]/g, '_');
            const isSaved = savedItems.some((s) => s.id === savedId);
            return (
              <div
                key={pkg.id}
                className="mti-card-interactive mti-fare-list-bg rounded-xl border border-indigo-200/75 overflow-hidden shadow-xs grid grid-cols-1 md:grid-cols-12"
              >
                <div className="md:col-span-4 relative min-h-[190px] bg-slate-100">
                  <img
                    src={pkg.imageUrl || '/src/assets/images/dest_dubai_hotel_1796657924950.jpg'}
                    alt={pkg.title}
                    onError={(e) => {
                      e.currentTarget.src = '/src/assets/images/dest_dubai_hotel_1796657924950.jpg';
                    }}
                    className="h-full w-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!firebaseUser) {
                        onOpenAuth();
                        return;
                      }
                      void toggleSavedItem({
                        id: savedId,
                        itemType: 'tour',
                        title: pkg.title,
                        subtitle: `${pkg.destination} · ${pkg.durationDays} Days`,
                        price: pkg.basePrice,
                        currency: pkg.currency,
                        imageUrl: pkg.imageUrl,
                      });
                    }}
                    className={`absolute right-3 top-3 p-2 rounded-full cursor-pointer ${
                      isSaved ? 'bg-[#FCCD03] text-[#00026E]' : 'bg-white/90 text-slate-600'
                    }`}
                    aria-label="Save tour"
                  >
                    <Bookmark className="h-4 w-4" />
                  </button>
                </div>

                <div className="md:col-span-8 p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-bold text-[#00026E]">{pkg.destination}</span>
                      <span>·</span>
                      <span>{pkg.durationDays} Days</span>
                      <span>·</span>
                      <span>{pkg.availableSlots} spots open</span>
                    </div>
                    <h3 className="text-base font-extrabold text-[#00026E] mt-1">{pkg.title}</h3>
                    <p className="text-xs text-slate-600 mt-1.5 line-clamp-2">{pkg.description}</p>
                  </div>
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                    <div>
                      <span className="text-[11px] text-slate-400 block">Per Person</span>
                      <span className="text-lg font-extrabold text-[#00026E] tabular-nums">
                        {formatPrice(pkg.basePrice, pkg.currency)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectTour(pkg)}
                      className="mti-btn-colorful mti-cta-sheen rounded-xl bg-gradient-to-r from-[#FCCD03] to-amber-400 hover:from-[#eec100] hover:to-amber-500 px-5 py-2.5 text-xs font-extrabold text-[#00026E] inline-flex items-center gap-1 cursor-pointer shadow-sm"
                    >
                      View Details <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface TourDetailsViewProps {
  tour: TravelPackage;
  onBack: () => void;
  onRequireAuth: () => void;
  onProceedToPayment: (draftBooking: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>) => void;
}

export function TourDetailsView({
  tour,
  onBack,
  onRequireAuth,
  onProceedToPayment,
}: TourDetailsViewProps) {
  const { firebaseUser, emailVerified, userProfile, settings, promotions, formatPrice, refreshProfile } = useAuth();
  const activeAuthUser = getActiveClientUser();
  const isActuallyVerified = Boolean(
    emailVerified ||
      activeAuthUser?.emailVerified ||
      firebaseUser?.emailVerified ||
      isServerAuthUid(firebaseUser?.uid),
  );
  const [travelers, setTravelers] = useState(2);
  const [savedTravelers, setSavedTravelers] = useState<SavedTraveler[]>([]);
  const [passengers, setPassengers] = useState<BookingPassenger[]>(() =>
    buildInitialPassengerList({
      count: 2,
      adults: 2,
      userProfile,
      fallbackEmailName: firebaseUser?.displayName || firebaseUser?.email?.split('@')[0],
    }),
  );
  const [startDate, setStartDate] = useState(() => new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10));
  const [couponInput, setCouponInput] = useState('');
  const [selectedPromoCode, setSelectedPromoCode] = useState('');
  const [couponMsg, setCouponMsg] = useState('');
  const [cName, setCName] = useState(userProfile?.displayName || '');
  const [cEmail, setCEmail] = useState(userProfile?.email || firebaseUser?.email || '');
  const [cPhone, setCPhone] = useState(userProfile?.phone || '');
  const [cMsg, setCMsg] = useState('');
  const [bookError, setBookError] = useState('');
  const [consultSent, setConsultSent] = useState(false);
  const [consultErr, setConsultErr] = useState('');

  useEffect(() => {
    if (firebaseUser) {
      void fetchUserTravelers(firebaseUser.uid).then(setSavedTravelers).catch(() => {});
    }
  }, [firebaseUser]);

  useEffect(() => {
    setPassengers((prev) => resizePassengerList(prev, travelers, travelers));
  }, [travelers]);

  useEffect(() => {
    if (!cName && userProfile?.displayName) setCName(userProfile.displayName);
    if (!cEmail && (userProfile?.email || firebaseUser?.email)) {
      setCEmail(userProfile?.email || firebaseUser?.email || '');
    }
    if (!cPhone && userProfile?.phone) setCPhone(userProfile.phone);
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
  }, [userProfile, firebaseUser, cName, cEmail, cPhone]);

  const activePromo: Promotion | null = useMemo(
    () =>
      promotions.find(
        (p) => p.active && p.code.toUpperCase() === selectedPromoCode.toUpperCase(),
      ) ?? null,
    [promotions, selectedPromoCode],
  );

  const pricing = useMemo(
    () =>
      calculateBookingPricing({
        unitBasePrice: tour.basePrice,
        bookingType: 'tour',
        travelersCount: travelers,
        settings,
        promo: activePromo,
      }),
    [tour.basePrice, travelers, settings, activePromo],
  );

  const handleApplyTourCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setSelectedPromoCode('');
      setCouponMsg('');
      return;
    }
    const found = promotions.find((p) => p.active && p.code.toUpperCase() === code);
    if (!found) {
      setCouponMsg('Coupon code not recognized or inactive.');
      return;
    }
    setSelectedPromoCode(found.code);
    setCouponMsg(found.secret ? `VIP discount ${found.code} applied!` : `Promo ${found.code} applied!`);
  };

  const inclusions = (tour.inclusions || 'Hotel Stay, Daily Breakfast, Guided Transfers')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const exclusions = (tour.exclusions || 'Personal expenses, Lunch, Tips')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const handleBookTour = () => {
    const manifestErr = validatePassengerManifest(passengers, {
      requireDob: true,
      requirePassport: false,
      travelDate: startDate,
    });
    if (manifestErr) {
      setBookError(manifestErr);
      return;
    }
    const lead = passengers[0];
    const resolvedName = `${lead.title} ${lead.firstName} ${lead.lastName}`.trim();
    const resolvedEmail = (cEmail || userProfile?.email || firebaseUser?.email || '').trim().toLowerCase();
    const check = validateBookingInput({
      customerName: resolvedName,
      customerEmail: resolvedEmail,
      checkInDate: startDate,
      travelersCount: travelers,
    });
    if (!check.valid) {
      setBookError(check.errors[0]);
      return;
    }
    setBookError('');
    const docSummary = lead.passportNumber ? ` · Passport: ${lead.passportNumber}` : '';
    onProceedToPayment({
      bookingRef: generateBookingRef(),
      userId: firebaseUser?.uid || 'guest',
      customerName: resolvedName,
      customerEmail: resolvedEmail,
      customerPhone: cPhone.trim(),
      bookingType: 'tour',
      title: tour.title,
      subtitle: `${tour.durationDays} Days · ${tour.destination}`,
      origin: tour.origin || 'DAC',
      destination: tour.destination,
      checkInDate: startDate,
      travelersCount: travelers,
      passengers,
      baseAmount: pricing.baseAmount,
      markupAmount: pricing.markupAmount,
      taxAmount: pricing.taxAmount,
      discountAmount: pricing.discountAmount,
      totalAmount: pricing.totalAmount,
      currency: 'USD',
      provider: 'MTI Tours',
      promoCode: activePromo?.code || '',
      status: 'pending',
      paymentStatus: 'unpaid',
      notes: `Package Code: ${tour.code}${docSummary}${cMsg.trim() ? ` · ${cMsg.trim()}` : ''}`.slice(0, 490),
    });
  };

  const handleConsultSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setConsultErr('');
    if (!firebaseUser) {
      onRequireAuth();
      return;
    }
    const currentActive = getActiveClientUser() ?? firebaseUser;
    if (!isActuallyVerified && !currentActive?.emailVerified && !isServerAuthUid(currentActive?.uid)) {
      const ok = await refreshProfile().catch(() => false);
      if (!ok && !getActiveClientUser()?.emailVerified) {
        setConsultErr('Please verify your email in Profile settings before submitting a consultation request.');
        return;
      }
    }
    await currentActive.getIdToken(true).catch(() => undefined);
    try {
      await createInquiryDoc({
        userId: firebaseUser.uid,
        inquiryType: 'tour_consultation',
        name: cName.trim() || userProfile?.displayName || 'Traveler',
        email: (cEmail.trim() || firebaseUser.email || 'traveler@malihatravels.com').toLowerCase(),
        phone: cPhone.trim(),
        countryOrDestination: tour.title,
        preferredDate: startDate,
        message: cMsg.trim() || `Requesting consultation for ${travelers} travelers.`,
      });
      setConsultSent(true);
    } catch (err) {
      setConsultErr(formatUserFacingError(err, 'Could not submit inquiry.'));
    }
  };

  return (
    <div className="mti-stage-animated bg-[#F5F7FA] min-h-screen py-8">
      <div className="max-w-[1180px] mx-auto px-4 sm:px-6 space-y-6">
        <button type="button" onClick={onBack} className="text-xs font-bold text-[#00026E] hover:underline cursor-pointer">
          ← Back to Tours
        </button>

        <div className="mti-fare-list-bg rounded-2xl overflow-hidden border border-indigo-200/75 shadow-xs">
          <img
            src={tour.imageUrl || '/src/assets/images/dest_dubai_hotel_1796657924950.jpg'}
            alt={tour.title}
            onError={(e) => {
              e.currentTarget.src = '/src/assets/images/dest_dubai_hotel_1796657924950.jpg';
            }}
            className="w-full h-64 sm:h-80 object-cover"
            referrerPolicy="no-referrer"
          />
          <div className="p-6">
            <span className="text-xs font-bold text-[#00026E] bg-[#FCCD03]/40 px-2.5 py-1 rounded">
              {tour.code} · {tour.durationDays} Days
            </span>
            <h1 className="text-2xl font-extrabold text-[#00026E] mt-2">{tour.title}</h1>
            <p className="text-xs text-slate-500 mt-1 flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5" /> {tour.destination} · {tour.timingInfo || `${tour.durationDays} Days Guided Itinerary`}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            <div className="mti-fare-list-bg rounded-xl border border-indigo-200/75 p-5 space-y-2 shadow-xs">
              <h2 className="text-base font-extrabold text-[#00026E]">Overview &amp; Description</h2>
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">{tour.description}</p>
            </div>

            <div className="mti-fare-list-bg rounded-xl border border-indigo-200/75 p-5 grid grid-cols-1 md:grid-cols-2 gap-5 shadow-xs">
              <div>
                <h3 className="text-sm font-extrabold text-emerald-700 mb-2">Inclusion</h3>
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {inclusions.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-rose-700 mb-2">Exclusion</h3>
                <ul className="space-y-1.5 text-xs text-slate-700">
                  {exclusions.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <XCircle className="h-4 w-4 text-rose-500 shrink-0" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="mti-fare-list-bg rounded-xl border border-indigo-200/75 p-5 space-y-4 shadow-xs">
              <h3 className="text-base font-extrabold text-[#00026E]">Book Tour Option Instantly</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">Travel Date</label>
                  <FieldDatePicker
                    variant="travel"
                    value={startDate}
                    onChange={setStartDate}
                    ariaLabel="Tour Travel Date"
                    align="left"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Travelers</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={travelers}
                    onChange={(e) => setTravelers(Math.max(1, Number(e.target.value) || 1))}
                    className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={cPhone}
                    onChange={(e) => setCPhone(e.target.value)}
                    placeholder="+880 1XXX-XXXXXX"
                    className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Confirmation Email *</label>
                  <input
                    type="email"
                    value={cEmail}
                    onChange={(e) => setCEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-sm font-semibold"
                  />
                </div>
              </div>
              <PassengerManifestForm
                passengers={passengers}
                onChange={setPassengers}
                savedTravelers={savedTravelers}
                travelDate={startDate}
                requireDob
                requirePassport={false}
                showFlightPreferences={false}
                compact
              />
              {bookError && (
                <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700">
                  {bookError}
                </div>
              )}
              <div className="rounded-xl border border-indigo-200/75 bg-gradient-to-r from-blue-50/75 via-cyan-50/60 to-amber-50/60 p-3.5 space-y-2">
                <label className="text-xs font-bold text-[#00026E] flex items-center gap-1.5">
                  <Tag className="h-3.5 w-3.5 text-blue-600" /> Have a Promo or Secret VIP Code?
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    placeholder="Enter promo code"
                    className="mti-field-box mti-input-colorful flex-1 rounded-xl px-3 py-2 text-xs font-mono font-bold uppercase"
                  />
                  <button
                    type="button"
                    onClick={handleApplyTourCoupon}
                    className="mti-btn-colorful rounded-xl bg-gradient-to-r from-[#00026E] to-blue-700 hover:from-[#0B177C] hover:to-blue-800 px-4 py-2 text-xs font-bold text-white cursor-pointer shadow-sm"
                  >
                    Apply
                  </button>
                </div>
                {couponMsg && (
                  <p className={`text-xs font-semibold ${activePromo ? 'text-emerald-700' : 'text-rose-600'}`}>
                    {couponMsg}
                  </p>
                )}
              </div>

              <div className="mti-price-box-animated rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-xs text-slate-600 font-medium block">
                    Total ({travelers} Traveler{travelers > 1 ? 's' : ''})
                    {pricing.discountAmount > 0 && ` · Saved ${formatPrice(pricing.discountAmount)}`}
                  </span>
                  <span className="text-xl font-extrabold text-[#00026E] tabular-nums">
                    {formatPrice(pricing.totalAmount)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleBookTour}
                  className="mti-btn-colorful mti-cta-sheen rounded-xl bg-gradient-to-r from-[#FCCD03] to-amber-400 hover:from-[#eec100] hover:to-amber-500 px-6 py-3 text-sm font-extrabold text-[#00026E] inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <ShieldCheck className="h-4 w-4" /> Book Now
                </button>
              </div>
            </div>

            <div className="mti-fare-list-bg rounded-xl border border-indigo-200/75 p-5 space-y-2 text-xs text-slate-600">
              <h3 className="text-sm font-extrabold text-[#00026E]">Cancellation &amp; Travel Policy</h3>
              <p>80% refund if cancelled 21 days before departure; 50% refund between 14 and 20 days; non-refundable within 7 days.</p>
            </div>
          </div>

          {/* Right Sticky Free Tour Consultation Form */}
          <aside className="lg:col-span-4">
            <div className="sticky top-20 mti-price-box-animated rounded-xl p-5 space-y-4 shadow-sm">
              <div className="flex items-center gap-2 text-[#00026E]">
                <Sparkles className="h-4 w-4 text-[#FCCD03]" />
                <h3 className="text-base font-extrabold">Get Free Tour Consultation</h3>
              </div>
              <p className="text-xs text-slate-500">
                Leave your contact details and our MTI holiday specialist will call back with custom dates &amp; group rates.
              </p>

              {consultSent ? (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs text-emerald-900">
                  Consultation request received! Our holiday team will reach out shortly.
                </div>
              ) : (
                <form onSubmit={handleConsultSubmit} className="space-y-3">
                  {consultErr && <div className="rounded bg-rose-50 p-2 text-xs text-rose-700">{consultErr}</div>}
                  <input
                    type="text"
                    required
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    placeholder="Enter your name"
                    className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-sm font-semibold"
                  />
                  <input
                    type="text"
                    required
                    value={cPhone}
                    onChange={(e) => setCPhone(e.target.value)}
                    placeholder="+880 1XXX XXXXXX"
                    className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-sm font-semibold"
                  />
                  <input
                    type="email"
                    required
                    value={cEmail}
                    onChange={(e) => setCEmail(e.target.value)}
                    placeholder="someone@example.com"
                    className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-sm font-semibold"
                  />
                  <textarea
                    rows={3}
                    value={cMsg}
                    onChange={(e) => setCMsg(e.target.value)}
                    placeholder="Preferred travel month, hotel preference..."
                    className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-sm font-medium"
                  />
                  <button
                    type="submit"
                    className="mti-btn-colorful mti-cta-sheen w-full rounded-xl bg-gradient-to-r from-[#FCCD03] to-amber-400 hover:from-[#eec100] hover:to-amber-500 py-2.5 text-sm font-extrabold text-[#00026E] cursor-pointer shadow-sm"
                  >
                    Submit
                  </button>
                </form>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
