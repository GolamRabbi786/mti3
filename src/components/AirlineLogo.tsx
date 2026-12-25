import React, { useMemo, useState } from 'react';
import {
  countryCodeToFlag,
  findAirlineByCode,
  getAirlineLogoPaths,
  getFlagImageUrl,
  hasLocalAirlineLogo,
  resolveAirlineCodeForBooking,
} from '../lib/iataDirectory';

interface AirlineLogoProps {
  code: string;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  logoUrl?: string;
}

const SIZE_CLASSES: Record<NonNullable<AirlineLogoProps['size']>, string> = {
  xs: 'h-6 w-6 rounded-md p-0.5',
  sm: 'h-9 w-9 rounded-lg p-1',
  md: 'h-12 w-12 rounded-xl p-1',
  lg: 'h-14 w-14 rounded-xl p-1.5',
  xl: 'h-16 w-16 rounded-2xl p-1.5',
};

const CARRIER_PALETTES: Array<[string, string, string]> = [
  ['#00026E', '#1D4ED8', '#FCCD03'],
  ['#0F172A', '#0369A1', '#38BDF8'],
  ['#7C2D12', '#C2410C', '#FDE047'],
  ['#14532D', '#15803D', '#FEF08A'],
  ['#4C1D95', '#6D28D9', '#FDE68A'],
  ['#881337', '#BE123C', '#FCD34D'],
  ['#134E4A', '#0F766E', '#FDE047'],
];

function getCarrierPalette(code: string): [string, string, string] {
  const s = code || 'MT';
  const sum = s.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return CARRIER_PALETTES[sum % CARRIER_PALETTES.length];
}

export function AirlineLogo({ code, name, size = 'md', className = '', logoUrl }: AirlineLogoProps) {
  const cleanCode = useMemo(() => {
    const raw = (code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (/^[A-Z0-9]{2}$/.test(raw) && !['MT', 'GL'].includes(raw)) {
      return raw;
    }
    const resolved = resolveAirlineCodeForBooking({
      airlineCode: raw || code,
      airlineName: name,
      title: name,
      flightNumber: code,
    });
    if (resolved && resolved !== 'MT') return resolved;
    return raw.slice(0, 2) || 'MT';
  }, [code, name]);

  const safeRemoteLogo = useMemo(() => {
    if (!logoUrl || typeof logoUrl !== 'string') return '';
    const trimmed = logoUrl.trim();
    if (!trimmed.startsWith('https://')) return '';
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' ? parsed.toString() : '';
    } catch {
      return '';
    }
  }, [logoUrl]);

  const meta = findAirlineByCode(cleanCode);
  const paths = getAirlineLogoPaths(cleanCode);
  const isKnownLocal = hasLocalAirlineLogo(cleanCode);

  const fallbackTier: 'local' | 'proxy' | 'badge' = !cleanCode || cleanCode === 'MT'
    ? 'badge'
    : isKnownLocal
      ? 'local'
      : 'proxy';

  const initialTier: 'remote' | 'local' | 'proxy' | 'badge' = safeRemoteLogo ? 'remote' : fallbackTier;

  const [tier, setTier] = useState<'remote' | 'local' | 'proxy' | 'cdn1' | 'cdn2' | 'badge'>(initialTier);

  React.useEffect(() => {
    setTier(initialTier);
  }, [initialTier]);

  const src =
    tier === 'remote'
      ? safeRemoteLogo
      : tier === 'local'
        ? paths.local
        : tier === 'proxy'
          ? `/api/airline-logo/${cleanCode}`
          : tier === 'cdn1'
            ? paths.cdnPrimary
            : tier === 'cdn2'
              ? paths.cdnSecondary
              : '';

  const showImg = tier !== 'badge' && Boolean(src);
  const [c1, c2, accent] = getCarrierPalette(cleanCode);

  return (
    <div
      className={`mti-airline-badge inline-flex items-center justify-center shrink-0 overflow-hidden relative ${
        showImg
          ? 'bg-gradient-to-br from-white via-slate-50 to-blue-50/40 border border-slate-200/90 shadow-xs'
          : 'border border-white/25 shadow-xs'
      } ${SIZE_CLASSES[size]} ${className}`}
      style={!showImg ? { background: `linear-gradient(135deg, ${c1}, ${c2})` } : undefined}
      title={name || meta?.name || cleanCode}
    >
      {showImg ? (
        <img
          src={src}
          alt={name || meta?.name || cleanCode}
          className="h-full w-full object-contain relative z-10 transition-transform duration-200"
          referrerPolicy="no-referrer"
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth < 6 || img.naturalHeight < 6) {
              setTier((prev) =>
                prev === 'remote' ? fallbackTier : prev === 'local' ? 'proxy' : prev === 'proxy' ? 'badge' : 'badge',
              );
            }
          }}
          onError={() => {
            setTier((prev) =>
              prev === 'remote'
                ? fallbackTier
                : prev === 'local'
                  ? 'proxy'
                  : prev === 'proxy'
                    ? 'badge'
                    : prev === 'cdn1'
                      ? 'cdn2'
                      : 'badge',
            );
          }}
        />
      ) : (
        <svg
          viewBox="0 0 40 40"
          className="h-full w-full relative z-10"
          role="img"
          aria-label={name || meta?.name || cleanCode}
        >
          <path
            d="M8 31 L20 7 L31 7 L22 31 Z"
            fill={accent}
            opacity="0.24"
          />
          <path
            d="M6 25 L34 15 L25 26 Z"
            fill="#ffffff"
            opacity="0.28"
          />
          <text
            x="20"
            y="24.5"
            textAnchor="middle"
            fill="#FFFFFF"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
            fontWeight="900"
            fontSize="14"
            letterSpacing="0.5"
          >
            {cleanCode || 'MTI'}
          </text>
        </svg>
      )}
    </div>
  );
}

interface CountryFlagProps {
  countryCode?: string;
  countryName?: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function CountryFlag({
  countryCode = '',
  countryName = '',
  size = 'sm',
  className = '',
}: CountryFlagProps) {
  const clean = (countryCode || '').trim().toUpperCase();
  const [failed, setFailed] = useState(false);
  const url = getFlagImageUrl(clean);
  const dims = size === 'md' ? 'w-6 h-4' : 'w-5 h-3.5';

  if (!url || failed) {
    return (
      <span
        className={`mti-flag-badge items-center justify-center shrink-0 text-sm leading-none rounded-[3px] px-0.5 ${className}`}
        title={countryName || clean}
      >
        {countryCodeToFlag(clean)}
      </span>
    );
  }

  return (
    <span
      className={`mti-flag-badge ${dims} rounded-[3px] border border-slate-200/90 shrink-0 shadow-xs bg-slate-100 ${className}`}
      title={countryName || clean}
    >
      <img
        src={url}
        alt={countryName || clean}
        className="h-full w-full object-cover"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    </span>
  );
}
