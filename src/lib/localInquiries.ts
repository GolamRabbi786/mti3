import type { Inquiry } from './types.ts';

/**
 * Device-local store for support requests (visa, tour, chat) submitted while
 * the cloud database rejects client writes. Requests are kept in the browser
 * so the traveler still gets a confirmation reference.
 */

const LOCAL_INQUIRIES_KEY = 'mti_local_inquiries_v1';
const MAX_LOCAL_INQUIRIES = 50;

export function loadLocalInquiries(uid: string): Inquiry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_INQUIRIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Record<string, Inquiry[]>;
    const list = parsed?.[uid];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveLocalInquiry(uid: string, inquiry: Inquiry): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(LOCAL_INQUIRIES_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, Inquiry[]>) : {};
    const existing = Array.isArray(parsed[uid]) ? parsed[uid] : [];
    parsed[uid] = [inquiry, ...existing].slice(0, MAX_LOCAL_INQUIRIES);
    window.localStorage.setItem(LOCAL_INQUIRIES_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage quota errors
  }
}
