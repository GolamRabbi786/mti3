import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COUNTRY_NEIGHBORS,
  EU_27_CODES,
  annotateAndRankFlights,
  buildNearbyCountrySuggestions,
  getAirlinesForCountry,
  getCountryRegionLabel,
  isEuMemberCountry,
  isPassengerCarrier,
  resolveAirportCountryCode,
  resolveRouteScopeGlobal,
} from './countryFlightPriority.ts';
import { buildFallbackFlights } from './travelNormalizers.ts';
import { sortFlightsByMode } from './businessLogic.ts';
import { findAirportByCode, IATA_AIRPORTS } from './iataDirectory.ts';

test('German airports are indexed with countryCode DE and resolve as domestic', () => {
  for (const code of ['FRA', 'MUC', 'BER', 'HAM', 'DUS', 'CGN', 'STR', 'NUE', 'HAJ', 'BRE', 'LEJ', 'DRS', 'DTM']) {
    const entry = findAirportByCode(code);
    assert.ok(entry, `Missing German airport ${code}`);
    assert.equal(entry.countryCode, 'DE');
    assert.equal(resolveAirportCountryCode(code), 'DE');
  }
  assert.equal(resolveRouteScopeGlobal('FRA', 'MUC'), 'domestic');
  assert.equal(resolveRouteScopeGlobal('DTM', 'BER'), 'domestic');
  assert.equal(resolveRouteScopeGlobal('FRA', 'ZRH'), 'international');
  assert.equal(resolveRouteScopeGlobal('CDG', 'LYS', 'FR', 'FR'), 'domestic');
  assert.equal(resolveRouteScopeGlobal('JFK', 'LAX'), 'domestic');
});

test('getAirlinesForCountry excludes cargo, Hahnair, asterisks, and ZZ', () => {
  const deAirlines = getAirlinesForCountry('DE', 10);
  const codes = deAirlines.map((a) => a.code);
  assert.ok(codes.includes('LH'), 'Expected Lufthansa LH for DE');
  assert.ok(codes.includes('EW'), 'Expected Eurowings EW for DE');
  assert.ok(codes.includes('DE'), 'Expected Condor DE for DE');
  assert.ok(!codes.includes('QY'), 'Cargo carrier QY must be excluded');
  assert.ok(!codes.includes('HR*'), 'Hahnair HR* must be excluded');
  assert.ok(!codes.includes('ZZ'), 'Duffel Airways ZZ must be excluded');
  assert.equal(isPassengerCarrier({ code: 'LH', prefix3: '020', icao: 'GEC', name: 'Lufthansa Cargo', country: 'Germany', countryCode: 'DE', alliance: 'Independent', iataMember: true }), false);
});

test('buildFallbackFlights generates home-country airlines first for Germany DTM->BER and UAE DXB->AUH', () => {
  const deFlights = buildFallbackFlights({
    origin: 'DTM',
    destination: 'BER',
    departureDate: '2027-01-15',
    cabinClass: 'ECO',
  });
  assert.ok(deFlights.length >= 24);
  assert.equal(deFlights[0].flightScope, 'domestic');
  assert.equal(deFlights[0].carrierPriority, 'home');
  assert.ok(['LH', 'EW', 'DE', '4Y', 'CL', 'VL', 'X3', 'ZQ', 'FR'].includes(deFlights[0].airlineCode));
  assert.ok(deFlights.some((f) => f.carrierPriority === 'nearby'), 'Expected nearby-country carriers for Germany');
  assert.ok(deFlights.some((f) => f.carrierPriority === 'global'), 'Expected international carriers for Germany');
  assert.ok(deFlights.every((f) => f.airlineCode !== 'ZZ'));

  const uaeFlights = buildFallbackFlights({
    origin: 'DXB',
    destination: 'AUH',
    departureDate: '2027-01-15',
    cabinClass: 'ECO',
  });
  assert.equal(uaeFlights[0].flightScope, 'domestic');
  assert.equal(uaeFlights[0].carrierPriority, 'home');
  assert.ok(['EK', 'EY', 'FZ', 'G9', '3L'].includes(uaeFlights[0].airlineCode));

  const bdFlights = buildFallbackFlights({
    origin: 'DAC',
    destination: 'CXB',
    departureDate: '2027-01-15',
    cabinClass: 'ECO',
  });
  assert.equal(bdFlights[0].flightScope, 'domestic');
  assert.ok(['BG', 'BS', '2A', 'VQ'].includes(bdFlights[0].airlineCode));
});

test('annotateAndRankFlights puts home -> nearby -> global, direct flights first then cheapest within each tier', () => {
  const raw = buildFallbackFlights({ origin: 'FRA', destination: 'MUC', departureDate: '2027-01-15', cabinClass: 'ECO' });
  const ranked = annotateAndRankFlights(raw, 'FRA', 'MUC', 'DE', 'DE');
  const orderMap = { home: 0, nearby: 1, global: 2 } as const;
  for (let i = 1; i < ranked.length; i++) {
    const prevRank = orderMap[ranked[i - 1].carrierPriority || 'global'];
    const currRank = orderMap[ranked[i].carrierPriority || 'global'];
    assert.ok(prevRank <= currRank, `Expected priority monotonic order at index ${i}`);
    if (prevRank === currRank) {
      const prevDirect = (ranked[i - 1].stops ?? 0) === 0 ? 0 : 1;
      const currDirect = (ranked[i].stops ?? 0) === 0 ? 0 : 1;
      assert.ok(prevDirect <= currDirect, `Expected direct flights first inside tier at index ${i}`);
      if (prevDirect === currDirect) {
        assert.ok(ranked[i - 1].basePrice <= ranked[i].basePrice, `Expected price ascending inside tier/directness group at index ${i}`);
      }
    }
  }
  const nearbyFlights = ranked.filter((f) => f.carrierPriority === 'nearby');
  assert.ok(nearbyFlights.some((f) => (f.stops ?? 0) === 0), 'Expected direct non-stop flights from nearby-country airlines');
});

test('sortFlightsByMode preserves 3-arg price-only sort and supports prioritizeHomeCarriers=true with direct-first', () => {
  const flights = [
    { ...buildFallbackFlights({ origin: 'FRA', destination: 'MUC', departureDate: '2027-01-15', cabinClass: 'ECO' })[0], id: 'f_global', airlineCode: 'EK', carrierPriority: 'global' as const, stops: 0, basePrice: 50, durationMinutes: 90, fareOptions: undefined, gdsClasses: undefined, channelFares: undefined },
    { ...buildFallbackFlights({ origin: 'FRA', destination: 'MUC', departureDate: '2027-01-15', cabinClass: 'ECO' })[0], id: 'f_home_stop', airlineCode: 'LH', carrierPriority: 'home' as const, stops: 1, basePrice: 90, durationMinutes: 110, fareOptions: undefined, gdsClasses: undefined, channelFares: undefined },
    { ...buildFallbackFlights({ origin: 'FRA', destination: 'MUC', departureDate: '2027-01-15', cabinClass: 'ECO' })[0], id: 'f_home_direct', airlineCode: 'EW', carrierPriority: 'home' as const, stops: 0, basePrice: 120, durationMinutes: 60, fareOptions: undefined, gdsClasses: undefined, channelFares: undefined },
    { ...buildFallbackFlights({ origin: 'FRA', destination: 'MUC', departureDate: '2027-01-15', cabinClass: 'ECO' })[0], id: 'f_nearby', airlineCode: 'OS', carrierPriority: 'nearby' as const, stops: 0, basePrice: 80, durationMinutes: 110, fareOptions: undefined, gdsClasses: undefined, channelFares: undefined },
  ];
  const priceOnly = sortFlightsByMode(flights, 'cheapest', 'ECO');
  assert.deepEqual(priceOnly.map((f) => f.id), ['f_global', 'f_nearby', 'f_home_stop', 'f_home_direct']);

  const localFirst = sortFlightsByMode(flights, 'cheapest', 'ECO', undefined, true);
  assert.deepEqual(localFirst.map((f) => f.id), ['f_home_direct', 'f_home_stop', 'f_nearby', 'f_global']);
});

test('buildNearbyCountrySuggestions analyzes neighboring-country low-fare routes for Germany', () => {
  const suggestions = buildNearbyCountrySuggestions({
    origin: 'FRA',
    destination: 'MUC',
    originCountryCode: 'DE',
    destCountryCode: 'DE',
    cabinClass: 'ECO',
    maxItems: 8,
  });
  assert.ok(suggestions.length >= 6 && suggestions.length <= 8);
  const countries = new Set(suggestions.map((s) => s.destinationCountryCode));
  assert.ok(!countries.has('DE'), 'Should suggest neighboring countries, not same country');
  for (const s of suggestions) {
    assert.ok(s.distanceKm > 0);
    assert.ok(s.durationMinutes >= 45);
    assert.ok(s.lowestFare > 0);
    assert.ok(s.destination && s.destinationCity);
  }
});

test('ALL 27 EU member states have indexed airports, passenger airlines, EU flags, and neighbors', () => {
  assert.equal(EU_27_CODES.size, 27);
  for (const cc of EU_27_CODES) {
    assert.equal(isEuMemberCountry(cc), true);
    assert.equal(getCountryRegionLabel(cc), 'European Union');
    const airports = IATA_AIRPORTS.filter((a) => (a.countryCode || '').toUpperCase() === cc);
    assert.ok(airports.length >= 1, `EU state ${cc} must have at least 1 airport`);
    const airlines = getAirlinesForCountry(cc, 6);
    assert.ok(airlines.length >= 1, `EU state ${cc} must return at least 1 passenger airline`);
    const neighbors = COUNTRY_NEIGHBORS[cc] ?? [];
    assert.ok(neighbors.length >= 5, `EU state ${cc} must have >= 5 neighbors`);
  }
});

test('Global corridors across EU, LatAm, North America, Middle East, Asia, Oceania & Africa yield 26+ prioritized flights', () => {
  const globalRoutes: Array<[string, string, string]> = [
    ['FRA', 'MUC', 'European Union'],
    ['CDG', 'LYS', 'European Union'],
    ['MAD', 'BCN', 'European Union'],
    ['WAW', 'KRK', 'European Union'],
    ['GRU', 'EZE', 'Latin America'],
    ['BOG', 'LIM', 'Latin America'],
    ['MEX', 'GUA', 'Latin America'],
    ['JFK', 'LAX', 'North America'],
    ['DXB', 'DOH', 'Middle East'],
    ['RUH', 'JED', 'Middle East'],
    ['HND', 'ICN', 'Asia'],
    ['SIN', 'BKK', 'Asia'],
    ['DEL', 'BOM', 'Asia'],
    ['SYD', 'MEL', 'Oceania'],
    ['AKL', 'SYD', 'Oceania'],
    ['JNB', 'NBO', 'Africa'],
    ['CAI', 'ADD', 'Africa'],
  ];

  for (const [origin, destination, expectedRegion] of globalRoutes) {
    const flights = buildFallbackFlights({
      origin,
      destination,
      departureDate: '2027-02-10',
      cabinClass: 'ECO',
      minResults: 28,
    });
    assert.ok(flights.length >= 26, `Expected >=26 flights for ${origin}->${destination}, got ${flights.length}`);
    assert.ok(flights.every((f) => f.airlineCode !== 'ZZ'), `ZZ must be excluded on ${origin}->${destination}`);
    assert.equal(flights[0].carrierPriority, 'home', `Expected home carrier first for ${origin}->${destination}`);
    assert.equal(flights[0].routeRegionLabel, expectedRegion, `Expected region ${expectedRegion} for ${origin}->${destination}`);
    assert.ok(flights.some((f) => f.carrierPriority === 'nearby'), `Expected nearby carriers for ${origin}->${destination}`);
  }
});

test('Multi-time daily airline schedules give airlines multiple distinct departure times per date worldwide', () => {
  const jan = buildFallbackFlights({
    origin: 'FRA',
    destination: 'MUC',
    departureDate: '2027-01-15',
    cabinClass: 'ECO',
    minResults: 28,
  });
  const feb = buildFallbackFlights({
    origin: 'FRA',
    destination: 'MUC',
    departureDate: '2027-02-18',
    cabinClass: 'ECO',
    minResults: 28,
  });
  assert.ok(jan.length >= 60, `Expected >=60 expanded daily scheduled flights for FRA->MUC, got ${jan.length}`);
  const byCarrier = new Map<string, Set<string>>();
  for (const f of jan) {
    assert.ok(f.departureTime.startsWith('2027-01-15'), `Expected departure date 2027-01-15, got ${f.departureTime}`);
    const code = f.airlineCode.toUpperCase();
    if (!byCarrier.has(code)) byCarrier.set(code, new Set());
    byCarrier.get(code)!.add(f.departureTime);
  }
  const multiTimeCarriers = Array.from(byCarrier.values()).filter((s) => s.size >= 2).length;
  assert.ok(multiTimeCarriers >= 15, `Expected >=15 airlines with multiple daily times, got ${multiTimeCarriers}`);

  // Home carriers should have >=3 daily departure times
  const lhTimes = byCarrier.get('LH');
  if (lhTimes) {
    assert.ok(lhTimes.size >= 3, `Expected LH to have >=3 daily schedules, got ${lhTimes.size}`);
  }

  // Different dates yield deterministic, distinct schedules
  const janTimes = jan.map((f) => `${f.airlineCode}:${f.departureTime.slice(11)}`).join('|');
  const febTimes = feb.map((f) => `${f.airlineCode}:${f.departureTime.slice(11)}`).join('|');
  assert.notEqual(janTimes, febTimes, 'Schedules should vary deterministically by searched date');

  // Direct-first ordering still holds within every priority tier after schedule expansion
  const orderMap = { home: 0, nearby: 1, global: 2 } as const;
  for (let i = 1; i < jan.length; i++) {
    const prevR = orderMap[jan[i - 1].carrierPriority || 'global'];
    const currR = orderMap[jan[i].carrierPriority || 'global'];
    assert.ok(prevR <= currR, `Priority order broken at ${i}`);
    if (prevR === currR) {
      const prevD = (jan[i - 1].stops ?? 0) === 0 ? 0 : 1;
      const currD = (jan[i].stops ?? 0) === 0 ? 0 : 1;
      assert.ok(prevD <= currD, `Direct-first order broken at ${i}`);
    }
  }
});
