import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Building2, Calendar, Check, MapPin, Plane, Search, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  calculateBookingPricing,
  excludeDuffelAirwaysFlights,
  filterAndPaginate,
  formatCurrency,
} from '../lib/businessLogic.ts';
import { fetchActivePackages } from '../lib/firestoreService.ts';
import { formatDurationMinutes, MAJOR_AIRPORTS } from '../lib/travelNormalizers.ts';
import type { FlightResult, HotelResult, TravelPackage } from '../lib/types.ts';
import { AirlineLogo } from './AirlineLogo.tsx';
import type { BookingDraftTarget } from './BookingWizardModal.tsx';
import { AnimatedSelectField } from './AnimatedFormControls.tsx';

export const GENERATED_IMAGES = {
  heroLounge: '/src/assets/images/hero_aviation_lounge_1796657925060.jpg',
  dubaiHotel: '/src/assets/images/dest_dubai_hotel_1796657924950.jpg',
  londonSuite: '/src/assets/images/dest_london_suite_1796657926337.jpg',
  tokyoSkyline: '/src/assets/images/dest_tokyo_skyline_1796657926199.jpg',
  adminAvatar: '/src/assets/images/avatar_admin_director_1796657926222.jpg',
};

const FALLBACK_PUBLIC_PACKAGES: TravelPackage[] = [
  {
    id: 'preview_pkg_dubai',
    code: 'DXB-EXEC-4D',
    title: 'Dubai Marina Executive Summit Stay',
    category: 'corporate_retreat',
    origin: 'DAC',
    destination: 'Dubai, UAE',
    durationDays: 4,
    basePrice: 1450,
    currency: 'USD',
    availableSlots: 16,
    featured: true,
    active: true,
    imageUrl: GENERATED_IMAGES.dubaiHotel,
    description: 'Includes round-trip business connections, 5-star Marina waterfront suite, and private airport chauffeur.',
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'preview_pkg_london',
    code: 'LHR-SUITE-3D',
    title: 'Kensington Boutique Business Stay',
    category: 'hotel_stay',
    origin: 'DXB',
    destination: 'London, UK',
    durationDays: 3,
    basePrice: 1120,
    currency: 'USD',
    availableSlots: 10,
    featured: true,
    active: true,
    imageUrl: GENERATED_IMAGES.londonSuite,
    description: 'Executive walnut suite in South Kensington with daily breakfast, workspace access, and flexible checkout.',
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'preview_pkg_tokyo',
    code: 'HND-FLT-5D',
    title: 'Tokyo Skyline Flight & Lounge Bundle',
    category: 'flight_bundle',
    origin: 'SIN',
    destination: 'Tokyo, Japan',
    durationDays: 5,
    basePrice: 1890,
    currency: 'USD',
    availableSlots: 12,
    featured: true,
    active: true,
    imageUrl: GENERATED_IMAGES.tokyoSkyline,
    description: 'Direct Haneda airfare paired with high-rise executive lounge residency and fast-track immigration concierge.',
    createdBy: 'system',
    createdAt: '',
    updatedAt: '',
  },
];

interface TravelBookingHubProps {
  sectionFocus: 'book' | 'packages';
  onSelectBooking: (target: BookingDraftTarget) => void;
}

export function TravelBookingHub({ sectionFocus, onSelectBooking }: TravelBookingHubProps) {
  const { settings } = useAuth();
  const [searchMode, setSearchMode] = useState<'flights' | 'hotels'>('flights');

  // Flight search state
  const [origin, setOrigin] = useState('DAC');
  const [destination, setDestination] = useState('DXB');
  const [departureDate, setDepartureDate] = useState(() =>
    new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
  );
  const [returnDate, setReturnDate] = useState('');
  const [flightAdults, setFlightAdults] = useState(1);
  const [cabinClass, setCabinClass] = useState('ECO');

  // Hotel search state
  const [hotelCity, setHotelCity] = useState('Dubai');
  const [checkInDate, setCheckInDate] = useState(() =>
    new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
  );
  const [checkOutDate, setCheckOutDate] = useState(() =>
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
  );
  const [hotelAdults, setHotelAdults] = useState(2);
  const [rooms, setRooms] = useState(1);

  // Results & filtering state
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [sourceNote, setSourceNote] = useState<string | null>(null);
  const [isLiveSource, setIsLiveSource] = useState(false);
  const [flights, setFlights] = useState<FlightResult[]>([]);
  const [hotels, setHotels] = useState<HotelResult[]>([]);
  const [hasSearchedFlights, setHasSearchedFlights] = useState(false);
  const [hasSearchedHotels, setHasSearchedHotels] = useState(false);

  // Filters & Pagination
  const [stopsFilter, setStopsFilter] = useState<'all' | 'nonstop' | '1stop' | '2stop'>('all');
  const [refundableOnly, setRefundableOnly] = useState(false);
  const [hotelFreeCancelOnly, setHotelFreeCancelOnly] = useState(false);
  const [minStars, setMinStars] = useState<number>(0);
  const [resultsPage, setResultsPage] = useState(1);

  // Firestore packages
  const [packages, setPackages] = useState<TravelPackage[]>(FALLBACK_PUBLIC_PACKAGES);
  const [packagesSearch, setPackagesSearch] = useState('');
  const [packageCategory, setPackageCategory] = useState<string>('all');

  useEffect(() => {
    let active = true;
    fetchActivePackages()
      .then((rows) => {
        if (active && rows.length > 0) {
          setPackages(rows);
        }
      })
      .catch(() => {
        // Keep public curated packages fallback when Firestore collection is empty
      });
    return () => {
      active = false;
    };
  }, []);

  const runFlightSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSearchError(null);
    setSourceNote(null);
    setLoadingSearch(true);
    setResultsPage(1);

    try {
      const qs = new URLSearchParams({
        origin: origin.trim().toUpperCase(),
        destination: destination.trim().toUpperCase(),
        departureDate,
        adults: String(flightAdults),
        cabinClass,
        tripType: returnDate ? 'roundway' : 'oneway',
      });
      if (returnDate) qs.set('returnDate', returnDate);

      const res = await fetch(`/api/flights/search?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setSearchError(json.error || 'Flight search failed.');
        setFlights([]);
      } else {
        setFlights(excludeDuffelAirwaysFlights(Array.isArray(json.results) ? json.results : []));
        setIsLiveSource(Boolean(json.live));
        setSourceNote(null);
        setHasSearchedFlights(true);
      }
    } catch {
      setSearchError('Unable to reach flight search service.');
    } finally {
      setLoadingSearch(false);
    }
  };

  const runHotelSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSearchError(null);
    setSourceNote(null);
    setLoadingSearch(true);
    setResultsPage(1);

    try {
      const qs = new URLSearchParams({
        city: hotelCity.trim(),
        checkInDate,
        checkOutDate,
        adults: String(hotelAdults),
        rooms: String(rooms),
      });
      const res = await fetch(`/api/hotels/search?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setSearchError(json.error || 'Hotel search failed.');
        setHotels([]);
      } else {
        setHotels(json.results || []);
        setIsLiveSource(Boolean(json.live));
        setSourceNote(json.note || null);
        setHasSearchedHotels(true);
      }
    } catch {
      setSearchError('Unable to reach hotel search service.');
    } finally {
      setLoadingSearch(false);
    }
  };

  const filteredFlights = useMemo(
    () =>
      filterAndPaginate({
        items: flights,
        filterFn: (f) => {
          if (stopsFilter === 'nonstop' && f.stops !== 0) return false;
          if (stopsFilter === '1stop' && f.stops !== 1) return false;
          if (stopsFilter === '2stop' && f.stops < 2) return false;
          if (refundableOnly && !f.refundable) return false;
          return true;
        },
        sortFn: (a, b) => a.basePrice - b.basePrice,
        page: resultsPage,
        pageSize: 5,
      }),
    [flights, stopsFilter, refundableOnly, resultsPage],
  );

  const filteredHotels = useMemo(
    () =>
      filterAndPaginate({
        items: hotels,
        filterFn: (h) => {
          if (hotelFreeCancelOnly && !h.freeCancellation) return false;
          if (minStars > 0 && h.starRating < minStars) return false;
          return true;
        },
        sortFn: (a, b) => a.pricePerNight - b.pricePerNight,
        page: resultsPage,
        pageSize: 5,
      }),
    [hotels, hotelFreeCancelOnly, minStars, resultsPage],
  );

  const filteredPackages = useMemo(
    () =>
      filterAndPaginate({
        items: packages,
        search: packagesSearch,
        searchFields: (p) => [p.title, p.destination, p.code, p.description || ''],
        filterFn: (p) => (packageCategory === 'all' ? true : p.category === packageCategory),
        page: 1,
        pageSize: 6,
      }),
    [packages, packagesSearch, packageCategory],
  );

  return (
    <div className="space-y-14 pb-16">
      {settings.maintenanceMode && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-3 text-center text-xs font-medium text-amber-900">
          Scheduled system maintenance notice: Live booking confirmations may take longer than usual.
        </div>
      )}

      {/* Hero Split Section */}
      {sectionFocus === 'book' && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-8 sm:pt-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between bg-white border border-slate-200 rounded-xl p-8 sm:p-10">
              <div className="space-y-5">
                <p className="text-xs font-medium text-slate-500">
                  Corporate Aviation · Global Hospitality · Operations Control
                </p>
                <h1
                  style={{ textWrap: 'balance' }}
                  className="text-3xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-[1.1]"
                >
                  Live flight and hotel procurement built for travel teams.
                </h1>
                <p className="text-base text-slate-600 leading-relaxed max-w-xl">
                  Search live carrier fares and hotel inventory with transparent markup rules, instant reservation tracking, and unified administrative oversight.
                </p>
              </div>

              <div className="pt-8 grid grid-cols-3 gap-6 border-t border-slate-200 mt-8">
                <div>
                  <div className="text-xl font-bold text-slate-900 font-mono tabular-nums">180+</div>
                  <div className="text-xs text-slate-500 mt-0.5">Airlines indexed</div>
                </div>
                <div>
                  <div className="text-xl font-bold text-slate-900 font-mono tabular-nums">24/7</div>
                  <div className="text-xs text-slate-500 mt-0.5">Desk governance</div>
                </div>
                <div>
                  <div className="text-xl font-bold text-slate-900 font-mono tabular-nums">
                    {settings.flightMarkupPercent}%
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">Standard markup</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 rounded-xl overflow-hidden border border-slate-200 bg-slate-200 min-h-[280px]">
              <img
                src={GENERATED_IMAGES.heroLounge}
                alt="Executive airport departure lounge overlooking tarmac at sunset"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>

          {/* Full-width Search Bar Strip */}
          <div id="search-console" className="mt-8 bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="inline-flex p-1 bg-slate-100 rounded-lg" role="tablist" aria-label="Travel search mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={searchMode === 'flights'}
                  onClick={() => {
                    setSearchMode('flights');
                    setSearchError(null);
                    setSourceNote(null);
                    setResultsPage(1);
                  }}
                  className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                    searchMode === 'flights'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Plane className="w-4 h-4" />
                  Live Flights
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={searchMode === 'hotels'}
                  onClick={() => {
                    setSearchMode('hotels');
                    setSearchError(null);
                    setSourceNote(null);
                    setResultsPage(1);
                  }}
                  className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-md transition-colors cursor-pointer ${
                    searchMode === 'hotels'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Building2 className="w-4 h-4" />
                  Hotels & Stays
                </button>
              </div>

              <p className="text-xs text-slate-500">
                Pricing reflects {settings.companyName} active tax ({settings.taxPercent}%) and service policy
              </p>
            </div>

            {searchMode === 'flights' ? (
              <form onSubmit={(e) => void runFlightSearch(e)} className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:items-end gap-3">
                <div className="lg:w-28 shrink-0">
                  <label htmlFor="flt-origin" className="block text-xs font-medium text-slate-700 mb-1">
                    From (IATA)
                  </label>
                  <input
                    id="flt-origin"
                    list="airport-codes"
                    maxLength={3}
                    value={origin}
                    onChange={(e) => setOrigin(e.target.value.toUpperCase())}
                    placeholder="DAC"
                    className="w-full px-3 py-2.5 text-sm font-mono uppercase border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="flex justify-center lg:pb-0.5 shrink-0">
                  <button
                    type="button"
                    aria-label="Swap origin and destination airports"
                    onClick={() => {
                      const prev = origin;
                      setOrigin(destination);
                      setDestination(prev);
                    }}
                    className="p-2.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    <ArrowRightLeft className="w-4 h-4" />
                  </button>
                </div>

                <div className="lg:w-28 shrink-0">
                  <label htmlFor="flt-dest" className="block text-xs font-medium text-slate-700 mb-1">
                    To (IATA)
                  </label>
                  <input
                    id="flt-dest"
                    list="airport-codes"
                    maxLength={3}
                    value={destination}
                    onChange={(e) => setDestination(e.target.value.toUpperCase())}
                    placeholder="DXB"
                    className="w-full px-3 py-2.5 text-sm font-mono uppercase border border-slate-300 rounded-lg"
                  />
                </div>

                <datalist id="airport-codes">
                  {MAJOR_AIRPORTS.map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.city} — {a.name}
                    </option>
                  ))}
                </datalist>

                <div className="lg:flex-1 min-w-[140px]">
                  <label htmlFor="flt-dep" className="block text-xs font-medium text-slate-700 mb-1">
                    Departure
                  </label>
                  <input
                    id="flt-dep"
                    type="date"
                    value={departureDate}
                    onChange={(e) => setDepartureDate(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>

                <div className="lg:flex-1 min-w-[140px]">
                  <label htmlFor="flt-ret" className="block text-xs font-medium text-slate-700 mb-1">
                    Return (optional)
                  </label>
                  <input
                    id="flt-ret"
                    type="date"
                    value={returnDate}
                    onChange={(e) => setReturnDate(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>

                <div className="lg:w-20 shrink-0">
                  <label htmlFor="flt-pax" className="block text-xs font-medium text-slate-700 mb-1">
                    Pax
                  </label>
                  <input
                    id="flt-pax"
                    type="number"
                    min={1}
                    max={9}
                    value={flightAdults}
                    onChange={(e) => setFlightAdults(Math.max(1, Math.min(9, Number(e.target.value) || 1)))}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>

                <div className="lg:w-44 shrink-0">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Cabin
                  </label>
                  <AnimatedSelectField
                    value={cabinClass}
                    onChange={(val) => setCabinClass(val)}
                    title="Select Cabin Class"
                    ariaLabel="Cabin class"
                    size="sm"
                    accent="indigo"
                    showDescriptionInTrigger={false}
                    dropdownMinWidth={210}
                    options={[
                      { value: 'ECO', label: 'Economy', badge: 'ECO' },
                      { value: 'PEC', label: 'Premium', badge: 'PEC' },
                      { value: 'BUS', label: 'Business', badge: 'BUS' },
                      { value: 'FST', label: 'First', badge: 'FST' },
                    ]}
                  />
                </div>

                <button
                  type="submit"
                  disabled={loadingSearch}
                  className="sm:col-span-2 lg:w-auto px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  <Search className="w-4 h-4" />
                  {loadingSearch ? 'Searching' : 'Search Flights'}
                </button>
              </form>
            ) : (
              <form onSubmit={(e) => void runHotelSearch(e)} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end">
                <div className="lg:col-span-3">
                  <label htmlFor="htl-city" className="block text-xs font-medium text-slate-700 mb-1">
                    Destination City
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      id="htl-city"
                      type="text"
                      value={hotelCity}
                      onChange={(e) => setHotelCity(e.target.value)}
                      placeholder="Dubai, London, Tokyo..."
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="lg:col-span-2">
                  <label htmlFor="htl-in" className="block text-xs font-medium text-slate-700 mb-1">
                    Check-in
                  </label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      id="htl-in"
                      type="date"
                      value={checkInDate}
                      onChange={(e) => setCheckInDate(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                </div>

                <div className="lg:col-span-2">
                  <label htmlFor="htl-out" className="block text-xs font-medium text-slate-700 mb-1">
                    Check-out
                  </label>
                  <input
                    id="htl-out"
                    type="date"
                    value={checkOutDate}
                    onChange={(e) => setCheckOutDate(e.target.value)}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>

                <div className="lg:col-span-1">
                  <label htmlFor="htl-guests" className="block text-xs font-medium text-slate-700 mb-1">
                    Guests
                  </label>
                  <input
                    id="htl-guests"
                    type="number"
                    min={1}
                    max={9}
                    value={hotelAdults}
                    onChange={(e) => setHotelAdults(Math.max(1, Math.min(9, Number(e.target.value) || 1)))}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>

                <div className="lg:col-span-1">
                  <label htmlFor="htl-rooms" className="block text-xs font-medium text-slate-700 mb-1">
                    Rooms
                  </label>
                  <input
                    id="htl-rooms"
                    type="number"
                    min={1}
                    max={5}
                    value={rooms}
                    onChange={(e) => setRooms(Math.max(1, Math.min(5, Number(e.target.value) || 1)))}
                    className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>

                <div className="lg:col-span-3 flex justify-end">
                  <button
                    type="submit"
                    disabled={loadingSearch}
                    className="w-full lg:w-auto px-6 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                  >
                    <Search className="w-4 h-4" />
                    {loadingSearch ? 'Searching' : 'Search Hotels'}
                  </button>
                </div>
              </form>
            )}

            {searchError && (
              <div role="alert" className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                {searchError}
              </div>
            )}

            {/* Loading Skeleton */}
            {loadingSearch && (
              <div className="space-y-3 pt-2" aria-busy="true">
                {[1, 2, 3].map((row) => (
                  <div key={row} className="h-24 rounded-lg bg-slate-100 animate-pulse border border-slate-200" />
                ))}
              </div>
            )}

            {/* Flight Results */}
            {!loadingSearch && searchMode === 'flights' && hasSearchedFlights && (
              <div className="space-y-4 pt-2 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm font-semibold text-slate-900">
                    {filteredFlights.totalItems} flights found ({origin} to {destination})
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      {(['all', 'nonstop', '1stop', '2stop'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => {
                            setStopsFilter(st);
                            setResultsPage(1);
                          }}
                          className={`px-3 py-1 text-xs font-medium rounded-md cursor-pointer ${
                            stopsFilter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                          }`}
                        >
                          {st === 'all' ? 'All Stops' : st === 'nonstop' ? 'Direct' : st === '1stop' ? '1 Stop' : '2+ Stops'}
                        </button>
                      ))}
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-700 px-3 py-1.5 border border-slate-200 rounded-lg cursor-pointer">
                      <input
                        type="checkbox"
                        checked={refundableOnly}
                        onChange={(e) => {
                          setRefundableOnly(e.target.checked);
                          setResultsPage(1);
                        }}
                      />
                      Refundable only
                    </label>
                  </div>
                </div>

                {filteredFlights.items.length === 0 ? (
                  <div className="p-8 text-center border border-slate-200 rounded-lg text-sm text-slate-600">
                    No flights match the current filter criteria. Try expanding stops or dates.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                    {filteredFlights.items.map((flt) => {
                      const est = calculateBookingPricing({
                        unitBasePrice: flt.basePrice,
                        bookingType: 'flight',
                        travelersCount: flightAdults,
                        settings,
                      });
                      return (
                        <div
                          key={flt.id}
                          className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/80 transition-colors"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-2.5 text-xs text-slate-500">
                              <AirlineLogo code={flt.airlineCode} name={flt.airline} size="md" />
                              <span className="font-semibold text-slate-900 text-sm">{flt.airline}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{flt.flightNumber}</span>
                              <span aria-hidden="true">·</span>
                              <span>{flt.provider}</span>
                            </div>
                            <div className="flex items-center gap-3 text-base font-bold text-slate-900 font-mono tabular-nums">
                              <span>{flt.origin} {flt.departureTime.slice(-5)}</span>
                              <span className="text-slate-400 font-sans text-xs font-normal">
                                — {formatDurationMinutes(flt.durationMinutes)} ({flt.stops === 0 ? 'Direct' : `${flt.stops} ${flt.stops === 1 ? 'stop' : 'stops'}`}) —
                              </span>
                              <span>{flt.destination} {flt.arrivalTime.slice(-5)}</span>
                            </div>
                            {flt.stops > 0 && flt.transitSummary && (
                              <div className="text-xs font-medium text-amber-800">
                                {flt.transitSummary}
                              </div>
                            )}
                            {flt.returnLeg && (
                              <div className="flex items-center gap-3 text-xs font-semibold text-blue-800 font-mono tabular-nums">
                                <span>Return ({flt.returnLeg.flightNumber}):</span>
                                <span>{flt.returnLeg.origin} {flt.returnLeg.departureTime.slice(-5)}</span>
                                <span className="text-slate-400 font-sans font-normal">—</span>
                                <span>{flt.returnLeg.destination} {flt.returnLeg.arrivalTime.slice(-5)}</span>
                              </div>
                            )}
                            <div className="text-xs text-slate-500 tabular-nums">
                              {flt.cabinName || flt.cabinClass} ({flt.bookingCode || 'Y'}) · {flt.availableSeats ?? 9} seats left · {flt.baggageSummary?.checked || '30kg Checked'} · {flt.refundable ? 'Refundable fare' : 'Standard fare'}
                            </div>
                            {flt.gdsClasses && flt.gdsClasses.length > 0 && (
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] font-mono text-slate-600 tabular-nums pt-0.5">
                                <span className="font-sans font-bold text-slate-500 text-[10px] uppercase tracking-wider">GDS RBDs:</span>
                                {flt.gdsClasses.slice(0, 6).map((g) => (
                                  <span key={`${flt.id}_hub_gds_${g.rbd}`} className="text-slate-700">
                                    <strong className="text-[#00026E]">{g.rbd}{g.seatsAvailable}</strong> {formatCurrency(g.totalPrice, flt.currency)}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center justify-between md:justify-end gap-5">
                            <div className="text-right">
                              <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
                                {formatCurrency(est.totalAmount, flt.currency)}
                              </div>
                              <div className="text-xs text-slate-500 tabular-nums">
                                Total for {flightAdults} traveler{flightAdults > 1 ? 's' : ''}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                onSelectBooking({
                                  type: 'flight',
                                  item: flt,
                                  checkInDate: departureDate,
                                  checkOutDate: returnDate,
                                  travelers: flightAdults,
                                })
                              }
                              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Select Flight
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {filteredFlights.totalPages > 1 && (
                  <div className="flex items-center justify-between pt-2 text-xs text-slate-600">
                    <span>
                      Page {filteredFlights.currentPage} of {filteredFlights.totalPages}
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={filteredFlights.currentPage <= 1}
                        onClick={() => setResultsPage((p) => Math.max(1, p - 1))}
                        className="px-3 py-1.5 border border-slate-200 rounded-md disabled:opacity-40 cursor-pointer"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={filteredFlights.currentPage >= filteredFlights.totalPages}
                        onClick={() => setResultsPage((p) => p + 1)}
                        className="px-3 py-1.5 border border-slate-200 rounded-md disabled:opacity-40 cursor-pointer"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Hotel Results */}
            {!loadingSearch && searchMode === 'hotels' && hasSearchedHotels && (
              <div className="space-y-4 pt-2 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-sm font-semibold text-slate-900">
                    {filteredHotels.totalItems} properties available in {hotelCity}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <AnimatedSelectField
                      value={String(minStars)}
                      onChange={(val) => {
                        setMinStars(Number(val));
                        setResultsPage(1);
                      }}
                      title="Minimum Star Rating"
                      ariaLabel="Filter by minimum star rating"
                      size="sm"
                      accent="amber"
                      dropdownMinWidth={210}
                      className="min-w-[160px]"
                      options={[
                        { value: '0', label: 'All star ratings', badge: 'All' },
                        { value: '4', label: '4+ Stars', badge: '4★+' },
                        { value: '5', label: '5 Stars only', badge: '5★' },
                      ]}
                    />
                    <label className="flex items-center gap-2 text-xs text-slate-700 px-3 py-1.5 border border-slate-200 rounded-lg cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hotelFreeCancelOnly}
                        onChange={(e) => {
                          setHotelFreeCancelOnly(e.target.checked);
                          setResultsPage(1);
                        }}
                      />
                      Free cancellation
                    </label>
                  </div>
                </div>

                {filteredHotels.items.length === 0 ? (
                  <div className="p-8 text-center border border-slate-200 rounded-lg text-sm text-slate-600">
                    No hotels match the selected criteria.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                    {filteredHotels.items.map((htl) => {
                      const est = calculateBookingPricing({
                        unitBasePrice: htl.totalBasePrice,
                        bookingType: 'hotel',
                        travelersCount: hotelAdults,
                        settings,
                      });
                      return (
                        <div
                          key={htl.id}
                          className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/80 transition-colors"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-2 text-xs text-slate-500">
                              <span>{htl.starRating}-Star Property</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{htl.reviewScore}/10 ({htl.reviewCount} reviews)</span>
                              <span aria-hidden="true">·</span>
                              <span>{htl.provider}</span>
                            </div>
                            <h3 className="text-base font-bold text-slate-900">{htl.name}</h3>
                            <p className="text-xs text-slate-600">{htl.address} · {htl.roomType}</p>
                            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                              {htl.freeCancellation && (
                                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                  <Check className="w-3.5 h-3.5" /> Free cancellation
                                </span>
                              )}
                              {htl.breakfastIncluded && <span>Breakfast included</span>}
                              <span>{htl.amenities.slice(0, 3).join(' · ')}</span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between md:justify-end gap-5">
                            <div className="text-right">
                              <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
                                {formatCurrency(est.totalAmount, htl.currency)}
                              </div>
                              <div className="text-xs text-slate-500 tabular-nums">
                                {formatCurrency(htl.pricePerNight, htl.currency)} / night · {htl.nights} nights
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                onSelectBooking({
                                  type: 'hotel',
                                  item: htl,
                                  checkInDate,
                                  checkOutDate,
                                  travelers: hotelAdults,
                                })
                              }
                              className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Reserve Room
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Curated Corporate Packages & Managed Inventory */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <p className="text-xs font-medium text-slate-500">Managed Corporate Inventory</p>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
              Curated Flight & Hotel Packages
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              type="search"
              aria-label="Filter packages by destination or title"
              value={packagesSearch}
              onChange={(e) => setPackagesSearch(e.target.value)}
              placeholder="Filter destination or code..."
              className="w-64 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            />
            <AnimatedSelectField
              value={packageCategory}
              onChange={(val) => setPackageCategory(val)}
              title="Package Category"
              ariaLabel="Filter packages by category"
              size="sm"
              accent="emerald"
              dropdownMinWidth={230}
              className="min-w-[190px]"
              options={[
                { value: 'all', label: 'All Categories', badge: 'All' },
                { value: 'corporate_retreat', label: 'Corporate Retreats', badge: 'Corp' },
                { value: 'hotel_stay', label: 'Hotel Stays', badge: 'Stay' },
                { value: 'flight_bundle', label: 'Flight Bundles', badge: 'Air' },
                { value: 'visa_concierge', label: 'Visa & Concierge', badge: 'Visa' },
              ]}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {filteredPackages.items.map((pkg, idx) => {
            const fallbackImg =
              idx % 3 === 0
                ? GENERATED_IMAGES.dubaiHotel
                : idx % 3 === 1
                  ? GENERATED_IMAGES.londonSuite
                  : GENERATED_IMAGES.tokyoSkyline;

            return (
              <article
                key={pkg.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                    <img
                      src={pkg.imageUrl || fallbackImg}
                      alt={pkg.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-6 space-y-3">
                    <div className="text-xs text-slate-500">
                      <span className="font-mono">{pkg.code}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{pkg.destination}</span>
                      <span aria-hidden="true"> · </span>
                      <span>{pkg.durationDays} Days</span>
                    </div>
                    <h3 className="text-lg font-bold text-slate-900">{pkg.title}</h3>
                    <p className="text-sm text-slate-600 leading-relaxed line-clamp-3">
                      {pkg.description || 'Complete managed executive itinerary with 24/7 desk support.'}
                    </p>
                  </div>
                </div>

                <div className="px-6 pb-6 pt-4 border-t border-slate-100 flex items-center justify-between gap-4">
                  <div>
                    <div className="text-lg font-bold text-slate-900 font-mono tabular-nums">
                      {formatCurrency(pkg.basePrice, pkg.currency)}
                    </div>
                    <div className="text-xs text-slate-500 flex items-center gap-1 tabular-nums">
                      <Users className="w-3.5 h-3.5" />
                      {pkg.availableSlots} slots open
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={pkg.availableSlots <= 0}
                    onClick={() =>
                      onSelectBooking({
                        type: 'package',
                        item: pkg,
                        checkInDate: departureDate,
                        travelers: 1,
                      })
                    }
                    className="px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    Book Package
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
