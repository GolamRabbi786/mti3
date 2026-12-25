import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BedDouble,
  Bookmark,
  Check,
  CheckCircle2,
  Clock,
  Info,
  Mail,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Minus,
  Phone,
  Plus,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Tag,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  calculateAgentHotelFare,
  calculateBookingPricing,
  canViewAgentPrices,
  generateBookingRef,
  resolveEffectiveAgentDiscountPercent,
  validateBookingInput,
} from '../lib/businessLogic.ts';
import { fetchUserTravelers } from '../lib/firestoreService.ts';
import { buildHotelItineraryMeta } from '../lib/hotelVoucherPdf.ts';
import { getActiveClientUser } from '../lib/serverAuthSession.ts';
import {
  applyMealPlanToRoom,
  computeNightsBetween,
  formatHotelMealPlanLabel,
  mergeLiveHotelDetails,
} from '../lib/travelNormalizers.ts';
import type {
  Booking,
  BookingPassenger,
  HotelMealPlanCode,
  HotelResult,
  HotelRoomOption,
  Promotion,
  SavedTraveler,
  SearchEngineMeta,
} from '../lib/types.ts';
import { AnimatedSelectField, FloatingPopover } from './AnimatedFormControls.tsx';
import {
  buildInitialPassengerList,
  PassengerManifestForm,
  validatePassengerManifest,
} from './PassengerManifestForm.tsx';
import { HotelDestinationCombobox, TravelDatePicker } from './SearchControls.tsx';
import { AviationLoader } from './BrandEmblems.tsx';
import type { HotelSearchParams } from './HomeStorefront.tsx';

interface HotelResultsViewProps {
  searchParams: HotelSearchParams;
  results: HotelResult[];
  loading: boolean;
  dataSourceNote: string;
  isLive: boolean;
  engineMeta?: SearchEngineMeta | null;
  onReSearch: (params: HotelSearchParams) => void;
  onSelectHotel: (hotel: HotelResult) => void;
  onOpenAuth: () => void;
}

export function HotelResultsView({
  searchParams,
  results,
  loading,
  dataSourceNote,
  isLive,
  engineMeta,
  onReSearch,
  onSelectHotel,
  onOpenAuth,
}: HotelResultsViewProps) {
  const { firebaseUser, userProfile, userRole, settings, formatPrice, savedItems, toggleSavedItem } = useAuth();
  const agentPricingEligible = canViewAgentPrices(userProfile, userRole, settings);
  const [showAgentPrice, setShowAgentPrice] = useState(true);
  const appliedAgentPercent = agentPricingEligible
    ? resolveEffectiveAgentDiscountPercent(
        settings.agentDiscountPercent ?? 6,
        userProfile?.agentCommissionPercent,
      )
    : 0;
  const [cityInput, setCityInput] = useState(searchParams.city);
  const [checkInInput, setCheckInInput] = useState(searchParams.checkInDate);
  const [checkOutInput, setCheckOutInput] = useState(searchParams.checkOutDate);
  const [roomsInput, setRoomsInput] = useState(searchParams.rooms);
  const [adultsInput, setAdultsInput] = useState(searchParams.adults);
  const [childrenInput, setChildrenInput] = useState(searchParams.children);
  const [guestsPopoverOpen, setGuestsPopoverOpen] = useState(false);
  const guestsAnchorRef = useRef<HTMLDivElement>(null);
  const [modifyError, setModifyError] = useState('');

  useEffect(() => {
    setCityInput(searchParams.city);
    setCheckInInput(searchParams.checkInDate);
    setCheckOutInput(searchParams.checkOutDate);
    setRoomsInput(searchParams.rooms);
    setAdultsInput(searchParams.adults);
    setChildrenInput(searchParams.children);
    setModifyError('');
  }, [searchParams]);

  const sliderMaxNightRate = useMemo(
    () => Math.max(500, ...results.map((h) => Math.ceil((h.pricePerNight || 0) / 50) * 50)),
    [results],
  );

  const [nameFilter, setNameFilter] = useState('');
  const [starFilter, setStarFilter] = useState<number[]>([]);
  const [freeCancelOnly, setFreeCancelOnly] = useState(false);
  const [breakfastOnly, setBreakfastOnly] = useState(false);
  const [maxNightRate, setMaxNightRate] = useState(500);
  const [sortBy, setSortBy] = useState<'popularity' | 'price_asc' | 'rating_desc'>('popularity');
  const [mapModalOpen, setMapModalOpen] = useState(false);

  useEffect(() => {
    setMaxNightRate(sliderMaxNightRate);
  }, [sliderMaxNightRate]);

  const filteredHotels = useMemo(() => {
    const list = results.filter((h) => {
      if (nameFilter.trim() && !h.name.toLowerCase().includes(nameFilter.trim().toLowerCase())) {
        return false;
      }
      if (starFilter.length > 0 && !starFilter.includes(h.starRating)) return false;
      if (freeCancelOnly && !h.freeCancellation) return false;
      if (breakfastOnly && !h.breakfastIncluded) return false;
      if (h.pricePerNight > maxNightRate) return false;
      return true;
    });
    if (sortBy === 'price_asc') return list.sort((a, b) => a.pricePerNight - b.pricePerNight);
    if (sortBy === 'rating_desc') return list.sort((a, b) => b.reviewScore - a.reviewScore);
    return list;
  }, [results, nameFilter, starFilter, freeCancelOnly, breakfastOnly, maxNightRate, sortBy]);

  return (
    <div className="mti-stage-animated bg-[#F5F7FA] min-h-screen pb-12">
      {/* Upgraded Modify Search Header */}
      <div className="mti-drawer-header-colorful text-white py-4 shadow-md border-b border-white/15">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-[#FCCD03]">
              Stays in {searchParams.city} · {computeNightsBetween(searchParams.checkInDate, searchParams.checkOutDate)} Night(s) · {searchParams.rooms} Room(s)
            </span>
            <span className="text-blue-100 font-semibold tabular-nums">
              {engineMeta
                ? `${engineMeta.activeSlotLabel} · ${engineMeta.gdsEngine}${engineMeta.failoverTriggered ? ' · Failover Active' : ''}`
                : isLive
                  ? 'Live Booking.com Feed'
                  : 'MTI Hotel Inventory'}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-stretch">
            <div className="md:col-span-4">
              <HotelDestinationCombobox
                value={cityInput}
                onChange={(city) => setCityInput(city)}
                label="Destination / Resort"
                variant="header"
              />
            </div>

            <div className="md:col-span-4">
              <TravelDatePicker
                mode="range"
                startDate={checkInInput}
                endDate={checkOutInput}
                onChangeRange={(s, e) => {
                  setCheckInInput(s);
                  setCheckOutInput(e);
                }}
                startLabel="Check In"
                endLabel="Check Out"
                variant="header"
              />
            </div>

            <div ref={guestsAnchorRef} className="md:col-span-2 relative">
              <button
                type="button"
                onClick={() => setGuestsPopoverOpen((o) => !o)}
                aria-expanded={guestsPopoverOpen}
                className="mti-search-box-header w-full h-full rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 px-3 py-2 text-left transition-colors cursor-pointer"
              >
                <span className="block text-[10px] font-bold uppercase tracking-wide text-blue-200 flex items-center gap-1">
                  <Users className="h-3 w-3" /> Rooms &amp; Guests
                </span>
                <span className="block text-sm font-extrabold text-white truncate mt-0.5">
                  {roomsInput} Room · {adultsInput + childrenInput} Guests
                </span>
                <span className="block text-[11px] text-blue-200/90 truncate">
                  {adultsInput} Adults, {childrenInput} Kids
                </span>
              </button>

              <FloatingPopover
                anchorRef={guestsAnchorRef}
                open={guestsPopoverOpen}
                onClose={() => setGuestsPopoverOpen(false)}
                align="right"
                minWidth={260}
                maxWidth={290}
                estimatedHeight={255}
                className="p-4 space-y-3"
              >
                  {[
                    ['Rooms', roomsInput, setRoomsInput, 1, 5],
                    ['Adults', adultsInput, setAdultsInput, 1, 9],
                    ['Children (1-12 yrs)', childrenInput, setChildrenInput, 0, 6],
                  ].map(([lbl, val, setter, min, max]) => (
                    <div key={lbl as string} className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#00026E]">{lbl as string}</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => (setter as (n: number) => void)(Math.max(min as number, (val as number) - 1))}
                          className="mti-option-card mti-input-colorful h-7 w-7 rounded-lg font-bold cursor-pointer"
                        >
                          -
                        </button>
                        <span className="w-5 text-center text-xs font-extrabold tabular-nums text-[#00026E]">{val as number}</span>
                        <button
                          type="button"
                          onClick={() => (setter as (n: number) => void)(Math.min(max as number, (val as number) + 1))}
                          className="mti-option-card mti-input-colorful h-7 w-7 rounded-lg font-bold cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => setGuestsPopoverOpen(false)}
                    className="mti-btn-colorful w-full rounded-xl bg-gradient-to-r from-[#FCCD03] to-amber-400 hover:from-[#eec100] hover:to-amber-500 py-2 text-xs font-extrabold text-[#00026E] cursor-pointer shadow-sm"
                  >
                    Done
                  </button>
              </FloatingPopover>
            </div>

            <div className="md:col-span-2 flex">
              <button
                type="button"
                onClick={() => {
                  const cleanCity = cityInput.trim();
                  if (cleanCity.length < 2) {
                    setModifyError('Please enter a valid destination city.');
                    return;
                  }
                  if (checkInInput && checkOutInput && checkOutInput <= checkInInput) {
                    setModifyError('Check-out date must be after check-in date.');
                    return;
                  }
                  setModifyError('');
                  onReSearch({
                    ...searchParams,
                    city: cleanCity,
                    checkInDate: checkInInput,
                    checkOutDate: checkOutInput,
                    rooms: roomsInput,
                    adults: adultsInput,
                    children: childrenInput,
                  });
                }}
                className="mti-btn-colorful mti-cta-sheen w-full rounded-xl bg-gradient-to-r from-[#FCCD03] to-amber-400 hover:from-[#eec100] hover:to-amber-500 px-4 py-2.5 text-xs sm:text-sm font-extrabold text-[#00026E] shadow-md cursor-pointer"
              >
                Modify Search
              </button>
            </div>
          </div>
          {modifyError && (
            <p className="text-xs font-semibold text-amber-200">{modifyError}</p>
          )}
        </div>
      </div>

      {dataSourceNote && !isLive && (
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 mt-4">
          <div className="rounded-lg bg-blue-50 border border-blue-200 px-3.5 py-2 text-xs text-blue-900 flex items-center gap-2">
            <Info className="h-4 w-4 shrink-0" />
            <span>{dataSourceNote}</span>
          </div>
        </div>
      )}

      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 mt-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Sidebar Filters + View Hotels in Map */}
        <aside className="lg:col-span-3 space-y-4">
          <button
            type="button"
            onClick={() => setMapModalOpen(true)}
            className="mti-fare-list-bg mti-option-card w-full rounded-xl border border-indigo-200/75 p-4 shadow-xs hover:border-blue-500 flex items-center justify-between cursor-pointer"
          >
            <div className="text-left">
              <span className="block text-xs font-extrabold text-[#00026E]">View Hotels in Map</span>
              <span className="block text-[11px] text-slate-500">{filteredHotels.length} properties plotted</span>
            </div>
            <span className="h-9 w-9 rounded-lg bg-gradient-to-br from-[#FCCD03]/50 to-amber-300/60 text-[#00026E] flex items-center justify-center">
              <MapIcon className="h-4 w-4" />
            </span>
          </button>

          <div className="mti-fare-list-bg rounded-xl border border-indigo-200/75 p-4 space-y-5 shadow-xs">
            <div className="flex items-center justify-between border-b border-indigo-100 pb-3">
              <h3 className="text-sm font-extrabold text-[#00026E] flex items-center gap-1.5">
                <SlidersHorizontal className="h-4 w-4 text-blue-600" /> Filters
              </h3>
              <button
                type="button"
                onClick={() => {
                  setNameFilter('');
                  setStarFilter([]);
                  setFreeCancelOnly(false);
                  setBreakfastOnly(false);
                  setMaxNightRate(sliderMaxNightRate);
                  if (agentPricingEligible) setShowAgentPrice(true);
                }}
                className="text-xs font-bold text-blue-700 hover:underline cursor-pointer"
              >
                Reset
              </button>
            </div>

            {agentPricingEligible && (
              <div
                className="mti-agent-prism-border"
                data-active={showAgentPrice ? 'true' : 'false'}
              >
                <div
                  data-active={showAgentPrice ? 'true' : 'false'}
                  className={`mti-agent-aurora p-3 space-y-2.5 transition-colors duration-300 ${
                    showAgentPrice
                      ? 'bg-gradient-to-br from-emerald-50/95 via-white to-cyan-50/90'
                      : 'bg-gradient-to-br from-slate-50 via-white to-slate-100/90'
                  }`}
                >
                  <div className="relative z-10 flex items-center gap-2">
                    <span
                      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg shadow-xs ${
                        showAgentPrice
                          ? 'bg-gradient-to-br from-[#00026E] via-teal-600 to-emerald-500 text-[#FCCD03]'
                          : 'bg-slate-200 text-slate-500'
                      }`}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className={`text-[11px] font-extrabold truncate ${showAgentPrice ? 'text-[#00026E]' : 'text-slate-700'}`}>
                        Agent Price View
                      </p>
                      <p className={`text-[10px] font-bold tabular-nums truncate ${showAgentPrice ? 'text-emerald-700' : 'text-slate-500'}`}>
                        -{appliedAgentPercent}% off Room Base + Tax
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={showAgentPrice}
                    aria-label="Toggle Hotel Agent Price display"
                    onClick={() => setShowAgentPrice((prev) => !prev)}
                    className={`relative z-10 w-full h-9 rounded-full p-1 flex items-center cursor-pointer transition-all duration-300 ${
                      showAgentPrice
                        ? 'mti-agent-track-on border border-emerald-400/50 justify-end'
                        : 'bg-gradient-to-r from-slate-200 via-slate-300/80 to-slate-200 border border-slate-300 shadow-inner justify-start'
                    }`}
                  >
                    <span className="h-7 px-3 rounded-full bg-white text-[10px] font-extrabold text-[#00026E] shadow-sm inline-flex items-center">
                      {showAgentPrice ? 'NET ON' : 'NET OFF'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#00026E] mb-1.5">Property Name</label>
              <input
                type="text"
                value={nameFilter}
                onChange={(e) => setNameFilter(e.target.value)}
                placeholder="Search property name..."
                className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-xs font-semibold"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-bold text-[#00026E] mb-1">
                <span>Max Nightly Rate</span>
                <span className="tabular-nums">{formatPrice(maxNightRate)}</span>
              </div>
              <input
                type="range"
                min={20}
                max={sliderMaxNightRate}
                step={5}
                value={maxNightRate}
                onChange={(e) => setMaxNightRate(Number(e.target.value))}
                className="w-full accent-[#00026E]"
              />
            </div>

            <div>
              <p className="text-xs font-bold text-[#00026E] mb-2">Star Rating</p>
              <div className="flex flex-wrap gap-1.5">
                {[5, 4, 3, 2].map((stars) => {
                  const active = starFilter.includes(stars);
                  return (
                    <button
                      key={stars}
                      type="button"
                      onClick={() =>
                        setStarFilter((prev) =>
                          prev.includes(stars) ? prev.filter((s) => s !== stars) : [...prev, stars],
                        )
                      }
                      data-selected={active ? 'true' : 'false'}
                      className={`mti-option-card px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                        active
                          ? 'bg-gradient-to-r from-[#00026E] to-blue-700 text-white border-blue-700 shadow-sm'
                          : 'bg-white/85 border-indigo-200/75 text-slate-700 hover:text-[#00026E]'
                      }`}
                    >
                      {stars} ★
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="text-xs font-bold text-[#00026E] mb-2">Popular Filters</p>
              <div className="space-y-2 text-xs text-slate-700">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={freeCancelOnly}
                    onChange={(e) => setFreeCancelOnly(e.target.checked)}
                    className="accent-[#00026E]"
                  />
                  <span>Free Cancellation</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={breakfastOnly}
                    onChange={(e) => setBreakfastOnly(e.target.checked)}
                    className="accent-[#00026E]"
                  />
                  <span>Breakfast Included</span>
                </label>
              </div>
            </div>
          </div>
        </aside>

        {/* Results Column */}
        <div className="lg:col-span-9 space-y-4">
          <div className="mti-fare-list-bg rounded-xl border border-indigo-200/75 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <p className="text-xs font-bold text-[#00026E]">
              {filteredHotels.length} Available Hotels in {searchParams.city} ({computeNightsBetween(searchParams.checkInDate, searchParams.checkOutDate)} nights · {searchParams.rooms} room{searchParams.rooms > 1 ? 's' : ''})
            </p>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500 font-medium">Sort by:</span>
              <div className="w-44">
                <AnimatedSelectField
                  ariaLabel="Sort hotels by"
                  size="sm"
                  align="right"
                  value={sortBy}
                  onChange={(val) => setSortBy(val as typeof sortBy)}
                  options={[
                    { value: 'popularity', label: 'Popularity' },
                    { value: 'price_asc', label: 'Price: Low to High' },
                    { value: 'rating_desc', label: 'Guest Rating' },
                  ]}
                />
              </div>
            </div>
          </div>

          {loading ? (
            <AviationLoader
              mode="hotel"
              title={`Finding verified hotels & resorts in ${searchParams.city}...`}
              subtitle="Comparing live room availability, instant confirmation offers, and guest ratings."
            />
          ) : filteredHotels.length === 0 ? (
            <div className="mti-fare-list-bg rounded-xl border border-indigo-200/75 p-8 text-center">
              <p className="text-sm font-bold text-[#00026E]">No hotels match your current filters.</p>
            </div>
          ) : (
            filteredHotels.map((hotel) => {
              const savedId = `hotel_${hotel.id}`.replace(/[^a-zA-Z0-9_-]/g, '_');
              const isSaved = savedItems.some((s) => s.id === savedId);
              const stayRooms = hotel.requestedRooms ?? searchParams.rooms ?? 1;
              const stayBaseAmount = hotel.pricePerNight * hotel.nights * stayRooms;
              const hotelAgentFare = agentPricingEligible
                ? calculateAgentHotelFare({
                    baseRoomAmountUsd: stayBaseAmount,
                    settings,
                    userCommissionPercent: userProfile?.agentCommissionPercent,
                  })
                : null;
              const hotelUnitNightAgent = hotelAgentFare
                ? Math.round((hotelAgentFare.agentBaseAmount / Math.max(1, hotel.nights * stayRooms)) * 100) / 100
                : hotel.pricePerNight;
              return (
                <div
                  key={hotel.id}
                  className="mti-card-interactive mti-fare-list-bg rounded-xl border border-indigo-200/75 shadow-xs overflow-hidden grid grid-cols-1 md:grid-cols-12"
                >
                  <div className="md:col-span-4 relative bg-slate-100 min-h-[200px]">
                    <img
                      src={hotel.imageUrl || '/src/assets/images/dest_dubai_hotel_1796657924950.jpg'}
                      alt={hotel.name}
                      onError={(e) => {
                        e.currentTarget.src = '/src/assets/images/dest_dubai_hotel_1796657924950.jpg';
                      }}
                      className="h-full w-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                    {hotel.badgeTag && (
                      <span className="absolute left-3 top-3 rounded bg-[#00026E] text-[#FCCD03] text-[10px] font-extrabold px-2.5 py-1">
                        {hotel.badgeTag}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (!firebaseUser) {
                          onOpenAuth();
                          return;
                        }
                        void toggleSavedItem({
                          id: savedId,
                          itemType: 'hotel',
                          title: hotel.name,
                          subtitle: hotel.address,
                          price: hotel.pricePerNight,
                          currency: hotel.currency,
                          imageUrl: hotel.imageUrl,
                        });
                      }}
                      className={`absolute right-3 top-3 p-2 rounded-full shadow-sm cursor-pointer ${
                        isSaved ? 'bg-[#FCCD03] text-[#00026E]' : 'bg-white/90 text-slate-600'
                      }`}
                      aria-label="Save hotel"
                    >
                      <Bookmark className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="md:col-span-8 p-5 flex flex-col justify-between gap-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-amber-500 text-xs font-bold">
                            {'★'.repeat(hotel.starRating)}
                          </span>
                          {hotel.coupleFriendly && (
                            <span className="text-[11px] font-semibold text-emerald-700">· Couple Friendly</span>
                          )}
                          <span className="text-[11px] text-slate-400 font-semibold">
                            · Check-in {hotel.checkInTime || '02:00 PM'}
                          </span>
                        </div>
                        <h3 className="text-lg font-extrabold text-[#00026E] mt-0.5">{hotel.name}</h3>
                        <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                          <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          {hotel.address}
                        </p>
                      </div>

                      <div className="text-right">
                        <span className="inline-flex items-center gap-1 rounded-lg bg-[#00026E] text-white px-2.5 py-1 text-xs font-extrabold tabular-nums">
                          <Star className="h-3.5 w-3.5 text-[#FCCD03] fill-[#FCCD03]" />
                          {hotel.reviewScore}
                        </span>
                        <span className="block text-[11px] text-slate-500 mt-1">
                          {hotel.reviewLabel || 'Excellent'} ({hotel.reviewCount} reviews)
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 text-[11px] text-slate-600">
                      {hotel.amenities.slice(0, 4).map((am) => (
                        <span key={am} className="rounded-md bg-slate-100 px-2 py-1 font-medium">
                          {am}
                        </span>
                      ))}
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-end justify-between gap-3">
                      <div className="text-xs text-emerald-700 font-semibold space-y-0.5">
                        {hotel.freeCancellation && <p>✓ Free Cancellation available</p>}
                        {hotel.breakfastIncluded && <p>✓ Breakfast Included</p>}
                        <p className="text-[11px] text-slate-500 font-medium">
                          {hotel.rooms?.length || 4} Room Categories Available
                        </p>
                      </div>
                      <div className="text-right flex items-center gap-4">
                        <div>
                          {hotel.discountPercent && hotel.rackRatePerNight && (
                            <div className="flex items-center justify-end gap-1.5 text-xs">
                              <span className="font-extrabold text-rose-600">{hotel.discountPercent}% OFF</span>
                              <span className="line-through text-slate-400 tabular-nums">
                                {formatPrice(hotel.rackRatePerNight, hotel.currency)}
                              </span>
                            </div>
                          )}
                          <p className="text-lg font-extrabold text-[#00026E] tabular-nums">
                            {formatPrice(hotel.pricePerNight, hotel.currency)}
                            <span className="text-xs font-normal text-slate-500"> / room / night</span>
                          </p>
                          <p className="text-[11px] text-slate-500 tabular-nums">
                            {hotel.nights} nights · {stayRooms} room{stayRooms > 1 ? 's' : ''}: {formatPrice(stayBaseAmount, hotel.currency)} base
                          </p>
                          {agentPricingEligible && showAgentPrice && hotelAgentFare && (
                            <div className="mt-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-right space-y-0.5">
                              <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800">
                                Agent Net (-{hotelAgentFare.appliedPercent}% Base)
                              </div>
                              <div className="text-sm font-black text-emerald-900 tabular-nums">
                                {formatPrice(hotelAgentFare.agentPriceUsd, hotel.currency)}
                                <span className="text-[10px] font-semibold text-emerald-700"> total</span>
                              </div>
                              <div className="text-[10px] font-semibold text-emerald-700 tabular-nums">
                                {formatPrice(hotelUnitNightAgent, hotel.currency)}/nt net · Save {formatPrice(hotelAgentFare.savingsUsd, hotel.currency)}
                              </div>
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onSelectHotel(hotel)}
                          className="mti-btn-colorful mti-cta-sheen rounded-xl bg-gradient-to-r from-[#FCCD03] to-amber-400 hover:from-[#eec100] hover:to-amber-500 px-5 py-2.5 text-xs font-extrabold text-[#00026E] cursor-pointer shadow-sm"
                        >
                          See Rooms
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* View Hotels in Map Modal */}
      {mapModalOpen && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/65 backdrop-blur-[2px] p-3 sm:p-5 overflow-hidden" onClick={() => setMapModalOpen(false)}>
          <div className="mti-modal-colorful w-full max-w-3xl max-h-[90dvh] flex flex-col rounded-2xl overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mti-drawer-header-colorful text-white px-5 py-4 border-b border-white/15 flex items-center justify-between shrink-0">
              <h3 className="text-base font-extrabold">Hotel Map — {searchParams.city}</h3>
              <button type="button" onClick={() => setMapModalOpen(false)} className="p-1.5 rounded-lg hover:bg-white/15 text-white cursor-pointer"><X className="h-5 w-5" /></button>
            </div>
            <div className="relative flex-1 min-h-0 h-96 bg-gradient-to-br from-sky-100 via-teal-50 to-amber-50 p-6 overflow-y-auto">
              <div className="absolute inset-0 opacity-25 bg-[radial-gradient(#00026E_1px,transparent_1px)] [background-size:24px_24px]" />
              <div className="relative z-10 grid grid-cols-2 sm:grid-cols-3 gap-4 pt-4">
                {filteredHotels.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => {
                      setMapModalOpen(false);
                      onSelectHotel(h);
                    }}
                    className="mti-option-card mti-fare-list-bg rounded-xl border border-indigo-200/80 p-3 shadow-md hover:border-blue-600 text-left cursor-pointer"
                  >
                    <span className="inline-block rounded bg-gradient-to-r from-[#00026E] to-blue-700 text-[#FCCD03] px-2 py-0.5 text-[11px] font-extrabold tabular-nums">
                      {formatPrice(h.pricePerNight, h.currency)} / night
                    </span>
                    <p className="text-xs font-bold text-[#00026E] mt-1.5 truncate">{h.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">{h.address}</p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

interface HotelDetailsViewProps {
  hotel: HotelResult;
  searchParams: HotelSearchParams;
  initialSelectedRooms?: { room: HotelRoomOption; qty: number }[];
  onUpdateHotel?: (enriched: HotelResult) => void;
  onBack: () => void;
  onProceedToCheckout: (hotel: HotelResult, selectedRooms: { room: HotelRoomOption; qty: number }[]) => void;
}

export function HotelDetailsView({
  hotel,
  searchParams,
  initialSelectedRooms,
  onUpdateHotel,
  onBack,
  onProceedToCheckout,
}: HotelDetailsViewProps) {
  const { userProfile, userRole, settings, formatPrice } = useAuth();
  const agentPricingEligible = canViewAgentPrices(userProfile, userRole, settings);
  const appliedAgentPercent = agentPricingEligible
    ? resolveEffectiveAgentDiscountPercent(
        settings.agentDiscountPercent ?? 6,
        userProfile?.agentCommissionPercent,
      )
    : 0;
  const [activeHotel, setActiveHotel] = useState<HotelResult>(hotel);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [hydratingLive, setHydratingLive] = useState(false);
  const [activeAnchor, setActiveAnchor] = useState<'rooms' | 'nearby' | 'facilities' | 'policy'>('rooms');

  useEffect(() => {
    setActiveHotel(hotel);
    setActivePhotoIndex(0);
  }, [hotel.id]);

  // Quietly enrich live Booking.com hotels with full gallery photos, address & facilities
  useEffect(() => {
    if (!/^\d+$/.test(hotel.id)) return;
    let cancelled = false;
    setHydratingLive(true);
    const qs = new URLSearchParams({
      hotelId: hotel.id,
      checkInDate: searchParams.checkInDate,
      checkOutDate: searchParams.checkOutDate,
      adults: String(searchParams.adults),
      rooms: String(searchParams.rooms),
    });
    fetch(`/api/hotels/details?${qs.toString()}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || !data.live) return;
        setActiveHotel((prev) => {
          const merged = mergeLiveHotelDetails(prev, data.details, data.photos);
          onUpdateHotel?.(merged);
          return merged;
        });
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setHydratingLive(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hotel.id, searchParams.checkInDate, searchParams.checkOutDate, searchParams.adults, searchParams.rooms]);

  const rooms = activeHotel.rooms ?? [];

  const [quantities, setQuantities] = useState<Record<string, number>>(() => {
    if (initialSelectedRooms && initialSelectedRooms.length > 0) {
      const map: Record<string, number> = {};
      initialSelectedRooms.forEach((item) => {
        if (item.qty > 0) map[item.room.id] = item.qty;
      });
      if (Object.keys(map).length > 0) return map;
    }
    const first = (hotel.rooms ?? [])[0];
    const desiredRooms = Math.max(1, searchParams.rooms || 1);
    return first ? { [first.id]: Math.min(first.roomsLeft || 5, desiredRooms) } : {};
  });

  const [mealPlans, setMealPlans] = useState<Record<string, HotelMealPlanCode>>(() => {
    const initialMap: Record<string, HotelMealPlanCode> = {};
    (hotel.rooms ?? []).forEach((rm) => {
      initialMap[rm.id] = rm.mealPlanCode || (rm.breakfastIncluded ? 'BB' : 'RO');
    });
    if (initialSelectedRooms) {
      initialSelectedRooms.forEach((item) => {
        initialMap[item.room.id] =
          item.room.mealPlanCode || (item.room.breakfastIncluded ? 'BB' : 'RO');
      });
    }
    return initialMap;
  });

  const resolvedRooms = useMemo(
    () =>
      rooms.map((rm) => {
        const plan = mealPlans[rm.id] || rm.mealPlanCode || (rm.breakfastIncluded ? 'BB' : 'RO');
        return applyMealPlanToRoom(rm, plan);
      }),
    [rooms, mealPlans],
  );

  const selectedList = useMemo(
    () =>
      resolvedRooms
        .filter((r) => (quantities[r.id] ?? 0) > 0)
        .map((room) => ({ room, qty: quantities[room.id] })),
    [resolvedRooms, quantities],
  );

  const nights = Math.max(
    1,
    activeHotel.nights || computeNightsBetween(searchParams.checkInDate, searchParams.checkOutDate),
  );
  const requestedGuests = Math.max(1, searchParams.adults + searchParams.children);
  const totalRoomsSelected = selectedList.reduce((sum, item) => sum + item.qty, 0);
  const totalGuestCapacity = selectedList.reduce(
    (sum, item) => sum + Math.max(1, item.room.maxGuests || 2) * item.qty,
    0,
  );
  const capacityCovered = totalRoomsSelected > 0 && totalGuestCapacity >= requestedGuests;

  const unitStayBase = selectedList.reduce(
    (acc, item) => acc + item.room.discountedRate * item.qty * nights,
    0,
  );

  const syncedPricing = useMemo(
    () =>
      calculateBookingPricing({
        unitBasePrice: unitStayBase,
        bookingType: 'hotel',
        travelersCount: requestedGuests,
        settings,
        applyAgentDiscount: agentPricingEligible && appliedAgentPercent > 0,
        agentDiscountPercent: appliedAgentPercent,
      }),
    [unitStayBase, requestedGuests, settings, agentPricingEligible, appliedAgentPercent],
  );

  const gallery = useMemo(() => {
    const raw = [
      ...(activeHotel.galleryImages ?? []),
      activeHotel.imageUrl || '',
      '/src/assets/images/dest_dubai_hotel_1796657924950.jpg',
      '/src/assets/images/dest_london_suite_1796657926337.jpg',
      '/src/assets/images/dest_tokyo_skyline_1796657926199.jpg',
      '/src/assets/images/promo_hotel_resort_deal_1796684998662.jpg',
    ].filter((u, i, arr) => Boolean(u) && arr.indexOf(u) === i);
    return raw.slice(0, 6);
  }, [activeHotel.galleryImages, activeHotel.imageUrl]);

  const primaryPhoto = gallery[activePhotoIndex] || gallery[0] || '/src/assets/images/dest_dubai_hotel_1796657924950.jpg';
  const sideThumbnails = gallery.slice(1, 5);

  return (
    <div className="mti-stage-animated bg-[#F5F7FA] min-h-screen py-8">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" onClick={onBack} className="text-xs font-bold text-[#00026E] hover:underline cursor-pointer">
            ← Back to Hotels in {searchParams.city}
          </button>
          <span className="text-[11px] font-semibold text-slate-500">
            Check-in {activeHotel.checkInTime || '02:00 PM'} · Check-out {activeHotel.checkOutTime || '11:00 AM'}
            {hydratingLive ? ' · Syncing live room photos...' : ''}
          </span>
        </div>

        {/* Interactive Gallery + Property Summary Header */}
        <div className="mti-fare-list-bg rounded-2xl border border-indigo-200/75 overflow-hidden shadow-xs">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2 p-2">
            <div className="md:col-span-7 h-64 sm:h-80 overflow-hidden rounded-xl relative bg-slate-100">
              <img
                src={primaryPhoto}
                alt={activeHotel.name}
                onError={(e) => {
                  e.currentTarget.src = '/src/assets/images/dest_dubai_hotel_1796657924950.jpg';
                }}
                className="h-full w-full object-cover transition-all duration-300"
                referrerPolicy="no-referrer"
              />
              {gallery.length > 1 && (
                <span className="absolute bottom-3 left-3 rounded-lg bg-slate-950/70 text-white px-2.5 py-1 text-[10px] font-bold">
                  Photo {activePhotoIndex + 1} of {gallery.length}
                </span>
              )}
            </div>
            <div className="md:col-span-5 grid grid-cols-2 gap-2">
              {sideThumbnails.map((thumbUrl, idx) => {
                const targetIndex = idx + 1;
                const isSelected = activePhotoIndex === targetIndex;
                return (
                  <button
                    key={`${thumbUrl}-${idx}`}
                    type="button"
                    onClick={() => setActivePhotoIndex(targetIndex)}
                    className={`relative h-32 sm:h-39 w-full overflow-hidden rounded-xl cursor-pointer border-2 transition-all ${
                      isSelected ? 'border-[#00026E] ring-2 ring-[#FCCD03]' : 'border-transparent hover:border-blue-400'
                    }`}
                  >
                    <img
                      src={thumbUrl}
                      alt={`${activeHotel.name} view ${targetIndex + 1}`}
                      onError={(e) => {
                        e.currentTarget.src = '/src/assets/images/dest_london_suite_1796657926337.jpg';
                      }}
                      className="h-full w-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-6 flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-amber-500 font-bold">{'★'.repeat(activeHotel.starRating)}</span>
                <span className="font-extrabold text-[#00026E]">{activeHotel.reviewScore} {activeHotel.reviewLabel || 'Excellent'}</span>
                <span className="text-slate-500">({activeHotel.reviewCount} reviews)</span>
                <span className="rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700">
                  Instant Confirmation
                </span>
              </div>
              <h1 className="text-2xl font-extrabold text-[#00026E] mt-1">{activeHotel.name}</h1>
              <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" /> {activeHotel.address}
              </p>
              {activeHotel.description && (
                <p className="text-xs text-slate-600 mt-2 max-w-2xl leading-relaxed">{activeHotel.description}</p>
              )}
            </div>
            <div className="text-right">
              <span className="text-xs text-slate-500 block">Starts From</span>
              <span className="text-2xl font-extrabold text-[#00026E] tabular-nums">
                {formatPrice(activeHotel.pricePerNight, activeHotel.currency)}
              </span>
              <span className="block text-[11px] text-slate-400">per room / night</span>
            </div>
          </div>

          {/* Tabs: ROOMS | WHAT'S NEARBY | FACILITIES | POLICY */}
          <div className="border-t border-slate-200 px-6 flex gap-6 text-xs font-extrabold overflow-x-auto">
            {(
              [
                ['rooms', `ROOMS (${resolvedRooms.length})`],
                ['nearby', "WHAT'S NEARBY"],
                ['facilities', 'FACILITIES'],
                ['policy', 'POLICY'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveAnchor(id)}
                className={`py-3.5 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  activeAnchor === id
                    ? 'border-[#00026E] text-[#00026E]'
                    : 'border-transparent text-slate-500 hover:text-[#00026E]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Rooms + Sticky Pricing Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            {activeAnchor === 'rooms' && (
              <>
                {/* Guest Capacity & Selection Status Bar */}
                <div
                  className={`rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs ${
                    capacityCovered
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-amber-50 border-amber-300 text-amber-950'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold">
                    <Users className="h-4 w-4 shrink-0" />
                    <span>
                      Requested Stay: {searchParams.rooms} Room(s) · {requestedGuests} Guest(s) ({searchParams.adults} Adults, {searchParams.children} Kids)
                    </span>
                  </div>
                  <span className="font-extrabold">
                    {totalRoomsSelected === 0
                      ? 'Select at least 1 room below'
                      : capacityCovered
                        ? `✓ Covered (${totalRoomsSelected} Room · Max ${totalGuestCapacity} Guests)`
                        : `Selected rooms fit ${totalGuestCapacity} of ${requestedGuests} guests — add a room or upgrade to Family Suite`}
                  </span>
                </div>

                {resolvedRooms.map((rm) => {
                  const qty = quantities[rm.id] ?? 0;
                  const currentPlan: HotelMealPlanCode = rm.mealPlanCode || (rm.breakfastIncluded ? 'BB' : 'RO');
                  return (
                    <div
                      key={rm.id}
                      className={`mti-fare-list-bg rounded-xl border p-5 flex flex-col gap-4 shadow-xs transition-colors ${
                        qty > 0 ? 'border-[#00026E] ring-1 ring-[#00026E]/20' : 'border-indigo-200/75'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row justify-between gap-4">
                        <div className="space-y-2 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-extrabold text-[#00026E]">{rm.name}</h3>
                            {qty > 0 && (
                              <span className="rounded-md bg-[#00026E] text-[#FCCD03] px-2 py-0.5 text-[10px] font-extrabold">
                                {qty} Selected
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-medium text-slate-600">{rm.bedConfig}</p>

                          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
                            <span className="inline-flex items-center gap-1">
                              <Users className="h-3.5 w-3.5 text-blue-600" />
                              Up to {rm.maxGuests} Guests
                            </span>
                            {rm.roomSizeSqm && (
                              <span className="inline-flex items-center gap-1">
                                <Maximize2 className="h-3 w-3 text-teal-600" />
                                {rm.roomSizeSqm} m²
                              </span>
                            )}
                            {rm.viewType && (
                              <span className="inline-flex items-center gap-1 text-indigo-700">
                                <Sparkles className="h-3 w-3" />
                                {rm.viewType}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-2 text-[11px]">
                            {rm.breakfastIncluded && (
                              <span className="text-emerald-700 font-semibold">
                                ✓ {rm.mealPlanLabel || 'Breakfast Included (BB)'}
                              </span>
                            )}
                            {rm.refundable && (
                              <span className="text-emerald-700 font-semibold">
                                ✓ Free cancellation until {rm.freeCancellationUntil || '00:01 before check-in day'}
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {rm.amenities.map((a) => (
                              <span key={a} className="rounded bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                                {a}
                              </span>
                            ))}
                          </div>
                          <p className="text-[11px] font-bold text-rose-600">
                            Only {rm.roomsLeft} room{rm.roomsLeft === 1 ? '' : 's'} left at this rate!
                          </p>
                        </div>

                        <div className="sm:text-right flex flex-col justify-between items-start sm:items-end shrink-0">
                          <div>
                            <span className="inline-block rounded bg-rose-50 text-rose-700 px-2 py-0.5 text-[10px] font-bold">
                              {rm.discountPercent}% OFF
                            </span>
                            <span className="block text-xs line-through text-slate-400 mt-1 tabular-nums">
                              {formatPrice(rm.rackRate, activeHotel.currency)}
                            </span>
                            <span className="block text-lg font-extrabold text-[#00026E] tabular-nums">
                              {formatPrice(rm.discountedRate, activeHotel.currency)}
                            </span>
                            <span className="block text-[11px] text-slate-500 tabular-nums">
                              per night · excludes MTI fees &amp; VAT
                            </span>
                            {agentPricingEligible && appliedAgentPercent > 0 && (
                              <span className="inline-block mt-1 rounded bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800 tabular-nums">
                                Agent Base: {formatPrice(Math.round(rm.discountedRate * (1 - appliedAgentPercent / 100) * 100) / 100, activeHotel.currency)}/nt (-{appliedAgentPercent}%)
                              </span>
                            )}
                          </div>

                          <div className="mt-3">
                            {qty === 0 ? (
                              <button
                                type="button"
                                onClick={() => setQuantities({ ...quantities, [rm.id]: 1 })}
                                className="mti-btn-colorful rounded-lg bg-gradient-to-r from-[#FCCD03] to-amber-400 hover:from-[#eec100] hover:to-amber-500 px-5 py-2 text-xs font-extrabold text-[#00026E] cursor-pointer shadow-sm"
                              >
                                Select Room
                              </button>
                            ) : (
                              <div className="inline-flex items-center gap-2 rounded-lg border-2 border-[#00026E] bg-white px-2.5 py-1">
                                <button
                                  type="button"
                                  aria-label={`Decrease quantity for ${rm.name}`}
                                  onClick={() => setQuantities({ ...quantities, [rm.id]: Math.max(0, qty - 1) })}
                                  className="p-1 text-[#00026E] cursor-pointer"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="text-xs font-extrabold text-[#00026E] w-5 text-center tabular-nums">{qty}</span>
                                <button
                                  type="button"
                                  aria-label={`Increase quantity for ${rm.name}`}
                                  onClick={() => setQuantities({ ...quantities, [rm.id]: Math.min(rm.roomsLeft, qty + 1) })}
                                  className="p-1 text-[#00026E] cursor-pointer"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Meal Plan Upgrade / Selector Bar */}
                      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-600 flex items-center gap-1.5">
                          <Utensils className="h-3.5 w-3.5 text-emerald-600" />
                          Select Meal Plan:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {(['RO', 'BB', 'HB'] as const).map((planCode) => {
                            const previewRoom = applyMealPlanToRoom(rm, planCode);
                            const isActivePlan = currentPlan === planCode;
                            const labelShort =
                              planCode === 'RO'
                                ? 'Room Only (RO)'
                                : planCode === 'BB'
                                  ? 'Breakfast Included (BB)'
                                  : 'Half Board (HB)';
                            return (
                              <button
                                key={planCode}
                                type="button"
                                data-selected={isActivePlan ? 'true' : 'false'}
                                onClick={() => setMealPlans((prev) => ({ ...prev, [rm.id]: planCode }))}
                                className={`mti-option-card rounded-lg border px-2.5 py-1.5 text-[11px] font-bold cursor-pointer transition-all ${
                                  isActivePlan
                                    ? 'bg-gradient-to-r from-[#00026E] to-blue-700 text-white border-blue-700 shadow-xs'
                                    : 'bg-white text-slate-700 border-indigo-200 hover:border-blue-400'
                                }`}
                              >
                                <span>{labelShort}</span>
                                <span className={`ml-1.5 font-mono text-[10px] ${isActivePlan ? 'text-[#FCCD03]' : 'text-slate-500'}`}>
                                  {formatPrice(previewRoom.discountedRate, activeHotel.currency)}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </>
            )}

            {activeAnchor === 'nearby' && (
              <div className="mti-fare-list-bg rounded-xl border border-indigo-200/75 p-6 space-y-3">
                <h3 className="text-base font-extrabold text-[#00026E]">What&apos;s Nearby</h3>
                <ul className="space-y-2 text-xs text-slate-700">
                  {(activeHotel.nearbyLandmarks ?? [`0.5 km from ${activeHotel.city} Center`, `5 km from Airport`]).map((l) => (
                    <li key={l} className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-[#00026E]" /> {l}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {activeAnchor === 'facilities' && (
              <div className="mti-fare-list-bg rounded-xl border border-indigo-200/75 p-6 space-y-3">
                <h3 className="text-base font-extrabold text-[#00026E]">Facilities &amp; Amenities</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs text-slate-700">
                  {activeHotel.amenities.map((a) => (
                    <div key={a} className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" /> {a}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {activeAnchor === 'policy' && (
              <div className="mti-fare-list-bg rounded-xl border border-indigo-200/75 p-6 space-y-2.5 text-xs text-slate-700">
                <h3 className="text-base font-extrabold text-[#00026E]">Hotel Policy &amp; Check-In Rules</h3>
                <p>
                  <strong>Check-in:</strong> {activeHotel.checkInTime || '02:00 PM'} ·{' '}
                  <strong>Check-out:</strong> {activeHotel.checkOutTime || '11:00 AM'}
                </p>
                {(activeHotel.policies ?? [
                  'Valid Passport or NID is required for all adult guests upon arrival.',
                  'Free cancellation prior to 00:01 before check-in day unless noted non-refundable.',
                ]).map((p) => (
                  <p key={p}>• {p}</p>
                ))}
              </div>
            )}
          </div>

          {/* Sticky Pricing Summary — Exact Parity with HotelCheckoutView */}
          <aside className="lg:col-span-4">
            <div className="sticky top-20 mti-price-box-animated rounded-xl p-5 space-y-4 shadow-sm">
              <h3 className="text-base font-extrabold text-[#00026E] border-b border-indigo-200/70 pb-3">
                Stay &amp; Price Summary
              </h3>
              <div className="rounded-lg bg-white/80 border border-indigo-100 p-3 text-xs space-y-1">
                <p className="font-bold text-[#00026E]">
                  {searchParams.checkInDate} ({activeHotel.checkInTime || '02:00 PM'}) → {searchParams.checkOutDate} ({activeHotel.checkOutTime || '11:00 AM'})
                </p>
                <p className="text-slate-600">
                  {nights} Night{nights > 1 ? 's' : ''} · {totalRoomsSelected} Room{totalRoomsSelected === 1 ? '' : 's'} · {requestedGuests} Guest{requestedGuests === 1 ? '' : 's'}
                </p>
              </div>
              {selectedList.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">Select at least 1 room to continue.</p>
              ) : (
                <>
                  <div className="space-y-2 text-xs">
                    {selectedList.map(({ room, qty }) => (
                      <div key={room.id} className="flex justify-between gap-2 pb-1 border-b border-indigo-100/80">
                        <div>
                          <span className="block font-bold text-[#00026E]">
                            {qty}x {room.name}
                          </span>
                          <span className="block text-[10px] text-emerald-700 font-semibold">
                            {room.mealPlanLabel || formatHotelMealPlanLabel(room.mealPlanCode || 'BB')}
                          </span>
                        </div>
                        <span className="font-bold tabular-nums shrink-0">
                          {formatPrice(room.discountedRate * qty * nights, activeHotel.currency)}
                        </span>
                      </div>
                    ))}
                    <div className="flex justify-between text-slate-600">
                      <span>Room Charges ({nights} nights)</span>
                      <span className="font-bold tabular-nums">{formatPrice(syncedPricing.baseAmount, activeHotel.currency)}</span>
                    </div>
                    {syncedPricing.agentDiscountAmount > 0 && (
                      <>
                        <div className="flex justify-between text-emerald-700 font-bold">
                          <span>Agent Discount (-{syncedPricing.agentAppliedPercent}% on Base)</span>
                          <span className="tabular-nums">-{formatPrice(syncedPricing.agentDiscountAmount, activeHotel.currency)}</span>
                        </div>
                        <div className="flex justify-between text-emerald-900 font-semibold">
                          <span>Agent Net Room Base</span>
                          <span className="tabular-nums">{formatPrice(syncedPricing.agentBaseAmount, activeHotel.currency)}</span>
                        </div>
                      </>
                    )}
                    <div className="flex justify-between text-slate-600">
                      <span>Service &amp; Fees</span>
                      <span className="font-bold tabular-nums">{formatPrice(syncedPricing.markupAmount, activeHotel.currency)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>VAT &amp; Taxes</span>
                      <span className="font-bold tabular-nums">{formatPrice(syncedPricing.taxAmount, activeHotel.currency)}</span>
                    </div>
                    <div className="pt-3 border-t border-indigo-200/70 flex justify-between font-extrabold text-[#00026E] text-sm">
                      <span>{syncedPricing.agentDiscountAmount > 0 ? 'Final Agent Net Total' : 'Payable Total'}</span>
                      <span className="text-base tabular-nums">{formatPrice(syncedPricing.totalAmount, activeHotel.currency)}</span>
                    </div>
                    {syncedPricing.agentDiscountAmount > 0 && (
                      <p className="text-[10px] font-semibold text-emerald-700">
                        Agent Net locked: (Room Base − %) + Fees &amp; Taxes = Booking Total
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onProceedToCheckout(activeHotel, selectedList)}
                    className="mti-btn-colorful mti-cta-sheen w-full rounded-xl bg-gradient-to-r from-[#FCCD03] to-amber-400 hover:from-[#eec100] hover:to-amber-500 py-3 text-sm font-extrabold text-[#00026E] cursor-pointer shadow-sm"
                  >
                    Continue to Guest Details
                  </button>
                </>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

interface HotelCheckoutViewProps {
  hotel: HotelResult;
  selectedRooms: { room: HotelRoomOption; qty: number }[];
  searchParams: HotelSearchParams;
  onBack: () => void;
  onProceedToPayment: (draftBooking: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>) => void;
}

export function HotelCheckoutView({
  hotel,
  selectedRooms,
  searchParams,
  onBack,
  onProceedToPayment,
}: HotelCheckoutViewProps) {
  const { firebaseUser, userProfile, userRole, settings, promotions, formatPrice } = useAuth();
  const agentPricingEligible = canViewAgentPrices(userProfile, userRole, settings);
  const appliedAgentPercent = agentPricingEligible
    ? resolveEffectiveAgentDiscountPercent(
        settings.agentDiscountPercent ?? 6,
        userProfile?.agentCommissionPercent,
      )
    : 0;
  const [savedTravelers, setSavedTravelers] = useState<SavedTraveler[]>([]);
  const totalGuests = Math.max(1, searchParams.adults + searchParams.children);
  const [passengers, setPassengers] = useState<BookingPassenger[]>(() =>
    buildInitialPassengerList({
      count: totalGuests,
      adults: searchParams.adults,
      children: searchParams.children,
      userProfile,
      fallbackEmailName: firebaseUser?.displayName || firebaseUser?.email?.split('@')[0],
    }),
  );
  const [guestEmail, setGuestEmail] = useState(userProfile?.email || firebaseUser?.email || '');
  const [guestPhone, setGuestPhone] = useState(userProfile?.phone || '');
  const [arrivalWindow, setArrivalWindow] = useState('14:00 - 18:00');
  const [specialRequests, setSpecialRequests] = useState('Non-smoking room, High floor if available');
  const [selectedPromoCode, setSelectedPromoCode] = useState('');
  const [couponInput, setCouponInput] = useState('');
  const [couponMessage, setCouponMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (firebaseUser) {
      void fetchUserTravelers(firebaseUser.uid).then(setSavedTravelers).catch(() => {});
    }
  }, [firebaseUser]);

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
    if (!guestEmail && (userProfile?.email || firebaseUser?.email)) {
      setGuestEmail(userProfile?.email || firebaseUser?.email || '');
    }
    if (!guestPhone && userProfile?.phone) setGuestPhone(userProfile.phone);
  }, [userProfile, firebaseUser, guestEmail, guestPhone]);

  const nights = hotel.nights || computeNightsBetween(searchParams.checkInDate, searchParams.checkOutDate);
  const unitStayBase = selectedRooms.reduce(
    (sum, item) => sum + item.room.discountedRate * item.qty * nights,
    0,
  );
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
        unitBasePrice: unitStayBase,
        bookingType: 'hotel',
        travelersCount: Math.max(1, searchParams.adults + searchParams.children),
        settings,
        promo: activePromo,
        applyAgentDiscount: agentPricingEligible && appliedAgentPercent > 0,
        agentDiscountPercent: appliedAgentPercent,
      }),
    [
      unitStayBase,
      searchParams.adults,
      searchParams.children,
      settings,
      activePromo,
      agentPricingEligible,
      appliedAgentPercent,
    ],
  );

  const hotelPromos = useMemo(
    () =>
      promotions.filter(
        (p) => p.active && !p.secret && (p.category === 'hotel' || p.category === 'other'),
      ),
    [promotions],
  );

  const handleApplyCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setSelectedPromoCode('');
      setCouponMessage('');
      return;
    }
    const found = promotions.find((p) => p.active && p.code.toUpperCase() === code);
    if (!found) {
      setCouponMessage('Coupon code not found or expired.');
      return;
    }
    setSelectedPromoCode(found.code);
    setCouponMessage(found.secret ? `VIP offer ${found.code} applied!` : `Promo ${found.code} applied!`);
  };

  const handleContinue = (e: React.FormEvent) => {
    e.preventDefault();
    const manifestErr = validatePassengerManifest(passengers, {
      requireDob: false,
      requirePassport: false,
      travelDate: searchParams.checkInDate,
    });
    if (manifestErr) {
      setError(manifestErr);
      return;
    }
    const lead = passengers[0];
    const resolvedGuestName = `${lead.title} ${lead.firstName} ${lead.lastName}`.trim();
    const travelers = Math.max(1, searchParams.adults + searchParams.children);
    const check = validateBookingInput({
      customerName: resolvedGuestName,
      customerEmail: guestEmail,
      checkInDate: searchParams.checkInDate,
      travelersCount: travelers,
    });
    if (!check.valid) {
      setError(check.errors[0]);
      return;
    }
    setError('');
    const roomSummary = selectedRooms
      .map((r) => `${r.qty}x ${r.room.name}${r.room.mealPlanCode ? ` (${r.room.mealPlanCode})` : ''}`)
      .join(', ');
    const combinedNotes = [
      arrivalWindow ? `Check-in Arrival: ${arrivalWindow}.` : '',
      specialRequests.trim(),
    ]
      .filter(Boolean)
      .join(' ')
      .slice(0, 490);
    const activeUser = getActiveClientUser() ?? firebaseUser;
    const itineraryMeta = buildHotelItineraryMeta({
      hotel,
      selectedRooms,
      checkInDate: searchParams.checkInDate,
      checkOutDate: searchParams.checkOutDate,
      baseAmountUsd: pricing.baseAmount,
      markupAmountUsd: pricing.markupAmount,
      taxAmountUsd: pricing.taxAmount,
      couponCode: activePromo?.code || 'MTI10',
    });
    onProceedToPayment({
      bookingRef: generateBookingRef(),
      userId: activeUser?.uid || 'guest',
      customerName: resolvedGuestName,
      customerEmail: guestEmail.trim().toLowerCase(),
      customerPhone: guestPhone.trim(),
      bookingType: 'hotel',
      title: hotel.name,
      subtitle: `${nights} nights · ${roomSummary}`,
      destination: hotel.city,
      checkInDate: searchParams.checkInDate,
      checkOutDate: searchParams.checkOutDate,
      travelersCount: Math.max(1, searchParams.adults + searchParams.children),
      passengers,
      baseAmount: pricing.baseAmount,
      markupAmount: pricing.markupAmount,
      taxAmount: pricing.taxAmount,
      discountAmount: pricing.discountAmount,
      totalAmount: pricing.totalAmount,
      currency: 'USD',
      provider: hotel.provider,
      promoCode:
        pricing.agentDiscountAmount > 0
          ? activePromo?.code
            ? `${activePromo.code} + AGENT-${pricing.agentAppliedPercent}%`
            : `AGENT-${pricing.agentAppliedPercent}%`
          : activePromo?.code || '',
      itineraryMeta,
      status: 'pending',
      paymentStatus: 'unpaid',
      notes: combinedNotes,
    });
  };

  return (
    <div className="mti-stage-animated bg-[#F5F7FA] min-h-screen py-8">
      <div className="max-w-[1140px] mx-auto px-4 sm:px-6">
        <button type="button" onClick={onBack} className="text-xs font-bold text-[#00026E] hover:underline mb-4 cursor-pointer">
          ← Back to Room Selection
        </button>

        <form onSubmit={handleContinue} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-5">
            <div className="mti-fare-list-bg rounded-xl border border-indigo-200/75 p-5 shadow-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-[#00026E]">Review Your Hotel Stay</h2>
                <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-0.5">
                  Check-in {hotel.checkInTime || '02:00 PM'} · Check-out {hotel.checkOutTime || '11:00 AM'}
                </span>
              </div>
              <p className="text-sm font-bold text-slate-800">{hotel.name}</p>
              <p className="text-xs text-slate-500">
                {hotel.address} · {searchParams.checkInDate} → {searchParams.checkOutDate} ({nights} nights)
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {selectedRooms.map((r) => (
                  <span
                    key={r.room.id}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-1 text-[11px] font-bold text-[#00026E]"
                  >
                    <BedDouble className="h-3.5 w-3.5 text-blue-600" />
                    {r.qty}x {r.room.name} · {r.room.mealPlanLabel || formatHotelMealPlanLabel(r.room.mealPlanCode || 'BB')}
                  </span>
                ))}
              </div>
            </div>

            <div className="mti-fare-list-bg rounded-xl border border-indigo-200/75 p-5 space-y-4 shadow-xs">
              <div>
                <h3 className="text-sm font-extrabold text-[#00026E]">
                  Guest Identity &amp; Check-in Details ({passengers.length} {passengers.length === 1 ? 'Guest' : 'Guests'})
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Passport or NID details help verify hotel check-in smoothly.
                </p>
              </div>

              {error && <div className="rounded bg-rose-50 p-2 text-xs text-rose-700">{error}</div>}

              <PassengerManifestForm
                passengers={passengers}
                onChange={setPassengers}
                savedTravelers={savedTravelers}
                travelDate={searchParams.checkInDate}
                requireDob={false}
                requirePassport={false}
                showFlightPreferences={false}
                compact
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1.5">Confirmation Email *</label>
                  <div className="mti-field-box mti-input-colorful relative rounded-xl">
                    <Mail className="h-3.5 w-3.5 text-blue-600/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      required
                      value={guestEmail}
                      onChange={(e) => setGuestEmail(e.target.value)}
                      placeholder="Confirmation Email"
                      className="w-full min-h-[42px] rounded-xl bg-transparent pl-8 pr-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1.5">Phone Number</label>
                  <div className="mti-field-box mti-input-colorful relative rounded-xl">
                    <Phone className="h-3.5 w-3.5 text-blue-600/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                      placeholder="+880 1XXX-XXXXXX"
                      className="w-full min-h-[42px] rounded-xl bg-transparent pl-8 pr-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1.5 flex items-center gap-1">
                    <Clock className="h-3 w-3 text-[#00026E]" />
                    <span>Estimated Arrival</span>
                  </label>
                  <AnimatedSelectField
                    ariaLabel="Estimated hotel check-in arrival"
                    value={arrivalWindow}
                    onChange={setArrivalWindow}
                    align="right"
                    options={[
                      { value: 'Before 12:00', label: 'Early (Before 12:00)', description: 'Subject to availability', badge: 'EARLY', icon: <Clock className="h-3.5 w-3.5" /> },
                      { value: '14:00 - 18:00', label: 'Standard (14:00 - 18:00)', description: 'Regular check-in window', badge: 'STD', icon: <Clock className="h-3.5 w-3.5" /> },
                      { value: '18:00 - 22:00', label: 'Evening (18:00 - 22:00)', description: 'Guaranteed room hold', badge: 'EVE', icon: <Clock className="h-3.5 w-3.5" /> },
                      { value: 'After 22:00', label: 'Late Night (22:00+)', description: '24h front desk alert', badge: 'LATE', icon: <Clock className="h-3.5 w-3.5" /> },
                    ]}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-[11px] font-bold text-slate-700">
                  Stay Preferences &amp; Special Requests
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Non-smoking room',
                    'High floor if available',
                    'King size bed',
                    'Early check-in',
                    'Quiet room away from elevator',
                    'Airport pickup',
                  ].map((pref) => {
                    const active = specialRequests.toLowerCase().includes(pref.toLowerCase());
                    return (
                      <button
                        key={pref}
                        type="button"
                        data-selected={active ? 'true' : 'false'}
                        onClick={() => {
                          const parts = specialRequests
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean);
                          const nextParts = active
                            ? parts.filter((s) => s.toLowerCase() !== pref.toLowerCase())
                            : [...parts, pref];
                          setSpecialRequests(nextParts.join(', '));
                        }}
                        className={`mti-option-card inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                          active
                            ? 'bg-gradient-to-r from-[#00026E] to-blue-700 text-white border-blue-700 shadow-sm'
                            : 'bg-white/85 text-slate-600 border-indigo-200/75 hover:text-[#00026E]'
                        }`}
                      >
                        {active && <Check className="mti-check-pop h-3 w-3 text-[#FCCD03]" />}
                        <span>{pref}</span>
                      </button>
                    );
                  })}
                </div>
                <textarea
                  rows={2}
                  value={specialRequests}
                  onChange={(e) => setSpecialRequests(e.target.value)}
                  className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-xs font-medium text-slate-900 focus:outline-none"
                />
              </div>
            </div>

            <div className="mti-fare-list-bg rounded-2xl border border-indigo-200/75 p-5 space-y-3.5 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-[#00026E] flex items-center gap-1.5">
                  <Tag className="h-4 w-4 text-blue-600" /> Apply Hotel Promo Code
                </h3>
                {activePromo && (
                  <span className="mti-check-pop rounded-md bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700">
                    {activePromo.code} Active
                  </span>
                )}
              </div>
              <div className="flex gap-2">
                <div className="mti-field-box mti-input-colorful flex-1 relative rounded-xl">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={couponInput}
                    onChange={(e) => setCouponInput(e.target.value)}
                    placeholder="Enter promo or secret VIP code"
                    className="w-full min-h-[42px] rounded-xl bg-transparent pl-8 pr-3 py-2 text-xs uppercase font-mono font-bold text-slate-900 focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleApplyCoupon}
                  className="mti-btn-colorful rounded-xl bg-gradient-to-r from-[#00026E] to-blue-700 hover:from-[#0B177C] hover:to-blue-800 px-5 py-2 text-xs font-extrabold text-white cursor-pointer shadow-sm"
                >
                  Apply
                </button>
              </div>
              {couponMessage && (
                <p className={`mti-panel-enter text-xs font-semibold ${activePromo ? 'text-emerald-700' : 'text-rose-600'}`}>
                  {couponMessage}
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {hotelPromos.map((p) => {
                  const active = selectedPromoCode === p.code;
                  return (
                    <label
                      key={p.id}
                      data-selected={active ? 'true' : 'false'}
                      className={`mti-option-card rounded-xl border p-3.5 flex items-center gap-3 cursor-pointer text-xs ${
                        active ? 'border-blue-600 bg-gradient-to-r from-blue-50 via-cyan-50 to-amber-50 shadow-sm' : 'border-indigo-200/75 bg-white/85'
                      }`}
                    >
                      <input
                        type="radio"
                        name="hotelPromo"
                        checked={active}
                        onChange={() => {
                          setSelectedPromoCode(p.code);
                          setCouponInput(p.code);
                          setCouponMessage(`Promo ${p.code} applied!`);
                        }}
                        className="sr-only"
                      />
                      <span
                        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors ${
                          active ? 'bg-gradient-to-r from-[#00026E] to-blue-700 border-blue-700 text-[#FCCD03]' : 'border-slate-300 bg-white'
                        }`}
                      >
                        {active && <Check className="mti-check-pop h-3 w-3" />}
                      </span>
                      <div className="min-w-0">
                        <p className="font-extrabold text-[#00026E]">{p.title}</p>
                        <p className="font-mono text-[11px] font-bold text-slate-500">{p.code}</p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          <aside className="lg:col-span-4">
            <div className="sticky top-20 mti-price-box-animated rounded-xl p-5 space-y-4">
              <h3 className="text-base font-extrabold text-[#00026E] border-b border-indigo-200/70 pb-3">
                Fare Summary
              </h3>
              <div className="space-y-2 text-xs">
                <div className="flex justify-between">
                  <span>Room Charges ({nights} nights)</span>
                  <span className="font-bold tabular-nums">{formatPrice(pricing.baseAmount)}</span>
                </div>
                {pricing.agentDiscountAmount > 0 && (
                  <>
                    <div className="flex justify-between text-emerald-700 font-bold">
                      <span>Agent Discount (-{pricing.agentAppliedPercent}% on Base)</span>
                      <span className="tabular-nums">-{formatPrice(pricing.agentDiscountAmount)}</span>
                    </div>
                    <div className="flex justify-between text-emerald-900 font-semibold">
                      <span>Agent Net Room Base</span>
                      <span className="tabular-nums">{formatPrice(pricing.agentBaseAmount)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between">
                  <span>Service &amp; Fees</span>
                  <span className="font-bold tabular-nums">{formatPrice(pricing.markupAmount)}</span>
                </div>
                <div className="flex justify-between">
                  <span>VAT &amp; Taxes</span>
                  <span className="font-bold tabular-nums">{formatPrice(pricing.taxAmount)}</span>
                </div>
                {pricing.promoDiscountAmount > 0 && (
                  <div className="flex justify-between text-emerald-700 font-bold">
                    <span>Promo ({activePromo?.code})</span>
                    <span className="tabular-nums">-{formatPrice(pricing.promoDiscountAmount)}</span>
                  </div>
                )}
                <div className="pt-3 border-t border-indigo-200/70 flex justify-between font-extrabold text-[#00026E] text-sm">
                  <span>{pricing.agentDiscountAmount > 0 ? 'Final Agent Net Total' : 'Payable Total'}</span>
                  <span className="text-lg tabular-nums">{formatPrice(pricing.totalAmount)}</span>
                </div>
                {pricing.agentDiscountAmount > 0 && (
                  <p className="text-[10px] font-semibold text-emerald-700">
                    Exact match: (Room Base − {pricing.agentAppliedPercent}%) + Fees &amp; Taxes
                  </p>
                )}
              </div>
              <button
                type="submit"
                className="mti-btn-colorful mti-cta-sheen w-full rounded-xl bg-gradient-to-r from-[#FCCD03] to-amber-400 hover:from-[#eec100] hover:to-amber-500 py-3 text-sm font-extrabold text-[#00026E] inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
              >
                <ShieldCheck className="h-4 w-4" />
                <span>Proceed to Payment</span>
              </button>
            </div>
          </aside>
        </form>
      </div>
    </div>
  );
}
