import React, { useMemo, useState } from 'react';
import {
  countryCodeToFlag,
  findAirlineByCode,
  getAirlineLogoPaths,
  getFlagImageUrl,
  hasLocalAirlineLogo,
  hasLocalSvgAirlineLogo,
  resolveAirlineCodeForBooking,
} from '../lib/iataDirectory';

interface AirlineLogoProps {
  code: string;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  logoUrl?: string;
}

const AIRLINE_LOGO_CACHE_BUST = '2026';

const SIZE_CLASSES: Record<NonNullable<AirlineLogoProps['size']>, string> = {
  xs: 'h-7 w-7 rounded-lg p-0.5',
  sm: 'h-11 w-11 rounded-xl p-1',
  md: 'h-14 w-14 rounded-xl p-1.5',
  lg: 'h-16 w-16 rounded-2xl p-1.5',
  xl: 'h-20 w-20 rounded-2xl p-2',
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

type LogoTier = 'remote' | 'localSvg' | 'localPng' | 'proxy' | 'cdn1' | 'cdn2' | 'badge';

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
    if (cleanCode === '2A') return '';
    if (!logoUrl || typeof logoUrl !== 'string') return '';
    const trimmed = logoUrl.trim();
    if (!trimmed.startsWith('https://')) return '';
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === 'https:' ? parsed.toString() : '';
    } catch {
      return '';
    }
  }, [logoUrl, cleanCode]);

  const meta = findAirlineByCode(cleanCode);
  const paths = getAirlineLogoPaths(cleanCode);
  const hasSvg = hasLocalSvgAirlineLogo(cleanCode);
  const hasLocal = hasLocalAirlineLogo(cleanCode);
  const isAirAstra = cleanCode === '2A';

  const tierSequence = useMemo<LogoTier[]>(() => {
    if (!cleanCode || cleanCode === 'MT') return ['badge'];
    const seq: LogoTier[] = [];
    if (hasSvg) seq.push('localSvg');
    if (safeRemoteLogo) seq.push('remote');
    if (hasLocal && !isAirAstra) seq.push('localPng');
    seq.push('proxy');
    if (!isAirAstra) {
      seq.push('cdn1');
      seq.push('cdn2');
    }
    seq.push('badge');
    return seq;
  }, [cleanCode, hasSvg, safeRemoteLogo, hasLocal, isAirAstra]);

  const [tierIndex, setTierIndex] = useState(0);

  React.useEffect(() => {
    setTierIndex(0);
  }, [cleanCode, safeRemoteLogo]);

  const tier: LogoTier = tierSequence[Math.min(tierIndex, tierSequence.length - 1)] || 'badge';

  const advanceTier = React.useCallback(() => {
    setTierIndex((prev) => Math.min(prev + 1, tierSequence.length - 1));
  }, [tierSequence.length]);

  const src =
    tier === 'localSvg'
      ? `${paths.localSvg}?v=${AIRLINE_LOGO_CACHE_BUST}`
      : tier === 'remote'
        ? safeRemoteLogo
        : tier === 'localPng'
          ? `/assets/airlines/${cleanCode}.png?v=${AIRLINE_LOGO_CACHE_BUST}`
          : tier === 'proxy'
            ? `/api/airline-logo/${cleanCode}?v=${AIRLINE_LOGO_CACHE_BUST}`
            : tier === 'cdn1'
              ? paths.cdnPrimary
              : tier === 'cdn2'
                ? paths.cdnSecondary
                : '';

  const showImg = tier !== 'badge' && Boolean(src);
  const [c1, c2, accent] = getCarrierPalette(cleanCode);

  return (
    <div
      className={`mti-airline-badge mti-airline-pop inline-flex items-center justify-center shrink-0 overflow-hidden relative ${
        showImg
          ? 'bg-gradient-to-br from-white via-slate-50 to-sky-50/70 border border-slate-200/90 shadow-sm'
          : 'border border-white/30 shadow-sm'
      } ${SIZE_CLASSES[size]} ${className}`}
      style={!showImg ? { background: `linear-gradient(135deg, ${c1}, ${c2})` } : undefined}
      title={name || meta?.name || cleanCode}
    >
      {showImg ? (
        <img
          src={src}
          alt={name || meta?.name || cleanCode}
          className="mti-airline-img h-full w-full object-contain relative z-10"
          referrerPolicy="no-referrer"
          loading="lazy"
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              if (img.naturalWidth < 6 || img.naturalHeight < 6) {
                advanceTier();
              }
            }
          }}
          onError={advanceTier}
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
