# Security Specification & Dirty Dozen Adversarial Payloads

## 1. Data Invariants
1. **Identity & Privilege Integrity**: Users cannot self-assign `role: "admin"` or `accountStatus: "suspended"` during registration, nor escalate their own `role` during profile updates. Only an existing verified admin (`/admins/{uid}`) or a verified bootstrapped admin email (`abubokkor3.1416@gmail.com`, `mdharunorroshid2000786@gmail.com`, `golamrabbiofficial786@gmail.com`, `husanayarabegum@gmail.com`, `husnayara0@gmail.com`, `g.rabbiofficials@gmail.com`, `golamrabbi25042000@gmail.com`) can grant admin roles or modify user roles.
2. **PII Isolation**: `/users/{userId}` contains PII (`email`, `phone`, `company`). Reads and lists are strictly restricted to the document owner or verified staff/admin.
3. **Booking Ownership & Lifecycle**: Customers may only create bookings with `userId == request.auth.uid`, `status == "pending"`, and `paymentStatus == "unpaid"`. Customers cannot modify pricing fields, `paymentStatus`, or transition a booking into `confirmed`/`completed`; once `status` reaches `completed` or `cancelled`, non-admins cannot mutate the record. Customer after-sales (`void`/`refund`/`reissue`) requests require `paymentStatus == "paid"`, `ticketDeliveryStatus in ["issued", "delivered"]`, and both `ticketNumber` and PNR (`reservationPnr` or `airlinePnr`). Desk staff and managers cannot transition `paymentStatus` to `"refunded"` or approve/complete `"void"`/`"refund"`/`"reissue"` until `existing.paymentStatus == "paid"` and `ticketNumber` + PNR exist.
4. **Query Enforcer**: Every `allow list` rule evaluates `resource.data` against `request.auth.uid` or admin/staff privileges—never delegating query filtering solely to the client.
5. **Temporal & Structural Strictness**: All writes validate document IDs via `isValidId()`, enforce strict key allowlists (`hasAll` + `hasOnly`), enforce `.size()` bounds on every string, and require `createdAt == request.time` / `updatedAt == request.time`.
6. **Immutable Audit Trail**: `/audit_logs/{logId}` records can only be created by verified staff/admins with `actorUid == request.auth.uid`, and can never be updated or deleted.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Self-Admin Escalation on Signup**: `POST /users/attacker1` with `{ uid: "attacker1", role: "admin", ... }` as unprivileged user.
2. **Role Mutation on Profile Update**: `PATCH /users/attacker1` modifying `role: "admin"` via `affectedKeys()`.
3. **Shadow Field Injection**: `POST /bookings/bk_1` adding `{ isVerified: true }` (ghost key outside allowlist).
4. **Email Spoof Attack**: Request with `email: "mdharunorroshid2000786@gmail.com"` and `email_verified: false` attempting admin write.
5. **Cross-User PII Read**: Non-admin user reading `/users/otherUser`.
6. **Unscoped List Scraping**: Non-admin issuing `list` on `/bookings` without `userId == request.auth.uid` constraint.
7. **Booking Price Tampering**: Customer updating `totalAmount: 1.00` or `paymentStatus: "paid"` on their own booking.
8. **Terminal State Resurrection**: Customer changing a `completed` or `cancelled` booking back to `confirmed`.
9. **ID Poisoning Attack**: Writing document ID exceeding 128 chars or containing invalid path characters (`../etc`).
10. **String Oversize DoS**: Writing 10,000-character `notes` or `title` field on a booking.
11. **Timestamp Forgery**: Creating a booking with backdated `createdAt` not equal to `request.time`.
12. **Audit Log Tampering**: Staff or customer attempting to `update` or `delete` an `/audit_logs/{logId}` entry.
