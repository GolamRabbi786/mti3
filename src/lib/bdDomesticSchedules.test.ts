import assert from 'node:assert/strict';
import test from 'node:test';
import { BD_DOMESTIC_AIRPORTS, BD_DOMESTIC_MANUAL_FLIGHTS } from './bdDomesticSchedules.ts';
import { sanitizeManualFlightPayload } from './businessLogic.ts';

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

test('BD domestic manual flights cover all 4 active airlines and all 8 airports', () => {
  assert.ok(BD_DOMESTIC_MANUAL_FLIGHTS.length >= 100, `Expected >= 100 domestic flights, got ${BD_DOMESTIC_MANUAL_FLIGHTS.length}`);

  const airlineCodes = new Set(BD_DOMESTIC_MANUAL_FLIGHTS.map((f) => f.airlineCode));
  assert.deepEqual(Array.from(airlineCodes).sort(), ['2A', 'BG', 'BS', 'VQ']);

  const expectedAirports = Object.keys(BD_DOMESTIC_AIRPORTS).sort();
  const origins = new Set(BD_DOMESTIC_MANUAL_FLIGHTS.map((f) => f.origin));
  const destinations = new Set(BD_DOMESTIC_MANUAL_FLIGHTS.map((f) => f.destination));

  assert.deepEqual(Array.from(origins).sort(), expectedAirports);
  assert.deepEqual(Array.from(destinations).sort(), expectedAirports);
});

test('BD domestic manual flights have unique IDs, preserve legacy starter IDs, and exclude Duffel (ZZ)', () => {
  const ids = new Set<string>();
  const routeFlights = new Set<string>();

  for (const f of BD_DOMESTIC_MANUAL_FLIGHTS) {
    assert.ok(!ids.has(f.id), `Duplicate ID: ${f.id}`);
    ids.add(f.id);

    const routeKey = `${f.airlineCode}:${f.flightNumber}:${f.origin}:${f.destination}`;
    assert.ok(!routeFlights.has(routeKey), `Duplicate flight leg: ${routeKey}`);
    routeFlights.add(routeKey);

    assert.notEqual(f.airlineCode.toUpperCase(), 'ZZ');
    assert.ok(!/duffel/i.test(f.airline));
  }

  for (const legacyId of [
    'mf_bs_153_daccxb',
    'mf_bg_435_daccxb',
    'mf_vq_911_daccgp',
    'mf_2a_401_daczyl',
  ]) {
    assert.ok(ids.has(legacyId), `Missing preserved legacy starter ID: ${legacyId}`);
  }
});

test('BD domestic manual flights strictly match firestore.rules schema and timing math', () => {
  for (const f of BD_DOMESTIC_MANUAL_FLIGHTS) {
    assert.equal(f.flightScope, 'domestic');
    assert.equal(f.stops, 0);
    assert.equal(f.cabinClass, 'ECO');
    assert.equal(f.currency, 'USD');
    assert.equal(f.active, true);
    assert.equal(f.refundable, true);
    assert.ok(Number.isInteger(f.durationMinutes) && f.durationMinutes >= 20 && f.durationMinutes <= 2400);
    assert.ok(Number.isInteger(f.availableSeats) && f.availableSeats >= 0 && f.availableSeats <= 600);
    assert.ok(f.basePrice > 0 && f.basePrice <= 1000000);
    assert.ok((f.taxAmount ?? 0) >= 0 && (f.taxAmount ?? 0) <= 1000000);
    assert.ok((f.baggageAllowance ?? '').length <= 80);
    assert.ok(f.origin !== f.destination);

    const diff = (toMinutes(f.arrivalTime) - toMinutes(f.departureTime) + 1440) % 1440;
    assert.equal(diff, f.durationMinutes, `Timing mismatch on ${f.flightNumber}: ${f.departureTime} -> ${f.arrivalTime} vs ${f.durationMinutes}m`);

    const sanitized = sanitizeManualFlightPayload(f.id, f, 'admin_test');
    assert.equal(sanitized.id, f.id);
    assert.equal(sanitized.airlineCode, f.airlineCode);
    assert.equal(sanitized.flightScope, 'domestic');
    assert.equal(sanitized.durationMinutes, f.durationMinutes);
  }
});
