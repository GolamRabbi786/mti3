import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildExploreDateOffsets,
  buildFlexibleDateStrip,
  buildNormalizedPassengerTicketRows,
  calculateAgentFlightFare,
  calculateAgentHotelFare,
  calculateAgentNetFare,
  calculateBookingPricing,
  calculateFlightGroupFare,
  calculatePromoDiscount,
  canViewAgentPrices,
  canAccessAdminConsole,
  canAccessManagerPortal,
  excludeDuffelAirwaysFlights,
  flightMatchesCabinClass,
  getFlightPriceForCabinAndChannel,
  getGdsClassesForCabin,
  isDuffelAirwaysCarrier,
  isDuffelAirwaysFlight,
  normalizeCabinCode,
  sortFlightsByMode,
  canAccessStaffDesk,
  canDeskConfirmBookingPayment,
  canDeskConfirmDeposit,
  canViewAgentFlightPrices,
  computeAdminMetrics,
  DEFAULT_BUSINESS_SETTINGS,
  doesBookingBelongToAccount,
  filterAndPaginate,
  filterBookingsForAccount,
  filterWalletTransactionsForAccount,
  formatCombinedPassengerTickets,
  formatMoneyDisplay,
  formatUserFacingError,
  generateBookingRef,
  generateSequentialPassengerTickets,
  getCustomerTicketDisplay,
  getPaymentVerificationStatusMeta,
  incrementTicketNumber,
  isApprovedAgent,
  isCustomerTicketReady,
  isInstantWalletMethod,
  isMerchantPromptBlocked,
  isMfsPaymentMethodId,
  isPendingOrRejectedAgent,
  isSyntheticGuestOrDeskUserId,
  requiresPaymentSlipForMethod,
  resolveAccountAttribution,
  resolveCarrierTicketPrefix,
  resolveEffectiveUserAccess,
  resolvePassengerTicketNumber,
  sanitizeBookingPassengers,
  sanitizeGlobalSettingsPayload,
  sanitizePaymentSlipDataUrl,
  validateAgentSignupInput,
  validateBookingInput,
  validateManualFlightInput,
  validatePackageInput,
  validatePaymentSlipFileInput,
  validateSettingsInput,
} from './businessLogic.ts';
import {
  applyMealPlanToRoom,
  buildFallbackFlights,
  buildFallbackHotels,
  combineMultiCityFlightLegs,
  computeNightsBetween,
  mapManualFlightToResult,
  mergeLiveHotelDetails,
  normalizeBookingHotels,
  STARTER_MANUAL_FLIGHTS,
  STARTER_PROMOTIONS,
} from './travelNormalizers.ts';
import {
  buildDuffelHeaders,
  buildDuffelOfferRequestBody,
  computeArrivalDayOffset,
  formatOfferExpiryLabel,
  mapCabinCodeToDuffel,
  normalizeDuffelOffers,
  normalizeDuffelPlaceSuggestions,
  parseDuffelErrors,
  parseIsoDurationMinutes,
} from './duffel.ts';
import {
  calculateGreatCircleDistanceKm,
  countryCodeToFlag,
  findAirportByCode,
  formatFlightDistance,
  getAirlineLogoPaths,
  getGlobalAirportsCount,
  IATA_AIRLINES,
  IATA_AIRPORTS,
  mergeGlobalAirportRecords,
  resolveAirlineCodeForBooking,
  resolveAirportTerminalAndRoad,
  resolveFlightSegmentDistance,
  searchHotelDestinations,
  searchIataAirlines,
  searchIataAirportsAndAirlines,
} from './iataDirectory.ts';
import {
  buildETicketViewModel,
  buildFlightItineraryMeta,
  parseItineraryMeta,
  toPdfSafeText,
} from './eticketPdf.ts';
import {
  buildHotelItineraryMeta,
  buildHotelVoucherViewModel,
  parseHotelItineraryMeta,
  renderHotelVoucherPdfDocument,
} from './hotelVoucherPdf.ts';
import { jsPDF } from 'jspdf';
import fs from 'node:fs';
import {
  computeContainFitRect,
  drawMtiBrandLogoInPdf,
  MTI_BRAND_LOGO_URL,
} from './pdfDelivery.ts';
import { resolveAirlineOfficialLinks } from './airlineLinks.ts';
import {
  apiHiverAirportToLocation,
  buildApiHiverDetailUrl,
  buildApiHiverQueryUrl,
  buildChannelFaresForFlight,
  deriveGdsChannelMeta,
  enrichFlightResultsWithApiHiver,
  mergeAirportLocations,
  normalizeApiHiverAirline,
  normalizeApiHiverAirlinesResponse,
  normalizeApiHiverAirport,
  normalizeApiHiverAirportsResponse,
} from './apihiver.ts';
import type { AirportLocation, Booking, FlightFareOption, FlightResult, TravelPackage, UserProfile, WalletTransaction } from './types.ts';

test('calculateBookingPricing applies markup, flat service fee, tax, and promo discount accurately', () => {
  const promo = STARTER_PROMOTIONS[0]; // 7% discount, maxDiscount 45
  const result = calculateBookingPricing({
    unitBasePrice: 500,
    bookingType: 'flight',
    travelersCount: 2,
    settings: {
      ...DEFAULT_BUSINESS_SETTINGS,
      flightMarkupPercent: 6.5,
      serviceFeeFlat: 18,
      taxPercent: 5,
    },
    addonsTotal: 10,
    promo,
  });

  // Base: 500 * 2 = 1000
  // Markup: 1000 * 6.5% + 18 + 10 = 65 + 28 = 93
  // Subtotal: 1093; Tax (5%): 54.65; Pre-discount: 1147.65
  // Promo 7% capped at 45 => discountAmount = 45; Total = 1102.65
  assert.equal(result.baseAmount, 1000);
  assert.equal(result.markupAmount, 93);
  assert.equal(result.taxAmount, 54.65);
  assert.equal(result.discountAmount, 45);
  assert.equal(result.totalAmount, 1102.65);

  // Gift card has zero markup and zero tax
  const gift = calculateBookingPricing({
    unitBasePrice: 100,
    bookingType: 'giftcard',
    travelersCount: 1,
    settings: DEFAULT_BUSINESS_SETTINGS,
  });
  assert.equal(gift.markupAmount, 0);
  assert.equal(gift.taxAmount, 0);
  assert.equal(gift.totalAmount, 100);
});

test('calculatePromoDiscount respects minSpend, inactive state, and caps', () => {
  const promo = STARTER_PROMOTIONS[0];
  assert.equal(calculatePromoDiscount(promo, 10), 0); // Below minSpend (20)
  assert.equal(calculatePromoDiscount({ ...promo, active: false }, 200), 0);
  assert.equal(calculatePromoDiscount(promo, 100), 7);
});

test('formatMoneyDisplay converts USD to BDT cleanly and generates MTI INVWE ref', () => {
  assert.equal(formatMoneyDisplay(50, 'BDT', 120, 'USD'), 'BDT 6,000');
  assert.equal(formatMoneyDisplay(50, 'USD', 120, 'USD'), '$50.00');
  assert.match(generateBookingRef(), /^INVWE\d{8}$/);
  assert.equal(DEFAULT_BUSINESS_SETTINGS.companyName, 'Maliha Travels International (MTI)');
  assert.equal(DEFAULT_BUSINESS_SETTINGS.brandShortName, 'MTI');
  assert.equal(DEFAULT_BUSINESS_SETTINGS.enableFlights, true);
  assert.equal(DEFAULT_BUSINESS_SETTINGS.enableHotels, true);
  assert.equal(DEFAULT_BUSINESS_SETTINGS.enableTours, true);
  assert.equal(DEFAULT_BUSINESS_SETTINGS.enableVisa, true);
  assert.equal(DEFAULT_BUSINESS_SETTINGS.enableGiftCards, true);
});

test('filterAndPaginate filters by search and status and returns bounded page slices', () => {
  const rows = [
    { id: '1', name: 'Dubai Flight', status: 'confirmed' },
    { id: '2', name: 'London Hotel', status: 'pending' },
    { id: '3', name: 'Dubai Hotel', status: 'confirmed' },
    { id: '4', name: 'Tokyo Package', status: 'confirmed' },
  ];

  const page1 = filterAndPaginate({
    items: rows,
    search: 'dubai',
    searchFields: (r) => [r.name],
    filterFn: (r) => r.status === 'confirmed',
    page: 1,
    pageSize: 1,
  });

  assert.equal(page1.totalItems, 2);
  assert.equal(page1.totalPages, 2);
  assert.equal(page1.items.length, 1);
  assert.equal(page1.items[0].id, '1');
});

test('computeAdminMetrics excludes cancelled bookings and aggregates tour & giftcard revenue', () => {
  const bookings: Booking[] = [
    {
      id: 'b1',
      bookingRef: 'INVWE20261001',
      userId: 'u1',
      customerName: 'Amina',
      customerEmail: 'amina@example.com',
      bookingType: 'flight',
      title: 'DAC -> DXB',
      destination: 'DXB',
      checkInDate: '2026-12-20',
      travelersCount: 1,
      baseAmount: 500,
      markupAmount: 50,
      taxAmount: 27.5,
      totalAmount: 577.5,
      currency: 'USD',
      provider: 'Duffel API v2',
      status: 'confirmed',
      paymentStatus: 'paid',
      createdAt: '2026-12-01',
      updatedAt: '2026-12-01',
    },
    {
      id: 'b2',
      bookingRef: 'INVWE20261002',
      userId: 'u2',
      customerName: 'Karim',
      customerEmail: 'karim@example.com',
      bookingType: 'hotel',
      title: 'Dubai Grand',
      destination: 'Dubai',
      checkInDate: '2026-12-21',
      travelersCount: 2,
      baseAmount: 300,
      markupAmount: 30,
      taxAmount: 16.5,
      totalAmount: 346.5,
      currency: 'USD',
      provider: 'Booking.com Live',
      status: 'cancelled',
      paymentStatus: 'refunded',
      createdAt: '2026-12-01',
      updatedAt: '2026-12-01',
    },
    {
      id: 'b3',
      bookingRef: 'INVWE20261003',
      userId: 'u1',
      customerName: 'Amina',
      customerEmail: 'amina@example.com',
      bookingType: 'tour',
      title: 'Sajek Tour',
      destination: 'Sajek',
      checkInDate: '2026-12-24',
      travelersCount: 2,
      baseAmount: 100,
      markupAmount: 6,
      taxAmount: 5.3,
      totalAmount: 111.3,
      currency: 'USD',
      provider: 'MTI Tours',
      status: 'confirmed',
      paymentStatus: 'paid',
      createdAt: '2026-12-01',
      updatedAt: '2026-12-01',
    },
  ];

  const users: UserProfile[] = [
    { uid: 'u1', email: 'amina@example.com', displayName: 'Amina', role: 'customer', accountStatus: 'active', createdAt: 1, updatedAt: 1 },
    { uid: 'u2', email: 'karim@example.com', displayName: 'Karim', role: 'customer', accountStatus: 'suspended', createdAt: 1, updatedAt: 1 },
  ];

  const packages: TravelPackage[] = [
    { id: 'p1', code: 'DXB-5D', title: 'Dubai Retreat', category: 'corporate_retreat', destination: 'Dubai', durationDays: 5, basePrice: 1200, currency: 'USD', availableSlots: 8, featured: true, active: true, createdBy: 'admin1', createdAt: 1, updatedAt: 1 },
  ];

  const metrics = computeAdminMetrics(bookings, users, packages);
  assert.equal(metrics.totalRevenue, 688.8);
  assert.equal(metrics.paidRevenue, 688.8);
  assert.equal(metrics.revenueByType.tour, 111.3);
  assert.equal(metrics.cancelledCount, 1);
  assert.equal(metrics.activeUsersCount, 1);
  assert.equal(metrics.suspendedUsersCount, 1);
  assert.equal(metrics.activePackagesCount, 1);
});

test('validators reject empty or out-of-range inputs', () => {
  assert.equal(validateBookingInput({ customerName: '', customerEmail: 'bad', checkInDate: '', travelersCount: 0 }).valid, false);
  assert.equal(validatePackageInput({ code: 'A', title: 'X', category: 'hotel_stay', destination: '', durationDays: 0, basePrice: -5, availableSlots: -1 }).valid, false);
  assert.equal(validateSettingsInput({ companyName: '', supportEmail: 'invalid', flightMarkupPercent: 150, hotelMarkupPercent: -1, serviceFeeFlat: -10, taxPercent: 80 }).valid, false);
});

test('travelNormalizers handle Duffel, Booking, BD domestic flights, and Coxs Bazar hotels', () => {
  assert.equal(computeNightsBetween('2026-12-20', '2026-12-24'), 4);

  const duffelHeaders = buildDuffelHeaders('sample_placeholder_value');
  assert.equal(duffelHeaders['Duffel-Version'], 'v2');
  assert.equal(duffelHeaders.Authorization, 'Bearer sample_placeholder_value');

  assert.equal(parseIsoDurationMinutes('PT5H17M'), 317);
  assert.equal(parseIsoDurationMinutes('P1DT2H5M'), 1565);
  assert.equal(mapCabinCodeToDuffel('BUS'), 'business');
  assert.equal(mapCabinCodeToDuffel('PEC'), 'premium_economy');

  const reqBody = buildDuffelOfferRequestBody({
    slices: [{ origin: 'dac', destination: 'dxb', departureDate: '2027-01-15' }],
    adults: 2,
    children: 1,
    infants: 3, // clamped to adults (2)
    cabinClass: 'ECO',
    maxConnections: 1,
  });
  assert.equal(reqBody.data.slices[0].origin, 'DAC');
  assert.equal(reqBody.data.passengers.length, 5);
  assert.equal(reqBody.data.passengers.filter((p) => p.type === 'infant_without_seat').length, 2);

  const errInfo = parseDuffelErrors({ errors: [{ code: 'offer_no_longer_available', message: 'Offer expired.' }] });
  assert.equal(errInfo.code, 'offer_no_longer_available');
  assert.equal(errInfo.message, 'Offer expired.');

  const places = normalizeDuffelPlaceSuggestions({
    data: [
      {
        type: 'city',
        name: 'London',
        airports: [
          { type: 'airport', iata_code: 'LHR', name: 'Heathrow', city_name: 'London', iata_country_code: 'GB' },
          { type: 'airport', iata_code: 'LGW', name: 'Gatwick', city_name: 'London', iata_country_code: 'GB' },
        ],
      },
      { type: 'airport', iata_code: 'LHR', name: 'Heathrow Dup', city_name: 'London', iata_country_code: 'GB' },
    ],
  });
  assert.equal(places.length, 2);
  assert.equal(places[0].source, 'duffel');

  const normalized = normalizeDuffelOffers(
    {
      data: {
        id: 'orq_test123',
        live_mode: false,
        offers: [
          {
            id: 'off_ek_saver',
            total_amount: '1225.00',
            base_amount: '980.00',
            tax_amount: '245.00',
            total_currency: 'USD',
            total_emissions_kg: '412',
            expires_at: '2027-01-15T12:00:00Z',
            owner: { iata_code: 'EK', name: 'Emirates', logo_symbol_url: 'https://assets.duffel.com/img/airlines/for-light-background/full-color-logo/EK.svg' },
            conditions: {
              refund_before_departure: { allowed: true, penalty_amount: '75.00', penalty_currency: 'USD' },
              change_before_departure: { allowed: true, penalty_amount: '50.00', penalty_currency: 'USD' },
            },
            slices: [
              {
                duration: 'PT6H00M',
                fare_brand_name: 'Economy Saver',
                segments: [
                  {
                    marketing_carrier: { iata_code: 'EK', name: 'Emirates' },
                    marketing_carrier_flight_number: '585',
                    departing_at: '2027-01-15T10:00:00',
                    arriving_at: '2027-01-15T14:00:00',
                    duration: 'PT6H00M',
                    origin: { iata_code: 'DAC', city_name: 'Dhaka', name: 'Shahjalal Intl' },
                    destination: { iata_code: 'DXB', city_name: 'Dubai', name: 'Dubai Intl' },
                    passengers: [{ fare_basis_code: 'YSAVER', cabin_class_marketing_name: 'Economy', baggages: [{ type: 'checked', quantity: 1 }, { type: 'carry_on', quantity: 1 }] }],
                  },
                ],
              },
            ],
          },
          {
            id: 'off_ek_flex',
            total_amount: '1400.00',
            base_amount: '1155.00',
            tax_amount: '245.00',
            total_currency: 'USD',
            owner: { iata_code: 'EK', name: 'Emirates' },
            conditions: {
              refund_before_departure: { allowed: true, penalty_amount: '0.00', penalty_currency: 'USD' },
            },
            slices: [
              {
                duration: 'PT6H00M',
                fare_brand_name: 'Economy Flex',
                segments: [
                  {
                    marketing_carrier: { iata_code: 'EK', name: 'Emirates' },
                    marketing_carrier_flight_number: '585',
                    departing_at: '2027-01-15T10:00:00',
                    arriving_at: '2027-01-15T14:00:00',
                    duration: 'PT6H00M',
                    origin: { iata_code: 'DAC', city_name: 'Dhaka', name: 'Shahjalal Intl' },
                    destination: { iata_code: 'DXB', city_name: 'Dubai', name: 'Dubai Intl' },
                  },
                ],
              },
            ],
          },
        ],
      },
    },
    { origin: 'DAC', destination: 'DXB', tripType: 'oneway', cabinClass: 'ECO', travelersCount: 2 },
  );
  assert.equal(normalized.offerRequestId, 'orq_test123');
  assert.equal(normalized.flights.length, 1);
  assert.equal(normalized.flights[0].airline, 'Emirates');
  assert.equal(normalized.flights[0].basePrice, 612.5);
  assert.equal(normalized.flights[0].duffelTotalAmount, 1225);
  assert.equal(normalized.flights[0].fareOptions?.length, 2);
  assert.equal(normalized.flights[0].emissionsKg, 412);
  assert.equal(normalized.flights[0].provider, 'Duffel API v2');

  const hotels = normalizeBookingHotels(
    {
      data: {
        hotels: [
          {
            property: {
              id: 'h_99',
              name: 'Address Marina',
              propertyClass: 5,
              reviewScore: 9.1,
              reviewCount: 740,
              priceBreakdown: { grossPrice: { value: 900, currency: 'USD' } },
            },
          },
        ],
      },
    },
    { city: 'Dubai', nights: 3 },
  );
  assert.equal(hotels.length, 1);
  assert.equal(hotels[0].pricePerNight, 300);
  assert.ok((hotels[0].rooms?.length ?? 0) >= 3);

  const bdFlights = buildFallbackFlights({ origin: 'DAC', destination: 'CXB', departureDate: '2026-12-20', cabinClass: 'ECO' });
  assert.ok(bdFlights.length >= 6);
  assert.equal(bdFlights[0].airline, 'US-Bangla Airlines');

  const coxHotels = buildFallbackHotels({ city: "Cox's Bazar", checkInDate: '2026-12-20', checkOutDate: '2026-12-23' });
  assert.ok(coxHotels.length >= 6);
  assert.equal(coxHotels[0].name, 'Sayeman Beach Resort');
});

test('secret VIP promos stay hidden from public storefront filters while remaining redeemable at checkout', () => {
  const publicPromos = STARTER_PROMOTIONS.filter((p) => p.active && !p.secret);
  const secretCodes = STARTER_PROMOTIONS.filter((p) => p.secret).map((p) => p.code);

  assert.ok(secretCodes.includes('MTIVIP15'));
  assert.ok(secretCodes.includes('FLYSECRET10'));
  assert.ok(secretCodes.includes('MALIHA20'));
  assert.equal(publicPromos.some((p) => p.code === 'MTIVIP15'), false);

  const vipPromo = STARTER_PROMOTIONS.find((p) => p.code === 'MTIVIP15');
  assert.ok(vipPromo);
  assert.equal(calculatePromoDiscount(vipPromo, 200), 30);
});

test('manual flights support domestic & international validation and map cleanly into search results', () => {
  assert.equal(
    validateManualFlightInput({
      airline: 'US-Bangla Airlines',
      airlineCode: 'BS',
      flightNumber: 'BS-153',
      origin: 'DAC',
      destination: 'DAC',
      departureTime: '08:30',
      arrivalTime: '09:35',
      durationMinutes: 65,
      basePrice: 39,
      availableSeats: 20,
    }).valid,
    false,
  );

  const domestic = STARTER_MANUAL_FLIGHTS.filter((f) => f.flightScope === 'domestic');
  const intl = STARTER_MANUAL_FLIGHTS.filter((f) => f.flightScope === 'international');
  assert.ok(domestic.length >= 3);
  assert.ok(intl.length >= 2);

  const mapped = mapManualFlightToResult(domestic[0], '2026-12-28');
  assert.equal(mapped.provider, 'MTI Direct Fare');
  assert.equal(mapped.flightScope, 'domestic');
  assert.equal(mapped.departureTime, '2026-12-28 08:30');
  assert.equal(mapped.fareOptions?.length, 4);
});

test('IATA directory supports searching airlines, codes, countries, airports, flags, and hotel cities', () => {
  assert.ok(IATA_AIRLINES.length >= 385);
  assert.ok(IATA_AIRPORTS.length >= 180);

  const iataCountries = new Set(IATA_AIRLINES.filter((a) => a.iataMember).map((a) => a.country));
  const airportCountries = new Set(IATA_AIRPORTS.map((ap) => ap.country));
  for (const country of iataCountries) {
    assert.ok(airportCountries.has(country), `Missing IATA airport coverage for ${country}`);
  }

  assert.equal(countryCodeToFlag('BD'), '🇧🇩');
  assert.equal(countryCodeToFlag('AE'), '🇦🇪');
  assert.equal(getAirlineLogoPaths('EK').local, '/assets/airlines/EK.png');

  const ekSearch = searchIataAirportsAndAirlines('EK', 20);
  assert.ok(ekSearch.matchedAirlines.some((a) => a.code === 'EK' && a.name === 'Emirates'));
  assert.ok(ekSearch.airports.some((a) => a.code === 'DXB'));

  const ukSearch = searchIataAirportsAndAirlines('United Kingdom', 20);
  assert.ok(ukSearch.airports.some((a) => a.code === 'LHR'));
  assert.ok(ukSearch.matchedAirlines.some((a) => a.code === 'BA'));

  const trSearch = searchIataAirportsAndAirlines('Turkey', 20);
  assert.ok(trSearch.airports.some((a) => a.code === 'IST'));
  assert.ok(trSearch.matchedAirlines.some((a) => a.code === 'TK'));

  const bimanSearch = searchIataAirlines('Biman', 10);
  assert.equal(bimanSearch[0]?.code, 'BG');
  assert.equal(bimanSearch[0]?.countryCode, 'BD');

  const prefixSearch = searchIataAirlines('176', 5);
  assert.equal(prefixSearch[0]?.code, 'EK');

  const hotelCox = searchHotelDestinations('Cox', 10);
  assert.ok(hotelCox.some((d) => d.city.includes('Cox') && d.countryCode === 'BD'));

  const hotelSwiss = searchHotelDestinations('Switzerland', 10);
  assert.ok(hotelSwiss.some((d) => d.city === 'Zurich'));
});

test('public storefront promotions include visual imagery and default settings include payment methods', () => {
  const publicPromos = STARTER_PROMOTIONS.filter((p) => p.active && !p.secret);
  assert.ok(publicPromos.length >= 6);
  for (const promo of publicPromos) {
    assert.ok(Boolean(promo.imageUrl && promo.imageUrl.length > 0), `Promo ${promo.code} missing imageUrl`);
  }
  assert.ok((DEFAULT_BUSINESS_SETTINGS.enabledPaymentMethods ?? []).includes('bkash'));
  assert.ok((DEFAULT_BUSINESS_SETTINGS.enabledPaymentMethods ?? []).includes('nagad'));
  assert.ok((DEFAULT_BUSINESS_SETTINGS.enabledPaymentMethods ?? []).includes('card'));
  assert.ok(Boolean(DEFAULT_BUSINESS_SETTINGS.paymentGatewayNote));
});

test('roundway flight search and Air Astra SVG emblem map accurately', () => {
  assert.equal(getAirlineLogoPaths('2A').local, '/assets/airlines/2A.svg');

  const oneWay = buildFallbackFlights({
    origin: 'DAC',
    destination: 'CXB',
    departureDate: '2026-12-20',
    tripType: 'oneway',
    cabinClass: 'ECO',
  });
  const roundWay = buildFallbackFlights({
    origin: 'DAC',
    destination: 'CXB',
    departureDate: '2026-12-20',
    returnDate: '2026-12-24',
    tripType: 'roundway',
    cabinClass: 'ECO',
  });

  assert.equal(roundWay.length, oneWay.length);
  assert.equal(roundWay[0].tripType, 'roundway');
  assert.equal(roundWay[0].returnDate, '2026-12-24');
  assert.equal(roundWay[0].returnLeg?.origin, 'CXB');
  assert.equal(roundWay[0].returnLeg?.destination, 'DAC');
  assert.ok(roundWay[0].basePrice > oneWay[0].basePrice);
  assert.ok(roundWay.some((f) => f.airlineCode === '2A' && f.returnLeg));

  const manualRound = mapManualFlightToResult(STARTER_MANUAL_FLIGHTS[0], '2026-12-20', {
    tripType: 'roundway',
    returnDate: '2026-12-24',
  });
  assert.equal(manualRound.tripType, 'roundway');
  assert.equal(manualRound.returnLeg?.origin, 'CXB');
  assert.equal(manualRound.returnLeg?.destination, 'DAC');
  assert.ok(manualRound.returnLeg?.departureTime.startsWith('2026-12-24'));
});

test('international flights expose Direct, 1-Stop, and 2-Stop transit segments, class seat breakdown, and live baggage safely', () => {
  const intlFlights = buildFallbackFlights({
    origin: 'DAC',
    destination: 'LHR',
    departureDate: '2026-12-20',
    returnDate: '2026-12-26',
    tripType: 'roundway',
    cabinClass: 'BUS',
  });

  assert.ok(intlFlights.some((f) => f.stops === 0));
  assert.ok(intlFlights.some((f) => f.stops === 1));
  assert.ok(intlFlights.some((f) => f.stops === 2));

  const twoStop = intlFlights.find((f) => f.stops === 2);
  assert.ok(twoStop);
  assert.equal(twoStop.segments?.length, 3);
  assert.ok((twoStop.segments?.[0].layoverMinutesAfter ?? 0) > 0);
  assert.ok(Boolean(twoStop.segments?.[0].layoverAirportCode));
  assert.ok(Boolean(twoStop.segments?.[0].nextDepartureTime));
  assert.ok(Boolean(twoStop.transitSummary && twoStop.transitSummary.includes('2 Stops')));
  assert.equal(twoStop.returnLeg?.stops, 2);
  assert.equal(twoStop.returnLeg?.segments?.length, 3);

  assert.ok((twoStop.seatBreakdown?.length ?? 0) >= 3);
  assert.ok(twoStop.seatBreakdown?.some((s) => s.cabinCode === 'BUS' && s.availableSeats > 0));
  assert.ok(Boolean(twoStop.baggageSummary?.checked.includes('40kg') || twoStop.baggageSummary?.checked.includes('50kg')));

  // Verify live Duffel 3-segment (2-stop) response extracts transit, layovers, and baggage accurately
  const liveMultiRes = normalizeDuffelOffers(
    {
      data: {
        id: 'orq_multi',
        live_mode: false,
        offers: [
          {
            id: 'off_2stop_1',
            total_amount: '785.00',
            total_currency: 'USD',
            owner: { iata_code: 'GF', name: 'Gulf Air' },
            slices: [
              {
                duration: 'PT14H50M',
                segments: [
                  {
                    marketing_carrier: { name: 'Gulf Air', iata_code: 'GF' },
                    marketing_carrier_flight_number: '251',
                    aircraft: { name: 'Airbus A321neo' },
                    departing_at: '2026-12-20T04:50:00',
                    arriving_at: '2026-12-20T09:45:00',
                    duration: 'PT4H55M',
                    origin_terminal: '1',
                    destination_terminal: '2',
                    origin: { iata_code: 'DAC', city_name: 'Dhaka' },
                    destination: { iata_code: 'BAH', city_name: 'Bahrain' },
                    passengers: [{ fare_basis_code: 'YOWGF', baggages: [{ type: 'checked', quantity: 2 }, { type: 'carry_on', quantity: 1 }] }],
                  },
                  {
                    marketing_carrier: { name: 'Gulf Air', iata_code: 'GF' },
                    marketing_carrier_flight_number: '504',
                    aircraft: { name: 'Boeing 787-9' },
                    departing_at: '2026-12-20T11:20:00',
                    arriving_at: '2026-12-20T12:35:00',
                    duration: 'PT1H15M',
                    origin: { iata_code: 'BAH', city_name: 'Bahrain' },
                    destination: { iata_code: 'DXB', city_name: 'Dubai' },
                  },
                  {
                    marketing_carrier: { name: 'Gulf Air', iata_code: 'GF' },
                    marketing_carrier_flight_number: '007',
                    aircraft: { name: 'Boeing 787-9' },
                    departing_at: '2026-12-20T14:25:00',
                    arriving_at: '2026-12-20T18:55:00',
                    duration: 'PT4H30M',
                    origin: { iata_code: 'DXB', city_name: 'Dubai' },
                    destination: { iata_code: 'LHR', city_name: 'London' },
                  },
                ],
              },
            ],
          },
        ],
      },
    },
    { origin: 'DAC', destination: 'LHR', departureDate: '2026-12-20', tripType: 'oneway', cabinClass: 'ECO', travelersCount: 1 },
  );
  const liveMulti = liveMultiRes.flights;

  assert.equal(liveMulti.length, 1);
  assert.equal(liveMulti[0].stops, 2);
  assert.equal(liveMulti[0].segments?.length, 3);
  assert.equal(liveMulti[0].segments?.[0].layoverAirportCode, 'BAH');
  assert.equal(liveMulti[0].segments?.[0].layoverMinutesAfter, 95);
  assert.equal(liveMulti[0].segments?.[0].nextFlightNumber, 'GF-504');
  assert.equal(liveMulti[0].baggageSummary?.checked, '2 Pcs (46kg)');
  assert.equal(liveMulti[0].baggageSummary?.sourceLabel, 'Duffel Live Baggage');
});

test('GDS booking classes (RBD) include exact seat counts and monotonic per-class prices for one-way, round-way, and live feeds', () => {
  // Turboprop domestic flight (ATR 72-600) => Eco RBDs + W (no widebody Business/First)
  const domFlights = buildFallbackFlights({
    origin: 'DAC',
    destination: 'CXB',
    departureDate: '2026-12-20',
    tripType: 'oneway',
    cabinClass: 'ECO',
  });
  const atrFlight = domFlights.find((f) => (f.aircraft ?? '').toLowerCase().includes('atr'));
  assert.ok(atrFlight);
  assert.ok((atrFlight.gdsClasses?.length ?? 0) >= 6);
  assert.equal(atrFlight.gdsClasses?.some((g) => g.cabinCode === 'FST'), false);
  for (let i = 1; i < (atrFlight.gdsClasses?.length ?? 0); i++) {
    const prev = atrFlight.gdsClasses![i - 1];
    const curr = atrFlight.gdsClasses![i];
    assert.ok(curr.totalPrice >= prev.totalPrice, `Expected monotonic GDS price: ${prev.rbd}=${prev.totalPrice} <= ${curr.rbd}=${curr.totalPrice}`);
    assert.ok(curr.seatsAvailable >= 1);
    assert.ok(curr.fareBasis.includes('OW'));
  }

  // Round-way widebody international flight => Eco + PEC + BUS + FST RBDs with RT fare basis
  const roundIntl = buildFallbackFlights({
    origin: 'DAC',
    destination: 'LHR',
    departureDate: '2026-12-20',
    returnDate: '2026-12-28',
    tripType: 'roundway',
    cabinClass: 'ECO',
  });
  const widebodyRound = roundIntl.find((f) => f.airlineCode === 'EK');
  assert.ok(widebodyRound);
  assert.ok((widebodyRound.gdsClasses?.length ?? 0) >= 12);
  assert.ok(widebodyRound.gdsClasses?.some((g) => g.cabinCode === 'BUS' && g.rbd === 'J'));
  assert.ok(widebodyRound.gdsClasses?.some((g) => g.cabinCode === 'FST' && g.rbd === 'F'));
  assert.ok(widebodyRound.gdsClasses?.every((g) => g.fareBasis.includes('RT')));
  for (let i = 1; i < (widebodyRound.gdsClasses?.length ?? 0); i++) {
    const prev = widebodyRound.gdsClasses![i - 1];
    const curr = widebodyRound.gdsClasses![i];
    assert.ok(curr.totalPrice >= prev.totalPrice, `Expected roundway monotonic GDS price: ${prev.rbd}=${prev.totalPrice} <= ${curr.rbd}=${curr.totalPrice}`);
  }

  // Live Duffel feed with exact fare basis & RBD extraction
  const liveWithRbdRes = normalizeDuffelOffers(
    {
      data: {
        id: 'orq_rbd',
        live_mode: true,
        offers: [
          {
            id: 'off_rbd_1',
            total_amount: '520.00',
            base_amount: '400.00',
            tax_amount: '120.00',
            total_currency: 'USD',
            owner: { iata_code: 'QR', name: 'Qatar Airways' },
            slices: [
              {
                duration: 'PT6H30M',
                fare_brand_name: 'Classic',
                segments: [
                  {
                    marketing_carrier: { name: 'Qatar Airways', iata_code: 'QR' },
                    marketing_carrier_flight_number: '639',
                    aircraft: { name: 'Boeing 777-300ER' },
                    departing_at: '2026-12-20T03:30:00',
                    arriving_at: '2026-12-20T07:00:00',
                    duration: 'PT6H30M',
                    origin: { iata_code: 'DAC', city_name: 'Dhaka' },
                    destination: { iata_code: 'DOH', city_name: 'Doha' },
                    passengers: [{ fare_basis_code: 'QOWQR1', cabin_class_marketing_name: 'Economy Classic' }],
                  },
                ],
              },
            ],
          },
        ],
      },
    },
    { origin: 'DAC', destination: 'DOH', departureDate: '2026-12-20', tripType: 'oneway', cabinClass: 'ECO', travelersCount: 1 },
  );
  const liveWithRbd = liveWithRbdRes.flights;

  assert.equal(liveWithRbd.length, 1);
  const qClass = liveWithRbd[0].gdsClasses?.find((g) => g.rbd === 'Q');
  assert.equal(qClass?.totalPrice, 520);
  assert.equal(qClass?.baseFare, 400);
  assert.equal(qClass?.taxFare, 120);
  assert.equal(qClass?.source, 'Duffel API v2');
  assert.equal(liveWithRbd[0].gdsMeta?.gdsSystem, 'Duffel NDC');

  // Verify lowest-priced GDS class is strictly index 0 and 4 fareOptions carry real RBD/seats/class pricing
  const sortedGds = widebodyRound.gdsClasses!;
  const minGdsPrice = Math.min(...sortedGds.map((g) => g.totalPrice));
  assert.equal(sortedGds[0].totalPrice, minGdsPrice);
  assert.equal(widebodyRound.bookingCode, sortedGds[0].rbd);
  assert.equal(widebodyRound.basePrice, sortedGds[0].totalPrice);

  const fareTiers = widebodyRound.fareOptions!;
  assert.equal(fareTiers.length, 4);
  assert.equal(fareTiers[0].rbd, sortedGds[0].rbd);
  assert.equal(fareTiers[0].totalPrice, sortedGds[0].totalPrice);
  assert.equal(fareTiers[0].seatsAvailable, sortedGds[0].seatsAvailable);
  for (let i = 0; i < fareTiers.length; i++) {
    assert.ok(Boolean(fareTiers[i].rbd), 'Each fare tier must expose an RBD class');
    assert.ok(Boolean(fareTiers[i].fareBasis), 'Each fare tier must expose a fareBasis');
    assert.ok((fareTiers[i].seatsAvailable ?? 0) >= 1, 'Each fare tier must expose remaining seat count');
    if (i > 0) {
      assert.ok(fareTiers[i].totalPrice >= fareTiers[i - 1].totalPrice, 'Select Fare cards must stay sorted lowest first');
    }
  }
});

test('formatUserFacingError converts serialized FirestoreErrorInfo JSON and Firebase codes cleanly', () => {
  const jsonErr = new Error(
    JSON.stringify({
      error: 'Missing or insufficient permissions.',
      operationType: 'create',
      path: 'bookings/bk_123',
    }),
  );
  const friendly = formatUserFacingError(jsonErr);
  assert.equal(friendly.includes('{'), false);
  assert.ok(friendly.toLowerCase().includes('permission'));

  assert.equal(
    formatUserFacingError(new Error('The query requires an index (failed-precondition)')),
    'This query is syncing its index. Please refresh in a moment.',
  );
  assert.equal(formatUserFacingError(null, 'Custom fallback'), 'Custom fallback');
});

test('strict 4-role RBAC matrix separates customer, staff, manager, and admin portals', () => {
  // Customer & guest access: denied everywhere
  assert.equal(canAccessAdminConsole(undefined), false);
  assert.equal(canAccessAdminConsole('customer'), false);
  assert.equal(canAccessManagerPortal('customer'), false);
  assert.equal(canAccessStaffDesk('customer'), false);

  // Staff: Ticketing & Inquiries desk ONLY
  assert.equal(canAccessStaffDesk('staff'), true);
  assert.equal(canAccessManagerPortal('staff'), false);
  assert.equal(canAccessAdminConsole('staff'), false);

  // Manager: Manager Portal + Staff Desk fallback, never Super-Admin Console
  assert.equal(canAccessStaffDesk('manager'), true);
  assert.equal(canAccessManagerPortal('manager'), true);
  assert.equal(canAccessAdminConsole('manager'), false);

  // Admin & verified bootstrap admin: full access
  assert.equal(canAccessStaffDesk('admin'), true);
  assert.equal(canAccessManagerPortal('admin'), true);
  assert.equal(canAccessAdminConsole('admin'), true);
  assert.equal(canAccessAdminConsole('customer', true), true);
});

test('customer ticket readiness masks PNR and ticket numbers until issued or delivered', () => {
  const baseBooking: Booking = {
    id: 'bk_gate_1',
    bookingRef: 'MTI-901234',
    externalRef: 'RES-9012',
    reservationPnr: 'GDS88X',
    airlinePnr: 'BG77Q9',
    ticketNumber: '997-2401199881',
    ticketDeliveryStatus: 'pending',
    userId: 'usr_1',
    customerName: 'Nadia Rahman',
    customerEmail: 'nadia@example.com',
    customerPhone: '+8801711000000',
    bookingType: 'flight',
    title: 'Biman Bangladesh Airlines (BG 347)',
    subtitle: 'BG 347 · Economy',
    origin: 'DAC',
    destination: 'DXB',
    checkInDate: '2026-12-20',
    checkOutDate: '2026-12-27',
    travelersCount: 1,
    baseAmount: 500,
    markupAmount: 25,
    taxAmount: 26,
    discountAmount: 0,
    totalAmount: 551,
    currency: 'USD',
    status: 'confirmed',
    paymentStatus: 'paid',
    provider: 'GDS',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:05:00.000Z',
  };

  assert.equal(isCustomerTicketReady(baseBooking), false);
  const masked = getCustomerTicketDisplay(baseBooking);
  assert.equal(masked.ready, false);
  assert.equal(masked.reservationPnr, 'Pending Desk Issuance');
  assert.equal(masked.airlinePnr, 'Pending Desk Issuance');
  assert.equal(masked.ticketNumber, 'Pending Desk Issuance');

  const issuedBooking: Booking = { ...baseBooking, ticketDeliveryStatus: 'issued' };
  assert.equal(isCustomerTicketReady(issuedBooking), true);
  assert.equal(getCustomerTicketDisplay(issuedBooking).reservationPnr, 'GDS88X');

  const deliveredBooking: Booking = { ...baseBooking, ticketDeliveryStatus: 'delivered' };
  const ready = getCustomerTicketDisplay(deliveredBooking);
  assert.equal(ready.ready, true);
  assert.equal(ready.deliveryLabel, 'E-Ticket Delivered');
  assert.equal(ready.airlinePnr, 'BG77Q9');
  assert.equal(ready.ticketNumber, '997-2401199881');
});

test('mergeGlobalAirportRecords hydrates full IATA JSON directory including AAA (Anaa Airport)', () => {
  const beforeCount = getGlobalAirportsCount();
  const afterCount = mergeGlobalAirportRecords([
    {
      iata_code: 'AAA',
      name: 'Anaa Airport',
      municipality: 'Anaa',
      iso_country: 'PF',
      continent: 'OC',
      type: 'medium_airport',
      scheduled_service: 'yes',
    },
    {
      iata_code: 'DAC', // already curated — should not duplicate
      name: 'Duplicate Dhaka',
      municipality: 'Dhaka',
      iso_country: 'BD',
      type: 'large_airport',
    },
    {
      iata_code: 'ZZX', // closed airport — should skip
      name: 'Closed Strip',
      type: 'closed',
    },
  ]);

  assert.ok(afterCount >= beforeCount + 1);
  const aaa = findAirportByCode('AAA');
  assert.ok(aaa);
  assert.equal(aaa?.name, 'Anaa Airport');
  assert.equal(aaa?.countryCode, 'PF');
  assert.equal(findAirportByCode('ZZX'), undefined);

  const searchHit = searchIataAirportsAndAirlines('AAA', 10);
  assert.ok(searchHit.airports.some((ap) => ap.code === 'AAA' && ap.name === 'Anaa Airport'));
});

test('buildETicketViewModel renders both With Price and Without Price modes and honors customer PNR gate', () => {
  const sampleFlights = buildFallbackFlights({
    origin: 'DAC',
    destination: 'DXB',
    departureDate: '2026-12-22',
    cabinClass: 'ECO',
    tripType: 'oneway',
  });
  const flight = sampleFlights[0];
  const fare = flight.fareOptions![0];
  const itineraryMeta = buildFlightItineraryMeta(flight, fare);
  const parsedMeta = parseItineraryMeta(itineraryMeta);
  assert.ok(parsedMeta);
  assert.ok(parsedMeta!.legs.length >= 1);

  const booking: Booking = {
    id: 'bk_pdf_1',
    bookingRef: 'TBBR00515401',
    reservationPnr: 'P9X77M',
    airlinePnr: 'EK491B',
    ticketNumber: '176-5540991201',
    ticketDeliveryStatus: 'pending',
    userId: 'usr_2',
    customerName: 'Tariqul Islam',
    customerEmail: 'tariq@example.com',
    customerPhone: '+8801811000000',
    bookingType: 'flight',
    title: `${flight.airline} (${flight.flightNumber})`,
    subtitle: `${flight.flightNumber} · Economy`,
    origin: 'DAC',
    destination: 'DXB',
    checkInDate: '2026-12-22',
    checkOutDate: '2026-12-22',
    travelersCount: 1,
    baseAmount: 620,
    markupAmount: 28,
    taxAmount: 32,
    discountAmount: 20,
    promoCode: 'MTI20',
    totalAmount: 660,
    currency: 'USD',
    status: 'confirmed',
    paymentStatus: 'paid',
    provider: 'Emirates NDC',
    itineraryMeta,
    createdAt: '2026-12-02T08:00:00.000Z',
    updatedAt: '2026-12-02T08:10:00.000Z',
  };

  // Pending customer download masks PNR & ticket
  const pendingCustomerVm = buildETicketViewModel(booking, DEFAULT_BUSINESS_SETTINGS, { withPrice: false });
  assert.equal(pendingCustomerVm.isReleased, false);
  assert.equal(pendingCustomerVm.fareSummary, null);
  assert.equal(pendingCustomerVm.fileName, 'E-Ticket-TBBR00515401.pdf');
  assert.equal(pendingCustomerVm.metadataCells.find((c) => c.label === 'RESERVATION PNR')?.value, 'Pending issuance');

  // Desk preview forces unmasked + withPrice includes fare breakdown & grand total
  const deskWithPriceVm = buildETicketViewModel(
    { ...booking, ticketDeliveryStatus: 'delivered' },
    DEFAULT_BUSINESS_SETTINGS,
    { withPrice: true, displayCurrency: 'BDT', exchangeRateBdt: 120 },
  );
  assert.equal(deskWithPriceVm.isReleased, true);
  assert.equal(deskWithPriceVm.fileName, 'E-Ticket-TBBR00515401-with-price.pdf');
  assert.ok(deskWithPriceVm.fareSummary);
  assert.ok(deskWithPriceVm.fareSummary!.rows.length >= 4);
  assert.equal(deskWithPriceVm.metadataCells.find((c) => c.label === 'RESERVATION PNR')?.value, 'P9X77M');
  assert.equal(deskWithPriceVm.metadataCells.find((c) => c.label === 'AIRLINE PNR')?.value, 'EK491B');
  assert.equal(deskWithPriceVm.passengers[0].ticketNumber, '176-5540991201');
  assert.ok(deskWithPriceVm.fareSummary!.breakdownLines.length >= 2);
});

test('buildFlightItineraryMeta expands connecting flight segments and preserves layover notes under rules limit', () => {
  const connectingFlight: FlightResult = {
    id: 'flt_conn_1',
    tripType: 'oneway',
    airline: 'Air India',
    airlineCode: 'AI',
    flightNumber: 'AI-2184',
    aircraft: 'Airbus A320neo',
    origin: 'DAC',
    originCity: 'Dhaka',
    originAirport: 'Hazrat Shahjalal Intl Airport',
    destination: 'DXB',
    destinationCity: 'Dubai',
    destinationAirport: 'Dubai Intl Airport',
    departureTime: '2026-11-28 11:45',
    arrivalTime: '2026-11-28 21:55',
    durationMinutes: 610,
    stops: 1,
    cabinClass: 'ECO',
    cabinName: 'Economy',
    basePrice: 335,
    taxAmount: 1,
    currency: 'USD',
    provider: 'Sabre GDS',
    refundable: true,
    segments: [
      {
        flightNumber: 'AI-2184',
        airline: 'Air India',
        airlineCode: 'AI',
        aircraft: 'Airbus A320neo',
        origin: 'DAC',
        originCity: 'Dhaka',
        originAirport: 'Hazrat Shahjalal Intl Airport',
        destination: 'BOM',
        destinationCity: 'Mumbai',
        destinationAirport: 'Chhatrapati Shivaji Maharaj Intl Airport',
        departureTime: '2026-11-28 11:45',
        arrivalTime: '2026-11-28 14:45',
        durationMinutes: 210,
        layoverMinutesAfter: 310,
        layoverCity: 'Mumbai',
      },
      {
        flightNumber: 'AI-983',
        airline: 'Air India',
        airlineCode: 'AI',
        aircraft: 'Boeing 787-9',
        origin: 'BOM',
        originCity: 'Mumbai',
        originAirport: 'Chhatrapati Shivaji Maharaj Intl Airport',
        destination: 'DXB',
        destinationCity: 'Dubai',
        destinationAirport: 'Dubai Intl Airport',
        departureTime: '2026-11-28 19:55',
        arrivalTime: '2026-11-28 21:55',
        durationMinutes: 210,
      },
    ],
  };

  const fare: FlightFareOption = {
    id: 'fare_1',
    tierName: 'Economy',
    rbd: 'Y',
    baseFare: 335,
    taxFare: 1,
    totalPrice: 336,
    carryOn: '7kg',
    checkedBaggage: '30kg',
    refundable: true,
    changeable: true,
    refundPolicyNote: 'Flexible',
  };

  const rawMeta = buildFlightItineraryMeta(connectingFlight, fare);
  assert.ok(rawMeta.length <= 2400);
  const parsed = parseItineraryMeta(rawMeta);
  assert.ok(parsed);
  assert.equal(parsed!.legs.length, 2);
  assert.match(parsed!.legs[0].layoverNote || '', /Change of plane 5h:10m Layover in Mumbai/);

  const booking: Booking = {
    id: 'bk_conn_1',
    bookingRef: 'TBBR00515401',
    reservationPnr: '1B1C80',
    airlinePnr: 'FF6408',
    ticketNumber: '7799368517854',
    ticketDeliveryStatus: 'delivered',
    userId: 'usr_1',
    customerName: 'Mr Kaniz Fatema',
    customerEmail: 'kaniz@example.com',
    bookingType: 'flight',
    title: 'Air India (AI-2184)',
    origin: 'DAC',
    destination: 'DXB',
    checkInDate: '2026-11-28',
    travelersCount: 1,
    baseAmount: 334.75,
    markupAmount: 1,
    taxAmount: 0,
    discountAmount: 10.04,
    totalAmount: 325.71,
    currency: 'USD',
    provider: 'Sabre GDS',
    status: 'confirmed',
    paymentStatus: 'paid',
    itineraryMeta: rawMeta,
    createdAt: '2026-11-21T08:11:00.000Z',
    updatedAt: '2026-11-21T08:11:00.000Z',
  };

  const vm = buildETicketViewModel(booking, DEFAULT_BUSINESS_SETTINGS, { withPrice: true });
  assert.equal(vm.legs.length, 2);
  assert.ok(vm.bannerRouteText.startsWith('DAC-BOM-DXB'));
  assert.equal(vm.summaryRouteText, 'DAC - DXB');
  assert.equal(vm.stopsSummaryText, '1 Stop');
  assert.equal(vm.reminderItems.length, 5);
});

test('buildETicketViewModel preserves full structured passenger passport manifest, bold PNR highlight flags, and untruncated remarks/addons', () => {
  const longRemark =
    'Wheelchair assistance requested at DAC and DXB arrival concourse; passenger requires vegetarian halal meal and adjacent window seating near front cabin.';
  const longAddons = 'Priority Lounge Access + Extra 15kg Checked Baggage + Flexible Date Change';

  const booking: Booking = {
    id: 'bk_manifest_1',
    bookingRef: 'TBBR99887766',
    reservationPnr: 'MTIPNR99',
    airlinePnr: 'EK7788AA',
    ticketNumber: '176-9988776655, 176-9988776656',
    ticketDeliveryStatus: 'delivered',
    userId: 'usr_manifest',
    customerName: 'MR. TARIQUL ISLAM',
    customerEmail: 'tariq@example.com',
    customerPhone: '+8801711000000',
    bookingType: 'flight',
    title: 'Emirates (EK-585)',
    subtitle: 'EK-585 · Economy',
    origin: 'DAC',
    destination: 'DXB',
    checkInDate: '2026-12-25',
    checkOutDate: '2026-12-25',
    travelersCount: 2,
    passengers: [
      {
        title: 'MR.',
        paxType: 'ADULT',
        firstName: 'Tariqul',
        lastName: 'Islam',
        dob: '1991-04-12',
        gender: 'Male',
        nationality: 'Bangladesh',
        passportNumber: 'BD8877665',
        passportExpiry: '2031-08-20',
        passportCountry: 'Bangladesh',
        frequentFlyer: 'EK-449911',
        mealPreference: 'Halal (MOML)',
        seatPreference: 'Window',
      },
      {
        title: 'MISS',
        paxType: 'CHILD',
        firstName: 'Amina',
        lastName: 'Islam',
        dob: '2018-09-03',
        gender: 'Female',
        nationality: 'Bangladesh',
        passportNumber: 'BD4433221',
        passportExpiry: '2029-11-15',
        passportCountry: 'Bangladesh',
      },
    ],
    baseAmount: 980,
    markupAmount: 45,
    taxAmount: 75,
    discountAmount: 25,
    promoCode: 'FAMILY25',
    totalAmount: 1075,
    currency: 'USD',
    provider: 'Emirates NDC',
    addonsSummary: longAddons,
    notes: longRemark,
    status: 'confirmed',
    paymentStatus: 'paid',
    createdAt: '2026-12-05T10:00:00.000Z',
    updatedAt: '2026-12-05T10:15:00.000Z',
  };

  const vm = buildETicketViewModel(booking, DEFAULT_BUSINESS_SETTINGS, { withPrice: true });
  assert.equal(vm.passengers.length, 2);
  assert.equal(vm.passengers[0].name, 'MR. TARIQUL ISLAM');
  assert.equal(vm.passengers[0].type, 'ADULT');
  assert.equal(vm.passengers[0].ticketNumber, '176-9988776655');
  assert.equal(vm.passengers[0].passportNumber, 'BD8877665');
  assert.equal(vm.passengers[0].passportExpiry, '2031-08-20');
  assert.ok(vm.passengers[0].documentSummaryLines.some((l) => l.includes('DOB: 1991-04-12')));
  assert.ok(vm.passengers[0].documentSummaryLines.some((l) => l.includes('Passport / NID: BD8877665')));
  assert.ok(vm.passengers[0].documentSummaryLines.some((l) => l.includes('Freq. Flyer: EK-449911')));

  assert.equal(vm.passengers[1].name, 'MISS AMINA ISLAM');
  assert.equal(vm.passengers[1].type, 'CHILD');
  assert.equal(vm.passengers[1].ticketNumber, '176-9988776656');
  assert.ok(vm.passengers[1].documentSummaryLines.some((l) => l.includes('BD4433221')));

  assert.equal(vm.metadataCells.find((c) => c.label === 'BOOKING REFERENCE')?.highlight, true);
  assert.equal(vm.metadataCells.find((c) => c.label === 'RESERVATION PNR')?.highlight, true);
  assert.equal(vm.metadataCells.find((c) => c.label === 'AIRLINE PNR')?.highlight, true);
  assert.equal(vm.metadataCells.find((c) => c.label === 'PASSENGERS')?.value, '1 Adult, 1 Child');

  assert.equal(vm.notesText, longRemark);
  assert.equal(vm.addonsText, longAddons);
  assert.ok(vm.fareSummary!.breakdownLines.some((b) => b.label.includes(longAddons)));
});

test('toPdfSafeText sanitizes Unicode glyphs for Helvetica PDF rendering and formats addons cleanly', () => {
  const dirty = 'Multi-City 2 Legs (DAC → CXB → DXB) · Passport: A1234568 — Verified “OK” ⇄ Gate';
  const cleaned = toPdfSafeText(dirty);
  assert.equal(
    cleaned,
    'Multi-City 2 Legs (DAC -> CXB -> DXB) | Passport: A1234568 - Verified "OK" <-> Gate',
  );
  assert.equal(/[^\x20-\x7E]/.test(cleaned), false);

  const booking: Booking = {
    id: 'bk_safe_1',
    bookingRef: 'TBBR12345678',
    reservationPnr: 'PNR999',
    airlinePnr: 'AIR999',
    ticketNumber: '779-1234567890',
    ticketDeliveryStatus: 'delivered',
    userId: 'usr_safe',
    customerName: 'Mr Test Traveler',
    customerEmail: 'test@example.com',
    bookingType: 'flight',
    title: 'US-Bangla Airlines (BS-141)',
    origin: 'DAC',
    destination: 'DXB',
    checkInDate: '2026-12-20',
    travelersCount: 1,
    baseAmount: 420,
    markupAmount: 20,
    taxAmount: 30,
    discountAmount: 0,
    totalAmount: 470,
    currency: 'USD',
    provider: 'Sabre GDS',
    addonsSummary: 'smsWeather, travelInsurance',
    notes: 'Multi-City 2 Legs (DAC → CXB → DXB). Passport: A1234568 · Bank Transfer (NPSB/RTGS)',
    status: 'confirmed',
    paymentStatus: 'paid',
    createdAt: '2026-12-08T08:00:00.000Z',
    updatedAt: '2026-12-08T08:00:00.000Z',
  };

  const vm = buildETicketViewModel(booking, DEFAULT_BUSINESS_SETTINGS, { withPrice: true });
  assert.equal(vm.addonsText, 'SMS & Weather Alerts, Travel Insurance');
  assert.equal(
    vm.notesText,
    'Multi-City 2 Legs (DAC -> CXB -> DXB). Passport: A1234568 | Bank Transfer (NPSB/RTGS)',
  );
  assert.equal(/[^\x20-\x7E]/.test(vm.notesText), false);
});

test('resolveAirportTerminalAndRoad honors live terminal first and enriches terminal & airport approach road across search and PDF', () => {
  const liveOverride = resolveAirportTerminalAndRoad({
    airportCode: 'LHR',
    airlineCode: 'BA',
    isDomestic: false,
    liveTerminal: '4',
    liveGate: 'A12',
  });
  assert.match(liveOverride.terminal, /Terminal 4/);
  assert.match(liveOverride.terminal, /Gate A12/);
  assert.ok(liveOverride.road.length > 5);

  const dacDomestic = resolveAirportTerminalAndRoad({
    airportCode: 'DAC',
    airlineCode: 'BG',
    isDomestic: true,
  });
  assert.equal(dacDomestic.terminal, 'Domestic Terminal');
  assert.match(dacDomestic.road, /Airport Rd/);

  const dxbEmirates = resolveAirportTerminalAndRoad({
    airportCode: 'DXB',
    airlineCode: 'EK',
    isDomestic: false,
  });
  assert.match(dxbEmirates.terminal, /Terminal 3/);
  assert.match(dxbEmirates.road, /Airport Rd/);

  const liveDuffelTermPayload = {
    data: {
      id: 'orq_term_1',
      live_mode: false,
      offers: [
        {
          id: 'off_term_test',
          total_amount: '540.00',
          total_currency: 'USD',
          owner: { iata_code: 'EK', name: 'Emirates' },
          slices: [
            {
              duration: 'PT7H00M',
              segments: [
                {
                  marketing_carrier: { iata_code: 'EK', name: 'Emirates' },
                  marketing_carrier_flight_number: '585',
                  aircraft: { name: 'Boeing 777-300ER' },
                  origin_terminal: '2',
                  destination_terminal: '3',
                  departing_at: '2026-12-28T10:15:00',
                  arriving_at: '2026-12-28T13:55:00',
                  duration: 'PT7H00M',
                  origin: { iata_code: 'DAC', city_name: 'Dhaka', name: 'Hazrat Shahjalal Intl' },
                  destination: { iata_code: 'DXB', city_name: 'Dubai', name: 'Dubai Intl' },
                },
              ],
            },
          ],
        },
      ],
    },
  };

  const normalizedLive = normalizeDuffelOffers(liveDuffelTermPayload, {
    origin: 'DAC',
    destination: 'DXB',
    departureDate: '2026-12-28',
    tripType: 'oneway',
    cabinClass: 'ECO',
    travelersCount: 1,
  }).flights;
  assert.equal(normalizedLive.length, 1);
  assert.match(normalizedLive[0].originTerminal || '', /Terminal 2/);
  assert.match(normalizedLive[0].originTerminalRoad || '', /Airport Rd/);
  assert.match(normalizedLive[0].destinationTerminal || '', /Terminal 3/);
  assert.match(normalizedLive[0].destinationTerminalRoad || '', /Airport Rd/);
  assert.ok((normalizedLive[0].routeCorridor || '').includes('DAC'));

  const fallback = buildFallbackFlights({
    origin: 'DAC',
    destination: 'CXB',
    departureDate: '2026-12-28',
    cabinClass: 'ECO',
  });
  assert.ok(fallback.length > 0);
  assert.ok(fallback[0].originTerminal);
  assert.ok(fallback[0].originTerminalRoad);
  assert.ok(fallback[0].destinationTerminal);
  assert.ok(fallback[0].destinationTerminalRoad);

  const fare: FlightFareOption = {
    id: 'fare_term_1',
    tierName: 'Economy Saver',
    cabinCode: 'ECO',
    rbd: 'Y',
    baseFare: 440,
    taxFare: 100,
    totalPrice: 540,
    carryOn: '7 Kg',
    checkedBaggage: '30 Kg',
    refundable: false,
    changeable: true,
    refundPolicyNote: 'Change fee applies',
  };

  const metaRaw = buildFlightItineraryMeta(normalizedLive[0], fare);
  assert.ok(metaRaw.length <= 2400);
  const booking: Booking = {
    id: 'bk_term_1',
    bookingRef: 'TBBR77665544',
    reservationPnr: 'TERM11',
    airlinePnr: 'EKTERM',
    ticketNumber: '176-1122334455',
    ticketDeliveryStatus: 'delivered',
    userId: 'usr_term',
    customerName: 'Ms Nadia Karim',
    customerEmail: 'nadia@example.com',
    bookingType: 'flight',
    title: 'Emirates (EK-585)',
    origin: 'DAC',
    destination: 'DXB',
    checkInDate: '2026-12-28',
    travelersCount: 1,
    baseAmount: 540,
    markupAmount: 20,
    taxAmount: 30,
    discountAmount: 0,
    totalAmount: 590,
    currency: 'USD',
    provider: 'Sabre GDS',
    itineraryMeta: metaRaw,
    status: 'confirmed',
    paymentStatus: 'paid',
    createdAt: '2026-12-08T08:00:00.000Z',
    updatedAt: '2026-12-08T08:00:00.000Z',
  };

  const vm = buildETicketViewModel(booking, DEFAULT_BUSINESS_SETTINGS, { withPrice: true });
  assert.match(vm.legs[0].originTerminal || '', /Terminal 2/);
  assert.match(vm.legs[0].originTerminalRoad || '', /Airport Rd/);
  assert.match(vm.legs[0].destinationTerminal || '', /Terminal 3/);
  assert.match(vm.legs[0].destinationTerminalRoad || '', /Airport Rd/);
  assert.match(vm.terminalRouteCorridor, /DAC \(Terminal 2.*\) -> DXB \(Terminal 3\)/);
});

test('resolveAirlineCodeForBooking guarantees real IATA carrier codes even without itineraryMeta or with ICAO/generic subtitles', () => {
  assert.equal(
    resolveAirlineCodeForBooking({
      title: 'Emirates (DAC -> DXB)',
      subtitle: 'Economy Class · 30kg',
    }),
    'EK',
  );
  assert.equal(resolveAirlineCodeForBooking({ airlineCode: 'UAE' }), 'EK');
  assert.equal(resolveAirlineCodeForBooking({ airlineCode: 'GL', flightNumber: '2A-451' }), '2A');
  assert.equal(resolveAirlineCodeForBooking({ airlineName: 'Himalaya Airlines' }), 'H9');
  assert.equal(resolveAirlineCodeForBooking({ airlineName: 'Druk Air Royal Bhutan' }), 'KB');
  assert.equal(resolveAirlineCodeForBooking({ title: 'IndiGo (6E-1852)' }), '6E');

  const bookingNoMeta: Booking = {
    id: 'bk_nometa_ek',
    bookingRef: 'TBBR55443322',
    reservationPnr: 'NO_META_1',
    airlinePnr: 'EK9988',
    ticketNumber: '176-5544332211',
    ticketDeliveryStatus: 'delivered',
    userId: 'usr_nometa',
    customerName: 'Mr Rafiqul Alam',
    customerEmail: 'rafiq@example.com',
    bookingType: 'flight',
    title: 'Emirates (DAC -> DXB)',
    subtitle: 'Economy Class · 30kg',
    origin: 'DAC',
    destination: 'DXB',
    checkInDate: '2026-12-30',
    travelersCount: 1,
    baseAmount: 510,
    markupAmount: 20,
    taxAmount: 30,
    discountAmount: 0,
    totalAmount: 560,
    currency: 'USD',
    provider: 'MTI Admin Desk',
    status: 'confirmed',
    paymentStatus: 'paid',
    createdAt: '2026-12-08T08:30:00.000Z',
    updatedAt: '2026-12-08T08:30:00.000Z',
  };

  const vm = buildETicketViewModel(bookingNoMeta, DEFAULT_BUSINESS_SETTINGS, { withPrice: true });
  assert.equal(vm.legs[0].airlineCode, 'EK');
  assert.equal(vm.legs[0].airline, 'Emirates');
});

test('route and segment flight distance resolver extracts live distance, computes Haversine coordinates, and hydrates search + PDF itinerary', () => {
  // 1. Live distance priority & formatting
  const liveDist = resolveFlightSegmentDistance({
    origin: 'DAC',
    destination: 'DXB',
    durationMinutes: 330,
    liveDistanceKm: 3545,
  });
  assert.equal(liveDist.distanceKm, 3545);
  assert.equal(liveDist.distanceMiles, 2203);
  assert.equal(formatFlightDistance(liveDist.distanceKm), '3,545 km (2,203 mi)');
  assert.equal(formatFlightDistance(liveDist.distanceKm, true), '3,545 km');

  // 2. Airport directory coordinates great-circle calculation (DAC <-> DXB ~ 3540-3555 km, DAC <-> CXB ~ 295-315 km)
  const dacDxb = resolveFlightSegmentDistance({ origin: 'DAC', destination: 'DXB' });
  assert.ok(dacDxb.distanceKm >= 3520 && dacDxb.distanceKm <= 3570);
  const dacCxb = resolveFlightSegmentDistance({ origin: 'DAC', destination: 'CXB' });
  assert.ok(dacCxb.distanceKm >= 295 && dacCxb.distanceKm <= 325);
  assert.ok(calculateGreatCircleDistanceKm(23.8433, 90.3978, 25.2532, 55.3657) > 3500);

  // 3. Live Duffel payload with segment distance & coordinates
  const liveConnecting = normalizeDuffelOffers(
    {
      data: {
        id: 'orq_dist_1',
        live_mode: false,
        offers: [
          {
            id: 'off_dist_1',
            total_amount: '465.00',
            total_currency: 'USD',
            owner: { iata_code: 'QR', name: 'Qatar Airways' },
            slices: [
              {
                duration: 'PT9H50M',
                segments: [
                  {
                    marketing_carrier: { iata_code: 'QR', name: 'Qatar Airways' },
                    marketing_carrier_flight_number: '641',
                    distance: '3920',
                    duration: 'PT5H15M',
                    departing_at: '2026-12-29T14:20:00',
                    arriving_at: '2026-12-29T17:35:00',
                    origin: { iata_code: 'DAC', city_name: 'Dhaka', latitude: 23.8433, longitude: 90.3978 },
                    destination: { iata_code: 'DOH', city_name: 'Doha', latitude: 25.2731, longitude: 51.6081 },
                  },
                  {
                    marketing_carrier: { iata_code: 'QR', name: 'Qatar Airways' },
                    marketing_carrier_flight_number: '1014',
                    duration: 'PT1H20M',
                    departing_at: '2026-12-29T19:50:00',
                    arriving_at: '2026-12-29T22:10:00',
                    origin: { iata_code: 'DOH', city_name: 'Doha', latitude: 25.2731, longitude: 51.6081 },
                    destination: { iata_code: 'DXB', city_name: 'Dubai', latitude: 25.2532, longitude: 55.3657 },
                  },
                ],
              },
            ],
          },
        ],
      },
    },
    { origin: 'DAC', destination: 'DXB', departureDate: '2026-12-29', tripType: 'oneway', cabinClass: 'ECO', travelersCount: 1 },
  ).flights;

  assert.equal(liveConnecting.length, 1);
  assert.equal(liveConnecting[0].segments?.length, 2);
  assert.equal(liveConnecting[0].segments?.[0].distanceKm, 3920);
  assert.ok((liveConnecting[0].segments?.[1].distanceKm ?? 0) >= 360 && (liveConnecting[0].segments?.[1].distanceKm ?? 0) <= 400);
  assert.ok((liveConnecting[0].distanceKm ?? 0) > 4200);

  // 4. Multi-city combination + E-Ticket PDF metadata & ViewModel total distance
  const leg1Pool = buildFallbackFlights({
    origin: 'DAC',
    destination: 'CXB',
    departureDate: '2026-12-28',
    cabinClass: 'ECO',
  });
  const leg2Pool = buildFallbackFlights({
    origin: 'DAC',
    destination: 'DXB',
    departureDate: '2026-12-30',
    cabinClass: 'ECO',
  });
  assert.ok((leg1Pool[0].distanceKm ?? 0) > 290);
  const manualRes = mapManualFlightToResult(STARTER_MANUAL_FLIGHTS[0], '2026-12-28', { tripType: 'roundway' });
  assert.ok((manualRes.distanceKm ?? 0) > 200);
  assert.ok((manualRes.returnLeg?.distanceKm ?? 0) > 200);

  const mcCombined = combineMultiCityFlightLegs({
    legResultsMatrix: [leg1Pool, leg2Pool],
    legs: [
      { origin: 'DAC', destination: 'CXB', departureDate: '2026-12-28' },
      { origin: 'DAC', destination: 'DXB', departureDate: '2026-12-30' },
    ],
    cabinClass: 'ECO',
  });
  assert.ok(mcCombined.length > 0);
  assert.ok((mcCombined[0].distanceKm ?? 0) >= 3800);

  const metaRaw = buildFlightItineraryMeta(liveConnecting[0], liveConnecting[0].fareOptions![0]);
  assert.ok(metaRaw.length <= 2400);
  const vm = buildETicketViewModel(
    {
      id: 'bk_dist_1',
      bookingRef: 'TBBR88990011',
      reservationPnr: 'DIST99',
      airlinePnr: 'QRDIST',
      ticketNumber: '157-8899001122',
      ticketDeliveryStatus: 'delivered',
      userId: 'usr_dist',
      customerName: 'Mr Hasanuzzaman',
      customerEmail: 'hasan@example.com',
      bookingType: 'flight',
      title: 'Qatar Airways (QR-641)',
      origin: 'DAC',
      destination: 'DXB',
      checkInDate: '2026-12-29',
      travelersCount: 1,
      baseAmount: 465,
      markupAmount: 20,
      taxAmount: 30,
      discountAmount: 0,
      totalAmount: 515,
      currency: 'USD',
      provider: 'Duffel API v2',
      itineraryMeta: metaRaw,
      status: 'confirmed',
      paymentStatus: 'paid',
      createdAt: '2026-12-08T09:00:00.000Z',
      updatedAt: '2026-12-08T09:00:00.000Z',
    },
    DEFAULT_BUSINESS_SETTINGS,
    { withPrice: true },
  );
  assert.equal(vm.legs.length, 2);
  assert.ok((vm.legs[0].distanceKm ?? 0) > 3800);
  assert.ok((vm.legs[1].distanceKm ?? 0) >= 360);
  assert.ok(vm.totalDistanceKm > 4200);
  assert.match(vm.totalDistanceText, /km \(\d[\d,]* mi\)/);
});

test('resolveAirlineOfficialLinks resolves carrier-specific PNR & e-ticket links and respects custom overrides', () => {
  const bgLinks = resolveAirlineOfficialLinks({
    title: 'Biman Bangladesh Airlines (BG-147)',
    airlinePnr: 'BG77Q9',
    ticketNumber: '997-2401199881',
  });
  assert.equal(bgLinks.airlineCode, 'BG');
  assert.equal(bgLinks.airlineName, 'Biman Bangladesh Airlines');
  assert.match(bgLinks.manageBookingUrl, /biman-airlines\.com/i);
  assert.match(bgLinks.ticketReceiptUrl, /biman-airlines\.com/i);
  assert.equal(bgLinks.isCustomManageUrl, false);
  assert.equal(bgLinks.isCustomTicketUrl, false);

  const customEk = resolveAirlineOfficialLinks({
    title: 'Emirates (EK-585)',
    airlineManageUrl: 'https://www.emirates.com/custom-pnr-check?ref=EK99AA',
    airlineTicketUrl: 'https://www.emirates.com/custom-ticket-pdf?tkt=1761234567890',
  });
  assert.equal(customEk.airlineCode, 'EK');
  assert.equal(customEk.isCustomManageUrl, true);
  assert.equal(customEk.isCustomTicketUrl, true);
  assert.equal(customEk.manageBookingUrl, 'https://www.emirates.com/custom-pnr-check?ref=EK99AA');
  assert.equal(customEk.ticketReceiptUrl, 'https://www.emirates.com/custom-ticket-pdf?tkt=1761234567890');
  assert.ok((DEFAULT_BUSINESS_SETTINGS.enabledCardNetworks ?? []).includes('other'));
});

test('payment ledger summary and brand helpers resolve channels, refs, and totals accurately', async () => {
  const { resolvePaymentBrandKey, extractPaymentTransactionRef, computePaymentLedgerSummary } = await import('./businessLogic.ts');

  assert.equal(resolvePaymentBrandKey('Card (Mastercard)'), 'mastercard');
  assert.equal(resolvePaymentBrandKey('Card (American Express)'), 'amex');
  assert.equal(resolvePaymentBrandKey('Card (DBBL Nexus)'), 'nexus');
  assert.equal(resolvePaymentBrandKey('bKash'), 'bkash');
  assert.equal(resolvePaymentBrandKey('Credit Card EMI (VISA · 12m)'), 'emi');
  assert.equal(resolvePaymentBrandKey('Card (UnionPay)'), 'other');

  assert.equal(
    extractPaymentTransactionRef('bKash (Wallet 01711000000 · TrxID BK9922AA)'),
    'TrxID BK9922AA',
  );
  assert.equal(
    extractPaymentTransactionRef('Card (VISA): VISA ending 4242'),
    'Card •••• 4242',
  );
  assert.equal(
    extractPaymentTransactionRef('BRAC Bank Ref: UTR990011 (2026-12-08)'),
    'Ref UTR990011',
  );

  const sample: Booking[] = [
    {
      id: 'p1',
      bookingRef: 'INVWE10000001',
      userId: 'u1',
      customerName: 'Amina',
      customerEmail: 'a@example.com',
      bookingType: 'flight',
      title: 'Emirates DAC-DXB',
      destination: 'DXB',
      checkInDate: '2026-12-20',
      travelersCount: 1,
      baseAmount: 450,
      markupAmount: 20,
      taxAmount: 25,
      discountAmount: 15,
      totalAmount: 480,
      currency: 'USD',
      provider: 'Emirates',
      paymentMethod: 'Card (Mastercard)',
      status: 'confirmed',
      paymentStatus: 'paid',
      createdAt: '2026-12-01',
      updatedAt: '2026-12-01',
    },
    {
      id: 'p2',
      bookingRef: 'INVWE10000002',
      userId: 'u1',
      customerName: 'Amina',
      customerEmail: 'a@example.com',
      bookingType: 'hotel',
      title: 'Cox Resort',
      destination: "Cox's Bazar",
      checkInDate: '2026-12-24',
      travelersCount: 2,
      baseAmount: 200,
      markupAmount: 10,
      taxAmount: 10,
      discountAmount: 10,
      totalAmount: 210,
      currency: 'USD',
      provider: 'Booking.com',
      paymentMethod: 'bKash',
      status: 'pending',
      paymentStatus: 'unpaid',
      createdAt: '2026-12-02',
      updatedAt: '2026-12-02',
    },
    {
      id: 'p3',
      bookingRef: 'INVWE10000003',
      userId: 'u1',
      customerName: 'Amina',
      customerEmail: 'a@example.com',
      bookingType: 'tour',
      title: 'Sundarbans Tour',
      destination: 'Khulna',
      checkInDate: '2026-12-28',
      travelersCount: 1,
      baseAmount: 100,
      markupAmount: 5,
      taxAmount: 5,
      discountAmount: 0,
      totalAmount: 110,
      currency: 'USD',
      provider: 'MTI Tours',
      paymentMethod: 'Nagad',
      status: 'cancelled',
      paymentStatus: 'refunded',
      createdAt: '2026-12-03',
      updatedAt: '2026-12-03',
    },
  ];

  const ledger = computePaymentLedgerSummary(sample);
  assert.equal(ledger.totalTransactions, 3);
  assert.equal(ledger.paidRevenue, 480);
  assert.equal(ledger.unpaidDue, 210);
  assert.equal(ledger.refundedAmount, 110);
  assert.equal(ledger.totalDiscountsSaved, 25);
  assert.equal(ledger.paidCount, 1);
  assert.equal(ledger.unpaidCount, 1);
  assert.equal(ledger.refundedCount, 1);
  assert.equal(ledger.channelBreakdown[0]?.channel, 'Cards');
  assert.equal(ledger.channelBreakdown[0]?.amount, 480);
});

test('sanitizeBookingCreatePayload produces firestore.rules-compliant booking and passenger payloads for flights and edge cases', async () => {
  const { STARTER_MANUAL_FLIGHTS, mapManualFlightToResult } = await import('./travelNormalizers.ts');
  const { calculateBookingPricing, DEFAULT_BUSINESS_SETTINGS, sanitizeBookingCreatePayload } = await import('./businessLogic.ts');
  const { buildFlightItineraryMeta } = await import('./eticketPdf.ts');

  const flight = mapManualFlightToResult(STARTER_MANUAL_FLIGHTS[0], '2026-12-16', { tripType: 'oneway' });
  const fare = flight.fareOptions?.[0];
  assert.ok(fare);
  const pricing = calculateBookingPricing({
    unitBasePrice: fare.totalPrice,
    bookingType: 'flight',
    travelersCount: 1,
    settings: DEFAULT_BUSINESS_SETTINGS,
    addonsTotal: 0.5,
  });

  const payload = sanitizeBookingCreatePayload(
    'bk_1796796655826_9ez5vc',
    {
      bookingRef: 'INVWE86955781',
      userId: '5tiZLdBPVKbmQHIDYNjyYFYzVIa2',
      customerName: 'MR. Golam Rabbi',
      customerEmail: 'g.rabbiofficials@gmail.com',
      customerPhone: '+8801980276132',
      bookingType: 'flight',
      title: `${flight.airline} (${flight.origin} → ${flight.destination})`,
      subtitle: `${flight.flightNumber} · ${fare.tierName} (${fare.rbd}) · ${fare.checkedBaggage}`,
      origin: flight.origin,
      destination: flight.destination,
      checkInDate: '2026-12-16',
      checkOutDate: '',
      travelersCount: 1,
      passengers: [
        {
          title: 'MR.',
          paxType: 'ADULT',
          firstName: 'Golam',
          lastName: 'Rabbi',
          dob: '1998-01-01',
          gender: 'Male',
          nationality: 'Bangladesh',
          passportNumber: '',
          passportExpiry: '',
          passportCountry: 'Bangladesh',
          frequentFlyer: '',
          mealPreference: 'Standard',
          seatPreference: 'Any',
        },
      ],
      baseAmount: pricing.baseAmount,
      markupAmount: pricing.markupAmount,
      taxAmount: pricing.taxAmount,
      discountAmount: pricing.discountAmount,
      totalAmount: pricing.totalAmount,
      currency: 'USD',
      provider: flight.provider,
      ticketDeliveryStatus: 'pending',
      promoCode: '',
      paymentMethod: 'bKash',
      addonsSummary: 'SMS & Weather Alerts',
      status: 'confirmed',
      paymentStatus: 'paid',
      notes: 'One Way (08:30 to 09:35). | bKash (Wallet +8801980276132 · Merchant Prompt)',
      itineraryMeta: buildFlightItineraryMeta(flight, fare),
    },
    '5tiZLdBPVKbmQHIDYNjyYFYzVIa2',
  );

  assert.equal(payload.id, 'bk_1796796655826_9ez5vc');
  assert.equal(payload.userId, '5tiZLdBPVKbmQHIDYNjyYFYzVIa2');
  assert.equal(Number.isInteger(payload.travelersCount), true);
  assert.equal('ticketDeliveryStatus' in payload, false);
  assert.equal('reservationPnr' in payload, false);
  const paxList = payload.passengers as Array<Record<string, unknown>>;
  assert.equal(Array.isArray(paxList), true);
  assert.equal(paxList.length, 1);
  assert.equal(paxList[0].title, 'MR.');
  assert.equal(paxList[0].paxType, 'ADULT');
  assert.equal('passportNumber' in paxList[0], false);
  assert.ok(String(payload.itineraryMeta).length <= 2400);

  // Also test defensive clamping on oversized / malformed inputs
  const clamped = sanitizeBookingCreatePayload(
    'bk_test_clamp',
    {
      bookingRef: 'X',
      userId: 'bad uid@with spaces',
      customerName: '',
      customerEmail: 'a',
      bookingType: 'flight',
      title: 'A',
      destination: '',
      checkInDate: '1',
      travelersCount: 99,
      baseAmount: -10,
      markupAmount: Number.NaN,
      taxAmount: 999999999,
      discountAmount: -5,
      totalAmount: 999999999,
      currency: 'x',
      provider: 'Z',
      status: 'pending',
      paymentStatus: 'unpaid',
      notes: 'n'.repeat(800),
    },
    'fallback_uid',
  );
  assert.match(String(clamped.userId), /^[a-zA-Z0-9_-]+$/);
  assert.ok(String(clamped.bookingRef).length >= 4);
  assert.ok(String(clamped.title).length >= 2);
  assert.ok(String(clamped.provider).length >= 2);
  assert.ok(String(clamped.currency).length >= 3);
  assert.ok(String(clamped.checkInDate).length >= 4);
  assert.equal(clamped.travelersCount, 20);
  assert.equal(clamped.baseAmount, 0);
  assert.equal(clamped.markupAmount, 0);
  assert.equal(clamped.taxAmount, 50000000);
  assert.equal(clamped.totalAmount, 200000000);
  assert.equal(String(clamped.notes).length, 500);
});

test('collection sanitizers enforce firestore.rules field bounds, enums, and IDs across all entities', async () => {
  const {
    DEFAULT_BUSINESS_SETTINGS,
    sanitizeBookingCreatePayload,
    sanitizeGlobalSettingsPayload,
    sanitizeInquiryCreatePayload,
    sanitizeManualFlightPayload,
    sanitizePackagePayload,
    sanitizePromotionPayload,
    sanitizeReviewCreatePayload,
    sanitizeSavedItemPayload,
    sanitizeSavedTravelerPayload,
    sanitizeVisaCountryPayload,
  } = await import('./businessLogic.ts');

  const guestBooking = sanitizeBookingCreatePayload(
    'bk_guest_1',
    {
      bookingRef: 'INVWE12345678',
      userId: 'guest',
      customerName: 'Nadia',
      customerEmail: 'nadia@example.com',
      bookingType: 'tour',
      title: 'Sajek Tour',
      destination: 'Sajek',
      checkInDate: '2026-12-24',
      travelersCount: 2,
      baseAmount: 100,
      markupAmount: 6,
      taxAmount: 5,
      totalAmount: 111,
      currency: 'USD',
      provider: 'MTI Tours',
      ticketServiceFee: 0,
      status: 'pending',
      paymentStatus: 'unpaid',
    },
    'verified_uid_99',
  );
  assert.equal(guestBooking.userId, 'verified_uid_99');
  assert.equal('ticketServiceFee' in guestBooking, false);

  const feeBooking = sanitizeBookingCreatePayload(
    'bk_fee_1',
    {
      bookingRef: 'INVWE87654321',
      userId: 'staff_1',
      customerName: 'Tariq',
      customerEmail: 'tariq@example.com',
      bookingType: 'flight',
      title: 'DAC-DXB Desk Reissue',
      destination: 'DXB',
      checkInDate: '2026-12-28',
      travelersCount: 1,
      baseAmount: 300,
      markupAmount: 0,
      taxAmount: 25,
      totalAmount: 325,
      currency: 'USD',
      provider: 'Emirates',
      ticketServiceFee: 25,
      status: 'confirmed',
      paymentStatus: 'paid',
    },
    'staff_1',
  );
  assert.equal(feeBooking.ticketServiceFee, 25);

  const traveler = sanitizeSavedTravelerPayload({
    id: 'trv/1',
    userId: 'uid_1',
    profileLabel: 'Executive Business Profile',
    profileCategory: 'Business',
    title: 'DR.',
    firstName: '',
    lastName: '',
    nationality: '',
    homeAirport: 'dac',
    colorTheme: 'sunset',
    isDefault: true,
    customFields: [
      { label: 'Cost Center', value: 'EXEC-2026' },
      { label: '', value: 'ignored-empty-label' },
      { label: 'Meal Note', value: 'Halal Low Sodium' },
    ],
  });
  assert.equal(traveler.id, 'trv_1');
  assert.equal(traveler.title, 'MR.');
  assert.equal(traveler.firstName, 'Traveler');
  assert.equal(traveler.nationality, 'Bangladesh');
  assert.equal(traveler.profileLabel, 'Executive Business Profile');
  assert.equal(traveler.profileCategory, 'Business');
  assert.equal(traveler.homeAirport, 'DAC');
  assert.equal(traveler.colorTheme, 'sunset');
  assert.equal(traveler.isDefault, true);
  assert.deepEqual(traveler.customFields, [
    { label: 'Cost Center', value: 'EXEC-2026' },
    { label: 'Meal Note', value: 'Halal Low Sodium' },
  ]);

  const savedItem = sanitizeSavedItemPayload({
    id: 'hot 123',
    userId: 'uid_1',
    itemType: 'invalid_type',
    title: '',
    price: -25,
    currency: 'US',
  });
  assert.equal(savedItem.id, 'hot_123');
  assert.equal(savedItem.itemType, 'hotel');
  assert.equal(savedItem.price, 0);
  assert.equal(savedItem.currency, 'USD');

  const inquiry = sanitizeInquiryCreatePayload(
    'inq_1',
    {
      userId: 'uid_1',
      inquiryType: 'bad_type',
      name: '',
      email: 'x',
      message: 'm'.repeat(1500),
    },
    'uid_1',
  );
  assert.equal(inquiry.inquiryType, 'support_chat');
  assert.equal(inquiry.status, 'new');
  assert.equal(String(inquiry.message).length, 1000);

  const review = sanitizeReviewCreatePayload(
    'rev_1',
    {
      userId: 'uid_1',
      authorName: '',
      targetType: 'cruise',
      targetTitle: 'A',
      rating: 10,
      comment: 'X',
    },
    'uid_1',
  );
  assert.equal(review.targetType, 'hotel');
  assert.equal(review.rating, 5);
  assert.equal(review.status, 'published');
  assert.ok(String(review.targetTitle).length >= 2);
  assert.ok(String(review.comment).length >= 2);

  const pkg = sanitizePackagePayload(
    'pkg_1',
    {
      code: 'X',
      title: 'Y',
      destination: 'Z',
      durationDays: 200,
      basePrice: -10,
      availableSlots: -5,
    },
    'admin_1',
  );
  assert.equal(pkg.durationDays, 90);
  assert.equal(pkg.basePrice, 0);
  assert.equal(pkg.availableSlots, 0);
  assert.equal(pkg.currency, 'USD');

  const promo = sanitizePromotionPayload(
    'promo_1',
    {
      code: 'a',
      title: 'b',
      category: 'unknown',
      section: 'unknown',
      discountType: 'unknown',
      discountValue: -1,
    },
    'admin_1',
  );
  assert.equal(promo.category, 'flight');
  assert.equal(promo.section, 'hot_deal');
  assert.equal(promo.discountType, 'percent');
  assert.equal(promo.discountValue, 0);

  const flight = sanitizeManualFlightPayload(
    'flt_1',
    {
      flightScope: 'other',
      airline: 'A',
      airlineCode: 'B',
      flightNumber: '1',
      origin: 'X',
      destination: 'Y',
      durationMinutes: 5,
      stops: 99,
      cabinClass: 'INVALID',
      availableSeats: 999,
    },
    'admin_1',
  );
  assert.equal(flight.flightScope, 'domestic');
  assert.equal(flight.durationMinutes, 20);
  assert.equal(flight.stops, 5);
  assert.equal(flight.cabinClass, 'ECO');
  assert.equal(flight.availableSeats, 600);

  const visa = sanitizeVisaCountryPayload(
    'v'.repeat(100),
    {
      countryCode: 'A',
      countryName: 'B',
      visaType: 'C',
      processingTime: 'D',
      processingFee: -10,
      currency: 'x',
    },
    'admin_1',
  );
  assert.equal(String(visa.id).length, 64);
  assert.equal(visa.processingFee, 0);
  assert.equal(visa.currency, 'USD');

  const { corePayload, flightEngineCfg } = sanitizeGlobalSettingsPayload(
    {
      ...DEFAULT_BUSINESS_SETTINGS,
      companyName: 'A',
      supportEmail: 'b',
      exchangeRateBdt: 0,
      taxPercent: 90,
      multiCityMaxLegs: 9,
    },
    'admin_1',
  );
  assert.equal(corePayload.companyName, DEFAULT_BUSINESS_SETTINGS.companyName);
  assert.equal(corePayload.supportEmail, DEFAULT_BUSINESS_SETTINGS.supportEmail);
  assert.equal(corePayload.exchangeRateBdt, 1);
  assert.equal(corePayload.taxPercent, 50);
  assert.equal(flightEngineCfg.multiCityMaxLegs, 4);
});

test('mergeRemoteAndLocalBookings merges completed gateway payments without verification friction while preserving remote cancellations', async () => {
  const { mergeRemoteAndLocalBookings } = await import('./localBookings.ts');

  const remoteUnpaid: Booking = {
    id: 'bk_remote_1',
    bookingRef: 'INVWE86955781',
    userId: 'usr_1',
    customerName: 'Golam Rabbi',
    customerEmail: 'g.rabbiofficials@gmail.com',
    bookingType: 'flight',
    title: 'US-Bangla Airlines (DAC -> CXB)',
    destination: 'CXB',
    checkInDate: '2026-12-16',
    travelersCount: 1,
    baseAmount: 4680,
    markupAmount: 0,
    taxAmount: 708,
    totalAmount: 5388,
    currency: 'USD',
    provider: 'MTI Direct Fare',
    status: 'pending',
    paymentStatus: 'unpaid',
    createdAt: '2026-12-09T09:00:00.000Z',
    updatedAt: '2026-12-09T09:00:00.000Z',
  };

  const remoteCancelled: Booking = {
    ...remoteUnpaid,
    id: 'bk_remote_2',
    bookingRef: 'INVWE99990002',
    status: 'cancelled',
    paymentStatus: 'refunded',
    updatedAt: '2026-12-09T08:00:00.000Z',
  };

  const localPaidMatchingRemote: Booking = {
    ...remoteUnpaid,
    status: 'confirmed',
    paymentStatus: 'paid',
    paymentMethod: 'bKash',
    notes: 'bKash: Wallet +8801980276132',
    updatedAt: '2026-12-09T09:05:00.000Z',
  };

  const localGuestNew: Booking = {
    ...remoteUnpaid,
    id: 'bk_local_1796800000_abc12',
    bookingRef: 'INVWE77771111',
    userId: 'guest',
    status: 'confirmed',
    paymentStatus: 'paid',
    paymentMethod: 'Card (VISA)',
    updatedAt: '2026-12-09T09:10:00.000Z',
  };

  const localStaleOverCancelled: Booking = {
    ...remoteCancelled,
    status: 'confirmed',
    paymentStatus: 'paid',
    updatedAt: '2026-12-09T09:02:00.000Z',
  };

  const merged = mergeRemoteAndLocalBookings(
    [remoteUnpaid, remoteCancelled],
    [localPaidMatchingRemote, localGuestNew, localStaleOverCancelled],
  );

  assert.equal(merged.length, 3);
  assert.equal(merged[0].bookingRef, 'INVWE77771111');
  assert.equal(merged[0].paymentStatus, 'paid');

  const merged1 = merged.find((b) => b.id === 'bk_remote_1');
  assert.equal(merged1?.status, 'confirmed');
  assert.equal(merged1?.paymentStatus, 'paid');
  assert.equal(merged1?.paymentMethod, 'bKash');

  const merged2 = merged.find((b) => b.id === 'bk_remote_2');
  assert.equal(merged2?.status, 'cancelled');
  assert.equal(merged2?.paymentStatus, 'refunded');
});

test('sanitizeBookingCreatePayload resolves admin_manual to fallbackUid, preserves registered targetUid, and lowercases customerEmail', async () => {
  const { sanitizeBookingCreatePayload } = await import('./businessLogic.ts');

  const manualPayload = sanitizeBookingCreatePayload(
    'bk_manual_1',
    {
      bookingRef: 'INVWE88001122',
      userId: 'admin_manual',
      customerName: 'Kamrul Hasan',
      customerEmail: 'Kamrul.Hasan@Example.COM',
      bookingType: 'flight',
      title: 'DAC -> DXB',
      destination: 'DXB',
      checkInDate: '2026-12-20',
      travelersCount: 1,
      baseAmount: 420,
      markupAmount: 20,
      taxAmount: 15,
      totalAmount: 455,
      currency: 'USD',
      provider: 'MTI Admin Desk',
      status: 'confirmed',
      paymentStatus: 'paid',
    },
    'uid_admin_creator',
  );
  assert.equal(manualPayload.userId, 'uid_admin_creator');
  assert.equal(manualPayload.customerEmail, 'kamrul.hasan@example.com');

  const linkedPayload = sanitizeBookingCreatePayload(
    'bk_manual_2',
    {
      bookingRef: 'INVWE88001133',
      userId: 'uid_registered_customer_99',
      customerName: 'Nusrat Jahan',
      customerEmail: 'Nusrat@Example.COM',
      bookingType: 'hotel',
      title: 'Pan Pacific Sonargaon',
      destination: 'Dhaka',
      checkInDate: '2026-12-22',
      travelersCount: 2,
      baseAmount: 200,
      markupAmount: 10,
      taxAmount: 10,
      totalAmount: 220,
      currency: 'USD',
      provider: 'MTI Staff Desk',
      status: 'confirmed',
      paymentStatus: 'paid',
    },
    'uid_staff_creator',
  );
  assert.equal(linkedPayload.userId, 'uid_registered_customer_99');
  assert.equal(linkedPayload.customerEmail, 'nusrat@example.com');
});

test('mergeRemoteAndLocalBookings syncs PNR and e-ticket updates bidirectionally and supports ref-matched local updates', async () => {
  const {
    mergeRemoteAndLocalBookings,
    upsertLocalBooking,
    updateLocalBooking,
    replaceLocalBooking,
    loadLocalBookings,
  } = await import('./localBookings.ts');

  const remoteIssued: Booking = {
    id: 'bk_desk_101',
    bookingRef: 'INVWE55112233',
    userId: 'uid_cust_1',
    customerName: 'Tareq Mahmud',
    customerEmail: 'tareq@example.com',
    bookingType: 'flight',
    title: 'Biman Bangladesh (DAC -> DXB)',
    destination: 'DXB',
    checkInDate: '2026-12-25',
    travelersCount: 1,
    baseAmount: 450,
    markupAmount: 20,
    taxAmount: 30,
    totalAmount: 500,
    currency: 'USD',
    provider: 'MTI Direct Fare',
    status: 'confirmed',
    paymentStatus: 'paid',
    reservationPnr: 'MTI789',
    airlinePnr: 'BG4321',
    ticketNumber: '997-1234567890',
    ticketDeliveryStatus: 'delivered',
    ticketDeliveredAt: '2026-12-09T09:10:00.000Z',
    airlineManageUrl: 'https://www.biman-airlines.com/',
    createdAt: '2026-12-09T09:00:00.000Z',
    updatedAt: '2026-12-09T09:10:00.000Z',
  };

  const staleLocalWithoutPnr: Booking = {
    ...remoteIssued,
    reservationPnr: undefined,
    airlinePnr: undefined,
    ticketNumber: undefined,
    ticketDeliveryStatus: 'pending',
    ticketDeliveredAt: undefined,
    airlineManageUrl: undefined,
    updatedAt: '2026-12-09T09:01:00.000Z',
  };

  const mergedFromRemote = mergeRemoteAndLocalBookings([remoteIssued], [staleLocalWithoutPnr]);
  assert.equal(mergedFromRemote.length, 1);
  assert.equal(mergedFromRemote[0].reservationPnr, 'MTI789');
  assert.equal(mergedFromRemote[0].airlinePnr, 'BG4321');
  assert.equal(mergedFromRemote[0].ticketNumber, '997-1234567890');
  assert.equal(mergedFromRemote[0].ticketDeliveryStatus, 'delivered');
  assert.equal(mergedFromRemote[0].airlineManageUrl, 'https://www.biman-airlines.com/');

  const newerLocalPnrUpdate: Booking = {
    ...remoteIssued,
    airlinePnr: 'BG9999',
    ticketNumber: '997-9999888877',
    updatedAt: '2026-12-09T09:20:00.000Z',
  };
  const mergedFromLocal = mergeRemoteAndLocalBookings([remoteIssued], [newerLocalPnrUpdate]);
  assert.equal(mergedFromLocal[0].airlinePnr, 'BG9999');
  assert.equal(mergedFromLocal[0].ticketNumber, '997-9999888877');

  const store = new Map<string, string>();
  const prevWindow = (globalThis as Record<string, unknown>).window;
  (globalThis as Record<string, unknown>).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    },
  };

  try {
    upsertLocalBooking({
      ...staleLocalWithoutPnr,
      id: 'bk_local_999',
    });
    updateLocalBooking('bk_remote_other_id', { airlinePnr: 'BG5555' }, 'INVWE55112233');
    let list = loadLocalBookings();
    assert.equal(list.length, 1);
    assert.equal(list[0].airlinePnr, 'BG5555');

    replaceLocalBooking('bk_local_999', remoteIssued);
    list = loadLocalBookings();
    assert.equal(list.length, 1);
    assert.equal(list[0].id, 'bk_desk_101');
    assert.equal(list[0].ticketNumber, '997-1234567890');
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as Record<string, unknown>).window;
    } else {
      (globalThis as Record<string, unknown>).window = prevWindow;
    }
  }
});

test('canCancelBooking, isBookingTicketProcessing, canRequestTicketService, and canAdminRefundBooking enforce Ticket # & PNR gating', async () => {
  const {
    canAdminRefundBooking,
    canCancelBooking,
    canRequestTicketService,
    hasActiveTicketService,
    getTicketServiceSummaryMeta,
    computeTicketServiceAnalytics,
    isBookingTicketProcessing,
    sanitizeBookingCreatePayload,
  } = await import('./businessLogic.ts');

  const pendingBooking: Booking = {
    id: 'bk_rule_pending',
    bookingRef: 'INVWE10001001',
    userId: 'u_cust_1',
    customerName: 'Nadia Rahman',
    customerEmail: 'nadia@example.com',
    bookingType: 'flight',
    title: 'Biman Bangladesh Airlines (BG 347)',
    destination: 'DXB',
    checkInDate: '2026-12-20',
    travelersCount: 1,
    baseAmount: 420,
    markupAmount: 20,
    taxAmount: 20,
    totalAmount: 460,
    currency: 'USD',
    provider: 'MTI Direct Fare',
    status: 'pending',
    paymentStatus: 'unpaid',
    ticketDeliveryStatus: 'pending',
    createdAt: '2026-12-09T10:00:00.000Z',
    updatedAt: '2026-12-09T10:00:00.000Z',
  };

  // Pending + unpaid + pending delivery => Cancel ONLY, no Processing, no Void/Refund/Reissue, no Admin Refund
  assert.equal(canCancelBooking(pendingBooking), true);
  assert.equal(isBookingTicketProcessing(pendingBooking), false);
  assert.equal(canRequestTicketService(pendingBooking), false);
  assert.equal(canAdminRefundBooking(pendingBooking), false);

  // Payment confirmed BUT Ticket Number & PNR not issued yet => Processing state; customer Void/Refund/Reissue & Admin Refund remain LOCKED
  const paidProcessingNoTicket: Booking = {
    ...pendingBooking,
    status: 'confirmed',
    paymentStatus: 'paid',
    ticketDeliveryStatus: 'pending',
  };
  const paidPartialResPnrOnly: Booking = {
    ...paidProcessingNoTicket,
    reservationPnr: 'PNR99X',
  };
  const issuedWithoutTicketOrPnr: Booking = {
    ...paidProcessingNoTicket,
    ticketDeliveryStatus: 'issued',
  };
  for (const b of [paidProcessingNoTicket, paidPartialResPnrOnly, issuedWithoutTicketOrPnr]) {
    assert.equal(canCancelBooking(b), false);
    assert.equal(isBookingTicketProcessing(b), true);
    assert.equal(canRequestTicketService(b), false);
    assert.equal(canAdminRefundBooking(b), false);
  }

  // Confirmed + Paid + Issued/Delivered + Ticket # & PNR => Processing complete, Void/Refund/Reissue & Admin Refund ACTIVE
  const deliveredBooking: Booking = {
    ...pendingBooking,
    status: 'confirmed',
    paymentStatus: 'paid',
    ticketDeliveryStatus: 'delivered',
    reservationPnr: 'Q7K9LM',
    airlinePnr: 'BG55AA',
    ticketNumber: '997-2233445566',
  };
  const issuedWithAirPnrOnly: Booking = {
    ...pendingBooking,
    status: 'checked_in',
    paymentStatus: 'paid',
    ticketDeliveryStatus: 'issued',
    airlinePnr: 'EK9Z21',
    ticketNumber: '176-8877665544',
  };
  const unpaidEvenWithNumbers: Booking = {
    ...deliveredBooking,
    paymentStatus: 'unpaid',
  };
  const cancelledBooking: Booking = { ...deliveredBooking, status: 'cancelled' };
  const completedBooking: Booking = { ...deliveredBooking, status: 'completed' };

  for (const b of [deliveredBooking, issuedWithAirPnrOnly]) {
    assert.equal(canCancelBooking(b), false);
    assert.equal(isBookingTicketProcessing(b), false);
    assert.equal(canRequestTicketService(b), true);
    assert.equal(canAdminRefundBooking(b), true);
  }
  assert.equal(canRequestTicketService(unpaidEvenWithNumbers), false);
  assert.equal(canAdminRefundBooking(unpaidEvenWithNumbers), false);
  assert.equal(canCancelBooking(cancelledBooking), false);
  assert.equal(canRequestTicketService(cancelledBooking), false);
  assert.equal(canCancelBooking(completedBooking), false);
  assert.equal(canRequestTicketService(completedBooking), false);

  // Void / Refund / Reissue summary metadata & analytics
  const reissueReq: Booking = {
    ...deliveredBooking,
    id: 'bk_reissue_1',
    ticketServiceType: 'reissue',
    ticketServiceStatus: 'requested',
    ticketServiceReason: 'Reschedule return due to conference',
    ticketServiceReissueDate: '2026-12-28',
    ticketServiceReissueReturnDate: '2027-01-05',
    ticketServiceFee: 35,
    ticketServiceRequestedAt: '2026-12-09T11:00:00.000Z',
  };
  const voidDone: Booking = {
    ...deliveredBooking,
    id: 'bk_void_1',
    ticketServiceType: 'void',
    ticketServiceStatus: 'completed',
    ticketServiceFee: 15,
  };
  const refundProcessing: Booking = {
    ...deliveredBooking,
    id: 'bk_refund_1',
    ticketServiceType: 'refund',
    ticketServiceStatus: 'processing',
    ticketServiceFee: 50,
  };

  assert.equal(hasActiveTicketService(pendingBooking), false);
  assert.equal(hasActiveTicketService(reissueReq), true);

  const meta = getTicketServiceSummaryMeta(reissueReq);
  assert.ok(meta);
  assert.equal(meta!.shortTypeLabel, 'Ticket Reissue');
  assert.equal(meta!.statusLabel, 'Requested');
  assert.equal(meta!.isOpenRequest, true);
  assert.ok(meta!.headline.includes('2026-12-28'));

  const analytics = computeTicketServiceAnalytics([pendingBooking, reissueReq, voidDone, refundProcessing]);
  assert.equal(analytics.totalRequests, 3);
  assert.equal(analytics.openQueueCount, 2);
  assert.equal(analytics.requestedCount, 1);
  assert.equal(analytics.processingCount, 1);
  assert.equal(analytics.completedCount, 1);
  assert.equal(analytics.voidCount, 1);
  assert.equal(analytics.refundCount, 1);
  assert.equal(analytics.reissueCount, 1);
  assert.equal(analytics.totalServiceFeesCollected, 100);

  // Sanitizer preserves after-sales fields safely
  const sanitized = sanitizeBookingCreatePayload('bk_after_1', reissueReq, 'u_cust_1');
  assert.equal(sanitized.ticketServiceType, 'reissue');
  assert.equal(sanitized.ticketServiceStatus, 'requested');
  assert.equal(sanitized.ticketServiceReissueDate, '2026-12-28');
  assert.equal(sanitized.ticketServiceReissueReturnDate, '2027-01-05');
  assert.equal(sanitized.ticketServiceFee, 35);
});

test('hasLocalAirlineLogo and mergeRemoteAndLocalBookings handle airline logos and after-sales ticket service sync', async () => {
  const { hasLocalAirlineLogo } = await import('./iataDirectory.ts');
  const { mergeRemoteAndLocalBookings } = await import('./localBookings.ts');

  assert.equal(hasLocalAirlineLogo('EK'), true);
  assert.equal(hasLocalAirlineLogo('BG'), true);
  assert.equal(hasLocalAirlineLogo('BS'), true);
  assert.equal(hasLocalAirlineLogo('2A'), true);
  assert.equal(hasLocalAirlineLogo('ZZ'), false);
  assert.equal(getAirlineLogoPaths('QR').local, '/assets/airlines/QR.png');

  const baseRemote: Booking = {
    id: 'bk_sync_svc_1',
    bookingRef: 'INVWE44556677',
    userId: 'u_cust_2',
    customerName: 'Samira Ahmed',
    customerEmail: 'samira@example.com',
    bookingType: 'flight',
    title: 'Emirates (EK 585)',
    destination: 'DXB',
    checkInDate: '2026-12-20',
    travelersCount: 1,
    baseAmount: 600,
    markupAmount: 30,
    taxAmount: 30,
    totalAmount: 660,
    currency: 'USD',
    provider: 'Emirates NDC',
    status: 'confirmed',
    paymentStatus: 'paid',
    ticketDeliveryStatus: 'delivered',
    createdAt: '2026-12-09T09:00:00.000Z',
    updatedAt: '2026-12-09T09:00:00.000Z',
  };

  const localWithAfterSales: Booking = {
    ...baseRemote,
    ticketServiceType: 'refund',
    ticketServiceStatus: 'requested',
    ticketServiceReason: 'Schedule conflict',
    ticketServiceRequestedAt: '2026-12-09T09:30:00.000Z',
    updatedAt: '2026-12-09T09:30:00.000Z',
  };

  const merged = mergeRemoteAndLocalBookings([baseRemote], [localWithAfterSales]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].ticketServiceType, 'refund');
  assert.equal(merged[0].ticketServiceStatus, 'requested');
  assert.equal(merged[0].ticketServiceReason, 'Schedule conflict');
});

test('APIHiver URL builders and airport/airline normalizers parse telemetry cleanly', () => {
  assert.equal(
    buildApiHiverQueryUrl('airports', 'Dhaka DAC'),
    'https://airport-airline-lookup.p.apihiver.com/v1/airports?q=Dhaka%20DAC',
  );
  assert.equal(
    buildApiHiverQueryUrl('airlines', 'EK'),
    'https://airport-airline-lookup.p.apihiver.com/v1/airlines?q=EK',
  );
  assert.equal(
    buildApiHiverDetailUrl('airports', 'dac'),
    'https://airport-airline-lookup.p.apihiver.com/v1/airports/DAC',
  );

  const dac = normalizeApiHiverAirport({
    iata: 'dac',
    icao: 'vghs',
    name: 'Hazrat Shahjalal International Airport',
    city: 'Dhaka',
    country_code: 'bd',
    country: 'Bangladesh',
    type: 'large_airport',
    lat: 23.843347,
    lon: 90.397783,
    elevation_ft: 30,
    scheduled_service: 'yes',
  });
  assert.ok(dac);
  assert.equal(dac!.iata, 'DAC');
  assert.equal(dac!.icao, 'VGHS');
  assert.equal(dac!.countryCode, 'BD');
  assert.equal(dac!.elevationFt, 30);
  assert.equal(dac!.scheduledService, true);

  const airports = normalizeApiHiverAirportsResponse({
    results: [
      { iata: 'DAC', icao: 'VGHS', name: 'Hazrat Shahjalal International Airport', city: 'Dhaka', country_code: 'BD', country: 'Bangladesh', lat: 23.8433, lon: 90.3978 },
      { iata: 'DAC', icao: 'VGHS', name: 'Duplicate DAC' },
      { iata: 'INVALID', name: 'Bad Code' },
    ],
  });
  assert.equal(airports.length, 1);

  const ek = normalizeApiHiverAirline({
    iata: 'ek',
    icao: 'uae',
    name: 'Emirates',
    callsign: 'EMIRATES',
    country: 'United Arab Emirates',
    active: 'Y',
  });
  assert.ok(ek);
  assert.equal(ek!.iata, 'EK');
  assert.equal(ek!.icao, 'UAE');
  assert.equal(ek!.callsign, 'EMIRATES');
  assert.equal(ek!.active, true);

  const airlines = normalizeApiHiverAirlinesResponse([
    { iata: 'EK', icao: 'UAE', name: 'Emirates', active: 'Y' },
    { iata: 'EK', icao: 'UAE', name: 'Emirates Dup', active: 'Y' },
  ]);
  assert.equal(airlines.length, 1);
});

test('mergeAirportLocations deduplicates by IATA code while enriching telemetry and deriveGdsChannelMeta tags NDC vs Sabre', () => {
  const dacSummary = normalizeApiHiverAirport({
    iata: 'DAC',
    icao: 'VGHS',
    name: 'Hazrat Shahjalal International Airport',
    city: 'Dhaka',
    country_code: 'BD',
    country: 'Bangladesh',
    lat: 23.843347,
    lon: 90.397783,
    elevation_ft: 30,
  })!;
  const primary: AirportLocation[] = [apiHiverAirportToLocation(dacSummary)];
  const secondary: AirportLocation[] = [
    { code: 'DAC', name: 'Dhaka Intl', city: 'Dhaka', country: 'Bangladesh', countryCode: 'BD' },
    { code: 'DXB', name: 'Dubai International Airport', city: 'Dubai', country: 'United Arab Emirates', countryCode: 'AE' },
  ];

  const merged = mergeAirportLocations(primary, secondary, 10);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].code, 'DAC');
  assert.equal(merged[0].icao, 'VGHS');
  assert.equal(merged[0].source, 'apihiver');
  assert.equal(merged[1].code, 'DXB');

  const ndcMeta = deriveGdsChannelMeta({
    airlineCode: 'EK',
    airlineIcao: 'UAE',
    airlineCallsign: 'EMIRATES',
    originAirport: dacSummary,
    apiHiverVerified: true,
  });
  assert.equal(ndcMeta.gdsSystem, 'NDC Direct');
  assert.equal(ndcMeta.apiHiverVerified, true);
  assert.equal(ndcMeta.originIcao, 'VGHS');
  assert.ok(ndcMeta.distributionChannel.includes('NDC'));

  const sabreMeta = deriveGdsChannelMeta({
    airlineCode: 'BG',
    airlineIcao: 'BBC',
    apiHiverVerified: false,
  });
  assert.equal(sabreMeta.gdsSystem, 'Sabre GDS');
  assert.equal(sabreMeta.apiHiverVerified, false);
});

test('enrichFlightResultsWithApiHiver enriches flight coordinates, great-circle distance, and GDS metadata', () => {
  const dac = normalizeApiHiverAirport({
    iata: 'DAC',
    icao: 'VGHS',
    name: 'Hazrat Shahjalal International Airport',
    city: 'Dhaka',
    country_code: 'BD',
    country: 'Bangladesh',
    lat: 23.843347,
    lon: 90.397783,
    elevation_ft: 30,
  })!;
  const dxb = normalizeApiHiverAirport({
    iata: 'DXB',
    icao: 'OMDB',
    name: 'Dubai International Airport',
    city: 'Dubai',
    country_code: 'AE',
    country: 'United Arab Emirates',
    lat: 25.252778,
    lon: 55.364444,
    elevation_ft: 62,
  })!;
  const ek = normalizeApiHiverAirline({
    iata: 'EK',
    icao: 'UAE',
    name: 'Emirates',
    callsign: 'EMIRATES',
    country: 'United Arab Emirates',
    active: 'Y',
  })!;

  const sampleFlight: FlightResult = {
    id: 'flt_dac_dxb_1',
    airline: 'Emirates',
    airlineCode: 'EK',
    flightNumber: 'EK-585',
    origin: 'DAC',
    destination: 'DXB',
    departureTime: '10:00',
    arrivalTime: '13:30',
    durationMinutes: 330,
    stops: 0,
    cabinClass: 'ECO',
    basePrice: 520,
    currency: 'USD',
    baggageSummary: { carryOn: '7kg', checked: '30kg' },
    refundable: true,
    availableSeats: 9,
    fareOptions: [],
    provider: 'MTI GDS',
  };

  const [enriched] = enrichFlightResultsWithApiHiver([sampleFlight], {
    airportsByCode: { DAC: dac, DXB: dxb },
    airlinesByCode: { EK: ek },
    apiHiverVerified: true,
  });

  assert.equal(enriched.originAirport, 'Hazrat Shahjalal International Airport');
  assert.equal(enriched.destinationAirport, 'Dubai International Airport');
  assert.ok((enriched.distanceKm ?? 0) > 3400 && (enriched.distanceKm ?? 0) < 3700);
  assert.ok(enriched.gdsMeta);
  assert.equal(enriched.gdsMeta!.gdsSystem, 'NDC Direct');
  assert.equal(enriched.gdsMeta!.originIcao, 'VGHS');
  assert.equal(enriched.gdsMeta!.destIcao, 'OMDB');
  assert.equal(enriched.gdsMeta!.airlineCallsign, 'EMIRATES');
  assert.equal(enriched.gdsMeta!.apiHiverVerified, true);
  assert.equal(enriched.gdsMeta!.primaryChannelKey, 'ndc');

  assert.ok(Array.isArray(enriched.channelFares));
  assert.equal(enriched.channelFares!.length, 3);
  const sabre = enriched.channelFares!.find((c) => c.channelKey === 'sabre')!;
  const ndc = enriched.channelFares!.find((c) => c.channelKey === 'ndc')!;
  const gds = enriched.channelFares!.find((c) => c.channelKey === 'gds')!;
  assert.ok(sabre && ndc && gds);
  assert.equal(sabre.channelLabel, 'Sabre GDS Fare');
  assert.equal(ndc.channelLabel, 'NDC Direct Fare');
  assert.equal(gds.channelLabel, 'Global GDS Fare');
  assert.ok(ndc.totalPrice < sabre.totalPrice, 'NDC Direct fare should apply zero-GDS-fee savings');
  assert.equal(ndc.isRecommended, true);
  assert.equal(ndc.isLowest, true);
  assert.equal(ndc.apiHiverVerified, true);
  assert.equal(Math.round((sabre.baseFare + sabre.taxFare) * 100) / 100, sabre.totalPrice);
  assert.equal(Math.round((ndc.baseFare + ndc.taxFare) * 100) / 100, ndc.totalPrice);
  assert.equal(Math.round((gds.baseFare + gds.taxFare) * 100) / 100, gds.totalPrice);
});

test('buildChannelFaresForFlight configures non-NDC carriers with Sabre recommended and Global GDS consolidator hold', () => {
  const bgFlight: FlightResult = {
    id: 'flt_bg_1',
    airline: 'Biman Bangladesh Airlines',
    airlineCode: 'BG',
    flightNumber: 'BG-347',
    origin: 'DAC',
    destination: 'DXB',
    departureTime: '19:30',
    arrivalTime: '23:00',
    durationMinutes: 330,
    stops: 1,
    cabinClass: 'ECO',
    bookingCode: 'M',
    basePrice: 400,
    currency: 'USD',
    baggageSummary: { carryOn: '7kg', checked: '30kg' },
    refundable: false,
    availableSeats: 6,
    fareOptions: [],
    provider: 'MTI GDS',
  };

  const channels = buildChannelFaresForFlight(bgFlight, true);
  assert.equal(channels.length, 3);
  const sabre = channels.find((c) => c.channelKey === 'sabre')!;
  const ndc = channels.find((c) => c.channelKey === 'ndc')!;
  const gds = channels.find((c) => c.channelKey === 'gds')!;

  assert.equal(sabre.isRecommended, true);
  assert.equal(gds.totalPrice < sabre.totalPrice, true); // 1+ stop applies 0.985 consolidator discount
  assert.ok(ndc.fareBasis.endsWith('N'));
  assert.ok(sabre.fareBasis.endsWith('S'));
  assert.ok(gds.fareBasis.endsWith('G'));
  assert.equal(sabre.highlights.length, 3);
  assert.equal(ndc.highlights.length, 3);
  assert.equal(gds.highlights.length, 3);
  assert.ok(
    channels[0].totalPrice <= channels[1].totalPrice && channels[1].totalPrice <= channels[2].totalPrice,
    'Channels must be sorted cheapest first',
  );
  assert.equal(channels[0].isLowest, true);
});

test('apiPool masks secrets, detects credit exhaustion, and cascades across routing modes safely', async () => {
  const {
    decodeSlotPreferences,
    deriveSlotDisplayStatus,
    encodeSlotPreferences,
    isCreditExhaustedResponse,
    maskSecretTail,
    parseEnvCredentialSlots,
    sanitizePreferProvider,
    sanitizeRoutingMode,
    sortCandidateSlots,
    toPublicSlotSnapshot,
  } = await import('./apiPool.ts');

  assert.equal(maskSecretTail(''), 'Not Configured');
  assert.equal(maskSecretTail('abcd'), '••••');
  assert.equal(maskSecretTail('ahv_UCghup6N_UCghup6Nehsw3C3sXncAd8FipwYWhUH9'), '••••WhUH9');

  assert.equal(isCreditExhaustedResponse(402, 50).exhausted, true);
  assert.equal(isCreditExhaustedResponse(429, 10).exhausted, true);
  assert.equal(isCreditExhaustedResponse(200, 0).exhausted, true);
  assert.equal(isCreditExhaustedResponse(403, 10, '{"message":"You have exceeded the monthly quota"}').exhausted, true);
  assert.equal(isCreditExhaustedResponse(200, 120, '{"ok":true}').exhausted, false);

  assert.equal(sanitizeRoutingMode('quota_balanced'), 'quota_balanced');
  assert.equal(sanitizeRoutingMode('unknown_mode'), 'priority_cascade');
  assert.equal(sanitizePreferProvider('apihiver'), 'apihiver');
  assert.equal(sanitizePreferProvider('duffel'), 'duffel');
  assert.equal(sanitizePreferProvider('priceline'), 'duffel');
  assert.equal(sanitizePreferProvider('invalid'), 'auto');

  const slots = parseEnvCredentialSlots({
    DUFFEL_ACCESS_TOKEN: 'duffel_placeholder_primary_alpha_1111',
    DUFFEL_ACCESS_TOKEN_2: 'duffel_placeholder_backup_beta_2222',
    APIHIVER_API_KEY: 'ahv_primary_secret_token_alpha_1111',
    APIHIVER_API_KEY_2: 'ahv_backup_secret_token_beta_2222',
    APIHIVER_API_KEYS: 'ahv_backup_secret_token_gamma_3333',
    BOOKING_RAPIDAPI_KEY: 'book_primary_secret_token_9999',
  });
  const duf1 = slots.find((s) => s.slotId === 'duffel_1')!;
  const duf2 = slots.find((s) => s.slotId === 'duffel_2')!;
  assert.equal(duf1.configured, true);
  assert.equal(duf1.maskedFingerprint, '••••_1111');
  assert.equal(duf2.configured, true);
  assert.equal(duf2.maskedFingerprint, '••••_2222');

  const api1 = slots.find((s) => s.slotId === 'apihiver_1')!;
  const api2 = slots.find((s) => s.slotId === 'apihiver_2')!;
  const api3 = slots.find((s) => s.slotId === 'apihiver_3')!;
  assert.equal(api1.configured, true);
  assert.equal(api1.maskedFingerprint, '••••_1111');
  assert.equal(api2.configured, true);
  assert.equal(api2.maskedFingerprint, '••••_2222');
  assert.equal(api3.configured, true);
  assert.equal(api3.maskedFingerprint, '••••_3333');

  const pub = toPublicSlotSnapshot(api1) as unknown as Record<string, unknown>;
  assert.equal('secret' in pub, false);
  assert.equal('cooldownUntilMs' in pub, false);

  // Priority cascade order
  const cascade = sortCandidateSlots(slots, 'apihiver', 'priority_cascade');
  assert.deepEqual(
    cascade.map((s) => s.slotId),
    ['apihiver_1', 'apihiver_2', 'apihiver_3'],
  );

  // Quota balanced prioritizes higher remaining quota
  api1.quotaRemaining = 15;
  api2.quotaRemaining = 480;
  api3.quotaRemaining = 210;
  const balanced = sortCandidateSlots(slots, 'apihiver', 'quota_balanced');
  assert.deepEqual(
    balanced.map((s) => s.slotId),
    ['apihiver_2', 'apihiver_3', 'apihiver_1'],
  );

  // Round robin shifts cleanly
  const rr1 = sortCandidateSlots(slots, 'apihiver', 'round_robin', 1);
  assert.equal(rr1[0].slotId, 'apihiver_2');

  // Simulated exhaustion skips exhausted primary and cascades to key #2
  api1.simulatedExhausted = true;
  api1.status = 'exhausted';
  const afterFailover = sortCandidateSlots(slots, 'apihiver', 'priority_cascade');
  assert.deepEqual(
    afterFailover.map((s) => s.slotId),
    ['apihiver_2', 'apihiver_3'],
  );
  assert.equal(deriveSlotDisplayStatus(api1, 'apihiver_2'), 'exhausted');
  assert.equal(deriveSlotDisplayStatus(api2, 'apihiver_2'), 'active');

  // Encoded preferences round-trip cleanly without secrets
  const encoded = encodeSlotPreferences([api1, api2]);
  assert.deepEqual(encoded, ['apihiver_1:1:on', 'apihiver_2:2:on']);
  const decoded = decodeSlotPreferences([...encoded, 'bad!entry:999:maybe']);
  assert.equal(decoded.length, 2);
  assert.equal(decoded[0].slotId, 'apihiver_1');
  assert.equal(decoded[0].priority, 1);
  assert.equal(decoded[0].enabled, true);
});

test('Travel Agent validation, approval gating, net flight pricing, and global settings work deterministically', () => {
  const invalidAgent = validateAgentSignupInput({
    agencyName: 'A',
    tradeLicenseNumber: '12',
    ownerName: '',
    phone: '123',
    businessAddress: 'BD',
    businessCity: '',
  });
  assert.equal(invalidAgent.valid, false);
  assert.equal(invalidAgent.errors.length, 6);

  const validAgent = validateAgentSignupInput({
    agencyName: 'Skyline Air Travels',
    tradeLicenseNumber: 'TRAD/DNCC/045821/2026',
    ownerName: 'Tariqul Islam',
    phone: '+8801711223344',
    businessAddress: 'House 12, Road 4, Banani',
    businessCity: 'Dhaka',
    atabNumber: 'ATAB-4412',
    iataCode: '42319820',
  });
  assert.equal(validAgent.valid, true);

  const pendingProfile: UserProfile = {
    uid: 'ag_1',
    email: 'agent@skyline.com',
    displayName: 'Skyline Air Travels',
    role: 'agent',
    agentStatus: 'pending',
    accountStatus: 'active',
    createdAt: 1,
    updatedAt: 1,
  };
  assert.equal(isApprovedAgent(pendingProfile), false);
  assert.equal(isPendingOrRejectedAgent(pendingProfile), true);
  assert.equal(canViewAgentFlightPrices(pendingProfile, 'agent'), false);

  const approvedProfile: UserProfile = {
    ...pendingProfile,
    agentStatus: 'approved',
    agentCommissionPercent: 8.5,
  };
  assert.equal(isApprovedAgent(approvedProfile), true);
  assert.equal(isPendingOrRejectedAgent(approvedProfile), false);
  assert.equal(canViewAgentFlightPrices(approvedProfile, 'agent'), true);
  assert.equal(canViewAgentFlightPrices(approvedProfile, 'agent', { enableAgentProgram: false }), false);
  assert.equal(canViewAgentFlightPrices(null, 'admin'), true);
  assert.equal(canViewAgentFlightPrices(null, 'customer'), false);

  // Base-only rule: discount applies strictly to base fare; tax is never discounted
  // Example: gross=500 (base=400, tax=100), 6% off base => 24 discount => 376 + 100 = 476 (NOT 470!)
  const defaultFare = calculateAgentFlightFare(500, 6, undefined, 400, 100);
  assert.equal(defaultFare.appliedPercent, 6);
  assert.equal(defaultFare.grossBaseUsd, 400);
  assert.equal(defaultFare.grossTaxUsd, 100);
  assert.equal(defaultFare.savingsUsd, 24);
  assert.equal(defaultFare.agentBaseUsd, 376);
  assert.equal(defaultFare.agentPriceUsd, 476);

  // Custom 8.5% on base=400 => 34 discount => 366 + 100 = 466 (NOT 457.5!)
  const customFare = calculateAgentFlightFare(500, 6, approvedProfile.agentCommissionPercent, 400, 100);
  assert.equal(customFare.appliedPercent, 8.5);
  assert.equal(customFare.savingsUsd, 34);
  assert.equal(customFare.agentBaseUsd, 366);
  assert.equal(customFare.agentPriceUsd, 466);

  // Legacy call omitting split defaults to 78% base / 22% tax (390 base, 110 tax)
  const fallbackSplitFare = calculateAgentFlightFare(500, 6);
  assert.equal(fallbackSplitFare.grossBaseUsd, 390);
  assert.equal(fallbackSplitFare.grossTaxUsd, 110);
  assert.equal(fallbackSplitFare.savingsUsd, 23.4);
  assert.equal(fallbackSplitFare.agentPriceUsd, 476.6);

  const sanitized = sanitizeGlobalSettingsPayload(
    { ...DEFAULT_BUSINESS_SETTINGS, enableAgentProgram: true, agentDiscountPercent: 7.5 },
    'admin_1',
  );
  assert.equal(sanitized.corePayload.enableAgentProgram, true);
  assert.equal(sanitized.corePayload.agentDiscountPercent, 7.5);
});

test('resolveEffectiveUserAccess permanently honors roleLockedByAdmin even with bootstrap email or stale admin doc', () => {
  // Unlocked bootstrap email still acts as admin
  const unlockedBootstrap = resolveEffectiveUserAccess({
    profile: { role: 'admin', accountStatus: 'active', agentStatus: 'none', roleLockedByAdmin: false },
    hasAdminDoc: true,
    isBootstrappedAdmin: true,
  });
  assert.equal(unlockedBootstrap.userRole, 'admin');
  assert.equal(unlockedBootstrap.isAdmin, true);

  // Admin changes bootstrap/admin user to staff + roleLockedByAdmin: true (even if admins/{uid} still exists)
  const lockedStaff = resolveEffectiveUserAccess({
    profile: { role: 'staff', accountStatus: 'active', agentStatus: 'none', roleLockedByAdmin: true },
    hasAdminDoc: true,
    isBootstrappedAdmin: true,
  });
  assert.equal(lockedStaff.userRole, 'staff');
  assert.equal(lockedStaff.isAdmin, false);
  assert.equal(lockedStaff.isManager, false);
  assert.equal(lockedStaff.isStaff, true);

  // Admin changes user to manager + locked
  const lockedManager = resolveEffectiveUserAccess({
    profile: { role: 'manager', accountStatus: 'active', agentStatus: 'none', roleLockedByAdmin: true },
    hasAdminDoc: true,
    isBootstrappedAdmin: true,
  });
  assert.equal(lockedManager.userRole, 'manager');
  assert.equal(lockedManager.isAdmin, false);
  assert.equal(lockedManager.isManager, true);
  assert.equal(lockedManager.isStaff, true);

  // Admin changes user to customer + locked -> never reverts back to admin
  const lockedCustomer = resolveEffectiveUserAccess({
    profile: { role: 'customer', accountStatus: 'active', agentStatus: 'none', roleLockedByAdmin: true },
    hasAdminDoc: true,
    isBootstrappedAdmin: true,
  });
  assert.equal(lockedCustomer.userRole, 'customer');
  assert.equal(lockedCustomer.isAdmin, false);
  assert.equal(lockedCustomer.isStaff, false);

  // Admin changes user to approved agent + locked
  const lockedAgent = resolveEffectiveUserAccess({
    profile: { role: 'agent', accountStatus: 'active', agentStatus: 'approved', roleLockedByAdmin: true },
    hasAdminDoc: false,
    isBootstrappedAdmin: true,
  });
  assert.equal(lockedAgent.userRole, 'agent');
  assert.equal(lockedAgent.isAdmin, false);
  assert.equal(lockedAgent.isAgent, true);
  assert.equal(lockedAgent.isApprovedAgent, true);

  // Suspended user loses all privileged access
  const suspendedAdmin = resolveEffectiveUserAccess({
    profile: { role: 'admin', accountStatus: 'suspended', agentStatus: 'none', roleLockedByAdmin: true },
    hasAdminDoc: true,
    isBootstrappedAdmin: true,
  });
  assert.equal(suspendedAdmin.userRole, 'customer');
  assert.equal(suspendedAdmin.isAdmin, false);
  assert.equal(suspendedAdmin.isSuspended, true);
});

test('per-account booking & wallet isolation strictly prevents cross-account and guest leakage', async () => {
  const {
    loadLocalBookingsForUser,
    mergeRemoteAndLocalBookings,
    upsertLocalBooking,
  } = await import('./localBookings.ts');

  const bookingA: Booking = {
    id: 'bk_acc_a_1',
    bookingRef: 'INVWE000101',
    userId: 'uid_alpha_111',
    customerName: 'Alpha Traveler',
    customerEmail: 'beta@example.com', // intentionally matches Account B's email as passenger contact!
    bookingType: 'flight',
    title: 'DAC → DXB Emirates',
    destination: 'DXB',
    checkInDate: '2026-06-15',
    travelersCount: 1,
    baseAmount: 500,
    markupAmount: 25,
    taxAmount: 45,
    totalAmount: 570,
    currency: 'USD',
    provider: 'MTI GDS',
    status: 'confirmed',
    paymentStatus: 'paid',
    paymentMethod: 'bKash',
    createdAt: '2026-06-01T10:00:00.000Z',
    updatedAt: '2026-06-01T10:05:00.000Z',
  };

  const bookingB: Booking = {
    ...bookingA,
    id: 'bk_acc_b_2',
    bookingRef: 'INVWE000202',
    userId: 'uid_beta_222',
    customerName: 'Beta Account Holder',
    customerEmail: 'beta@example.com',
    title: 'DAC → SIN Singapore Airlines',
    destination: 'SIN',
  };

  const guestBooking: Booking = {
    ...bookingA,
    id: 'bk_local_guest_3',
    bookingRef: 'INVWE000303',
    userId: 'guest',
    customerName: 'Guest Session',
    customerEmail: 'beta@example.com',
  };

  assert.equal(isSyntheticGuestOrDeskUserId('guest'), true);
  assert.equal(isSyntheticGuestOrDeskUserId('admin_manual'), true);
  assert.equal(isSyntheticGuestOrDeskUserId('uid_alpha_111'), false);

  assert.equal(doesBookingBelongToAccount(bookingA, 'uid_alpha_111'), true);
  assert.equal(doesBookingBelongToAccount(bookingA, 'uid_beta_222'), false);
  assert.equal(doesBookingBelongToAccount(guestBooking, 'uid_alpha_111'), false);
  assert.equal(doesBookingBelongToAccount(bookingA, ''), false);
  assert.equal(doesBookingBelongToAccount(bookingA, null), false);

  // Filtering strict per-UID
  const allCombined = [bookingA, bookingB, guestBooking];
  assert.deepEqual(
    filterBookingsForAccount(allCombined, 'uid_alpha_111').map((b) => b.id),
    ['bk_acc_a_1'],
  );
  assert.deepEqual(
    filterBookingsForAccount(allCombined, 'uid_beta_222').map((b) => b.id),
    ['bk_acc_b_2'],
  );
  assert.deepEqual(filterBookingsForAccount(allCombined, ''), []);
  assert.deepEqual(filterBookingsForAccount(allCombined, 'guest'), []);

  // Scoped localStorage + mergeRemoteAndLocalBookings
  const store = new Map<string, string>();
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
  };
  try {
    upsertLocalBooking(bookingA);
    upsertLocalBooking(bookingB);
    upsertLocalBooking(guestBooking);

    assert.deepEqual(
      loadLocalBookingsForUser('uid_alpha_111').map((b) => b.bookingRef),
      ['INVWE000101'],
    );
    assert.deepEqual(
      loadLocalBookingsForUser('uid_beta_222').map((b) => b.bookingRef),
      ['INVWE000202'],
    );
    assert.deepEqual(loadLocalBookingsForUser(null), []);

    // Scoped merge drops foreign UID items from both remote and local arrays
    const mergedForBeta = mergeRemoteAndLocalBookings(
      [bookingA, bookingB],
      [bookingA, guestBooking],
      { accountUid: 'uid_beta_222' },
    );
    assert.deepEqual(
      mergedForBeta.map((b) => b.bookingRef),
      ['INVWE000202'],
    );
    assert.deepEqual(
      mergeRemoteAndLocalBookings([bookingA], [bookingB], { accountUid: null }),
      [],
    );
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }

  // Wallet transaction isolation
  const walletTxs: WalletTransaction[] = [
    {
      id: 'wtx_a',
      userId: 'uid_alpha_111',
      userEmail: 'alpha@example.com',
      type: 'deposit',
      status: 'completed',
      amount: 200,
      currency: 'USD',
      balanceBefore: 0,
      balanceAfter: 200,
      createdAt: '2026-06-01T10:00:00.000Z',
      updatedAt: '2026-06-01T10:00:00.000Z',
    },
    {
      id: 'wtx_b',
      userId: 'uid_beta_222',
      userEmail: 'beta@example.com',
      type: 'booking_payment',
      status: 'completed',
      amount: 120,
      currency: 'USD',
      balanceBefore: 300,
      balanceAfter: 180,
      createdAt: '2026-06-02T10:00:00.000Z',
      updatedAt: '2026-06-02T10:00:00.000Z',
    },
  ];
  assert.deepEqual(
    filterWalletTransactionsForAccount(walletTxs, 'uid_alpha_111').map((t) => t.id),
    ['wtx_a'],
  );
  assert.deepEqual(filterWalletTransactionsForAccount(walletTxs, undefined), []);
});

test('resolveAccountAttribution identifies owning registered account, partner agency, role, and fallback safely', () => {
  const usersByUid = new Map<string, import('./types.ts').UserProfile>([
    [
      'uid_agent_999123456789',
      {
        uid: 'uid_agent_999123456789',
        email: 'skyline.agent@example.com',
        displayName: 'Tariqul Hasan',
        role: 'agent',
        accountStatus: 'active',
        agentStatus: 'approved',
        agencyName: 'Skyline Travels BD',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
  ]);

  const agentOwner = resolveAccountAttribution(
    'uid_agent_999123456789',
    usersByUid,
    'Passenger Rahim',
    'passenger@example.com',
  );
  assert.equal(agentOwner.accountUid, 'uid_agent_999123456789');
  assert.equal(agentOwner.shortAccountUid, 'uid_ag…6789');
  assert.equal(agentOwner.accountName, 'Tariqul Hasan');
  assert.equal(agentOwner.accountEmail, 'skyline.agent@example.com');
  assert.equal(agentOwner.accountRole, 'agent');
  assert.equal(agentOwner.roleLabel, 'Partner Agent');
  assert.equal(agentOwner.agencyName, 'Skyline Travels BD');
  assert.equal(agentOwner.isRegisteredAccount, true);

  const guestOwner = resolveAccountAttribution('guest', usersByUid, 'Walk-in Guest', 'walkin@example.com');
  assert.equal(guestOwner.accountRole, 'guest');
  assert.equal(guestOwner.roleLabel, 'Guest / Desk');
  assert.equal(guestOwner.accountName, 'Walk-in Guest');
  assert.equal(guestOwner.isDeskCreated, true);
  assert.equal(guestOwner.isRegisteredAccount, false);
});

test('payment verification rules enforce MFS Merchant Prompt coming-soon block, required slips, and RBAC separation', () => {
  // All 5 MFS gateways block Merchant Prompt and require slip under Enter Paid TrxID
  for (const mfs of ['bkash', 'nagad', 'rocket', 'upay', 'tap'] as const) {
    assert.equal(isMfsPaymentMethodId(mfs), true);
    assert.equal(isMerchantPromptBlocked(mfs, 'prompt'), true);
    assert.equal(isMerchantPromptBlocked(mfs, 'trxid'), false);
    assert.equal(requiresPaymentSlipForMethod(mfs, 'trxid'), true);
    assert.equal(requiresPaymentSlipForMethod(mfs, 'prompt'), false);
  }

  // Non-MFS methods
  assert.equal(isMfsPaymentMethodId('npsb'), false);
  assert.equal(isMerchantPromptBlocked('npsb', 'prompt'), false);
  assert.equal(requiresPaymentSlipForMethod('npsb', 'trxid'), true);
  assert.equal(requiresPaymentSlipForMethod('netbanking', 'trxid'), true);
  assert.equal(requiresPaymentSlipForMethod('emi', 'trxid'), true);
  assert.equal(requiresPaymentSlipForMethod('card', 'trxid'), false);
  assert.equal(requiresPaymentSlipForMethod('wallet', 'trxid'), false);
  assert.equal(isInstantWalletMethod('wallet'), true);
  assert.equal(isInstantWalletMethod('bkash'), false);

  // RBAC: Staff Desk can verify booking payments, but ONLY Admin & Manager can confirm Advance Deposits
  assert.equal(canDeskConfirmBookingPayment('admin'), true);
  assert.equal(canDeskConfirmBookingPayment('manager'), true);
  assert.equal(canDeskConfirmBookingPayment('staff'), true);
  assert.equal(canDeskConfirmBookingPayment('agent'), false);
  assert.equal(canDeskConfirmBookingPayment('customer'), false);

  assert.equal(canDeskConfirmDeposit('admin'), true);
  assert.equal(canDeskConfirmDeposit('manager'), true);
  assert.equal(canDeskConfirmDeposit('staff'), false);
  assert.equal(canDeskConfirmDeposit('agent'), false);
  assert.equal(canDeskConfirmDeposit('customer'), false);

  // Payment slip validation & sanitization
  const validPngUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  assert.equal(
    validatePaymentSlipFileInput({ mimeType: 'image/png', sizeBytes: 1024, dataUrl: validPngUrl }).ok,
    true,
  );
  assert.equal(
    validatePaymentSlipFileInput({
      mimeType: 'application/pdf',
      sizeBytes: 250_000,
      dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK',
    }).ok,
    true,
  );
  assert.equal(
    validatePaymentSlipFileInput({
      mimeType: 'image/svg+xml',
      sizeBytes: 400,
      dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
    }).ok,
    false,
  );
  assert.equal(
    validatePaymentSlipFileInput({
      mimeType: 'application/pdf',
      sizeBytes: 700_000,
      dataUrl: 'data:application/pdf;base64,JVBERi0xLjQK',
    }).ok,
    false,
  );
  assert.equal(sanitizePaymentSlipDataUrl(validPngUrl), validPngUrl);
  assert.equal(sanitizePaymentSlipDataUrl('javascript:alert(1)'), '');
  assert.equal(sanitizePaymentSlipDataUrl('data:image/svg+xml;base64,PHN2Zz4='), '');

  // Booking verification status metadata
  const processingMeta = getPaymentVerificationStatusMeta({
    paymentStatus: 'unpaid',
    paymentVerificationStatus: 'processing',
    paymentTrxId: 'BKS991122',
  });
  assert.equal(processingMeta.isProcessing, true);
  assert.equal(processingMeta.isConfirmed, false);
  assert.equal(processingMeta.label, 'PROCESSING REVIEW');

  const rejectedMeta = getPaymentVerificationStatusMeta({
    paymentStatus: 'unpaid',
    paymentVerificationStatus: 'rejected',
  });
  assert.equal(rejectedMeta.isRejected, true);
  assert.equal(rejectedMeta.label, 'PROOF REJECTED');

  const confirmedMeta = getPaymentVerificationStatusMeta({
    paymentStatus: 'paid',
    paymentVerificationStatus: 'confirmed',
  });
  assert.equal(confirmedMeta.isConfirmed, true);
  assert.equal(confirmedMeta.label, 'PAYMENT CONFIRMED');
});

test('per-passenger sequential ticket generation, carrier prefixing, normalization, and masking under a shared PNR', () => {
  // Carrier IATA accounting prefix resolution
  assert.equal(resolveCarrierTicketPrefix('EK'), '176');
  assert.equal(resolveCarrierTicketPrefix('QR 641'), '157');
  assert.equal(resolveCarrierTicketPrefix('Biman Bangladesh Airlines'), '997');
  assert.equal(resolveCarrierTicketPrefix('US-Bangla Airlines'), '779');
  assert.equal(resolveCarrierTicketPrefix(''), '176');

  // Zero-padded tail increment and alphanumeric fallback
  assert.equal(incrementTicketNumber('176-0000000099', 1), '176-0000000100');
  assert.equal(incrementTicketNumber('157-2489103452', 2), '157-2489103454');
  assert.equal(incrementTicketNumber('PNR-ABC', 1), 'PNR-ABC-2');

  // Sequential generator preserves explicit seed and generates carrier-prefixed tickets otherwise
  const seeded = generateSequentialPassengerTickets(3, { seedTicket: '176-2489103452' });
  assert.deepEqual(seeded, ['176-2489103452', '176-2489103453', '176-2489103454']);

  const autoQatar = generateSequentialPassengerTickets(3, { airlineHint: 'Qatar Airways (QR)' });
  assert.equal(autoQatar.length, 3);
  assert.ok(autoQatar.every((t) => t.startsWith('157-')));
  assert.equal(new Set(autoQatar).size, 3);

  // Deduplication and combined comma-separated formatting
  const combined = formatCombinedPassengerTickets([
    { title: 'MR.', paxType: 'ADULT', firstName: 'Tariq', lastName: 'Hasan', ticketNumber: '176-2489103452' },
    { title: 'MRS.', paxType: 'ADULT', firstName: 'Nadia', lastName: 'Hasan', ticketNumber: '176-2489103453' },
    { title: 'MSTR.', paxType: 'CHILD', firstName: 'Ayan', lastName: 'Hasan', ticketNumber: '176-2489103452' },
  ]);
  assert.equal(combined, '176-2489103452, 176-2489103453');

  // Customer create sanitization strips client-spoofed passenger ticketNumbers
  const stripped = sanitizeBookingPassengers(
    [
      {
        title: 'MR.',
        paxType: 'ADULT',
        firstName: 'Tariq',
        lastName: 'Hasan',
        ticketNumber: '176-SPOOFED-99',
      },
    ],
    { stripTicketNumbers: true },
  );
  assert.equal(stripped[0]?.ticketNumber, undefined);

  // Normalized passenger rows backfill missing travelers from comma-separated booking.ticketNumber
  const normalizedRows = buildNormalizedPassengerTicketRows({
    travelersCount: 3,
    customerName: 'Tariq Hasan',
    ticketNumber: '176-2489103452, 176-2489103453, 176-2489103454',
    passengers: [
      { title: 'MR.', paxType: 'ADULT', firstName: 'Tariq', lastName: 'Hasan' },
      { title: 'MRS.', paxType: 'ADULT', firstName: 'Nadia', lastName: 'Hasan' },
    ],
  });
  assert.equal(normalizedRows.length, 3);
  assert.equal(normalizedRows[0].ticketNumber, '176-2489103452');
  assert.equal(normalizedRows[1].ticketNumber, '176-2489103453');
  assert.equal(normalizedRows[2].firstName, 'Traveler');
  assert.equal(normalizedRows[2].ticketNumber, '176-2489103454');

  // Readiness & display when tickets live inside passengers[] while combined field is empty
  const multiPaxBooking: Booking = {
    id: 'bk_multipax_1',
    bookingRef: 'INVWE88112233',
    userId: 'uid_cust_1',
    customerName: 'Tariq Hasan',
    customerEmail: 'tariq@example.com',
    bookingType: 'flight',
    title: 'DAC -> DXB (Emirates)',
    subtitle: 'EK 583 · Economy · 3 Travelers',
    origin: 'DAC',
    destination: 'DXB',
    checkInDate: '2026-12-28',
    travelersCount: 3,
    passengers: [
      { title: 'MR.', paxType: 'ADULT', firstName: 'Tariq', lastName: 'Hasan', ticketNumber: '176-2489103452' },
      { title: 'MRS.', paxType: 'ADULT', firstName: 'Nadia', lastName: 'Hasan', ticketNumber: '176-2489103453' },
      { title: 'MSTR.', paxType: 'CHILD', firstName: 'Ayan', lastName: 'Hasan', ticketNumber: '176-2489103454' },
    ],
    reservationPnr: 'MTI7KQ9',
    airlinePnr: 'EK9X4L',
    ticketDeliveryStatus: 'pending',
    baseAmount: 1200,
    markupAmount: 60,
    taxAmount: 50,
    totalAmount: 1310,
    currency: 'USD',
    provider: 'Emirates',
    status: 'pending',
    paymentStatus: 'unpaid',
    createdAt: '2026-12-17T00:00:00.000Z',
    updatedAt: '2026-12-17T00:00:00.000Z',
  };

  assert.equal(isCustomerTicketReady(multiPaxBooking), false);
  assert.equal(resolvePassengerTicketNumber(multiPaxBooking, 0), 'Pending Desk Issuance');
  assert.equal(resolvePassengerTicketNumber(multiPaxBooking, 1, { forceShowUnmasked: true }), '176-2489103453');
  assert.equal(getCustomerTicketDisplay(multiPaxBooking).ticketNumber, 'Pending Desk Issuance');

  const deliveredBooking: Booking = {
    ...multiPaxBooking,
    status: 'confirmed',
    paymentStatus: 'paid',
    ticketDeliveryStatus: 'delivered',
  };
  assert.equal(isCustomerTicketReady(deliveredBooking), true);
  assert.equal(
    getCustomerTicketDisplay(deliveredBooking).ticketNumber,
    '176-2489103452, 176-2489103453, 176-2489103454',
  );
  assert.equal(resolvePassengerTicketNumber(deliveredBooking, 0), '176-2489103452');
  assert.equal(resolvePassengerTicketNumber(deliveredBooking, 1), '176-2489103453');
  assert.equal(resolvePassengerTicketNumber(deliveredBooking, 2), '176-2489103454');
});

test('buildETicketViewModel renders distinct per-passenger ticket numbers under shared PNR and masks pending tickets', () => {
  const baseMultiBooking: Booking = {
    id: 'bk_etkt_multi',
    bookingRef: 'INVWE90901122',
    userId: 'uid_traveler_multi',
    customerName: 'MR. Tariq Hasan',
    customerEmail: 'tariq@example.com',
    bookingType: 'flight',
    title: 'DAC -> DXB (Emirates)',
    subtitle: 'EK 583 · Economy · 3 Travelers',
    origin: 'DAC',
    destination: 'DXB',
    checkInDate: '2026-12-29',
    travelersCount: 3,
    passengers: [
      { title: 'MR.', paxType: 'ADULT', firstName: 'Tariq', lastName: 'Hasan', ticketNumber: '176-2489103452' },
      { title: 'MISS', paxType: 'CHILD', firstName: 'Zara', lastName: 'Hasan', ticketNumber: '176-2489103453' },
      { title: 'MSTR.', paxType: 'INFANT', firstName: 'Rayan', lastName: 'Hasan', ticketNumber: '176-2489103454' },
    ],
    reservationPnr: 'MTI7KQ9',
    airlinePnr: 'EK9X4L',
    ticketNumber: '176-2489103452, 176-2489103453, 176-2489103454',
    ticketDeliveryStatus: 'pending',
    baseAmount: 1000,
    markupAmount: 60,
    taxAmount: 50,
    totalAmount: 1110,
    currency: 'USD',
    provider: 'Emirates',
    status: 'pending',
    paymentStatus: 'unpaid',
    createdAt: '2026-12-17T00:00:00.000Z',
    updatedAt: '2026-12-17T00:00:00.000Z',
  };

  // Pending / unpaid masks PNR and every passenger's ticket number
  const pendingVm = buildETicketViewModel(baseMultiBooking, DEFAULT_BUSINESS_SETTINGS, { withPrice: true });
  assert.equal(pendingVm.isReleased, false);
  assert.equal(pendingVm.passengers.length, 3);
  assert.ok(pendingVm.passengers.every((p) => p.ticketNumber === 'Pending issuance'));

  // Delivered booking exposes shared PNR + 3 unique per-passenger ticket numbers both with and without price
  const readyBooking: Booking = {
    ...baseMultiBooking,
    status: 'confirmed',
    paymentStatus: 'paid',
    ticketDeliveryStatus: 'delivered',
  };

  const vmWithPrice = buildETicketViewModel(readyBooking, DEFAULT_BUSINESS_SETTINGS, { withPrice: true });
  assert.equal(vmWithPrice.isReleased, true);
  assert.ok(vmWithPrice.fareSummary !== null);
  assert.equal(vmWithPrice.passengers.length, 3);
  assert.deepEqual(
    vmWithPrice.passengers.map((p) => `${p.name} [${p.paxType}] => ${p.ticketNumber}`),
    [
      'MR. TARIQ HASAN [ADULT] => 176-2489103452',
      'MISS ZARA HASAN [CHILD] => 176-2489103453',
      'MSTR. RAYAN HASAN [INFANT] => 176-2489103454',
    ],
  );

  const vmNoPrice = buildETicketViewModel(readyBooking, DEFAULT_BUSINESS_SETTINGS, { withPrice: false });
  assert.equal(vmNoPrice.fareSummary, null);
  assert.deepEqual(
    vmNoPrice.passengers.map((p) => p.ticketNumber),
    ['176-2489103452', '176-2489103453', '176-2489103454'],
  );
});

test('applyMealPlanToRoom switches cleanly between RO, BB, and HB without rounding drift', () => {
  const baseRo = {
    id: 'rm_test_1',
    name: 'Super Deluxe Twin with Balcony',
    bedConfig: '2 Twin Beds',
    maxGuests: 3,
    roomsLeft: 5,
    rackRate: 240,
    discountedRate: 180,
    taxesAndFees: 21,
    discountPercent: 25,
    refundable: true,
    breakfastIncluded: false,
    mealPlanCode: 'RO' as const,
    mealPlanLabel: 'Room Only (RO)',
    breakfastUpgradePerNight: 22,
    halfBoardUpgradePerNight: 50,
    amenities: ['Wi-Fi'],
  };

  const withBb = applyMealPlanToRoom(baseRo, 'BB');
  assert.equal(withBb.mealPlanCode, 'BB');
  assert.equal(withBb.breakfastIncluded, true);
  assert.equal(withBb.discountedRate, 202);

  const withHb = applyMealPlanToRoom(withBb, 'HB');
  assert.equal(withHb.mealPlanCode, 'HB');
  assert.equal(withHb.breakfastIncluded, true);
  assert.equal(withHb.discountedRate, 230);

  const backToRo = applyMealPlanToRoom(withHb, 'RO');
  assert.equal(backToRo.mealPlanCode, 'RO');
  assert.equal(backToRo.breakfastIncluded, false);
  assert.equal(backToRo.discountedRate, 180);
});

test('normalizeBookingHotels, buildFallbackHotels, and mergeLiveHotelDetails support multi-room searches cleanly', () => {
  const rawBookingPayload = {
    data: {
      hotels: [
        {
          hotel_id: 987654,
          property: {
            id: 987654,
            name: 'Guangzhou Riverside Grand',
            propertyClass: 5,
            reviewScore: 9.2,
            reviewCount: 412,
            reviewScoreWord: 'Superb',
            wishlistName: 'Guangzhou',
            countryCode: 'CN',
            photoUrls: [
              'https://example.com/photo1.jpg',
              'https://example.com/photo2.jpg',
            ],
            checkin: { fromTime: '14:00' },
            checkout: { untilTime: '12:00' },
            priceBreakdown: {
              grossPrice: { value: 1170, currency: 'USD' },
              strikethroughPrice: { value: 1500, currency: 'USD' },
            },
          },
          is_free_cancellable: true,
          hotel_include_breakfast: true,
          distance_to_cc: 1.4,
        },
      ],
    },
  };

  // 1170 total across 3 nights and 2 rooms = 195 per room per night
  const live = normalizeBookingHotels(rawBookingPayload, {
    city: 'Guangzhou',
    nights: 3,
    rooms: 2,
  });
  assert.equal(live.length, 1);
  assert.equal(live[0].pricePerNight, 195);
  assert.equal(live[0].rackRatePerNight, 250);
  assert.equal(live[0].totalBasePrice, 1170);
  assert.equal(live[0].requestedRooms, 2);
  assert.equal(live[0].checkInTime, '02:00 PM');
  assert.equal(live[0].checkOutTime, '12:00 PM');
  assert.equal(live[0].rooms?.length, 4);
  assert.ok((live[0].galleryImages?.length || 0) >= 2);

  const enriched = mergeLiveHotelDetails(
    live[0],
    {
      data: {
        address: '88 Pearl River West Road',
        city: 'Guangzhou',
        facilities_block: [{ name: 'Rooftop Pool' }, { name: 'High-Speed Wi-Fi' }],
        hotel_important_information: 'Passport required at reception desk.',
      },
    },
    {
      data: [
        { url_max: 'https://example.com/photo3.jpg' },
        { url_max: 'https://example.com/photo1.jpg' },
      ],
    },
  );
  assert.equal(enriched.address, '88 Pearl River West Road, Guangzhou');
  assert.ok(enriched.amenities.includes('Rooftop Pool'));
  assert.equal(enriched.galleryImages?.filter((u) => u === 'https://example.com/photo1.jpg').length, 1);

  const fallbackCox = buildFallbackHotels({
    city: "Cox's Bazar",
    checkInDate: '2026-12-21',
    checkOutDate: '2026-12-24',
    rooms: 2,
    adults: 4,
  });
  assert.ok(fallbackCox.length >= 4);
  assert.equal(fallbackCox[0].nights, 3);
  assert.equal(fallbackCox[0].requestedRooms, 2);
  assert.equal(
    fallbackCox[0].totalBasePrice,
    Math.round(fallbackCox[0].pricePerNight * 3 * 2),
  );
});

test('buildHotelItineraryMeta compacts safely under 2350 bytes and parses multi-room breakdown', () => {
  const longRooms = Array.from({ length: 5 }, (_, idx) => ({
    room: {
      id: `rm_${idx}`,
      name: `Super Deluxe Twin Suite Category Number ${idx + 1} with Extended Balcony`,
      bedConfig: '2 King Beds + Lounge Seating Area + Workstation',
      maxGuests: 3,
      roomsLeft: 4,
      rackRate: 260,
      discountedRate: 195 + idx * 15,
      taxesAndFees: 22,
      discountPercent: 25,
      refundable: true,
      breakfastIncluded: true,
      mealPlanCode: (idx % 2 === 0 ? 'BB' : 'HB') as 'BB' | 'HB',
      mealPlanLabel: idx % 2 === 0 ? 'Breakfast Included (BB)' : 'Half Board — Breakfast & Dinner (HB)',
      amenities: ['Wi-Fi', 'Breakfast'],
    },
    qty: 1,
  }));

  const json = buildHotelItineraryMeta({
    hotel: {
      id: 'htl_test_long',
      name: 'Guangzhou Marina Grand Resort & International Convention Tower',
      city: 'Guangzhou',
      address: 'Marina Promenade 14, Zhujiang New Town Tianhe District Central Avenue Corridor',
      starRating: 5,
      nights: 3,
      roomType: 'Super Deluxe Twin with Balcony',
      freeCancellation: true,
      breakfastIncluded: true,
      pricePerNight: 195,
      totalBasePrice: 1170,
      checkInTime: '02:00 PM',
      checkOutTime: '11:00 AM',
      propertyPhone: '+86 20-8396-8800',
    },
    selectedRooms: longRooms,
    checkInDate: '2026-12-21',
    checkOutDate: '2026-12-24',
    baseAmountUsd: 1125,
    markupAmountUsd: 67.5,
    taxAmountUsd: 56.25,
    couponCode: 'INVWE19097741',
  });

  assert.ok(json.length <= 2350, `Expected <= 2350 bytes, got ${json.length}`);
  const parsed = parseHotelItineraryMeta(json);
  assert.ok(parsed);
  assert.equal(parsed.roomsCount, 5);
  assert.equal(parsed.nights, 3);
  assert.equal(parsed.city, 'Guangzhou');
  assert.ok(Array.isArray(parsed.rb) && parsed.rb.length >= 3);
});

test('buildHotelVoucherViewModel and renderHotelVoucherPdfDocument build a complete 3-page A4 voucher', () => {
  const roomsHotel = buildFallbackHotels({
    city: 'Guangzhou',
    checkInDate: '2026-12-21',
    checkOutDate: '2026-12-24',
    rooms: 2,
    adults: 3,
  })[0];
  const primaryRoom = roomsHotel.rooms?.[0];
  assert.ok(primaryRoom);
  const selectedRooms = [
    { room: applyMealPlanToRoom(primaryRoom, 'BB'), qty: 2 },
  ];
  const metaJson = buildHotelItineraryMeta({
    hotel: roomsHotel,
    selectedRooms,
    checkInDate: '2026-12-21',
    checkOutDate: '2026-12-24',
    baseAmountUsd: 585,
    markupAmountUsd: 35.1,
    taxAmountUsd: 29.25,
    couponCode: 'INVWE19097741',
  });

  const paidPendingDeskBooking: Booking = {
    id: 'bk_hotel_voucher_1',
    bookingRef: 'INVWE19097741',
    userId: 'uid_guest_1',
    customerName: 'MR. Golam Rabbi',
    customerEmail: 'golamrabbi@example.com',
    customerPhone: '+8801980276132',
    bookingType: 'hotel',
    title: 'Guangzhou Marina Grand Resort, GUANGZHOU',
    subtitle: '3 Nights · 2x Super Deluxe Twin with Balcony (BB)',
    origin: '',
    destination: 'Guangzhou',
    checkInDate: '2026-12-21',
    checkOutDate: '2026-12-24',
    travelersCount: 2,
    passengers: [
      { title: 'MR.', paxType: 'ADULT', firstName: 'Golam', lastName: 'Rabbi' },
      { title: 'MS.', paxType: 'ADULT', firstName: 'Sanjida', lastName: 'Akter' },
    ],
    baseAmount: 585,
    markupAmount: 35.1,
    taxAmount: 29.25,
    totalAmount: 653.21,
    currency: 'USD',
    provider: 'MTI Hotel Inventory',
    status: 'confirmed',
    paymentStatus: 'paid',
    paymentMethod: 'Nagad (Wallet +8801980276132 | Merchant Prompt)',
    itineraryMeta: metaJson,
    createdAt: '2026-12-14T10:00:00.000Z',
    updatedAt: '2026-12-14T10:00:00.000Z',
  };

  // Before desk assigns confirmation ID, voucher stays masked cleanly
  const vmMasked = buildHotelVoucherViewModel(paidPendingDeskBooking, DEFAULT_BUSINESS_SETTINGS, {
    withPrice: true,
    displayCurrency: 'BDT',
    exchangeRateBdt: 120,
  });
  assert.equal(vmMasked.isConfirmedVoucher, true);
  assert.equal(vmMasked.hotelConfirmationDisplay, 'Pending property confirmation.');
  assert.equal(vmMasked.pnrDisplay, 'Pending property confirmation.');
  assert.equal(vmMasked.roomRows.length, 2);
  assert.equal(vmMasked.roomRows[0].roomLabel, 'Room 1');
  assert.equal(vmMasked.roomRows[1].roomLabel, 'Room 2');
  assert.ok(vmMasked.fareSummary?.grandTotalDisplayText.startsWith('BDT '));
  assert.ok(vmMasked.fareSummary?.equivalentUsdText.startsWith('$'));

  // After MTI Desk delivers Hotel Confirmation ID + No-price agent copy
  const releasedBooking: Booking = {
    ...paidPendingDeskBooking,
    reservationPnr: 'HTL-GZ99201',
    ticketDeliveryStatus: 'delivered',
  };
  const vmNoPrice = buildHotelVoucherViewModel(releasedBooking, DEFAULT_BUSINESS_SETTINGS, {
    withPrice: false,
    displayCurrency: 'BDT',
    exchangeRateBdt: 120,
  });
  assert.equal(vmNoPrice.hotelConfirmationDisplay, 'HTL-GZ99201');
  assert.equal(vmNoPrice.fareSummary, null);

  // Actual 3-page jsPDF vector document check (zero DOM dependency)
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const renderedVm = renderHotelVoucherPdfDocument(doc, releasedBooking, DEFAULT_BUSINESS_SETTINGS, {
    withPrice: true,
    displayCurrency: 'BDT',
    exchangeRateBdt: 120,
  });
  assert.equal(doc.getNumberOfPages(), 3);
  assert.equal(renderedVm.couponHeadline, 'Use your Hotel booking ID as E-Coupon before payment.');
});

test('computeArrivalDayOffset and formatOfferExpiryLabel handle overnight and expiry timestamps cleanly', () => {
  assert.equal(computeArrivalDayOffset('2026-12-20T08:00:00', '2026-12-20T14:30:00'), 0);
  assert.equal(computeArrivalDayOffset('2026-12-20T23:10:00', '2026-12-21T06:15:00'), 1);
  assert.equal(computeArrivalDayOffset('2026-12-20T22:00:00', '2026-12-22T05:00:00'), 2);
  assert.equal(computeArrivalDayOffset('', '2026-12-21T06:15:00'), 0);

  const nowMs = Date.parse('2026-12-20T10:00:00Z');
  assert.equal(formatOfferExpiryLabel('2026-12-20T10:25:00Z', nowMs), 'Expires in 25m');
  assert.equal(formatOfferExpiryLabel('2026-12-20T12:15:00Z', nowMs), 'Expires in 2h 15m');
  assert.equal(formatOfferExpiryLabel('2026-12-22T10:00:00Z', nowMs), 'Expires in 2d');
  assert.equal(formatOfferExpiryLabel('2026-12-20T09:59:00Z', nowMs), 'Offer expired');
  assert.equal(formatOfferExpiryLabel('not-a-date', nowMs), null);
});

test('normalizeDuffelOffers preserves structured rules, operating carrier, amenities, technical stops, and safe HTTPS conditions URL', () => {
  const payload = {
    data: {
      id: 'orq_test_rules_1',
      live_mode: true,
      offers: [
        {
          id: 'off_flex_1',
          live_mode: true,
          expires_at: '2026-12-25T12:00:00Z',
          total_amount: '580.00',
          base_amount: '440.00',
          tax_amount: '140.00',
          total_currency: 'USD',
          total_emissions_kg: '412',
          owner: {
            name: 'British Airways',
            iata_code: 'BA',
            logo_symbol_url: 'https://assets.duffel.com/img/airlines/for-light-background/full-color-logo/BA.svg',
            conditions_of_carriage_url: 'https://www.britishairways.com/conditions',
          },
          conditions: {
            refund_before_departure: { allowed: true, penalty_amount: '0.00', penalty_currency: 'USD' },
            change_before_departure: { allowed: true, penalty_amount: '0.00', penalty_currency: 'USD' },
          },
          slices: [
            {
              duration: 'PT10H20M',
              fare_brand_name: 'Flex Plus',
              segments: [
                {
                  marketing_carrier: { name: 'British Airways', iata_code: 'BA' },
                  marketing_carrier_flight_number: '117',
                  operating_carrier: { name: 'American Airlines', iata_code: 'AA' },
                  operating_carrier_flight_number: '101',
                  origin: { iata_code: 'LHR', city_name: 'London', name: 'Heathrow Airport' },
                  destination: { iata_code: 'JFK', city_name: 'New York', name: 'John F. Kennedy Intl' },
                  origin_terminal: '5',
                  destination_terminal: '8',
                  departing_at: '2026-12-20T22:15:00',
                  arriving_at: '2026-12-21T08:35:00',
                  duration: 'PT10H20M',
                  aircraft: { name: 'Boeing 777-300ER' },
                  stops: [
                    {
                      airport: { iata_code: 'SNN', city_name: 'Shannon', name: 'Shannon Airport' },
                      arriving_at: '2026-12-21T00:10:00',
                      departing_at: '2026-12-21T01:05:00',
                      duration: 'PT55M',
                    },
                  ],
                  passengers: [
                    {
                      fare_basis_code: 'YFLX1',
                      cabin_class_marketing_name: 'World Traveller',
                      baggages: [
                        { type: 'checked', quantity: 2 },
                        { type: 'carry_on', quantity: 1 },
                      ],
                      cabin: {
                        amenities: {
                          wifi: { available: true, cost: 'paid' },
                          power: { available: true },
                          seat: { pitch: '32', legroom: '32 in' },
                        },
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          id: 'off_basic_1',
          live_mode: true,
          expires_at: '2026-12-25T12:00:00Z',
          total_amount: '410.00',
          base_amount: '300.00',
          tax_amount: '110.00',
          total_currency: 'USD',
          total_emissions_kg: '412',
          owner: {
            name: 'British Airways',
            iata_code: 'BA',
            conditions_of_carriage_url: 'javascript:alert(1)',
          },
          conditions: {
            refund_before_departure: { allowed: false },
            change_before_departure: { allowed: true, penalty_amount: '75.50', penalty_currency: 'USD' },
          },
          slices: [
            {
              duration: 'PT10H20M',
              fare_brand_name: 'Basic',
              segments: [
                {
                  marketing_carrier: { name: 'British Airways', iata_code: 'BA' },
                  marketing_carrier_flight_number: '117',
                  operating_carrier: { name: 'American Airlines', iata_code: 'AA' },
                  operating_carrier_flight_number: '101',
                  origin: { iata_code: 'LHR', city_name: 'London', name: 'Heathrow Airport' },
                  destination: { iata_code: 'JFK', city_name: 'New York', name: 'John F. Kennedy Intl' },
                  departing_at: '2026-12-20T22:15:00',
                  arriving_at: '2026-12-21T08:35:00',
                  duration: 'PT10H20M',
                  aircraft: { name: 'Boeing 777-300ER' },
                  passengers: [
                    {
                      fare_basis_code: 'OBAS1',
                      cabin_class_marketing_name: 'World Traveller',
                      baggages: [{ type: 'carry_on', quantity: 1 }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  };

  const res = normalizeDuffelOffers(payload, {
    origin: 'LHR',
    destination: 'JFK',
    departureDate: '2026-12-20',
    tripType: 'oneway',
    cabinClass: 'ECO',
    travelersCount: 1,
  });

  assert.equal(res.flights.length, 1);
  const flight = res.flights[0];
  assert.equal(flight.duffelOfferId, 'off_basic_1');
  assert.equal(flight.arrivalDayOffset, 1);
  assert.equal(flight.conditionsOfCarriageUrl, undefined); // unsafe javascript: rejected
  assert.equal(flight.refundCondition?.allowed, false);
  assert.equal(flight.changeCondition?.allowed, true);
  assert.equal(flight.changeCondition?.penaltyAmount, 75.5);
  assert.equal(flight.changeCondition?.penaltyCurrency, 'USD');
  assert.equal(flight.segments?.[0].operatingCarrierName, 'American Airlines');
  assert.equal(flight.segments?.[0].operatingFlightNumber, 'AA-101');

  assert.equal(flight.fareOptions?.length, 2);
  assert.equal(flight.fareOptions?.[0].tierName, 'Basic');
  assert.equal(flight.fareOptions?.[0].totalPrice, 410);
  assert.equal(flight.fareOptions?.[1].tierName, 'Flex Plus');
  assert.equal(flight.fareOptions?.[1].totalPrice, 580);
  assert.equal(flight.fareOptions?.[1].refundCondition?.penaltyAmount, 0);
  assert.equal(flight.fareOptions?.[1].conditionsOfCarriageUrl, 'https://www.britishairways.com/conditions');
  assert.equal(flight.fareOptions?.[1].amenities?.wifiAvailable, true);
  assert.equal(flight.fareOptions?.[1].amenities?.wifiCost, 'paid');
  assert.equal(flight.fareOptions?.[1].amenities?.powerAvailable, true);
  assert.equal(flight.fareOptions?.[1].amenities?.seatPitch, '32');
});

test('buildInitialPassengerList and resizePassengerList include INFANT passengers in exact order and uppercase lead names', async () => {
  const { buildInitialPassengerList, resizePassengerList } = await import('../components/PassengerManifestForm.tsx');

  const initial = buildInitialPassengerList({
    count: 4,
    adults: 2,
    children: 1,
    infants: 1,
    fallbackEmailName: 'golam rabbi',
  });
  assert.equal(initial.length, 4);
  assert.deepEqual(
    initial.map((p) => p.paxType),
    ['ADULT', 'ADULT', 'CHILD', 'INFANT'],
  );
  assert.equal(initial[0].firstName, 'GOLAM');
  assert.equal(initial[0].lastName, 'RABBI');
  assert.equal(initial[3].title, 'MSTR.');

  const resized = resizePassengerList(initial.slice(0, 2), 4, 2, 1, 1);
  assert.deepEqual(
    resized.map((p) => p.paxType),
    ['ADULT', 'ADULT', 'CHILD', 'INFANT'],
  );
});

test('sanitizeBookingPassengers uppercases Given Name and Surname for adults, children, and infants', async () => {
  const { sanitizeBookingPassengers } = await import('./businessLogic.ts');
  const cleaned = sanitizeBookingPassengers([
    { title: 'MR.', paxType: 'ADULT', firstName: 'mohammad rahim', lastName: 'uddin' },
    { title: 'MSTR.', paxType: 'INFANT', firstName: 'ayaan', lastName: 'rahman' },
  ]);
  assert.equal(cleaned[0].firstName, 'MOHAMMAD RAHIM');
  assert.equal(cleaned[0].lastName, 'UDDIN');
  assert.equal(cleaned[1].firstName, 'AYAAN');
  assert.equal(cleaned[1].lastName, 'RAHMAN');
  assert.equal(cleaned[1].paxType, 'INFANT');
});

test('calculateFlightGroupFare guarantees exact price consistency for Duffel aggregate offers and fallback catalog flights', async () => {
  const { calculateFlightGroupFare, formatTravelerBreakdownLabel, formatTravelerFullSummary } = await import('./businessLogic.ts');

  const duffelGroup = calculateFlightGroupFare({
    unitTotalPrice: 410,
    unitBaseFare: 320,
    unitTaxFare: 90,
    adults: 2,
    children: 1,
    infants: 1,
    isDuffelOffer: true,
    duffelTotalAmount: 1278.45,
    duffelBaseAmount: 980.2,
    duffelTaxAmount: 298.25,
    useExactDuffelAggregate: true,
    addonsTotal: 0,
  });
  assert.equal(duffelGroup.totalCount, 4);
  assert.equal(duffelGroup.payingCount, 3);
  assert.equal(duffelGroup.infantsCount, 1);
  assert.equal(duffelGroup.baseAmount, 980.2);
  assert.equal(duffelGroup.taxAmount, 298.25);
  assert.equal(duffelGroup.markupAmount, 0);
  assert.equal(duffelGroup.totalAmount, 1278.45);
  assert.equal(formatTravelerBreakdownLabel({ adults: 2, children: 1, infants: 1 }), '2 ADT · 1 CHD · 1 INF');
  assert.equal(formatTravelerFullSummary({ adults: 2, children: 1, infants: 1 }), '2 Adults, 1 Child, 1 Infant');

  const fallbackGroup = calculateFlightGroupFare({
    unitTotalPrice: 400,
    unitBaseFare: 310,
    unitTaxFare: 90,
    adults: 2,
    children: 1,
    infants: 1,
    isDuffelOffer: false,
    addonsTotal: 0,
  });
  assert.equal(fallbackGroup.totalCount, 4);
  assert.equal(fallbackGroup.infantLapTotal, 40);
  assert.equal(fallbackGroup.totalAmount, 1240);
  assert.equal(Math.round((fallbackGroup.baseAmount + fallbackGroup.taxAmount) * 100) / 100, 1240);
});

test('buildFlightItineraryMeta and buildETicketViewModel preserve round-trip direct legs, operating carrier, infant note, SSR remarks, and exact fare breakdown', async () => {
  const { buildFlightItineraryMeta, buildETicketViewModel, parseItineraryMeta } = await import('./eticketPdf.ts');
  const { DEFAULT_BUSINESS_SETTINGS } = await import('./businessLogic.ts');

  const flight = {
    id: 'rt_1',
    tripType: 'roundway' as const,
    airline: 'Emirates',
    airlineCode: 'EK',
    flightNumber: 'EK-585',
    origin: 'DAC',
    originCity: 'Dhaka',
    destination: 'DXB',
    destinationCity: 'Dubai',
    departureTime: '2026-12-20 01:40',
    arrivalTime: '2026-12-20 05:10',
    durationMinutes: 330,
    stops: 0,
    cabinClass: 'ECO',
    cabinName: 'Economy',
    bookingCode: 'Y',
    basePrice: 500,
    currency: 'USD',
    provider: 'Duffel API v2',
    refundable: true,
    arrivalDayOffset: 1,
    segments: [
      {
        airline: 'Emirates',
        airlineCode: 'EK',
        flightNumber: 'EK-585',
        operatingCarrierName: 'flydubai',
        operatingFlightNumber: 'FZ-523',
        origin: 'DAC',
        originCity: 'Dhaka',
        destination: 'DXB',
        destinationCity: 'Dubai',
        departureTime: '2026-12-20 01:40',
        arrivalTime: '2026-12-20 05:10',
        durationMinutes: 330,
      },
    ],
    returnLeg: {
      airline: 'Emirates',
      airlineCode: 'EK',
      flightNumber: 'EK-584',
      origin: 'DXB',
      originCity: 'Dubai',
      destination: 'DAC',
      destinationCity: 'Dhaka',
      departureTime: '2026-12-27 16:30',
      arrivalTime: '2026-12-27 23:05',
      durationMinutes: 275,
      stops: 0,
    },
  };
  const fare = {
    id: 'f1',
    tierName: 'Economy Flex',
    rbd: 'M',
    baseFare: 390,
    taxFare: 110,
    totalPrice: 500,
    carryOn: '7 kg Cabin',
    checkedBaggage: '30 kg Checked',
    refundable: true,
    changeable: true,
    refundPolicyNote: 'Refundable',
  };
  const rawMeta = buildFlightItineraryMeta(flight, fare);
  const parsed = parseItineraryMeta(rawMeta);
  assert.ok(parsed);
  assert.equal(parsed.legs.length, 2);
  assert.equal(parsed.legs[0].operatingCarrierName, 'flydubai');
  assert.equal(parsed.legs[0].arrivalDayOffset, 1);

  const vm = buildETicketViewModel(
    {
      id: 'bk_rt_inf',
      bookingRef: 'INVRT202601',
      userId: 'u1',
      customerName: 'MR. GOLAM RABBI',
      customerEmail: 'test@malihatravels.com',
      customerPhone: '+8801711000000',
      bookingType: 'flight',
      title: 'Emirates (DAC <-> DXB)',
      origin: 'DAC',
      destination: 'DXB',
      checkInDate: '2026-12-20',
      checkOutDate: '2026-12-27',
      travelersCount: 4,
      passengers: [
        { title: 'MR.', paxType: 'ADULT', firstName: 'GOLAM', lastName: 'RABBI', ticketNumber: '176-1000000001' },
        { title: 'MRS.', paxType: 'ADULT', firstName: 'NUSRAT', lastName: 'JAHAN', ticketNumber: '176-1000000002' },
        { title: 'MSTR.', paxType: 'CHILD', firstName: 'ZAYAN', lastName: 'RABBI', ticketNumber: '176-1000000003' },
        { title: 'MSTR.', paxType: 'INFANT', firstName: 'AYAAN', lastName: 'RABBI', ticketNumber: '176-1000000004' },
      ],
      baseAmount: 980,
      markupAmount: 14,
      taxAmount: 298,
      discountAmount: 0,
      totalAmount: 1292,
      currency: 'USD',
      provider: 'Duffel API v2',
      addonsSummary: 'Travel Insurance',
      status: 'confirmed',
      paymentStatus: 'paid',
      notes: 'Round Trip | SSR / Assistance: WCHR (Wheelchair - Ramp), BSCT (Baby Bassinet)',
      itineraryMeta: rawMeta,
      createdAt: '2026-12-10T10:00:00.000Z',
      updatedAt: '2026-12-10T10:00:00.000Z',
    },
    DEFAULT_BUSINESS_SETTINGS,
    { withPrice: true, displayCurrency: 'USD', exchangeRateBdt: 120 },
  );

  assert.equal(vm.stopsSummaryText, 'Direct Sectors');
  assert.equal(vm.passengers.length, 4);
  assert.equal(vm.passengers[3].paxType, 'INFANT');
  assert.ok(vm.passengers[3].documentSummaryLines.some((l) => l.includes('Infant on Lap')));
  assert.ok(vm.notesText.includes('WCHR'));
  assert.ok(vm.notesText.includes('BSCT'));
  assert.equal(vm.fareSummary?.grandTotalText, '1,292.00 USD');
  assert.ok(vm.fareSummary?.breakdownLines.some((b) => b.label.includes('Travel Insurance') && b.amountText === '14.00 USD'));
});

test('strict cabin class filtering returns distinct ECO, PEC, BUS, and FST flights with accurate class pricing', () => {
  assert.equal(normalizeCabinCode('economy'), 'ECO');
  assert.equal(normalizeCabinCode('premium_economy'), 'PEC');
  assert.equal(normalizeCabinCode('business'), 'BUS');
  assert.equal(normalizeCabinCode('first'), 'FST');

  for (const route of [
    { origin: 'DAC', destination: 'CXB' },
    { origin: 'DAC', destination: 'LHR' },
  ]) {
    const lowestByCabin: Record<string, number> = {};
    for (const cabin of ['ECO', 'PEC', 'BUS', 'FST'] as const) {
      const flights = buildFallbackFlights({
        ...route,
        departureDate: '2026-12-29',
        tripType: 'oneway',
        cabinClass: cabin,
      });
      assert.ok(flights.length >= 3, `${route.origin}-${route.destination} ${cabin} should return flights`);
      for (const flt of flights) {
        assert.equal(flt.cabinClass, cabin);
        assert.ok(flightMatchesCabinClass(flt, cabin));
        assert.ok((flt.fareOptions ?? []).every((t) => !t.cabinCode || t.cabinCode === cabin));
        const cabinGds = getGdsClassesForCabin(flt, cabin);
        assert.ok(cabinGds.length >= 1, `${flt.flightNumber} should include ${cabin} GDS classes`);
        assert.ok(cabinGds.every((g) => g.cabinCode === cabin));
      }
      const sortedCheapest = sortFlightsByMode(flights, 'cheapest', cabin);
      lowestByCabin[cabin] = getFlightPriceForCabinAndChannel(sortedCheapest[0], cabin);
    }
    assert.ok(lowestByCabin.ECO < lowestByCabin.PEC, `${route.origin}-${route.destination}: ECO < PEC`);
    assert.ok(lowestByCabin.PEC < lowestByCabin.BUS, `${route.origin}-${route.destination}: PEC < BUS`);
    assert.ok(lowestByCabin.BUS < lowestByCabin.FST, `${route.origin}-${route.destination}: BUS < FST`);
  }
});

test('normalizeDuffelOffers strictly skips offers whose segment cabin_class does not match requested cabin', () => {
  const mixedPayload = {
    data: {
      id: 'orq_cabin_check',
      live_mode: false,
      offers: [
        {
          id: 'off_eco_wrong',
          total_amount: '150.00',
          total_currency: 'USD',
          owner: { iata_code: 'EK', name: 'Emirates' },
          slices: [
            {
              duration: 'PT5H30M',
              segments: [
                {
                  marketing_carrier: { iata_code: 'EK', name: 'Emirates' },
                  marketing_carrier_flight_number: '583',
                  departing_at: '2026-12-29T09:00:00',
                  arriving_at: '2026-12-29T14:30:00',
                  duration: 'PT5H30M',
                  origin: { iata_code: 'DAC', city_name: 'Dhaka' },
                  destination: { iata_code: 'DXB', city_name: 'Dubai' },
                  passengers: [{ cabin_class: 'economy', cabin_class_marketing_name: 'Economy Saver' }],
                },
              ],
            },
          ],
        },
        {
          id: 'off_bus_match',
          total_amount: '980.00',
          total_currency: 'USD',
          owner: { iata_code: 'QR', name: 'Qatar Airways' },
          slices: [
            {
              duration: 'PT6H10M',
              segments: [
                {
                  marketing_carrier: { iata_code: 'QR', name: 'Qatar Airways' },
                  marketing_carrier_flight_number: '641',
                  departing_at: '2026-12-29T11:00:00',
                  arriving_at: '2026-12-29T17:10:00',
                  duration: 'PT6H10M',
                  origin: { iata_code: 'DAC', city_name: 'Dhaka' },
                  destination: { iata_code: 'DXB', city_name: 'Dubai' },
                  passengers: [{ cabin_class: 'business', cabin_class_marketing_name: 'Qsuite Business' }],
                },
              ],
            },
          ],
        },
      ],
    },
  };

  const res = normalizeDuffelOffers(mixedPayload, {
    origin: 'DAC',
    destination: 'DXB',
    departureDate: '2026-12-29',
    tripType: 'oneway',
    cabinClass: 'BUS',
    travelersCount: 1,
  });

  assert.equal(res.flights.length, 1);
  assert.equal(res.flights[0].airlineCode, 'QR');
  assert.equal(res.flights[0].cabinClass, 'BUS');
});

test('sortFlightsByMode sorts Cheapest by cabin fare and Fastest by duration with deterministic tie-breakers', () => {
  const intlBus = buildFallbackFlights({
    origin: 'DAC',
    destination: 'LHR',
    departureDate: '2026-12-29',
    tripType: 'oneway',
    cabinClass: 'BUS',
  });

  const byCheapest = sortFlightsByMode(intlBus, 'cheapest', 'BUS');
  for (let i = 1; i < byCheapest.length; i++) {
    const prev = getFlightPriceForCabinAndChannel(byCheapest[i - 1], 'BUS');
    const curr = getFlightPriceForCabinAndChannel(byCheapest[i], 'BUS');
    assert.ok(curr >= prev, `Cheapest order violated: ${prev} <= ${curr}`);
  }

  const byFastest = sortFlightsByMode(intlBus, 'fastest', 'BUS');
  for (let i = 1; i < byFastest.length; i++) {
    assert.ok(
      byFastest[i].durationMinutes >= byFastest[i - 1].durationMinutes,
      `Fastest order violated: ${byFastest[i - 1].durationMinutes} <= ${byFastest[i].durationMinutes}`,
    );
  }
  assert.notEqual(byCheapest[0].id, byFastest[0].id, 'Cheapest and Fastest should rank different top flights on LHR route');
});

test('buildFlexibleDateStrip produces 7 animated fare options with exact selected & lowest markers', () => {
  const strip = buildFlexibleDateStrip('2026-12-29', 4564, 'ECO');
  assert.equal(strip.length, 7);
  assert.equal(strip.filter((d) => d.isSelected).length, 1);
  assert.equal(strip.find((d) => d.isSelected)?.iso, '2026-12-29');
  assert.ok(strip.some((d) => d.isCheapest));
  const minPrice = Math.min(...strip.map((d) => d.price));
  assert.ok(strip.filter((d) => d.isCheapest).every((d) => d.price === minPrice));
  assert.ok(strip.every((d) => d.priceRatio >= 0.28 && d.priceRatio <= 1 && d.weekdayShort.length === 3));

  const busStrip = buildFlexibleDateStrip('2026-12-29', 12000, 'BUS');
  assert.ok(busStrip.every((d) => d.price > 9000));
});

test('isDuffelAirwaysCarrier, isDuffelAirwaysFlight, and excludeDuffelAirwaysFlights remove ZZ/Duffel Airways everywhere', () => {
  assert.equal(isDuffelAirwaysCarrier('ZZ', 'Some Carrier'), true);
  assert.equal(isDuffelAirwaysCarrier('XX', 'Duffel Airways'), true);
  assert.equal(isDuffelAirwaysCarrier('zz', 'duffel airway'), true);
  assert.equal(isDuffelAirwaysCarrier('BG', 'Biman Bangladesh Airlines'), false);
  assert.equal(isDuffelAirwaysCarrier('BA', 'British Airways'), false);

  const sampleFlights = [
    {
      id: 'f1',
      airline: 'Duffel Airways',
      airlineCode: 'ZZ',
      flightNumber: 'ZZ-3839',
      segments: [],
    },
    {
      id: 'f2',
      airline: 'Biman Bangladesh Airlines',
      airlineCode: 'BG',
      flightNumber: 'BG-0437',
      segments: [],
    },
    {
      id: 'f3',
      airline: 'British Airways',
      airlineCode: 'BA',
      flightNumber: 'BA-0117',
      segments: [
        {
          flightNumber: 'BA-0117',
          airline: 'British Airways',
          airlineCode: 'BA',
          operatingCarrierCode: 'ZZ',
          operatingCarrierName: 'Duffel Airways',
          aircraft: 'Boeing 777',
          cabinClass: 'Economy Class',
          bookingCode: 'Y',
          origin: 'DAC',
          originCity: 'Dhaka',
          originAirport: 'Hazrat Shahjalal',
          destination: 'LHR',
          destinationCity: 'London',
          destinationAirport: 'Heathrow',
          departureTime: '10:00',
          arrivalTime: '16:00',
          durationMinutes: 600,
        },
      ],
    },
    {
      id: 'f4',
      airline: 'Qatar Airways',
      airlineCode: 'QR',
      flightNumber: 'QR-641',
      segments: [],
      returnLeg: {
        airline: 'Duffel Airways',
        airlineCode: 'ZZ',
        flightNumber: 'ZZ-1234',
        origin: 'DOH',
        destination: 'DAC',
        departureTime: '02:00',
        arrivalTime: '09:00',
        durationMinutes: 300,
        stops: 0,
        transitSummary: 'Direct',
        segments: [],
      },
    },
    {
      id: 'f5',
      airline: 'Emirates',
      airlineCode: 'EK',
      flightNumber: 'EK-585',
      segments: [],
    },
  ];

  assert.equal(isDuffelAirwaysFlight(sampleFlights[0]), true);
  assert.equal(isDuffelAirwaysFlight(sampleFlights[1]), false);
  assert.equal(isDuffelAirwaysFlight(sampleFlights[2]), true);
  assert.equal(isDuffelAirwaysFlight(sampleFlights[3]), true);
  assert.equal(isDuffelAirwaysFlight(sampleFlights[4]), false);

  const cleaned = excludeDuffelAirwaysFlights(sampleFlights);
  assert.deepEqual(cleaned.map((f) => f.id), ['f2', 'f5']);
});

test('normalizeDuffelOffers strictly skips Duffel Airways (ZZ) offers and keeps real airlines', () => {
  const payload = {
    data: {
      id: 'orq_filter_zz',
      live_mode: false,
      offers: [
        {
          id: 'off_zz_cheap',
          total_amount: '41.11',
          base_amount: '30.00',
          tax_amount: '11.11',
          total_currency: 'USD',
          owner: { iata_code: 'ZZ', name: 'Duffel Airways' },
          slices: [
            {
              duration: 'PT1H',
              segments: [
                {
                  origin: { iata_code: 'DAC', city_name: 'Dhaka', name: 'Hazrat Shahjalal' },
                  destination: { iata_code: 'CXB', city_name: "Cox's Bazar", name: "Cox's Bazar" },
                  departing_at: '2026-12-30T08:00:00Z',
                  arriving_at: '2026-12-30T09:00:00Z',
                  duration: 'PT1H',
                  marketing_carrier: { iata_code: 'ZZ', name: 'Duffel Airways' },
                  marketing_carrier_flight_number: '3839',
                  passengers: [{ cabin_class: 'economy' }],
                },
              ],
            },
          ],
        },
        {
          id: 'off_op_zz',
          total_amount: '95.00',
          base_amount: '75.00',
          tax_amount: '20.00',
          total_currency: 'USD',
          owner: { iata_code: 'XX', name: 'Partner Air' },
          slices: [
            {
              duration: 'PT1H',
              segments: [
                {
                  origin: { iata_code: 'DAC', city_name: 'Dhaka', name: 'Hazrat Shahjalal' },
                  destination: { iata_code: 'CXB', city_name: "Cox's Bazar", name: "Cox's Bazar" },
                  departing_at: '2026-12-30T09:00:00Z',
                  arriving_at: '2026-12-30T10:00:00Z',
                  duration: 'PT1H',
                  marketing_carrier: { iata_code: 'XX', name: 'Partner Air' },
                  marketing_carrier_flight_number: '200',
                  operating_carrier: { iata_code: 'ZZ', name: 'Duffel Airways' },
                  operating_carrier_flight_number: '999',
                  passengers: [{ cabin_class: 'economy' }],
                },
              ],
            },
          ],
        },
        {
          id: 'off_bg_real',
          total_amount: '110.00',
          base_amount: '88.00',
          tax_amount: '22.00',
          total_currency: 'USD',
          owner: { iata_code: 'BG', name: 'Biman Bangladesh Airlines' },
          slices: [
            {
              duration: 'PT1H5M',
              segments: [
                {
                  origin: { iata_code: 'DAC', city_name: 'Dhaka', name: 'Hazrat Shahjalal' },
                  destination: { iata_code: 'CXB', city_name: "Cox's Bazar", name: "Cox's Bazar" },
                  departing_at: '2026-12-30T11:00:00Z',
                  arriving_at: '2026-12-30T12:05:00Z',
                  duration: 'PT1H5M',
                  marketing_carrier: { iata_code: 'BG', name: 'Biman Bangladesh Airlines' },
                  marketing_carrier_flight_number: '0437',
                  passengers: [{ cabin_class: 'economy' }],
                },
              ],
            },
          ],
        },
      ],
    },
  };

  const res = normalizeDuffelOffers(payload, {
    origin: 'DAC',
    destination: 'CXB',
    departureDate: '2026-12-30',
    tripType: 'oneway',
    cabinClass: 'ECO',
    travelersCount: 1,
  });

  assert.equal(res.flights.length, 1);
  assert.equal(res.flights[0].airlineCode, 'BG');
  assert.equal(res.flights[0].basePrice, 110);

  // Flexible date strip anchored on remaining non-Duffel-Airways lowest fare stays around $110, not $41.11
  const strip = buildFlexibleDateStrip('2026-12-30', res.flights[0].basePrice, 'ECO');
  assert.ok(strip.every((d) => d.price > 90));
});

test('MTI PDF brand logo fits proportionally in all PDF headers and embeds cleanly into jsPDF', () => {
  assert.equal(
    MTI_BRAND_LOGO_URL,
    '/assets/aistudio/file_0000000061f08208baf928e3d3de02f1_0a1a4fb9.png',
  );

  // E-Ticket top-left header box (27x18 mm, exact 1.5:1)
  const etRect = computeContainFitRect(12, 8.7, 27, 18, 1536, 1024, 'left');
  assert.equal(etRect.x, 12);
  assert.equal(etRect.w, 27);
  assert.equal(etRect.h, 18);

  // Money / Deposit Receipt top-left box (25.5x17 mm, exact 1.5:1)
  const rcRect = computeContainFitRect(12, 8.2, 25.5, 17, 1536, 1024, 'left');
  assert.equal(rcRect.x, 12);
  assert.equal(rcRect.w, 25.5);
  assert.equal(rcRect.h, 17);

  // Hotel Voucher top-right box (36x18.5 mm, right-aligned, preserves 1.5:1 -> 27.75x18.5)
  const hvRect = computeContainFitRect(160, 11.4, 36, 18.5, 1536, 1024, 'right');
  assert.ok(Math.abs(hvRect.w / hvRect.h - 1.5) < 0.001);
  assert.ok(Math.abs(hvRect.x + hvRect.w - (160 + 36)) < 0.001);

  // Real uploaded PNG embeds cleanly into jsPDF
  const pngPath = 'public/assets/aistudio/file_0000000061f08208baf928e3d3de02f1_0a1a4fb9.png';
  assert.ok(fs.existsSync(pngPath), 'Uploaded MTI brand logo PNG must exist');
  const b64 = fs.readFileSync(pngPath).toString('base64');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const drawn = drawMtiBrandLogoInPdf(doc, 12, 8.7, 27, 18, {
    dataUrl: `data:image/png;base64,${b64}`,
    format: 'PNG',
    width: 1536,
    height: 1024,
  });
  assert.equal(drawn.w, 27);
  assert.equal(drawn.h, 18);
  const out = doc.output('arraybuffer');
  assert.ok(out.byteLength > 100000, 'PDF should embed actual logo image bytes');

  // Graceful fallback when logoAsset is null
  const fallbackDoc = new jsPDF({ unit: 'mm', format: 'a4' });
  const fb = drawMtiBrandLogoInPdf(fallbackDoc, 12, 8.7, 27, 18, null);
  assert.equal(fb.w, 27);
  assert.equal(fb.h, 18);
});

test('buildExploreDateOffsets generates scrollable 30/60-day forward date lists for Explore Fares', () => {
  const offsets30 = buildExploreDateOffsets(30, 3);
  assert.equal(offsets30.length, 34);
  assert.equal(offsets30[0], -3);
  assert.equal(offsets30[offsets30.length - 1], 30);

  const offsets60 = buildExploreDateOffsets(60, 3);
  assert.equal(offsets60.length, 64);
  assert.equal(offsets60[0], -3);
  assert.equal(offsets60[offsets60.length - 1], 60);

  const list30 = buildFlexibleDateStrip('2026-12-30', 4564, 'ECO', offsets30);
  assert.equal(list30.length, 34);
  assert.equal(list30.filter((d) => d.isSelected).length, 1);
  assert.equal(list30.find((d) => d.isSelected)?.iso, '2026-12-30');
  assert.ok(list30.some((d) => d.isCheapest));
  assert.equal(list30[list30.length - 1].iso, '2027-01-29');
});

test('base-only agent pricing keeps exact parity from search to booking for flights (multi-pax Duffel) and hotels', () => {
  // 1) Pure helper invariant
  const net = calculateAgentNetFare({
    baseFareUsd: 800,
    taxUsd: 250,
    defaultDiscountPercent: 10,
  });
  assert.equal(net.grossTotalUsd, 1050);
  assert.equal(net.savingsUsd, 80); // 10% of 800 only, NOT 105
  assert.equal(net.agentBaseUsd, 720);
  assert.equal(net.agentTaxUsd, 250);
  assert.equal(net.agentPriceUsd, 970);
  assert.equal(Math.round((net.grossTotalUsd - net.agentPriceUsd) * 100) / 100, net.savingsUsd);

  // 2) Flight search -> checkout parity (2 Adults + 1 Child + 1 Infant Duffel aggregate offer)
  const searchGroup = calculateFlightGroupFare({
    unitTotalPrice: 400,
    unitBaseFare: 300,
    unitTaxFare: 100,
    adults: 2,
    children: 1,
    infants: 1,
    isDuffelOffer: true,
    duffelTotalAmount: 1240,
    duffelBaseAmount: 900,
    duffelTaxAmount: 340,
    useExactDuffelAggregate: true,
    applyAgentDiscount: true,
    agentDiscountPercent: 6,
  });
  const checkoutGroup = calculateFlightGroupFare({
    unitTotalPrice: 400,
    unitBaseFare: 300,
    unitTaxFare: 100,
    adults: 2,
    children: 1,
    infants: 1,
    isDuffelOffer: true,
    duffelTotalAmount: 1240,
    duffelBaseAmount: 900,
    duffelTaxAmount: 340,
    useExactDuffelAggregate: true,
    addonsTotal: 0,
    promo: null,
    applyAgentDiscount: true,
    agentDiscountPercent: 6,
  });
  assert.equal(searchGroup.agentDiscountAmount, 54); // 6% of 900 base ONLY (not 1240!)
  assert.equal(searchGroup.agentBaseAmount, 846);
  assert.equal(searchGroup.taxAmount, 340);
  assert.equal(searchGroup.totalAmount, 1186); // 846 + 340
  assert.equal(checkoutGroup.totalAmount, searchGroup.totalAmount);
  assert.equal(checkoutGroup.baseAmount + checkoutGroup.markupAmount + checkoutGroup.taxAmount - checkoutGroup.discountAmount, checkoutGroup.totalAmount);

  // 3) Hotel search -> details (with meal plan) -> checkout -> voucher parity
  const hotelBase = 600; // e.g., 2 rooms x 3 nights x $100
  const searchHotelAgent = calculateAgentHotelFare({
    baseRoomAmountUsd: hotelBase,
    settings: { ...DEFAULT_BUSINESS_SETTINGS, agentDiscountPercent: 6, hotelMarkupPercent: 5, taxPercent: 10, serviceFeeFlat: 10 },
  });
  const checkoutHotelAgent = calculateBookingPricing({
    unitBasePrice: hotelBase,
    bookingType: 'hotel',
    travelersCount: 4,
    settings: { ...DEFAULT_BUSINESS_SETTINGS, agentDiscountPercent: 6, hotelMarkupPercent: 5, taxPercent: 10, serviceFeeFlat: 10 },
    applyAgentDiscount: true,
    agentDiscountPercent: 6,
  });
  // Room base = 600, markup = 600*5% + 10 = 40, tax = (600+40)*10% = 64, gross = 704
  // Agent discount = 6% of 600 ONLY = 36 => Agent Net Total = 564 + 40 + 64 = 668
  assert.equal(searchHotelAgent.baseAmount, 600);
  assert.equal(searchHotelAgent.markupAmount, 40);
  assert.equal(searchHotelAgent.taxAmount, 64);
  assert.equal(searchHotelAgent.agentDiscountAmount, 36);
  assert.equal(searchHotelAgent.agentBaseAmount, 564);
  assert.equal(searchHotelAgent.agentPriceUsd, 668);
  assert.equal(checkoutHotelAgent.totalAmount, searchHotelAgent.agentPriceUsd);
  assert.equal(
    checkoutHotelAgent.baseAmount + checkoutHotelAgent.markupAmount + checkoutHotelAgent.taxAmount - checkoutHotelAgent.discountAmount,
    checkoutHotelAgent.totalAmount,
  );

  // 4) Authorization gating unchanged for both flights and hotels
  assert.equal(canViewAgentPrices(null, 'customer', DEFAULT_BUSINESS_SETTINGS), false);
  assert.equal(
    canViewAgentPrices(
      { role: 'agent', agentStatus: 'pending', accountStatus: 'active' },
      'agent',
      DEFAULT_BUSINESS_SETTINGS,
    ),
    false,
  );
  assert.equal(
    canViewAgentPrices(
      { role: 'agent', agentStatus: 'approved', accountStatus: 'active' },
      'agent',
      DEFAULT_BUSINESS_SETTINGS,
    ),
    true,
  );
});

test('manual payment gateways sanitize, validate, filter by user/agent audience, and respect slip rules', async () => {
  const {
    DEFAULT_BUSINESS_SETTINGS,
    DEFAULT_MANUAL_PAYMENT_GATEWAYS,
    extractManualGatewayId,
    getVisibleManualPaymentGateways,
    isManualGatewayMethodId,
    makeManualGatewayMethodId,
    requiresPaymentSlipForMethod,
    resolvePaymentBrandKey,
    sanitizeGlobalSettingsPayload,
    sanitizeManualPaymentGateways,
    validateManualPaymentGatewayInput,
  } = await import('./businessLogic.ts');

  // Defaults include BRAC & EBL banks
  assert.ok(DEFAULT_MANUAL_PAYMENT_GATEWAYS.length >= 2);
  assert.ok(DEFAULT_MANUAL_PAYMENT_GATEWAYS.every((g) => g.type === 'bank' && g.active));

  // Validation rejects incomplete entries
  const bad = validateManualPaymentGatewayInput({
    label: 'X',
    providerName: '',
    accountNumber: '12',
    type: 'bank',
    accountName: '',
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 3);

  // Sanitization dedupes, normalizes theme/type/SWIFT, and respects active & audience filters
  const mixed = sanitizeManualPaymentGateways([
    {
      id: 'gw_city_all',
      label: 'City Bank Corporate',
      type: 'bank',
      providerName: 'The City Bank PLC',
      accountName: 'Maliha Travels International',
      accountNumber: '1402938471001',
      branch: 'Gulshan Branch',
      routingNumber: '225261729',
      swiftCode: 'ciblbddh',
      theme: 'rose',
      audience: 'all',
      requireTrxId: true,
      requireSlip: true,
      active: true,
      displayOrder: 2,
    },
    {
      id: 'gw_b2b_agent',
      label: 'Agent Settlement Bank',
      type: 'bank',
      providerName: 'Prime Bank PLC',
      accountName: 'MTI B2B',
      accountNumber: '211200998877',
      theme: 'cyan',
      audience: 'agent',
      requireTrxId: true,
      requireSlip: false,
      active: true,
      displayOrder: 1,
    },
    {
      id: 'gw_retail_mfs',
      label: 'bKash Personal Direct',
      type: 'mfs',
      providerName: 'bKash',
      accountName: 'MTI Desk',
      accountNumber: '01711-998877',
      theme: 'rose',
      audience: 'customer',
      requireTrxId: true,
      requireSlip: true,
      active: true,
      displayOrder: 0,
    },
    {
      id: 'gw_hidden',
      label: 'Hidden Bank',
      type: 'bank',
      providerName: 'Hidden PLC',
      accountNumber: '999999999',
      active: false,
      audience: 'all',
      displayOrder: 3,
    },
    {
      id: 'gw_city_all', // duplicate ID must be skipped
      label: 'Duplicate City Bank',
      type: 'bank',
      providerName: 'City',
      accountNumber: '00000000',
      active: true,
    },
  ]);

  assert.equal(mixed.length, 4);
  assert.equal(mixed[0].swiftCode, 'CIBLBDDH');

  const testSettings = { ...DEFAULT_BUSINESS_SETTINGS, manualPaymentGateways: mixed };
  const customerVisible = getVisibleManualPaymentGateways(testSettings, { isAgent: false });
  const agentVisible = getVisibleManualPaymentGateways(testSettings, { isAgent: true });

  assert.deepEqual(
    customerVisible.map((g) => g.id),
    ['gw_city_all', 'gw_retail_mfs'],
  );
  assert.deepEqual(
    agentVisible.map((g) => g.id),
    ['gw_city_all', 'gw_b2b_agent'],
  );

  // Manual method ID & slip rules
  const manualId = makeManualGatewayMethodId('gw_b2b_agent');
  assert.equal(isManualGatewayMethodId(manualId), true);
  assert.equal(extractManualGatewayId(manualId), 'gw_b2b_agent');
  assert.equal(requiresPaymentSlipForMethod(manualId, 'trxid', mixed[1]), false);
  assert.equal(requiresPaymentSlipForMethod(manualId, 'trxid', mixed[2]), true);
  assert.equal(resolvePaymentBrandKey('Bank Transfer (NPSB/RTGS) (The City Bank PLC)'), 'npsb');

  // corePayload stays Firestore-whitelist safe while paymentGatewaysCfg carries manualPaymentGateways
  const sanitized = sanitizeGlobalSettingsPayload(testSettings, 'srv_admin_786');
  assert.equal('manualPaymentGateways' in sanitized.corePayload, false);
  assert.equal(sanitized.paymentGatewaysCfg.manualPaymentGateways.length, 4);
});








