import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileBadge2,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Phone,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { validateAgentSignupInput } from '../lib/businessLogic.ts';
import { getActiveClientUser } from '../lib/serverAuthSession.ts';
import type { AgentApplicationInput } from '../lib/types.ts';
import { InlineSpinner } from './BrandEmblems.tsx';
import { MTILogo } from './TopNav.tsx';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'signin' | 'signup';
  reasonMessage?: string;
  onClose: () => void;
  onDismiss?: () => void;
}

function formatAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  const msg = err instanceof Error ? err.message : String(err ?? '');

  if (code === 'auth/popup-closed-by-user' || msg.includes('auth/popup-closed-by-user')) {
    return 'Google sign-in popup was closed before completing. Please click the Google button again.';
  }
  if (code === 'auth/cancelled-popup-request' || msg.includes('auth/cancelled-popup-request')) {
    return 'A Google sign-in window is already open. Please complete or close it and try again.';
  }
  if (code === 'auth/popup-blocked' || msg.includes('auth/popup-blocked')) {
    return 'Popups were blocked by your browser. Please allow popups for this site and click Google again.';
  }
  if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
    return 'This app domain is not yet authorized in Firebase Authentication. Reload once or check Authorized Domains in Firebase Console.';
  }
  if (code === 'auth/operation-not-allowed' || msg.includes('auth/operation-not-allowed')) {
    return 'Please sign in with Google or register a new email account directly.';
  }
  if (
    code === 'auth/account-exists-with-different-credential' ||
    msg.includes('auth/account-exists-with-different-credential')
  ) {
    return 'An account already exists for this email with a different sign-in method.';
  }
  if (code === 'auth/email-already-in-use' || msg.includes('auth/email-already-in-use')) {
    return 'An account with this email already exists. Please Sign In or continue with Google.';
  }
  if (code === 'auth/invalid-email' || msg.includes('auth/invalid-email')) {
    return 'Please enter a valid email address.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found' ||
    msg.includes('auth/invalid-credential')
  ) {
    return 'Invalid email or password. If you created your account with Google, click Continue with Google.';
  }
  if (code === 'auth/weak-password' || msg.includes('auth/weak-password')) {
    return 'Password should be at least 6 characters long.';
  }
  if (code === 'auth/too-many-requests' || msg.includes('auth/too-many-requests')) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (code === 'auth/user-disabled' || msg.includes('auth/user-disabled')) {
    return 'This account has been disabled in Firebase Authentication.';
  }
  if (code === 'auth/network-request-failed' || msg.includes('auth/network-request-failed')) {
    return 'Network error contacting Firebase Authentication. Please check your internet connection.';
  }
  if (msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions')) {
    return 'Signed in, but this account could not be synced to the cloud database. Your profile was saved on this device instead — please refresh and try again.';
  }
  return msg || 'Authentication failed. Please try again.';
}

const EMPTY_AGENT_FORM: AgentApplicationInput = {
  agencyName: '',
  tradeLicenseNumber: '',
  ownerName: '',
  phone: '',
  whatsapp: '',
  businessAddress: '',
  businessCity: '',
  civilAviationLicense: '',
  atabNumber: '',
  iataCode: '',
  tinNumber: '',
};

export function AuthModal({
  open,
  initialMode = 'signin',
  reasonMessage,
  onClose,
  onDismiss,
}: AuthModalProps) {
  const {
    firebaseUser,
    userProfile,
    isPendingAgent,
    isApprovedAgent,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    resetPassword,
    resendVerification,
    refreshProfile,
    signOut,
    settings,
  } = useAuth();
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>(initialMode);
  const [accountType, setAccountType] = useState<'customer' | 'agent'>('customer');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agentForm, setAgentForm] = useState<AgentApplicationInput>(EMPTY_AGENT_FORM);
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [checkingApproval, setCheckingApproval] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState('');
  const [agentSubmittedWaiting, setAgentSubmittedWaiting] = useState(false);

  const agentProgramEnabled = settings.enableAgentProgram !== false;

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError('');
      setNotice('');
      setPendingVerificationEmail('');
      setAgentSubmittedWaiting(false);
    }
  }, [open, initialMode]);

  useEffect(() => {
    if (open && agentSubmittedWaiting && isApprovedAgent) {
      setAgentSubmittedWaiting(false);
      onClose();
    }
  }, [open, agentSubmittedWaiting, isApprovedAgent, onClose]);

  if (!open) return null;

  const isAgentSignup = mode === 'signup' && accountType === 'agent' && agentProgramEnabled;
  const showPendingAgentScreen = Boolean(
    !pendingVerificationEmail && firebaseUser && (isPendingAgent || agentSubmittedWaiting),
  );

  const buildValidatedAgentInput = (): AgentApplicationInput | null => {
    const candidate: AgentApplicationInput = {
      ...agentForm,
      ownerName: (agentForm.ownerName || name).trim(),
    };
    const res = validateAgentSignupInput(candidate);
    if (!res.valid) {
      setError(res.errors[0]);
      return null;
    }
    return candidate;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (mode === 'signup' && !settings.allowNewRegistrations) {
      setError('New account registrations are currently paused by the administrator.');
      return;
    }

    let validatedAgent: AgentApplicationInput | undefined;
    if (isAgentSignup) {
      const checked = buildValidatedAgentInput();
      if (!checked) return;
      validatedAgent = checked;
    }

    setLoading(true);
    try {
      if (mode === 'reset') {
        if (!email.trim()) {
          setError('Please enter your email address first.');
          setLoading(false);
          return;
        }
        await resetPassword(email);
        setNotice(`Password reset link sent to ${email.trim()}. Check your inbox and spam folder.`);
        setLoading(false);
        return;
      }
      if (mode === 'signin') {
        await signInWithEmail(email, password);
        onClose();
      } else {
        if (!name.trim()) {
          setError('Please enter your full name.');
          setLoading(false);
          return;
        }
        const res = await registerWithEmail(name, email, password, validatedAgent);
        if (validatedAgent) {
          setAgentSubmittedWaiting(true);
          if (!res.emailVerified) {
            setPendingVerificationEmail(email.trim());
            setNotice(
              res.verificationSent
                ? `Agent application submitted for ${validatedAgent.agencyName}! Admin approval is required, and we also sent a verification link to ${email.trim()}.`
                : `Agent application submitted for ${validatedAgent.agencyName}. Please verify your email and wait for Admin approval.`,
            );
          } else {
            setNotice(
              `Travel Agent application submitted for ${validatedAgent.agencyName}. Waiting for Admin approval.`,
            );
          }
        } else if (res.emailVerified) {
          onClose();
        } else {
          setPendingVerificationEmail(email.trim());
          setNotice(
            res.verificationSent
              ? `Account created! We sent a verification link to ${email.trim()}. Verify your email to unlock bookings and saved travelers.`
              : `Account created! Please verify your email address (${email.trim()}) from your profile to unlock bookings.`,
          );
        }
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setNotice('');
    let validatedAgent: AgentApplicationInput | undefined;
    if (isAgentSignup) {
      if (!settings.allowNewRegistrations) {
        setError('New account registrations are currently paused by the administrator.');
        return;
      }
      const checked = buildValidatedAgentInput();
      if (!checked) return;
      validatedAgent = checked;
    }

    setGoogleLoading(true);
    try {
      await signInWithGoogle(validatedAgent);
      if (validatedAgent) {
        setAgentSubmittedWaiting(true);
        setNotice(
          `Travel Agent application submitted for ${validatedAgent.agencyName}. Admin approval is required before your agent portal activates.`,
        );
      } else {
        onClose();
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setGoogleLoading(false);
    }
  };

  const anyLoading = loading || googleLoading || checkingApproval;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/65 backdrop-blur-[2px] p-3 sm:p-4 overflow-hidden"
          onClick={() => {
            onDismiss?.();
            onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
            className={`mti-modal-colorful w-full ${
              isAgentSignup ? 'max-w-xl' : 'max-w-md'
            } max-h-[90dvh] overflow-y-auto p-6 sm:p-8 shadow-2xl relative transition-all`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mti-colorful-top-ribbon -mx-6 sm:-mx-8 -mt-6 sm:-mt-8 mb-5" aria-hidden="true" />
            <button
              type="button"
              onClick={() => {
                onDismiss?.();
                onClose();
              }}
              className="absolute right-4 top-5 p-1.5 rounded-lg text-slate-400 hover:text-[#00026E] hover:bg-blue-50 cursor-pointer"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="mb-5">
              <MTILogo brandShortName={settings.brandShortName} />
              <h2 className="mt-4 text-xl font-bold text-[#00026E]">
                {showPendingAgentScreen
                  ? userProfile?.agentStatus === 'rejected'
                    ? 'Agent Application Update'
                    : 'Admin Approval Required'
                  : pendingVerificationEmail
                    ? 'Verify Your Email'
                    : mode === 'signin'
                      ? 'Sign In'
                      : mode === 'signup'
                        ? accountType === 'agent' && agentProgramEnabled
                          ? 'Travel Agent Partner Registration'
                          : 'Create Your Account'
                        : 'Reset Password'}
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                {showPendingAgentScreen
                  ? 'Your Travel Agent KYC is queued for administrator verification. Once approved, your normal login unlocks full agent fares automatically.'
                  : pendingVerificationEmail
                    ? 'Your account is ready. Complete email verification to proceed.'
                    : mode === 'signin'
                      ? 'Customers and approved Travel Agents sign in here to access fares, wallets & e-tickets.'
                      : mode === 'signup'
                        ? accountType === 'agent' && agentProgramEnabled
                          ? 'Submit your Trade License & agency profile. Admin approval is required before login access.'
                          : 'Create your Maliha Travels International (MTI) account in seconds with Google or email.'
                        : 'Enter your registered email address to receive a password reset link.'}
              </p>

              {reasonMessage && !showPendingAgentScreen && !pendingVerificationEmail && (mode === 'signin' || mode === 'signup') && (
                <motion.div
                  initial={{ opacity: 0, y: -6, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                  role="alert"
                  className="mt-3.5 rounded-2xl p-[1.5px] bg-gradient-to-r from-[#00026E] via-fuchsia-500 via-50% to-[#FCCD03] shadow-md"
                >
                  <div className="rounded-[14.5px] bg-gradient-to-br from-indigo-50/95 via-white to-amber-50/90 px-3.5 py-2.5 flex items-start gap-2.5">
                    <span className="h-8 w-8 rounded-xl bg-gradient-to-br from-[#00026E] via-indigo-600 to-fuchsia-600 text-[#FCCD03] flex items-center justify-center shrink-0 shadow-xs">
                      <Lock className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#00026E] flex items-center gap-1">
                        <Sparkles className="h-3 w-3 text-fuchsia-600 shrink-0" />
                        <span>Login or Sign Up Required</span>
                      </p>
                      <p className="text-xs font-semibold text-slate-700 mt-0.5 leading-snug">
                        {reasonMessage}
                      </p>
                    </div>
                  </div>
                </motion.div>
              )}
            </div>

            {showPendingAgentScreen ? (
              <div className="space-y-4">
                {error && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 font-semibold">
                    {error}
                  </div>
                )}
                {notice && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 font-semibold">
                    {notice}
                  </div>
                )}

                <div
                  className={`rounded-2xl border p-4 space-y-2.5 ${
                    userProfile?.agentStatus === 'rejected'
                      ? 'border-rose-300 bg-gradient-to-br from-rose-50 via-white to-amber-50'
                      : 'border-amber-300 bg-gradient-to-br from-amber-50 via-yellow-50/70 to-cyan-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#00026E]">
                      {userProfile?.agentStatus === 'rejected' ? (
                        <ShieldAlert className="h-4 w-4 text-rose-600" />
                      ) : (
                        <Clock className="h-4 w-4 text-amber-600 mti-processing-dot" />
                      )}
                      {userProfile?.agentStatus === 'rejected'
                        ? 'Application Not Approved'
                        : 'Waiting for Admin Approval'}
                    </span>
                    <span
                      className={`rounded-lg px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider ${
                        userProfile?.agentStatus === 'rejected'
                          ? 'bg-rose-600 text-white'
                          : 'bg-amber-500 text-white'
                      }`}
                    >
                      {userProfile?.agentStatus === 'rejected' ? 'Rejected' : 'Pending Review'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
                    <div className="rounded-xl bg-white/85 border border-amber-200/70 p-2.5">
                      <span className="block text-[10px] font-bold uppercase text-slate-400">Agency Name</span>
                      <span className="font-extrabold text-[#00026E]">{userProfile?.agencyName || agentForm.agencyName || 'Submitted Agency'}</span>
                    </div>
                    <div className="rounded-xl bg-white/85 border border-amber-200/70 p-2.5">
                      <span className="block text-[10px] font-bold uppercase text-slate-400">Trade License No.</span>
                      <span className="font-mono font-extrabold text-[#00026E]">
                        {userProfile?.tradeLicenseNumber || agentForm.tradeLicenseNumber || 'Submitted'}
                      </span>
                    </div>
                  </div>

                  {userProfile?.agentReviewNote && (
                    <p className="text-xs text-rose-700 bg-white/90 rounded-xl border border-rose-200 p-2.5 font-semibold">
                      Admin Note: {userProfile.agentReviewNote}
                    </p>
                  )}

                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Once an MTI Administrator approves your Trade License in the Admin Panel, click <strong>Check Approval Status</strong> below or sign in again — your B2B Agent account and net fares will activate immediately.
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={anyLoading}
                    onClick={async () => {
                      setCheckingApproval(true);
                      setError('');
                      setNotice('');
                      try {
                        await refreshProfile();
                        if (isApprovedAgent) {
                          onClose();
                        } else {
                          setNotice('Still awaiting Admin verification. As soon as your account is approved, your agent dashboard unlocks automatically.');
                        }
                      } catch (err) {
                        setError(formatAuthError(err));
                      } finally {
                        setCheckingApproval(false);
                      }
                    }}
                    className="mti-btn-colorful mti-cta-sheen w-full rounded-xl py-2.5 text-sm font-extrabold text-[#00026E] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`h-4 w-4 ${checkingApproval ? 'animate-spin' : ''}`} />
                    <span>{checkingApproval ? 'Checking Status...' : 'Check Approval Status'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={async () => {
                      await signOut();
                      setAgentSubmittedWaiting(false);
                      onClose();
                    }}
                    className="mti-option-card w-full rounded-xl border border-rose-200 bg-rose-50/70 hover:bg-rose-100/70 py-2 text-xs font-bold text-rose-700 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            ) : pendingVerificationEmail ? (
              <div className="space-y-4">
                {error && (
                  <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
                    {error}
                  </div>
                )}
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-xs text-emerald-900 flex items-start gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{notice}</span>
                </div>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={anyLoading}
                    onClick={async () => {
                      setLoading(true);
                      setError('');
                      try {
                        await refreshProfile();
                        if (getActiveClientUser()?.emailVerified) {
                          if (!isPendingAgent && !agentSubmittedWaiting) {
                            onClose();
                          } else {
                            setPendingVerificationEmail('');
                          }
                        } else {
                          setError('Email is not verified yet. Please click the verification link in your inbox (check Spam), or continue with Google below.');
                        }
                      } catch (err) {
                        setError(formatAuthError(err));
                      } finally {
                        setLoading(false);
                      }
                    }}
                    className="mti-btn-colorful mti-cta-sheen w-full rounded-xl py-2.5 text-sm font-bold text-[#00026E] cursor-pointer disabled:opacity-60"
                  >
                    {loading ? 'Checking...' : "I've Verified — Continue"}
                  </button>
                  <button
                    type="button"
                    disabled={anyLoading}
                    onClick={() => void handleGoogle()}
                    className="w-full rounded-xl bg-gradient-to-r from-[#00026E] via-[#1338B8] to-[#0284C7] hover:brightness-110 py-2.5 text-xs font-bold text-white cursor-pointer disabled:opacity-60 shadow-sm"
                  >
                    {googleLoading ? 'Connecting to Google...' : 'Continue with Google (Instant Verify)'}
                  </button>
                  <button
                    type="button"
                    disabled={anyLoading}
                    onClick={async () => {
                      setError('');
                      try {
                        await resendVerification();
                        setNotice(`Verification link re-sent to ${pendingVerificationEmail}.`);
                      } catch (err) {
                        setError(formatAuthError(err));
                      }
                    }}
                    className="mti-option-card w-full rounded-xl border border-indigo-200 bg-white/90 hover:bg-blue-50/60 py-2 text-xs font-semibold text-[#00026E] cursor-pointer"
                  >
                    Resend Verification Email
                  </button>
                </div>
              </div>
            ) : (
              <>
                {mode === 'signup' && agentProgramEnabled && (
                  <div className="mb-4">
                    <span className="block text-[11px] font-extrabold uppercase tracking-wider text-indigo-700 mb-2">
                      Select Account Type
                    </span>
                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setAccountType('customer');
                          setError('');
                        }}
                        className={`mti-option-card rounded-2xl border p-3 text-left cursor-pointer transition-all ${
                          accountType === 'customer'
                            ? 'border-blue-500 bg-gradient-to-br from-blue-50 via-cyan-50 to-indigo-50 ring-2 ring-blue-500/20 shadow-xs'
                            : 'border-slate-200 bg-white/80 hover:border-blue-200'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="h-7 w-7 rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white flex items-center justify-center shrink-0">
                            <UserCheck className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <span className="block text-xs font-extrabold text-[#00026E]">Customer</span>
                            <span className="block text-[10px] text-emerald-700 font-bold">Instant Activation</span>
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setAccountType('agent');
                          setError('');
                        }}
                        className={`mti-option-card rounded-2xl border p-3 text-left cursor-pointer transition-all ${
                          accountType === 'agent'
                            ? 'border-amber-500 bg-gradient-to-br from-amber-50 via-orange-50 to-rose-50 ring-2 ring-amber-500/25 shadow-xs'
                            : 'border-slate-200 bg-white/80 hover:border-amber-300'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="h-7 w-7 rounded-xl bg-gradient-to-br from-amber-500 via-orange-500 to-rose-500 text-white flex items-center justify-center shrink-0">
                            <Building2 className="h-4 w-4" />
                          </span>
                          <div className="min-w-0">
                            <span className="block text-xs font-extrabold text-[#00026E]">Travel Agent</span>
                            <span className="block text-[10px] text-amber-700 font-bold">Admin Approval Req.</span>
                          </div>
                        </div>
                      </button>
                    </div>
                  </div>
                )}

                {isAgentSignup && (
                  <div className="mb-4 rounded-2xl border border-amber-300/90 bg-gradient-to-r from-amber-50 via-yellow-50/80 to-orange-50 px-3.5 py-2.5 flex items-start gap-2.5">
                    <Sparkles className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                    <div className="text-[11px] text-amber-950 leading-relaxed">
                      <span className="font-extrabold">Admin Approval Required:</span> Complete your agency details and Trade License below. Once approved by Admin, sign in here with your email or Google account to access Net Agent Flight Fares.
                    </div>
                  </div>
                )}

                {error && (
                  <div className="mb-4 rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700 font-semibold">
                    {error}
                  </div>
                )}

                {notice && (
                  <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 font-semibold">
                    {notice}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-3.5">
                  {mode === 'signup' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name</label>
                      <div className="relative">
                        <User className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="MD Salim Bhuiyan"
                          className="mti-field-box mti-input-colorful w-full rounded-xl pl-9 pr-3 py-2 text-sm font-semibold text-[#00026E]"
                        />
                      </div>
                    </div>
                  )}

                  {isAgentSignup && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/75 via-blue-50/60 to-amber-50/60 p-3.5 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#00026E]">
                          <FileBadge2 className="h-4 w-4 text-indigo-600" />
                          Agency KYC &amp; Trade License Information
                        </span>
                        <span className="rounded-lg bg-[#00026E] text-[#FCCD03] px-2 py-0.5 text-[10px] font-extrabold uppercase">
                          B2B Agent
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Agency / Company Name *</label>
                          <div className="relative">
                            <Building2 className="h-3.5 w-3.5 text-indigo-500 absolute left-2.5 top-2.5" />
                            <input
                              type="text"
                              required
                              maxLength={140}
                              value={agentForm.agencyName}
                              onChange={(e) => setAgentForm({ ...agentForm, agencyName: e.target.value })}
                              placeholder="SkyBridge Holidays Ltd."
                              className="mti-field-box mti-input-colorful w-full rounded-xl pl-8 pr-3 py-2 text-xs font-semibold text-[#00026E]"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Trade License Number *</label>
                          <div className="relative">
                            <FileBadge2 className="h-3.5 w-3.5 text-amber-600 absolute left-2.5 top-2.5" />
                            <input
                              type="text"
                              required
                              maxLength={80}
                              value={agentForm.tradeLicenseNumber}
                              onChange={(e) => setAgentForm({ ...agentForm, tradeLicenseNumber: e.target.value })}
                              placeholder="TRAD/DNCC/045821/2026"
                              className="mti-field-box mti-input-colorful w-full rounded-xl pl-8 pr-3 py-2 text-xs font-mono font-bold text-[#00026E]"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Proprietor / Owner Name *</label>
                          <input
                            type="text"
                            maxLength={100}
                            value={agentForm.ownerName}
                            onChange={(e) => setAgentForm({ ...agentForm, ownerName: e.target.value })}
                            placeholder={name || 'Authorized Proprietor'}
                            className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-xs font-semibold text-[#00026E]"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Business Phone *</label>
                          <div className="relative">
                            <Phone className="h-3.5 w-3.5 text-emerald-600 absolute left-2.5 top-2.5" />
                            <input
                              type="tel"
                              required
                              maxLength={32}
                              value={agentForm.phone}
                              onChange={(e) => setAgentForm({ ...agentForm, phone: e.target.value })}
                              placeholder="+880 1711-000000"
                              className="mti-field-box mti-input-colorful w-full rounded-xl pl-8 pr-3 py-2 text-xs font-semibold text-[#00026E]"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">WhatsApp Desk</label>
                          <input
                            type="tel"
                            maxLength={32}
                            value={agentForm.whatsapp || ''}
                            onChange={(e) => setAgentForm({ ...agentForm, whatsapp: e.target.value })}
                            placeholder="+880 1711-000000"
                            className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-xs font-semibold text-[#00026E]"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">City / District *</label>
                          <input
                            type="text"
                            required
                            maxLength={80}
                            value={agentForm.businessCity || ''}
                            onChange={(e) => setAgentForm({ ...agentForm, businessCity: e.target.value })}
                            placeholder="Dhaka"
                            className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-xs font-semibold text-[#00026E]"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Office / Business Address *</label>
                          <div className="relative">
                            <MapPin className="h-3.5 w-3.5 text-blue-600 absolute left-2.5 top-2.5" />
                            <input
                              type="text"
                              required
                              maxLength={240}
                              value={agentForm.businessAddress}
                              onChange={(e) => setAgentForm({ ...agentForm, businessAddress: e.target.value })}
                              placeholder="House 14, Road 11, Banani, Dhaka-1213"
                              className="mti-field-box mti-input-colorful w-full rounded-xl pl-8 pr-3 py-2 text-xs font-semibold text-[#00026E]"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">Civil Aviation (CAAB) License</label>
                          <input
                            type="text"
                            maxLength={80}
                            value={agentForm.civilAviationLicense || ''}
                            onChange={(e) => setAgentForm({ ...agentForm, civilAviationLicense: e.target.value })}
                            placeholder="Optional CAAB # "
                            className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-xs font-semibold text-[#00026E]"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">ATAB Membership No.</label>
                          <input
                            type="text"
                            maxLength={60}
                            value={agentForm.atabNumber || ''}
                            onChange={(e) => setAgentForm({ ...agentForm, atabNumber: e.target.value })}
                            placeholder="Optional ATAB #"
                            className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-xs font-semibold text-[#00026E]"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">IATA Accreditation Code</label>
                          <input
                            type="text"
                            maxLength={40}
                            value={agentForm.iataCode || ''}
                            onChange={(e) => setAgentForm({ ...agentForm, iataCode: e.target.value })}
                            placeholder="Optional IATA #"
                            className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-xs font-semibold text-[#00026E]"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 mb-1">TIN / BIN Number</label>
                          <input
                            type="text"
                            maxLength={60}
                            value={agentForm.tinNumber || ''}
                            onChange={(e) => setAgentForm({ ...agentForm, tinNumber: e.target.value })}
                            placeholder="Optional Tax / TIN #"
                            className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-xs font-semibold text-[#00026E]"
                          />
                        </div>
                      </div>
                    </motion.div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Email</label>
                    <div className="relative">
                      <Mail className="h-4 w-4 text-blue-600/70 absolute left-3 top-2.5" />
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (error) setError('');
                        }}
                        placeholder="someone@example.com"
                        className="mti-field-box mti-input-colorful w-full rounded-xl pl-9 pr-3 py-2 text-sm font-semibold text-[#00026E]"
                      />
                    </div>
                  </div>

                  {mode !== 'reset' && (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-xs font-semibold text-slate-600">Password</label>
                        {mode === 'signin' && (
                          <button
                            type="button"
                            onClick={() => {
                              setError('');
                              setNotice('');
                              setMode('reset');
                            }}
                            className="text-[11px] font-semibold text-[#00026E] hover:underline cursor-pointer"
                          >
                            Forgot password?
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <Lock className="h-4 w-4 text-blue-600/70 absolute left-3 top-2.5" />
                        <input
                          type={showPwd ? 'text' : 'password'}
                          required
                          minLength={6}
                          autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (error) setError('');
                          }}
                          placeholder="••••••••"
                          className="mti-field-box mti-input-colorful w-full rounded-xl pl-9 pr-10 py-2 text-sm font-semibold text-[#00026E]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPwd((v) => !v)}
                          className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                          aria-label="Toggle password visibility"
                        >
                          {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={anyLoading}
                    className="mti-btn-colorful mti-cta-sheen w-full rounded-xl py-2.5 text-sm font-extrabold text-[#00026E] inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {loading && <InlineSpinner size="sm" tone="navy" />}
                    <span>
                      {loading
                        ? 'Processing...'
                        : mode === 'signin'
                          ? 'Sign In'
                          : mode === 'signup'
                            ? isAgentSignup
                              ? 'Submit Agent Application (Approval Required)'
                              : 'Sign Up'
                            : 'Send Reset Link'}
                    </span>
                  </button>
                </form>

                {mode !== 'reset' && (
                  <>
                    <div className="my-4 flex items-center gap-3">
                      <div className="h-px flex-1 bg-slate-200" />
                      <span className="text-xs font-medium text-slate-400">OR</span>
                      <div className="h-px flex-1 bg-slate-200" />
                    </div>

                    <button
                      type="button"
                      onClick={handleGoogle}
                      disabled={anyLoading}
                      className="mti-option-card w-full flex items-center justify-center gap-2.5 rounded-xl border border-indigo-200 bg-white/90 hover:bg-blue-50/70 py-2.5 text-sm font-semibold text-[#00026E] transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="#4285F4"
                          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                        />
                      </svg>
                      <span>
                        {googleLoading ? (
                          <span className="inline-flex items-center gap-2">
                            <InlineSpinner size="xs" tone="navy" />
                            <span>Connecting to Google...</span>
                          </span>
                        ) : mode === 'signin' ? (
                          'Continue with Google'
                        ) : isAgentSignup ? (
                          'Apply with Google (Agent KYC)'
                        ) : (
                          'Sign up with Google'
                        )}
                      </span>
                    </button>
                    <p className="mt-1.5 text-[11px] text-center text-slate-500 leading-relaxed">
                      Customer accounts activate immediately. Travel Agent accounts require Trade License verification &amp; Admin approval.
                    </p>
                  </>
                )}

                <p className="mt-5 text-center text-xs text-slate-600">
                  {mode === 'signin' ? (
                    <>
                      {"Don't have an account? "}
                      <button
                        type="button"
                        onClick={() => {
                          setError('');
                          setNotice('');
                          setMode('signup');
                        }}
                        className="font-bold text-[#00026E] hover:underline cursor-pointer"
                      >
                        Sign Up
                      </button>
                    </>
                  ) : (
                    <>
                      {'Already have an account? '}
                      <button
                        type="button"
                        onClick={() => {
                          setError('');
                          setNotice('');
                          setMode('signin');
                        }}
                        className="font-bold text-[#00026E] hover:underline cursor-pointer"
                      >
                        Sign In
                      </button>
                    </>
                  )}
                </p>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
