import type { CustomProfileTheme, SavedTraveler, UserProfile } from './types.ts';

const LOCAL_CUSTOM_PROFILES_KEY = 'mti_custom_profiles_v1';
const LOCAL_ACTIVE_PROFILE_ID_KEY = 'mti_active_custom_profile_id_v1';
const LOCAL_GUEST_PROFILE_KEY = 'mti_guest_profile_v1';

export interface ProfileThemeMeta {
  id: CustomProfileTheme;
  label: string;
  cardClass: string;
  badgeClass: string;
  swatchClass: string;
}

export const CUSTOM_PROFILE_THEMES: ProfileThemeMeta[] = [
  {
    id: 'aurora',
    label: 'Aurora Blue',
    cardClass: 'mti-theme-aurora border-blue-200',
    badgeClass: 'bg-blue-100 text-[#00026E] border-blue-200',
    swatchClass: 'from-[#00026E] via-blue-500 to-cyan-400',
  },
  {
    id: 'sunset',
    label: 'Sunset Rose',
    cardClass: 'mti-theme-sunset border-rose-200',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    swatchClass: 'from-rose-500 via-orange-400 to-amber-300',
  },
  {
    id: 'emerald',
    label: 'Emerald Teal',
    cardClass: 'mti-theme-emerald border-emerald-200',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    swatchClass: 'from-emerald-600 via-teal-500 to-cyan-400',
  },
  {
    id: 'ocean',
    label: 'Ocean Sky',
    cardClass: 'mti-theme-ocean border-sky-200',
    badgeClass: 'bg-sky-100 text-sky-900 border-sky-200',
    swatchClass: 'from-sky-600 via-blue-500 to-indigo-500',
  },
  {
    id: 'royal',
    label: 'Royal Gold',
    cardClass: 'mti-theme-royal border-indigo-200',
    badgeClass: 'bg-indigo-100 text-indigo-900 border-indigo-200',
    swatchClass: 'from-indigo-700 via-purple-600 to-amber-400',
  },
];

export function resolveProfileThemeMeta(theme?: string): ProfileThemeMeta {
  return (
    CUSTOM_PROFILE_THEMES.find((t) => t.id === theme) ?? CUSTOM_PROFILE_THEMES[0]
  );
}

export function loadLocalCustomProfiles(): SavedTraveler[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_CUSTOM_PROFILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedTraveler[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalCustomProfiles(profiles: SavedTraveler[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_CUSTOM_PROFILES_KEY, JSON.stringify(profiles));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadActiveCustomProfileId(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(LOCAL_ACTIVE_PROFILE_ID_KEY) || '';
  } catch {
    return '';
  }
}

export function saveActiveCustomProfileId(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (id) {
      window.localStorage.setItem(LOCAL_ACTIVE_PROFILE_ID_KEY, id);
    } else {
      window.localStorage.removeItem(LOCAL_ACTIVE_PROFILE_ID_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalGuestProfile(): Partial<UserProfile> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_GUEST_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Partial<UserProfile>) : null;
  } catch {
    return null;
  }
}

export function saveLocalGuestProfile(profile: Partial<UserProfile>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_GUEST_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}
