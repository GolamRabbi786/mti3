import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Award,
  BedDouble,
  Bookmark,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  CheckCircle2,
  Clock,
  Compass,
  Crown,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileText,
  Gift,
  Globe2,
  LayoutGrid,
  List,
  LogOut,
  MapPin,
  Palette,
  Plane,
  Plus,
  Printer,
  Receipt,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  User as UserIcon,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '../context/AuthContext.tsx';
import {
  canCancelBooking,
  canRequestTicketService,
  extractPaymentReference,
  extractPaymentTransactionRef,
  filterWalletTransactionsForAccount,
  formatUserFacingError,
  getCustomerTicketDisplay,
  getPaymentVerificationStatusMeta,
  getTicketServiceSummaryMeta,
  resolvePassengerTicketNumber,
  sanitizeSavedTravelerPayload,
} from '../lib/businessLogic.ts';
import { downloadETicketPdf } from '../lib/eticketPdf.ts';
import { triggerSmartPrint } from '../lib/pdfDelivery.ts';
import { downloadPaymentReceiptPdf } from '../lib/receiptPdf.ts';
import { getActiveAuthToken, getActiveClientUser, isServerAuthUid } from '../lib/serverAuthSession.ts';
import { loadLocalBookingsForUser, mergeRemoteAndLocalBookings, upsertLocalBooking } from '../lib/localBookings.ts';
import {
  createReviewDoc,
  deleteReviewDoc,
  deleteSavedItemDoc,
  deleteTravelerDoc,
  fetchUserBookings,
  fetchUserReviews,
  fetchUserTravelers,
  fetchUserWalletTransactions,
  makeSafeId,
  payBookingWithMainBalance,
  saveTravelerDoc,
  updateOwnProfile,
} from '../lib/firestoreService.ts';
import {
  CUSTOM_PROFILE_THEMES,
  loadActiveCustomProfileId,
  loadLocalCustomProfiles,
  loadLocalGuestProfile,
  resolveProfileThemeMeta,
  saveActiveCustomProfileId,
  saveLocalCustomProfiles,
  saveLocalGuestProfile,
  updateLocalUserProfile,
} from '../lib/localProfiles.ts';
import type {
  Booking,
  CustomProfileField,
  CustomProfileTheme,
  Review,
  SavedTraveler,
  UserProfile,
  WalletTransaction,
} from '../lib/types.ts';
import {
  AnimatedCountryField,
  AnimatedGenderSelector,
  AnimatedSelectField,
  FieldDatePicker,
} from './AnimatedFormControls.tsx';
import { AirlineVerificationPanel } from './AirlineVerificationPanel.tsx';
import { applyMotionMode, getMotionMode, InlineSpinner, type MotionMode } from './BrandEmblems.tsx';
import { PaymentLogo, type PaymentBrandId } from './PaymentLogos.tsx';
import { PaymentReceiptModal } from './PaymentReceiptModal.tsx';
import { PaymentSlipViewerModal, type PaymentSlipModalData } from './PaymentSlipViewerModal.tsx';
import { CancelPendingBookingModal, TicketAfterSalesModal } from './TicketAfterSalesModal.tsx';
import type { ProfileSection } from './TopNav.tsx';

function resolvePaymentBrand(method?: string): PaymentBrandId {
  const m = (method || '').toLowerCase();
  if (m.includes('main balance') || m.includes('wallet') || m.includes('advance deposit')) return 'wallet';
  if (m.includes('bkash')) return 'bkash';
  if (m.includes('nagad')) return 'nagad';
  if (m.includes('rocket')) return 'rocket';
  if (m.includes('upay')) return 'upay';
  if (m.includes('tap')) return 'tap';
  if (m.includes('brac')) return 'brac';
  if (m.includes('eastern') || m.includes('ebl')) return 'ebl';
  if (m.includes('npsb') || m.includes('rtgs')) return 'npsb';
  if (m.includes('net banking')) return 'netbanking';
  if (m.includes('emi') || m.includes('visa') || m.includes('card')) return 'visa';
  return 'card';
}

async function resizeImageFileToSquareDataUrl(file: File, maxSize = 256): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid PNG, JPEG, or WebP image file.');
  }
  const rawUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Unable to decode this image format.'));
    el.src = rawUrl;
  });
  const canvas = document.createElement('canvas');
  canvas.width = maxSize;
  canvas.height = maxSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas image processor unavailable.');
  const side = Math.min(img.width, img.height);
  const sx = Math.max(0, (img.width - side) / 2);
  const sy = Math.max(0, (img.height - side) / 2);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, maxSize, maxSize);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, maxSize, maxSize);
  const webp = canvas.toDataURL('image/webp', 0.86);
  if (webp.startsWith('data:image/webp') && webp.length < 400_000) {
    return webp;
  }
  return canvas.toDataURL('image/jpeg', 0.86);
}

interface ProfilePortalProps {
  mode: 'profile' | 'bookings' | 'saved' | 'reviews';
  initialSection?: ProfileSection;
  onOpenAuth: () => void;
  onPayBooking: (booking: Booking) => void;
  onOpenDeposit?: (suggestedUsd?: number) => void;
}

export function ProfilePortal({
  mode,
  initialSection = 'personal',
  onOpenAuth,
  onPayBooking,
  onOpenDeposit,
}: ProfilePortalProps) {
  const {
    firebaseUser,
    isLocalSession,
    emailVerified,
    userProfile,
    walletBalance,
    savedItems,
    settings,
    currency,
    setCurrency,
    formatPrice,
    refreshProfile,
    resendVerification,
    signOut,
  } = useAuth();
  const activeAuthUser = getActiveClientUser();
  const isActuallyVerified = Boolean(
    emailVerified ||
      activeAuthUser?.emailVerified ||
      firebaseUser?.emailVerified ||
      isServerAuthUid(firebaseUser?.uid),
  );

  const [section, setSection] = useState<ProfileSection>(initialSection);
  const [motionMode, setMotionMode] = useState<MotionMode>(() => getMotionMode());
  const [editingProfile, setEditingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileNotice, setProfileNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  // Expanded KYC & Aviation Profile Form
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    phone: '',
    whatsapp: '',
    company: '',
    profession: '',
    dob: '',
    nid: '',
    gender: 'Male',
    maritalStatus: 'Single',
    bloodGroup: '',
    presentAddress: '',
    permanentAddress: '',
    passportNumber: '',
    passportExpiry: '',
    passportCountry: 'Bangladesh',
    emergencyContact: '',
    nationality: 'Bangladesh',
    religion: 'Islam',
    preferredLanguage: 'English',
    homeAirport: 'DAC',
    seatPreference: 'Window',
    mealPreference: 'Standard',
    frequentFlyer: '',
    bio: '',
    profileTheme: 'aurora' as CustomProfileTheme,
    avatarBadge: 'MTI',
    avatarUrl: '',
  });

  // Custom Profiles & Saved Travelers Builder State
  const [travelers, setTravelers] = useState<SavedTraveler[]>(() => loadLocalCustomProfiles());
  const [activeCustomId, setActiveCustomId] = useState<string>(() => loadActiveCustomProfileId());
  const [editingTravelerId, setEditingTravelerId] = useState<string | null>(null);
  const [savingTraveler, setSavingTraveler] = useState(false);
  const [travelerNotice, setTravelerNotice] = useState('');
  const [newTraveler, setNewTraveler] = useState<{
    profileLabel: string;
    profileCategory: string;
    title: SavedTraveler['title'];
    firstName: string;
    lastName: string;
    email: string;
    phone: string;
    dob: string;
    gender: string;
    nid: string;
    nationality: string;
    passportNumber: string;
    passportExpiry: string;
    passportCountry: string;
    frequentFlyer: string;
    seatPreference: string;
    mealPreference: string;
    homeAirport: string;
    company: string;
    notes: string;
    colorTheme: CustomProfileTheme;
    isDefault: boolean;
    customFields: CustomProfileField[];
  }>({
    profileLabel: '',
    profileCategory: 'Personal',
    title: 'MR.',
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    dob: '',
    gender: 'Male',
    nid: '',
    nationality: 'Bangladesh',
    passportNumber: '',
    passportExpiry: '',
    passportCountry: 'Bangladesh',
    frequentFlyer: '',
    seatPreference: 'Window',
    mealPreference: 'Standard',
    homeAirport: 'DAC',
    company: '',
    notes: '',
    colorTheme: 'aurora',
    isDefault: false,
    customFields: [],
  });
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [walletTxs, setWalletTxs] = useState<WalletTransaction[]>([]);
  const [payingWalletId, setPayingWalletId] = useState<string | null>(null);
  const [walletNotice, setWalletNotice] = useState('');
  const [bookingFilter, setBookingFilter] = useState<'all' | 'pending' | 'confirmed' | 'cancelled'>('all');
  const [bookingViewMode, setBookingViewMode] = useState<'cards' | 'table'>('cards');
  const [reviews, setReviews] = useState<Review[]>([]);
  const [revTarget, setRevTarget] = useState('');
  const [revType, setRevType] = useState<'hotel' | 'tour' | 'flight'>('hotel');
  const [revRating, setRevRating] = useState(5);
  const [revComment, setRevComment] = useState('');
  const [invoiceBooking, setInvoiceBooking] = useState<Booking | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [afterSalesTarget, setAfterSalesTarget] = useState<Booking | null>(null);
  const [receiptTarget, setReceiptTarget] = useState<Booking | null>(null);
  const [slipViewerData, setSlipViewerData] = useState<PaymentSlipModalData | null>(null);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    const source = userProfile ?? loadLocalGuestProfile();
    if (source) {
      setForm({
        firstName: source.firstName || source.displayName?.split(' ')[0] || '',
        lastName: source.lastName || source.displayName?.split(' ').slice(1).join(' ') || '',
        phone: source.phone || '',
        whatsapp: source.whatsapp || '',
        company: source.company || '',
        profession: source.profession || '',
        dob: source.dob || '',
        nid: source.nid || '',
        gender: source.gender || 'Male',
        maritalStatus: source.maritalStatus || 'Single',
        bloodGroup: source.bloodGroup || '',
        presentAddress: source.presentAddress || '',
        permanentAddress: source.permanentAddress || '',
        passportNumber: source.passportNumber || '',
        passportExpiry: source.passportExpiry || '',
        passportCountry: source.passportCountry || 'Bangladesh',
        emergencyContact: source.emergencyContact || '',
        nationality: source.nationality || 'Bangladesh',
        religion: source.religion || 'Islam',
        preferredLanguage: source.preferredLanguage || 'English',
        homeAirport: source.homeAirport || 'DAC',
        seatPreference: source.seatPreference || 'Window',
        mealPreference: source.mealPreference || 'Standard',
        frequentFlyer: source.frequentFlyer || '',
        bio: source.bio || '',
        profileTheme: (source.profileTheme as CustomProfileTheme) || 'aurora',
        avatarBadge: source.avatarBadge || 'MTI',
        avatarUrl: source.avatarUrl || '',
      });
      setAvatarBroken(false);
    }
  }, [userProfile]);

  useEffect(() => {
    setBookings([]);
    setReviews([]);
    setWalletTxs([]);
  }, [firebaseUser?.uid]);

  const loadData = useCallback(async () => {
    const activeUid = firebaseUser?.uid ?? '';
    const localCustom = loadLocalCustomProfiles();
    if (!activeUid) {
      setBookings([]);
      setTravelers(localCustom);
      setReviews([]);
      setWalletTxs([]);
      return;
    }
    const localForAccount = loadLocalBookingsForUser(activeUid);
    setBookings(localForAccount);
    try {
      const [bks, trvs, revs, txs] = await Promise.all([
        fetchUserBookings(activeUid, firebaseUser?.email).catch(() => []),
        fetchUserTravelers(activeUid).catch(() => localCustom),
        fetchUserReviews(activeUid).catch(() => []),
        fetchUserWalletTransactions(activeUid).catch(() => []),
      ]);
      setBookings(
        mergeRemoteAndLocalBookings(bks, loadLocalBookingsForUser(activeUid), {
          accountUid: activeUid,
        }),
      );
      const mergedTravelers =
        trvs.length > 0
          ? [
              ...trvs,
              ...localCustom.filter((lc) => !trvs.some((rt) => rt.id === lc.id)),
            ]
          : localCustom;
      setTravelers(mergedTravelers);
      const defaultRemote = mergedTravelers.find((t) => t.isDefault);
      if (defaultRemote && !loadActiveCustomProfileId()) {
        setActiveCustomId(defaultRemote.id);
        saveActiveCustomProfileId(defaultRemote.id);
      }
      setReviews(revs);
      setWalletTxs(filterWalletTransactionsForAccount(txs, activeUid));
    } catch (err) {
      setBookings(loadLocalBookingsForUser(activeUid));
      setTravelers(localCustom);
      setActionError(formatUserFacingError(err, 'Unable to load your account records.'));
    }
  }, [firebaseUser?.uid, firebaseUser?.email]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handlePayBookingWithMainBalance = async (bk: Booking) => {
    setActionError('');
    setWalletNotice('');
    if (!firebaseUser) {
      onOpenAuth();
      return;
    }
    if (walletBalance + 0.02 < bk.totalAmount) {
      setActionError(
        `Insufficient Main Balance (${formatPrice(walletBalance)}). Please deposit at least ${formatPrice(
          Math.max(0, bk.totalAmount - walletBalance),
        )}.`,
      );
      return;
    }
    setPayingWalletId(bk.id);
    try {
      const res = await payBookingWithMainBalance({
        userId: firebaseUser.uid,
        userEmail: bk.customerEmail || firebaseUser.email || '',
        userName: userProfile?.displayName || bk.customerName,
        payableUsd: bk.totalAmount,
        existingBooking: bk,
        note: `Issued & confirmed via Main Balance (${bk.bookingRef})`,
      });
      upsertLocalBooking({
        ...bk,
        id: res.bookingId,
        userId: firebaseUser.uid,
        status: 'confirmed',
        paymentStatus: 'paid',
        paymentMethod: 'Main Balance (Advance Deposit)',
        walletTxId: res.walletTxId,
        updatedAt: new Date().toISOString(),
      });
      await refreshProfile().catch(() => false);
      await loadData();
      setWalletNotice(
        `Booking ${bk.bookingRef} confirmed using Main Balance! Remaining balance: ${formatPrice(res.balanceAfter)}.`,
      );
    } catch (err) {
      setActionError(formatUserFacingError(err, 'Unable to settle booking with Main Balance.'));
    } finally {
      setPayingWalletId(null);
    }
  };

  if (!firebaseUser && mode !== 'profile') {
    return (
      <div className="mti-stage-animated min-h-[70vh] flex items-center justify-center p-6">
        <div className="mti-modal-colorful max-w-md w-full text-center shadow-sm">
          <div className="mti-colorful-top-ribbon" aria-hidden="true" />
          <div className="p-8">
            <UserIcon className="h-12 w-12 text-[#00026E] mx-auto" />
            <h2 className="text-xl font-extrabold text-[#00026E] mt-3">Sign in to access your account</h2>
            <p className="text-xs text-slate-600 mt-1">
              View your bookings, saved travelers, e-tickets, wishlist, and Club Limitless rewards.
            </p>
            <button
              type="button"
              onClick={onOpenAuth}
              className="mti-btn-colorful mt-5 w-full rounded-xl py-3 text-sm font-extrabold cursor-pointer"
            >
              Sign In / Sign Up
            </button>
          </div>
        </div>
      </div>
    );
  }

  const resetCustomProfileForm = () => {
    setEditingTravelerId(null);
    setNewTraveler({
      profileLabel: '',
      profileCategory: 'Personal',
      title: 'MR.',
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      dob: '',
      gender: 'Male',
      nid: '',
      nationality: 'Bangladesh',
      passportNumber: '',
      passportExpiry: '',
      passportCountry: 'Bangladesh',
      frequentFlyer: '',
      seatPreference: 'Window',
      mealPreference: 'Standard',
      homeAirport: 'DAC',
      company: '',
      notes: '',
      colorTheme: 'aurora',
      isDefault: false,
      customFields: [],
    });
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAvatar(true);
    setActionError('');
    setProfileNotice('');
    try {
      const dataUrl = await resizeImageFileToSquareDataUrl(file, 256);
      if (firebaseUser && !isLocalSession) {
        const token =
          (await getActiveAuthToken(true)) ||
          (await (getActiveClientUser() ?? firebaseUser).getIdToken(true));
        const res = await fetch('/api/profile/avatar', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ imageBase64: dataUrl }),
        });
        const data = (await res.json().catch(() => ({}))) as { avatarUrl?: string; error?: string };
        if (!res.ok || !data.avatarUrl) {
          throw new Error(data.error || 'Failed to upload profile photo.');
        }
        await updateOwnProfile(firebaseUser.uid, { avatarUrl: data.avatarUrl });
        setForm((prev) => ({ ...prev, avatarUrl: data.avatarUrl || '' }));
        setAvatarBroken(false);
        await refreshProfile();
        setProfileNotice('Profile photo updated and synced to your account.');
      } else {
        const nextForm = { ...form, avatarUrl: dataUrl };
        setForm(nextForm);
        setAvatarBroken(false);
        if (isLocalSession && firebaseUser) {
          updateLocalUserProfile(firebaseUser.uid, { avatarUrl: dataUrl });
          await refreshProfile();
          setProfileNotice('Profile photo saved to your account on this device.');
        } else {
          saveLocalGuestProfile({
            ...nextForm,
            displayName: `${nextForm.firstName} ${nextForm.lastName}`.trim() || 'Guest Traveler',
          });
          setProfileNotice('Profile photo saved locally. Sign in to sync across devices.');
        }
      }
    } catch (err) {
      setActionError(formatUserFacingError(err, 'Unable to update your profile photo.'));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setUploadingAvatar(true);
    setActionError('');
    setProfileNotice('');
    try {
      if (firebaseUser) {
        try {
          await updateOwnProfile(firebaseUser.uid, { avatarUrl: '' });
          setForm((prev) => ({ ...prev, avatarUrl: '' }));
          await refreshProfile();
          setProfileNotice('Profile photo removed.');
        } catch {
          updateLocalUserProfile(firebaseUser.uid, { avatarUrl: '' });
          setForm((prev) => ({ ...prev, avatarUrl: '' }));
          await refreshProfile();
          setProfileNotice('Profile photo removed from this device.');
        }
      } else {
        const nextForm = { ...form, avatarUrl: '' };
        setForm(nextForm);
        saveLocalGuestProfile({
          ...nextForm,
          displayName: `${nextForm.firstName} ${nextForm.lastName}`.trim() || 'Guest Traveler',
        });
        setProfileNotice('Profile photo removed.');
      }
    } catch (err) {
      setActionError(formatUserFacingError(err, 'Unable to remove profile photo.'));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileNotice('');
    setActionError('');
    try {
      const displayName = `${form.firstName} ${form.lastName}`.trim() || userProfile?.displayName || 'Traveler';
      if (firebaseUser) {
        try {
          await updateOwnProfile(firebaseUser.uid, { ...form, displayName });
          await refreshProfile();
          setProfileNotice('Profile & traveler preferences synced to your MTI account.');
        } catch {
          // Firestore rules may reject the write — keep it on this device instead.
          updateLocalUserProfile(firebaseUser.uid, { ...form, displayName } as Partial<UserProfile>);
          await refreshProfile();
          setEditingProfile(false);
          setProfileNotice('Profile saved on this device. Cloud sync is unavailable for this account.');
        }
      } else {
        saveLocalGuestProfile({ ...form, displayName });
        setEditingProfile(false);
        setProfileNotice('Profile saved in this browser. Sign in anytime to sync across devices.');
      }
    } catch (err) {
      setActionError(formatUserFacingError(err, 'Unable to update your profile.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSaveCustomProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError('');
    setTravelerNotice('');
    if (!newTraveler.firstName.trim() || !newTraveler.lastName.trim()) {
      setActionError('Please enter both first and last name for this custom profile.');
      return;
    }
    setSavingTraveler(true);
    try {
      const currentActive = getActiveClientUser();
      const canCloudWrite = Boolean(
        !isLocalSession &&
          firebaseUser &&
          (isActuallyVerified || currentActive?.emailVerified || isServerAuthUid(firebaseUser.uid)),
      );
      const cleanId = editingTravelerId || makeSafeId('trv');
      const resolvedLabel =
        newTraveler.profileLabel.trim() ||
        `${newTraveler.profileCategory} · ${newTraveler.firstName.trim()}`;

      const payloadInput = {
        ...newTraveler,
        id: cleanId,
        userId: firebaseUser?.uid || 'guest_local',
        profileLabel: resolvedLabel,
        customFields: newTraveler.customFields
          .map((cf) => ({ label: cf.label.trim(), value: cf.value.trim() }))
          .filter((cf) => cf.label.length > 0),
      };

      if (canCloudWrite && firebaseUser) {
        await (currentActive ?? firebaseUser).getIdToken(true).catch(() => undefined);
        const savedId = await saveTravelerDoc(firebaseUser.uid, {
          ...payloadInput,
          id: editingTravelerId || undefined,
        });
        if (payloadInput.isDefault) {
          setActiveCustomId(savedId);
          saveActiveCustomProfileId(savedId);
        }
        resetCustomProfileForm();
        setTravelerNotice(
          editingTravelerId
            ? 'Custom profile updated and synced to Firestore.'
            : 'Custom profile created and synced to Firestore.',
        );
        await loadData();
      } else {
        const cleanDoc = sanitizeSavedTravelerPayload(payloadInput) as unknown as SavedTraveler;
        const nowIso = new Date().toISOString();
        const localRecord: SavedTraveler = {
          ...cleanDoc,
          createdAt: editingTravelerId
            ? travelers.find((t) => t.id === editingTravelerId)?.createdAt || nowIso
            : nowIso,
          updatedAt: nowIso,
        };
        const existingLocal = loadLocalCustomProfiles();
        const nextList = editingTravelerId
          ? existingLocal.map((item) => (item.id === editingTravelerId ? localRecord : item))
          : [localRecord, ...existingLocal.filter((item) => item.id !== localRecord.id)];
        const normalizedList = localRecord.isDefault
          ? nextList.map((item) => ({ ...item, isDefault: item.id === localRecord.id }))
          : nextList;
        saveLocalCustomProfiles(normalizedList);
        if (localRecord.isDefault) {
          setActiveCustomId(localRecord.id);
          saveActiveCustomProfileId(localRecord.id);
        }
        setTravelers((prev) => {
          const withoutCurrent = prev.filter((item) => item.id !== localRecord.id);
          const combined = [localRecord, ...withoutCurrent];
          return localRecord.isDefault
            ? combined.map((item) => ({ ...item, isDefault: item.id === localRecord.id }))
            : combined;
        });
        resetCustomProfileForm();
        setTravelerNotice(
          firebaseUser
            ? 'Saved locally (verify your email to unlock Firestore cloud sync).'
            : 'Custom profile saved locally! Sign in anytime to sync to cloud.',
        );
      }
    } catch (err) {
      setActionError(formatUserFacingError(err, 'Unable to save custom profile.'));
    } finally {
      setSavingTraveler(false);
    }
  };

  const handleEditCustomProfile = (profile: SavedTraveler) => {
    setEditingTravelerId(profile.id);
    setNewTraveler({
      profileLabel: profile.profileLabel || '',
      profileCategory: profile.profileCategory || 'Personal',
      title: profile.title || 'MR.',
      firstName: profile.firstName || '',
      lastName: profile.lastName || '',
      email: profile.email || '',
      phone: profile.phone || '',
      dob: profile.dob || '',
      gender: profile.gender || 'Male',
      nid: profile.nid || '',
      nationality: profile.nationality || 'Bangladesh',
      passportNumber: profile.passportNumber || '',
      passportExpiry: profile.passportExpiry || '',
      passportCountry: profile.passportCountry || 'Bangladesh',
      frequentFlyer: profile.frequentFlyer || '',
      seatPreference: profile.seatPreference || 'Window',
      mealPreference: profile.mealPreference || 'Standard',
      homeAirport: profile.homeAirport || 'DAC',
      company: profile.company || '',
      notes: profile.notes || '',
      colorTheme: (profile.colorTheme as CustomProfileTheme) || 'aurora',
      isDefault: Boolean(profile.isDefault),
      customFields: Array.isArray(profile.customFields) ? profile.customFields.map((c) => ({ ...c })) : [],
    });
    setTravelerNotice(`Editing "${profile.profileLabel || `${profile.firstName} ${profile.lastName}`}"`);
  };

  const handleDeleteCustomProfile = async (profileId: string) => {
    setActionError('');
    setTravelerNotice('');
    try {
      const localList = loadLocalCustomProfiles().filter((item) => item.id !== profileId);
      saveLocalCustomProfiles(localList);
      if (activeCustomId === profileId) {
        setActiveCustomId('');
        saveActiveCustomProfileId('');
      }
      if (editingTravelerId === profileId) {
        resetCustomProfileForm();
      }
      if (firebaseUser && (isActuallyVerified || getActiveClientUser()?.emailVerified || isServerAuthUid(firebaseUser.uid))) {
        await deleteTravelerDoc(firebaseUser.uid, profileId).catch(() => undefined);
      }
      setTravelers((prev) => prev.filter((item) => item.id !== profileId));
      setTravelerNotice('Custom profile removed.');
    } catch (err) {
      setActionError(formatUserFacingError(err, 'Unable to remove custom profile.'));
    }
  };

  const handleSetActiveCustomProfile = (profile: SavedTraveler) => {
    setActiveCustomId(profile.id);
    saveActiveCustomProfileId(profile.id);
    const localList = loadLocalCustomProfiles();
    if (localList.some((p) => p.id === profile.id)) {
      saveLocalCustomProfiles(
        localList.map((p) => ({ ...p, isDefault: p.id === profile.id })),
      );
    }
    setTravelers((prev) => prev.map((p) => ({ ...p, isDefault: p.id === profile.id })));
    setTravelerNotice(`Activated "${profile.profileLabel || `${profile.firstName} ${profile.lastName}`}" as your active travel profile.`);
  };

  const handleApplyCustomToPersonal = (profile: SavedTraveler) => {
    setForm((prev) => ({
      ...prev,
      firstName: profile.firstName || prev.firstName,
      lastName: profile.lastName || prev.lastName,
      phone: profile.phone || prev.phone,
      dob: profile.dob || prev.dob,
      nid: profile.nid || prev.nid,
      gender: profile.gender || prev.gender,
      nationality: profile.nationality || prev.nationality,
      passportNumber: profile.passportNumber || prev.passportNumber,
      passportExpiry: profile.passportExpiry || prev.passportExpiry,
      passportCountry: profile.passportCountry || prev.passportCountry,
      company: profile.company || prev.company,
      homeAirport: profile.homeAirport || prev.homeAirport,
      seatPreference: profile.seatPreference || prev.seatPreference,
      mealPreference: profile.mealPreference || prev.mealPreference,
      frequentFlyer: profile.frequentFlyer || prev.frequentFlyer,
      profileTheme: (profile.colorTheme as CustomProfileTheme) || prev.profileTheme,
    }));
    setSection('personal');
    setEditingProfile(true);
    setProfileNotice(`Loaded fields from "${profile.profileLabel || profile.firstName}" — review & click Save to apply.`);
  };

  const handleCreateReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError('');
    if (!firebaseUser) {
      onOpenAuth();
      return;
    }
    const currentActive = getActiveClientUser() ?? firebaseUser;
    if (!isActuallyVerified && !currentActive?.emailVerified && !isServerAuthUid(currentActive?.uid)) {
      const ok = await refreshProfile().catch(() => false);
      if (!ok && !getActiveClientUser()?.emailVerified) {
        setActionError('Please verify your email address before publishing a review.');
        return;
      }
    }
    await currentActive.getIdToken(true).catch(() => undefined);
    if (revTarget.trim().length < 2 || revComment.trim().length < 2) {
      setActionError('Please enter a property/airline name and a short comment.');
      return;
    }
    try {
      await createReviewDoc({
        userId: firebaseUser.uid,
        authorName: userProfile?.displayName || 'Traveler',
        targetType: revType,
        targetTitle: revTarget.trim(),
        rating: revRating,
        comment: revComment.trim(),
      });
      setRevTarget('');
      setRevComment('');
      await loadData();
    } catch (err) {
      setActionError(formatUserFacingError(err, 'Unable to publish review.'));
    }
  };

  const filteredBookings = bookings.filter((b) => bookingFilter === 'all' || b.status === bookingFilter);

  return (
    <div className="mti-stage-animated min-h-screen py-8">
      <div className="max-w-[1180px] mx-auto px-4 sm:px-6">
        {!firebaseUser && mode === 'profile' ? (
          <div className="mb-5 rounded-2xl mti-profile-card-colorful border border-blue-200 px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs shadow-xs">
            <div className="relative z-10 flex items-center gap-2.5 text-[#00026E]">
              <Sparkles className="h-4 w-4 text-amber-500 shrink-0" />
              <span>
                <strong>Guest Profile Studio:</strong> Your expanded traveler info &amp; custom profiles save instantly in this browser. Sign in anytime to sync across devices.
              </span>
            </div>
            <button
              type="button"
              onClick={onOpenAuth}
              className="relative z-10 rounded-xl bg-gradient-to-r from-[#00026E] to-blue-700 px-4 py-2 font-extrabold text-white shadow-xs cursor-pointer"
            >
              Sign In / Cloud Sync
            </button>
          </div>
        ) : firebaseUser && !isActuallyVerified ? (
          <div className="mb-5 rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
            <span>Please verify your email ({firebaseUser.email}) to unlock bookings, cloud profile sync &amp; inquiries.</span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  setActionError('');
                  try {
                    await resendVerification();
                    setProfileNotice('Verification email sent. Please check your inbox.');
                  } catch (err) {
                    setActionError(formatUserFacingError(err, 'Unable to send verification email.'));
                  }
                }}
                className="rounded-lg bg-amber-600 px-3 py-1.5 font-bold text-white cursor-pointer"
              >
                Resend Verification Email
              </button>
              <button
                type="button"
                onClick={() => void refreshProfile()}
                className="rounded-lg bg-white border border-amber-300 px-3 py-1.5 font-bold text-[#00026E] cursor-pointer"
              >
                Refresh Status
              </button>
            </div>
          </div>
        ) : null}

        {actionError && (
          <div className="mb-5 rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-800">
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError('')}
              className="font-bold text-rose-700 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* BOOKINGS VIEW */}
        {mode === 'bookings' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-2xl font-extrabold text-[#00026E]">My Bookings</h1>
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="mti-fare-list-bg flex gap-1.5 p-1 rounded-xl border border-blue-200/70 text-xs font-bold shadow-xs">
                  {(['all', 'pending', 'confirmed', 'cancelled'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setBookingFilter(st)}
                      className={`mti-option-card px-3 py-1.5 rounded-lg capitalize cursor-pointer ${
                        bookingFilter === st
                          ? 'bg-gradient-to-r from-[#00026E] to-blue-700 text-white shadow-xs'
                          : 'text-slate-700 hover:text-[#00026E]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                <div className="mti-fare-list-bg inline-flex rounded-xl border border-blue-200/70 p-1 items-center shadow-xs">
                  {([
                    { id: 'cards' as const, label: 'Cards', Icon: LayoutGrid },
                    { id: 'table' as const, label: 'Table', Icon: List },
                  ]).map(({ id, label, Icon }) => {
                    const active = bookingViewMode === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setBookingViewMode(id)}
                        className={`relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                          active ? 'text-white' : 'text-slate-600 hover:text-[#00026E]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="profile-bookings-view-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#00026E] via-blue-700 to-indigo-700"
                          />
                        )}
                        <Icon className="h-3.5 w-3.5 relative z-10" />
                        <span className="relative z-10">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {filteredBookings.length === 0 ? (
              <div className="mti-fare-list-bg rounded-2xl border border-blue-200/70 p-10 text-center text-xs text-slate-600 shadow-xs">
                <Briefcase className="h-10 w-10 text-blue-300 mx-auto mb-2" />
                No bookings found in this category.
              </div>
            ) : bookingViewMode === 'table' ? (
              <div className="mti-fare-list-bg rounded-2xl border border-blue-200/70 overflow-hidden shadow-xs">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-bold">
                        <th className="py-3 px-4">Reference &amp; PNR</th>
                        <th className="py-3 px-4">Itinerary</th>
                        <th className="py-3 px-4">Dates</th>
                        <th className="py-3 px-4">Status &amp; Ticket Care</th>
                        <th className="py-3 px-4 text-right">Amount</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {filteredBookings.map((b) => {
                        const ticketInfo = getCustomerTicketDisplay(b);
                        const afterSales = getTicketServiceSummaryMeta(b);
                        const verifyMeta = getPaymentVerificationStatusMeta(b);
                        const rowTrx = b.paymentTrxId || extractPaymentTransactionRef(b.notes);
                        return (
                          <tr key={b.id} className="hover:bg-slate-50/70">
                            <td className="py-3.5 px-4 font-mono whitespace-nowrap">
                              <div className="font-extrabold text-[#00026E]">{b.bookingRef}</div>
                              {ticketInfo.isReady && (
                                <div className="text-[11px] text-emerald-700 font-semibold max-w-[230px] whitespace-normal break-all">
                                  {ticketInfo.airlinePnr} · {ticketInfo.ticketNumber}
                                </div>
                              )}
                              {rowTrx && (
                                <div className="text-[10px] text-indigo-700 font-semibold">
                                  TrxID: {rowTrx}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-bold text-slate-900">{b.title}</div>
                              <div className="text-slate-500">
                                {b.origin ? `${b.origin} → ${b.destination}` : b.destination} · {b.travelersCount} pax
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-slate-700 whitespace-nowrap">
                              {b.checkInDate || 'TBD'}{b.checkOutDate ? ` → ${b.checkOutDate}` : ''}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                b.status === 'confirmed' || b.status === 'completed'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : b.status === 'cancelled'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-amber-100 text-amber-800'
                              }`}>
                                {b.status} · {b.paymentStatus}
                              </span>
                              {(verifyMeta.isProcessing || verifyMeta.isRejected) && (
                                <div className={`mt-1 inline-block ml-1 px-2 py-0.5 rounded border text-[10px] font-extrabold uppercase ${verifyMeta.badgeClass}`}>
                                  {verifyMeta.label}
                                </div>
                              )}
                              {afterSales && (
                                <div className={`mt-1 inline-block px-2 py-0.5 rounded border text-[10px] font-extrabold ${afterSales.badgeClass}`}>
                                  {afterSales.shortTypeLabel}: {afterSales.statusLabel}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono font-extrabold text-[#00026E] whitespace-nowrap">
                              {formatPrice(b.totalAmount, b.currency)}
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                {(b.paymentSlipDataUrl || b.paymentTrxId) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setSlipViewerData({
                                        title: `Payment Proof · ${b.bookingRef}`,
                                        subtitle: b.title,
                                        referenceCode: b.bookingRef,
                                        paymentMethod: b.paymentMethod,
                                        paymentTrxId: rowTrx || extractPaymentReference(b.paymentMethod, b.paymentTrxId),
                                        slipDataUrl: b.paymentSlipDataUrl,
                                        slipName: b.paymentSlipName,
                                        amountLabel: formatPrice(b.totalAmount, b.currency),
                                        verificationStatus: verifyMeta.status,
                                        submittedBy: b.customerEmail,
                                        submittedAt: b.paymentSubmittedAt,
                                        verifiedByEmail: b.paymentVerifiedByEmail,
                                        verifiedAt: b.paymentVerifiedAt,
                                        verificationNote: b.paymentVerificationNote,
                                      })
                                    }
                                    className="px-2.5 py-1.5 rounded-md border border-indigo-200 bg-indigo-50 text-[#00026E] font-bold cursor-pointer inline-flex items-center gap-1"
                                  >
                                    <Eye className="h-3 w-3" /> Slip
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setReceiptTarget(b)}
                                  className="px-2.5 py-1.5 rounded-md border border-slate-200 text-[#00026E] font-bold cursor-pointer"
                                >
                                  Receipt
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setInvoiceBooking(b)}
                                  className="px-2.5 py-1.5 rounded-md bg-[#00026E] text-white font-bold cursor-pointer"
                                >
                                  Details
                                </button>
                                {b.paymentStatus === 'unpaid' && b.status === 'pending' && (
                                  <>
                                    {firebaseUser && walletBalance + 0.02 >= b.totalAmount && (
                                      <button
                                        type="button"
                                        disabled={payingWalletId === b.id}
                                        onClick={() => void handlePayBookingWithMainBalance(b)}
                                        className="rounded-md bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1.5 text-white font-extrabold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                                      >
                                        <Wallet className="h-3 w-3" />
                                        {payingWalletId === b.id ? 'Issuing...' : 'Pay w/ Balance'}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => onPayBooking(b)}
                                      className="mti-btn-colorful px-3 py-1.5 rounded-md font-extrabold whitespace-nowrap shrink-0 cursor-pointer"
                                    >
                                      {verifyMeta.isRejected ? 'Resubmit Proof' : verifyMeta.isProcessing ? 'Update Proof' : 'Pay'}
                                    </button>
                                  </>
                                )}
                                {canCancelBooking(b) && (
                                  <button
                                    type="button"
                                    onClick={() => setCancelTarget(b)}
                                    className="px-2.5 py-1.5 rounded-md border border-rose-200 text-rose-700 font-bold cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                )}
                                {canRequestTicketService(b) && (
                                  <button
                                    type="button"
                                    onClick={() => setAfterSalesTarget(b)}
                                    className="px-2.5 py-1.5 rounded-md border border-amber-300 bg-amber-50 text-amber-900 font-bold cursor-pointer"
                                  >
                                    Void/Refund/Reissue
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredBookings.map((b) => {
                  const TypeIcon =
                    b.bookingType === 'flight'
                      ? Plane
                      : b.bookingType === 'hotel'
                        ? BedDouble
                        : b.bookingType === 'tour'
                          ? Compass
                          : b.bookingType === 'giftcard'
                            ? Gift
                            : FileCheck2;

                  const ticketInfo = getCustomerTicketDisplay(b);
                  const afterSales = getTicketServiceSummaryMeta(b);

                  const showAirlineVerify =
                    b.bookingType === 'flight' &&
                    (ticketInfo.isReady ||
                      b.status === 'confirmed' ||
                      b.status === 'checked_in' ||
                      b.status === 'completed');

                  return (
                    <div key={b.id} className="mti-fare-list-bg mti-card-interactive rounded-2xl border border-blue-200/75 p-5 flex flex-col gap-3.5 shadow-xs">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-start gap-3.5">
                        <div className="h-10 w-10 rounded-lg bg-[#00026E]/10 text-[#00026E] flex items-center justify-center shrink-0 mt-0.5">
                          <TypeIcon className="h-5 w-5" />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-bold text-[#00026E]">{b.bookingRef}</span>
                            <span className="uppercase font-bold text-slate-400">· {b.bookingType}</span>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              b.status === 'confirmed' || b.status === 'completed'
                                ? 'bg-emerald-100 text-emerald-800'
                                : b.status === 'cancelled'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                            }`}>
                              {b.status}
                            </span>
                            {(ticketInfo.isReady || (b.bookingType === 'flight' && b.status !== 'cancelled')) && (
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                                ticketInfo.deliveryStatus === 'delivered'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : ticketInfo.deliveryStatus === 'issued'
                                    ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}>
                                {ticketInfo.deliveryStatus === 'delivered'
                                  ? 'E-Ticket Delivered'
                                  : ticketInfo.deliveryStatus === 'issued'
                                    ? 'PNR Issued'
                                    : 'Pending Issuance'}
                              </span>
                            )}
                            {b.promoCode && (
                              <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700 font-mono">
                                <Tag className="h-2.5 w-2.5" /> {b.promoCode}
                              </span>
                            )}
                          </div>
                          <h3 className="text-base font-extrabold text-[#00026E] mt-1">{b.title}</h3>
                          {b.subtitle && (
                            <p className="text-xs font-medium text-slate-600 mt-0.5">{b.subtitle}</p>
                          )}
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                            {(b.origin || b.destination) && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="h-3.5 w-3.5 text-slate-400" />
                                {b.origin ? `${b.origin} → ${b.destination || ''}` : b.destination}
                              </span>
                            )}
                            {b.checkInDate && (
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                                {b.checkInDate}{b.checkOutDate ? ` → ${b.checkOutDate}` : ''}
                              </span>
                            )}
                            <span>{b.travelersCount} Traveler(s)</span>
                          </div>
                          {ticketInfo.isReady ? (
                            <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-lg bg-[#F5F7FA] border border-slate-200 px-3 py-2 text-[11px]">
                              <span>
                                <span className="text-slate-400 font-semibold">Res PNR:</span>{' '}
                                <span className="font-mono font-extrabold text-[#00026E]">{ticketInfo.reservationPnr}</span>
                              </span>
                              <span className="border-l border-slate-200 pl-2">
                                <span className="text-slate-400 font-semibold">Airline PNR:</span>{' '}
                                <span className="font-mono font-extrabold text-[#00026E]">{ticketInfo.airlinePnr}</span>
                              </span>
                              <span className="border-l border-slate-200 pl-2">
                                <span className="text-slate-400 font-semibold">
                                  {b.passengers && b.passengers.length > 1 ? `E-Tickets (${b.passengers.length}):` : 'E-Ticket #:'}
                                </span>{' '}
                                <span className="font-mono font-extrabold text-emerald-700 break-all">{ticketInfo.ticketNumber}</span>
                              </span>
                            </div>
                          ) : (
                            b.bookingType === 'flight' &&
                            b.status !== 'cancelled' && (
                              <p className="mt-2 rounded-lg bg-amber-50/80 border border-amber-200/80 px-3 py-1.5 text-[11px] font-medium text-amber-900">
                                Reservation PNR, Airline PNR, and E-Ticket PDF will unlock once our ticketing desk issues your reservation.
                              </p>
                            )
                          )}
                          {afterSales && (
                            <div className={`mt-2 rounded-lg border px-3 py-1.5 text-[11px] ${afterSales.badgeClass}`}>
                              <strong>{afterSales.headline}</strong>
                              {b.ticketServiceDeskNote ? ` · Desk: ${b.ticketServiceDeskNote}` : ''}
                            </div>
                          )}
                          {b.notes && (
                            <p className="mt-1.5 text-[11px] text-slate-500 line-clamp-1">{b.notes}</p>
                          )}
                          {(() => {
                            const verifyMeta = getPaymentVerificationStatusMeta(b);
                            const cardTrx = b.paymentTrxId || extractPaymentTransactionRef(b.notes);
                            return (
                              <>
                                {(verifyMeta.isProcessing || verifyMeta.isRejected) && (
                                  <div
                                    className={`mt-2 rounded-lg border px-3 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                                      verifyMeta.isRejected
                                        ? 'border-rose-300 bg-rose-50 text-rose-900'
                                        : 'mti-processing-banner border-amber-300 text-amber-950'
                                    }`}
                                  >
                                    <span>
                                      <strong>{verifyMeta.label}:</strong>{' '}
                                      {verifyMeta.isRejected
                                        ? b.paymentVerificationNote || 'Please verify TrxID & slip and resubmit.'
                                        : 'Submitted for Admin / Manager / Staff confirmation.'}
                                    </span>
                                    {cardTrx && (
                                      <span className="font-mono font-extrabold text-[#00026E]">TrxID: {cardTrx}</span>
                                    )}
                                  </div>
                                )}
                                {b.paymentMethod && (
                                  <div className="mt-2 flex flex-wrap items-center gap-2">
                                    <PaymentLogo id={resolvePaymentBrand(b.paymentMethod)} size="sm" />
                                    <span className="text-[11px] font-semibold text-slate-600">{b.paymentMethod}</span>
                                    {cardTrx && !verifyMeta.isProcessing && !verifyMeta.isRejected && (
                                      <span className="font-mono text-[10px] font-bold text-indigo-700">· TrxID: {cardTrx}</span>
                                    )}
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <div className="text-right mr-1">
                          <span className="text-[10px] uppercase font-bold text-slate-400 block">
                            {b.paymentStatus === 'paid' ? 'Paid' : 'Payable'}
                          </span>
                          <span className="text-base font-extrabold text-[#00026E] tabular-nums">
                            {formatPrice(b.totalAmount, b.currency)}
                          </span>
                        </div>
                        {(b.paymentSlipDataUrl || b.paymentTrxId) && (
                          <button
                            type="button"
                            onClick={() => {
                              const verifyMeta = getPaymentVerificationStatusMeta(b);
                              const cardTrx = b.paymentTrxId || extractPaymentTransactionRef(b.notes);
                              setSlipViewerData({
                                title: `Payment Proof · ${b.bookingRef}`,
                                subtitle: b.title,
                                referenceCode: b.bookingRef,
                                paymentMethod: b.paymentMethod,
                                paymentTrxId: cardTrx || extractPaymentReference(b.paymentMethod, b.paymentTrxId),
                                slipDataUrl: b.paymentSlipDataUrl,
                                slipName: b.paymentSlipName,
                                amountLabel: formatPrice(b.totalAmount, b.currency),
                                verificationStatus: verifyMeta.status,
                                submittedBy: b.customerEmail,
                                submittedAt: b.paymentSubmittedAt,
                                verifiedByEmail: b.paymentVerifiedByEmail,
                                verifiedAt: b.paymentVerifiedAt,
                                verificationNote: b.paymentVerificationNote,
                              });
                            }}
                            className="rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 text-xs font-bold text-[#00026E] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" /> View Slip
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void downloadETicketPdf(b, settings, {
                              withPrice: true,
                              displayCurrency: currency,
                              exchangeRateBdt: settings.exchangeRateBdt || 120,
                            })
                          }
                          className="mti-btn-colorful rounded-lg px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" /> {ticketInfo.isReady ? 'E-Ticket PDF' : 'Booking PDF'} (Price)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void downloadETicketPdf(b, settings, {
                              withPrice: false,
                              displayCurrency: currency,
                              exchangeRateBdt: settings.exchangeRateBdt || 120,
                            })
                          }
                          className="mti-option-card rounded-lg border border-blue-200 bg-white/90 hover:border-[#00026E] px-2.5 py-1.5 text-xs font-bold text-[#00026E] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <FileText className="h-3.5 w-3.5" /> No Price
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void downloadPaymentReceiptPdf(b, settings, {
                              displayCurrency: currency,
                              exchangeRateBdt: settings.exchangeRateBdt || 120,
                            })
                          }
                          className="mti-btn-colorful rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 text-white px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" /> E-Receipt PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => setReceiptTarget(b)}
                          className="mti-option-card rounded-lg border border-blue-200 bg-white/90 hover:border-[#00026E] px-3 py-1.5 text-xs font-bold text-[#00026E] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Receipt className="h-3.5 w-3.5" /> Receipt
                        </button>
                        <button
                          type="button"
                          onClick={() => setInvoiceBooking(b)}
                          className="mti-option-card rounded-lg border border-blue-200 bg-white/90 hover:border-[#00026E] px-3 py-1.5 text-xs font-bold text-[#00026E] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Printer className="h-3.5 w-3.5" /> Details
                        </button>
                        {b.paymentStatus === 'unpaid' && b.status === 'pending' && (() => {
                          const verifyMeta = getPaymentVerificationStatusMeta(b);
                          return (
                            <>
                              {firebaseUser && walletBalance + 0.02 >= b.totalAmount && (
                                <button
                                  type="button"
                                  disabled={payingWalletId === b.id}
                                  onClick={() => void handlePayBookingWithMainBalance(b)}
                                  className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-extrabold text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                                >
                                  <Wallet className="h-3.5 w-3.5" />
                                  {payingWalletId === b.id ? 'Issuing...' : 'Pay with Main Balance'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onPayBooking(b)}
                                className="mti-btn-colorful rounded-lg px-3.5 py-1.5 text-xs font-extrabold whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                {verifyMeta.isRejected ? 'Resubmit Proof' : verifyMeta.isProcessing ? 'Update Proof' : 'Pay Now'}
                              </button>
                            </>
                          );
                        })()}
                        {canCancelBooking(b) && (
                          <button
                            type="button"
                            onClick={() => setCancelTarget(b)}
                            className="rounded-lg border border-rose-200 hover:bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-600 cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                        {canRequestTicketService(b) && (
                          <button
                            type="button"
                            onClick={() => setAfterSalesTarget(b)}
                            className="rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3 py-1.5 text-xs font-extrabold text-amber-900 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" /> Void / Refund / Reissue
                          </button>
                        )}
                      </div>
                      </div>
                      {showAirlineVerify && (
                        <AirlineVerificationPanel booking={b} compact />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* SAVED WISHLIST VIEW */}
        {mode === 'saved' && (
          <div className="space-y-5">
            <h1 className="text-2xl font-extrabold text-[#00026E]">Saved Wishlist</h1>
            {savedItems.length === 0 ? (
              <div className="mti-fare-list-bg rounded-2xl border border-blue-200/70 p-10 text-center text-xs text-slate-600 shadow-xs">
                <Bookmark className="h-10 w-10 text-blue-300 mx-auto mb-2" />
                You haven&apos;t saved any flights, hotels, or tours yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {savedItems.map((item) => (
                  <div key={item.id} className="mti-fare-list-bg mti-card-interactive rounded-2xl border border-blue-200/75 p-4 flex flex-col justify-between shadow-xs">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-blue-700">{item.itemType}</span>
                      <h3 className="text-sm font-extrabold text-[#00026E] mt-1">{item.title}</h3>
                      <p className="text-xs text-slate-500 mt-1">{item.subtitle}</p>
                    </div>
                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-sm font-extrabold text-[#00026E] tabular-nums">
                        {formatPrice(item.price, item.currency)}
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!firebaseUser) {
                            onOpenAuth();
                            return;
                          }
                          setActionError('');
                          try {
                            await deleteSavedItemDoc(firebaseUser.uid, item.id);
                            await refreshProfile();
                          } catch (err) {
                            setActionError(formatUserFacingError(err, 'Unable to remove saved item.'));
                          }
                        }}
                        className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* MY REVIEWS VIEW */}
        {mode === 'reviews' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 mti-fare-list-bg rounded-2xl border border-blue-200/75 p-6 space-y-4 shadow-xs">
              <h2 className="text-lg font-extrabold text-[#00026E]">Write a Review</h2>
              <form onSubmit={handleCreateReview} className="space-y-3">
                <AnimatedSelectField
                  ariaLabel="Review booking type"
                  value={revType}
                  onChange={(val) => setRevType(val as typeof revType)}
                  options={[
                    { value: 'hotel', label: 'Hotel', description: 'Hotel stay or resort property' },
                    { value: 'tour', label: 'Tour Package', description: 'Guided tour or curated bundle' },
                    { value: 'flight', label: 'Flight', description: 'Airline itinerary & cabin experience' },
                  ]}
                />
                <input
                  type="text"
                  required
                  value={revTarget}
                  onChange={(e) => setRevTarget(e.target.value)}
                  placeholder="Property / Tour / Airline Name"
                  className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-sm font-semibold"
                />
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Rating (1-5)</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={revRating}
                    onChange={(e) => setRevRating(Number(e.target.value))}
                    className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-sm font-bold"
                  />
                </div>
                <textarea
                  rows={3}
                  required
                  value={revComment}
                  onChange={(e) => setRevComment(e.target.value)}
                  placeholder="Share your travel experience..."
                  className="mti-field-box mti-input-colorful w-full rounded-xl px-3 py-2 text-sm"
                />
                <button type="submit" className="mti-btn-colorful w-full rounded-xl py-2.5 text-sm font-extrabold cursor-pointer">
                  Publish Review
                </button>
              </form>
            </div>
            <div className="lg:col-span-7 space-y-3">
              <h2 className="text-lg font-extrabold text-[#00026E]">My Published Reviews</h2>
              {reviews.length === 0 ? (
                <div className="mti-fare-list-bg rounded-2xl border border-blue-200/70 p-8 text-center text-xs text-slate-600 shadow-xs">
                  No reviews submitted yet.
                </div>
              ) : (
                reviews.map((r) => (
                  <div key={r.id} className="mti-fare-list-bg mti-card-interactive rounded-2xl border border-blue-200/75 p-4 flex justify-between gap-4 shadow-xs">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-blue-700">{r.targetType}</span>
                      <h3 className="text-sm font-extrabold text-[#00026E]">{r.targetTitle}</h3>
                      <p className="text-xs text-amber-500 font-bold mt-0.5">{'★'.repeat(r.rating)}</p>
                      <p className="text-xs text-slate-600 mt-1">{r.comment}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        setActionError('');
                        try {
                          await deleteReviewDoc(r.id);
                          await loadData();
                        } catch (err) {
                          setActionError(formatUserFacingError(err, 'Unable to delete review.'));
                        }
                      }}
                      className="text-rose-600 hover:text-rose-800 cursor-pointer self-start"
                      aria-label="Delete review"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* EXPANDED & CUSTOM PROFILE STUDIO */}
        {mode === 'profile' && (() => {
          const fullNameDisplay =
            `${form.firstName} ${form.lastName}`.trim() ||
            userProfile?.displayName ||
            firebaseUser?.email?.split('@')[0] ||
            'Traveler Profile';
          const activeCustomProfile = travelers.find(
            (t) => t.id === activeCustomId || t.isDefault,
          );
          const profileThemeMeta = resolveProfileThemeMeta(form.profileTheme);
          const avatarDisplay =
            form.avatarBadge && form.avatarBadge !== 'MTI'
              ? form.avatarBadge
              : fullNameDisplay.slice(0, 2).toUpperCase();
          const activeAvatarUrl = form.avatarUrl || userProfile?.avatarUrl || '';
          const showPhotoAvatar = Boolean(activeAvatarUrl && !avatarBroken);

          return (
          <div className="space-y-6">
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => void handleAvatarFileChange(e)}
              className="hidden"
              aria-label="Upload profile picture"
            />
            {/* Colorful Animated Profile Hero Banner */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, ease: 'easeOut' }}
              className="rounded-2xl overflow-hidden shadow-md border border-blue-200/70"
            >
              <div className="mti-colorful-top-ribbon" aria-hidden="true" />
              <div className="mti-profile-hero-colorful text-white p-5 sm:p-6">
                <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="relative shrink-0">
                      <div className="h-16 w-16 sm:h-20 sm:w-20 rounded-2xl bg-gradient-to-br from-[#FCCD03] to-amber-300 text-[#00026E] flex items-center justify-center text-2xl font-extrabold shadow-md overflow-hidden ring-4 ring-white/25">
                        {showPhotoAvatar ? (
                          <img
                            src={activeAvatarUrl}
                            alt={fullNameDisplay}
                            onError={() => setAvatarBroken(true)}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span>{avatarDisplay}</span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={uploadingAvatar}
                        onClick={() => avatarInputRef.current?.click()}
                        title="Change profile photo"
                        aria-label="Change profile photo"
                        className="absolute -bottom-1.5 -right-1.5 h-7 w-7 rounded-xl bg-gradient-to-r from-[#FCCD03] to-amber-400 text-[#00026E] border-2 border-white shadow-md flex items-center justify-center hover:scale-105 transition-transform cursor-pointer disabled:opacity-60"
                      >
                        {uploadingAvatar ? <InlineSpinner size="xs" tone="navy" /> : <Camera className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#FCCD03]">
                          {userProfile?.role === 'agent'
                            ? 'B2B Travel Agent Identity & KYC'
                            : 'Traveler Identity & Custom Profiles'}
                        </span>
                        {userProfile?.role === 'agent' && (
                          <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                            userProfile.agentStatus === 'approved'
                              ? 'bg-emerald-500 text-white'
                              : userProfile.agentStatus === 'rejected'
                                ? 'bg-rose-500 text-white'
                                : 'bg-amber-400 text-[#00026E]'
                          }`}>
                            <Building2 className="h-3 w-3" />
                            {userProfile.agentStatus === 'approved'
                              ? 'Approved B2B Agent'
                              : userProfile.agentStatus === 'rejected'
                                ? 'Agent Application Declined'
                                : 'Pending Admin Approval'}
                          </span>
                        )}
                        {activeCustomProfile && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-bold text-white">
                            <Crown className="h-3 w-3 text-[#FCCD03]" />
                            Active: {activeCustomProfile.profileLabel || `${activeCustomProfile.firstName} ${activeCustomProfile.lastName}`}
                          </span>
                        )}
                      </div>
                      <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight mt-0.5 truncate">
                        {fullNameDisplay}
                      </h1>
                      <p className="text-xs text-blue-100 mt-0.5 truncate">
                        {userProfile?.agencyName || form.profession || 'Frequent Flyer'}
                        {form.company && form.company !== userProfile?.agencyName ? ` · ${form.company}` : ''}
                        {form.homeAirport ? ` · Home Airport: ${form.homeAirport}` : ''}
                        {userProfile?.email ? ` · ${userProfile.email}` : ''}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        <button
                          type="button"
                          disabled={uploadingAvatar}
                          onClick={() => avatarInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 px-2.5 py-1 text-[11px] font-extrabold text-white cursor-pointer disabled:opacity-60"
                        >
                          <Camera className="h-3 w-3 text-[#FCCD03]" />
                          <span>{uploadingAvatar ? 'Uploading...' : showPhotoAvatar ? 'Update Photo' : 'Upload Photo'}</span>
                        </button>
                        {showPhotoAvatar && (
                          <button
                            type="button"
                            disabled={uploadingAvatar}
                            onClick={() => void handleRemoveAvatar()}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/40 border border-rose-300/40 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer disabled:opacity-60"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSection('wallet')}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/25 border border-emerald-300/40 hover:bg-emerald-500/35 px-3.5 py-2 text-xs font-extrabold text-white cursor-pointer"
                    >
                      <Wallet className="h-4 w-4 text-[#FCCD03]" />
                      <span>Main Balance: {formatPrice(walletBalance)}</span>
                    </button>
                    {onOpenDeposit && (
                      <button
                        type="button"
                        onClick={() => onOpenDeposit()}
                        className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold text-[#00026E] shadow-sm cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Deposit
                      </button>
                    )}
                    <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-extrabold text-white">
                      <Award className="h-4 w-4 text-[#FCCD03]" />
                      {userProfile?.loyaltyTier || 'Bronze'} · {userProfile?.loyaltyPoints ?? 120} pts
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSection('travelers');
                        resetCustomProfileForm();
                      }}
                      className="mti-cta-sheen inline-flex items-center gap-1.5 rounded-xl bg-[#FCCD03] hover:bg-[#eec100] px-4 py-2 text-xs font-extrabold text-[#00026E] shadow-sm cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> New Custom Profile
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <aside className="lg:col-span-3">
                <div className="mti-profile-card-colorful rounded-2xl border border-blue-200/85 overflow-hidden shadow-xs">
                  <div className="mti-colorful-top-ribbon" aria-hidden="true" />
                  <div className="relative z-10 p-5 space-y-5">
                    <div className="text-center pb-4 border-b border-blue-100">
                      <div className={`h-16 w-16 rounded-2xl bg-gradient-to-br ${profileThemeMeta.swatchClass} text-white mx-auto flex items-center justify-center text-lg font-extrabold shadow-sm overflow-hidden ring-2 ring-blue-200`}>
                        {showPhotoAvatar ? (
                          <img
                            src={activeAvatarUrl}
                            alt={fullNameDisplay}
                            onError={() => setAvatarBroken(true)}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <span>{avatarDisplay}</span>
                        )}
                      </div>
                      <p className="text-sm font-extrabold text-[#00026E] mt-2 truncate">{fullNameDisplay}</p>
                      <p className="text-[11px] font-bold text-emerald-700 mt-1 tabular-nums">
                        Balance: {formatPrice(walletBalance)}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {travelers.length} Custom Profile{travelers.length === 1 ? '' : 's'}
                      </p>
                    </div>

                    <nav className="space-y-1.5 text-xs font-bold">
                      {[
                        { id: 'personal' as const, label: 'Personal & Travel Info', Icon: UserIcon },
                        { id: 'wallet' as const, label: `Main Balance (${formatPrice(walletBalance)})`, Icon: Wallet },
                        { id: 'travelers' as const, label: `Custom Profiles (${travelers.length})`, Icon: Users },
                        { id: 'settings' as const, label: 'Account & Preferences', Icon: Settings },
                      ].map(({ id, label, Icon }) => {
                        const active = section === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setSection(id)}
                            className={`mti-option-card relative w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl cursor-pointer transition-all overflow-hidden ${
                              active
                                ? 'text-white shadow-xs'
                                : 'text-slate-700 hover:bg-gradient-to-r hover:from-blue-50/90 hover:to-amber-50/70 hover:text-[#00026E]'
                            }`}
                          >
                            {active && (
                              <motion.span
                                layoutId="profile-sidebar-pill"
                                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                                className="absolute inset-0 bg-gradient-to-r from-[#00026E] via-blue-700 to-indigo-700"
                              />
                            )}
                            <Icon className={`h-4 w-4 shrink-0 relative z-10 ${active ? 'text-[#FCCD03]' : ''}`} />
                            <span className="truncate relative z-10">{label}</span>
                          </button>
                        );
                      })}
                      {firebaseUser && (
                        <button
                          type="button"
                          onClick={() => void signOut()}
                          className="mti-option-card w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <LogOut className="h-4 w-4 shrink-0" /> Log Out
                        </button>
                      )}
                    </nav>
                  </div>
                </div>
              </aside>

              <div className="lg:col-span-9 space-y-6">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={section}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.2, ease: 'easeOut' }}
                    className="space-y-6"
                  >
                {section === 'wallet' && (
                  <div className="space-y-5">
                    <div className="mti-profile-card-colorful rounded-2xl border border-emerald-200/90 overflow-hidden shadow-sm">
                      <div className="mti-colorful-top-ribbon" aria-hidden="true" />
                      <div className="relative z-10 p-6 space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-emerald-100 pb-4">
                          <div>
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-700">
                              <Wallet className="h-4 w-4" /> Main Balance &amp; Advance Deposit Account
                            </span>
                            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#00026E] mt-1 tabular-nums">
                              {formatPrice(walletBalance)}
                            </h2>
                            <p className="text-xs text-slate-600 mt-1">
                              Use your Main Balance to issue &amp; confirm tickets instantly. All approved ticket refunds also credit directly here.
                            </p>
                          </div>
                          {onOpenDeposit && (
                            <button
                              type="button"
                              onClick={() => onOpenDeposit()}
                              className="mti-btn-colorful mti-cta-sheen inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-extrabold text-[#00026E] shadow-md cursor-pointer shrink-0"
                            >
                              <Plus className="h-4 w-4" /> Add Advance Deposit
                            </button>
                          )}
                        </div>

                        {walletNotice && (
                          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs font-semibold text-emerald-900 flex items-center gap-2">
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                            <span>{walletNotice}</span>
                          </div>
                        )}

                        {walletTxs.some((tx) => tx.type === 'deposit' && tx.status === 'pending') && (
                          <div className="mti-processing-banner rounded-xl border border-amber-300 p-4 space-y-2">
                            <div className="flex items-center gap-2 text-xs font-extrabold text-amber-950">
                              <Clock className="h-4 w-4 text-amber-700 shrink-0" />
                              <span>
                                Advance Deposit(s) in Processing — Balance credits only after Admin or Manager verification
                              </span>
                            </div>
                            <p className="text-[11px] text-amber-900/90">
                              Your submitted TrxID &amp; payment slip are queued for review. Once confirmed, the deposit is automatically credited to your Main Balance above.
                            </p>
                          </div>
                        )}

                        {bookings.filter((b) => b.status === 'pending' && b.paymentStatus === 'unpaid').length > 0 && (
                          <div className="rounded-xl bg-amber-50/80 border border-amber-200 p-4 space-y-2.5">
                            <p className="text-xs font-extrabold text-[#00026E]">
                              Pending Bookings Ready for Instant Main Balance Settlement
                            </p>
                            <div className="space-y-2">
                              {bookings
                                .filter((b) => b.status === 'pending' && b.paymentStatus === 'unpaid')
                                .map((bk) => {
                                  const enough = walletBalance + 0.02 >= bk.totalAmount;
                                  return (
                                    <div
                                      key={bk.id}
                                      className="rounded-xl bg-white border border-amber-200/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                                    >
                                      <div>
                                        <span className="font-mono font-extrabold text-[#00026E] mr-2">{bk.bookingRef}</span>
                                        <span className="font-bold text-slate-800">{bk.title}</span>
                                        <span className="text-slate-500 ml-2 font-mono font-bold">
                                          {formatPrice(bk.totalAmount, bk.currency)}
                                        </span>
                                      </div>
                                      {enough ? (
                                        <button
                                          type="button"
                                          disabled={payingWalletId === bk.id}
                                          onClick={() => void handlePayBookingWithMainBalance(bk)}
                                          className="mti-btn-colorful rounded-lg px-3 py-1.5 text-[11px] font-extrabold text-[#00026E] cursor-pointer disabled:opacity-60"
                                        >
                                          {payingWalletId === bk.id ? 'Confirming...' : 'Confirm & Issue with Balance'}
                                        </button>
                                      ) : onOpenDeposit ? (
                                        <button
                                          type="button"
                                          onClick={() => onOpenDeposit(Math.max(10, Math.ceil(bk.totalAmount - walletBalance)))}
                                          className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-[11px] font-extrabold text-emerald-800 cursor-pointer"
                                        >
                                          + Deposit Shortfall ({formatPrice(Math.max(0, bk.totalAmount - walletBalance))})
                                        </button>
                                      ) : null}
                                    </div>
                                  );
                                })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mti-profile-card-colorful rounded-2xl border border-blue-200/85 overflow-hidden shadow-xs">
                      <div className="mti-colorful-top-ribbon" aria-hidden="true" />
                      <div className="relative z-10 p-6 space-y-4">
                        <div className="flex items-center justify-between gap-2 border-b border-blue-100 pb-3">
                          <div>
                            <h3 className="text-base font-extrabold text-[#00026E]">Main Balance &amp; Refund Ledger</h3>
                            <p className="text-[11px] text-slate-500">
                              Advance deposits, instant ticket settlements, and automatic refund credits
                            </p>
                          </div>
                          <span className="text-[11px] font-bold text-[#00026E] bg-blue-50 px-2.5 py-1 rounded-lg">
                            {walletTxs.length} Transaction{walletTxs.length === 1 ? '' : 's'}
                          </span>
                        </div>

                        {walletTxs.length === 0 ? (
                          <div className="rounded-xl bg-white/80 border border-blue-100 p-8 text-center text-xs text-slate-500 space-y-2">
                            <Wallet className="h-9 w-9 text-blue-300 mx-auto" />
                            <p>No wallet deposits or transactions yet.</p>
                            {onOpenDeposit && (
                              <button
                                type="button"
                                onClick={() => onOpenDeposit()}
                                className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-[#00026E] cursor-pointer"
                              >
                                <Plus className="h-3.5 w-3.5" /> Make First Advance Deposit
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="border-b border-slate-200 text-slate-500 font-bold">
                                  <th className="py-2.5 px-3">Date &amp; Ref</th>
                                  <th className="py-2.5 px-3">Type</th>
                                  <th className="py-2.5 px-3">Channel / Proof</th>
                                  <th className="py-2.5 px-3 text-right">Amount</th>
                                  <th className="py-2.5 px-3 text-right">Balance</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {walletTxs.map((tx) => {
                                  const txStatus = tx.status ?? 'completed';
                                  const isPendingTx = txStatus === 'pending';
                                  const isRejectedTx = txStatus === 'rejected';
                                  const isCredit =
                                    tx.type === 'deposit' ||
                                    tx.type === 'refund_credit' ||
                                    (tx.type === 'admin_adjustment' && tx.balanceAfter >= tx.balanceBefore);
                                  const typeLabel =
                                    tx.type === 'deposit'
                                      ? 'Advance Deposit'
                                      : tx.type === 'refund_credit'
                                        ? 'Ticket Refund Credit'
                                        : tx.type === 'booking_payment'
                                          ? 'Booking Issuance'
                                          : 'Desk Adjustment';
                                  return (
                                    <tr key={tx.id} className="hover:bg-blue-50/40">
                                      <td className="py-3 px-3 whitespace-nowrap">
                                        <span className="font-mono font-bold text-[#00026E] block">
                                          {tx.id.toUpperCase()}
                                        </span>
                                        <span className="text-[10px] text-slate-500">
                                          {new Date(String(tx.createdAt || Date.now())).toLocaleString('en-GB', {
                                            day: '2-digit',
                                            month: 'short',
                                            year: 'numeric',
                                          })}
                                        </span>
                                      </td>
                                      <td className="py-3 px-3 whitespace-nowrap">
                                        <div className="flex flex-col items-start gap-1">
                                          <span
                                            className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                                              tx.type === 'refund_credit'
                                                ? 'bg-emerald-100 text-emerald-800'
                                                : tx.type === 'deposit'
                                                  ? 'bg-blue-100 text-blue-800'
                                                  : tx.type === 'booking_payment'
                                                    ? 'bg-amber-100 text-amber-800'
                                                    : 'bg-indigo-100 text-indigo-800'
                                            }`}
                                          >
                                            {typeLabel}
                                          </span>
                                          {tx.type === 'deposit' && (
                                            <span
                                              className={`inline-block rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                                                isPendingTx
                                                  ? 'bg-amber-100 text-amber-900 border border-amber-300'
                                                  : isRejectedTx
                                                    ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                                    : 'bg-emerald-100 text-emerald-800'
                                              }`}
                                            >
                                              {isPendingTx ? 'Processing Review' : isRejectedTx ? 'Rejected' : 'Confirmed'}
                                            </span>
                                          )}
                                        </div>
                                      </td>
                                      <td className="py-3 px-3">
                                        <p className="font-semibold text-slate-800">{tx.note || tx.paymentMethod || '-'}</p>
                                        {tx.paymentTrxId && (
                                          <p className="text-[10px] font-mono font-bold text-indigo-700">TrxID: {tx.paymentTrxId}</p>
                                        )}
                                        {tx.bookingRef && (
                                          <p className="text-[10px] font-mono text-indigo-700">Ref: {tx.bookingRef}</p>
                                        )}
                                        {tx.reviewNote && (
                                          <p className="text-[10px] text-slate-600 mt-0.5">Desk: {tx.reviewNote}</p>
                                        )}
                                        {(tx.paymentSlipDataUrl || tx.paymentTrxId) && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setSlipViewerData({
                                                title: `Deposit Proof · ${tx.id.toUpperCase()}`,
                                                subtitle: tx.paymentMethod || 'Advance Deposit',
                                                referenceCode: tx.id.toUpperCase(),
                                                paymentMethod: tx.paymentMethod,
                                                paymentTrxId: tx.paymentTrxId || tx.paymentRef,
                                                slipDataUrl: tx.paymentSlipDataUrl,
                                                slipName: tx.paymentSlipName,
                                                amountLabel: formatPrice(tx.amount),
                                                verificationStatus: txStatus,
                                                submittedBy: tx.userEmail,
                                                submittedAt: typeof tx.createdAt === 'string' ? tx.createdAt : undefined,
                                                verifiedByEmail: tx.reviewedByEmail,
                                                verifiedAt: tx.reviewedAt,
                                                verificationNote: tx.reviewNote,
                                              })
                                            }
                                            className="mt-1 inline-flex items-center gap-1 rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-[#00026E] cursor-pointer"
                                          >
                                            <Eye className="h-3 w-3" /> View Slip
                                          </button>
                                        )}
                                      </td>
                                      <td
                                        className={`py-3 px-3 text-right font-mono font-extrabold whitespace-nowrap ${
                                          isPendingTx
                                            ? 'text-amber-700'
                                            : isRejectedTx
                                              ? 'text-slate-400 line-through'
                                              : isCredit
                                                ? 'text-emerald-700'
                                                : 'text-rose-700'
                                        }`}
                                      >
                                        {isCredit ? '+' : '-'}
                                        {formatPrice(tx.amount)}
                                      </td>
                                      <td className="py-3 px-3 text-right font-mono font-bold text-[#00026E] whitespace-nowrap">
                                        {isPendingTx ? (
                                          <span className="text-[11px] font-bold text-amber-800">Held / Pending</span>
                                        ) : (
                                          formatPrice(tx.balanceAfter)
                                        )}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {section === 'personal' && (
                  <div className={`rounded-2xl border overflow-hidden shadow-xs ${profileThemeMeta.cardClass}`}>
                    <div className="mti-colorful-top-ribbon" aria-hidden="true" />
                    <div className="relative z-10 p-6 space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-100 pb-4">
                        <div>
                          <h2 className="text-lg font-extrabold text-[#00026E]">
                            {editingProfile ? 'Edit Complete Traveler Profile' : 'Personal, Passport & Aviation Information'}
                          </h2>
                          <p className="text-xs text-slate-600">
                            Complete KYC, emergency contact, and flight preferences for 1-click checkout &amp; e-ticketing
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSection('travelers')}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-white/90 hover:border-[#00026E] px-3.5 py-2 text-xs font-bold text-[#00026E] cursor-pointer"
                          >
                            <Users className="h-3.5 w-3.5" /> Custom Profiles ({travelers.length})
                          </button>
                          {!editingProfile && (
                            <button
                              type="button"
                              onClick={() => setEditingProfile(true)}
                              className="mti-cta-sheen inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00026E] to-blue-700 px-4 py-2 text-xs font-extrabold text-white shadow-xs cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5 text-[#FCCD03]" /> Edit Profile Info
                            </button>
                          )}
                        </div>
                      </div>

                      {profileNotice && (
                        <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 flex items-center gap-2">
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" /> {profileNotice}
                        </div>
                      )}

                      {editingProfile ? (
                        <form onSubmit={handleSaveProfile} className="space-y-5">
                          {/* Appearance, Profile Photo & Theme */}
                          <div className="rounded-xl bg-white/90 border border-blue-200/80 p-4 space-y-4">
                            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#00026E] flex items-center gap-1.5">
                              <Palette className="h-3.5 w-3.5 text-blue-600" /> Profile Picture, Theme &amp; Emblem Badge
                            </p>
                            <div className="rounded-xl bg-gradient-to-r from-blue-50 via-indigo-50/70 to-amber-50/60 border border-blue-200/75 p-3.5 flex flex-wrap items-center justify-between gap-3">
                              <div className="flex items-center gap-3">
                                <div className={`h-14 w-14 rounded-2xl bg-gradient-to-br ${profileThemeMeta.swatchClass} text-white flex items-center justify-center text-lg font-extrabold shadow-sm overflow-hidden shrink-0`}>
                                  {showPhotoAvatar ? (
                                    <img
                                      src={activeAvatarUrl}
                                      alt={fullNameDisplay}
                                      onError={() => setAvatarBroken(true)}
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <span>{avatarDisplay}</span>
                                  )}
                                </div>
                                <div>
                                  <p className="text-xs font-extrabold text-[#00026E]">Profile Picture</p>
                                  <p className="text-[11px] text-slate-600">
                                    Upload a crisp PNG, JPEG, or WebP portrait (automatically cropped &amp; optimized).
                                  </p>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={uploadingAvatar}
                                  onClick={() => avatarInputRef.current?.click()}
                                  className="mti-btn-colorful inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold text-[#00026E] cursor-pointer disabled:opacity-60"
                                >
                                  <Camera className="h-3.5 w-3.5" />
                                  <span>{uploadingAvatar ? 'Uploading...' : showPhotoAvatar ? 'Change Photo' : 'Upload Photo'}</span>
                                </button>
                                {showPhotoAvatar && (
                                  <button
                                    type="button"
                                    disabled={uploadingAvatar}
                                    onClick={() => void handleRemoveAvatar()}
                                    className="rounded-xl border border-rose-200 bg-white hover:bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 cursor-pointer disabled:opacity-60"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                              <div>
                                <span className="font-bold text-slate-700 block mb-1.5">Colorful Card Theme</span>
                                <div className="flex flex-wrap gap-1.5">
                                  {CUSTOM_PROFILE_THEMES.map((theme) => {
                                    const picked = form.profileTheme === theme.id;
                                    return (
                                      <button
                                        key={theme.id}
                                        type="button"
                                        onClick={() => setForm({ ...form, profileTheme: theme.id })}
                                        className={`mti-option-card inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-bold cursor-pointer ${
                                          picked ? 'border-[#00026E] bg-blue-50 text-[#00026E] ring-1 ring-[#00026E]/30' : 'border-slate-200 bg-white text-slate-600'
                                        }`}
                                      >
                                        <span className={`h-3 w-3 rounded-full bg-gradient-to-r ${theme.swatchClass}`} />
                                        {theme.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                              <div>
                                <span className="font-bold text-slate-700 block mb-1.5">Fallback Emblem Badge</span>
                                <div className="flex flex-wrap gap-1.5">
                                  {['MTI', '✈️', '🌍', '👑', '⭐', '💼'].map((badge) => (
                                    <button
                                      key={badge}
                                      type="button"
                                      onClick={() => setForm({ ...form, avatarBadge: badge })}
                                      className={`mti-option-card rounded-lg border px-3 py-1.5 text-xs font-extrabold cursor-pointer ${
                                        form.avatarBadge === badge
                                          ? 'border-[#00026E] bg-gradient-to-r from-[#00026E] to-blue-700 text-[#FCCD03]'
                                          : 'border-slate-200 bg-white text-slate-700'
                                      }`}
                                    >
                                      {badge === 'MTI' ? 'Initials' : badge}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Identity & Personal */}
                          <div className="rounded-xl bg-white/85 border border-blue-100 p-4 space-y-3">
                            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#00026E]">
                              Identity &amp; Personal Information
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">First Name</label>
                                <input type="text" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold" />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">Last Name</label>
                                <input type="text" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold" />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">Date of Birth</label>
                                <FieldDatePicker
                                  variant="dob"
                                  value={form.dob}
                                  onChange={(iso) => setForm({ ...form, dob: iso })}
                                  ariaLabel="Profile Date of Birth"
                                />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">Gender</label>
                                <AnimatedGenderSelector
                                  value={form.gender}
                                  onChange={(val) => setForm({ ...form, gender: val })}
                                />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">Marital Status</label>
                                <AnimatedSelectField
                                  ariaLabel="Marital Status"
                                  value={form.maritalStatus}
                                  onChange={(val) => setForm({ ...form, maritalStatus: val })}
                                  options={[
                                    { value: 'Single', label: 'Single' },
                                    { value: 'Married', label: 'Married' },
                                  ]}
                                />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">Blood Group</label>
                                <AnimatedSelectField
                                  ariaLabel="Blood Group"
                                  value={form.bloodGroup || 'O+'}
                                  onChange={(val) => setForm({ ...form, bloodGroup: val })}
                                  align="right"
                                  options={[
                                    { value: 'A+', label: 'A+' },
                                    { value: 'A-', label: 'A-' },
                                    { value: 'B+', label: 'B+' },
                                    { value: 'B-', label: 'B-' },
                                    { value: 'O+', label: 'O+' },
                                    { value: 'O-', label: 'O-' },
                                    { value: 'AB+', label: 'AB+' },
                                    { value: 'AB-', label: 'AB-' },
                                  ]}
                                />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">National ID (NID)</label>
                                <input type="text" value={form.nid} onChange={(e) => setForm({ ...form, nid: e.target.value })} placeholder="NID / Smart Card #" className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-mono font-bold" />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">Nationality</label>
                                <AnimatedCountryField
                                  value={form.nationality}
                                  onChange={(country) => setForm({ ...form, nationality: country })}
                                  ariaLabel="Profile Nationality"
                                />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">Religion</label>
                                <input type="text" value={form.religion} onChange={(e) => setForm({ ...form, religion: e.target.value })} placeholder="Islam / Other" className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold" />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">Preferred Language</label>
                                <input type="text" value={form.preferredLanguage} onChange={(e) => setForm({ ...form, preferredLanguage: e.target.value })} placeholder="English / বাংলা" className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold" />
                              </div>
                              <div className="sm:col-span-2">
                                <label className="font-bold text-slate-700 block mb-1.5">Travel Bio / Concierge Note</label>
                                <input type="text" value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="e.g., Frequent Dhaka–Dubai business traveler, prefers aisle exit seats" className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold" />
                              </div>
                            </div>
                          </div>

                          {/* Contact, Career & Address */}
                          <div className="rounded-xl bg-white/85 border border-blue-100 p-4 space-y-3">
                            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#00026E]">
                              Contact, Work &amp; Address
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">Phone Number</label>
                                <input type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+880 1700 000000" className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold" />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">WhatsApp Number</label>
                                <input type="tel" value={form.whatsapp} onChange={(e) => setForm({ ...form, whatsapp: e.target.value })} placeholder="+880 1700 000000" className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold" />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">Emergency Contact</label>
                                <input type="text" value={form.emergencyContact} onChange={(e) => setForm({ ...form, emergencyContact: e.target.value })} placeholder="Name & phone #" className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold" />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">Profession / Job Title</label>
                                <input type="text" value={form.profession} onChange={(e) => setForm({ ...form, profession: e.target.value })} placeholder="Managing Director / Engineer" className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold" />
                              </div>
                              <div className="sm:col-span-2">
                                <label className="font-bold text-slate-700 block mb-1.5">Company / Organization</label>
                                <input type="text" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} placeholder="Organization or company name" className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold" />
                              </div>
                              <div className="sm:col-span-3 md:col-span-1">
                                <label className="font-bold text-slate-700 block mb-1.5">Present Address</label>
                                <input type="text" value={form.presentAddress} onChange={(e) => setForm({ ...form, presentAddress: e.target.value })} placeholder="House, Road, Area, City" className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold" />
                              </div>
                              <div className="sm:col-span-3 md:col-span-2">
                                <label className="font-bold text-slate-700 block mb-1.5">Permanent Address</label>
                                <input type="text" value={form.permanentAddress} onChange={(e) => setForm({ ...form, permanentAddress: e.target.value })} placeholder="Permanent residential address" className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold" />
                              </div>
                            </div>
                          </div>

                          {/* Passport & Aviation */}
                          <div className="rounded-xl bg-white/85 border border-blue-100 p-4 space-y-3">
                            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#00026E]">
                              Passport &amp; Aviation Preferences
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">Passport Number</label>
                                <input type="text" value={form.passportNumber} onChange={(e) => setForm({ ...form, passportNumber: e.target.value.toUpperCase() })} placeholder="A12345678" className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-mono font-bold uppercase" />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">Passport Issuing Country</label>
                                <AnimatedCountryField
                                  value={form.passportCountry}
                                  onChange={(country) => setForm({ ...form, passportCountry: country })}
                                  ariaLabel="Passport Issuing Country"
                                />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">Passport Expiry Date</label>
                                <FieldDatePicker
                                  variant="expiry"
                                  value={form.passportExpiry}
                                  onChange={(iso) => setForm({ ...form, passportExpiry: iso })}
                                  ariaLabel="Profile Passport Expiry Date"
                                  align="right"
                                />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">Home Airport (IATA)</label>
                                <input type="text" maxLength={4} value={form.homeAirport} onChange={(e) => setForm({ ...form, homeAirport: e.target.value.toUpperCase() })} placeholder="DAC" className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-mono font-bold uppercase" />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">Frequent Flyer Number</label>
                                <input type="text" value={form.frequentFlyer} onChange={(e) => setForm({ ...form, frequentFlyer: e.target.value.toUpperCase() })} placeholder="EK-12345678" className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-mono font-bold uppercase" />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">Seat Preference</label>
                                <AnimatedSelectField
                                  ariaLabel="Seat Preference"
                                  value={form.seatPreference}
                                  onChange={(val) => setForm({ ...form, seatPreference: val })}
                                  align="right"
                                  options={[
                                    { value: 'Window', label: 'Window' },
                                    { value: 'Aisle', label: 'Aisle' },
                                    { value: 'Extra Legroom', label: 'Extra Legroom' },
                                    { value: 'Any', label: 'Any Available' },
                                  ]}
                                />
                              </div>
                              <div>
                                <label className="font-bold text-slate-700 block mb-1.5">Meal Preference</label>
                                <AnimatedSelectField
                                  ariaLabel="Meal Preference"
                                  value={form.mealPreference}
                                  onChange={(val) => setForm({ ...form, mealPreference: val })}
                                  options={[
                                    { value: 'Standard', label: 'Standard' },
                                    { value: 'Halal (MOML)', label: 'Halal (MOML)' },
                                    { value: 'Vegetarian (VGML)', label: 'Vegetarian (VGML)' },
                                    { value: 'Seafood (SFML)', label: 'Seafood (SFML)' },
                                  ]}
                                />
                              </div>
                            </div>
                          </div>

                          <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setEditingProfile(false)} className="mti-option-card rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold cursor-pointer">
                              Cancel
                            </button>
                            <button type="submit" disabled={savingProfile} className="mti-btn-colorful mti-cta-sheen inline-flex items-center gap-1.5 rounded-xl px-6 py-2.5 text-xs font-extrabold text-[#00026E] shadow-sm cursor-pointer disabled:opacity-60">
                              {savingProfile && <InlineSpinner size="xs" tone="navy" />}
                              <span>{savingProfile ? 'Saving Profile...' : 'Save Complete Profile'}</span>
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="space-y-4">
                          {userProfile?.role === 'agent' && (
                            <div className="mti-profile-card-colorful rounded-xl border border-emerald-200/90 p-4 space-y-3">
                              <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 pb-2.5">
                                <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                                  <Building2 className="h-4 w-4 text-emerald-600" />
                                  Travel Agency &amp; Trade License KYC
                                </span>
                                <span className={`rounded-lg px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                                  userProfile.agentStatus === 'approved'
                                    ? 'bg-emerald-600 text-white'
                                    : userProfile.agentStatus === 'rejected'
                                      ? 'bg-rose-600 text-white'
                                      : 'bg-amber-400 text-[#00026E]'
                                }`}>
                                  {userProfile.agentStatus || 'pending'}
                                </span>
                              </div>
                              <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                                {[
                                  ['Agency Name', userProfile.agencyName || 'Not provided'],
                                  ['Trade License No.', userProfile.tradeLicenseNumber || 'Not provided'],
                                  ['Proprietor / Contact', userProfile.ownerName || fullNameDisplay],
                                  ['Business City', userProfile.businessCity || 'Not provided'],
                                  ['Office Address', userProfile.businessAddress || 'Not provided'],
                                  ['B2B Flight Net Discount', `${userProfile.agentCommissionPercent ?? settings.agentDiscountPercent ?? 6}%`],
                                  ...(userProfile.civilAviationLicense ? [['CAAB License', userProfile.civilAviationLicense]] : []),
                                  ...(userProfile.atabNumber ? [['ATAB Membership', userProfile.atabNumber]] : []),
                                  ...(userProfile.iataCode ? [['IATA Accreditation', userProfile.iataCode]] : []),
                                  ...(userProfile.tinNumber ? [['BIN / TIN No.', userProfile.tinNumber]] : []),
                                ].map(([k, v]) => (
                                  <div key={`agent_${k}`} className="mti-option-card rounded-xl bg-white/90 border border-emerald-200/75 px-3 py-2">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">{k}</span>
                                    <strong className="text-[#00026E] break-words">{v}</strong>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {form.bio && (
                            <div className="rounded-xl bg-white/90 border border-blue-200/80 px-4 py-3 text-xs text-slate-700 flex items-start gap-2.5">
                              <Sparkles className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
                              <div>
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-blue-700 block">Traveler Bio</span>
                                <p className="font-medium text-[#00026E] mt-0.5">{form.bio}</p>
                              </div>
                            </div>
                          )}

                          {/* Section 1: Identity */}
                          <div className="rounded-xl bg-white/90 border border-blue-100 p-4 space-y-2.5">
                            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#00026E]">
                              Identity &amp; Demographics
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                              {[
                                ['Full Name', fullNameDisplay],
                                ['Date of Birth', form.dob || 'Not provided'],
                                ['Gender / Marital', `${form.gender || '—'} · ${form.maritalStatus || '—'}`],
                                ['Nationality', form.nationality || 'Bangladesh'],
                                ['National ID (NID)', form.nid || 'Not provided'],
                                ['Blood Group', form.bloodGroup || 'Not provided'],
                                ['Religion', form.religion || 'Not provided'],
                                ['Language', form.preferredLanguage || 'English'],
                                ['Profile Theme', profileThemeMeta.label],
                                ].map(([k, v]) => (
                                <div key={k} className="mti-option-card rounded-xl bg-gradient-to-br from-white via-blue-50/55 to-amber-50/35 border border-blue-200/75 px-3 py-2.5">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-500 block">{k}</span>
                                  <strong className="text-[#00026E]">{v}</strong>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Section 2: Contact & Work */}
                          <div className="rounded-xl bg-white/90 border border-blue-100 p-4 space-y-2.5">
                            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#00026E]">
                              Contact, Career &amp; Addresses
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                              {[
                                ['Primary Email', userProfile?.email || 'Guest Mode'],
                                ['Phone Number', form.phone || 'Not provided'],
                                ['WhatsApp', form.whatsapp || 'Not provided'],
                                ['Profession', form.profession || 'Not provided'],
                                ['Company / Org', form.company || 'Not provided'],
                                ['Emergency Contact', form.emergencyContact || 'Not provided'],
                                ['Present Address', form.presentAddress || 'Not provided'],
                                ['Permanent Address', form.permanentAddress || 'Not provided'],
                              ].map(([k, v]) => (
                                <div key={k} className="mti-option-card rounded-xl bg-gradient-to-br from-white via-emerald-50/45 to-cyan-50/40 border border-emerald-200/70 px-3 py-2.5">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">{k}</span>
                                  <strong className="text-[#00026E] break-words">{v}</strong>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Section 3: Passport & Aviation */}
                          <div className="rounded-xl bg-white/90 border border-blue-100 p-4 space-y-2.5">
                            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#00026E]">
                              Passport &amp; Aviation Preferences
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                              {[
                                ['Passport Number', form.passportNumber || 'Not provided'],
                                ['Issuing Country', form.passportCountry || 'Bangladesh'],
                                ['Passport Expiry', form.passportExpiry || 'Not provided'],
                                ['Home Airport', form.homeAirport || 'DAC'],
                                ['Seat Preference', form.seatPreference || 'Window'],
                                ['Meal Preference', form.mealPreference || 'Standard'],
                                ['Frequent Flyer #', form.frequentFlyer || 'Not linked'],
                              ].map(([k, v]) => (
                                <div key={k} className="mti-option-card rounded-xl bg-gradient-to-br from-white via-indigo-50/45 to-amber-50/40 border border-indigo-200/70 px-3 py-2.5">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 block">{k}</span>
                                  <strong className="text-[#00026E] font-mono">{v}</strong>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {section === 'travelers' && (
                  <div className="space-y-6">
                    {/* Custom Profiles Directory */}
                    <div className="mti-profile-card-colorful rounded-2xl border border-blue-200/85 overflow-hidden shadow-xs">
                      <div className="mti-colorful-top-ribbon" aria-hidden="true" />
                      <div className="relative z-10 p-6 space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-blue-100 pb-4">
                          <div>
                            <h2 className="text-lg font-extrabold text-[#00026E] flex items-center gap-2">
                              <Sparkles className="h-4 w-4 text-amber-500" />
                              Custom Profiles &amp; Saved Travelers Studio
                            </h2>
                            <p className="text-xs text-slate-600 mt-0.5">
                              Create personalized travel profiles (Business, Family, VIP, Personal) with colorful themes, passport details &amp; custom fields.
                            </p>
                          </div>
                          {editingTravelerId && (
                            <button
                              type="button"
                              onClick={resetCustomProfileForm}
                              className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-[#00026E] cursor-pointer"
                            >
                              + Switch to Create New
                            </button>
                          )}
                        </div>

                        {travelerNotice && (
                          <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 flex items-center gap-2">
                            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" /> {travelerNotice}
                          </div>
                        )}

                        {travelers.length === 0 ? (
                          <div className="rounded-xl bg-white/85 border border-dashed border-blue-300 p-6 text-center text-xs text-slate-600">
                            <Users className="h-8 w-8 text-blue-400 mx-auto mb-2" />
                            No custom profiles yet. Use the colorful Custom Profile Builder below to create your first profile!
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {travelers.map((t) => {
                              const theme = resolveProfileThemeMeta(t.colorTheme);
                              const isActive = activeCustomId === t.id || Boolean(t.isDefault);
                              return (
                                <motion.div
                                  key={t.id}
                                  layout
                                  initial={{ opacity: 0, y: 8 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  className={`rounded-2xl border overflow-hidden shadow-xs transition-all ${theme.cardClass} ${
                                    isActive ? 'ring-2 ring-[#00026E]/35 shadow-sm' : ''
                                  }`}
                                >
                                  <div className="mti-colorful-top-ribbon" aria-hidden="true" />
                                  <div className="p-4 space-y-3 text-xs">
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-extrabold uppercase ${theme.badgeClass}`}>
                                            {t.profileCategory || 'Personal'}
                                          </span>
                                          {isActive && (
                                            <span className="inline-flex items-center gap-1 rounded-md bg-[#00026E] px-2 py-0.5 text-[10px] font-extrabold text-[#FCCD03]">
                                              <Crown className="h-3 w-3" /> Active Profile
                                            </span>
                                          )}
                                        </div>
                                        <h3 className="text-sm font-extrabold text-[#00026E] mt-1.5 truncate">
                                          {t.profileLabel || `${t.firstName} ${t.lastName}`}
                                        </h3>
                                        <p className="text-xs font-bold text-slate-700">
                                          {t.title} {t.firstName} {t.lastName}
                                          {t.company ? ` · ${t.company}` : ''}
                                        </p>
                                      </div>
                                      <div className="flex items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() => handleEditCustomProfile(t)}
                                          className="p-1.5 rounded-lg bg-white/90 border border-slate-200 text-[#00026E] hover:border-[#00026E] cursor-pointer"
                                          aria-label="Edit custom profile"
                                          title="Edit custom profile"
                                        >
                                          <Edit3 className="h-3.5 w-3.5" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => void handleDeleteCustomProfile(t.id)}
                                          className="p-1.5 rounded-lg bg-white/90 border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                                          aria-label="Remove custom profile"
                                          title="Delete custom profile"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      </div>
                                    </div>

                                    <div className="grid grid-cols-2 gap-1.5 text-[11px] bg-white/80 rounded-xl border border-slate-200/70 p-2.5">
                                      <div>
                                        <span className="text-slate-400 block text-[10px]">Nationality</span>
                                        <strong className="text-[#00026E]">{t.nationality}</strong>
                                      </div>
                                      <div>
                                        <span className="text-slate-400 block text-[10px]">Passport #</span>
                                        <strong className="text-[#00026E] font-mono">{t.passportNumber || 'Not set'}</strong>
                                      </div>
                                      {(t.email || t.phone) && (
                                        <>
                                          <div className="truncate">
                                            <span className="text-slate-400 block text-[10px]">Phone</span>
                                            <strong className="text-slate-800">{t.phone || '—'}</strong>
                                          </div>
                                          <div className="truncate">
                                            <span className="text-slate-400 block text-[10px]">Email</span>
                                            <strong className="text-slate-800">{t.email || '—'}</strong>
                                          </div>
                                        </>
                                      )}
                                      <div>
                                        <span className="text-slate-400 block text-[10px]">Preferences</span>
                                        <strong className="text-slate-800">
                                          {t.seatPreference || 'Any'} · {t.mealPreference || 'Std'}
                                        </strong>
                                      </div>
                                      <div>
                                        <span className="text-slate-400 block text-[10px]">Home Airport</span>
                                        <strong className="text-[#00026E] font-mono">
                                          {t.homeAirport || 'DAC'}{t.frequentFlyer ? ` · ${t.frequentFlyer}` : ''}
                                        </strong>
                                      </div>
                                    </div>

                                    {t.customFields && t.customFields.length > 0 && (
                                      <div className="flex flex-wrap gap-1.5">
                                        {t.customFields.map((cf, cIdx) => (
                                          <span
                                            key={`${t.id}_cf_${cIdx}`}
                                            className="inline-flex items-center gap-1 rounded-lg bg-white/90 border border-blue-200 px-2 py-1 text-[10px] font-semibold text-[#00026E]"
                                          >
                                            <span className="text-slate-500">{cf.label}:</span>
                                            <strong>{cf.value || '—'}</strong>
                                          </span>
                                        ))}
                                      </div>
                                    )}

                                    {t.notes && (
                                      <p className="text-[11px] text-slate-600 italic">“{t.notes}”</p>
                                    )}

                                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200/70">
                                      <button
                                        type="button"
                                        onClick={() => handleSetActiveCustomProfile(t)}
                                        className={`flex-1 rounded-lg py-1.5 px-2.5 text-[11px] font-extrabold cursor-pointer transition-colors ${
                                          isActive
                                            ? 'bg-[#00026E] text-[#FCCD03]'
                                            : 'bg-white border border-blue-200 text-[#00026E] hover:border-[#00026E]'
                                        }`}
                                      >
                                        {isActive ? 'Active Profile' : 'Set Active'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleApplyCustomToPersonal(t)}
                                        className="rounded-lg bg-white border border-slate-200 hover:border-[#00026E] py-1.5 px-2.5 text-[11px] font-bold text-[#00026E] cursor-pointer"
                                      >
                                        Apply to Personal
                                      </button>
                                    </div>
                                  </div>
                                </motion.div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Add / Edit Custom Profile Builder Form */}
                    <form
                      onSubmit={handleSaveCustomProfile}
                      className={`rounded-2xl border overflow-hidden shadow-xs ${resolveProfileThemeMeta(newTraveler.colorTheme).cardClass}`}
                    >
                      <div className="mti-colorful-top-ribbon" aria-hidden="true" />
                      <div className="p-6 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 pb-3">
                          <div>
                            <h3 className="text-base font-extrabold text-[#00026E] flex items-center gap-1.5">
                              <Plus className="h-4 w-4 text-blue-600" />
                              {editingTravelerId ? 'Update Custom Profile' : 'Create Custom Profile'}
                            </h3>
                            <p className="text-[11px] text-slate-600">
                              Customize profile name, colorful card theme, passport/flight info, and add your own custom fields.
                            </p>
                          </div>
                          {editingTravelerId && (
                            <button
                              type="button"
                              onClick={resetCustomProfileForm}
                              className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                            >
                              Cancel Edit
                            </button>
                          )}
                        </div>

                        {/* Label, Category, Color Theme */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                          <div>
                            <label className="font-bold text-slate-700 block mb-1.5">Custom Profile Label</label>
                            <input
                              type="text"
                              placeholder="e.g., Business Flyer / Family Lead"
                              value={newTraveler.profileLabel}
                              onChange={(e) => setNewTraveler({ ...newTraveler, profileLabel: e.target.value })}
                              className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold"
                            />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1.5">Profile Category</label>
                            <AnimatedSelectField
                              ariaLabel="Custom Profile Category"
                              value={newTraveler.profileCategory}
                              onChange={(val) => setNewTraveler({ ...newTraveler, profileCategory: val })}
                              options={[
                                { value: 'Personal', label: 'Personal' },
                                { value: 'Business', label: 'Business' },
                                { value: 'Family', label: 'Family' },
                                { value: 'VIP', label: 'VIP Concierge' },
                                { value: 'Custom', label: 'Custom' },
                              ]}
                            />
                          </div>
                          <div>
                            <span className="font-bold text-slate-700 block mb-1.5">Colorful Card Theme</span>
                            <div className="flex flex-wrap gap-1.5">
                              {CUSTOM_PROFILE_THEMES.map((theme) => {
                                const selected = newTraveler.colorTheme === theme.id;
                                return (
                                  <button
                                    key={`cp_th_${theme.id}`}
                                    type="button"
                                    onClick={() => setNewTraveler({ ...newTraveler, colorTheme: theme.id })}
                                    title={theme.label}
                                    className={`mti-option-card inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[10px] font-bold cursor-pointer ${
                                      selected
                                        ? 'border-[#00026E] bg-white text-[#00026E] ring-2 ring-[#00026E]/25'
                                        : 'border-slate-200 bg-white/80 text-slate-600'
                                    }`}
                                  >
                                    <span className={`h-3 w-3 rounded-full bg-gradient-to-r ${theme.swatchClass}`} />
                                    {theme.label.split(' ')[0]}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        {/* Core Traveler Fields */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                          <div>
                            <label className="font-bold text-slate-700 block mb-1.5">Title</label>
                            <AnimatedSelectField
                              ariaLabel="Traveler Title"
                              value={newTraveler.title}
                              onChange={(val) => setNewTraveler({ ...newTraveler, title: val as SavedTraveler['title'] })}
                              options={[
                                { value: 'MR.', label: 'MR.' },
                                { value: 'MS.', label: 'MS.' },
                                { value: 'MRS.', label: 'MRS.' },
                                { value: 'MSTR.', label: 'MSTR.' },
                                { value: 'MISS', label: 'MISS' },
                              ]}
                            />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1.5">First Name *</label>
                            <input type="text" required placeholder="First Name" value={newTraveler.firstName} onChange={(e) => setNewTraveler({ ...newTraveler, firstName: e.target.value })} className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold" />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1.5">Last Name *</label>
                            <input type="text" required placeholder="Last Name" value={newTraveler.lastName} onChange={(e) => setNewTraveler({ ...newTraveler, lastName: e.target.value })} className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold" />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1.5">Nationality</label>
                            <AnimatedCountryField
                              value={newTraveler.nationality}
                              onChange={(country) => setNewTraveler({ ...newTraveler, nationality: country })}
                              ariaLabel="Custom Profile Nationality"
                              align="right"
                            />
                          </div>

                          <div>
                            <label className="font-bold text-slate-700 block mb-1.5">Email</label>
                            <input type="email" placeholder="traveler@email.com" value={newTraveler.email} onChange={(e) => setNewTraveler({ ...newTraveler, email: e.target.value })} className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold" />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1.5">Phone</label>
                            <input type="tel" placeholder="+880 1700 000000" value={newTraveler.phone} onChange={(e) => setNewTraveler({ ...newTraveler, phone: e.target.value })} className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold" />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1.5">Passport Number</label>
                            <input type="text" placeholder="Passport #" value={newTraveler.passportNumber} onChange={(e) => setNewTraveler({ ...newTraveler, passportNumber: e.target.value.toUpperCase() })} className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-mono font-bold uppercase" />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1.5">Passport Expiry</label>
                            <FieldDatePicker
                              variant="expiry"
                              value={newTraveler.passportExpiry}
                              onChange={(iso) => setNewTraveler({ ...newTraveler, passportExpiry: iso })}
                              ariaLabel="Custom Profile Passport Expiry"
                              align="right"
                            />
                          </div>

                          <div>
                            <label className="font-bold text-slate-700 block mb-1.5">Home Airport (IATA)</label>
                            <input type="text" maxLength={4} placeholder="DAC" value={newTraveler.homeAirport} onChange={(e) => setNewTraveler({ ...newTraveler, homeAirport: e.target.value.toUpperCase() })} className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-mono font-bold uppercase" />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1.5">Frequent Flyer #</label>
                            <input type="text" placeholder="Airline Flyer #" value={newTraveler.frequentFlyer} onChange={(e) => setNewTraveler({ ...newTraveler, frequentFlyer: e.target.value.toUpperCase() })} className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-mono font-bold uppercase" />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1.5">Seat Preference</label>
                            <AnimatedSelectField
                              ariaLabel="Custom Seat Preference"
                              value={newTraveler.seatPreference}
                              onChange={(val) => setNewTraveler({ ...newTraveler, seatPreference: val })}
                              options={[
                                { value: 'Window', label: 'Window' },
                                { value: 'Aisle', label: 'Aisle' },
                                { value: 'Extra Legroom', label: 'Extra Legroom' },
                                { value: 'Any', label: 'Any' },
                              ]}
                            />
                          </div>
                          <div>
                            <label className="font-bold text-slate-700 block mb-1.5">Meal Preference</label>
                            <AnimatedSelectField
                              ariaLabel="Custom Meal Preference"
                              value={newTraveler.mealPreference}
                              onChange={(val) => setNewTraveler({ ...newTraveler, mealPreference: val })}
                              align="right"
                              options={[
                                { value: 'Standard', label: 'Standard' },
                                { value: 'Halal (MOML)', label: 'Halal (MOML)' },
                                { value: 'Vegetarian (VGML)', label: 'Vegetarian (VGML)' },
                                { value: 'Seafood (SFML)', label: 'Seafood (SFML)' },
                              ]}
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="font-bold text-slate-700 block mb-1.5">Company / Group</label>
                            <input type="text" placeholder="Company or Family Group Name" value={newTraveler.company} onChange={(e) => setNewTraveler({ ...newTraveler, company: e.target.value })} className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold" />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="font-bold text-slate-700 block mb-1.5">Traveler Notes</label>
                            <input type="text" placeholder="Special concierge notes or visa details..." value={newTraveler.notes} onChange={(e) => setNewTraveler({ ...newTraveler, notes: e.target.value })} className="mti-field-box mti-input-colorful w-full min-h-[42px] rounded-xl px-3 py-2 font-semibold" />
                          </div>
                        </div>

                        {/* Dynamic User-Defined Custom Profile Fields */}
                        <div className="rounded-xl bg-white/85 border border-blue-200/80 p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="text-xs font-extrabold text-[#00026E]">
                                Custom Profile Fields ({newTraveler.customFields.length}/8)
                              </p>
                              <p className="text-[11px] text-slate-500">
                                Add any extra custom details you want saved on this profile (e.g., Visa Number, Cost Center, Medical Note).
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={newTraveler.customFields.length >= 8}
                              onClick={() =>
                                setNewTraveler((prev) => ({
                                  ...prev,
                                  customFields: [...prev.customFields, { label: '', value: '' }],
                                }))
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-[#00026E] text-white px-3 py-1.5 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              <Plus className="h-3 w-3 text-[#FCCD03]" /> Add Custom Field
                            </button>
                          </div>

                          <div className="flex flex-wrap gap-1.5 text-[10px]">
                            <span className="text-slate-500 font-semibold self-center">Quick add:</span>
                            {['Visa #', 'Cost Center', 'Medical / Allergy', 'Hotel Floor'].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                disabled={newTraveler.customFields.length >= 8}
                                onClick={() =>
                                  setNewTraveler((prev) => ({
                                    ...prev,
                                    customFields: [...prev.customFields, { label: preset, value: '' }],
                                  }))
                                }
                                className="rounded-md border border-blue-200 bg-blue-50/70 hover:bg-blue-100 px-2 py-1 font-bold text-[#00026E] cursor-pointer disabled:opacity-40"
                              >
                                + {preset}
                              </button>
                            ))}
                          </div>

                          {newTraveler.customFields.length > 0 && (
                            <div className="space-y-2">
                              {newTraveler.customFields.map((cf, cfIdx) => (
                                <div key={`cf_row_${cfIdx}`} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                                  <input
                                    type="text"
                                    placeholder="Field Name (e.g. Visa #)"
                                    maxLength={40}
                                    value={cf.label}
                                    onChange={(e) =>
                                      setNewTraveler((prev) => ({
                                        ...prev,
                                        customFields: prev.customFields.map((row, idx) =>
                                          idx === cfIdx ? { ...row, label: e.target.value } : row,
                                        ),
                                      }))
                                    }
                                    className="sm:col-span-5 mti-field-box mti-input-colorful min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-bold text-[#00026E]"
                                  />
                                  <input
                                    type="text"
                                    placeholder="Value"
                                    maxLength={120}
                                    value={cf.value}
                                    onChange={(e) =>
                                      setNewTraveler((prev) => ({
                                        ...prev,
                                        customFields: prev.customFields.map((row, idx) =>
                                          idx === cfIdx ? { ...row, value: e.target.value } : row,
                                        ),
                                      }))
                                    }
                                    className="sm:col-span-6 mti-field-box mti-input-colorful min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setNewTraveler((prev) => ({
                                        ...prev,
                                        customFields: prev.customFields.filter((_, idx) => idx !== cfIdx),
                                      }))
                                    }
                                    className="sm:col-span-1 p-2 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer"
                                    aria-label="Remove custom field"
                                  >
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <label className="inline-flex items-center gap-2 text-xs font-bold text-[#00026E] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={newTraveler.isDefault}
                              onChange={(e) => setNewTraveler({ ...newTraveler, isDefault: e.target.checked })}
                              className="h-4 w-4 accent-[#00026E] rounded"
                            />
                            Set as my active default custom profile
                          </label>
                          <button
                            type="submit"
                            disabled={savingTraveler}
                            className="mti-cta-sheen inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00026E] via-blue-700 to-indigo-700 hover:from-[#05088f] hover:to-blue-700 px-6 py-2.5 text-xs font-extrabold text-white shadow-sm cursor-pointer disabled:opacity-60"
                          >
                            {savingTraveler && <InlineSpinner size="xs" tone="gold" />}
                            <span>
                              {savingTraveler
                                ? 'Saving Profile...'
                                : editingTravelerId
                                  ? 'Update Custom Profile'
                                  : 'Save Custom Profile'}
                            </span>
                          </button>
                        </div>
                      </div>
                    </form>
                  </div>
                )}

                {section === 'settings' && (
                  <div className="mti-profile-card-colorful rounded-2xl border border-blue-200/85 overflow-hidden shadow-xs">
                    <div className="mti-colorful-top-ribbon" aria-hidden="true" />
                    <div className="relative z-10 p-6 space-y-5">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 pb-4">
                        <div>
                          <h2 className="text-lg font-extrabold text-[#00026E] flex items-center gap-2">
                            <Sparkles className="h-4 w-4 text-amber-500" />
                            Account, Loyalty &amp; Visual Preferences
                          </h2>
                          <p className="text-xs text-slate-600 mt-0.5">
                            Customize currency, animation intensity, Club Limitless tier status, and cloud account sync.
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#00026E] to-indigo-700 px-3 py-1.5 text-[11px] font-extrabold text-[#FCCD03] shadow-2xs">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {firebaseUser ? (isActuallyVerified ? 'Cloud Synced' : 'Verify Email') : 'Guest Storage'}
                        </span>
                      </div>

                      {/* Club Limitless Loyalty Progress */}
                      {(() => {
                        const pts = userProfile?.loyaltyPoints ?? 120;
                        const tier = userProfile?.loyaltyTier || 'Bronze';
                        const nextTarget = pts < 500 ? 500 : pts < 1500 ? 1500 : pts < 3500 ? 3500 : 5000;
                        const nextTierName = pts < 500 ? 'Silver' : pts < 1500 ? 'Gold' : pts < 3500 ? 'Platinum' : 'Limitless VIP';
                        const pct = Math.min(100, Math.round((pts / nextTarget) * 100));
                        return (
                          <div className="rounded-2xl bg-gradient-to-r from-[#00026E] via-indigo-800 to-cyan-800 text-white p-5 shadow-sm space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <span className="h-10 w-10 rounded-xl bg-[#FCCD03] text-[#00026E] flex items-center justify-center shadow-sm">
                                  <Award className="h-5 w-5" />
                                </span>
                                <div>
                                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#FCCD03] block">
                                    Club Limitless Membership
                                  </span>
                                  <h3 className="text-base font-extrabold">{tier} Tier · {pts.toLocaleString()} pts</h3>
                                </div>
                              </div>
                              <span className="rounded-lg bg-white/15 border border-white/25 px-3 py-1 text-[11px] font-bold tabular-nums">
                                {Math.max(0, nextTarget - pts).toLocaleString()} pts to {nextTierName}
                              </span>
                            </div>
                            <div className="h-2.5 w-full rounded-full bg-white/15 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-[#FCCD03] via-amber-300 to-cyan-300 transition-all duration-500"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })()}

                      {/* Interactive Animation & Currency Preferences */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                        <div className="rounded-2xl bg-white/90 border border-blue-200/80 p-4 space-y-3">
                          <div className="flex items-center gap-2">
                            <Zap className="h-4 w-4 text-indigo-600" />
                            <div>
                              <p className="font-extrabold text-[#00026E]">Animation &amp; Motion Style</p>
                              <p className="text-[11px] text-slate-500">Adjust colorful motion richness across the site</p>
                            </div>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            {(
                              [
                                { id: 'dynamic' as const, label: 'Dynamic', sub: 'Full vibrant glow' },
                                { id: 'balanced' as const, label: 'Balanced', sub: 'Gentle shimmer' },
                                { id: 'calm' as const, label: 'Calm', sub: 'Minimal motion' },
                              ] as const
                            ).map((m) => {
                              const picked = motionMode === m.id;
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => {
                                    setMotionMode(m.id);
                                    applyMotionMode(m.id);
                                  }}
                                  className={`mti-option-card rounded-xl border p-2.5 text-left cursor-pointer transition-all ${
                                    picked
                                      ? 'border-[#00026E] bg-gradient-to-br from-[#00026E] via-blue-700 to-indigo-700 text-white shadow-sm'
                                      : 'border-blue-200/80 bg-white text-[#00026E] hover:border-blue-400'
                                  }`}
                                >
                                  <span className="block font-extrabold">{m.label}</span>
                                  <span className={`block text-[10px] mt-0.5 ${picked ? 'text-blue-100' : 'text-slate-500'}`}>
                                    {m.sub}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div className="rounded-2xl bg-white/90 border border-emerald-200/80 p-4 space-y-3">
                          <div className="flex items-center gap-2">
                            <Globe2 className="h-4 w-4 text-emerald-600" />
                            <div>
                              <p className="font-extrabold text-[#00026E]">Preferred Display Currency</p>
                              <p className="text-[11px] text-slate-500">Applies live to flights, hotels, wallet &amp; receipts</p>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {(
                              [
                                { code: 'BDT' as const, title: 'BDT (৳)', sub: 'Bangladeshi Taka' },
                                { code: 'USD' as const, title: 'USD ($)', sub: 'US Dollar' },
                              ] as const
                            ).map((c) => {
                              const picked = currency === c.code;
                              return (
                                <button
                                  key={c.code}
                                  type="button"
                                  onClick={() => setCurrency(c.code)}
                                  className={`mti-option-card rounded-xl border p-2.5 text-left cursor-pointer transition-all ${
                                    picked
                                      ? 'border-emerald-700 bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-sm'
                                      : 'border-emerald-200/80 bg-white text-[#00026E] hover:border-emerald-400'
                                  }`}
                                >
                                  <span className="block font-extrabold">{c.title}</span>
                                  <span className={`block text-[10px] mt-0.5 ${picked ? 'text-emerald-100' : 'text-slate-500'}`}>
                                    {c.sub}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>

                      <div className="space-y-3 text-xs">
                        <div className="mti-option-card rounded-xl bg-white/90 border border-blue-200/75 p-4 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="text-slate-500 block">Primary Account Email</span>
                            <strong className="text-[#00026E]">{firebaseUser?.email || 'Guest Browser Mode'}</strong>
                          </div>
                          <span className={`font-bold px-2.5 py-1 rounded-lg ${isActuallyVerified ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                            {firebaseUser ? (isActuallyVerified ? 'Verified & Cloud Synced' : 'Verification Pending') : 'Local Storage Active'}
                          </span>
                        </div>
                        <div className="mti-option-card rounded-xl bg-white/90 border border-blue-200/75 p-4 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <span className="text-slate-500 block">Role &amp; Account Status</span>
                            <strong className="text-[#00026E] uppercase">
                              {userProfile?.role || 'guest'} · {userProfile?.accountStatus || 'local'}
                            </strong>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setSection('wallet')}
                              className="mti-option-card rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-[11px] font-extrabold text-emerald-900 cursor-pointer"
                            >
                              Wallet ({formatPrice(walletBalance)})
                            </button>
                            <button
                              type="button"
                              onClick={() => setSection('travelers')}
                              className="mti-btn-colorful rounded-xl bg-gradient-to-r from-[#FCCD03] via-amber-400 to-orange-400 px-3.5 py-1.5 text-[11px] font-extrabold text-[#00026E] cursor-pointer"
                            >
                              Manage Custom Profiles ({travelers.length})
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </div>
          );
        })()}
      </div>

      {/* Printable Detailed E-Ticket & Invoice Modal (Portaled above all stages) */}
      {invoiceBooking && typeof document !== 'undefined' &&
        createPortal((() => {
          const modalTicket = getCustomerTicketDisplay(invoiceBooking);
          return (
          <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 sm:p-4" onClick={() => setInvoiceBooking(null)}>
            <div data-mti-printable="true" className="mti-modal-colorful w-full max-w-2xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="mti-colorful-top-ribbon shrink-0" aria-hidden="true" />
              <div className="mti-drawer-header-colorful text-white px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-widest text-[#FCCD03]">Maliha Travels International (MTI)</p>
                  <h3 className="text-lg font-extrabold mt-0.5">Official E-Ticket &amp; Booking Voucher</h3>
                  <p className="text-xs font-mono text-blue-200">
                    Ref: {invoiceBooking.bookingRef}
                    {modalTicket.isReady ? ` · Res PNR: ${modalTicket.reservationPnr} · Airline PNR: ${modalTicket.airlinePnr}` : ' · PNR Pending Desk Issuance'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void downloadPaymentReceiptPdf(invoiceBooking, settings, {
                        displayCurrency: currency,
                        exchangeRateBdt: settings.exchangeRateBdt || 120,
                      })
                    }
                    className="mti-btn-colorful rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 text-white px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" /> E-Receipt PDF
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void downloadETicketPdf(invoiceBooking, settings, {
                        withPrice: true,
                        displayCurrency: currency,
                        exchangeRateBdt: settings.exchangeRateBdt || 120,
                      })
                    }
                    className="mti-btn-colorful rounded-lg px-3 py-1.5 text-xs font-extrabold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" /> {modalTicket.isReady ? 'E-Ticket PDF' : 'Booking PDF'} (Price)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void downloadETicketPdf(invoiceBooking, settings, {
                        withPrice: false,
                        displayCurrency: currency,
                        exchangeRateBdt: settings.exchangeRateBdt || 120,
                      })
                    }
                    className="rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-bold text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FileText className="h-3.5 w-3.5" /> No Price
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void triggerSmartPrint({
                        title: `Booking Voucher (${invoiceBooking.bookingRef})`,
                        booking: invoiceBooking,
                        settings,
                        currency,
                        mode: 'ticket',
                        withPrice: true,
                      })
                    }
                    className="rounded-lg bg-white/15 hover:bg-white/25 px-3 py-1.5 text-xs font-bold text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer print:hidden"
                  >
                    <Printer className="h-3.5 w-3.5" /> Print
                  </button>
                  <button type="button" onClick={() => setInvoiceBooking(null)} className="rounded-lg bg-white/10 hover:bg-white/20 p-1.5 text-white cursor-pointer" aria-label="Close modal">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-5 text-xs">
                {(invoiceBooking.bookingType === 'flight' || modalTicket.isReady) && (
                  <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-900">
                        GDS PNR &amp; E-Ticket Credentials
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase ${
                        modalTicket.deliveryStatus === 'delivered'
                          ? 'bg-emerald-100 text-emerald-800'
                          : modalTicket.deliveryStatus === 'issued'
                            ? 'bg-indigo-100 text-indigo-800'
                            : 'bg-amber-100 text-amber-800'
                      }`}>
                        {modalTicket.deliveryStatus === 'delivered'
                          ? 'Ticket Delivered'
                          : modalTicket.deliveryStatus === 'issued'
                            ? 'PNR Issued'
                            : 'Pending Issuance'}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="rounded-lg bg-white border border-indigo-100 px-3 py-2">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Reservation PNR</span>
                        <span className="font-mono text-sm font-extrabold text-[#00026E]">
                          {modalTicket.reservationPnr}
                        </span>
                      </div>
                      <div className="rounded-lg bg-white border border-indigo-100 px-3 py-2">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">Airline PNR</span>
                        <span className="font-mono text-sm font-extrabold text-[#00026E]">
                          {modalTicket.airlinePnr}
                        </span>
                      </div>
                      <div className="rounded-lg bg-white border border-indigo-100 px-3 py-2">
                        <span className="text-[10px] font-bold uppercase text-slate-400 block">E-Ticket Number(s)</span>
                        <span className={`font-mono text-sm font-extrabold break-all ${modalTicket.isReady ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {modalTicket.ticketNumber}
                        </span>
                      </div>
                    </div>
                    {modalTicket.isReady && invoiceBooking.ticketDeliveredAt && (
                      <p className="mt-2 text-[11px] text-indigo-800">
                        Delivered on {new Date(invoiceBooking.ticketDeliveredAt).toLocaleString()}
                      </p>
                    )}
                  </div>
                )}

                {(invoiceBooking.bookingType === 'flight' || modalTicket.isReady) && (
                  <AirlineVerificationPanel
                    booking={invoiceBooking}
                    onDownloadPdf={(withPrice) =>
                      void downloadETicketPdf(invoiceBooking, settings, {
                        withPrice,
                        displayCurrency: currency,
                        exchangeRateBdt: settings.exchangeRateBdt || 120,
                      })
                    }
                  />
                )}

                {invoiceBooking.passengers && invoiceBooking.passengers.length > 0 && (
                  <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
                    <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 text-[10px] font-extrabold uppercase tracking-wider text-[#00026E]">
                      Passenger Manifest &amp; E-Ticket Assignment ({invoiceBooking.passengers.length})
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-[11px] text-left">
                        <thead className="bg-slate-50/70 text-slate-500">
                          <tr>
                            <th className="py-2 px-3">Traveler</th>
                            <th className="py-2 px-3">Type</th>
                            <th className="py-2 px-3">Passport / ID</th>
                            <th className="py-2 px-3">E-Ticket #</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {invoiceBooking.passengers.map((p, idx) => {
                            const paxTkt = resolvePassengerTicketNumber(invoiceBooking, idx, { fallback: '' });
                            return (
                              <tr key={idx}>
                                <td className="py-2 px-3 font-bold text-[#00026E]">
                                  {[p.title, p.firstName, p.lastName].filter(Boolean).join(' ')}
                                </td>
                                <td className="py-2 px-3 text-slate-600 font-semibold">{p.paxType}</td>
                                <td className="py-2 px-3 font-mono text-slate-600">{p.passportNumber || 'N/A'}</td>
                                <td className="py-2 px-3 font-mono">
                                  {modalTicket.isReady && paxTkt ? (
                                    <span className="font-extrabold text-emerald-700">{paxTkt}</span>
                                  ) : (
                                    <span className="font-semibold text-amber-700">Pending Issuance</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="rounded-xl bg-[#F5F7FA] border border-slate-200 p-4 space-y-1.5">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Itinerary &amp; Schedule</p>
                    <p className="text-sm font-extrabold text-[#00026E]">{invoiceBooking.title}</p>
                    {invoiceBooking.subtitle && <p className="text-slate-600 font-medium">{invoiceBooking.subtitle}</p>}
                    {(invoiceBooking.origin || invoiceBooking.destination) && (
                      <p className="text-slate-700">
                        <strong>Route:</strong> {invoiceBooking.origin ? `${invoiceBooking.origin} → ${invoiceBooking.destination || ''}` : invoiceBooking.destination}
                      </p>
                    )}
                    <p className="text-slate-700">
                      <strong>Dates:</strong> {invoiceBooking.checkInDate || 'TBD'} {invoiceBooking.checkOutDate ? `→ ${invoiceBooking.checkOutDate}` : ''}
                    </p>
                    <p className="text-slate-700"><strong>Supplier:</strong> {invoiceBooking.provider || 'Maliha Travels International'}</p>
                    {invoiceBooking.addonsSummary && (
                      <p className="text-slate-700"><strong>Add-ons:</strong> {invoiceBooking.addonsSummary}</p>
                    )}
                  </div>

                  <div className="rounded-xl bg-[#F5F7FA] border border-slate-200 p-4 space-y-1.5">
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Traveler &amp; Payment</p>
                    <p className="text-sm font-extrabold text-[#00026E]">{invoiceBooking.customerName}</p>
                    <p className="text-slate-600">{invoiceBooking.customerEmail}</p>
                    {invoiceBooking.customerPhone && <p className="text-slate-600">{invoiceBooking.customerPhone}</p>}
                    <p className="text-slate-700"><strong>Travelers:</strong> {invoiceBooking.travelersCount}</p>
                    <div className="pt-1 flex items-center gap-2">
                      <PaymentLogo id={resolvePaymentBrand(invoiceBooking.paymentMethod)} size="sm" />
                      <span className="font-semibold text-slate-700">{invoiceBooking.paymentMethod || invoiceBooking.provider}</span>
                    </div>
                    <p className="pt-1">
                      <strong>Status:</strong>{' '}
                      <span className="uppercase font-extrabold text-[#00026E]">
                        {invoiceBooking.status} · {invoiceBooking.paymentStatus}
                      </span>
                    </p>
                  </div>
                </div>

                {invoiceBooking.notes && (
                  <div className="rounded-xl border border-slate-200 p-3.5 text-slate-600">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block mb-1">Booking Notes &amp; Remarks</span>
                    <p>{invoiceBooking.notes}</p>
                  </div>
                )}

                <div className="rounded-xl border border-slate-200 p-4 space-y-2">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">Itemized Fare Ledger</p>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Base Fare</span>
                    <span className="font-bold tabular-nums">{formatPrice(invoiceBooking.baseAmount, invoiceBooking.currency)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Service &amp; Markup</span>
                    <span className="font-bold tabular-nums">{formatPrice(invoiceBooking.markupAmount, invoiceBooking.currency)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Airport &amp; Gov. Taxes</span>
                    <span className="font-bold tabular-nums">{formatPrice(invoiceBooking.taxAmount, invoiceBooking.currency)}</span>
                  </div>
                  {(invoiceBooking.discountAmount ?? 0) > 0 && (
                    <div className="flex justify-between text-emerald-700 font-bold">
                      <span>Promo Discount {invoiceBooking.promoCode ? `(${invoiceBooking.promoCode})` : ''}</span>
                      <span className="tabular-nums">-{formatPrice(invoiceBooking.discountAmount ?? 0, invoiceBooking.currency)}</span>
                    </div>
                  )}
                  <div className="pt-2.5 border-t border-slate-200 flex justify-between font-extrabold text-base text-[#00026E]">
                    <span>Total Amount</span>
                    <span className="tabular-nums">{formatPrice(invoiceBooking.totalAmount, invoiceBooking.currency)}</span>
                  </div>
                </div>

                {(() => {
                  const afterSales = getTicketServiceSummaryMeta(invoiceBooking);
                  if (!afterSales) return null;
                  return (
                    <div className={`rounded-xl border p-3.5 text-xs space-y-1 ${afterSales.badgeClass}`}>
                      <p className="font-extrabold uppercase tracking-wider">{afterSales.headline}</p>
                      {invoiceBooking.ticketServiceReason && (
                        <p><strong>Reason:</strong> {invoiceBooking.ticketServiceReason}</p>
                      )}
                      {invoiceBooking.ticketServiceDeskNote && (
                        <p><strong>Desk Reply:</strong> {invoiceBooking.ticketServiceDeskNote}</p>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="mti-drawer-footer-colorful flex flex-wrap items-center justify-end gap-2 px-5 sm:px-6 py-3.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setReceiptTarget(invoiceBooking)}
                  className="rounded-lg border border-[#00026E] text-[#00026E] hover:bg-blue-50 px-3.5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Receipt className="h-3.5 w-3.5" /> Payment Receipt
                </button>
                {canCancelBooking(invoiceBooking) && (
                  <button
                    type="button"
                    onClick={() => setCancelTarget(invoiceBooking)}
                    className="rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 px-3.5 py-2 text-xs font-bold cursor-pointer"
                  >
                    Cancel Booking
                  </button>
                )}
                {canRequestTicketService(invoiceBooking) && (
                  <button
                    type="button"
                    onClick={() => setAfterSalesTarget(invoiceBooking)}
                    className="rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 px-3.5 py-2 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Ticket Void / Refund / Reissue
                  </button>
                )}
              </div>
            </div>
          </div>
          );
        })(), document.body)}

      <CancelPendingBookingModal
        booking={cancelTarget}
        onClose={() => setCancelTarget(null)}
        onCancelled={() => {
          setCancelTarget(null);
          setInvoiceBooking(null);
          void loadData();
        }}
      />

      <TicketAfterSalesModal
        booking={afterSalesTarget}
        onClose={() => setAfterSalesTarget(null)}
        onUpdated={(updated) => {
          setInvoiceBooking((prev) => (prev?.id === updated.id ? updated : prev));
          void loadData();
        }}
      />

      <PaymentReceiptModal
        booking={receiptTarget}
        settings={settings}
        currency={currency}
        formatPrice={formatPrice}
        onClose={() => setReceiptTarget(null)}
        onPayNow={(bk) => onPayBooking(bk)}
      />

      <PaymentSlipViewerModal
        slip={slipViewerData}
        onClose={() => setSlipViewerData(null)}
      />
    </div>
  );
}
