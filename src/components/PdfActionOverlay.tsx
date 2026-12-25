import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  BedDouble,
  Building2,
  Calendar,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Printer,
  Receipt,
  Share2,
  Sparkles,
  Star,
  Ticket,
  Utensils,
  X,
} from 'lucide-react';
import {
  closePdfOverlay,
  getCurrentPdfOverlayState,
  printHtmlTargetElement,
  printPreviewHtml,
  renderSlipPngFile,
  subscribePdfOverlay,
  triggerAnchorDownload,
  type PdfOverlayState,
  type PdfPreviewData,
} from '../lib/pdfDelivery.ts';
import { MTIRewardsSplitBadge, MTIVoucherNavyLogo } from './BrandEmblems.tsx';

function supportsInlinePdfViewer(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const nav = navigator as { pdfViewerEnabled?: boolean };
  if (nav.pdfViewerEnabled === false) return false;
  const isCoarsePointer = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const isNarrow = window.innerWidth < 768;
  if (isCoarsePointer || isNarrow) return false;
  return nav.pdfViewerEnabled === true;
}

export function PdfActionOverlay() {
  const [state, setState] = useState<PdfOverlayState>(() => getCurrentPdfOverlayState());
  const [printHint, setPrintHint] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [viewMode, setViewMode] = useState<'slip' | 'raw'>('slip');
  const [pngExport, setPngExport] = useState<{ dataUrl: string; fileName: string } | null>(null);
  const [exportingPng, setExportingPng] = useState(false);
  const [sharingDoc, setSharingDoc] = useState(false);
  const slipCardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return subscribePdfOverlay((next) => {
      setState(next);
      setActionNotice('');
      setPngExport(null);
      setViewMode(next.preview ? 'slip' : supportsInlinePdfViewer() ? 'raw' : 'slip');
      setPrintHint(
        next.nativePrintBlocked
          ? 'Your embedded browser blocked automatic printing. Tap "Open Print Page" below to print or save cleanly.'
          : '',
      );
    });
  }, []);

  if (state.status === 'idle' || typeof document === 'undefined') {
    return null;
  }

  const isHotelVoucher = Boolean(state.preview?.hotelMeta);
  const badgePalette =
    state.kind === 'receipt' || state.kind === 'deposit'
      ? {
          pill: 'bg-emerald-500/20 border-emerald-300/40 text-emerald-100',
          label: state.kind === 'deposit' ? 'Advance Deposit E-Receipt' : 'Official Money E-Receipt',
          icon: <Receipt className="h-4 w-4 text-emerald-300" />,
        }
      : isHotelVoucher
        ? {
            pill: state.preview?.hotelMeta?.isConfirmed
              ? 'bg-emerald-500/25 border-emerald-300/50 text-emerald-100'
              : 'bg-amber-500/25 border-amber-300/50 text-amber-100',
            label: state.preview?.hotelMeta?.isConfirmed
              ? 'Hotel Confirmation Voucher PDF'
              : 'Hotel Reservation Slip PDF',
            icon: <Building2 className="h-4 w-4 text-[#FCCD03]" />,
          }
        : state.kind === 'eticket'
          ? {
              pill: 'bg-sky-500/20 border-sky-300/40 text-sky-100',
              label: 'Confirmed E-Ticket PDF',
              icon: <Sparkles className="h-4 w-4 text-[#FCCD03]" />,
            }
          : {
              pill: 'bg-amber-500/20 border-amber-300/40 text-amber-100',
              label: 'Booking Reservation PDF',
              icon: <FileText className="h-4 w-4 text-[#FCCD03]" />,
            };

  const fallbackPreview: PdfPreviewData = state.preview ?? {
    title: state.title,
    subtitle: state.subtitle || 'Maliha Travels International (MTI)',
    badge: badgePalette.label.toUpperCase(),
    fields: [
      { label: 'Document File', value: state.fileName },
      { label: 'Status', value: state.preferPrint ? 'Ready to Print' : 'Ready to Download' },
    ],
  };

  const primaryDownloadHref = state.serverDownloadUrl || state.blobUrl || state.dataUri || '';
  const previewSrc = state.serverInlineUrl || state.blobUrl || '';
  const externalPrintHref = state.serverPrintUrl || state.serverInlineUrl || '';
  const canShareApi = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handlePrimaryPdfSave = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!primaryDownloadHref) {
      e.preventDefault();
      return;
    }
    setActionNotice(
      state.serverDownloadUrl
        ? 'PDF download opened! Check your Downloads folder or browser download bar.'
        : 'PDF download started! If nothing saved in this preview, tap "Save Image (PNG)" or "Open Print Page".',
    );
    // When server HTTP attachment URL exists, allow native <a target="_blank" download> navigation
    // so Android WebView / mobile Chrome exits iframe sandboxing cleanly.
    if (state.serverDownloadUrl) {
      return;
    }
    if (state.blobUrl) {
      e.preventDefault();
      triggerAnchorDownload(state.blobUrl, state.fileName);
      return;
    }
    if (state.dataUri) {
      e.preventDefault();
      triggerAnchorDownload(state.dataUri, state.fileName);
    }
  };

  const handleSavePngImage = async () => {
    if (exportingPng) return;
    setExportingPng(true);
    setActionNotice('');
    try {
      const rendered = await renderSlipPngFile(fallbackPreview, state.fileName);
      if (!rendered) {
        setPrintHint('Could not render PNG image slip on this device. Please use "Save PDF to Device" or "Open Print Page".');
        return;
      }
      setPngExport({ dataUrl: rendered.dataUrl, fileName: rendered.fileName });
      triggerAnchorDownload(rendered.dataUrl, rendered.fileName);
      setActionNotice(`Slip image (${rendered.fileName}) ready! You can also long-press the image below to save it.`);
    } finally {
      setExportingPng(false);
    }
  };

  const handleNativeShare = async () => {
    if (!canShareApi || sharingDoc) return;
    setSharingDoc(true);
    setActionNotice('');
    try {
      const navWithShare = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };
      if (state.blob && typeof File !== 'undefined') {
        const pdfFile = new File([state.blob], state.fileName, { type: 'application/pdf' });
        if (!navWithShare.canShare || navWithShare.canShare({ files: [pdfFile] })) {
          await navigator.share({
            files: [pdfFile],
            title: state.title,
            text: state.subtitle,
          });
          setActionNotice('Document shared / saved via system sheet!');
          return;
        }
      }
      const rendered = await renderSlipPngFile(fallbackPreview, state.fileName);
      if (rendered && typeof File !== 'undefined') {
        const pngFile = new File([rendered.blob], rendered.fileName, { type: 'image/png' });
        if (!navWithShare.canShare || navWithShare.canShare({ files: [pngFile] })) {
          await navigator.share({
            files: [pngFile],
            title: state.title,
            text: state.subtitle,
          });
          setActionNotice('Document image shared / saved via system sheet!');
          return;
        }
      }
      if (externalPrintHref && typeof window !== 'undefined') {
        await navigator.share({
          title: state.title,
          text: state.subtitle,
          url: `${window.location.origin}${externalPrintHref}`,
        });
        setActionNotice('Printable link shared!');
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
      setPrintHint('System share is unavailable in this embedded preview. Use "Save PDF to Device" or "Save Image (PNG)".');
    } finally {
      setSharingDoc(false);
    }
  };

  const handlePrintPdf = () => {
    setPrintHint('');
    const res = state.preview
      ? printPreviewHtml(state.preview)
      : printHtmlTargetElement(slipCardRef.current, state.title);
    if (res.likelyBlocked) {
      setPrintHint(
        externalPrintHref
          ? 'This embedded window blocked the native print popup. Tap "Open Print Page" below to print & save in a full browser tab.'
          : 'This embedded window blocked the native print popup. Please use "Save PDF to Device" or "Save Image (PNG)".',
      );
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[140] bg-slate-950/70 backdrop-blur-[3px] flex items-end sm:items-center justify-center p-2 sm:p-4 print:hidden"
      onClick={closePdfOverlay}
    >
      <div
        className="mti-modal-colorful w-full max-w-2xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl rounded-2xl border border-indigo-200 bg-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mti-colorful-top-ribbon shrink-0" aria-hidden="true" />

        {/* Colorful Header */}
        <div className="mti-drawer-header-colorful text-white px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${badgePalette.pill}`}
            >
              {badgePalette.icon}
              {badgePalette.label}
            </span>
            <h3 className="text-sm sm:text-base font-extrabold truncate mt-1">
              {state.title}
            </h3>
            {state.subtitle && (
              <p className="text-[11px] text-blue-100 truncate">{state.subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={closePdfOverlay}
            className="rounded-lg bg-white/15 hover:bg-white/25 p-1.5 text-white shrink-0 cursor-pointer"
            aria-label="Close document preview"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3.5 text-xs">
          {state.status === 'preparing' && (
            <div className="rounded-2xl border border-indigo-200 bg-gradient-to-br from-blue-50 via-indigo-50 to-teal-50 p-6 text-center space-y-3">
              <Loader2 className="h-8 w-8 text-[#00026E] animate-spin mx-auto" />
              <p className="text-sm font-extrabold text-[#00026E]">
                Preparing {state.fileName}...
              </p>
              <p className="text-xs text-slate-600">
                Rendering colorful vector layout and preparing your direct download &amp; print stream.
              </p>
            </div>
          )}

          {state.status === 'error' && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-center space-y-2">
              <AlertCircle className="h-7 w-7 text-rose-600 mx-auto" />
              <p className="text-sm font-extrabold text-rose-800">Document Generation Error</p>
              <p className="text-xs text-rose-700">{state.errorMessage || 'Please try again.'}</p>
            </div>
          )}

          {state.status === 'ready' && (
            <>
              {/* Status + View Mode Switcher */}
              <div className="rounded-xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-teal-50 to-cyan-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-extrabold text-emerald-900 truncate">
                      {actionNotice ||
                        (state.preferPrint
                          ? 'Printable Document & PDF Ready'
                          : 'Document Ready — Save PDF, Save PNG, or Print')}
                    </p>
                    <p className="text-[11px] font-mono text-emerald-800 truncate">{state.fileName}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {previewSrc && (
                    <div className="inline-flex rounded-lg border border-emerald-200 bg-white p-0.5 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => setViewMode('slip')}
                        className={`px-2 py-1 rounded-md cursor-pointer transition-colors ${
                          viewMode === 'slip'
                            ? 'bg-[#00026E] text-white'
                            : 'text-slate-600 hover:text-[#00026E]'
                        }`}
                      >
                        Visual Slip
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode('raw')}
                        className={`px-2 py-1 rounded-md cursor-pointer transition-colors ${
                          viewMode === 'raw'
                            ? 'bg-[#00026E] text-white'
                            : 'text-slate-600 hover:text-[#00026E]'
                        }`}
                      >
                        PDF Frame
                      </button>
                    </div>
                  )}
                  {externalPrintHref && (
                    <a
                      href={externalPrintHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg bg-white border border-indigo-200 hover:bg-indigo-50 px-2.5 py-1.5 text-[10px] font-extrabold text-[#00026E] inline-flex items-center gap-1 no-underline"
                    >
                      <ExternalLink className="h-3 w-3" /> Open Print Page
                    </a>
                  )}
                </div>
              </div>

              {printHint && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-amber-900">
                  <span>{printHint}</span>
                  {externalPrintHref && (
                    <a
                      href={externalPrintHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg bg-[#00026E] text-white px-2.5 py-1 text-[10px] font-extrabold inline-flex items-center gap-1 no-underline shrink-0"
                    >
                      <ExternalLink className="h-3 w-3" /> Open Full Print Tab
                    </a>
                  )}
                </div>
              )}

              {/* Visual Slip Preview (Always Visible & Crisp on Android/iOS/Desktop) */}
              {viewMode === 'slip' ? (
                <div
                  ref={slipCardRef}
                  data-mti-printable="true"
                  className="rounded-2xl border border-slate-200 overflow-hidden shadow-sm bg-white"
                >
                  <div className="h-1.5 bg-gradient-to-r from-[#00026E] via-sky-500 via-emerald-500 to-[#FCCD03]" />
                  <div className="bg-gradient-to-br from-[#00026E] via-blue-700 to-teal-600 text-white px-4 py-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <span className="inline-block rounded-full bg-[#FCCD03] text-[#00026E] px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider">
                        {fallbackPreview.badge}
                      </span>
                      <h4 className="text-sm sm:text-base font-extrabold mt-1.5 leading-snug">
                        {fallbackPreview.title}
                      </h4>
                      <p className="text-[11px] text-sky-100 mt-0.5">{fallbackPreview.subtitle}</p>
                    </div>
                    {fallbackPreview.amountValue && (
                      <div className="rounded-xl bg-white/15 border border-white/30 px-3.5 py-2 text-right shrink-0">
                        <p className="text-[9px] font-extrabold uppercase tracking-wider text-yellow-300">
                          {fallbackPreview.amountLabel || 'Amount'}
                        </p>
                        <p className="text-base sm:text-lg font-black text-white mt-0.5">
                          {fallbackPreview.amountValue}
                        </p>
                      </div>
                    )}
                  </div>

                  {fallbackPreview.hotelMeta && (
                    <div className="mti-hotel-voucher-stage p-3.5 sm:p-4 border-b border-teal-200/80 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <MTIVoucherNavyLogo compact showCaption={false} />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-extrabold text-[#00026E] truncate">
                                {fallbackPreview.hotelMeta.hotelName}
                              </span>
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-100 border border-amber-300/80 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-800">
                                {Array.from({ length: Math.max(1, Math.min(5, fallbackPreview.hotelMeta.starRating)) }).map((_, sIdx) => (
                                  <Star
                                    key={sIdx}
                                    className="mti-hotel-star-pop h-2.5 w-2.5 fill-amber-400 text-amber-500"
                                    style={{ animationDelay: `${sIdx * 120}ms` }}
                                  />
                                ))}
                              </span>
                            </div>
                            <p className="text-[11px] font-semibold text-slate-600 truncate mt-0.5">
                              {fallbackPreview.hotelMeta.city}
                              {fallbackPreview.hotelMeta.address ? ` · ${fallbackPreview.hotelMeta.address}` : ''}
                            </p>
                          </div>
                        </div>
                        <span className="rounded-lg bg-[#00026E] text-[#FCCD03] px-2.5 py-1 text-[10px] font-mono font-extrabold tracking-wide shrink-0 shadow-xs">
                          VOUCHER #{fallbackPreview.hotelMeta.voucherNo}
                        </span>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-slate-100/90 px-3 py-2 flex flex-wrap items-center gap-3">
                        <MTIRewardsSplitBadge />
                        <div className="min-w-0">
                          <p className="text-[11px] font-extrabold text-[#00026E]">MTI Club Limitless Rewards !</p>
                          <p className="text-[10px] text-slate-600">
                            Get Free Room Night with 4 Hotel Bookings | Earn Instant Travel Credit
                          </p>
                        </div>
                      </div>

                      <div className="mti-hotel-timeline-glow rounded-xl border border-indigo-200/80 bg-white/90 px-3.5 py-2.5 grid grid-cols-1 sm:grid-cols-3 items-center gap-2.5">
                        <div>
                          <p className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-700 flex items-center gap-1">
                            <Calendar className="h-3 w-3" /> Check-In
                          </p>
                          <p className="text-xs font-extrabold text-[#00026E] mt-0.5">
                            {fallbackPreview.hotelMeta.checkIn}
                          </p>
                          <p className="text-[10px] font-semibold text-slate-500">
                            From {fallbackPreview.hotelMeta.checkInTime}
                          </p>
                        </div>
                        <div className="flex items-center justify-center">
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#00026E] via-blue-700 to-teal-600 text-white px-3 py-1 text-[10px] font-extrabold shadow-xs">
                            <BedDouble className="h-3.5 w-3.5 text-[#FCCD03]" />
                            {fallbackPreview.hotelMeta.nights} Night{fallbackPreview.hotelMeta.nights > 1 ? 's' : ''} · {fallbackPreview.hotelMeta.rooms} Room{fallbackPreview.hotelMeta.rooms > 1 ? 's' : ''}
                          </span>
                        </div>
                        <div className="sm:text-right">
                          <p className="text-[9px] font-extrabold uppercase tracking-wider text-blue-700 flex items-center sm:justify-end gap-1">
                            <Calendar className="h-3 w-3" /> Check-Out
                          </p>
                          <p className="text-xs font-extrabold text-[#00026E] mt-0.5">
                            {fallbackPreview.hotelMeta.checkOut}
                          </p>
                          <p className="text-[10px] font-semibold text-slate-500">
                            Until {fallbackPreview.hotelMeta.checkOutTime}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-blue-50 border border-blue-200 px-2 py-1 font-bold text-[#00026E]">
                            <BedDouble className="h-3 w-3 text-blue-600" />
                            {fallbackPreview.hotelMeta.roomCategory}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-1 font-bold text-emerald-800">
                            <Utensils className="h-3 w-3 text-emerald-600" />
                            {fallbackPreview.hotelMeta.mealPlan}
                          </span>
                        </div>
                        {fallbackPreview.hotelMeta.couponCode && (
                          <span className="mti-hotel-coupon-shimmer inline-flex items-center gap-1 rounded-lg border border-red-400 bg-amber-50 px-2.5 py-1 font-extrabold text-amber-900">
                            <Ticket className="h-3 w-3 text-red-600" />
                            10% Next Hotel Code: <span className="font-mono text-[#00026E]">{fallbackPreview.hotelMeta.couponCode}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 bg-slate-50/70">
                    {fallbackPreview.fields.map((field, idx) => (
                      <div
                        key={`${field.label}-${idx}`}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2"
                      >
                        <p className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                          {field.label}
                        </p>
                        <p className="text-xs font-bold text-[#00026E] mt-0.5 break-words">
                          {field.value}
                        </p>
                      </div>
                    ))}
                  </div>

                  {fallbackPreview.footerNote && (
                    <div className="px-4 py-2.5 bg-emerald-50 border-t border-emerald-200 text-[11px] font-bold text-emerald-800">
                      {fallbackPreview.footerNote}
                    </div>
                  )}
                </div>
              ) : previewSrc ? (
                <div className="space-y-1.5">
                  <iframe
                    src={previewSrc}
                    title={state.title}
                    className="w-full h-[42dvh] sm:h-[46dvh] rounded-xl border border-slate-200 bg-slate-100"
                  />
                  <p className="text-[10px] text-slate-500 text-center">
                    If this embedded PDF frame appears blank on mobile, switch back to <strong>Visual Slip</strong> or tap <strong>Save PDF to Device</strong> below.
                  </p>
                </div>
              ) : null}

              {/* PNG Image Export Result Card (Guaranteed mobile long-press / save backup) */}
              {pngExport && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold text-[#00026E]">
                      PNG Image Ready — tap Save or long-press image on phone
                    </span>
                    <a
                      href={pngExport.dataUrl}
                      download={pngExport.fileName}
                      className="mti-btn-colorful rounded-lg bg-gradient-to-r from-[#00026E] via-blue-700 to-indigo-700 text-white px-2.5 py-1 text-[10px] font-extrabold inline-flex items-center gap-1 no-underline shadow-2xs"
                    >
                      <Download className="h-3 w-3" /> Download PNG
                    </a>
                  </div>
                  <img
                    src={pngExport.dataUrl}
                    alt={state.title}
                    className="w-full max-h-64 object-contain rounded-lg border border-indigo-200 bg-white"
                  />
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        {state.status === 'ready' && (
          <div className="border-t border-slate-100 bg-slate-50/95 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-end gap-2 shrink-0">
            {primaryDownloadHref && (
              <a
                href={primaryDownloadHref}
                target={state.serverDownloadUrl ? '_blank' : undefined}
                rel="noopener noreferrer"
                download={state.fileName}
                onClick={handlePrimaryPdfSave}
                className="mti-btn-colorful mti-cta-sheen rounded-xl bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 hover:brightness-110 text-white px-4 py-2.5 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm no-underline cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> Save PDF to Device
              </a>
            )}
            {canShareApi && (
              <button
                type="button"
                onClick={handleNativeShare}
                disabled={sharingDoc}
                className="mti-option-card rounded-xl border border-teal-300 bg-white hover:bg-teal-50 text-teal-800 px-3.5 py-2.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Share2 className="h-3.5 w-3.5" /> {sharingDoc ? 'Sharing...' : 'Share / Files'}
              </button>
            )}
            <button
              type="button"
              onClick={handleSavePngImage}
              disabled={exportingPng}
              className="mti-option-card rounded-xl border border-indigo-200 bg-white hover:bg-blue-50 text-[#00026E] px-3.5 py-2.5 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <ImageIcon className="h-3.5 w-3.5" /> {exportingPng ? 'Rendering...' : 'Save Image (PNG)'}
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="mti-option-card rounded-xl border border-[#00026E] bg-white hover:bg-indigo-50 text-[#00026E] px-3.5 py-2.5 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" /> Print Document
            </button>
            {externalPrintHref && (
              <a
                href={externalPrintHref}
                target="_blank"
                rel="noopener noreferrer"
                className="mti-option-card rounded-xl border border-sky-300 bg-sky-50 hover:bg-sky-100 text-sky-900 px-3.5 py-2.5 text-xs font-extrabold inline-flex items-center gap-1.5 no-underline cursor-pointer"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open Print Tab
              </a>
            )}
            <button
              type="button"
              onClick={closePdfOverlay}
              className="rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 px-3.5 py-2.5 text-xs font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
