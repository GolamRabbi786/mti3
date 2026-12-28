import React, { useEffect, useId, useState } from 'react';
import { motion } from 'motion/react';
import { Building2, CheckCircle2, Compass, KeyRound, Layers, Plane, Radio, ShieldCheck, Zap } from 'lucide-react';

export type ServiceEmblemId = 'flight' | 'hotel' | 'tour' | 'visa' | 'giftcard';
export type MotionMode = 'dynamic' | 'balanced' | 'calm';

const MOTION_STORAGE_KEY = 'mti_motion_mode';

export function getMotionMode(): MotionMode {
  if (typeof window === 'undefined') return 'dynamic';
  const stored = window.localStorage.getItem(MOTION_STORAGE_KEY);
  if (stored === 'balanced' || stored === 'calm' || stored === 'dynamic') return stored;
  return 'dynamic';
}

export function applyMotionMode(mode: MotionMode) {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.motion = mode;
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(MOTION_STORAGE_KEY, mode);
    } catch {
      // Ignore storage quota errors
    }
  }
}

interface MTIAirlineLogoProps {
  light?: boolean;
  compact?: boolean;
  headerResponsive?: boolean;
  brandShortName?: string;
}

/**
 * Flagship international airline-livery Maliha Travels International brand crest & wordmark.
 * Uses GPU-composited animations defined in index.css and responsive sizing so header links never overlap.
 */
export function MTIAirlineLogo({
  light = false,
  compact = false,
  headerResponsive = false,
  brandShortName = 'MTI',
}: MTIAirlineLogoProps) {
  const uid = useId().replace(/:/g, '');
  const crestGrad = `${uid}_crest`;
  const goldGrad = `${uid}_gold`;
  const rimGrad = `${uid}_rim`;
  const wingGrad = `${uid}_wing`;
  const skyArc = `${uid}_sky`;
  const tailGrad = `${uid}_tail`;
  const auroraGlow = `${uid}_aurora`;

  return (
    <span className="mti-logo-group inline-flex items-center gap-2 sm:gap-2.5 select-none group shrink-0">
      <span className="mti-logo-prism-ring relative inline-flex items-center justify-center shrink-0 rounded-2xl p-[2px]">
        <span
          className={`mti-crest-badge relative inline-flex items-center justify-center shrink-0 rounded-[14px] p-0.5 ${
            light
              ? 'bg-gradient-to-br from-[#0B1248] via-[#1E3A8A] to-[#0E7490]'
              : 'mti-crest-halo bg-gradient-to-br from-[#00026E] via-blue-700 to-cyan-600'
          }`}
        >
          <svg
            className={`${compact ? 'h-9 w-9 sm:h-10 sm:w-10' : 'h-9 w-9 sm:h-11 sm:w-11'} shrink-0 drop-shadow-sm transition-transform duration-300 group-hover:scale-[1.07]`}
            viewBox="0 0 72 72"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id={crestGrad} x1="6" y1="6" x2="66" y2="66" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor={light ? '#1E40AF' : '#00026E'} />
                <stop offset="46%" stopColor={light ? '#0F172A' : '#1D4ED8'} />
                <stop offset="78%" stopColor={light ? '#0C4A6E' : '#0E7490'} />
                <stop offset="100%" stopColor={light ? '#090D2E' : '#03083A'} />
              </linearGradient>
              <radialGradient id={auroraGlow} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(52 18) rotate(130) scale(38)">
                <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.55" />
                <stop offset="55%" stopColor="#EC4899" stopOpacity="0.24" />
                <stop offset="100%" stopColor="#00026E" stopOpacity="0" />
              </radialGradient>
              <linearGradient id={rimGrad} x1="8" y1="8" x2="64" y2="64" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="30%" stopColor="#FCCD03" />
                <stop offset="65%" stopColor="#34D399" />
                <stop offset="100%" stopColor="#F472B6" />
              </linearGradient>
              <linearGradient id={goldGrad} x1="10" y1="8" x2="62" y2="64" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FFF7AE" />
                <stop offset="45%" stopColor="#FCCD03" />
                <stop offset="100%" stopColor="#F59E0B" />
              </linearGradient>
              <linearGradient id={wingGrad} x1="14" y1="48" x2="58" y2="18" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#F59E0B" />
                <stop offset="45%" stopColor="#FCCD03" />
                <stop offset="75%" stopColor="#FEF08A" />
                <stop offset="100%" stopColor="#FFFFFF" />
              </linearGradient>
              <linearGradient id={tailGrad} x1="12" y1="54" x2="50" y2="12" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#06B6D4" stopOpacity="0.25" />
                <stop offset="50%" stopColor="#38BDF8" stopOpacity="0.5" />
                <stop offset="100%" stopColor="#34D399" stopOpacity="0.62" />
              </linearGradient>
              <linearGradient id={skyArc} x1="12" y1="50" x2="60" y2="14" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#34D399" stopOpacity="0.45" />
                <stop offset="42%" stopColor="#38BDF8" stopOpacity="0.95" />
                <stop offset="75%" stopColor="#FCCD03" stopOpacity="1" />
                <stop offset="100%" stopColor="#FFFFFF" stopOpacity="1" />
              </linearGradient>
            </defs>

            {/* Luxury Prism Aviation Shield */}
            <path
              d="M17 7H53C59.6 7 65 12.4 65 19V42.5C65 55.6 52.8 64.5 36 66.5C19.2 64.5 7 55.6 7 42.5V17C7 11.5 11.5 7 17 7Z"
              fill={light ? 'rgba(15,23,42,0.52)' : `url(#${crestGrad})`}
              stroke={`url(#${rimGrad})`}
              strokeWidth="2.5"
            />
            <path
              d="M17 9.5H53C58.2 9.5 62.5 13.8 62.5 19V42C62.5 53.7 51.3 61.9 36 63.9C20.7 61.9 9.5 53.7 9.5 42V17C9.5 12.9 12.9 9.5 17 9.5Z"
              fill={`url(#${auroraGlow})`}
            />

            {/* Swept Emerald-Azure Livery Ribbon */}
            <path
              d="M11 45.5C18 40 27 32 39 14L50 14C40 31 28.5 43.5 13.5 52C12 50 11.3 47.8 11 45.5Z"
              fill={`url(#${tailGrad})`}
            />

            {/* Counter-Rotating Multi-Tone Aviation Radar Rings */}
            <circle
              cx="36"
              cy="36"
              r="22.8"
              stroke="rgba(252,205,3,0.52)"
              strokeWidth="1.25"
              strokeDasharray="4 3.2"
              className="mti-orbit-spin"
            />
            <circle
              cx="36"
              cy="36"
              r="17.8"
              stroke="rgba(56,189,248,0.62)"
              strokeWidth="1.15"
              strokeDasharray="10 5"
              className="mti-orbit-reverse"
            />
            <ellipse
              cx="36"
              cy="36"
              rx="22.5"
              ry="9.4"
              transform="rotate(-26 36 36)"
              stroke={light ? 'rgba(186,230,253,0.5)' : 'rgba(255,255,255,0.42)'}
              strokeWidth="1.05"
            />

            {/* Faceted Twin-Wing Gold Airline "M" Monogram */}
            <path
              d="M16 47.5L24.8 25.8L32.2 37.5L40.2 23.2L51 19L44.2 31.8L38.2 44.8L32 42.4L24.8 35.8L20.5 47.5H16Z"
              fill={`url(#${wingGrad})`}
            />

            {/* Dual Spectrum Contrail Flight Arc */}
            <path
              d="M14 44.5C25.5 42.5 39.5 34.8 56 17"
              stroke={`url(#${skyArc})`}
              strokeWidth="2.6"
              strokeLinecap="round"
              className="mti-contrail-pulse"
            />
            <path
              d="M16.8 48.4C27.5 45.8 40.8 37.5 54.8 21.6"
              stroke="#67E8F9"
              strokeWidth="1.35"
              strokeLinecap="round"
              className="mti-contrail-flow"
            />

            {/* Climbing Flagship Jetliner + Pulsing Beacon */}
            <g className="mti-jet-cruise">
              <path
                d="M57 14.5L47.5 19.8L41.8 18.8L39.6 20.7L44.9 23.3L42.8 27.6L45 28.6L49.1 24.7L54.4 26.6L56.1 24.3L52.3 21.3L58.4 16C59.1 15.3 58.1 13.9 57 14.5Z"
                fill="#FFFFFF"
                stroke={light ? '#00026E' : '#0F172A'}
                strokeOpacity="0.24"
                strokeWidth="0.6"
                strokeLinejoin="round"
              />
              <circle cx="58.7" cy="14.4" r="2.3" fill={`url(#${goldGrad})`} className="mti-beacon-pulse" />
            </g>
          </svg>
        </span>
      </span>

      <span className="flex flex-col text-left leading-none whitespace-nowrap shrink-0">
        <span className="inline-flex items-center gap-1.5">
          <span
            className={`font-['Plus_Jakarta_Sans'] ${
              headerResponsive ? 'text-[14.5px] sm:text-[16.5px] xl:text-[18.5px]' : 'text-[15.5px] sm:text-[18.5px]'
            } font-black tracking-tight ${
              light ? 'mti-brand-text-light' : 'mti-brand-text-colorful'
            }`}
          >
            Maliha Travels
          </span>
          <span
            className={`mti-brand-pill-shimmer rounded-md px-1.5 py-0.5 font-mono text-[9.5px] sm:text-[10.5px] font-black tracking-wider border transition-transform duration-200 group-hover:scale-105 shadow-xs ${
              light
                ? 'text-[#00026E] border-[#FFE875]'
                : 'text-[#FCCD03] border-cyan-300/60'
            }`}
            data-light={light ? 'true' : 'false'}
          >
            {brandShortName || 'MTI'}
          </span>
        </span>
        {!compact && (
          <span
            className={`mt-1 inline-flex items-center gap-1.5 text-[8px] sm:text-[8.8px] font-extrabold uppercase ${
              headerResponsive
                ? 'tracking-[0.13em] xl:tracking-[0.2em]'
                : 'tracking-[0.14em] sm:tracking-[0.22em]'
            }`}
          >
            <span className={light ? 'text-[#FCCD03]' : 'mti-subtitle-colorful'}>
              International
            </span>
            <span
              className={`${headerResponsive ? 'hidden xl:inline-block' : 'hidden sm:inline-block'} h-[2px] w-3 rounded-full mti-subtitle-bar`}
              aria-hidden="true"
            />
            <span
              className={`${headerResponsive ? 'hidden xl:inline' : 'hidden sm:inline'} ${
                light ? 'text-cyan-200' : 'text-indigo-700'
              }`}
            >
              Airways &amp; Holidays
            </span>
          </span>
        )}
      </span>
    </span>
  );
}

/**
 * Official Maliha Travels International (MTI) PDF voucher brand logo image.
 */
export function MTIVoucherNavyLogo({
  showCaption = true,
  compact = false,
}: {
  showCaption?: boolean;
  compact?: boolean;
}) {
  return (
    <div className="inline-flex flex-col items-end select-none shrink-0">
      <div
        className={`relative overflow-hidden rounded-xl bg-white border border-slate-200/90 shadow-xs flex items-center justify-center px-1.5 py-0.5 ${
          compact ? 'w-20 h-12' : 'w-28 h-16'
        }`}
      >
        <img
          src="/assets/aistudio/file_0000000061f08208baf928e3d3de02f1_0a1a4fb9.png"
          alt="Maliha Travels International (MTI)"
          className="h-full w-full object-contain"
        />
      </div>
      {showCaption && (
        <span className="mt-1 text-[9.5px] font-extrabold text-[#0284C7] tracking-tight">
          Maliha Travels International (MTI)
        </span>
      )}
    </div>
  );
}

/**
 * MTI Club Limitless Rewards split dark-navy + crimson emblem from Page 1 of the voucher.
 */
export function MTIRewardsSplitBadge() {
  return (
    <div className="inline-flex items-center gap-2 rounded-lg bg-[#00026E] px-2.5 py-2 shadow-sm shrink-0">
      <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#DC2626] text-[10px] font-black text-white shadow-2xs">
        MTI
      </span>
      <span className="text-xs font-extrabold text-[#60A5FA] tracking-tight pr-0.5">
        rewards
      </span>
    </div>
  );
}

interface ServiceEmblemProps {
  id: ServiceEmblemId;
  active?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Custom multi-tone animated SVG emblems for Flight, Hotel, Tour, Visa, and Gift Card.
 */
export function ServiceEmblem({
  id,
  active = false,
  size = 'md',
  className = '',
}: ServiceEmblemProps) {
  const uid = useId().replace(/:/g, '');
  const boxSize =
    size === 'sm' ? 'h-6 w-6' : size === 'lg' ? 'h-10 w-10' : 'h-7 w-7 sm:h-8 sm:w-8';

  return (
    <span
      className={`mti-svc-emblem ${active ? 'mti-svc-active' : ''} inline-flex items-center justify-center rounded-xl transition-transform duration-200 ${
        size === 'sm' ? 'p-0.5' : 'p-1'
      } ${
        active
          ? 'bg-[#00026E]/8 shadow-xs'
          : 'bg-slate-100/80 group-hover:bg-[#00026E]/6'
      } ${className}`}
      aria-hidden="true"
    >
      {id === 'flight' && (
        <svg className={boxSize} viewBox="0 0 36 36" fill="none">
          <defs>
            <linearGradient id={`${uid}_flBg`} x1="4" y1="28" x2="32" y2="6" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0284C7" />
              <stop offset="100%" stopColor="#00026E" />
            </linearGradient>
          </defs>
          <path
            d="M5 26C10.5 21.5 22.5 21 31 26"
            stroke="#93C5FD"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M6.5 24C12 18.5 20.5 14 29 10.5"
            stroke="#FCCD03"
            strokeWidth="1.7"
            strokeDasharray="2.5 2.5"
            strokeLinecap="round"
            className="mti-svc-contrail"
          />
          <g className="mti-svc-flight-plane">
            <path
              d="M28.5 8.5L21 12.6L14.8 11.2L12.6 13.1L18.2 15.8L15.4 20.5L12.1 20L10.7 21.6L14.7 23.1L16.3 26.9L17.9 25.5L17.6 22.2L22.2 19.2L25.1 24.5L27.1 22.2L25.4 16.2L29.6 10.1C30.2 9.2 29.4 8 28.5 8.5Z"
              fill={`url(#${uid}_flBg)`}
              stroke="#FFFFFF"
              strokeWidth="0.9"
              strokeLinejoin="round"
            />
            <circle cx="29.5" cy="8.5" r="1.6" fill="#FCCD03" />
          </g>
        </svg>
      )}

      {id === 'hotel' && (
        <svg className={boxSize} viewBox="0 0 36 36" fill="none">
          <rect x="4" y="29.5" width="28" height="2" rx="1" fill="#CBD5E1" />
          <rect x="6" y="15" width="7" height="15" rx="1.5" fill="#1E3A8A" />
          <rect x="23" y="17" width="7" height="13" rx="1.5" fill="#1E3A8A" />
          <g className="mti-svc-hotel-lift">
            <rect x="11.5" y="8" width="13" height="22" rx="2" fill="#00026E" stroke="#FCCD03" strokeWidth="1.2" />
            <path d="M15.5 8L18 4.2L20.5 8H15.5Z" fill="#FCCD03" />
            <rect x="14" y="11" width="2.8" height="2.4" rx="0.6" fill="#FCCD03" className="mti-svc-win-1" />
            <rect x="19.2" y="11" width="2.8" height="2.4" rx="0.6" fill="#FDE047" className="mti-svc-win-2" />
            <rect x="14" y="15.5" width="2.8" height="2.4" rx="0.6" fill="#FDE047" className="mti-svc-win-2" />
            <rect x="19.2" y="15.5" width="2.8" height="2.4" rx="0.6" fill="#FCCD03" className="mti-svc-win-1" />
            <rect x="14" y="20" width="2.8" height="2.4" rx="0.6" fill="#FCCD03" className="mti-svc-win-1" />
            <rect x="19.2" y="20" width="2.8" height="2.4" rx="0.6" fill="#FDE047" className="mti-svc-win-2" />
            <path d="M15.6 30V25.8C15.6 24.6 16.7 23.6 18 23.6C19.3 23.6 20.4 24.6 20.4 25.8V30H15.6Z" fill="#FCCD03" />
          </g>
          <rect x="8.2" y="18" width="2" height="2" rx="0.4" fill="#93C5FD" />
          <rect x="8.2" y="22.5" width="2" height="2" rx="0.4" fill="#93C5FD" />
          <rect x="25.8" y="20" width="2" height="2" rx="0.4" fill="#93C5FD" />
          <rect x="25.8" y="24" width="2" height="2" rx="0.4" fill="#93C5FD" />
        </svg>
      )}

      {id === 'tour' && (
        <svg className={boxSize} viewBox="0 0 36 36" fill="none">
          <g className="mti-svc-compass-spin">
            <circle cx="24" cy="11" r="4.8" fill="#FCCD03" />
            <path
              d="M24 4.2V5.6M24 16.4V17.8M17.2 11H18.6M29.4 11H30.8M19.2 6.2L20.2 7.2M27.8 14.8L28.8 15.8M28.8 6.2L27.8 7.2M20.2 14.8L19.2 15.8"
              stroke="#F59E0B"
              strokeWidth="1.3"
              strokeLinecap="round"
            />
          </g>
          <path d="M5 26.5L13.5 14L20.5 23.2L24.2 18.8L31 26.5H5Z" fill="#00026E" />
          <path d="M13.5 14L16.3 18.2L14 17.5L12.5 19L10.8 17.8L13.5 14Z" fill="#E0F2FE" />
          <path
            d="M5 29C7.5 27.6 10 27.6 12.5 29C15 30.4 17.5 30.4 20 29C22.5 27.6 25 27.6 27.5 29C29 29.8 30.2 29.8 31.5 29"
            stroke="#0284C7"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <g className="mti-svc-pin-bounce">
            <path
              d="M11 6C8.8 6 7 7.8 7 10C7 13 11 16.8 11 16.8C11 16.8 15 13 15 10C15 7.8 13.2 6 11 6Z"
              fill="#EF4444"
              stroke="#FFFFFF"
              strokeWidth="1"
            />
            <circle cx="11" cy="10" r="1.5" fill="#FFFFFF" />
          </g>
        </svg>
      )}

      {id === 'visa' && (
        <svg className={boxSize} viewBox="0 0 36 36" fill="none">
          <rect x="6" y="7" width="18" height="23" rx="2.5" fill="#00026E" stroke="#FCCD03" strokeWidth="1.2" />
          <circle cx="15" cy="15.5" r="4.2" stroke="#FCCD03" strokeWidth="1.2" />
          <ellipse cx="15" cy="15.5" rx="2" ry="4.2" stroke="#FCCD03" strokeWidth="1" />
          <line x1="10.8" y1="15.5" x2="19.2" y2="15.5" stroke="#FCCD03" strokeWidth="1" />
          <rect x="11" y="22.2" width="8" height="1.6" rx="0.8" fill="#FCCD03" />
          <rect x="12.5" y="25.2" width="5" height="1.3" rx="0.65" fill="#93C5FD" />
          <g className="mti-svc-visa-stamp">
            <circle cx="24.8" cy="22.8" r="6.8" fill="#10B981" stroke="#FFFFFF" strokeWidth="1.4" />
            <path
              d="M21.8 22.8L23.9 24.9L28 20.6"
              stroke="#FFFFFF"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </svg>
      )}

      {id === 'giftcard' && (
        <svg className={boxSize} viewBox="0 0 36 36" fill="none">
          <defs>
            <linearGradient id={`${uid}_gcCard`} x1="4" y1="10" x2="32" y2="28" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#00026E" />
              <stop offset="60%" stopColor="#1D4ED8" />
              <stop offset="100%" stopColor="#0284C7" />
            </linearGradient>
          </defs>
          <g className="mti-svc-gift-float">
            <rect
              x="4.5"
              y="11"
              width="27"
              height="18"
              rx="3"
              fill={`url(#${uid}_gcCard)`}
              stroke="#FCCD03"
              strokeWidth="1.3"
            />
            <rect x="16.3" y="11" width="3.4" height="18" fill="#FCCD03" />
            <rect x="4.5" y="18.3" width="27" height="3.4" fill="#FCCD03" />
            <path
              d="M18 11C15.8 11 13 9.7 13 7.8C13 6.5 14.3 5.8 15.6 6.4C16.9 7 17.7 9 18 11Z"
              fill="#FDE047"
              stroke="#D97706"
              strokeWidth="0.9"
            />
            <path
              d="M18 11C20.2 11 23 9.7 23 7.8C23 6.5 21.7 5.8 20.4 6.4C19.1 7 18.3 9 18 11Z"
              fill="#FDE047"
              stroke="#D97706"
              strokeWidth="0.9"
            />
            <path
              d="M8.5 14.5H12.5M23.5 25.2H27.5"
              stroke="#FFFFFF"
              strokeWidth="1.4"
              strokeLinecap="round"
              className="mti-svc-shimmer"
            />
          </g>
        </svg>
      )}
    </span>
  );
}

interface InlineSpinnerProps {
  size?: 'xs' | 'sm' | 'md';
  tone?: 'navy' | 'white' | 'gold';
}

/**
 * Dual-ring aviation spinner for processing/saving/confirming button states.
 */
export function InlineSpinner({ size = 'sm', tone = 'white' }: InlineSpinnerProps) {
  const dims = size === 'xs' ? 'h-3 w-3' : size === 'md' ? 'h-5 w-5' : 'h-4 w-4';
  const strokePrimary =
    tone === 'navy' ? '#00026E' : tone === 'gold' ? '#FCCD03' : '#FFFFFF';
  const strokeTrack =
    tone === 'navy'
      ? 'rgba(0, 2, 110, 0.2)'
      : tone === 'gold'
        ? 'rgba(252, 205, 3, 0.25)'
        : 'rgba(255, 255, 255, 0.25)';

  return (
    <svg
      className={`${dims} shrink-0 mti-orbit-fast`}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" stroke={strokeTrack} strokeWidth="2.6" />
      <path
        d="M12 3A9 9 0 0 1 21 12"
        stroke={strokePrimary}
        strokeWidth="2.8"
        strokeLinecap="round"
      />
      <circle cx="21" cy="12" r="1.5" fill="#FCCD03" />
    </svg>
  );
}

interface AviationLoaderProps {
  title: string;
  subtitle?: string;
  mode?: 'flight' | 'hotel' | 'admin' | 'payment' | 'general';
  showSkeletons?: boolean;
  compact?: boolean;
  engineLabel?: string;
}

/**
 * Bespoke animated loader with orbiting radar rings, multi-stage APIHiver/GDS/NDC/Sabre telemetry steps, and shimmer cards.
 */
export function AviationLoader({
  title,
  subtitle,
  mode = 'flight',
  showSkeletons = true,
  compact = false,
  engineLabel,
}: AviationLoaderProps) {
  const [activeStage, setActiveStage] = useState(0);

  useEffect(() => {
    setActiveStage(0);
    const t1 = window.setTimeout(() => setActiveStage(1), 240);
    const t2 = window.setTimeout(() => setActiveStage(2), 540);
    const t3 = window.setTimeout(() => setActiveStage(3), 880);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [title, mode]);

  const Icon =
    mode === 'hotel'
      ? Building2
      : mode === 'payment'
        ? ShieldCheck
        : mode === 'admin'
          ? Compass
          : Plane;

  const stages =
    mode === 'hotel'
      ? [
          { code: '01', label: 'Key Pool Check', sub: 'Primary & backup keys', icon: KeyRound },
          { code: '02', label: 'City & Geo Match', sub: 'Destination coordinates', icon: Compass },
          { code: '03', label: 'Room & Rate Sync', sub: 'Refundable & breakfast', icon: Building2 },
          { code: '04', label: 'Net Tariff Ready', sub: 'Instant confirmation', icon: CheckCircle2 },
        ]
      : [
          { code: '01', label: 'API Key Pool', sub: 'Auto-failover check', icon: KeyRound },
          { code: '02', label: 'ICAO & Carriers', sub: 'APIHiver resolution', icon: Radio },
          { code: '03', label: 'Sabre · NDC · GDS', sub: '3-channel comparison', icon: Layers },
          { code: '04', label: 'Fare Lock Ready', sub: 'Lowest RBD priced', icon: Zap },
        ];

  return (
    <div className="space-y-4">
      <div
        className={`relative overflow-hidden rounded-3xl bg-gradient-to-br from-white via-[#f3f8ff] to-[#fffbeb] border border-blue-200/80 shadow-[0_18px_40px_-20px_rgba(0,2,110,0.28)] text-center ${
          compact ? 'p-6' : 'p-7 sm:p-9'
        }`}
        aria-busy="true"
        aria-live="polite"
      >
        <div className="mti-colorful-top-ribbon -mx-7 sm:-mx-9 -mt-7 sm:-mt-9 mb-6" aria-hidden="true" />
        <div className="mb-4 flex justify-center">
          <div className="inline-flex items-center rounded-2xl border border-blue-200/75 bg-white/90 px-4 py-1.5 shadow-2xs">
            <MTIAirlineLogo compact />
          </div>
        </div>

        {/* Radar Ring & Orbiting Icon */}
        <div className="relative mx-auto flex h-20 w-20 items-center justify-center">
          <span
            className="absolute inset-0 rounded-full border-2 border-[#FCCD03]/60 mti-radar-ping"
            aria-hidden="true"
          />
          <span
            className="absolute inset-1 rounded-full border border-cyan-500/35 mti-radar-ping-delay"
            aria-hidden="true"
          />
          <svg
            className="absolute inset-0 h-20 w-20 mti-orbit-fast"
            viewBox="0 0 80 80"
            fill="none"
            aria-hidden="true"
          >
            <circle
              cx="40"
              cy="40"
              r="34"
              stroke="rgba(37, 99, 235, 0.16)"
              strokeWidth="2"
              strokeDasharray="6 6"
            />
            <path
              d="M40 6A34 34 0 0 1 74 40"
              stroke="#06B6D4"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            <circle cx="74" cy="40" r="3.5" fill="#FCCD03" stroke="#00026E" strokeWidth="1.2" />
          </svg>
          <div className="relative z-10 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#00026E] via-blue-700 to-cyan-600 text-[#FCCD03] shadow-md">
            <Icon className="h-6 w-6 mti-jet-cruise" />
          </div>
        </div>

        <p className="mt-4 text-sm sm:text-base font-extrabold bg-gradient-to-r from-[#00026E] via-blue-700 to-cyan-700 bg-clip-text text-transparent">
          {title}
        </p>
        {subtitle && <p className="mt-1 text-xs text-slate-600 max-w-lg mx-auto">{subtitle}</p>}
        {engineLabel && (
          <p className="mt-1 text-[11px] font-mono font-semibold text-indigo-700/90">
            {engineLabel}
          </p>
        )}

        {/* Smooth Indeterminate Aviation Runway Track */}
        <div className="mt-4 mx-auto max-w-md h-2 rounded-full bg-white/90 border border-blue-200/70 p-0.5 mti-progress-track">
          <div className="h-full rounded-full bg-gradient-to-r from-[#00026E] via-[#06B6D4] via-[#10B981] via-[#FCCD03] to-[#F43F5E] mti-progress-bar" />
        </div>

        {/* Multi-Stage Live Execution Telemetry Strip */}
        {!compact && (
          <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2 max-w-2xl mx-auto text-left">
            {stages.map((st, idx) => {
              const StIcon = st.icon;
              const isReached = activeStage >= idx;
              const isCurrent = activeStage === idx;
              return (
                <motion.div
                  key={st.code}
                  initial={{ opacity: 0.55, y: 4 }}
                  animate={{
                    opacity: isReached ? 1 : 0.62,
                    y: isCurrent ? -1 : 0,
                    scale: isCurrent ? 1.02 : 1,
                  }}
                  transition={{ duration: 0.22, ease: 'easeOut' }}
                  className={`rounded-xl border px-3 py-2 transition-colors ${
                    isCurrent
                      ? 'border-[#00026E] bg-[#00026E]/[0.04]'
                      : isReached
                        ? 'border-emerald-200 bg-emerald-50/50'
                        : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[10px] font-extrabold text-slate-500">{st.code}</span>
                    <StIcon
                      className={`h-3.5 w-3.5 ${
                        isCurrent
                          ? 'text-[#00026E]'
                          : isReached
                            ? 'text-emerald-700'
                            : 'text-slate-400'
                      }`}
                    />
                  </div>
                  <p className="mt-1 text-[11px] font-extrabold text-[#00026E] truncate">{st.label}</p>
                  <p className="text-[10px] text-slate-500 truncate">{st.sub}</p>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {showSkeletons && (
        <div className="space-y-3">
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="rounded-xl bg-white border border-slate-200 p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-center"
            >
              <div className="md:col-span-3 flex items-center gap-3">
                <div className="h-12 w-12 rounded-xl mti-shimmer-line shrink-0" />
                <div className="space-y-2 flex-1">
                  <div className="h-3.5 w-24 rounded mti-shimmer-line" />
                  <div className="h-2.5 w-16 rounded mti-shimmer-line" />
                </div>
              </div>
              <div className="md:col-span-6 space-y-2">
                <div className="h-4 w-full rounded mti-shimmer-line" />
                <div className="h-3 w-3/4 rounded mti-shimmer-line" />
              </div>
              <div className="md:col-span-3 flex md:flex-col items-center md:items-end justify-between gap-2">
                <div className="h-5 w-24 rounded mti-shimmer-line" />
                <div className="h-9 w-28 rounded-xl mti-shimmer-line" />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
