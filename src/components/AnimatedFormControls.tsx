import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import {
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Globe,
  LayoutGrid,
  Search,
  Sparkles,
  Table2,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { CountryFlag } from './AirlineLogo.tsx';

// ---------------------------------------------------------------------------
// Shared Floating Portal Layer (prevents sibling/card overlap & clipping)
// ---------------------------------------------------------------------------
export interface FloatingPopoverProps {
  anchorRef: React.RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  align?: 'left' | 'right';
  minWidth?: number;
  maxWidth?: number;
  estimatedHeight?: number;
  overflow?: 'auto' | 'hidden';
  showPrismRibbon?: boolean;
  repositionKey?: unknown;
  className?: string;
  children: React.ReactNode;
}

export function FloatingPopover({
  anchorRef,
  open,
  onClose,
  align = 'left',
  minWidth = 240,
  maxWidth = 340,
  estimatedHeight = 320,
  overflow = 'auto',
  showPrismRibbon = true,
  repositionKey,
  className = '',
  children,
}: FloatingPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{
    left: number;
    width: number;
    top?: number;
    bottom?: number;
    maxHeight: number;
    ready: boolean;
  }>({ left: 0, width: minWidth, top: 0, maxHeight: 420, ready: false });

  const updatePosition = useCallback(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const rect = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gutter = 10;

    const targetWidth = Math.min(
      vw - gutter * 2,
      Math.max(rect.width, minWidth, Math.min(maxWidth, Math.max(rect.width, minWidth))),
    );

    const spaceBelow = vh - rect.bottom - gutter;
    const spaceAbove = rect.top - gutter;
    const openUpward = spaceBelow < Math.min(estimatedHeight, 300) && spaceAbove > spaceBelow;

    let left = align === 'right' ? rect.right - targetWidth : rect.left;
    left = Math.max(gutter, Math.min(left, vw - targetWidth - gutter));

    if (openUpward) {
      setCoords({
        left,
        width: targetWidth,
        bottom: vh - rect.top + 6,
        maxHeight: Math.max(220, Math.min(500, spaceAbove - 6)),
        ready: true,
      });
    } else {
      setCoords({
        left,
        width: targetWidth,
        top: rect.bottom + 6,
        maxHeight: Math.max(220, Math.min(520, spaceBelow - 6)),
        ready: true,
      });
    }
  }, [anchorRef, align, minWidth, maxWidth, estimatedHeight]);

  useLayoutEffect(() => {
    if (!open) {
      setCoords((prev) => ({ ...prev, ready: false }));
      return;
    }
    updatePosition();
  }, [open, updatePosition, repositionKey]);

  useEffect(() => {
    if (!open) return;
    const handlePointer = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        anchorRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      onClose();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleReposition = () => updatePosition();

    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);

    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
  }, [open, anchorRef, onClose, updatePosition]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={popoverRef}
      style={{
        position: 'fixed',
        left: `${coords.left}px`,
        width: `${coords.width}px`,
        top: coords.top !== undefined ? `${coords.top}px` : undefined,
        bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
        maxHeight: `${coords.maxHeight}px`,
        zIndex: 9999,
        visibility: coords.ready ? 'visible' : 'hidden',
      }}
      className={`mti-popover-colorful rounded-2xl ${
        overflow === 'hidden' ? 'overflow-hidden flex flex-col' : 'overflow-y-auto mti-popup-scroll'
      } text-slate-900 ${className}`}
    >
      {showPrismRibbon && (
        <div
          className={`mti-popup-ribbon shrink-0 ${overflow === 'hidden' ? '' : 'sticky top-0 z-20'}`}
          aria-hidden="true"
        />
      )}
      {children}
    </div>,
    document.body,
  );
}

// ---------------------------------------------------------------------------
// 1. Animated Select Option Box
// ---------------------------------------------------------------------------
export interface AnimatedSelectOption {
  value: string;
  label: string;
  description?: string;
  badge?: string;
  icon?: React.ReactNode;
  disabled?: boolean;
  disabledReason?: string;
}

const OPTION_ICON_PALETTES = [
  'bg-gradient-to-br from-blue-100 to-indigo-100 text-indigo-700 border border-indigo-200/70',
  'bg-gradient-to-br from-cyan-100 to-sky-100 text-cyan-800 border border-cyan-200/70',
  'bg-gradient-to-br from-emerald-100 to-teal-100 text-emerald-800 border border-emerald-200/70',
  'bg-gradient-to-br from-amber-100 to-orange-100 text-amber-800 border border-amber-200/70',
  'bg-gradient-to-br from-fuchsia-100 to-pink-100 text-fuchsia-800 border border-pink-200/70',
  'bg-gradient-to-br from-violet-100 to-purple-100 text-violet-800 border border-violet-200/70',
];

const ACCENT_SELECTED_GRADIENTS: Record<'prism' | 'indigo' | 'emerald' | 'rose' | 'amber', string> = {
  prism: 'bg-gradient-to-r from-[#00026E] via-indigo-700 to-fuchsia-600',
  indigo: 'bg-gradient-to-r from-[#00026E] via-blue-700 to-indigo-600',
  emerald: 'bg-gradient-to-r from-emerald-700 via-teal-600 to-cyan-600',
  rose: 'bg-gradient-to-r from-rose-600 via-pink-600 to-fuchsia-600',
  amber: 'bg-gradient-to-r from-amber-600 via-orange-600 to-rose-600',
};

interface AnimatedSelectFieldProps {
  value: string;
  onChange: (value: string) => void;
  options: AnimatedSelectOption[];
  placeholder?: string;
  title?: string;
  ariaLabel?: string;
  leadingIcon?: React.ReactNode;
  align?: 'left' | 'right';
  size?: 'sm' | 'md';
  accent?: 'prism' | 'indigo' | 'emerald' | 'rose' | 'amber';
  searchable?: boolean;
  showDescriptionInTrigger?: boolean;
  hideBadgeInTrigger?: boolean;
  className?: string;
  dropdownMinWidth?: number;
}

export function AnimatedSelectField({
  value,
  onChange,
  options,
  placeholder = 'Select option',
  title,
  ariaLabel,
  leadingIcon,
  align = 'left',
  size = 'md',
  accent = 'prism',
  searchable,
  showDescriptionInTrigger = true,
  hideBadgeInTrigger = false,
  className = '',
  dropdownMinWidth = 250,
}: AnimatedSelectFieldProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [filterText, setFilterText] = useState('');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const showSearch = searchable ?? options.length >= 9;

  const selected = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value],
  );

  const visibleOptions = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.description || '').toLowerCase().includes(q) ||
        (opt.badge || '').toLowerCase().includes(q) ||
        opt.value.toLowerCase().includes(q),
    );
  }, [options, filterText]);

  useEffect(() => {
    if (!open) {
      setFilterText('');
      return;
    }
    if (showSearch) {
      const t = window.setTimeout(() => searchRef.current?.focus(), 40);
      return () => window.clearTimeout(t);
    }
  }, [open, showSearch]);

  const handleOpenToggle = () => {
    if (!open) {
      const idx = options.findIndex((opt) => opt.value === value && !opt.disabled);
      const firstEnabled = options.findIndex((opt) => !opt.disabled);
      setActiveIndex(idx >= 0 ? idx : Math.max(0, firstEnabled));
    }
    setOpen((prev) => !prev);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) {
        setOpen(true);
        setActiveIndex(Math.max(0, visibleOptions.findIndex((opt) => opt.value === value)));
      } else {
        let next = activeIndex + 1;
        while (next < visibleOptions.length && visibleOptions[next]?.disabled) next += 1;
        if (next < visibleOptions.length) setActiveIndex(next);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (open) {
        let prevIdx = activeIndex - 1;
        while (prevIdx >= 0 && visibleOptions[prevIdx]?.disabled) prevIdx -= 1;
        if (prevIdx >= 0) setActiveIndex(prevIdx);
      }
    } else if (e.key === 'Enter' && open && visibleOptions[activeIndex] && !visibleOptions[activeIndex].disabled) {
      e.preventDefault();
      onChange(visibleOptions[activeIndex].value);
      setOpen(false);
    }
  };

  const paddingClass = size === 'sm' ? 'px-3 py-1.5 min-h-[38px]' : 'px-3.5 py-2.5 min-h-[46px]';
  const headerTitle = title || ariaLabel || placeholder || 'Choose Option';
  const selectedGradClass = ACCENT_SELECTED_GRADIENTS[accent];

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-expanded={open}
        data-open={open ? 'true' : 'false'}
        onClick={handleOpenToggle}
        onKeyDown={handleKeyDown}
        className={`mti-field-box mti-input-colorful w-full rounded-xl ${paddingClass} flex items-center justify-between gap-2 text-left cursor-pointer`}
      >
        <span className="flex items-center gap-2 min-w-0">
          {(selected?.icon || leadingIcon) && (
            <span className="shrink-0 inline-flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600/15 via-indigo-500/15 to-amber-400/20 text-[#00026E]">
              {selected?.icon || leadingIcon}
            </span>
          )}
          <span className="min-w-0">
            <span
              className={`block truncate ${
                size === 'sm' ? 'text-xs font-extrabold' : 'text-sm font-bold'
              } ${selected ? 'text-[#00026E]' : 'text-slate-400'}`}
            >
              {selected ? selected.label : placeholder}
            </span>
            {showDescriptionInTrigger && selected?.description && size === 'md' && (
              <span className="block truncate text-[10px] text-slate-500">{selected.description}</span>
            )}
          </span>
        </span>

        <span className="flex items-center gap-1.5 shrink-0">
          {!hideBadgeInTrigger && selected?.badge && (
            <span className="rounded bg-[#FCCD03]/35 px-1.5 py-0.5 text-[10px] font-extrabold text-[#00026E] whitespace-nowrap">
              {selected.badge}
            </span>
          )}
          <ChevronDown
            className={`h-3.5 w-3.5 text-slate-500 transition-transform duration-200 ${open ? 'rotate-180 text-[#00026E]' : ''}`}
          />
        </span>
      </button>

      <FloatingPopover
        anchorRef={triggerRef}
        open={open}
        onClose={() => setOpen(false)}
        align={align}
        minWidth={dropdownMinWidth}
        maxWidth={340}
        estimatedHeight={showSearch ? 340 : 290}
        overflow="hidden"
        repositionKey={`${filterText}_${visibleOptions.length}`}
      >
        <div className="mti-popup-header px-3 py-2 flex items-center justify-between gap-2 shrink-0">
          <span className="relative z-10 inline-flex items-center gap-1.5 min-w-0">
            <span className="h-5 w-5 rounded-md bg-gradient-to-br from-[#00026E] via-indigo-600 to-fuchsia-600 text-[#FCCD03] flex items-center justify-center shrink-0 shadow-2xs">
              <Sparkles className="h-3 w-3" />
            </span>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#00026E] truncate">
              {headerTitle}
            </span>
          </span>
          <span className="relative z-10 rounded-md bg-white/90 border border-indigo-200/80 px-1.5 py-0.5 text-[10px] font-extrabold text-indigo-700 tabular-nums shrink-0">
            {visibleOptions.length} {visibleOptions.length === 1 ? 'Option' : 'Options'}
          </span>
        </div>

        {showSearch && (
          <div className="px-2 pt-2 pb-1 bg-white/65 border-b border-indigo-100/80 shrink-0">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-indigo-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchRef}
                type="text"
                value={filterText}
                onChange={(e) => {
                  setFilterText(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={handleKeyDown}
                placeholder="Search options..."
                className="mti-field-box mti-input-colorful w-full rounded-xl pl-8 pr-7 py-1.5 text-xs font-semibold text-[#00026E] placeholder:text-slate-400"
              />
              {filterText && (
                <button
                  type="button"
                  aria-label="Clear option search"
                  onClick={() => setFilterText('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-rose-600 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        <div className="mti-popup-scroll overflow-y-auto flex-1 p-1.5 space-y-1">
          {visibleOptions.length === 0 ? (
            <div className="py-5 px-3 text-center text-xs font-semibold text-slate-500">
              No matching options found.
            </div>
          ) : (
            visibleOptions.map((opt, idx) => {
              const isSelected = opt.value === value;
              const isDisabled = Boolean(opt.disabled);
              const isHighlighted = !isDisabled && idx === activeIndex;
              const desc = isDisabled ? (opt.disabledReason || opt.description) : opt.description;
              const iconPalette = OPTION_ICON_PALETTES[idx % OPTION_ICON_PALETTES.length];
              return (
                <button
                  key={`${opt.value}_${idx}`}
                  type="button"
                  disabled={isDisabled}
                  title={isDisabled ? opt.disabledReason : undefined}
                  onMouseEnter={() => {
                    if (!isDisabled) setActiveIndex(idx);
                  }}
                  onClick={() => {
                    if (isDisabled) return;
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  style={{ animationDelay: `${Math.min(idx, 10) * 20}ms` }}
                  className={`mti-option-enter mti-popup-option w-full rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 text-left ${
                    isDisabled
                      ? 'opacity-55 cursor-not-allowed bg-slate-50 text-slate-400'
                      : isSelected
                        ? `mti-popup-option-selected ${selectedGradClass} text-white cursor-pointer`
                        : isHighlighted
                          ? 'bg-gradient-to-r from-indigo-50 via-sky-50 to-fuchsia-50 text-[#00026E] ring-1 ring-indigo-200/90 cursor-pointer'
                          : 'bg-white/60 text-slate-700 hover:bg-gradient-to-r hover:from-indigo-50/90 hover:via-cyan-50/80 hover:to-amber-50/80 cursor-pointer'
                  }`}
                >
                  <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                    {opt.icon && (
                      <span
                        className={`shrink-0 inline-flex h-7 w-7 items-center justify-center rounded-lg overflow-hidden ${
                          isSelected
                            ? 'bg-white/20 text-[#FCCD03] ring-1 ring-white/35'
                            : iconPalette
                        }`}
                      >
                        {opt.icon}
                      </span>
                    )}
                    <span className="min-w-0">
                      <span className="block text-xs font-extrabold truncate">{opt.label}</span>
                      {desc && (
                        <span className={`block text-[10px] truncate ${isSelected ? 'text-blue-100' : 'text-slate-500'}`}>
                          {desc}
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="relative z-10 flex items-center gap-1.5 shrink-0">
                    {(opt.badge || isDisabled) && (
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-extrabold ${
                          isDisabled
                            ? 'bg-slate-200 text-slate-500'
                            : isSelected
                              ? 'bg-[#FCCD03] text-[#00026E] shadow-2xs'
                              : 'bg-indigo-50 text-indigo-700 border border-indigo-200/70'
                        }`}
                      >
                        {isDisabled ? 'Locked' : opt.badge}
                      </span>
                    )}
                    {isSelected && (
                      <span className="mti-check-pop h-5 w-5 rounded-full bg-[#FCCD03] text-[#00026E] inline-flex items-center justify-center shadow-xs">
                        <Check className="h-3 w-3 stroke-[3]" />
                      </span>
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </FloatingPopover>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Animated Calendar Date Field (DOB, Passport Expiry, Travel Date)
// ---------------------------------------------------------------------------
const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAY_SHORT = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function toIsoLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIsoSafe(iso: string | undefined): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const parsed = new Date(y, m - 1, d);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function computeAgeLabel(iso: string): string | null {
  const d = parseIsoSafe(iso);
  if (!d) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const mDiff = now.getMonth() - d.getMonth();
  if (mDiff < 0 || (mDiff === 0 && now.getDate() < d.getDate())) {
    age -= 1;
  }
  if (age < 0) return null;
  if (age === 0) {
    const months = Math.max(0, (now.getFullYear() - d.getFullYear()) * 12 + now.getMonth() - d.getMonth());
    return `${months} mo`;
  }
  return `${age} yrs`;
}

function computeExpiryHint(iso: string, refDate?: string): { text: string; tone: 'emerald' | 'amber' | 'rose' } | null {
  const exp = parseIsoSafe(iso);
  if (!exp) return null;
  const base = parseIsoSafe(refDate) || new Date();
  const diffDays = Math.round((exp.getTime() - base.getTime()) / 86400000);
  if (diffDays <= 0) return { text: 'Expired', tone: 'rose' };
  if (diffDays < 180) {
    const months = Math.max(1, Math.floor(diffDays / 30));
    return { text: `${months}m left`, tone: 'amber' };
  }
  const years = Math.floor(diffDays / 365);
  const remMonths = Math.floor((diffDays % 365) / 30);
  return {
    text: years > 0 ? `Valid ${years}y${remMonths > 0 ? ` ${remMonths}m` : ''}` : `Valid ${remMonths}m`,
    tone: 'emerald',
  };
}

interface FieldDatePickerProps {
  value: string;
  onChange: (iso: string) => void;
  variant?: 'dob' | 'expiry' | 'travel';
  placeholder?: string;
  required?: boolean;
  minDate?: string;
  maxDate?: string;
  referenceDate?: string;
  ariaLabel?: string;
  align?: 'left' | 'right';
  className?: string;
}

export function FieldDatePicker({
  value,
  onChange,
  variant = 'dob',
  placeholder,
  required = false,
  minDate,
  maxDate,
  referenceDate,
  ariaLabel,
  align = 'left',
  className = '',
}: FieldDatePickerProps) {
  const today = useMemo(() => new Date(), []);
  const todayIso = useMemo(() => toIsoLocal(today), [today]);

  const effectiveMin = minDate ?? (variant === 'dob' ? '1920-01-01' : variant === 'travel' ? todayIso : '2020-01-01');
  const effectiveMax =
    maxDate ??
    (variant === 'dob'
      ? todayIso
      : `${today.getFullYear() + 15}-12-31`);

  const minYear = Number(effectiveMin.slice(0, 4)) || 1920;
  const maxYear = Number(effectiveMax.slice(0, 4)) || today.getFullYear() + 15;

  const [open, setOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'days' | 'months' | 'years'>('days');
  const [viewYear, setViewYear] = useState<number>(() => {
    const d = parseIsoSafe(value);
    if (d) return d.getFullYear();
    return variant === 'dob' ? 1995 : variant === 'expiry' ? today.getFullYear() + 4 : today.getFullYear();
  });
  const [viewMonth, setViewMonth] = useState<number>(() => {
    const d = parseIsoSafe(value);
    return d ? d.getMonth() : today.getMonth();
  });

  const triggerRef = useRef<HTMLButtonElement>(null);

  const openCalendar = () => {
    if (!open) {
      const existing = parseIsoSafe(value);
      if (existing) {
        setViewYear(existing.getFullYear());
        setViewMonth(existing.getMonth());
      } else if (variant === 'dob') {
        setViewYear(1995);
        setViewMonth(0);
      } else if (variant === 'expiry') {
        setViewYear(today.getFullYear() + 4);
        setViewMonth(today.getMonth());
      } else {
        setViewYear(today.getFullYear());
        setViewMonth(today.getMonth());
      }
      setViewMode('days');
    }
    setOpen((prev) => !prev);
  };

  const monthCells = useMemo(() => {
    const firstDow = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: Array<{ iso: string; day: number } | null> = [];
    for (let i = 0; i < firstDow; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ iso: toIsoLocal(new Date(viewYear, viewMonth, d)), day: d });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const yearList = useMemo(() => {
    const years: number[] = [];
    if (variant === 'dob') {
      for (let y = maxYear; y >= minYear; y--) years.push(y);
    } else {
      for (let y = minYear; y <= maxYear; y++) years.push(y);
    }
    return years;
  }, [minYear, maxYear, variant]);

  const selectedParsed = parseIsoSafe(value);
  const formattedDisplay = selectedParsed
    ? selectedParsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
    : '';

  const statusBadge = useMemo(() => {
    if (!value) return null;
    if (variant === 'dob') {
      const age = computeAgeLabel(value);
      return age ? { text: age, cls: 'bg-[#00026E]/8 text-[#00026E]' } : null;
    }
    if (variant === 'expiry') {
      const hint = computeExpiryHint(value, referenceDate);
      if (!hint) return null;
      const cls =
        hint.tone === 'rose'
          ? 'bg-rose-100 text-rose-700'
          : hint.tone === 'amber'
            ? 'bg-amber-100 text-amber-800'
            : 'bg-emerald-100 text-emerald-700';
      return { text: hint.text, cls };
    }
    if (selectedParsed) {
      return {
        text: selectedParsed.toLocaleDateString('en-US', { weekday: 'short' }),
        cls: 'bg-[#00026E]/8 text-[#00026E]',
      };
    }
    return null;
  }, [value, variant, referenceDate, selectedParsed]);

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    const ny = next.getFullYear();
    if (ny < minYear || ny > maxYear) return;
    setViewYear(ny);
    setViewMonth(next.getMonth());
  };

  const applyQuickOffsetYears = (yearsAhead: number) => {
    const base = parseIsoSafe(referenceDate) || today;
    const target = new Date(base.getFullYear() + yearsAhead, base.getMonth(), Math.min(28, base.getDate()));
    const iso = toIsoLocal(target);
    onChange(iso);
    setViewYear(target.getFullYear());
    setViewMonth(target.getMonth());
    setOpen(false);
  };

  const resolvedPlaceholder =
    placeholder ||
    (variant === 'dob'
      ? 'Select date of birth'
      : variant === 'expiry'
        ? 'Select expiry date'
        : 'Select date');

  return (
    <div className={`relative ${className}`}>
      {required && (
        <input
          type="text"
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => {}}
          className="sr-only"
        />
      )}

      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel || resolvedPlaceholder}
        aria-expanded={open}
        data-open={open ? 'true' : 'false'}
        onClick={openCalendar}
        className="mti-field-box mti-input-colorful w-full min-h-[46px] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          <span
            className={`shrink-0 inline-flex h-6 w-6 items-center justify-center rounded-lg transition-colors ${
              value
                ? 'bg-gradient-to-br from-[#00026E] to-indigo-700 text-[#FCCD03]'
                : 'bg-gradient-to-br from-blue-100 to-amber-100 text-[#00026E]'
            }`}
          >
            <CalendarIcon className="h-3.5 w-3.5" />
          </span>
          <span
            className={`whitespace-nowrap text-sm tabular-nums ${
              value ? 'font-bold text-[#00026E]' : 'font-medium text-slate-400'
            }`}
          >
            {formattedDisplay || resolvedPlaceholder}
          </span>
        </span>

        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 ${
            open ? 'rotate-180 text-[#00026E]' : ''
          }`}
        />
      </button>

      {statusBadge && (
        <div className="mt-1 flex items-center justify-end">
          <span
            className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold tabular-nums whitespace-nowrap ${statusBadge.cls}`}
          >
            {statusBadge.text}
          </span>
        </div>
      )}

      <FloatingPopover
        anchorRef={triggerRef}
        open={open}
        onClose={() => setOpen(false)}
        align={align}
        minWidth={308}
        maxWidth={324}
        estimatedHeight={360}
      >
        {/* Colorful Animated Header with interactive Month & Year Switchers */}
        <div className="mti-drawer-header-colorful text-white px-3.5 py-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#FCCD03] flex items-center gap-1">
              <Sparkles className="h-3 w-3" />
              {variant === 'dob'
                ? 'Date of Birth'
                : variant === 'expiry'
                  ? 'Passport Expiry'
                  : 'Select Date'}
            </p>
            <div className="flex items-center gap-1.5 mt-1">
              <button
                type="button"
                onClick={() => setViewMode((m) => (m === 'months' ? 'days' : 'months'))}
                className={`rounded-lg px-2 py-0.5 text-xs font-extrabold transition-colors cursor-pointer ${
                  viewMode === 'months' ? 'bg-[#FCCD03] text-[#00026E]' : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
              >
                {MONTH_SHORT[viewMonth]}
              </button>
              <button
                type="button"
                onClick={() => setViewMode((m) => (m === 'years' ? 'days' : 'years'))}
                className={`rounded-lg px-2 py-0.5 text-xs font-extrabold tabular-nums transition-colors cursor-pointer ${
                  viewMode === 'years' ? 'bg-[#FCCD03] text-[#00026E]' : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
              >
                {viewYear} ▾
              </button>
            </div>
          </div>

          {viewMode === 'days' && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => shiftMonth(-1)}
                className="h-7 w-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => shiftMonth(1)}
                className="h-7 w-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Contextual Quick Presets */}
        <div className="px-3 py-2 bg-gradient-to-r from-blue-50/90 via-indigo-50/75 to-amber-50/85 border-b border-blue-200/70 flex items-center gap-1 flex-wrap">
          {variant === 'dob' &&
            [
              { label: '1970s', year: 1975 },
              { label: '1980s', year: 1985 },
              { label: '1990s', year: 1995 },
              { label: '2000s', year: 2002 },
              { label: 'Child', year: Math.max(minYear, today.getFullYear() - 8) },
            ].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setViewYear(preset.year);
                  setViewMode('months');
                }}
                className="mti-option-card rounded-md bg-white border border-blue-200 hover:border-blue-500 px-2 py-0.5 text-[10px] font-bold text-[#00026E] cursor-pointer"
              >
                {preset.label}
              </button>
            ))}

          {variant === 'expiry' &&
            [1, 2, 5, 10].map((yrs) => (
              <button
                key={yrs}
                type="button"
                onClick={() => applyQuickOffsetYears(yrs)}
                className="mti-option-card rounded-md bg-white border border-blue-200 hover:border-blue-500 px-2 py-0.5 text-[10px] font-bold text-[#00026E] cursor-pointer"
              >
                +{yrs}Y
              </button>
            ))}

          {variant === 'travel' &&
            [
              { label: 'Today', days: 0 },
              { label: '+3 Days', days: 3 },
              { label: '+1 Week', days: 7 },
              { label: '+1 Month', days: 30 },
            ].map((preset) => {
              const target = new Date(today.getFullYear(), today.getMonth(), today.getDate() + preset.days);
              const iso = toIsoLocal(target);
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    onChange(iso);
                    setOpen(false);
                  }}
                  className={`mti-option-card rounded-md border px-2 py-0.5 text-[10px] font-bold cursor-pointer ${
                    value === iso
                      ? 'bg-gradient-to-r from-[#00026E] to-indigo-700 text-white border-[#00026E]'
                      : 'bg-white border-blue-200 text-[#00026E] hover:border-blue-500'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}

          {value && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setOpen(false);
              }}
              className="ml-auto inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold text-slate-500 hover:text-rose-600 cursor-pointer"
            >
              <X className="h-3 w-3" /> Clear
            </button>
          )}
        </div>

        {/* Calendar Body: Years Grid / Months Grid / Days Grid */}
        <div className="p-3">
          {viewMode === 'years' && (
            <div key="years" className="mti-calendar-swap max-h-56 overflow-y-auto grid grid-cols-4 gap-1.5 pr-0.5">
              {yearList.map((yr) => {
                const active = yr === viewYear;
                return (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => {
                      setViewYear(yr);
                      setViewMode('months');
                    }}
                    className={`mti-option-card py-2 rounded-lg text-xs font-extrabold tabular-nums cursor-pointer transition-colors ${
                      active
                        ? 'bg-gradient-to-r from-[#00026E] to-indigo-700 text-[#FCCD03] shadow-xs'
                        : 'bg-blue-50/70 text-slate-700 hover:bg-blue-100 hover:text-[#00026E]'
                    }`}
                  >
                    {yr}
                  </button>
                );
              })}
            </div>
          )}

          {viewMode === 'months' && (
            <div key="months" className="mti-calendar-swap grid grid-cols-3 gap-2 py-1">
              {MONTH_NAMES.map((mName, mIdx) => {
                const active = mIdx === viewMonth;
                const monthIsoStart = `${viewYear}-${String(mIdx + 1).padStart(2, '0')}-01`;
                const monthIsoEnd = `${viewYear}-${String(mIdx + 1).padStart(2, '0')}-31`;
                const disabled = monthIsoEnd < effectiveMin || monthIsoStart > effectiveMax;
                return (
                  <button
                    key={mName}
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setViewMonth(mIdx);
                      setViewMode('days');
                    }}
                    className={`mti-option-card py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                      disabled
                        ? 'text-slate-300 cursor-not-allowed'
                        : active
                          ? 'bg-gradient-to-r from-[#00026E] to-indigo-700 text-[#FCCD03] font-extrabold shadow-xs'
                          : 'bg-blue-50/70 text-slate-700 hover:bg-blue-100 hover:text-[#00026E]'
                    }`}
                  >
                    {MONTH_SHORT[mIdx]}
                  </button>
                );
              })}
            </div>
          )}

          {viewMode === 'days' && (
            <div key={`${viewYear}-${viewMonth}`} className="mti-calendar-swap">
              <div className="grid grid-cols-7 gap-1 mb-1">
                {WEEKDAY_SHORT.map((w) => (
                  <div key={w} className="text-center text-[10px] font-extrabold uppercase text-indigo-500 py-1">
                    {w}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {monthCells.map((cell, idx) => {
                  if (!cell) return <div key={`empty_${idx}`} className="h-8" />;
                  const disabled = cell.iso < effectiveMin || cell.iso > effectiveMax;
                  const isSelected = cell.iso === value;
                  const isToday = cell.iso === todayIso;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      disabled={disabled}
                      onClick={() => {
                        onChange(cell.iso);
                        setOpen(false);
                      }}
                      className={`h-8 rounded-lg text-xs font-bold tabular-nums transition-all flex items-center justify-center relative ${
                        disabled
                          ? 'text-slate-300 cursor-not-allowed'
                          : isSelected
                            ? 'bg-gradient-to-br from-[#00026E] via-blue-700 to-indigo-700 text-[#FCCD03] font-extrabold shadow-sm ring-2 ring-[#FCCD03] cursor-pointer'
                            : 'text-slate-700 hover:bg-blue-100/75 hover:text-[#00026E] cursor-pointer'
                      }`}
                    >
                      {cell.day}
                      {isToday && !isSelected && (
                        <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-amber-500" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </FloatingPopover>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Animated Gender Popup Selector
// ---------------------------------------------------------------------------
const GENDER_OPTIONS: ReadonlyArray<{
  value: string;
  label: string;
  description: string;
  badge: string;
}> = [
  { value: 'Male', label: 'Male', description: 'Passenger gender listed as Male', badge: 'M' },
  { value: 'Female', label: 'Female', description: 'Passenger gender listed as Female', badge: 'F' },
  { value: 'Other', label: 'Other', description: 'Non-binary or unspecified', badge: 'X' },
];

interface AnimatedGenderSelectorProps {
  value: string;
  onChange: (value: string) => void;
  align?: 'left' | 'right';
  ariaLabel?: string;
  className?: string;
}

export function AnimatedGenderSelector({
  value,
  onChange,
  align = 'left',
  ariaLabel = 'Gender',
  className = '',
}: AnimatedGenderSelectorProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const selected = useMemo(
    () =>
      GENDER_OPTIONS.find(
        (opt) => opt.value.toLowerCase() === (value || 'Male').toLowerCase(),
      ) ?? GENDER_OPTIONS[0],
    [value],
  );

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        data-open={open ? 'true' : 'false'}
        onClick={() => setOpen((prev) => !prev)}
        className="mti-field-box mti-input-colorful w-full min-h-[46px] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          <span className="shrink-0 inline-flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br from-[#00026E] to-indigo-700 text-[#FCCD03] text-[10px] font-extrabold">
            {selected.badge}
          </span>
          <span className="whitespace-nowrap text-sm font-bold text-[#00026E]">
            {selected.label}
          </span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 ${
            open ? 'rotate-180 text-[#00026E]' : ''
          }`}
        />
      </button>

      <FloatingPopover
        anchorRef={triggerRef}
        open={open}
        onClose={() => setOpen(false)}
        align={align}
        minWidth={240}
        maxWidth={300}
        estimatedHeight={225}
      >
        <div className="mti-drawer-header-colorful text-white px-3.5 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <UserCheck className="h-3.5 w-3.5 text-[#FCCD03]" />
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#FCCD03]">
              Select Gender
            </span>
          </div>
          <span className="text-[10px] font-semibold text-blue-100">{selected.label}</span>
        </div>

        <div role="listbox" aria-label={ariaLabel} className="p-2 space-y-1">
          {GENDER_OPTIONS.map((opt, idx) => {
            const active = selected.value === opt.value;
            return (
              <motion.button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                data-selected={active ? 'true' : 'false'}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.14, delay: idx * 0.03 }}
                whileTap={{ scale: 0.985 }}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={`mti-option-card w-full rounded-xl px-3 py-2.5 text-left flex items-center justify-between gap-2.5 transition-colors cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#00026E] via-blue-700 to-indigo-700 text-white shadow-xs'
                    : 'hover:bg-gradient-to-r hover:from-blue-50/90 hover:to-amber-50/70 text-slate-800'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 text-xs font-extrabold ${
                      active ? 'bg-[#FCCD03] text-[#00026E]' : 'bg-blue-100/80 text-[#00026E]'
                    }`}
                  >
                    {opt.badge}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-extrabold whitespace-nowrap">
                      {opt.label}
                    </span>
                    <span
                      className={`block text-[10px] ${
                        active ? 'text-blue-100' : 'text-slate-500'
                      }`}
                    >
                      {opt.description}
                    </span>
                  </span>
                </span>
                {active && (
                  <span className="mti-check-pop h-5 w-5 rounded-full bg-[#FCCD03]/20 text-[#FCCD03] flex items-center justify-center shrink-0">
                    <Check className="h-3.5 w-3.5" />
                  </span>
                )}
              </motion.button>
            );
          })}
        </div>
      </FloatingPopover>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Animated Title Selector Chips
// ---------------------------------------------------------------------------
interface AnimatedTitleSelectorProps<T extends string> {
  value: T;
  options: ReadonlyArray<T>;
  onChange: (value: T) => void;
  className?: string;
}

export function AnimatedTitleSelector<T extends string>({
  value,
  options,
  onChange,
  className = '',
}: AnimatedTitleSelectorProps<T>) {
  return (
    <div role="radiogroup" aria-label="Passenger Title" className={`flex flex-wrap items-center gap-1.5 ${className}`}>
      {options.map((t) => {
        const active = value === t;
        return (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={active}
            data-selected={active ? 'true' : 'false'}
            onClick={() => onChange(t)}
            className={`mti-option-card inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-extrabold cursor-pointer ${
              active
                ? 'bg-gradient-to-r from-[#00026E] via-blue-700 to-indigo-700 text-white border-[#00026E] shadow-xs'
                : 'bg-white border-blue-200/80 text-slate-600 hover:text-[#00026E] hover:bg-blue-50/70'
            }`}
          >
            {active ? (
              <Check className="mti-check-pop h-3 w-3 text-[#FCCD03]" />
            ) : (
              <User className="h-3 w-3 text-slate-400" />
            )}
            <span>{t}</span>
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. Animated Country / Nationality Combobox with CountryFlag
// ---------------------------------------------------------------------------
const TRAVEL_COUNTRIES: ReadonlyArray<{ name: string; code: string }> = [
  { name: 'Bangladesh', code: 'BD' },
  { name: 'United Arab Emirates', code: 'AE' },
  { name: 'Saudi Arabia', code: 'SA' },
  { name: 'Qatar', code: 'QA' },
  { name: 'Oman', code: 'OM' },
  { name: 'Kuwait', code: 'KW' },
  { name: 'Bahrain', code: 'BH' },
  { name: 'Singapore', code: 'SG' },
  { name: 'Malaysia', code: 'MY' },
  { name: 'Thailand', code: 'TH' },
  { name: 'India', code: 'IN' },
  { name: 'Nepal', code: 'NP' },
  { name: 'Sri Lanka', code: 'LK' },
  { name: 'Maldives', code: 'MV' },
  { name: 'Indonesia', code: 'ID' },
  { name: 'Vietnam', code: 'VN' },
  { name: 'United Kingdom', code: 'GB' },
  { name: 'United States', code: 'US' },
  { name: 'Canada', code: 'CA' },
  { name: 'Australia', code: 'AU' },
  { name: 'New Zealand', code: 'NZ' },
  { name: 'Turkey', code: 'TR' },
  { name: 'Egypt', code: 'EG' },
  { name: 'France', code: 'FR' },
  { name: 'Germany', code: 'DE' },
  { name: 'Italy', code: 'IT' },
  { name: 'Spain', code: 'ES' },
  { name: 'Switzerland', code: 'CH' },
  { name: 'Netherlands', code: 'NL' },
  { name: 'Japan', code: 'JP' },
  { name: 'South Korea', code: 'KR' },
  { name: 'China', code: 'CN' },
  { name: 'Hong Kong', code: 'HK' },
  { name: 'Pakistan', code: 'PK' },
  { name: 'Philippines', code: 'PH' },
  { name: 'Jordan', code: 'JO' },
  { name: 'Morocco', code: 'MA' },
  { name: 'South Africa', code: 'ZA' },
  { name: 'Brazil', code: 'BR' },
];

export function resolveCountryIso(countryName: string): string {
  const clean = countryName.trim().toLowerCase();
  if (!clean) return '';
  const match = TRAVEL_COUNTRIES.find(
    (c) => c.name.toLowerCase() === clean || c.code.toLowerCase() === clean,
  );
  return match?.code || '';
}

interface AnimatedCountryFieldProps {
  value: string;
  onChange: (countryName: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  align?: 'left' | 'right';
  className?: string;
}

export function AnimatedCountryField({
  value,
  onChange,
  placeholder = 'Select country',
  ariaLabel,
  align = 'left',
  className = '',
}: AnimatedCountryFieldProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 25);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return TRAVEL_COUNTRIES;
    return TRAVEL_COUNTRIES.filter(
      (c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q),
    );
  }, [query]);

  const currentIso = resolveCountryIso(value);

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel || placeholder}
        aria-expanded={open}
        data-open={open ? 'true' : 'false'}
        onClick={() => setOpen((prev) => !prev)}
        className="mti-field-box mti-input-colorful w-full min-h-[46px] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-left cursor-pointer"
      >
        <span className="flex items-center gap-2 min-w-0">
          {currentIso ? (
            <CountryFlag countryCode={currentIso} countryName={value} size="sm" />
          ) : (
            <span className="shrink-0 inline-flex h-6 w-6 items-center justify-center rounded-lg bg-blue-100/80 text-[#00026E]">
              <Globe className="h-3.5 w-3.5" />
            </span>
          )}
          <span className={`truncate text-sm ${value ? 'font-bold text-[#00026E]' : 'font-medium text-slate-400'}`}>
            {value || placeholder}
          </span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 ${open ? 'rotate-180 text-[#00026E]' : ''}`}
        />
      </button>

      <FloatingPopover
        anchorRef={triggerRef}
        open={open}
        onClose={() => setOpen(false)}
        align={align}
        minWidth={268}
        maxWidth={300}
        estimatedHeight={280}
      >
        <div className="p-2.5 bg-gradient-to-r from-blue-50/95 via-indigo-50/85 to-amber-50/85 border-b border-blue-200/70 sticky top-0 z-10">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-blue-600 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && query.trim()) {
                  e.preventDefault();
                  if (filtered.length > 0) {
                    onChange(filtered[0].name);
                  } else {
                    onChange(query.trim());
                  }
                  setOpen(false);
                }
              }}
              placeholder="Search country or code..."
              className="mti-field-box mti-input-colorful w-full rounded-xl pl-8 pr-3 py-1.5 text-xs font-medium text-slate-900"
            />
          </div>
        </div>

        <div className="max-h-56 overflow-y-auto p-1.5 space-y-0.5">
          {filtered.map((country, idx) => {
            const selected = value.trim().toLowerCase() === country.name.toLowerCase();
            return (
              <button
                key={country.code}
                type="button"
                onClick={() => {
                  onChange(country.name);
                  setOpen(false);
                }}
                style={{ animationDelay: `${Math.min(idx, 10) * 14}ms` }}
                className={`mti-option-enter mti-option-card w-full rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                  selected
                    ? 'bg-gradient-to-r from-[#00026E] via-blue-700 to-indigo-700 text-white'
                    : 'text-slate-700 hover:bg-gradient-to-r hover:from-blue-50/90 hover:to-amber-50/70 hover:text-[#00026E]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <CountryFlag countryCode={country.code} countryName={country.name} size="sm" />
                  <span className="text-xs font-bold truncate">{country.name}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  <span className={`font-mono text-[10px] font-bold ${selected ? 'text-[#FCCD03]' : 'text-slate-400'}`}>
                    {country.code}
                  </span>
                  {selected && <Check className="mti-check-pop h-3.5 w-3.5 text-[#FCCD03]" />}
                </span>
              </button>
            );
          })}

          {query.trim() && filtered.length === 0 && (
            <button
              type="button"
              onClick={() => {
                onChange(query.trim());
                setOpen(false);
              }}
              className="w-full rounded-xl px-3 py-2.5 flex items-center gap-2 text-left text-xs font-bold text-[#00026E] bg-blue-50 hover:bg-blue-100 cursor-pointer"
            >
              <UserCheck className="h-3.5 w-3.5 shrink-0" />
              <span>Use &ldquo;{query.trim()}&rdquo;</span>
            </button>
          )}
        </div>
      </FloatingPopover>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. Animated Table / Grid View Mode Segmented Switch (Table First)
// ---------------------------------------------------------------------------
export type PortalViewMode = 'table' | 'grid';

interface ViewModeToggleProps {
  value: PortalViewMode;
  onChange: (mode: PortalViewMode) => void;
  layoutId: string;
  tableLabel?: string;
  gridLabel?: string;
  className?: string;
}

export function ViewModeToggle({
  value,
  onChange,
  layoutId,
  tableLabel = 'Table',
  gridLabel = 'Grid',
  className = '',
}: ViewModeToggleProps) {
  const options: ReadonlyArray<{ mode: PortalViewMode; label: string; Icon: React.ComponentType<{ className?: string }> }> = [
    { mode: 'table', label: tableLabel, Icon: Table2 },
    { mode: 'grid', label: gridLabel, Icon: LayoutGrid },
  ];

  return (
    <div
      role="group"
      aria-label="List layout mode"
      className={`inline-flex items-center rounded-xl bg-gradient-to-r from-blue-50/95 via-indigo-50/90 to-amber-50/85 border border-blue-200/80 p-1 gap-1 shrink-0 ${className}`}
    >
      {options.map(({ mode, label, Icon }) => {
        const active = value === mode;
        return (
          <button
            key={mode}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(mode)}
            className={`relative inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-extrabold whitespace-nowrap cursor-pointer transition-colors ${
              active ? 'text-white' : 'text-slate-600 hover:text-[#00026E]'
            }`}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#00026E] via-blue-700 to-indigo-700 shadow-xs"
              />
            )}
            <Icon className={`relative z-10 h-3.5 w-3.5 ${active ? 'text-[#FCCD03]' : ''}`} />
            <span className="relative z-10">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

