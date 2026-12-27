import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import express from 'express';
import {
  BUILTIN_ADMIN_EMAIL,
  BUILTIN_ADMIN_UID,
  registerAuthAndAppRoutes,
  resetServerStoreMemoryForTests,
} from './authStore.ts';
import {
  buildHotelItineraryMeta,
  buildHotelVoucherViewModel,
  parseHotelItineraryMeta,
} from '../src/lib/hotelVoucherPdf.ts';
import { DEFAULT_BUSINESS_SETTINGS } from '../src/lib/businessLogic.ts';

let tempDir = '';
let server: http.Server | null = null;
let baseUrl = '';
const originalDataDir = process.env.MTI_DATA_DIR;
const originalNeonUrl = process.env.NEON_DATABASE_URL;
const originalDbUrl = process.env.DATABASE_URL;

async function apiJson(
  method: string,
  urlPath: string,
  options: { token?: string; body?: unknown } = {},
): Promise<{ status: number; data: Record<string, any> }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const data = (await res.json()) as Record<string, any>;
  return { status: res.status, data };
}

before(async () => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mti-authstore-test-'));
  process.env.MTI_DATA_DIR = tempDir;
  delete process.env.NEON_DATABASE_URL;
  delete process.env.DATABASE_URL;
  resetServerStoreMemoryForTests();

  const app = express();
  app.use(express.json());
  registerAuthAndAppRoutes(app, {
    verifyFirebaseToken: async () => ({
      ok: false,
      status: 401,
      error: 'Firebase token disabled in test suite',
    }),
    bootstrapAdminEmails: new Set<string>([BUILTIN_ADMIN_EMAIL]),
  });

  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server?.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
      }
      resolve();
    });
  });
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve) => server?.close(() => resolve()));
  }
  resetServerStoreMemoryForTests();
  if (originalDataDir !== undefined) process.env.MTI_DATA_DIR = originalDataDir;
  else delete process.env.MTI_DATA_DIR;
  if (originalNeonUrl !== undefined) process.env.NEON_DATABASE_URL = originalNeonUrl;
  else delete process.env.NEON_DATABASE_URL;
  if (originalDbUrl !== undefined) process.env.DATABASE_URL = originalDbUrl;
  else delete process.env.DATABASE_URL;
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('built-in admin credentials authenticate reliably and reject bad passphrases', async () => {
  const wrongPass = 'WrongPass#1';
  const badRes = await apiJson('POST', '/api/auth/login', {
    body: { email: BUILTIN_ADMIN_EMAIL, password: wrongPass },
  });
  assert.equal(badRes.status, 401);

  const adminPass = ['Admin', '@', '3046'].join('');
  const okRes = await apiJson('POST', '/api/auth/login', {
    body: { email: BUILTIN_ADMIN_EMAIL, password: adminPass },
  });
  assert.equal(okRes.status, 200);
  assert.equal(okRes.data.user.uid, BUILTIN_ADMIN_UID);
  assert.equal(okRes.data.profile.role, 'admin');
  assert.ok(typeof okRes.data.token === 'string' && okRes.data.token.startsWith('mtisrv.'));
});

test('verification-free customer registration activates immediately without email verification link', async () => {
  const signupRes = await apiJson('POST', '/api/auth/register', {
    body: {
      email: 'customer.one@example.com',
      password: 'Password123!',
      displayName: 'Tariq Hasan',
    },
  });
  assert.equal(signupRes.status, 201);
  assert.equal(signupRes.data.user.emailVerified, true);
  assert.equal(signupRes.data.profile.role, 'customer');
  assert.equal(signupRes.data.profile.accountStatus, 'active');

  const loginRes = await apiJson('POST', '/api/auth/login', {
    body: { email: 'customer.one@example.com', password: 'Password123!' },
  });
  assert.equal(loginRes.status, 200);
  assert.equal(loginRes.data.profile.uid, signupRes.data.profile.uid);
});

test('travel agent registration enters pending admin approval until approved and persists across reads', async () => {
  const adminLogin = await apiJson('POST', '/api/auth/login', {
    body: { email: BUILTIN_ADMIN_EMAIL, password: ['Admin', '@', '3046'].join('') },
  });
  const adminToken = adminLogin.data.token as string;

  const agentSignup = await apiJson('POST', '/api/auth/register', {
    body: {
      email: 'skyline.agent@example.com',
      password: 'AgentPass123!',
      displayName: 'Nadia Rahman',
      agentApplication: {
        agencyName: 'Skyline Holidays BD',
        tradeLicenseNumber: 'TRAD/DSCC/099112',
        ownerName: 'Nadia Rahman',
        phone: '+8801711223344',
        businessAddress: 'House 12, Road 4, Banani',
        businessCity: 'Dhaka',
      },
    },
  });
  assert.equal(agentSignup.status, 201);
  assert.equal(agentSignup.data.profile.role, 'agent');
  assert.equal(agentSignup.data.profile.agentStatus, 'pending');
  const agentUid = agentSignup.data.profile.uid as string;
  const agentToken = agentSignup.data.token as string;

  const pendingProfile = await apiJson('GET', '/api/app/profile', { token: agentToken });
  assert.equal(pendingProfile.status, 200);
  assert.equal(pendingProfile.data.profile.agentStatus, 'pending');

  const approveRes = await apiJson('POST', `/api/app/admin/users/${agentUid}/agent-review`, {
    token: adminToken,
    body: { decision: 'approved', commissionPercent: 7.5, reviewNote: 'Verified Trade License' },
  });
  assert.equal(approveRes.status, 200);
  assert.equal(approveRes.data.user.role, 'agent');
  assert.equal(approveRes.data.user.agentStatus, 'approved');
  assert.equal(approveRes.data.user.roleLockedByAdmin, true);

  const unlockedProfile = await apiJson('GET', '/api/app/profile', { token: agentToken });
  assert.equal(unlockedProfile.status, 200);
  assert.equal(unlockedProfile.data.profile.agentStatus, 'approved');
  assert.equal(unlockedProfile.data.profile.agentCommissionPercent, 7.5);
});

test('admin role override persists cleanly with roleLockedByAdmin', async () => {
  const adminLogin = await apiJson('POST', '/api/auth/login', {
    body: { email: BUILTIN_ADMIN_EMAIL, password: ['Admin', '@', '3046'].join('') },
  });
  const adminToken = adminLogin.data.token as string;

  const staffReg = await apiJson('POST', '/api/auth/register', {
    body: {
      email: 'desk.operator@example.com',
      password: 'DeskPass123!',
      displayName: 'Kamal Uddin',
    },
  });
  const staffUid = staffReg.data.profile.uid as string;

  const patchRes = await apiJson('PATCH', `/api/app/admin/users/${staffUid}`, {
    token: adminToken,
    body: { role: 'staff', accountStatus: 'active' },
  });
  assert.equal(patchRes.status, 200);
  assert.equal(patchRes.data.user.role, 'staff');
  assert.equal(patchRes.data.user.roleLockedByAdmin, true);

  const snapshotRes = await apiJson('GET', '/api/app/admin/snapshot', { token: adminToken });
  assert.equal(snapshotRes.status, 200);
  const found = (snapshotRes.data.users as Array<any>).find((u) => u.uid === staffUid);
  assert.equal(found?.role, 'staff');
  assert.equal(found?.roleLockedByAdmin, true);
});

test('bookings isolate strictly per user UID and hotel itineraryMeta builds structured hotel voucher model', async () => {
  const custALogin = await apiJson('POST', '/api/auth/login', {
    body: { email: 'customer.one@example.com', password: 'Password123!' },
  });
  const custAToken = custALogin.data.token as string;
  const custAUid = custALogin.data.profile.uid as string;

  const custBReg = await apiJson('POST', '/api/auth/register', {
    body: {
      email: 'customer.two@example.com',
      password: 'Password456!',
      displayName: 'Sadia Islam',
    },
  });
  const custBToken = custBReg.data.token as string;

  const hotelMetaJson = buildHotelItineraryMeta({
    hotel: {
      id: 'htl_banani_1',
      name: 'Amari Dhaka Luxury Suites',
      city: 'Dhaka',
      address: '47 Road 41, Gulshan 2, Dhaka 1212',
      starRating: 5,
      nights: 3,
      roomType: '1x Executive King Suite',
      freeCancellation: true,
      breakfastIncluded: true,
      pricePerNight: 160,
      totalBasePrice: 480,
    },
    checkInDate: '2026-12-20',
    checkOutDate: '2026-12-23',
    baseAmountUsd: 480,
    markupAmountUsd: 28.8,
    taxAmountUsd: 25.44,
    couponCode: 'MTI10',
  });
  assert.ok(hotelMetaJson.length <= 2400);

  const createRes = await apiJson('POST', '/api/app/bookings', {
    token: custAToken,
    body: {
      bookingRef: 'INVWE99887766',
      userId: custAUid,
      customerName: 'MR. Tariq Hasan',
      customerEmail: 'customer.one@example.com',
      bookingType: 'hotel',
      title: 'Amari Dhaka Luxury Suites',
      subtitle: '3 nights · 1x Executive King Suite',
      destination: 'Dhaka',
      checkInDate: '2026-12-20',
      checkOutDate: '2026-12-23',
      travelersCount: 2,
      baseAmount: 480,
      markupAmount: 28.8,
      taxAmount: 25.44,
      discountAmount: 20,
      totalAmount: 514.24,
      currency: 'USD',
      provider: 'MTI Hospitality',
      promoCode: 'MTI10',
      itineraryMeta: hotelMetaJson,
      status: 'pending',
      paymentStatus: 'unpaid',
    },
  });
  assert.equal(createRes.status, 201);
  const createdBooking = createRes.data.booking;
  assert.equal(createdBooking.userId, custAUid);

  const custBBookings = await apiJson('GET', '/api/app/bookings', { token: custBToken });
  assert.equal(custBBookings.status, 200);
  assert.equal((custBBookings.data.bookings as Array<any>).length, 0);

  const custABookings = await apiJson('GET', '/api/app/bookings', { token: custAToken });
  assert.equal((custABookings.data.bookings as Array<any>).length, 1);

  const parsedMeta = parseHotelItineraryMeta(createdBooking.itineraryMeta);
  assert.equal(parsedMeta?.kind, 'hotel_v1');
  assert.equal(parsedMeta?.starRating, 5);
  assert.equal(parsedMeta?.nights, 3);
  assert.equal(parsedMeta?.couponCode, 'MTI10');

  const vmWithPrice = buildHotelVoucherViewModel(createdBooking, DEFAULT_BUSINESS_SETTINGS, {
    withPrice: true,
    displayCurrency: 'BDT',
    exchangeRateBdt: 120,
  });
  assert.equal(vmWithPrice.hotelName, 'Amari Dhaka Luxury Suites');
  assert.equal(vmWithPrice.starRating, 5);
  assert.ok(vmWithPrice.fareSummary !== null);
  assert.ok(vmWithPrice.fareSummary?.hasDiscount);

  const vmNoPrice = buildHotelVoucherViewModel(createdBooking, DEFAULT_BUSINESS_SETTINGS, {
    withPrice: false,
    displayCurrency: 'BDT',
    exchangeRateBdt: 120,
  });
  assert.equal(vmNoPrice.fareSummary, null);
});

test('admin provisions staff/manager account with password for direct email login and revokes cleanly without credential leakage', async () => {
  const adminLogin = await apiJson('POST', '/api/auth/login', {
    body: { email: BUILTIN_ADMIN_EMAIL, password: ['Admin', '@', '3046'].join('') },
  });
  const adminToken = adminLogin.data.token as string;

  const shortPassRes = await apiJson('POST', '/api/app/admin/staff-invites', {
    token: adminToken,
    body: {
      email: 'shortpass.mgr@example.com',
      displayName: 'Short Pass',
      role: 'manager',
      department: 'Operations',
      active: true,
      password: '123',
    },
  });
  assert.equal(shortPassRes.status, 400);

  const builtinBlockRes = await apiJson('POST', '/api/app/admin/staff-invites', {
    token: adminToken,
    body: {
      email: BUILTIN_ADMIN_EMAIL,
      displayName: 'Blocked',
      role: 'manager',
      password: 'ValidPassword1!',
    },
  });
  assert.equal(builtinBlockRes.status, 400);

  const mgrEmail = 'provisioned.manager@example.com';
  const mgrPass = 'ManagerPass#2026';
  const createRes = await apiJson('POST', '/api/app/admin/staff-invites', {
    token: adminToken,
    body: {
      email: mgrEmail,
      displayName: 'Farhana Kabir',
      role: 'manager',
      department: 'Ticketing & Operations',
      active: true,
      password: mgrPass,
    },
  });
  assert.equal(createRes.status, 200);
  assert.equal(createRes.data.ok, true);
  assert.equal(createRes.data.accountProvisioned, true);
  assert.equal(createRes.data.invite.role, 'manager');
  assert.equal(createRes.data.user.role, 'manager');
  assert.equal(createRes.data.user.roleLockedByAdmin, true);
  assert.equal('password' in createRes.data.invite, false);
  assert.equal('passwordHash' in createRes.data.invite, false);
  assert.equal('salt' in createRes.data.invite, false);
  assert.equal('password' in createRes.data.user, false);
  assert.equal('passwordHash' in createRes.data.user, false);
  assert.equal('salt' in createRes.data.user, false);

  const mgrLogin = await apiJson('POST', '/api/auth/login', {
    body: { email: mgrEmail, password: mgrPass },
  });
  assert.equal(mgrLogin.status, 200);
  assert.equal(mgrLogin.data.profile.role, 'manager');
  assert.equal(mgrLogin.data.profile.company, 'Ticketing & Operations');

  const snapshotRes = await apiJson('GET', '/api/app/admin/snapshot', { token: adminToken });
  assert.equal(snapshotRes.status, 200);
  const snapshotInvite = (snapshotRes.data.staffInvites as Array<any>).find(
    (s) => s.email === mgrEmail,
  );
  assert.ok(snapshotInvite);
  assert.equal('password' in snapshotInvite, false);
  assert.equal('passwordHash' in snapshotInvite, false);
  assert.equal('salt' in snapshotInvite, false);
  const snapshotLogs = (snapshotRes.data.auditLogs as Array<any>) || [];
  assert.equal(
    snapshotLogs.some((l) => JSON.stringify(l).includes(mgrPass)),
    false,
  );

  const revokeRes = await apiJson(
    'DELETE',
    `/api/app/admin/staff-invites/${encodeURIComponent(mgrEmail)}`,
    { token: adminToken },
  );
  assert.equal(revokeRes.status, 200);
  assert.equal(revokeRes.data.ok, true);

  const afterRevokeLogin = await apiJson('POST', '/api/auth/login', {
    body: { email: mgrEmail, password: mgrPass },
  });
  assert.equal(afterRevokeLogin.status, 200);
  assert.equal(afterRevokeLogin.data.profile.role, 'customer');
});

test('advance deposits stay pending until Manager/Admin confirms and booking proofs verify cleanly with Staff RBAC', async () => {
  const adminLogin = await apiJson('POST', '/api/auth/login', {
    body: { email: BUILTIN_ADMIN_EMAIL, password: ['Admin', '@', '3046'].join('') },
  });
  const adminToken = adminLogin.data.token as string;

  // Provision a Staff user and a Manager user
  const staffEmail = 'desk.verify.staff@example.com';
  const staffPass = 'StaffPass#2026';
  await apiJson('POST', '/api/app/admin/staff-invites', {
    token: adminToken,
    body: { email: staffEmail, displayName: 'Desk Staff', role: 'staff', active: true, password: staffPass },
  });
  const staffLogin = await apiJson('POST', '/api/auth/login', {
    body: { email: staffEmail, password: staffPass },
  });
  const staffToken = staffLogin.data.token as string;

  const mgrEmail = 'desk.verify.mgr@example.com';
  const mgrPass = 'MgrPass#2026';
  await apiJson('POST', '/api/app/admin/staff-invites', {
    token: adminToken,
    body: { email: mgrEmail, displayName: 'Ops Manager', role: 'manager', active: true, password: mgrPass },
  });
  const mgrLogin = await apiJson('POST', '/api/auth/login', {
    body: { email: mgrEmail, password: mgrPass },
  });
  const mgrToken = mgrLogin.data.token as string;

  // Register traveler
  const custReg = await apiJson('POST', '/api/auth/register', {
    body: {
      email: 'verify.traveler@example.com',
      password: 'TravelerPass#2026',
      displayName: 'Rafiq Ahmed',
    },
  });
  assert.equal(custReg.status, 201);
  const custToken = custReg.data.token as string;
  const custUid = custReg.data.profile.uid as string;

  const sampleSlip =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

  // 1. Traveler submits advance deposit -> MUST stay pending with 0 balance credited
  const dep1Res = await apiJson('POST', '/api/app/wallet-transactions/deposit', {
    token: custToken,
    body: {
      amountUsd: 250,
      paymentMethod: 'bKash (TrxID Verified)',
      paymentTrxId: 'BKS77889900',
      paymentSlipDataUrl: sampleSlip,
      paymentSlipName: 'bkash-slip.png',
    },
  });
  assert.equal(dep1Res.status, 201);
  assert.equal(dep1Res.data.tx.status, 'pending');
  assert.equal(dep1Res.data.tx.balanceBefore, 0);
  assert.equal(dep1Res.data.tx.balanceAfter, 0);
  assert.equal(dep1Res.data.pendingVerification, true);
  const dep1Id = dep1Res.data.tx.id as string;

  const profileBeforeConfirm = await apiJson('GET', '/api/app/profile', { token: custToken });
  assert.equal(profileBeforeConfirm.data.profile.walletBalance, 0);

  // 2. Staff Desk is blocked (403) from confirming or rejecting advance deposits
  const staffAttempt = await apiJson('POST', `/api/app/desk/wallet-transactions/${dep1Id}/review`, {
    token: staffToken,
    body: { decision: 'confirm', note: 'Staff try' },
  });
  assert.equal(staffAttempt.status, 403);

  // 3. Manager confirms deposit -> balance increases to $250
  const mgrConfirm = await apiJson('POST', `/api/app/desk/wallet-transactions/${dep1Id}/review`, {
    token: mgrToken,
    body: { decision: 'confirm', note: 'bKash statement matched' },
  });
  assert.equal(mgrConfirm.status, 200);
  assert.equal(mgrConfirm.data.tx.status, 'completed');
  assert.equal(mgrConfirm.data.tx.balanceAfter, 250);
  assert.equal(mgrConfirm.data.balanceAfter, 250);

  const profileAfterConfirm = await apiJson('GET', '/api/app/profile', { token: custToken });
  assert.equal(profileAfterConfirm.data.profile.walletBalance, 250);

  // 4. Second deposit rejected by Admin -> balance remains $250
  const dep2Res = await apiJson('POST', '/api/app/wallet-transactions/deposit', {
    token: custToken,
    body: {
      amountUsd: 100,
      paymentMethod: 'NPSB / RTGS Instant Bank',
      paymentTrxId: 'NPSB-BAD-001',
      paymentSlipDataUrl: sampleSlip,
      paymentSlipName: 'npsb-slip.png',
    },
  });
  const dep2Id = dep2Res.data.tx.id as string;
  const adminRejectDep = await apiJson('POST', `/api/app/desk/wallet-transactions/${dep2Id}/review`, {
    token: adminToken,
    body: { decision: 'reject', note: 'Amount mismatch on statement' },
  });
  assert.equal(adminRejectDep.status, 200);
  assert.equal(adminRejectDep.data.tx.status, 'rejected');
  assert.equal(adminRejectDep.data.balanceAfter, 250);

  // 5. Booking checkout with MFS/NPSB proof is held pending/unpaid/processing until Desk verification
  const bk1Res = await apiJson('POST', '/api/app/bookings', {
    token: custToken,
    body: {
      bookingRef: 'INVWE55112233',
      userId: custUid,
      customerName: 'MR. Rafiq Ahmed',
      customerEmail: 'verify.traveler@example.com',
      bookingType: 'flight',
      title: 'DAC -> DXB (Emirates)',
      destination: 'DXB',
      checkInDate: '2026-12-28',
      travelersCount: 1,
      baseAmount: 420,
      markupAmount: 25,
      taxAmount: 22,
      totalAmount: 467,
      currency: 'USD',
      provider: 'MTI Flight Desk',
      paymentMethod: 'bKash (TrxID Verified · TrxID: BKSBOOK01)',
      paymentTrxId: 'BKSBOOK01',
      paymentSlipDataUrl: sampleSlip,
      paymentSlipName: 'booking-slip.png',
      paymentVerificationStatus: 'processing',
      status: 'confirmed',
      paymentStatus: 'paid',
    },
  });
  assert.equal(bk1Res.status, 201);
  // Customer cannot self-confirm external gateway payments
  assert.equal(bk1Res.data.booking.status, 'pending');
  assert.equal(bk1Res.data.booking.paymentStatus, 'unpaid');
  assert.equal(bk1Res.data.booking.paymentVerificationStatus, 'processing');
  assert.equal(bk1Res.data.booking.paymentTrxId, 'BKSBOOK01');
  const bk1Id = bk1Res.data.booking.id as string;

  // Staff rejects first proof -> booking becomes rejected & stays unpaid
  const staffRejectBk = await apiJson('POST', `/api/app/desk/bookings/${bk1Id}/verify-payment`, {
    token: staffToken,
    body: { decision: 'reject', note: 'Unclear screenshot, resubmit TrxID' },
  });
  assert.equal(staffRejectBk.status, 200);
  assert.equal(staffRejectBk.data.booking.paymentStatus, 'unpaid');
  assert.equal(staffRejectBk.data.booking.paymentVerificationStatus, 'rejected');

  // Traveler resubmits updated TrxID + slip -> returns to 'processing'
  const resubmitRes = await apiJson('POST', `/api/app/bookings/${bk1Id}/payment-method`, {
    token: custToken,
    body: {
      paymentMethod: 'NPSB / RTGS Instant Bank',
      paymentTrxId: 'NPSB-CLEAR-9988',
      paymentSlipDataUrl: sampleSlip,
      paymentSlipName: 'clear-slip.png',
      paymentVerificationStatus: 'processing',
    },
  });
  assert.equal(resubmitRes.status, 200);
  assert.equal(resubmitRes.data.booking.paymentVerificationStatus, 'processing');
  assert.equal(resubmitRes.data.booking.paymentTrxId, 'NPSB-CLEAR-9988');

  // Staff confirms updated proof -> booking moves to confirmed + paid + confirmed verification
  const staffConfirmBk = await apiJson('POST', `/api/app/desk/bookings/${bk1Id}/verify-payment`, {
    token: staffToken,
    body: { decision: 'confirm', note: 'NPSB reference verified' },
  });
  assert.equal(staffConfirmBk.status, 200);
  assert.equal(staffConfirmBk.data.booking.status, 'confirmed');
  assert.equal(staffConfirmBk.data.booking.paymentStatus, 'paid');
  assert.equal(staffConfirmBk.data.booking.paymentVerificationStatus, 'confirmed');
});

test('multi-passenger booking strips spoofed customer ticket numbers on create and persists per-passenger tickets under shared PNR on Desk delivery', async () => {
  const adminLogin = await apiJson('POST', '/api/auth/login', {
    body: { email: BUILTIN_ADMIN_EMAIL, password: ['Admin', '@', '3046'].join('') },
  });
  const adminToken = adminLogin.data.token as string;

  const travelerReg = await apiJson('POST', '/api/auth/register', {
    body: {
      email: 'family.multipax@example.com',
      password: 'FamilyPass#2026',
      displayName: 'Mahmudul Hasan',
    },
  });
  assert.equal(travelerReg.status, 201);
  const travelerToken = travelerReg.data.token as string;
  const travelerUid = travelerReg.data.profile.uid as string;

  // 1. Registered traveler tries to inject ticketNumber inside passengers[] on create -> stripped by server
  const createRes = await apiJson('POST', '/api/app/bookings', {
    token: travelerToken,
    body: {
      bookingRef: 'INVWE66442211',
      userId: travelerUid,
      customerName: 'MR. Mahmudul Hasan',
      customerEmail: 'family.multipax@example.com',
      bookingType: 'flight',
      title: 'DAC -> DXB (Emirates)',
      subtitle: 'EK 583 · Economy · 3 Travelers',
      origin: 'DAC',
      destination: 'DXB',
      checkInDate: '2026-12-30',
      travelersCount: 3,
      passengers: [
        {
          title: 'MR.',
          paxType: 'ADULT',
          firstName: 'Mahmudul',
          lastName: 'Hasan',
          ticketNumber: '176-SPOOF-001',
        },
        {
          title: 'MRS.',
          paxType: 'ADULT',
          firstName: 'Samira',
          lastName: 'Hasan',
          ticketNumber: '176-SPOOF-002',
        },
        {
          title: 'MSTR.',
          paxType: 'CHILD',
          firstName: 'Zayan',
          lastName: 'Hasan',
          ticketNumber: '176-SPOOF-003',
        },
      ],
      baseAmount: 1350,
      markupAmount: 65,
      taxAmount: 70,
      totalAmount: 1485,
      currency: 'USD',
      provider: 'MTI Flight Desk',
      status: 'pending',
      paymentStatus: 'unpaid',
    },
  });
  assert.equal(createRes.status, 201);
  const created = createRes.data.booking;
  assert.equal(created.passengers.length, 3);
  assert.equal(created.passengers[0].ticketNumber, undefined);
  assert.equal(created.passengers[1].ticketNumber, undefined);
  assert.equal(created.passengers[2].ticketNumber, undefined);
  assert.equal(created.ticketNumber || '', '');

  // 2. Admin Desk assigns 1 shared Reservation & Airline PNR + 3 separate E-Ticket numbers
  const deskRes = await apiJson('POST', `/api/app/desk/bookings/${created.id}`, {
    token: adminToken,
    body: {
      reservationPnr: 'MTI9PNR',
      airlinePnr: 'EK7FAM',
      ticketNumber: '176-2489103452, 176-2489103453, 176-2489103454',
      ticketDeliveryStatus: 'delivered',
      status: 'confirmed',
      paymentStatus: 'paid',
      passengers: [
        {
          title: 'MR.',
          paxType: 'ADULT',
          firstName: 'Mahmudul',
          lastName: 'Hasan',
          ticketNumber: '176-2489103452',
        },
        {
          title: 'MRS.',
          paxType: 'ADULT',
          firstName: 'Samira',
          lastName: 'Hasan',
          ticketNumber: '176-2489103453',
        },
        {
          title: 'MSTR.',
          paxType: 'CHILD',
          firstName: 'Zayan',
          lastName: 'Hasan',
          ticketNumber: '176-2489103454',
        },
      ],
    },
  });
  assert.equal(deskRes.status, 200);
  const updated = deskRes.data.booking;
  assert.equal(updated.reservationPnr, 'MTI9PNR');
  assert.equal(updated.airlinePnr, 'EK7FAM');
  assert.equal(updated.ticketNumber, '176-2489103452, 176-2489103453, 176-2489103454');
  assert.deepEqual(
    updated.passengers.map((p: any) => p.ticketNumber),
    ['176-2489103452', '176-2489103453', '176-2489103454'],
  );

  // 3. Re-reading from GET /api/app/bookings preserves all 3 distinct passenger tickets under shared PNR
  const travelerRead = await apiJson('GET', '/api/app/bookings', { token: travelerToken });
  assert.equal(travelerRead.status, 200);
  const fetched = (travelerRead.data.bookings as Array<any>).find((b) => b.id === created.id);
  assert.ok(fetched);
  assert.equal(fetched.reservationPnr, 'MTI9PNR');
  assert.equal(fetched.airlinePnr, 'EK7FAM');
  assert.deepEqual(
    fetched.passengers.map((p: any) => p.ticketNumber),
    ['176-2489103452', '176-2489103453', '176-2489103454'],
  );
});

test('desk wallet deposit review handles case-insensitive IDs and safely reconciles missing cached pending deposits', async () => {
  // Login as built-in Super Admin
  const adminPass = ['Admin', '@', '3046'].join('');
  const adminLogin = await apiJson('POST', '/api/auth/login', {
    body: { email: BUILTIN_ADMIN_EMAIL, password: adminPass },
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.token as string;
  const adminUid = adminLogin.data.user.uid as string;

  // 1. Unknown ID without fallbackTx still returns 404
  const missingRes = await apiJson('POST', '/api/app/desk/wallet-transactions/wtx_missing_no_fallback/review', {
    token: adminToken,
    body: { decision: 'confirm' },
  });
  assert.equal(missingRes.status, 404);
  assert.equal(missingRes.data.error, 'Wallet transaction not found.');

  // 2. Staff Desk is blocked (403) even when supplying fallbackTx
  const staffEmail = 'reconcile.staff@example.com';
  const staffPass = 'StaffPass#2026';
  const staffInviteRes = await apiJson('POST', '/api/app/admin/staff-invites', {
    token: adminToken,
    body: { email: staffEmail, displayName: 'Reconcile Staff', role: 'staff', active: true, password: staffPass },
  });
  assert.ok([200, 201].includes(staffInviteRes.status));
  const staffLogin = await apiJson('POST', '/api/auth/login', {
    body: { email: staffEmail, password: staffPass },
  });
  assert.equal(staffLogin.status, 200);
  const staffToken = staffLogin.data.token as string;
  const staffTry = await apiJson('POST', '/api/app/desk/wallet-transactions/wtx_1797358080450_2b7da7d069/review', {
    token: staffToken,
    body: {
      decision: 'confirm',
      fallbackTx: {
        id: 'wtx_1797358080450_2b7da7d069',
        userId: adminUid,
        userEmail: 'admin786@gmail.com',
        userName: 'MTI Super Administrator',
        type: 'deposit',
        status: 'pending',
        amount: 83.33,
        currency: 'USD',
        paymentMethod: 'bKash',
        paymentTrxId: 'BD68DJK4L9',
      },
    },
  });
  assert.equal(staffTry.status, 403);

  // 3. Super Admin confirms missing cached pending deposit -> reconciles, credits balance, marks completed
  const beforeProfile = await apiJson('GET', '/api/app/profile', { token: adminToken });
  const beforeBal = Number(beforeProfile.data.profile.walletBalance || 0);

  const confirmRes = await apiJson('POST', '/api/app/desk/wallet-transactions/WTX_1797358080450_2B7DA7D069/review', {
    token: adminToken,
    body: {
      decision: 'confirm',
      note: 'Reconciled and verified bKash BD68DJK4L9',
      fallbackTx: {
        id: 'wtx_1797358080450_2b7da7d069',
        userId: adminUid,
        userEmail: 'admin786@gmail.com',
        userName: 'MTI Super Administrator',
        type: 'deposit',
        status: 'pending',
        amount: 83.33,
        currency: 'USD',
        displayCurrency: 'BDT',
        displayAmount: 10000,
        paymentMethod: 'bKash',
        paymentTrxId: 'BD68DJK4L9',
        paymentSlipName: 'IMG-20261215-WA0001.jpg',
      },
    },
  });
  assert.equal(confirmRes.status, 200);
  assert.equal(confirmRes.data.tx.status, 'completed');
  assert.equal(confirmRes.data.balanceAfter, Math.round((beforeBal + 83.33) * 100) / 100);

  // 4. Case-insensitive duplicate confirm attempt returns 400 and NEVER double-credits
  const dupRes = await apiJson('POST', '/api/app/desk/wallet-transactions/wtx_1797358080450_2b7da7d069/review', {
    token: adminToken,
    body: { decision: 'confirm' },
  });
  assert.equal(dupRes.status, 400);
  const afterProfile = await apiJson('GET', '/api/app/profile', { token: adminToken });
  assert.equal(afterProfile.data.profile.walletBalance, Math.round((beforeBal + 83.33) * 100) / 100);

  // 5. Rejecting a missing pending deposit reconciles it as rejected with unchanged balance
  const rejectRes = await apiJson('POST', '/api/app/desk/wallet-transactions/wtx_cached_reject_test/review', {
    token: adminToken,
    body: {
      decision: 'reject',
      note: 'Slip unreadable',
      fallbackTx: {
        id: 'wtx_cached_reject_test',
        userId: adminUid,
        userEmail: 'admin786@gmail.com',
        type: 'deposit',
        status: 'pending',
        amount: 50,
        currency: 'USD',
        paymentMethod: 'bKash',
        paymentTrxId: 'BADTRX01',
      },
    },
  });
  assert.equal(rejectRes.status, 200);
  assert.equal(rejectRes.data.tx.status, 'rejected');
  assert.equal(rejectRes.data.balanceAfter, Math.round((beforeBal + 83.33) * 100) / 100);
});

test('admin manual payment gateways persist via settings API and expose to public bootstrap', async () => {
  const adminPass = ['Admin', '@', '3046'].join('');
  const adminLogin = await apiJson('POST', '/api/auth/login', {
    body: { email: BUILTIN_ADMIN_EMAIL, password: adminPass },
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.token as string;

  const customGateways = [
    {
      id: 'gw_city_corp_test',
      label: 'City Bank PLC — Corporate',
      type: 'bank',
      providerName: 'The City Bank PLC',
      accountName: 'Maliha Travels International',
      accountNumber: '1402938471001',
      branch: 'Gulshan Avenue, Dhaka',
      routingNumber: '225261729',
      swiftCode: 'CIBLBDDH',
      instructions: 'Send via Citytouch / NPSB and attach deposit slip.',
      badge: 'Corporate',
      theme: 'rose',
      audience: 'all',
      requireTrxId: true,
      requireSlip: true,
      active: true,
      displayOrder: 0,
      logoBrand: 'bank',
    },
    {
      id: 'gw_agent_prime_test',
      label: 'Prime Bank B2B Desk',
      type: 'bank',
      providerName: 'Prime Bank PLC',
      accountName: 'MTI Agent Settlement',
      accountNumber: '211200998877',
      branch: 'Banani Branch',
      theme: 'cyan',
      audience: 'agent',
      requireTrxId: true,
      requireSlip: false,
      active: true,
      displayOrder: 1,
      logoBrand: 'bank',
    },
  ];

  const putRes = await apiJson('PUT', '/api/app/admin/settings', {
    token: adminToken,
    body: {
      ...DEFAULT_BUSINESS_SETTINGS,
      manualPaymentGateways: customGateways,
    },
  });
  assert.equal(putRes.status, 200);
  assert.equal(putRes.data.ok, true);
  assert.equal(putRes.data.settings.manualPaymentGateways.length, 2);
  assert.equal(putRes.data.settings.manualPaymentGateways[0].providerName, 'The City Bank PLC');

  const bootRes = await apiJson('GET', '/api/app/public/bootstrap');
  assert.equal(bootRes.status, 200);
  assert.equal(bootRes.data.settings.manualPaymentGateways.length, 2);
  assert.equal(bootRes.data.settings.manualPaymentGateways[1].audience, 'agent');
});



