import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Award,
  Bookmark,
  Briefcase,
  Globe2,
  MessageSquare,
  MoreVertical,
  Plus,
  Receipt,
  ShieldCheck,
  Sparkles,
  Star,
  User as UserIcon,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { MTIAirlineLogo, ServiceEmblem, type ServiceEmblemId } from './BrandEmblems.tsx';

export type AppRoute =
  | 'home'
  | 'flights'
  | 'flight_checkout'
  | 'hotels'
  | 'hotel_details'
  | 'hotel_checkout'
  | 'tours'
  | 'tour_details'
  | 'visa'
  | 'giftcard'
  | 'payment'
  | 'deposit'
  | 'payments'
  | 'profile'
  | 'bookings'
  | 'saved'
  | 'reviews'
  | 'staff'
  | 'manager'
  | 'admin';

export type ProfileSection = 'personal' | 'wallet' | 'travelers' | 'settings';

interface TopNavProps {
  activeRoute: AppRoute;
  activeServiceTab: 'flight' | 'hotel' | 'tour' | 'visa' | 'giftcard';
  onNavigate: (
    route: AppRoute,
    opts?: {
      serviceTab?: 'flight' | 'hotel' | 'tour' | 'visa' | 'giftcard';
      profileSection?: ProfileSection;
      depositAmountUsd?: number;
    },
  ) => void;
  onOpenChat: () => void;
  onOpenAuth: (mode?: 'signin' | 'signup') => void;
}

export function MTILogo({
  light = false,
  compact = false,
  headerResponsive = false,
  brandShortName = 'MTI',
}: {
  light?: boolean;
  compact?: boolean;
  headerResponsive?: boolean;
  brandShortName?: string;
}) {
  return (
    <MTIAirlineLogo
      light={light}
      compact={compact}
      headerResponsive={headerResponsive}
      brandShortName={brandShortName}
    />
  );
}

export function TopNav({
  activeRoute,
  activeServiceTab,
  onNavigate,
  onOpenChat,
  onOpenAuth,
}: TopNavProps) {
  const {
    firebaseUser,
    userProfile,
    walletBalance,
    isAdmin,
    isManager,
    isStaff,
    isApprovedAgent,
    isPendingAgent,
    currency,
    setCurrency,
    formatPrice,
    settings,
    signOut,
  } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);

  const allNavTabs: {
    id: ServiceEmblemId;
    label: string;
    targetRoute: AppRoute;
    enabled: boolean;
  }[] = [
    { id: 'flight', label: 'Flight', targetRoute: 'home', enabled: settings.enableFlights !== false },
    { id: 'hotel', label: 'Hotel', targetRoute: 'home', enabled: settings.enableHotels !== false },
    { id: 'tour', label: 'Tour', targetRoute: 'home', enabled: settings.enableTours !== false },
    { id: 'visa', label: 'Visa', targetRoute: 'visa', enabled: settings.enableVisa !== false },
    { id: 'giftcard', label: 'Gift Card', targetRoute: 'giftcard', enabled: settings.enableGiftCards !== false },
  ];
  const navTabs = allNavTabs.filter((t) => t.enabled);

  const isServiceActive = (id: string) => {
    if (id === 'visa') return activeRoute === 'visa';
    if (id === 'giftcard') return activeRoute === 'giftcard';
    if (id === 'flight') return activeRoute === 'flights' || activeRoute === 'flight_checkout' || (activeRoute === 'home' && activeServiceTab === 'flight');
    if (id === 'hotel') return activeRoute === 'hotels' || activeRoute === 'hotel_details' || activeRoute === 'hotel_checkout' || (activeRoute === 'home' && activeServiceTab === 'hotel');
    if (id === 'tour') return activeRoute === 'tours' || activeRoute === 'tour_details' || (activeRoute === 'home' && activeServiceTab === 'tour');
    return false;
  };

  const initials = (userProfile?.displayName || firebaseUser?.email || 'MT')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const avatarText =
    userProfile?.avatarBadge && userProfile.avatarBadge !== 'MTI'
      ? userProfile.avatarBadge.slice(0, 4).toUpperCase()
      : initials;

  return (
    <>
      {settings.announcementBanner && (
        <div className="bg-gradient-to-r from-[#00026E] via-indigo-700 to-cyan-700 text-white text-xs font-semibold py-1.5 px-4 text-center">
          <span>{settings.announcementBanner}</span>
        </div>
      )}

      <div className="sticky top-0 z-40">
        <div className="mti-colorful-top-ribbon" />
        <header className="mti-topbar-colorful border-b border-blue-200/70 shadow-[0_6px_22px_-8px_rgba(37,99,235,0.22)]">
        <div className="max-w-[1280px] mx-auto px-3 sm:px-5 xl:px-6 h-16 flex items-center justify-between gap-2 lg:gap-3">
          <button
            type="button"
            onClick={() => onNavigate('home', { serviceTab: 'flight' })}
            className="shrink-0 focus:outline-none cursor-pointer"
            aria-label="Maliha Travels International Home"
          >
            <MTILogo headerResponsive brandShortName={settings.brandShortName} />
          </button>

          <nav className="hidden md:flex items-center gap-0.5 lg:gap-1 xl:gap-2 min-w-0" aria-label="Travel Services">
            {navTabs.map((tab) => {
              const active = isServiceActive(tab.id);
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (tab.id === 'visa') onNavigate('visa');
                    else if (tab.id === 'giftcard') onNavigate('giftcard');
                    else onNavigate('home', { serviceTab: tab.id });
                  }}
                  className={`mti-option-card group flex items-center gap-1.5 xl:gap-2 px-2.5 lg:px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer border ${
                    active
                      ? 'text-[#00026E] border-blue-400/75 bg-gradient-to-r from-blue-500/15 via-cyan-400/15 to-amber-300/22 shadow-xs'
                      : 'text-slate-700 border-transparent hover:border-blue-200/80 hover:text-[#00026E] hover:bg-gradient-to-r hover:from-blue-50/90 hover:to-amber-50/80'
                  }`}
                >
                  <ServiceEmblem id={tab.id} active={active} size="sm" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 xl:gap-2.5 shrink-0">

            <button
              type="button"
              onClick={() => setCurrency(currency === 'BDT' ? 'USD' : 'BDT')}
              className="mti-option-card hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-blue-200/80 bg-gradient-to-r from-white via-blue-50/70 to-amber-50/70 text-xs font-bold text-[#00026E] whitespace-nowrap shrink-0 cursor-pointer"
              title="Switch Currency"
            >
              <Globe2 className="h-3.5 w-3.5 text-blue-600" />
              <span>{currency}</span>
            </button>

            <button
              type="button"
              onClick={onOpenChat}
              aria-label="Live Support Chat"
              className="mti-option-card inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-cyan-200/70 bg-gradient-to-r from-cyan-50/75 to-blue-50/75 text-xs font-bold text-[#00026E] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <MessageSquare className="h-4 w-4 text-cyan-700" />
              <span className="hidden xl:inline">Chat</span>
            </button>

            {firebaseUser ? (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onNavigate('profile', { profileSection: 'wallet' })}
                  className="mti-option-card hidden md:inline-flex items-center gap-1.5 rounded-xl border border-emerald-300/80 bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 px-2.5 py-1.5 text-[11px] font-extrabold text-emerald-900 whitespace-nowrap shrink-0 cursor-pointer"
                  title="Main Balance & Advance Deposit"
                >
                  <Wallet className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="tabular-nums">{formatPrice(walletBalance)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('profile', { profileSection: 'personal' })}
                  className="mti-option-card inline-flex items-center gap-2 rounded-xl border border-blue-200/80 bg-gradient-to-r from-blue-50/90 via-indigo-50/80 to-amber-50/70 px-2.5 py-1 text-xs font-semibold text-[#00026E] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {userProfile?.avatarUrl && !avatarBroken ? (
                    <img
                      src={userProfile.avatarUrl}
                      alt={userProfile.displayName || 'Profile'}
                      onError={() => setAvatarBroken(true)}
                      className="h-6 w-6 rounded-full object-cover ring-2 ring-[#FCCD03]/80 shrink-0"
                    />
                  ) : (
                    <span className="h-6 min-w-6 px-1 rounded-full bg-gradient-to-r from-[#00026E] to-indigo-700 text-[#FCCD03] flex items-center justify-center text-[10px] font-bold">
                      {avatarText}
                    </span>
                  )}
                  <span className="hidden xl:inline max-w-[100px] truncate">
                    {userProfile?.displayName || 'Account'}
                  </span>
                  {isApprovedAgent && (
                    <span className="hidden sm:inline-flex rounded-md bg-gradient-to-r from-amber-400 to-orange-400 px-1.5 py-0.5 text-[9px] font-extrabold text-[#00026E] uppercase">
                      Agent
                    </span>
                  )}
                  {isPendingAgent && (
                    <span className="hidden sm:inline-flex rounded-md bg-amber-100 border border-amber-300 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-800 uppercase">
                      Pending
                    </span>
                  )}
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenAuth('signin')}
                  className="mti-btn-colorful rounded-xl bg-gradient-to-r from-[#00026E] via-blue-700 to-indigo-700 px-3 sm:px-3.5 py-1.5 sm:py-2 text-xs font-bold text-white whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('signup')}
                  className="mti-btn-colorful hidden lg:inline-flex rounded-xl bg-gradient-to-r from-[#FCCD03] via-amber-400 to-orange-400 px-3.5 py-2 text-xs font-extrabold text-[#00026E] whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
                >
                  Sign Up
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              className="mti-btn-colorful relative p-2 rounded-xl border border-blue-300/80 bg-gradient-to-br from-blue-50 via-cyan-50/90 to-amber-50/90 text-[#00026E] shadow-2xs transition-all cursor-pointer shrink-0"
              aria-label="Open 3-dot menu"
              title="Menu, Admin & Account Options"
            >
              {drawerOpen ? <X className="h-5 w-5" /> : <MoreVertical className="h-5 w-5 text-[#00026E]" />}
              {!drawerOpen && (isAdmin || isManager || isStaff) && (
                <span
                  className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-gradient-to-r from-indigo-600 to-cyan-500 ring-2 ring-white mti-processing-dot"
                  aria-hidden="true"
                />
              )}
            </button>
          </div>
        </div>
        </header>
      </div>

      {/* MTI Mega Menu Drawer (Portaled above all stages) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {drawerOpen && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="fixed inset-0 z-[80] bg-slate-950/50 backdrop-blur-xs"
                onClick={() => setDrawerOpen(false)}
              >
                <motion.div
                  initial={{ opacity: 0, y: -16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -14 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                  className="mti-popover-colorful max-h-[calc(100dvh-1rem)] overflow-y-auto rounded-b-3xl border-b border-blue-200/80 shadow-2xl"
                  onClick={(e) => e.stopPropagation()}
                >
            <div className="mti-colorful-top-ribbon" />
            <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between border-b border-blue-200/60">
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onNavigate('home', { serviceTab: 'flight' });
                }}
                className="cursor-pointer"
              >
                <MTILogo brandShortName={settings.brandShortName} />
              </button>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setCurrency(currency === 'BDT' ? 'USD' : 'BDT')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 text-xs font-bold text-[#00026E] cursor-pointer"
                >
                  <Globe2 className="h-3.5 w-3.5" />
                  <span>Currency: {currency}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
                  aria-label="Close menu"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {(isAdmin || isManager || isStaff) && (
              <div className="max-w-[1280px] mx-auto px-4 sm:px-6 pt-5">
                <div className="rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-indigo-50 via-blue-50/90 to-cyan-50/90 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
                  <div className="flex items-center gap-2.5">
                    <span className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#00026E] via-indigo-700 to-cyan-600 text-[#FCCD03] flex items-center justify-center shadow-xs">
                      <ShieldCheck className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-xs font-extrabold text-[#00026E] uppercase tracking-wider">
                        Administration &amp; Operations
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Manage inventory, fares, deposits, refunds &amp; e-ticket issuance
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => { setDrawerOpen(false); onNavigate('admin'); }}
                        className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00026E] via-blue-700 to-indigo-700 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs cursor-pointer"
                      >
                        <ShieldCheck className="h-3.5 w-3.5 text-[#FCCD03]" /> Business Admin Panel
                      </button>
                    )}
                    {isManager && (
                      <button
                        type="button"
                        onClick={() => { setDrawerOpen(false); onNavigate('manager'); }}
                        className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 via-violet-600 to-purple-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs cursor-pointer"
                      >
                        <Briefcase className="h-3.5 w-3.5 text-[#FCCD03]" /> Operations Manager Portal
                      </button>
                    )}
                    {isStaff && (
                      <button
                        type="button"
                        onClick={() => { setDrawerOpen(false); onNavigate('staff'); }}
                        className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-teal-600 via-emerald-600 to-cyan-600 px-3.5 py-2 text-xs font-extrabold text-white shadow-xs cursor-pointer"
                      >
                        <ShieldCheck className="h-3.5 w-3.5 text-[#FCCD03]" /> Ticketing Staff Desk
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-6">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-indigo-600 mb-3">Travel</p>
                <ul className="space-y-1.5 text-sm font-medium text-[#00026E]">
                  {settings.enableFlights !== false && (
                    <li>
                      <button
                        type="button"
                        onClick={() => { setDrawerOpen(false); onNavigate('home', { serviceTab: 'flight' }); }}
                        className="mti-option-card w-full rounded-xl px-2.5 py-2 border border-transparent hover:border-blue-200/80 hover:bg-white/80 group flex items-center gap-2.5 cursor-pointer"
                      >
                        <ServiceEmblem id="flight" size="sm" /> Flight
                      </button>
                    </li>
                  )}
                  {settings.enableHotels !== false && (
                    <li>
                      <button
                        type="button"
                        onClick={() => { setDrawerOpen(false); onNavigate('home', { serviceTab: 'hotel' }); }}
                        className="mti-option-card w-full rounded-xl px-2.5 py-2 border border-transparent hover:border-emerald-200/80 hover:bg-white/80 group flex items-center gap-2.5 cursor-pointer"
                      >
                        <ServiceEmblem id="hotel" size="sm" /> Hotel
                      </button>
                    </li>
                  )}
                  {settings.enableTours !== false && (
                    <li>
                      <button
                        type="button"
                        onClick={() => { setDrawerOpen(false); onNavigate('home', { serviceTab: 'tour' }); }}
                        className="mti-option-card w-full rounded-xl px-2.5 py-2 border border-transparent hover:border-amber-200/80 hover:bg-white/80 group flex items-center gap-2.5 cursor-pointer"
                      >
                        <ServiceEmblem id="tour" size="sm" /> Tour
                      </button>
                    </li>
                  )}
                  {settings.enableVisa !== false && (
                    <li>
                      <button
                        type="button"
                        onClick={() => { setDrawerOpen(false); onNavigate('visa'); }}
                        className="mti-option-card w-full rounded-xl px-2.5 py-2 border border-transparent hover:border-violet-200/80 hover:bg-white/80 group flex items-center gap-2.5 cursor-pointer"
                      >
                        <ServiceEmblem id="visa" size="sm" /> Visa
                      </button>
                    </li>
                  )}
                </ul>
              </div>

              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-cyan-700 mb-3">Extras</p>
                <ul className="space-y-1.5 text-sm font-medium text-[#00026E]">
                  {settings.enableGiftCards !== false && (
                    <li>
                      <button
                        type="button"
                        onClick={() => { setDrawerOpen(false); onNavigate('giftcard'); }}
                        className="mti-option-card w-full rounded-xl px-2.5 py-2 border border-transparent hover:border-amber-200/80 hover:bg-white/80 group flex items-center gap-2.5 cursor-pointer"
                      >
                        <ServiceEmblem id="giftcard" size="sm" /> Gift Card
                      </button>
                    </li>
                  )}
                  <li>
                    <button
                      type="button"
                      onClick={() => { setDrawerOpen(false); onOpenChat(); }}
                      className="mti-option-card w-full rounded-xl px-2.5 py-2 border border-transparent hover:border-cyan-200/80 hover:bg-white/80 flex items-center gap-2.5 cursor-pointer"
                    >
                      <MessageSquare className="h-4 w-4 text-cyan-600" /> Live Support Chat
                    </button>
                  </li>
                </ul>
              </div>

              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-amber-600 mb-3">Rewards</p>
                <ul className="space-y-1.5 text-sm font-medium text-[#00026E]">
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        setDrawerOpen(false);
                        if (firebaseUser) onNavigate('profile', { profileSection: 'personal' });
                        else onOpenAuth('signin');
                      }}
                      className="mti-option-card w-full rounded-xl px-2.5 py-2 border border-transparent hover:border-amber-200/80 hover:bg-white/80 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Award className="h-4 w-4 text-amber-500" /> Club Limitless
                    </button>
                  </li>
                </ul>
              </div>

              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-blue-700 mb-3">Account</p>
                <ul className="space-y-1 text-sm font-medium text-[#00026E]">
                  <li>
                    <button
                      type="button"
                      onClick={() => { setDrawerOpen(false); onNavigate('bookings'); }}
                      className="mti-option-card w-full rounded-xl px-2.5 py-1.5 border border-transparent hover:border-blue-200/80 hover:bg-white/80 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Briefcase className="h-4 w-4 text-blue-600" /> My Trips &amp; Bookings
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => { setDrawerOpen(false); onNavigate('payments'); }}
                      className="mti-option-card w-full rounded-xl px-2.5 py-1.5 border border-transparent hover:border-emerald-200/80 hover:bg-white/80 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Receipt className="h-4 w-4 text-emerald-600" /> Payment History
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => { setDrawerOpen(false); onNavigate('saved'); }}
                      className="mti-option-card w-full rounded-xl px-2.5 py-1.5 border border-transparent hover:border-amber-200/80 hover:bg-white/80 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Bookmark className="h-4 w-4 text-amber-600" /> Saved
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => { setDrawerOpen(false); onNavigate('reviews'); }}
                      className="mti-option-card w-full rounded-xl px-2.5 py-1.5 border border-transparent hover:border-violet-200/80 hover:bg-white/80 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Star className="h-4 w-4 text-violet-600" /> My Reviews
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => { setDrawerOpen(false); onNavigate('profile', { profileSection: 'wallet' }); }}
                      className="mti-option-card w-full rounded-xl px-2.5 py-1.5 border border-emerald-200/70 bg-gradient-to-r from-emerald-50/90 to-teal-50/80 flex items-center justify-between gap-2 text-emerald-900 font-extrabold cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Wallet className="h-4 w-4 text-emerald-600" />
                        <span>Main Balance</span>
                      </span>
                      <span className="text-[11px] font-mono tabular-nums">{formatPrice(walletBalance)}</span>
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => { setDrawerOpen(false); onNavigate('deposit'); }}
                      className="mti-option-card w-full rounded-xl px-2.5 py-1.5 border border-amber-200/80 bg-gradient-to-r from-amber-50/90 to-yellow-50/80 flex items-center gap-2.5 text-[#00026E] font-extrabold cursor-pointer"
                    >
                      <Plus className="h-4 w-4 text-amber-600" />
                      <span>Add Advance Deposit</span>
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => { setDrawerOpen(false); onNavigate('profile', { profileSection: 'personal' }); }}
                      className="mti-option-card w-full rounded-xl px-2.5 py-1.5 border border-transparent hover:border-blue-200/80 hover:bg-white/80 flex items-center gap-2.5 cursor-pointer"
                    >
                      <UserIcon className="h-4 w-4 text-indigo-600" /> Profile &amp; KYC
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => { setDrawerOpen(false); onNavigate('profile', { profileSection: 'travelers' }); }}
                      className="mti-option-card w-full rounded-xl px-2.5 py-1.5 border border-indigo-200/60 bg-indigo-50/70 flex items-center gap-2.5 text-indigo-800 font-bold cursor-pointer"
                    >
                      <Users className="h-4 w-4 text-indigo-600" />
                      <span>Custom Profiles</span>
                      <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                    </button>
                  </li>
                  {isAdmin && (
                    <li>
                      <button
                        type="button"
                        onClick={() => { setDrawerOpen(false); onNavigate('admin'); }}
                        className="mti-option-card w-full rounded-xl px-2.5 py-1.5 border border-blue-200/80 bg-gradient-to-r from-blue-600/12 to-cyan-500/12 flex items-center gap-2.5 text-blue-800 font-extrabold cursor-pointer"
                      >
                        <ShieldCheck className="h-4 w-4 text-blue-600" /> Business Admin Panel
                      </button>
                    </li>
                  )}
                  {isManager && (
                    <li>
                      <button
                        type="button"
                        onClick={() => { setDrawerOpen(false); onNavigate('manager'); }}
                        className="mti-option-card w-full rounded-xl px-2.5 py-1.5 border border-indigo-200/80 bg-gradient-to-r from-indigo-600/12 to-purple-500/12 flex items-center gap-2.5 text-indigo-800 font-extrabold cursor-pointer"
                      >
                        <Briefcase className="h-4 w-4 text-indigo-600" /> Operations Manager Portal
                      </button>
                    </li>
                  )}
                  {isStaff && (
                    <li>
                      <button
                        type="button"
                        onClick={() => { setDrawerOpen(false); onNavigate('staff'); }}
                        className="mti-option-card w-full rounded-xl px-2.5 py-1.5 border border-teal-200/80 bg-gradient-to-r from-teal-600/12 to-emerald-500/12 flex items-center gap-2.5 text-teal-800 font-extrabold cursor-pointer"
                      >
                        <ShieldCheck className="h-4 w-4 text-teal-600" /> Ticketing Staff Desk
                      </button>
                    </li>
                  )}
                </ul>
              </div>

              {/* Account card */}
              <div className="rounded-2xl bg-gradient-to-br from-white via-blue-50/90 to-amber-50/85 border border-blue-200/80 p-4 flex flex-col justify-between shadow-sm">
                {firebaseUser ? (
                  <>
                    <div className="flex items-center justify-between gap-2 pb-3 border-b border-blue-200/60">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {userProfile?.avatarUrl && !avatarBroken ? (
                          <img
                            src={userProfile.avatarUrl}
                            alt={userProfile.displayName || 'Profile'}
                            onError={() => setAvatarBroken(true)}
                            className="h-9 w-9 rounded-full object-cover ring-2 ring-[#FCCD03] shrink-0"
                          />
                        ) : (
                          <span className="h-9 min-w-9 px-1 rounded-full bg-gradient-to-r from-[#00026E] to-indigo-700 text-[#FCCD03] flex items-center justify-center text-xs font-bold shrink-0">
                            {avatarText}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#00026E] truncate">
                            {userProfile?.displayName || 'Traveler'}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">{userProfile?.email}</p>
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-amber-800 bg-gradient-to-r from-amber-200 to-yellow-200 px-2 py-0.5 rounded">
                        {isApprovedAgent ? 'Agent' : userProfile?.loyaltyTier || 'Bronze'}
                      </span>
                    </div>
                    <div className="my-2.5 rounded-xl bg-emerald-50/90 border border-emerald-200/80 px-3 py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="block text-[10px] font-bold uppercase text-emerald-700">Main Balance</span>
                        <span className="text-sm font-extrabold text-emerald-950 tabular-nums">{formatPrice(walletBalance)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => { setDrawerOpen(false); onNavigate('deposit'); }}
                        className="mti-btn-colorful rounded-lg px-2.5 py-1 text-[11px] font-extrabold text-[#00026E] cursor-pointer"
                      >
                        + Deposit
                      </button>
                    </div>
                    <div className="pt-1 flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-indigo-800 tabular-nums">
                        {userProfile?.loyaltyPoints ?? 120} pts
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setDrawerOpen(false);
                          onNavigate('home');
                          void signOut();
                        }}
                        className="mti-option-card rounded-lg px-2.5 py-1 text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        Log Out
                      </button>
                    </div>
                  </>
                ) : (
                  <div>
                    <p className="text-sm font-bold text-[#00026E]">Welcome to {settings.companyName || 'Maliha Travels International (MTI)'}</p>
                    <p className="text-xs text-slate-600 mt-1">
                      Sign in to unlock Club Limitless points, saved travelers, and instant e-tickets.
                    </p>
                    <div className="mt-4 flex gap-2">
                      <button
                        type="button"
                        onClick={() => { setDrawerOpen(false); onOpenAuth('signin'); }}
                        className="mti-btn-colorful flex-1 rounded-xl bg-gradient-to-r from-[#FCCD03] via-amber-400 to-orange-400 py-2 text-xs font-extrabold text-[#00026E] cursor-pointer"
                      >
                        Sign In
                      </button>
                      <button
                        type="button"
                        onClick={() => { setDrawerOpen(false); onOpenAuth('signup'); }}
                        className="mti-option-card flex-1 rounded-xl border border-indigo-300 bg-white py-2 text-xs font-bold text-[#00026E] cursor-pointer"
                      >
                        Sign Up
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
            </motion.div>
          </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
