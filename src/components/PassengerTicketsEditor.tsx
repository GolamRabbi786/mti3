import React from 'react';
import { AlertTriangle, Sparkles, Ticket, UserCheck } from 'lucide-react';
import {
  buildNormalizedPassengerTicketRows,
  formatCombinedPassengerTickets,
  generateSequentialPassengerTickets,
  incrementTicketNumber,
} from '../lib/businessLogic.ts';
import type { BookingPassenger } from '../lib/types.ts';

interface PassengerTicketsEditorProps {
  passengers?: BookingPassenger[];
  travelersCount: number;
  customerName?: string;
  sharedTicketNumber?: string;
  airlineHint?: string;
  compact?: boolean;
  allowEditNames?: boolean;
  onChange: (nextPassengers: BookingPassenger[], combinedTicketNumber: string) => void;
}

const TITLES: ReadonlyArray<BookingPassenger['title']> = ['MR.', 'MS.', 'MRS.', 'MSTR.', 'MISS'];
const PAX_TYPES: ReadonlyArray<BookingPassenger['paxType']> = ['ADULT', 'CHILD', 'INFANT'];

export function PassengerTicketsEditor({
  passengers,
  travelersCount,
  customerName,
  sharedTicketNumber = '',
  airlineHint = '',
  compact = false,
  allowEditNames = false,
  onChange,
}: PassengerTicketsEditorProps) {
  const targetCount = Math.max(1, Math.min(20, Number(travelersCount) || 1), passengers?.length || 0);
  const rows: BookingPassenger[] = React.useMemo(() => {
    const existing = Array.isArray(passengers) ? passengers : [];
    if (existing.length >= targetCount) {
      return existing.slice(0, 20);
    }
    const base = buildNormalizedPassengerTicketRows({
      travelersCount: targetCount,
      passengers: existing,
      customerName,
      ticketNumber: existing.length === 0 ? sharedTicketNumber : '',
    });
    return base.map((row, idx) => existing[idx] ?? row);
  }, [passengers, targetCount, customerName, sharedTicketNumber]);

  const nonEmptyTickets = rows.map((r) => (r.ticketNumber || '').trim().toUpperCase()).filter(Boolean);
  const seenCounts = new Map<string, number>();
  for (const t of nonEmptyTickets) {
    seenCounts.set(t, (seenCounts.get(t) ?? 0) + 1);
  }
  const hasDuplicates = Array.from(seenCounts.values()).some((c) => c > 1);
  const assignedCount = nonEmptyTickets.length;

  const emit = (nextRows: BookingPassenger[]) => {
    const combined = formatCombinedPassengerTickets(nextRows, sharedTicketNumber, 400);
    onChange(nextRows, combined);
  };

  const handleTicketChange = (idx: number, rawVal: string) => {
    const val = rawVal.toUpperCase();
    const nextRows = rows.map((r, i) => (i === idx ? { ...r, ticketNumber: val } : r));
    emit(nextRows);
  };

  const handlePaxFieldChange = <K extends keyof BookingPassenger>(
    idx: number,
    key: K,
    val: BookingPassenger[K],
  ) => {
    const nextRows = rows.map((r, i) => (i === idx ? { ...r, [key]: val } : r));
    emit(nextRows);
  };

  const handleSequentialFill = () => {
    const seed = rows[0]?.ticketNumber?.trim() || sharedTicketNumber.split(',')[0]?.trim() || '';
    const generated = generateSequentialPassengerTickets(rows.length, {
      seedTicket: seed,
      airlineHint,
    });
    const nextRows = rows.map((r, idx) => ({
      ...r,
      ticketNumber: generated[idx] || r.ticketNumber || '',
    }));
    emit(nextRows);
  };

  const previewPlaceholderBase = rows[0]?.ticketNumber?.trim() || '176-2489103452';

  return (
    <div
      className={`rounded-xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50/55 via-white to-blue-50/40 ${
        compact ? 'p-3 space-y-2.5' : 'p-3.5 space-y-3'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="h-7 w-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-2xs">
            <Ticket className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold text-[#00026E] flex items-center gap-1.5 flex-wrap">
              <span>Per-Passenger E-Ticket Assignment (Shared PNR)</span>
              <span className="font-mono text-[10px] font-bold text-emerald-700 bg-emerald-100/80 px-1.5 py-0.5 rounded">
                {assignedCount}/{rows.length} Assigned
              </span>
            </p>
            <p className="text-[10px] text-slate-500">
              All {rows.length} traveler{rows.length > 1 ? 's' : ''} share the same GDS/Airline PNR with an individual E-Ticket # per person.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSequentialFill}
          className="mti-option-card inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1.5 text-[10px] font-extrabold text-emerald-800 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Sparkles className="h-3 w-3 text-emerald-700" />
          <span>{rows.length > 1 ? 'Auto-Fill Sequential (+1)' : 'Auto-Fill E-Ticket #'}</span>
        </button>
      </div>

      {hasDuplicates && (
        <div
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900 flex items-center gap-2"
        >
          <AlertTriangle className="h-3.5 w-3.5 text-amber-700 shrink-0" />
          <span>
            Duplicate E-Ticket numbers detected. Each passenger on a shared PNR should have a unique E-Ticket number.
          </span>
        </div>
      )}

      <div className="space-y-2 max-h-[280px] overflow-y-auto pr-0.5">
        {rows.map((p, idx) => {
          const valClean = (p.ticketNumber || '').trim().toUpperCase();
          const isDup = Boolean(valClean && (seenCounts.get(valClean) ?? 0) > 1);
          const displayName = [p.title, p.firstName, p.lastName].filter(Boolean).join(' ').trim();
          return (
            <div
              key={`pax_tkt_${idx}`}
              className={`rounded-xl border ${
                isDup ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200 bg-white'
              } px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5`}
            >
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-[#00026E] text-[10px] font-extrabold text-[#FCCD03] shrink-0">
                    {idx + 1}
                  </span>
                  {allowEditNames ? (
                    <div className="flex flex-wrap items-center gap-1.5 flex-1">
                      <select
                        aria-label={`Passenger ${idx + 1} title`}
                        value={p.title}
                        onChange={(e) => handlePaxFieldChange(idx, 'title', e.target.value as BookingPassenger['title'])}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-[11px] font-bold text-[#00026E]"
                      >
                        {TITLES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        aria-label={`Passenger ${idx + 1} first name`}
                        value={p.firstName}
                        onChange={(e) => handlePaxFieldChange(idx, 'firstName', e.target.value)}
                        placeholder="First Name"
                        className="min-w-[88px] flex-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-bold text-slate-900"
                      />
                      <input
                        type="text"
                        aria-label={`Passenger ${idx + 1} last name`}
                        value={p.lastName}
                        onChange={(e) => handlePaxFieldChange(idx, 'lastName', e.target.value)}
                        placeholder="Last Name"
                        className="min-w-[88px] flex-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-bold text-slate-900"
                      />
                      <select
                        aria-label={`Passenger ${idx + 1} type`}
                        value={p.paxType}
                        onChange={(e) => handlePaxFieldChange(idx, 'paxType', e.target.value as BookingPassenger['paxType'])}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1 text-[10px] font-extrabold text-slate-700"
                      >
                        {PAX_TYPES.map((pt) => (
                          <option key={pt} value={pt}>
                            {pt}
                          </option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <>
                      <span className="font-extrabold text-xs text-[#00026E] uppercase truncate">
                        {displayName || `TRAVELER ${idx + 1}`}
                      </span>
                      <span className="rounded bg-blue-50 border border-blue-200 px-1.5 py-0.5 text-[10px] font-extrabold text-blue-800">
                        {p.paxType || 'ADULT'}
                      </span>
                    </>
                  )}
                </div>
                {!allowEditNames && (p.passportNumber || p.dob) && (
                  <p className="text-[10px] text-slate-500 font-mono flex items-center gap-2 pl-6">
                    <UserCheck className="h-3 w-3 text-slate-400 shrink-0" />
                    {p.passportNumber ? `Passport: ${p.passportNumber}` : ''}
                    {p.passportNumber && p.dob ? ' · ' : ''}
                    {p.dob ? `DOB: ${p.dob}` : ''}
                  </p>
                )}
              </div>

              <div className="sm:w-56 shrink-0">
                <label className="sr-only" htmlFor={`pax-ticket-input-${idx}`}>
                  Passenger {idx + 1} E-Ticket Number
                </label>
                <input
                  id={`pax-ticket-input-${idx}`}
                  type="text"
                  aria-label={`Passenger ${idx + 1} E-Ticket Number`}
                  value={p.ticketNumber || ''}
                  onChange={(e) => handleTicketChange(idx, e.target.value)}
                  placeholder={incrementTicketNumber(previewPlaceholderBase, idx)}
                  className="mti-field-box mti-input-colorful w-full rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs font-extrabold text-emerald-700 tabular-nums"
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
