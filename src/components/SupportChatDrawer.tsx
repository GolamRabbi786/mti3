import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Headphones, Send, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { formatUserFacingError } from '../lib/businessLogic.ts';
import { getActiveClientUser, isServerAuthUid } from '../lib/serverAuthSession.ts';
import { createInquiryDoc } from '../lib/firestoreService.ts';
import { InlineSpinner } from './BrandEmblems.tsx';
import { AnimatedSelectField } from './AnimatedFormControls.tsx';

interface SupportChatDrawerProps {
  open: boolean;
  onClose: () => void;
  onRequireAuth: () => void;
}

export function SupportChatDrawer({ open, onClose, onRequireAuth }: SupportChatDrawerProps) {
  const { firebaseUser, emailVerified, userProfile, settings, refreshProfile } = useAuth();
  const activeAuthUser = getActiveClientUser();
  const isActuallyVerified = Boolean(
    emailVerified ||
      activeAuthUser?.emailVerified ||
      firebaseUser?.emailVerified ||
      isServerAuthUid(firebaseUser?.uid),
  );
  const [name, setName] = useState(userProfile?.displayName || '');
  const [email, setEmail] = useState(userProfile?.email || '');
  const [phone, setPhone] = useState(userProfile?.phone || '');
  const [topic, setTopic] = useState('Flight / Hotel Support');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedId, setSubmittedId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!name && (userProfile?.displayName || firebaseUser?.displayName)) {
      setName(userProfile?.displayName || firebaseUser?.displayName || '');
    }
    if (!email && (userProfile?.email || firebaseUser?.email)) {
      setEmail(userProfile?.email || firebaseUser?.email || '');
    }
    if (!phone && userProfile?.phone) setPhone(userProfile.phone);
  }, [userProfile, firebaseUser, name, email, phone]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!firebaseUser) {
      onRequireAuth();
      return;
    }
    const currentActive = getActiveClientUser() ?? firebaseUser;
    if (!isActuallyVerified && !currentActive?.emailVerified && !isServerAuthUid(currentActive?.uid)) {
      const ok = await refreshProfile().catch(() => false);
      if (!ok && !getActiveClientUser()?.emailVerified) {
        setError('Please verify your email address from your Profile settings before sending a live support request.');
        return;
      }
    }
    await currentActive.getIdToken(true).catch(() => undefined);
    if (!message.trim()) {
      setError('Please enter your question or booking reference.');
      return;
    }
    setSubmitting(true);
    try {
      const id = await createInquiryDoc({
        userId: firebaseUser.uid,
        inquiryType: 'support_chat',
        name: name.trim() || userProfile?.displayName || 'Traveler',
        email: email.trim() || firebaseUser.email || 'traveler@malihatravels.com',
        phone: phone.trim(),
        countryOrDestination: topic,
        message: message.trim(),
      });
      setSubmittedId(id);
      setMessage('');
    } catch (err) {
      setError(formatUserFacingError(err, 'Unable to send support message.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-[85] flex justify-end bg-slate-900/45 backdrop-blur-xs" onClick={onClose}>
      <div
        className="w-full max-w-md bg-gradient-to-b from-white via-blue-50/35 to-amber-50/30 h-[100dvh] shadow-2xl flex flex-col overflow-hidden border-l border-indigo-200/80"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mti-colorful-top-ribbon shrink-0" aria-hidden="true" />
        <div className="mti-drawer-header-colorful text-white px-5 py-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <span className="h-9 w-9 rounded-full bg-gradient-to-br from-[#FCCD03] to-amber-400 text-[#00026E] flex items-center justify-center shadow-xs">
              <Headphones className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-sm font-bold">{settings.brandShortName || 'MTI'} 24/7 Support Desk</h3>
              <p className="text-xs text-blue-100">
                {settings.supportPhone || '+88 09678 332211'}
                {settings.whatsappNumber ? ` · WA: ${settings.whatsappNumber}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
            aria-label="Close support chat"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-5 flex-1 min-h-0 overflow-y-auto space-y-4">
          <div className="mti-fare-list-bg rounded-xl border border-indigo-200/80 p-4 text-xs text-slate-700 space-y-2">
            <p className="font-bold text-[#00026E]">Instant Travel Desk Assistance</p>
            <p>
              Messages submitted here are routed directly to the {settings.companyName || 'Maliha Travels International (MTI)'} Operations Admin Console for ticket changes, refunds, visa files, or bKash/Card verification.
            </p>
          </div>

          {submittedId && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs text-emerald-900 flex items-start gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Support Ticket Logged ({submittedId})</p>
                <p className="mt-0.5">Our travel operations specialist will respond shortly via email or phone.</p>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Topic</label>
              <AnimatedSelectField
                value={topic}
                onChange={(val) => setTopic(val)}
                ariaLabel="Support inquiry topic"
                options={[
                  { value: 'Flight / Hotel Support', label: 'Flight / Hotel Support' },
                  { value: 'Date Change or Refund', label: 'Date Change or Refund' },
                  { value: 'Visa Application Inquiry', label: 'Visa Application Inquiry' },
                  { value: 'Payment / bKash Verification', label: 'Payment / bKash Verification' },
                  { value: 'Tour Package Custom Request', label: 'Tour Package Custom Request' },
                ]}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Your Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="MD Salim Bhuiyan"
                  className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-sm font-semibold text-[#00026E]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Phone</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+880 17XX-XXXXXX"
                  className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-sm font-semibold text-[#00026E]"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-sm font-semibold text-[#00026E]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Message / Booking Ref</label>
              <textarea
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Share your PNR, INVWE reference, or question..."
                className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-sm text-[#00026E]"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="mti-btn-colorful mti-cta-sheen w-full rounded-xl py-2.5 text-sm font-extrabold text-[#00026E] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {submitting ? <InlineSpinner size="sm" tone="navy" /> : <Send className="h-4 w-4" />}
              <span>{submitting ? 'Sending Message...' : firebaseUser ? 'Send Support Message' : 'Sign In to Message'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>,
    document.body,
  );
}
