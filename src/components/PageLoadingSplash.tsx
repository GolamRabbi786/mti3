import { motion } from 'motion/react';
import { Plane } from 'lucide-react';
import { MTIAirlineLogo } from './BrandEmblems.tsx';

interface PageLoadingSplashProps {
  companyName?: string;
  brandShortName?: string;
}

/**
 * Full-screen colorful animated splash screen displayed while the page boots and authenticates.
 */
export function PageLoadingSplash({
  companyName = 'Maliha Travels International',
  brandShortName = 'MTI',
}: PageLoadingSplashProps) {
  const displayCompany = companyName.replace(/\s*\(MTI\)\s*$/i, '').trim() || 'Maliha Travels International';

  return (
    <motion.div
      key="mti-page-loading-splash"
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.015 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className="fixed inset-0 z-[120] min-h-[100dvh] flex flex-col items-center justify-center p-5 sm:p-8 overflow-hidden bg-gradient-to-br from-[#f8fbff] via-[#eef6ff] to-[#fffbeb] select-none"
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={`${displayCompany} loading`}
    >
      {/* Subtle architectural sky-grid backdrop */}
      <div
        className="pointer-events-none absolute inset-0 opacity-65"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(37,99,235,0.055) 1px, transparent 1px), linear-gradient(to bottom, rgba(37,99,235,0.055) 1px, transparent 1px)',
          backgroundSize: '36px 36px',
          maskImage: 'radial-gradient(circle at 50% 45%, black 22%, transparent 78%)',
          WebkitMaskImage: 'radial-gradient(circle at 50% 45%, black 22%, transparent 78%)',
        }}
        aria-hidden="true"
      />

      {/* Ambient drifting multi-spectrum aurora glows */}
      <div
        className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-cyan-300/30 blur-3xl mti-splash-orb-a"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute top-1/3 -right-24 h-96 w-96 rounded-full bg-emerald-300/25 blur-3xl mti-splash-orb-b"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-24 left-1/4 h-80 w-80 rounded-full bg-amber-300/30 blur-3xl mti-splash-orb-a"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute top-1/4 left-1/2 -translate-x-1/2 h-72 w-72 rounded-full bg-indigo-400/18 blur-3xl mti-splash-orb-b"
        aria-hidden="true"
      />

      <div className="relative z-10 flex flex-col items-center text-center max-w-xl w-full">
        {/* Orbiting colorful ring & centerpiece animated brand card */}
        <motion.div
          initial={{ opacity: 0, y: 12, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="relative flex items-center justify-center py-6 px-4 sm:px-8"
        >
          {/* Outer colorful dotted orbital ellipse */}
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full mti-splash-halo-float"
            viewBox="0 0 420 180"
            fill="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="mtiSplashOrbitGrad" x1="20" y1="20" x2="400" y2="160" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#06B6D4" stopOpacity="0.65" />
                <stop offset="35%" stopColor="#2563EB" stopOpacity="0.5" />
                <stop offset="70%" stopColor="#FCCD03" stopOpacity="0.7" />
                <stop offset="100%" stopColor="#10B981" stopOpacity="0.6" />
              </linearGradient>
            </defs>
            <ellipse
              cx="210"
              cy="90"
              rx="186"
              ry="70"
              transform="rotate(-8 210 90)"
              stroke="url(#mtiSplashOrbitGrad)"
              strokeWidth="1.6"
              strokeDasharray="4 5"
            />
          </svg>

          {/* Animated floating jet badge along the lower orbit */}
          <motion.div
            animate={{ y: [0, -5, 0], x: [0, 4, 0], rotate: [-2, 4, -2] }}
            transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
            className="pointer-events-none absolute -bottom-1 right-6 sm:right-10 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-[#00026E] via-blue-600 to-cyan-500 text-[#FCCD03] shadow-lg ring-2 ring-white"
            aria-hidden="true"
          >
            <Plane className="h-4 w-4 -rotate-12" />
          </motion.div>

          {/* Colorful iridescent outer border frame around logo pill */}
          <div className="relative rounded-[1.75rem] p-[2px] bg-gradient-to-r from-[#00026E] via-[#2563EB] via-[#06B6D4] via-[#10B981] to-[#FCCD03] shadow-[0_22px_55px_-16px_rgba(37,99,235,0.38)] mti-splash-card-glow">
            <div className="relative rounded-[1.65rem] bg-gradient-to-br from-white/98 via-[#f6faff] to-[#fffef5] px-5 sm:px-7 py-3.5 sm:py-4 backdrop-blur-md">
              <MTILogoScaled shortName={brandShortName} />
            </div>
          </div>
        </motion.div>

        {/* Copy & Loading Indicator */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
          className="mt-4 space-y-2.5 px-2"
        >
          <p className="text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.22em] bg-gradient-to-r from-blue-700 via-cyan-600 to-amber-600 bg-clip-text text-transparent">
            Your Next Journey Awaits
          </p>

          <h1 className="font-['Plus_Jakarta_Sans'] text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight text-balance bg-gradient-to-r from-[#00026E] via-blue-700 via-cyan-700 to-indigo-800 bg-clip-text text-transparent">
            {displayCompany}
          </h1>

          <p className="text-xs sm:text-sm text-slate-600 font-medium">
            Flights, hotels, tours and visas — all in one place.
          </p>
        </motion.div>

        {/* Multi-Color Spectrum Runway Progress Bar */}
        <motion.div
          initial={{ opacity: 0, scaleX: 0.92 }}
          animate={{ opacity: 1, scaleX: 1 }}
          transition={{ duration: 0.35, delay: 0.14 }}
          className="mt-6 w-full max-w-[270px] sm:max-w-[320px]"
        >
          <div className="h-2 w-full rounded-full bg-white/90 border border-blue-200/75 p-0.5 shadow-inner mti-progress-track">
            <div className="h-full rounded-full bg-gradient-to-r from-[#00026E] via-[#06B6D4] via-[#10B981] via-[#FCCD03] to-[#F43F5E] mti-progress-bar" />
          </div>

          <div className="mt-3 flex items-center justify-center gap-2 text-xs font-bold text-[#00026E]/85">
            <span>Loading {displayCompany}</span>
            <span className="inline-flex items-center gap-1" aria-hidden="true">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-600 animate-bounce [animation-delay:-0.24s]" />
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-500 animate-bounce [animation-delay:-0.12s]" />
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-bounce" />
            </span>
          </div>
        </motion.div>
      </div>
    </motion.div>
  );
}

function MTILogoScaled({ shortName }: { shortName: string }) {
  return (
    <div className="scale-105 sm:scale-110 origin-center">
      <MTIAirlineLogo brandShortName={shortName} />
    </div>
  );
}
