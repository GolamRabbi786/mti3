import React, { useState } from 'react';

export type PaymentBrandId =
  | 'visa'
  | 'mastercard'
  | 'amex'
  | 'bkash'
  | 'nagad'
  | 'rocket'
  | 'upay'
  | 'tap'
  | 'nexus'
  | 'npsb'
  | 'brac'
  | 'ebl'
  | 'emi'
  | 'wallet'
  | 'card'
  | 'other'
  | 'netbanking';

const PAYMENT_ASSET_MAP: Record<Exclude<PaymentBrandId, 'card' | 'netbanking' | 'other' | 'wallet'>, { src: string; label: string }> = {
  visa: { src: '/assets/payments/visa.svg', label: 'VISA' },
  mastercard: { src: '/assets/payments/mastercard.svg', label: 'Mastercard' },
  amex: { src: '/assets/payments/amex.svg', label: 'American Express' },
  bkash: { src: '/assets/payments/bkash.svg', label: 'bKash' },
  nagad: { src: '/assets/payments/nagad.png', label: 'Nagad' },
  rocket: { src: '/assets/payments/rocket.svg', label: 'Rocket' },
  upay: { src: '/assets/payments/upay.svg', label: 'upay' },
  tap: { src: '/assets/payments/tap.png', label: 'tap' },
  nexus: { src: '/assets/payments/nexus.svg', label: 'DBBL Nexus' },
  npsb: { src: '/assets/payments/npsb.svg', label: 'NPSB (Bangladesh Bank)' },
  brac: { src: '/assets/payments/brac.svg', label: 'BRAC Bank' },
  ebl: { src: '/assets/payments/ebl.svg', label: 'Eastern Bank PLC' },
  emi: { src: '/assets/payments/emi.png', label: 'SSLCommerz 0% EMI' },
};

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'h-6 w-14',
  md: 'h-8 w-[74px]',
  lg: 'h-10 w-28',
};

export function PaymentLogo({
  id,
  size = 'md',
  className: customClassName,
}: {
  id: PaymentBrandId | string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const className = customClassName || SIZE_CLASSES[size];
  const key = id.toLowerCase();
  const [failed, setFailed] = useState(false);

  if (key === 'wallet') {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-md bg-gradient-to-r from-[#00026E] via-indigo-700 to-emerald-600 text-[#FCCD03] border border-emerald-400/50 px-1.5 py-0.5 overflow-hidden shadow-2xs ${className}`}
        title="MTI Main Balance (Advance Deposit)"
      >
        <span className="font-mono text-[9px] font-black tracking-tight uppercase whitespace-nowrap">
          MTI WALLET
        </span>
      </div>
    );
  }

  if (key === 'other') {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-md bg-gradient-to-r from-[#00026E] to-[#1E3A8A] text-[#FCCD03] border border-[#00026E]/20 px-1.5 py-0.5 overflow-hidden ${className}`}
        title="Global & Local Bank Card (UnionPay, JCB, Discover, Rupay, Local Debit)"
      >
        <span className="font-mono text-[9px] font-extrabold tracking-tight uppercase whitespace-nowrap">
          ANY CARD
        </span>
      </div>
    );
  }

  if (key === 'card') {
    return (
      <div
        className={`inline-flex items-center justify-center gap-1 rounded-md bg-white border border-slate-200 px-1.5 py-1 overflow-hidden ${className}`}
        title="VISA, Mastercard, AMEX & Global Bank Cards"
      >
        <img
          src="/assets/payments/visa.svg"
          alt="VISA"
          className="h-3.5 w-auto object-contain"
          referrerPolicy="no-referrer"
        />
        <img
          src="/assets/payments/mastercard.svg"
          alt="Mastercard"
          className="h-4 w-auto object-contain"
          referrerPolicy="no-referrer"
        />
      </div>
    );
  }

  if (key === 'netbanking') {
    return (
      <div
        className={`inline-flex items-center justify-center gap-1 rounded-md bg-white border border-slate-200 px-1.5 py-1 overflow-hidden ${className}`}
        title="Net Banking (BRAC Bank & EBL)"
      >
        <img
          src="/assets/payments/brac.svg"
          alt="BRAC Bank"
          className="h-4 w-auto object-contain"
          referrerPolicy="no-referrer"
        />
        <img
          src="/assets/payments/ebl.svg"
          alt="Eastern Bank"
          className="h-3.5 w-auto object-contain"
          referrerPolicy="no-referrer"
        />
      </div>
    );
  }

  if (key === 'bank') {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-md bg-gradient-to-r from-[#00026E] via-indigo-700 to-cyan-600 border border-indigo-400/50 px-1.5 py-0.5 overflow-hidden shadow-2xs ${className}`}
        title="Bank Transfer"
      >
        <span className="font-mono text-[9px] font-black tracking-wider uppercase whitespace-nowrap text-white drop-shadow-xs">
          BANK
        </span>
      </div>
    );
  }

  const asset =
    PAYMENT_ASSET_MAP[key as Exclude<PaymentBrandId, 'card' | 'netbanking' | 'other' | 'wallet'>] || PAYMENT_ASSET_MAP.npsb;

  return (
    <div
      className={`inline-flex items-center justify-center rounded-md bg-white border border-slate-200 px-1.5 py-1 overflow-hidden ${className}`}
      title={asset.label}
    >
      {!failed ? (
        <img
          src={asset.src}
          alt={asset.label}
          className="h-full w-full object-contain"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="font-mono text-[10px] font-extrabold text-[#00026E] uppercase tracking-tight">
          {asset.label}
        </span>
      )}
    </div>
  );
}
