import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isPassportRequiredForBookingScope,
  validatePassengerManifest,
} from '../components/PassengerManifestForm.tsx';
import type { BookingPassenger } from './types.ts';

function makeBasePassenger(overrides?: Partial<BookingPassenger>): BookingPassenger {
  return {
    title: 'MR.',
    paxType: 'ADULT',
    firstName: 'RAHIM',
    lastName: 'UDDIN',
    dob: '1992-05-14',
    gender: 'Male',
    nationality: 'Bangladesh',
    passportNumber: '',
    passportExpiry: '',
    passportCountry: 'Bangladesh',
    frequentFlyer: '',
    mealPreference: 'Standard',
    seatPreference: 'Any',
    ...overrides,
  };
}

test('isPassportRequiredForBookingScope defaults to required for international and false for domestic', () => {
  assert.equal(isPassportRequiredForBookingScope('international'), true);
  assert.equal(isPassportRequiredForBookingScope('domestic'), false);
});

test('validatePassengerManifest requires passport number & expiry for international scope', () => {
  const pax = [makeBasePassenger()];
  const missingNum = validatePassengerManifest(pax, {
    requireDob: true,
    requirePassport: isPassportRequiredForBookingScope('international'),
    travelDate: '2026-12-30',
  });
  assert.match(missingNum || '', /Passport/i);

  const missingExp = validatePassengerManifest(
    [makeBasePassenger({ passportNumber: 'A09283741' })],
    {
      requireDob: true,
      requirePassport: isPassportRequiredForBookingScope('international'),
      travelDate: '2026-12-30',
    },
  );
  assert.match(missingExp || '', /Expiry/i);

  const validIntl = validatePassengerManifest(
    [makeBasePassenger({ passportNumber: 'A09283741', passportExpiry: '2030-06-15' })],
    {
      requireDob: true,
      requirePassport: isPassportRequiredForBookingScope('international'),
      travelDate: '2026-12-30',
    },
  );
  assert.equal(validIntl, null);
});

test('validatePassengerManifest allows domestic booking without passport number or expiry', () => {
  const validDomestic = validatePassengerManifest([makeBasePassenger()], {
    requireDob: true,
    requirePassport: isPassportRequiredForBookingScope('domestic'),
    travelDate: '2026-12-30',
  });
  assert.equal(validDomestic, null);
});
