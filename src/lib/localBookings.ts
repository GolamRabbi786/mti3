import type { Booking } from './types.ts';
import { filterBookingsForAccount } from './businessLogic.ts';

const LOCAL_BOOKINGS_STORAGE_KEY = 'mti_local_completed_bookings_v1';
const MAX_LOCAL_BOOKINGS = 100;

function toTimestampMs(val: string | number | undefined): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim()) {
    const parsed = Date.parse(val);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

function pickDeskString(
  remoteVal: string | undefined,
  localVal: string | undefined,
  preferLocal: boolean,
): string {
  const r = (remoteVal ?? '').trim();
  const l = (localVal ?? '').trim();
  if (r && l) {
    return preferLocal ? l : r;
  }
  return r || l;
}

function pickDeliveryStatus(
  remoteStatus: Booking['ticketDeliveryStatus'],
  localStatus: Booking['ticketDeliveryStatus'],
  preferLocal: boolean,
): NonNullable<Booking['ticketDeliveryStatus']> {
  const r = remoteStatus ?? 'pending';
  const l = localStatus ?? 'pending';
  if (preferLocal && l !== 'pending') return l;
  if (r !== 'pending') return r;
  if (l !== 'pending') return l;
  return r;
}

function pickVerificationStatus(
  remoteStatus: Booking['paymentVerificationStatus'],
  localStatus: Booking['paymentVerificationStatus'],
  remotePaymentStatus: Booking['paymentStatus'],
  preferLocal: boolean,
): NonNullable<Booking['paymentVerificationStatus']> {
  if (remotePaymentStatus === 'paid' && remoteStatus !== 'processing' && remoteStatus !== 'rejected') {
    return 'confirmed';
  }
  const r = remoteStatus ?? 'none';
  const l = localStatus ?? 'none';
  if (r === 'confirmed' || r === 'rejected') {
    return preferLocal && l === 'processing' ? l : r;
  }
  if (preferLocal && l !== 'none') return l;
  if (r !== 'none') return r;
  return l;
}

export function mergeRemoteAndLocalBookings(
  remote: Booking[],
  local: Booking[],
  options?: { accountUid?: string | null },
): Booking[] {
  const scopedRemote =
    options && 'accountUid' in options
      ? filterBookingsForAccount(remote, options.accountUid)
      : remote;
  const scopedLocal =
    options && 'accountUid' in options
      ? filterBookingsForAccount(local, options.accountUid)
      : local;

  const byKey = new Map<string, Booking>();

  const keyFor = (b: Booking): string => b.id || b.bookingRef;

  for (const r of scopedRemote) {
    byKey.set(keyFor(r), r);
  }

  for (const l of scopedLocal) {
    const matchById = l.id ? byKey.get(l.id) : undefined;
    const matchByRef =
      !matchById && l.bookingRef
        ? Array.from(byKey.values()).find((r) => r.bookingRef === l.bookingRef)
        : undefined;
    const existing = matchById ?? matchByRef;

    if (!existing) {
      byKey.set(keyFor(l), l);
      continue;
    }

    const existingKey = keyFor(existing);
    const localNewerThanRemote =
      !existing.id.startsWith('bk_local_') &&
      l.id === existing.id &&
      toTimestampMs(l.updatedAt) > toTimestampMs(existing.updatedAt) + 1500;

    const remoteSvcMs = toTimestampMs(existing.ticketServiceUpdatedAt || existing.ticketServiceRequestedAt);
    const localSvcMs = toTimestampMs(l.ticketServiceUpdatedAt || l.ticketServiceRequestedAt);
    const preferLocalSvc = Boolean(
      localNewerThanRemote ||
      localSvcMs > remoteSvcMs ||
      (l.ticketServiceStatus &&
        l.ticketServiceStatus !== 'none' &&
        (!existing.ticketServiceStatus || existing.ticketServiceStatus === 'none')),
    );

    const preferLocalProof = Boolean(
      localNewerThanRemote ||
      (toTimestampMs(l.paymentSubmittedAt) > toTimestampMs(existing.paymentVerifiedAt) &&
        l.paymentVerificationStatus === 'processing' &&
        existing.paymentStatus !== 'paid'),
    );

    const mergedPassengers = (() => {
      const rPax = Array.isArray(existing.passengers) ? existing.passengers : [];
      const lPax = Array.isArray(l.passengers) ? l.passengers : [];
      if (rPax.length === 0 && lPax.length === 0) return undefined;
      const base = localNewerThanRemote && lPax.length > 0 ? lPax : rPax.length > 0 ? rPax : lPax;
      const other = localNewerThanRemote && lPax.length > 0 ? rPax : lPax;
      return base.map((p, idx) => {
        const alt = other[idx];
        const tkt = pickDeskString(existing.passengers?.[idx]?.ticketNumber, l.passengers?.[idx]?.ticketNumber, localNewerThanRemote);
        return {
          ...alt,
          ...p,
          ...(tkt ? { ticketNumber: tkt } : {}),
        };
      });
    })();

    const mergedPnrFields: Partial<Booking> = {
      reservationPnr: pickDeskString(existing.reservationPnr, l.reservationPnr, localNewerThanRemote),
      airlinePnr: pickDeskString(existing.airlinePnr, l.airlinePnr, localNewerThanRemote),
      ticketNumber: pickDeskString(existing.ticketNumber, l.ticketNumber, localNewerThanRemote),
      ...(mergedPassengers ? { passengers: mergedPassengers } : {}),
      externalRef: pickDeskString(existing.externalRef, l.externalRef, localNewerThanRemote),
      airlineManageUrl: pickDeskString(existing.airlineManageUrl, l.airlineManageUrl, localNewerThanRemote),
      airlineTicketUrl: pickDeskString(existing.airlineTicketUrl, l.airlineTicketUrl, localNewerThanRemote),
      ticketDeliveredAt: pickDeskString(existing.ticketDeliveredAt, l.ticketDeliveredAt, localNewerThanRemote),
      ticketDeliveryStatus: pickDeliveryStatus(
        existing.ticketDeliveryStatus,
        l.ticketDeliveryStatus,
        localNewerThanRemote,
      ),
      paymentTrxId: pickDeskString(existing.paymentTrxId, l.paymentTrxId, preferLocalProof),
      paymentSlipDataUrl: pickDeskString(existing.paymentSlipDataUrl, l.paymentSlipDataUrl, preferLocalProof),
      paymentSlipName: pickDeskString(existing.paymentSlipName, l.paymentSlipName, preferLocalProof),
      paymentSubmittedAt: pickDeskString(existing.paymentSubmittedAt, l.paymentSubmittedAt, preferLocalProof),
      paymentVerificationStatus: pickVerificationStatus(
        existing.paymentVerificationStatus,
        l.paymentVerificationStatus,
        existing.paymentStatus,
        preferLocalProof,
      ),
      paymentVerifiedAt: pickDeskString(existing.paymentVerifiedAt, l.paymentVerifiedAt, false),
      paymentVerifiedByUid: pickDeskString(existing.paymentVerifiedByUid, l.paymentVerifiedByUid, false),
      paymentVerifiedByEmail: pickDeskString(existing.paymentVerifiedByEmail, l.paymentVerifiedByEmail, false),
      paymentVerificationNote: pickDeskString(existing.paymentVerificationNote, l.paymentVerificationNote, false),
      checkInDate: pickDeskString(existing.checkInDate, l.checkInDate, localNewerThanRemote || preferLocalSvc) || existing.checkInDate,
      checkOutDate: pickDeskString(existing.checkOutDate, l.checkOutDate, localNewerThanRemote || preferLocalSvc),
      ticketServiceType: preferLocalSvc
        ? (l.ticketServiceType ?? existing.ticketServiceType)
        : (existing.ticketServiceType ?? l.ticketServiceType),
      ticketServiceStatus: preferLocalSvc
        ? (l.ticketServiceStatus ?? existing.ticketServiceStatus)
        : (existing.ticketServiceStatus ?? l.ticketServiceStatus),
      ticketServiceReason: pickDeskString(existing.ticketServiceReason, l.ticketServiceReason, preferLocalSvc),
      ticketServiceReissueDate: pickDeskString(
        existing.ticketServiceReissueDate,
        l.ticketServiceReissueDate,
        preferLocalSvc,
      ),
      ticketServiceReissueReturnDate: pickDeskString(
        existing.ticketServiceReissueReturnDate,
        l.ticketServiceReissueReturnDate,
        preferLocalSvc,
      ),
      ticketServiceFee:
        preferLocalSvc && typeof l.ticketServiceFee === 'number'
          ? l.ticketServiceFee
          : typeof existing.ticketServiceFee === 'number'
            ? existing.ticketServiceFee
            : l.ticketServiceFee,
      ticketServiceDeskNote: pickDeskString(
        existing.ticketServiceDeskNote,
        l.ticketServiceDeskNote,
        preferLocalSvc,
      ),
      ticketServiceRequestedAt: pickDeskString(
        existing.ticketServiceRequestedAt,
        l.ticketServiceRequestedAt,
        preferLocalSvc,
      ),
      ticketServiceUpdatedAt: pickDeskString(
        existing.ticketServiceUpdatedAt,
        l.ticketServiceUpdatedAt,
        preferLocalSvc,
      ),
    };

    if (existing.status === 'cancelled' || existing.paymentStatus === 'refunded') {
      byKey.set(existingKey, {
        ...existing,
        ...mergedPnrFields,
      });
      continue;
    }
    if (l.status === 'cancelled' && existing.status === 'pending' && existing.paymentStatus !== 'paid') {
      byKey.set(existingKey, {
        ...existing,
        ...mergedPnrFields,
        status: 'cancelled',
        notes: l.notes || existing.notes,
        updatedAt: l.updatedAt || existing.updatedAt,
      });
      continue;
    }
    if (existing.paymentStatus === 'paid' && existing.status !== 'pending') {
      byKey.set(existingKey, {
        ...existing,
        ...mergedPnrFields,
        paymentMethod: existing.paymentMethod || l.paymentMethod,
        notes: existing.notes || l.notes,
      });
      continue;
    }
    if (existing.paymentVerificationStatus === 'rejected') {
      byKey.set(existingKey, {
        ...existing,
        ...mergedPnrFields,
        paymentStatus: 'unpaid',
      });
      continue;
    }
    if (l.paymentStatus === 'paid') {
      byKey.set(existingKey, {
        ...existing,
        ...mergedPnrFields,
        paymentStatus: 'paid',
        paymentVerificationStatus: 'confirmed',
        status: existing.status === 'pending' ? 'confirmed' : existing.status,
        paymentMethod: existing.paymentMethod || l.paymentMethod,
        notes: existing.notes || l.notes,
        updatedAt:
          toTimestampMs(existing.updatedAt) > toTimestampMs(l.updatedAt)
            ? existing.updatedAt
            : l.updatedAt || existing.updatedAt,
      });
      continue;
    }

    byKey.set(existingKey, {
      ...existing,
      ...mergedPnrFields,
      paymentMethod: preferLocalProof ? (l.paymentMethod || existing.paymentMethod) : (existing.paymentMethod || l.paymentMethod),
    });
  }

  return Array.from(byKey.values()).sort(
    (a, b) =>
      (toTimestampMs(b.updatedAt) || toTimestampMs(b.createdAt)) -
      (toTimestampMs(a.updatedAt) || toTimestampMs(a.createdAt)),
  );
}

export function loadLocalBookings(): Booking[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(LOCAL_BOOKINGS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is Booking =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as Booking).bookingRef === 'string' &&
        typeof (item as Booking).title === 'string',
    );
  } catch {
    return [];
  }
}

export function loadLocalBookingsForUser(accountUid?: string | null): Booking[] {
  return filterBookingsForAccount(loadLocalBookings(), accountUid);
}

function writeLocalBookings(list: Booking[]): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      LOCAL_BOOKINGS_STORAGE_KEY,
      JSON.stringify(list.slice(0, MAX_LOCAL_BOOKINGS)),
    );
  } catch {
    // Ignore storage quota / privacy mode issues
  }
}

export function upsertLocalBooking(booking: Booking): void {
  const existing = loadLocalBookings();
  const next = existing.filter(
    (item) => item.id !== booking.id && item.bookingRef !== booking.bookingRef,
  );
  next.unshift(booking);
  writeLocalBookings(next);
}

export function replaceLocalBooking(oldIdOrRef: string, updated: Booking): void {
  const existing = loadLocalBookings();
  const filtered = existing.filter(
    (item) =>
      item.id !== oldIdOrRef &&
      item.bookingRef !== oldIdOrRef &&
      item.id !== updated.id &&
      item.bookingRef !== updated.bookingRef,
  );
  filtered.unshift(updated);
  writeLocalBookings(filtered);
}

export function updateLocalBooking(
  idOrRef: string,
  patch: Partial<Booking>,
  extraRef?: string,
): void {
  const existing = loadLocalBookings();
  let updated = false;
  const next = existing.map((item) => {
    const matchesPrimary = item.id === idOrRef || item.bookingRef === idOrRef;
    const matchesExtra = Boolean(extraRef && (item.id === extraRef || item.bookingRef === extraRef));
    if (matchesPrimary || matchesExtra) {
      updated = true;
      return { ...item, ...patch, updatedAt: new Date().toISOString() };
    }
    return item;
  });
  if (updated) {
    writeLocalBookings(next);
  }
}
