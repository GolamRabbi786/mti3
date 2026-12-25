import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  FileText,
  Globe2,
  ShieldCheck,
} from 'lucide-react';
import { resolveAirlineOfficialLinks } from '../lib/airlineLinks.ts';
import {
  formatCombinedPassengerTickets,
  getCustomerTicketDisplay,
  resolvePassengerTicketNumber,
} from '../lib/businessLogic.ts';
import type { Booking } from '../lib/types.ts';
import { AirlineLogo } from './AirlineLogo.tsx';

interface AirlineVerificationPanelProps {
  booking: Booking;
  /** When true (Admin/Manager/Staff portals), always reveal raw PNR & ticket values */
  forceShowUnmasked?: boolean;
  compact?: boolean;
  onDownloadPdf?: (withPrice: boolean) => void;
}

export function AirlineVerificationPanel({
  booking,
  forceShowUnmasked = false,
  compact = false,
  onDownloadPdf,
}: AirlineVerificationPanelProps) {
  const [copiedKey, setCopiedKey] = useState<string>('');

  const ticketDisplay = getCustomerTicketDisplay(booking);
  const canRevealCodes = forceShowUnmasked || ticketDisplay.isReady;
  const visibleAirlinePnr = forceShowUnmasked
    ? booking.airlinePnr || booking.reservationPnr || ''
    : ticketDisplay.isReady
      ? booking.airlinePnr || ticketDisplay.reservationPnr
      : '';
  const combinedPaxTickets = formatCombinedPassengerTickets(booking.passengers, booking.ticketNumber || '', 400);
  const visibleTicketNumber = forceShowUnmasked
    ? combinedPaxTickets
    : ticketDisplay.isReady
      ? combinedPaxTickets || ticketDisplay.ticketNumber
      : '';

  const links = resolveAirlineOfficialLinks({
    title: booking.title,
    subtitle: booking.subtitle,
    provider: booking.provider,
    itineraryMeta: booking.itineraryMeta,
    airlineManageUrl: booking.airlineManageUrl,
    airlineTicketUrl: booking.airlineTicketUrl,
    reservationPnr: booking.reservationPnr,
    airlinePnr: canRevealCodes ? visibleAirlinePnr : undefined,
    ticketNumber: canRevealCodes ? visibleTicketNumber : undefined,
  });

  const isConfirmed =
    booking.status === 'confirmed' ||
    booking.status === 'checked_in' ||
    booking.status === 'completed' ||
    ticketDisplay.isReady;

  if (booking.bookingType !== 'flight' && !isConfirmed && !booking.airlinePnr && !booking.ticketNumber) {
    return null;
  }

  const copyText = (key: string, text: string) => {
    if (!text) return;
    void navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  return (
    <div
      className={`mti-panel-enter rounded-2xl border border-[#00026E]/15 bg-gradient-to-br from-[#F5F7FA] via-white to-blue-50/60 ${
        compact ? 'p-3.5 space-y-3' : 'p-4 sm:p-5 space-y-3.5'
      } shadow-xs`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <AirlineLogo code={links.airlineCode} name={links.airlineName} size="sm" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#00026E]">
                {links.airlineName}
              </span>
              <span className="rounded bg-[#00026E] px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-[#FCCD03]">
                {links.airlineCode}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
              <ShieldCheck className="h-3 w-3 text-emerald-600 shrink-0" />
              Official Carrier PNR Verification &amp; Ticket Receipt Portal
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10px] font-extrabold uppercase ${
            canRevealCodes && (visibleAirlinePnr || visibleTicketNumber)
              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
              : isConfirmed
                ? 'bg-blue-100 text-[#00026E] border border-blue-200'
                : 'bg-amber-100 text-amber-800 border border-amber-200'
          }`}
        >
          <Globe2 className="h-3 w-3" />
          {canRevealCodes && (visibleAirlinePnr || visibleTicketNumber)
            ? 'Official Carrier Ready'
            : isConfirmed
              ? 'Confirmed · Carrier Linked'
              : 'Awaiting Desk PNR'}
        </span>
      </div>

      {/* Copyable Airline PNR & Official Ticket Number Chips */}
      {canRevealCodes && (visibleAirlinePnr || visibleTicketNumber) ? (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl bg-white border border-slate-200 px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">Airline PNR Code</span>
                <strong className="font-mono text-sm font-extrabold text-[#00026E] tracking-wider truncate block">
                  {visibleAirlinePnr || 'Assigned'}
                </strong>
              </div>
              {visibleAirlinePnr && (
                <button
                  type="button"
                  onClick={() => copyText('pnr', visibleAirlinePnr)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#F5F7FA] hover:bg-blue-50 border border-slate-200 px-2.5 py-1 text-[10px] font-extrabold text-[#00026E] cursor-pointer shrink-0"
                >
                  {copiedKey === 'pnr' ? (
                    <span className="mti-check-pop inline-flex items-center gap-1 text-emerald-700">
                      <Check className="h-3 w-3" /> Copied
                    </span>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy PNR
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="rounded-xl bg-white border border-slate-200 px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="text-[10px] font-bold uppercase text-slate-400 block">
                  {booking.passengers && booking.passengers.length > 1 ? 'Official E-Tickets #' : 'Official E-Ticket #'}
                </span>
                <strong className="font-mono text-sm font-extrabold text-emerald-700 truncate block">
                  {visibleTicketNumber || 'Issued at Desk'}
                </strong>
              </div>
              {visibleTicketNumber && (
                <button
                  type="button"
                  onClick={() => copyText('ticket', visibleTicketNumber)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#F5F7FA] hover:bg-emerald-50 border border-slate-200 px-2.5 py-1 text-[10px] font-extrabold text-[#00026E] cursor-pointer shrink-0"
                >
                  {copiedKey === 'ticket' ? (
                    <span className="mti-check-pop inline-flex items-center gap-1 text-emerald-700">
                      <Check className="h-3 w-3" /> Copied
                    </span>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" /> Copy TKT
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {booking.passengers && booking.passengers.length > 1 && (
            <div className="rounded-xl bg-white border border-emerald-200/80 p-2.5 space-y-1.5">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#00026E]">
                Individual Passenger Tickets Under Shared PNR ({booking.passengers.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {booking.passengers.map((p, idx) => {
                  const paxTkt = resolvePassengerTicketNumber(booking, idx, { forceShowUnmasked, fallback: '' });
                  const paxName = [p.title, p.firstName, p.lastName].filter(Boolean).join(' ').trim();
                  const key = `pax_tkt_${idx}`;
                  return (
                    <div
                      key={key}
                      className="rounded-lg border border-slate-200 bg-slate-50/75 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="min-w-0">
                        <span className="block font-bold text-[#00026E] truncate">
                          {idx + 1}. {paxName || `Traveler ${idx + 1}`}{' '}
                          <span className="text-[9px] text-slate-500 font-semibold">({p.paxType})</span>
                        </span>
                        <span className="font-mono font-extrabold text-emerald-700 block truncate">
                          {paxTkt || 'Pending issuance'}
                        </span>
                      </div>
                      {paxTkt && (
                        <button
                          type="button"
                          onClick={() => copyText(key, paxTkt)}
                          aria-label={`Copy ticket for ${paxName || `Traveler ${idx + 1}`}`}
                          className="inline-flex items-center gap-1 rounded bg-white hover:bg-emerald-50 border border-slate-200 px-2 py-0.5 text-[10px] font-bold text-[#00026E] cursor-pointer shrink-0"
                        >
                          {copiedKey === key ? (
                            <span className="inline-flex items-center gap-0.5 text-emerald-700">
                              <Check className="h-2.5 w-2.5" /> Copied
                            </span>
                          ) : (
                            <>
                              <Copy className="h-2.5 w-2.5" /> Copy
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl bg-amber-50/80 border border-amber-200 px-3 py-2 text-[11px] text-amber-900">
          Once MTI Ticketing Desk completes GDS issuance, your Airline PNR &amp; 13-digit E-Ticket number will appear here to paste into {links.airlineName}&apos;s official check portal.
        </div>
      )}

      {/* Official Airline Action Links */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <a
          href={links.manageBookingUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mti-cta-sheen mti-card-interactive rounded-xl bg-[#00026E] hover:bg-[#0B1D8F] text-white px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-xs"
        >
          <div className="min-w-0 text-left">
            <span className="block text-[11px] font-extrabold text-[#FCCD03]">
              Check PNR on {links.airlineName}
            </span>
            <span className="block text-[10px] text-blue-200 truncate">
              {links.isCustomManageUrl ? 'Verified booking check link' : 'Official Manage Booking Portal'}
            </span>
          </div>
          <ExternalLink className="h-4 w-4 text-[#FCCD03] shrink-0" />
        </a>

        <a
          href={links.ticketReceiptUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mti-card-interactive rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-xs"
        >
          <div className="min-w-0 text-left">
            <span className="block text-[11px] font-extrabold">
              Official Airline E-Ticket / PDF
            </span>
            <span className="block text-[10px] text-emerald-100 truncate">
              {links.isCustomTicketUrl ? 'Direct carrier ticket PDF link' : `Retrieve ${links.airlineCode} receipt & itinerary`}
            </span>
          </div>
          <FileCheck2 className="h-4 w-4 shrink-0" />
        </a>
      </div>

      {onDownloadPdf && canRevealCodes && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onDownloadPdf(true)}
            className="rounded-lg bg-[#FCCD03] hover:bg-[#eec100] px-3 py-1.5 text-[11px] font-extrabold text-[#00026E] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" /> MTI E-Ticket PDF (With Price)
          </button>
          <button
            type="button"
            onClick={() => onDownloadPdf(false)}
            className="rounded-lg border border-[#00026E] bg-white hover:bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-[#00026E] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" /> MTI E-Ticket PDF (Without Price)
          </button>
        </div>
      )}

      <p className="text-[10px] text-slate-500 leading-relaxed">{links.portalNote}</p>
    </div>
  );
}
