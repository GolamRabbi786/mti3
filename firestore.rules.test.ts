import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rulesContent = fs.readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');

test('firestore.rules enforces default-deny catch-all and rules_version 2', () => {
  assert.match(rulesContent, /rules_version = '2';/);
  assert.match(rulesContent, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
});

test('firestore.rules includes validation helpers and path ID hardening on every entity', () => {
  for (const helper of [
    'isValidId(',
    'isValidEmailDocId(',
    'isManager(',
    'isStaff(',
    'isValidUserProfile(',
    'isValidSavedTraveler(',
    'isValidSavedItem(',
    'isValidAdminRecord(',
    'isValidBooking(',
    'isValidPackage(',
    'isValidPromotion(',
    'isValidManualFlight(',
    'isValidVisaCountry(',
    'isValidInquiry(',
    'isValidReview(',
    'isValidSettings(',
    'isValidAuditLog(',
    'isValidStaffInvite(',
  ]) {
    assert.ok(rulesContent.includes(helper), `Missing helper: ${helper}`);
  }
});

test('firestore.rules forbids client-side list scraping and enforces verified email checks', () => {
  assert.ok(rulesContent.includes('request.auth.token.email_verified == true'));
  assert.ok(!rulesContent.includes('allow list: if isSignedIn();'));
  assert.ok(!rulesContent.includes('allow read: if isSignedIn();'));
});

test('firestore.rules blocks immutable audit log tampering, non-owner profile escalation, and customer booking price edits', () => {
  assert.match(rulesContent, /match \/audit_logs\/\{logId\}[\s\S]*allow update, delete: if false;/);
  assert.match(rulesContent, /match \/staff_invites\/\{emailKey\}[\s\S]*allow list: if isAdmin\(\);/);
  assert.ok(rulesContent.includes("request.resource.data.diff(resource.data).affectedKeys().hasOnly(['status', 'notes', 'updatedAt'])"));
  assert.ok(rulesContent.includes('request.resource.data.role == resource.data.role'));
  assert.ok(rulesContent.includes('request.resource.data.accountStatus == resource.data.accountStatus'));
  assert.ok(rulesContent.includes("'abubokkor3.1416@gmail.com'"));
  assert.ok(rulesContent.includes("'mdharunorroshid2000786@gmail.com'"));
  assert.ok(rulesContent.includes("'golamrabbiofficial786@gmail.com'"));
  assert.ok(rulesContent.includes("'husanayarabegum@gmail.com'"));
  assert.ok(rulesContent.includes("'husnayara0@gmail.com'"));
  assert.ok(rulesContent.includes("'g.rabbiofficials@gmail.com'"));
  assert.ok(rulesContent.includes("'golamrabbi25042000@gmail.com'"));
  assert.ok(rulesContent.includes("'admin786@gmail.com'"));
  assert.match(rulesContent, /function isAdmin\(\) \{\s*return isVerified\(\)/);
  assert.ok(rulesContent.includes('request.auth.token.email.lower()'));
  assert.ok(rulesContent.includes("'itineraryMeta'"));
  assert.ok(rulesContent.includes('isValidBookingPassenger('));
  assert.ok(rulesContent.includes("'passengers'"));
  assert.ok(rulesContent.includes("'paymentMethod', 'paymentTrxId', 'paymentSlipDataUrl', 'paymentSlipName',\n              'paymentVerificationStatus', 'paymentSubmittedAt', 'notes', 'updatedAt'"));
  assert.ok(rulesContent.includes('request.resource.data.paymentStatus == resource.data.paymentStatus'));
  assert.ok(rulesContent.includes("'airlineManageUrl'"));
  assert.ok(rulesContent.includes("'airlineTicketUrl'"));
  assert.ok(rulesContent.includes("'enabledCardNetworks'"));
  assert.ok(rulesContent.includes("resource.data.status == 'pending' &&\n            resource.data.paymentStatus == 'unpaid'"));
  assert.ok(rulesContent.includes("request.resource.data.ticketServiceType in ['void', 'refund', 'reissue']"));
  assert.ok(rulesContent.includes("request.resource.data.ticketServiceStatus == 'requested'"));
  assert.ok(rulesContent.includes("'ticketServiceDeskNote'"));
  assert.ok(rulesContent.includes("'ticketServiceReissueDate'"));
  assert.ok(rulesContent.includes("'apiRoutingMode'"));
  assert.ok(rulesContent.includes("'apiAutoFailover'"));
  assert.ok(rulesContent.includes("'apiPreferProvider'"));
  assert.ok(rulesContent.includes("'apiSlotOverrides'"));
  assert.ok(rulesContent.includes("data.apiRoutingMode in ['priority_cascade', 'quota_balanced', 'round_robin']"));
  assert.ok(rulesContent.includes("data.apiSlotOverrides.size() <= 16"));
  assert.ok(rulesContent.includes('hasBookingTicketAndPnr('));
  assert.ok(rulesContent.includes('canTransitionToRefunded(resource.data, request.resource.data)'));
  assert.ok(rulesContent.includes('canApproveOrCompleteTicketService(resource.data, request.resource.data)'));
  assert.ok(rulesContent.includes("resource.data.paymentStatus == 'paid' &&\n            resource.data.status in ['confirmed', 'checked_in'] &&\n            ('ticketDeliveryStatus' in resource.data) &&\n            resource.data.ticketDeliveryStatus in ['issued', 'delivered'] &&\n            hasBookingTicketAndPnr(resource.data)"));
  assert.ok(rulesContent.includes('isValidCustomProfileField('));
  assert.ok(rulesContent.includes("'customFields'"));
  assert.ok(rulesContent.includes("'profileTheme'"));
  assert.ok(rulesContent.includes("'homeAirport'"));
  assert.ok(rulesContent.includes("'walletBalance'"));
  assert.ok(rulesContent.includes("'lastWalletTxId'"));
  assert.ok(rulesContent.includes("'walletTxId'"));
  assert.ok(rulesContent.includes('isValidWalletBalanceUpdate('));
  assert.ok(rulesContent.includes('isValidWalletBookingSettlement('));
  assert.ok(rulesContent.includes('isValidWalletTransaction('));
  assert.ok(rulesContent.includes("request.resource.data.paymentMethod == 'Main Balance (Advance Deposit)'"));
  assert.match(rulesContent, /match \/wallet_transactions\/\{txId\}[\s\S]*allow delete: if false;/);
  assert.ok(rulesContent.includes("'agent'"));
  assert.ok(rulesContent.includes("'tradeLicenseNumber'"));
  assert.ok(rulesContent.includes("'agentStatus'"));
  assert.ok(rulesContent.includes("'roleLockedByAdmin'"));
  assert.ok(rulesContent.includes('isRoleLockedNonAdmin('));
  assert.ok(rulesContent.includes('!isRoleLockedNonAdmin()'));
  assert.ok(rulesContent.includes("'enableAgentProgram'"));
  assert.ok(rulesContent.includes("'agentDiscountPercent'"));
  // Strict per-UID account isolation for bookings and wallet transactions (no cross-UID email bypass)
  assert.ok(!rulesContent.includes('resource.data.customerEmail.lower() == request.auth.token.email.lower()'));
  assert.ok(!rulesContent.includes('resource.data.userEmail.lower() == request.auth.token.email.lower()'));
  // Payment proof fields, pending-only traveler deposit creation, and Manager/Admin-only deposit confirmation
  assert.ok(rulesContent.includes("'paymentTrxId'"));
  assert.ok(rulesContent.includes("'paymentSlipDataUrl'"));
  assert.ok(rulesContent.includes("'paymentSlipName'"));
  assert.ok(rulesContent.includes("'paymentVerificationStatus'"));
  assert.ok(rulesContent.includes("'paymentVerifiedByUid'"));
  assert.ok(rulesContent.includes("data.paymentVerificationStatus in ['none', 'processing', 'confirmed', 'rejected']"));
  assert.ok(rulesContent.includes("data.status in ['pending', 'completed', 'rejected']"));
  assert.ok(rulesContent.includes("request.resource.data.type == 'deposit' &&\n            request.resource.data.status == 'pending' &&\n            request.resource.data.balanceAfter == request.resource.data.balanceBefore"));
  assert.match(rulesContent, /match \/wallet_transactions\/\{txId\}[\s\S]*allow update: if isManager\(\)[\s\S]*request\.resource\.data\.status in \['completed', 'rejected'\]/);
  // Per-passenger individual E-Ticket numbers under a shared PNR (spoofing blocked on customer create)
  assert.ok(rulesContent.includes("'seatPreference', 'ticketNumber'"));
  assert.ok(rulesContent.includes("(!('ticketNumber' in p) || (p.ticketNumber is string && p.ticketNumber.size() <= 60))"));
  assert.ok(rulesContent.includes('data.ticketNumber.size() <= 400'));
  assert.ok(rulesContent.includes("!('ticketNumber' in request.resource.data.passengers[0])"));
});



