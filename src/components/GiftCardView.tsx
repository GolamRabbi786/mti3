import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, Gift, ShieldCheck, Sparkles, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { generateBookingRef } from '../lib/businessLogic.ts';
import type { Booking } from '../lib/types.ts';
import { PaymentLogo } from './PaymentLogos.tsx';
import { ServiceEmblem } from './BrandEmblems.tsx';

interface GiftCardViewProps {
  onProceedToPayment: (draftBooking: Omit<Booking, 'id' | 'createdAt' | 'updatedAt'>) => void;
}

const GIFT_THEMES = [
  {
    id: 'best_regards',
    title: 'Luxury Gold Privilege',
    badge: 'Signature Edition',
    tagline: 'Celebrate milestones with flexible worldwide flights & 5-star hotel stays.',
    imageUrl: '/src/assets/images/giftcard_luxury_gold_1796662525272.jpg',
    fallbackGradient: 'from-[#00026E] via-[#0B1D8F] to-[#1E3A8A]',
  },
  {
    id: 'eid_mubarak',
    title: 'Eid Island Escape',
    badge: 'Festive Collection',
    tagline: 'Share joyful Eid holiday escapes & overwater resort memories with family.',
    imageUrl: '/src/assets/images/giftcard_eid_escape_1796662525510.jpg',
    fallbackGradient: 'from-[#065F46] via-[#0F766E] to-[#0D9488]',
  },
  {
    id: 'welcome_family',
    title: 'Honeymoon & Wedding Retreat',
    badge: 'Couples Choice',
    tagline: 'Gift a romantic beach pavilion getaway or curated honeymoon itinerary.',
    imageUrl: '/src/assets/images/giftcard_honeymoon_retreat_1796662527231.jpg',
    fallbackGradient: 'from-[#7C2D12] via-[#B45309] to-[#D97706]',
  },
  {
    id: 'farewell',
    title: 'Corporate Executive Lounge',
    badge: 'Business Class',
    tagline: 'Reward top executives or departing colleagues with VIP air travel privileges.',
    imageUrl: '/src/assets/images/giftcard_corporate_jet_1796662525843.jpg',
    fallbackGradient: 'from-[#0F172A] via-[#1E293B] to-[#334155]',
  },
];

const FAQS = [
  {
    q: 'How do I use an MTI Gift Card?',
    a: 'Select a design, choose the voucher value, and complete payment. Your recipient receives a unique digital voucher code redeemable across Flights, Hotels, and Tours on Maliha Travels International.',
  },
  {
    q: 'Do MTI Gift Cards expire?',
    a: 'All Maliha Travels International (MTI) digital gift cards remain valid for 12 months from the date of issue with zero hidden maintenance fees.',
  },
  {
    q: 'Can I purchase multiple gift cards for corporate gifting?',
    a: 'Yes, corporate bulk orders and custom branded vouchers are supported via our Live Chat desk or direct checkout.',
  },
];

export function GiftCardView({ onProceedToPayment }: GiftCardViewProps) {
  const { firebaseUser, userProfile, formatPrice, settings } = useAuth();
  const [selectedTheme, setSelectedTheme] = useState<(typeof GIFT_THEMES)[number] | null>(null);
  const [amountUsd, setAmountUsd] = useState(100);
  const [recipientName, setRecipientName] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [giftNote, setGiftNote] = useState('Wishing you an unforgettable journey around the world!');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const handlePurchase = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTheme) return;
    const safeAmount = Math.max(10, Math.min(5000, Number(amountUsd) || 50));
    onProceedToPayment({
      bookingRef: generateBookingRef(),
      userId: firebaseUser?.uid || 'guest',
      customerName: recipientName.trim() || userProfile?.displayName || 'Gift Recipient',
      customerEmail: (recipientEmail.trim() || firebaseUser?.email || 'gift@malihatravels.com').toLowerCase(),
      bookingType: 'giftcard',
      title: `MTI Gift Card — ${selectedTheme.title}`,
      subtitle: `Digital Voucher for ${recipientName.trim() || 'Recipient'}`,
      destination: 'Digital Delivery',
      checkInDate: new Date().toISOString().slice(0, 10),
      travelersCount: 1,
      baseAmount: safeAmount,
      markupAmount: 0,
      taxAmount: 0,
      discountAmount: 0,
      totalAmount: safeAmount,
      currency: 'USD',
      provider: 'MTI Gift Cards',
      status: 'pending',
      paymentStatus: 'unpaid',
      notes: giftNote.trim(),
    });
    setSelectedTheme(null);
  };

  return (
    <div className="mti-stage-animated bg-[#F5F7FA] min-h-screen pb-14">
      <section className="relative overflow-hidden mti-drawer-header-colorful text-white py-12 sm:py-16">
        <div className="max-w-[1180px] mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-3 text-center lg:text-left">
            <span className="inline-flex items-center justify-center lg:justify-start gap-2.5 text-xs font-extrabold uppercase tracking-[0.2em] text-[#FCCD03]">
              <ServiceEmblem id="giftcard" active size="md" className="bg-white/15" />
              <span>{settings.brandShortName || 'MTI'} Gift Vouchers</span>
            </span>
            <h1 className="text-3xl sm:text-4xl font-extrabold leading-tight">
              The finest gifts are memories waiting to take flight
            </h1>
            <p className="text-xs sm:text-sm text-blue-100 max-w-xl mx-auto lg:mx-0">
              Present a crafted Maliha Travels International digital voucher redeemable across global airfares, boutique resorts, and guided holiday packages.
            </p>
            <div className="pt-2 flex flex-wrap items-center justify-center lg:justify-start gap-2">
              {(['visa', 'mastercard', 'amex', 'bkash', 'nagad'] as const).map((brand) => (
                <PaymentLogo key={brand} id={brand} className="h-6 w-14 shadow-xs" />
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 flex justify-center">
            <div className="relative w-full max-w-sm aspect-[16/10] rounded-2xl overflow-hidden shadow-2xl border border-[#FCCD03]/40 bg-gradient-to-br from-[#00026E] to-[#1E3A8A]">
              {!failedImages['hero_gift'] && (
                <img
                  src="/src/assets/images/giftcard_luxury_gold_1796662525272.jpg"
                  alt="MTI Luxury Gold Privilege Gift Card"
                  onError={() => setFailedImages((p) => ({ ...p, hero_gift: true }))}
                  className="h-full w-full object-cover"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent p-5 flex flex-col justify-between">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-[#FCCD03]">
                  <span>Maliha Travels International</span>
                  <span>VIP E-Voucher</span>
                </div>
                <div>
                  <p className="text-lg font-extrabold text-white">Luxury Travel Gift Card</p>
                  <p className="text-xs text-blue-100 mt-0.5 tabular-nums">Redeemable Worldwide · Valid 12 Months</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="max-w-[1180px] mx-auto px-4 sm:px-6 mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {GIFT_THEMES.map((theme) => (
          <div
            key={theme.id}
            className="mti-card-interactive mti-fare-list-bg rounded-2xl border border-indigo-200/75 overflow-hidden shadow-xs hover:shadow-xl transition-all flex flex-col justify-between group"
          >
            <div>
              <div className="mti-colorful-top-ribbon" aria-hidden="true" />
              <div className={`relative h-48 bg-gradient-to-br ${theme.fallbackGradient} overflow-hidden`}>
                {!failedImages[theme.id] && (
                  <img
                    src={theme.imageUrl}
                    alt={theme.title}
                    onError={() => setFailedImages((p) => ({ ...p, [theme.id]: true }))}
                    className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-black/20 p-4 flex flex-col justify-between text-white">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#FCCD03]">
                      {settings.brandShortName || 'MTI'} Voucher
                    </span>
                    <span className="rounded bg-white/15 backdrop-blur-xs px-2 py-0.5 text-[10px] font-bold text-white border border-white/25">
                      {theme.badge}
                    </span>
                  </div>
                  <p className="text-base font-extrabold leading-snug">{theme.title}</p>
                </div>
              </div>
              <div className="p-4">
                <p className="text-xs text-slate-600 leading-relaxed">{theme.tagline}</p>
              </div>
            </div>
            <div className="p-4 pt-0">
              <button
                type="button"
                onClick={() => setSelectedTheme(theme)}
                className="mti-btn-colorful mti-cta-sheen w-full rounded-xl bg-gradient-to-r from-[#FCCD03] to-amber-400 hover:from-[#eec100] hover:to-amber-500 py-2.5 text-xs font-extrabold text-[#00026E] transition-colors cursor-pointer shadow-sm"
              >
                Customize &amp; Buy
              </button>
            </div>
          </div>
        ))}
      </section>

      <section className="max-w-[820px] mx-auto px-4 sm:px-6 mt-12 space-y-3">
        <h2 className="text-xl font-extrabold text-[#00026E] text-center mb-5">Frequently Asked Questions</h2>
        {FAQS.map((item, idx) => {
          const open = openFaq === idx;
          return (
            <div key={item.q} className="mti-fare-list-bg rounded-xl border border-indigo-200/75 overflow-hidden shadow-xs">
              <button
                type="button"
                onClick={() => setOpenFaq(open ? null : idx)}
                className="w-full px-5 py-4 flex items-center justify-between text-left text-sm font-bold text-[#00026E] cursor-pointer"
              >
                <span>{item.q}</span>
                {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
              {open && <div className="px-5 pb-4 text-xs text-slate-600 leading-relaxed">{item.a}</div>}
            </div>
          );
        })}
      </section>

      {selectedTheme && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 sm:p-5 overflow-hidden"
          onClick={() => setSelectedTheme(null)}
        >
          <div
            className="mti-modal-colorful w-full max-w-lg rounded-2xl p-6 shadow-2xl relative max-h-[90dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setSelectedTheme(null)}
              aria-label="Close Gift Card Modal"
              className="absolute right-4 top-4 text-slate-400 hover:text-slate-600 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>

            <h3 className="text-lg font-extrabold text-[#00026E]">Customize Digital Gift Card</h3>
            <p className="text-xs text-slate-500 mt-0.5">{selectedTheme.title} · Instant Email Delivery</p>

            {/* Live Voucher Preview */}
            <div className={`mt-4 relative h-40 rounded-xl overflow-hidden bg-gradient-to-br ${selectedTheme.fallbackGradient} shadow-md`}>
              {!failedImages[selectedTheme.id] && (
                <img
                  src={selectedTheme.imageUrl}
                  alt={selectedTheme.title}
                  className="h-full w-full object-cover"
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-r from-slate-950/85 via-slate-950/45 to-slate-950/20 p-4 flex flex-col justify-between text-white">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-[#FCCD03]">
                    <Sparkles className="h-3 w-3" /> Maliha Travels ({settings.brandShortName || 'MTI'})
                  </span>
                  <span className="font-mono text-sm font-black text-[#FCCD03] tabular-nums">
                    {formatPrice(amountUsd)}
                  </span>
                </div>
                <div>
                  <p className="text-xs text-blue-100">Prepared For: <strong className="text-white">{recipientName || 'Valued Guest'}</strong></p>
                  <p className="text-sm font-extrabold mt-0.5">{selectedTheme.title}</p>
                </div>
              </div>
            </div>

            <form onSubmit={handlePurchase} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">Select Voucher Value</label>
                <div className="grid grid-cols-4 gap-2">
                  {[25, 50, 100, 250].map((val) => (
                    <button
                      key={val}
                      type="button"
                      data-selected={amountUsd === val ? 'true' : 'false'}
                      onClick={() => setAmountUsd(val)}
                      className={`mti-option-card py-2 rounded-xl text-xs font-extrabold border tabular-nums cursor-pointer ${
                        amountUsd === val
                          ? 'bg-gradient-to-r from-[#00026E] to-blue-700 text-white border-blue-700 shadow-sm'
                          : 'bg-white/85 border-indigo-200/75 text-[#00026E] hover:bg-blue-50/70'
                      }`}
                    >
                      {formatPrice(val)}
                    </button>
                  ))}
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <label className="text-[11px] font-semibold text-slate-500 shrink-0">Custom USD:</label>
                  <input
                    type="number"
                    min={10}
                    max={5000}
                    value={amountUsd}
                    onChange={(e) => setAmountUsd(Number(e.target.value))}
                    className="mti-field-box mti-input-colorful w-28 rounded-xl px-2.5 py-1 text-xs font-bold text-[#00026E] tabular-nums"
                  />
                </div>
              </div>
              <input
                type="text"
                required
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                placeholder="Recipient Full Name"
                className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-sm font-semibold text-[#00026E]"
              />
              <input
                type="email"
                required
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="Recipient Email Address"
                className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-sm font-semibold text-[#00026E]"
              />
              <textarea
                rows={2}
                value={giftNote}
                onChange={(e) => setGiftNote(e.target.value)}
                placeholder="Personal greeting message"
                className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-sm font-medium text-[#00026E]"
              />
              <button
                type="submit"
                className="mti-btn-colorful mti-cta-sheen w-full rounded-xl bg-gradient-to-r from-[#FCCD03] to-amber-400 hover:from-[#eec100] hover:to-amber-500 py-3 text-sm font-extrabold text-[#00026E] inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
              >
                <ShieldCheck className="h-4 w-4" /> Proceed to Pay ({formatPrice(amountUsd)})
              </button>
            </form>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}
