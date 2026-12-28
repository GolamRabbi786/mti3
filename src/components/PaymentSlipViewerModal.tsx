import React, { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Receipt,
  ShieldCheck,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { PdfCanvasFrame } from './PdfCanvasFrame.tsx';

export interface PaymentSlipModalData {
  title: string;
  subtitle?: string;
  referenceCode?: string;
  paymentMethod?: string;
  paymentTrxId?: string;
  slipDataUrl?: string;
  slipName?: string;
  amountLabel?: string;
  verificationStatus?: 'none' | 'processing' | 'confirmed' | 'rejected' | 'pending' | 'completed';
  submittedBy?: string;
  submittedAt?: string;
  verifiedByEmail?: string;
  verifiedAt?: string;
  verificationNote?: string;
}

interface PaymentSlipViewerModalProps {
  slip: PaymentSlipModalData | null;
  onClose: () => void;
  onConfirm?: () => Promise<void> | void;
  onReject?: () => Promise<void> | void;
  confirmLabel?: string;
  rejectLabel?: string;
  actionLoading?: boolean;
}

export const PaymentSlipViewerModal: React.FC<PaymentSlipViewerModalProps> = ({
  slip,
  onClose,
  onConfirm,
  onReject,
  confirmLabel = 'Confirm & Approve',
  rejectLabel = 'Reject Proof',
  actionLoading = false,
}) => {
  const [zoomed, setZoomed] = useState(false);
  const [copiedTrx, setCopiedTrx] = useState(false);

  if (!slip) return null;

  const isPdf = Boolean(slip.slipDataUrl?.startsWith('data:application/pdf'));
  const statusUpper = (slip.verificationStatus || 'processing').toUpperCase();
  const statusPill =
    statusUpper === 'CONFIRMED' || statusUpper === 'COMPLETED'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : statusUpper === 'REJECTED'
        ? 'bg-rose-50 text-rose-700 border-rose-200'
        : 'bg-amber-50 text-amber-800 border-amber-200';

  const handleCopyTrx = async () => {
    if (!slip.paymentTrxId) return;
    try {
      await navigator.clipboard.writeText(slip.paymentTrxId);
      setCopiedTrx(true);
      setTimeout(() => setCopiedTrx(false), 1800);
    } catch {
      // Clipboard blocked in restricted browser contexts
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Payment Transaction Slip Inspector"
    >
      <div className="w-full max-w-3xl bg-white rounded-3xl shadow-2xl border border-indigo-100 overflow-hidden animate-in fade-in zoom-in-95 duration-200 flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 px-5 py-4 text-white flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <Receipt className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-extrabold truncate">{slip.title}</h3>
              {slip.subtitle && (
                <p className="text-xs text-indigo-100 truncate">{slip.subtitle}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close slip viewer"
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 flex items-center justify-center text-white transition-all cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Metadata strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Reference</p>
              <p className="text-xs font-extrabold text-slate-800 mt-0.5 break-all">
                {slip.referenceCode || '—'}
              </p>
            </div>
            <div className="rounded-2xl bg-indigo-50/70 border border-indigo-100 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-500">Transaction TrxID</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <p className="text-xs font-mono font-extrabold text-indigo-900 break-all">
                  {slip.paymentTrxId || 'Not provided'}
                </p>
                {slip.paymentTrxId && (
                  <button
                    type="button"
                    onClick={handleCopyTrx}
                    title="Copy TrxID"
                    className="p-1 rounded-lg bg-white border border-indigo-200 text-indigo-600 hover:bg-indigo-600 hover:text-white transition-colors cursor-pointer shrink-0"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                )}
              </div>
              {copiedTrx && <p className="text-[10px] font-bold text-emerald-600 mt-0.5">Copied!</p>}
            </div>
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Gateway & Amount</p>
              <p className="text-xs font-bold text-slate-800 mt-0.5">{slip.amountLabel || '—'}</p>
              {slip.paymentMethod && (
                <p className="text-[11px] text-slate-500 truncate">{slip.paymentMethod}</p>
              )}
            </div>
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Verification Status</p>
              <span className={`inline-flex items-center gap-1 mt-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${statusPill}`}>
                <ShieldCheck className="w-3 h-3" />
                {statusUpper === 'PROCESSING' ? 'PROCESSING REVIEW' : statusUpper}
              </span>
            </div>
          </div>

          {/* Slip Preview Box */}
          <div className="rounded-2xl border-2 border-dashed border-indigo-200 bg-gradient-to-br from-slate-50 to-indigo-50/40 p-3">
            <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <FileText className="w-4 h-4 text-indigo-600" />
                <span>{slip.slipName || (isPdf ? 'Transaction Slip (PDF)' : 'Transaction Slip Proof')}</span>
              </div>
              <div className="flex items-center gap-2">
                {!isPdf && slip.slipDataUrl && (
                  <button
                    type="button"
                    onClick={() => setZoomed((z) => !z)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                  >
                    {zoomed ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
                    {zoomed ? 'Fit' : 'Zoom'}
                  </button>
                )}
                {slip.slipDataUrl && (
                  <a
                    href={slip.slipDataUrl}
                    download={slip.slipName || `mti-slip-${slip.paymentTrxId || 'proof'}.${isPdf ? 'pdf' : 'jpg'}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download Slip
                  </a>
                )}
              </div>
            </div>

            {!slip.slipDataUrl ? (
              <div className="py-12 text-center text-sm text-slate-500">
                No image/PDF transaction slip file was attached to this entry. Verify using the TrxID above.
              </div>
            ) : isPdf ? (
              <div className="space-y-3">
                <PdfCanvasFrame
                  src={slip.slipDataUrl}
                  title={slip.slipName || 'Payment Transaction Slip PDF'}
                  fallbackHref={slip.slipDataUrl}
                />
                <div className="flex justify-end">
                  <a
                    href={slip.slipDataUrl}
                    download={slip.slipName || 'payment-slip.pdf'}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 hover:underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Download PDF copy
                  </a>
                </div>
              </div>
            ) : (
              <div className={`w-full overflow-auto rounded-xl bg-slate-900/5 border border-slate-200 p-2 flex justify-center ${zoomed ? 'max-h-[460px]' : 'max-h-[380px]'}`}>
                <img
                  src={slip.slipDataUrl}
                  alt={slip.slipName || 'Payment Transaction Slip'}
                  className={`rounded-lg shadow-sm object-contain transition-transform duration-200 ${zoomed ? 'scale-125 origin-top' : 'max-h-[360px] w-auto'}`}
                />
              </div>
            )}
          </div>

          {/* Audit details */}
          {(slip.submittedBy || slip.verifiedByEmail || slip.verificationNote) && (
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-600 space-y-1">
              {slip.submittedBy && (
                <p>
                  <span className="font-bold text-slate-700">Submitted by:</span> {slip.submittedBy}
                  {slip.submittedAt ? ` · ${new Date(slip.submittedAt).toLocaleString()}` : ''}
                </p>
              )}
              {slip.verifiedByEmail && (
                <p>
                  <span className="font-bold text-slate-700">Reviewed by Desk:</span> {slip.verifiedByEmail}
                  {slip.verifiedAt ? ` · ${new Date(slip.verifiedAt).toLocaleString()}` : ''}
                </p>
              )}
              {slip.verificationNote && (
                <p>
                  <span className="font-bold text-slate-700">Desk Note:</span> {slip.verificationNote}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 flex-wrap shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Close
          </button>
          {(onConfirm || onReject) && (
            <div className="flex items-center gap-2.5 flex-wrap">
              {onReject && (
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={onReject}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-rose-500 to-red-600 text-white text-xs font-extrabold shadow-sm hover:brightness-110 disabled:opacity-50 cursor-pointer"
                >
                  <XCircle className="w-4 h-4" />
                  {rejectLabel}
                </button>
              )}
              {onConfirm && (
                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={onConfirm}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-500 to-cyan-600 text-white text-xs font-extrabold shadow-md hover:brightness-110 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {confirmLabel}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
