import type { Booking, BusinessSettings } from './types.ts';
import {
  extractPaymentTransactionRef,
  formatMoneyDisplay,
  getCustomerTicketDisplay,
  getTicketServiceSummaryMeta,
} from './businessLogic.ts';
import { toPdfSafeText } from './eticketPdf.ts';
import {
  deliverPdfDocument,
  drawMtiBrandLogoInPdf,
  loadMtiBrandLogoDataUrl,
  notifyPdfError,
  notifyPdfPreparing,
  type PdfPreviewData,
} from './pdfDelivery.ts';

type JsPdfInstance = InstanceType<typeof import('jspdf').jsPDF>;

export interface DepositReceiptPdfInput {
  txId: string;
  amountUsd: number;
  displayAmount: number;
  displayCurrency: string;
  balanceBefore: number;
  balanceAfter: number;
  methodLabel: string;
  paymentRef: string;
  createdAtLabel: string;
  pendingVerification?: boolean;
}

function pdfSafeMoney(
  amount: number,
  dispCurr: string,
  rate: number,
  srcCurr: string,
): string {
  const raw = formatMoneyDisplay(amount, dispCurr, rate, srcCurr)
    .replace(/\u09F3/g, 'BDT ')
    .replace(/\$/g, 'USD ');
  return toPdfSafeText(raw);
}

function safeSplit(doc: JsPdfInstance, text: string, maxWidthMm: number): string[] {
  const safe = toPdfSafeText(text);
  if (!safe) return [];
  return doc.splitTextToSize(safe, maxWidthMm) as string[];
}

function safeText(
  doc: JsPdfInstance,
  text: string | string[],
  x: number,
  y: number,
  align?: 'left' | 'center' | 'right',
) {
  const payload = Array.isArray(text)
    ? text.map((t) => toPdfSafeText(t))
    : toPdfSafeText(text);
  doc.text(payload, x, y, {
    align: align ?? 'left',
    charSpace: 0,
  });
}

function formatReceiptDateTime(raw?: string | number): string {
  if (!raw) {
    return new Date().toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return toPdfSafeText(String(raw));
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function drawSpectrumTopBar(doc: JsPdfInstance, width: number, y = 0, height = 3.2) {
  const stops: Array<[number, number, number]> = [
    [0, 2, 110],
    [37, 99, 235],
    [6, 182, 212],
    [16, 185, 129],
    [252, 205, 3],
    [244, 63, 94],
  ];
  const segW = width / stops.length;
  stops.forEach((rgb, i) => {
    doc.setFillColor(rgb[0], rgb[1], rgb[2]);
    doc.rect(i * segW, y, segW + 0.4, height, 'F');
  });
}

function drawCircularSettlementStamp(
  doc: JsPdfInstance,
  cx: number,
  cy: number,
  label: string,
  sublabel: string,
  tone: 'emerald' | 'teal' | 'sky' | 'amber' | 'rose',
) {
  const palette =
    tone === 'emerald'
      ? { ring: [16, 185, 129], fill: [6, 78, 59], accent: [252, 205, 3] }
      : tone === 'teal'
        ? { ring: [20, 184, 166], fill: [19, 78, 74], accent: [252, 205, 3] }
        : tone === 'sky'
          ? { ring: [56, 189, 248], fill: [12, 74, 110], accent: [252, 205, 3] }
          : tone === 'rose'
            ? { ring: [251, 113, 133], fill: [136, 19, 55], accent: [254, 240, 138] }
            : { ring: [251, 191, 36], fill: [120, 53, 15], accent: [255, 255, 255] };

  doc.setFillColor(palette.fill[0], palette.fill[1], palette.fill[2]);
  doc.setDrawColor(palette.ring[0], palette.ring[1], palette.ring[2]);
  doc.setLineWidth(0.7);
  doc.circle(cx, cy, 13.5, 'FD');

  doc.setLineWidth(0.32);
  doc.circle(cx, cy, 11.4, 'S');

  doc.setFillColor(palette.ring[0], palette.ring[1], palette.ring[2]);
  doc.roundedRect(cx - 15.5, cy - 3.3, 31, 6.6, 1.4, 1.4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(255, 255, 255);
  safeText(doc, label, cx, cy + 1.0, 'center');

  doc.setFontSize(5.0);
  doc.setTextColor(palette.accent[0], palette.accent[1], palette.accent[2]);
  safeText(doc, 'MTI VERIFIED', cx, cy - 6.0, 'center');
  safeText(doc, sublabel, cx, cy + 7.8, 'center');
}

function drawSecurityBarcode(doc: JsPdfInstance, x: number, y: number, w: number, h: number, seed: string) {
  const cleanSeed = toPdfSafeText(seed || 'MTI-RECEIPT-2026');
  const bars = 46;
  const step = w / bars;
  for (let i = 0; i < bars; i++) {
    const code = cleanSeed.charCodeAt(i % cleanSeed.length) + i * 17;
    const thick = code % 3 === 0 ? step * 0.72 : code % 2 === 0 ? step * 0.48 : step * 0.28;
    if (i % 7 === 0) {
      doc.setFillColor(0, 2, 110);
    } else if (i % 5 === 0) {
      doc.setFillColor(13, 148, 136);
    } else {
      doc.setFillColor(30, 41, 59);
    }
    doc.rect(x + i * step, y, thick, h, 'F');
  }
}

function drawGeometricVerificationGrid(doc: JsPdfInstance, x: number, y: number, size: number, seed: string) {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(20, 184, 166);
  doc.setLineWidth(0.35);
  doc.roundedRect(x, y, size, size, 1.5, 1.5, 'FD');

  const pad = 1.6;
  const cells = 7;
  const cellSize = (size - pad * 2) / cells;
  const clean = toPdfSafeText(seed || 'MTIRECEIPT');
  for (let r = 0; r < cells; r++) {
    for (let c = 0; c < cells; c++) {
      const isCorner =
        (r < 2 && c < 2) ||
        (r < 2 && c >= cells - 2) ||
        (r >= cells - 2 && c < 2);
      const val = (clean.charCodeAt((r * cells + c) % clean.length) + r * 5 + c * 3) % 3;
      if (isCorner || val === 0) {
        doc.setFillColor(isCorner ? 0 : 13, isCorner ? 2 : 148, isCorner ? 110 : 136);
        doc.rect(x + pad + c * cellSize, y + pad + r * cellSize, cellSize * 0.86, cellSize * 0.86, 'F');
      }
    }
  }
}

function drawReceiptFooter(doc: JsPdfInstance, pageWidth: number, pageHeight: number, agencyName: string, receiptNo: string) {
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    drawSpectrumTopBar(doc, pageWidth, pageHeight - 2.2, 2.2);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(12, pageHeight - 10.5, pageWidth - 12, pageHeight - 10.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(100, 116, 139);
    safeText(
      doc,
      `${agencyName} | Official Electronic Money Receipt (${receiptNo}) | Computer-generated verified settlement slip`,
      12,
      pageHeight - 6.0,
    );
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 2, 110);
    safeText(doc, `Page ${p} of ${totalPages}`, pageWidth - 12, pageHeight - 6.0, 'right');
  }
}

export async function downloadPaymentReceiptPdf(
  booking: Booking,
  settings: Pick<
    BusinessSettings,
    'companyName' | 'brandShortName' | 'officeAddress1' | 'supportPhone' | 'supportEmail' | 'defaultCurrency' | 'exchangeRateBdt'
  >,
  options?: {
    displayCurrency?: string;
    exchangeRateBdt?: number;
    walletBalanceAfter?: number;
    preferPrint?: boolean;
  },
): Promise<void> {
  const safeFile = `MTI-E-Receipt-${toPdfSafeText(booking.bookingRef)}.pdf`;
  const receiptTitle = `Official E-Receipt (${booking.bookingRef})`;
  notifyPdfPreparing({
    title: receiptTitle,
    subtitle: `${booking.title} · ${booking.paymentMethod || 'Settlement Slip'}`,
    kind: 'receipt',
    fileName: safeFile,
    preferPrint: options?.preferPrint,
  });

  try {
  const [{ jsPDF }, mtiLogoAsset] = await Promise.all([
    import('jspdf'),
    loadMtiBrandLogoDataUrl(),
  ]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;

  const dispCurr = options?.displayCurrency || settings.defaultCurrency || booking.currency || 'BDT';
  const rate = options?.exchangeRateBdt || settings.exchangeRateBdt || 120;
  const srcCurr = booking.currency || 'USD';
  const fmt = (amt: number) => pdfSafeMoney(amt, dispCurr, rate, srcCurr);

  const agencyName = (settings.companyName || 'Maliha Travels International').toUpperCase();
  const agencyShort = settings.brandShortName || 'MTI';
  const agencyAddr = settings.officeAddress1 || 'Banani Experience Center, House 58, Road 6 & 11, Dhaka';
  const agencyPhone = settings.supportPhone || '+88 09678 332211';
  const agencyEmail = settings.supportEmail || 'info@malihatravels.com';

  const receiptNo = `RCPT-${booking.bookingRef}`;
  const trxRef =
    booking.paymentTrxId?.trim().toUpperCase() ||
    extractPaymentTransactionRef(booking.notes) ||
    booking.walletTxId?.toUpperCase() ||
    `GW-${booking.bookingRef}`;
  const ticketInfo = getCustomerTicketDisplay(booking);
  const afterSales = getTicketServiceSummaryMeta(booking);
  const isWalletPayment =
    Boolean(booking.walletTxId) ||
    String(booking.paymentMethod || '').toLowerCase().includes('main balance') ||
    String(booking.paymentMethod || '').toLowerCase().includes('wallet');

  const serviceFee = Number(booking.ticketServiceFee || 0);
  const netSettled =
    booking.paymentStatus === 'refunded'
      ? Math.max(0, Number(booking.totalAmount || 0) - serviceFee)
      : Number(booking.totalAmount || 0);

  const tone: 'emerald' | 'teal' | 'sky' | 'amber' | 'rose' =
    booking.paymentStatus === 'refunded'
      ? 'sky'
      : booking.status === 'cancelled'
        ? 'rose'
        : booking.paymentStatus === 'paid'
          ? isWalletPayment
            ? 'teal'
            : 'emerald'
          : 'amber';

  const isProcessingProof =
    booking.paymentStatus !== 'paid' &&
    booking.paymentStatus !== 'refunded' &&
    booking.status !== 'cancelled' &&
    booking.paymentVerificationStatus === 'processing';

  const stampTitle =
    booking.paymentStatus === 'refunded'
      ? 'REFUND CREDITED'
      : booking.status === 'cancelled'
        ? 'VOID / CLOSED'
        : booking.paymentStatus === 'paid'
          ? isWalletPayment
            ? 'WALLET SETTLED'
            : 'PAID & SETTLED'
          : isProcessingProof
            ? 'PROCESSING REVIEW'
            : 'PAYMENT PENDING';

  const stampSub =
    booking.paymentStatus === 'paid'
      ? isWalletPayment
        ? 'MAIN BALANCE'
        : 'GATEWAY VERIFIED'
      : booking.paymentStatus === 'refunded'
        ? 'FUNDS RETURNED'
        : isProcessingProof
          ? 'DESK VERIFYING'
          : 'AWAITING PAY';

  // Top Spectrum Ribbon
  drawSpectrumTopBar(doc, pageWidth, 0, 3.4);
  let y = 8.5;

  // 1. Masthead Row: MTI Brand Logo + Agency Left, Receipt Reference Pill Right
  drawMtiBrandLogoInPdf(doc, marginX, y - 0.3, 25.5, 17, mtiLogoAsset, { align: 'left' });

  const infoX = marginX + 28.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.2);
  doc.setTextColor(0, 2, 110);
  safeText(doc, agencyName, infoX, y + 4.4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  const addrLines = safeSplit(doc, agencyAddr, 90);
  let ay = y + 8.3;
  addrLines.slice(0, 2).forEach((ln) => {
    safeText(doc, ln, infoX, ay);
    ay += 3.5;
  });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(13, 148, 136);
  safeText(doc, `Hotline: ${agencyPhone}  |  ${agencyEmail}`, infoX, ay);

  // Right Receipt Box
  const rcptBoxW = 58;
  const rcptBoxX = pageWidth - marginX - rcptBoxW;
  doc.setFillColor(240, 253, 250);
  doc.setDrawColor(13, 148, 136);
  doc.setLineWidth(0.45);
  doc.roundedRect(rcptBoxX, y, rcptBoxW, 16.5, 2.0, 2.0, 'FD');
  doc.setFillColor(13, 148, 136);
  doc.rect(rcptBoxX, y, rcptBoxW, 4.4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(255, 255, 255);
  safeText(doc, 'OFFICIAL MONEY E-RECEIPT', rcptBoxX + rcptBoxW / 2, y + 3.1, 'center');

  doc.setFontSize(8.8);
  doc.setTextColor(0, 2, 110);
  safeText(doc, receiptNo, rcptBoxX + rcptBoxW / 2, y + 9.2, 'center');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  safeText(doc, formatReceiptDateTime(booking.updatedAt || booking.createdAt), rcptBoxX + rcptBoxW / 2, y + 13.7, 'center');

  y += 20.5;

  // 2. Hero Settlement Gradient-Styled Card with Circular Vector Stamp Seal
  const heroH = 34;
  doc.setFillColor(0, 2, 110);
  doc.roundedRect(marginX, y, contentWidth, heroH, 3.0, 3.0, 'F');

  // Layered colorful geometric bands on right of dark banner (fintech gradient effect)
  doc.setFillColor(15, 76, 129);
  doc.triangle(marginX + contentWidth * 0.48, y, marginX + contentWidth, y, marginX + contentWidth, y + heroH, 'F');
  doc.setFillColor(13, 148, 136);
  doc.triangle(marginX + contentWidth * 0.68, y, marginX + contentWidth, y, marginX + contentWidth, y + heroH, 'F');
  doc.setFillColor(252, 205, 3);
  doc.rect(marginX + 2.5, y + heroH - 1.5, contentWidth - 5, 1.5, 'F');

  // Text inside Hero Settlement Card
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(252, 205, 3);
  safeText(
    doc,
    isWalletPayment
      ? `${agencyShort} MAIN BALANCE SETTLEMENT E-RECEIPT`
      : `${agencyShort} DIGITAL PAYMENT & SETTLEMENT E-RECEIPT`,
    marginX + 6,
    y + 7.2,
  );

  doc.setFontSize(17.5);
  doc.setTextColor(255, 255, 255);
  safeText(doc, fmt(netSettled), marginX + 6, y + 15.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.0);
  doc.setTextColor(224, 242, 254);
  const serviceSummary = safeSplit(
    doc,
    `${booking.title}${booking.origin ? ` (${booking.origin} -> ${booking.destination})` : booking.destination ? ` (${booking.destination})` : ''}`,
    contentWidth - 54,
  );
  let sy = y + 21.8;
  serviceSummary.slice(0, 2).forEach((ln) => {
    safeText(doc, ln, marginX + 6, sy);
    sy += 4.2;
  });

  // Circular Official Stamp Seal on right side
  drawCircularSettlementStamp(
    doc,
    pageWidth - marginX - 21,
    y + heroH / 2 - 0.5,
    stampTitle,
    stampSub,
    tone,
  );

  y += heroH + 5.5;

  // 3. 4-Stage Settlement Lifecycle Track
  const stageBoxH = 19.5;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(191, 219, 254);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, y, contentWidth, stageBoxH, 2.2, 2.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(0, 2, 110);
  safeText(doc, 'SETTLEMENT VERIFICATION LIFECYCLE', marginX + 4.5, y + 5.2);

  const stageCount =
    booking.paymentStatus === 'paid'
      ? ticketInfo.isReady
        ? 4
        : 3
      : booking.paymentMethod
        ? 2
        : 1;
  doc.setTextColor(13, 148, 136);
  safeText(doc, `Stage ${stageCount} of 4 Verified`, pageWidth - marginX - 4.5, y + 5.2, 'right');

  const stages = [
    '1. Order Created',
    '2. Channel Verified',
    '3. Money Settled',
    '4. Ticket / Voucher Ready',
  ];
  const trackStartX = marginX + 12;
  const trackEndX = pageWidth - marginX - 12;
  const trackY = y + 10.6;
  const stepSpan = (trackEndX - trackStartX) / (stages.length - 1);

  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(1.2);
  doc.line(trackStartX, trackY, trackEndX, trackY);

  if (stageCount > 1) {
    doc.setDrawColor(16, 185, 129);
    doc.setLineWidth(1.4);
    doc.line(trackStartX, trackY, trackStartX + (stageCount - 1) * stepSpan, trackY);
  }

  stages.forEach((lbl, idx) => {
    const sx = trackStartX + idx * stepSpan;
    const active = idx + 1 <= stageCount;
    doc.setFillColor(active ? 16 : 226, active ? 185 : 232, active ? 129 : 240);
    doc.setDrawColor(active ? 0 : 148, active ? 2 : 163, active ? 110 : 184);
    doc.setLineWidth(0.45);
    doc.circle(sx, trackY, 2.3, 'FD');

    doc.setFont('helvetica', active ? 'bold' : 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(active ? 0 : 100, active ? 2 : 116, active ? 110 : 139);
    safeText(doc, lbl, sx, y + 16.6, 'center');
  });

  y += stageBoxH + 5.0;

  // 4. Dual Color-Coded Summary Cards (Payment Channel Card vs Payer & Booking Card)
  const colGap = 4.5;
  const halfW = (contentWidth - colGap) / 2;
  const leftCardX = marginX;
  const rightCardX = marginX + halfW + colGap;

  const channelLines = [
    { k: 'Payment Method', v: booking.paymentMethod || 'Pending Selection' },
    { k: 'Transaction Ref', v: trxRef },
    { k: 'Booking Ref', v: booking.bookingRef },
    { k: 'Payment Status', v: booking.paymentStatus.toUpperCase() },
  ];
  const payerLines = [
    { k: 'Payer / Lead Guest', v: booking.customerName || 'Traveler' },
    { k: 'Account Email', v: booking.customerEmail || 'N/A' },
    { k: 'Service & Schedule', v: `${booking.bookingType.toUpperCase()} | ${booking.checkInDate || 'Scheduled'}` },
    {
      k: 'PNR / E-Ticket Status',
      v: ticketInfo.isReady
        ? `${ticketInfo.airlinePnr} / ${ticketInfo.ticketNumber}`
        : booking.status === 'confirmed'
          ? 'Confirmed (Ticket Desk Processing)'
          : booking.status.toUpperCase(),
    },
  ];

  const cardH = 38;
  // Left Card (Cyan/Teal Accent)
  doc.setFillColor(240, 253, 250);
  doc.setDrawColor(45, 212, 191);
  doc.setLineWidth(0.38);
  doc.roundedRect(leftCardX, y, halfW, cardH, 2.2, 2.2, 'FD');
  doc.setFillColor(13, 148, 136);
  doc.rect(leftCardX, y, halfW, 5.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(255, 255, 255);
  safeText(doc, 'PAYMENT CHANNEL & SLIP DETAILS', leftCardX + 3.5, y + 3.8);

  let lcy = y + 10.2;
  channelLines.forEach((row) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(71, 85, 105);
    safeText(doc, `${row.k}:`, leftCardX + 3.5, lcy);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(0, 2, 110);
    const valLines = safeSplit(doc, row.v, halfW - 32);
    safeText(doc, valLines[0] || row.v, leftCardX + halfW - 3.5, lcy, 'right');
    lcy += 6.8;
  });

  // Right Card (Royal Indigo/Gold Accent)
  doc.setFillColor(238, 242, 255);
  doc.setDrawColor(99, 102, 241);
  doc.setLineWidth(0.38);
  doc.roundedRect(rightCardX, y, halfW, cardH, 2.2, 2.2, 'FD');
  doc.setFillColor(0, 2, 110);
  doc.rect(rightCardX, y, halfW, 5.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(252, 205, 3);
  safeText(doc, 'PAYER & SERVICE REFERENCE', rightCardX + 3.5, y + 3.8);

  let rcy = y + 10.2;
  payerLines.forEach((row) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(71, 85, 105);
    safeText(doc, `${row.k}:`, rightCardX + 3.5, rcy);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(15, 23, 42);
    const valLines = safeSplit(doc, row.v, halfW - 34);
    safeText(doc, valLines[0] || row.v, rightCardX + halfW - 3.5, rcy, 'right');
    rcy += 6.8;
  });

  y += cardH + 6.0;

  // 5. Itemized Financial Settlement Money Ledger
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.6);
  doc.setTextColor(0, 2, 110);
  safeText(doc, 'Itemized Money Settlement Ledger', marginX, y);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(100, 116, 139);
  safeText(doc, `Settlement Currency: ${dispCurr}`, pageWidth - marginX, y, 'right');
  y += 3.2;

  const ledgerRows: Array<{ label: string; tag: string; amount: string; tone?: 'discount' | 'fee' }> = [
    {
      label: `Base Fare / Service Rate (${booking.travelersCount || 1} Traveler${(booking.travelersCount || 1) > 1 ? 's' : ''})`,
      tag: 'Core Tariff',
      amount: fmt(booking.baseAmount),
    },
    {
      label: 'Agency Service, Ticketing & Handling Fee',
      tag: 'Verified Fee',
      amount: fmt(booking.markupAmount),
    },
    {
      label: 'Government Taxes & Airport / Carrier Surcharges',
      tag: 'Statutory Tax',
      amount: fmt(booking.taxAmount),
    },
  ];

  if ((booking.discountAmount ?? 0) > 0) {
    const isAgentDisc = /AGENT-/i.test(booking.promoCode || '');
    ledgerRows.push({
      label: isAgentDisc
        ? booking.promoCode?.includes('+')
          ? `Agent & Promo Discount (${booking.promoCode})`
          : `Agent Net Discount on Base (${booking.promoCode})`
        : `Promotional / VIP Instant Discount${booking.promoCode ? ` (${booking.promoCode})` : ''}`,
      tag: isAgentDisc ? 'Agent Net' : 'Savings',
      amount: `- ${fmt(booking.discountAmount ?? 0)}`,
      tone: 'discount',
    });
  }

  if (serviceFee > 0) {
    ledgerRows.push({
      label: 'After-Sales Void / Refund / Reissue Desk Fee',
      tag: afterSales?.shortTypeLabel || 'Desk Fee',
      amount: `${booking.paymentStatus === 'refunded' ? '- ' : '+ '}${fmt(serviceFee)}`,
      tone: 'fee',
    });
  }

  // Table header
  doc.setFillColor(30, 34, 87);
  doc.roundedRect(marginX, y, contentWidth, 8.0, 1.4, 1.4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(255, 255, 255);
  safeText(doc, 'SETTLEMENT PARTICULARS', marginX + 4, y + 5.2);
  safeText(doc, 'CATEGORY', marginX + contentWidth * 0.64, y + 5.2, 'center');
  safeText(doc, 'AMOUNT', pageWidth - marginX - 4, y + 5.2, 'right');
  y += 8.0;

  ledgerRows.forEach((row, idx) => {
    const rowH = 8.4;
    if (row.tone === 'discount') {
      doc.setFillColor(236, 253, 245);
    } else if (row.tone === 'fee') {
      doc.setFillColor(255, 251, 235);
    } else if (idx % 2 === 0) {
      doc.setFillColor(255, 255, 255);
    } else {
      doc.setFillColor(248, 250, 252);
    }
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.24);
    doc.rect(marginX, y, contentWidth, rowH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(
      row.tone === 'discount' ? 4 : row.tone === 'fee' ? 146 : 30,
      row.tone === 'discount' ? 120 : row.tone === 'fee' ? 64 : 41,
      row.tone === 'discount' ? 87 : row.tone === 'fee' ? 14 : 59,
    );
    safeText(doc, row.label, marginX + 4, y + 5.4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.0);
    doc.setTextColor(100, 116, 139);
    safeText(doc, row.tag, marginX + contentWidth * 0.64, y + 5.4, 'center');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.9);
    doc.setTextColor(row.tone === 'discount' ? 4 : 0, row.tone === 'discount' ? 120 : 2, row.tone === 'discount' ? 87 : 110);
    safeText(doc, row.amount, pageWidth - marginX - 4, y + 5.4, 'right');

    y += rowH;
  });

  // Grand Total Highlight Strip
  doc.setFillColor(0, 2, 110);
  doc.roundedRect(marginX, y + 1.2, contentWidth, 11.2, 1.8, 1.8, 'F');
  doc.setFillColor(252, 205, 3);
  doc.rect(marginX, y + 1.2, 2.4, 11.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.2);
  doc.setTextColor(255, 255, 255);
  safeText(
    doc,
    booking.paymentStatus === 'paid'
      ? isWalletPayment
        ? 'TOTAL SETTLED FROM MAIN BALANCE'
        : 'TOTAL AMOUNT PAID & SETTLED'
      : booking.paymentStatus === 'refunded'
        ? 'NET REFUNDED TO MAIN BALANCE / ACCOUNT'
        : 'TOTAL AMOUNT PAYABLE',
    marginX + 6,
    y + 8.3,
  );
  doc.setFontSize(11.4);
  doc.setTextColor(252, 205, 3);
  safeText(doc, fmt(netSettled), pageWidth - marginX - 5, y + 8.5, 'right');

  y += 17.5;

  // 6. Main Balance / Wallet Settlement or After-Sales Refund Notice Card
  if (isWalletPayment || booking.paymentStatus === 'refunded' || afterSales) {
    const infoLines: string[] = [];
    if (isWalletPayment) {
      infoLines.push(
        `Settled instantaneously using your MTI Main Balance (Advance Deposit) account${
          booking.walletTxId ? ` | Wallet Ledger Tx: ${booking.walletTxId.toUpperCase()}` : ''
        }.`,
      );
      if (typeof options?.walletBalanceAfter === 'number') {
        infoLines.push(`Remaining Main Balance after transaction: ${fmt(options.walletBalanceAfter)}.`);
      }
    }
    if (booking.paymentStatus === 'refunded') {
      infoLines.push(
        `Refund processed cleanly back to your MTI Main Balance account (${fmt(netSettled)}). You may reuse this balance anytime for instant ticket issuance.`,
      );
    }
    if (afterSales) {
      infoLines.push(
        `After-Sales Ticket Service: ${afterSales.headline}${
          booking.ticketServiceDeskNote ? ` | Desk Remark: ${booking.ticketServiceDeskNote}` : ''
        }`,
      );
    }

    const wrappedInfo = safeSplit(doc, infoLines.join(' '), contentWidth - 12);
    const boxH = Math.max(15, wrappedInfo.length * 4.0 + 9.5);

    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(16, 185, 129);
    doc.setLineWidth(0.38);
    doc.roundedRect(marginX, y, contentWidth, boxH, 2.0, 2.0, 'FD');
    doc.setFillColor(16, 185, 129);
    doc.rect(marginX, y, 2.0, boxH, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(6, 95, 70);
    safeText(doc, 'MAIN BALANCE & REFUND CREDIT SETTLEMENT LOG', marginX + 5, y + 5.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(30, 41, 59);
    let iy = y + 9.6;
    wrappedInfo.forEach((ln) => {
      safeText(doc, ln, marginX + 5, iy);
      iy += 4.0;
    });
    y += boxH + 5.0;
  }

  // 7. Remarks & Gateway Verification Note
  if (booking.notes?.trim()) {
    const cleanNotes = safeSplit(doc, booking.notes.trim(), contentWidth - 12).slice(0, 4);
    const noteH = Math.max(14, cleanNotes.length * 3.9 + 9.0);
    if (y + noteH < pageHeight - 36) {
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.roundedRect(marginX, y, contentWidth, noteH, 1.8, 1.8, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(0, 2, 110);
      safeText(doc, 'GATEWAY AUDIT & TRANSACTION TRAIL', marginX + 4.5, y + 5.0);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.0);
      doc.setTextColor(71, 85, 105);
      let ny = y + 9.2;
      cleanNotes.forEach((ln) => {
        safeText(doc, ln, marginX + 4.5, ny);
        ny += 3.9;
      });
      y += noteH + 5.0;
    }
  }

  // 8. Cryptographic-Style Verification Barcode & QR Security Block
  const secY = Math.max(y + 2, pageHeight - 38);
  const secH = 22;
  doc.setFillColor(240, 247, 255);
  doc.setDrawColor(147, 197, 253);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, secY, contentWidth, secH, 2.2, 2.2, 'FD');

  drawGeometricVerificationGrid(doc, marginX + 3.2, secY + 3.0, 16, `${receiptNo}-${trxRef}`);
  drawSecurityBarcode(doc, marginX + 23, secY + 4.2, 62, 9.2, `${receiptNo}-${trxRef}`);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(0, 2, 110);
  safeText(doc, `AUTH CODE: ${toPdfSafeText(trxRef)}`, marginX + 23, secY + 17.2);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(0, 2, 110);
  safeText(doc, 'ELECTRONICALLY VERIFIED RECEIPT', pageWidth - marginX - 4, secY + 7.2, 'right');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  safeText(
    doc,
    'Issued automatically by MTI Settlement Terminal. Valid without handwritten signature.',
    pageWidth - marginX - 4,
    secY + 11.8,
    'right',
  );
  safeText(
    doc,
    `Customer Support: ${agencyPhone} | ${agencyEmail}`,
    pageWidth - marginX - 4,
    secY + 16.4,
    'right',
  );

  drawReceiptFooter(doc, pageWidth, pageHeight, agencyName, receiptNo);

  const receiptPreview: PdfPreviewData = {
    title: receiptTitle,
    subtitle: `${booking.title} · ${booking.paymentMethod || 'Settlement Slip'}`,
    badge: stampTitle,
    amountLabel: booking.paymentStatus === 'refunded' ? 'Net Refunded' : 'Settled Amount',
    amountValue: fmt(netSettled),
    fields: [
      { label: 'Receipt Number', value: receiptNo },
      { label: 'Booking Reference', value: booking.bookingRef },
      { label: 'Transaction Reference', value: trxRef },
      { label: 'Payment Method', value: booking.paymentMethod || 'Pending Selection' },
      { label: 'Payer / Lead Guest', value: booking.customerName || 'Traveler' },
      { label: 'Account Email', value: booking.customerEmail || 'N/A' },
      { label: 'Payment Status', value: booking.paymentStatus.toUpperCase() },
      {
        label: 'Issued At',
        value: formatReceiptDateTime(booking.updatedAt || booking.createdAt),
      },
      ...(ticketInfo.isReady
        ? [{ label: 'PNR / Ticket #', value: `${ticketInfo.airlinePnr} / ${ticketInfo.ticketNumber}` }]
        : []),
    ],
    footerNote: isWalletPayment
      ? `Settled via MTI Main Balance${
          typeof options?.walletBalanceAfter === 'number'
            ? ` · Remaining Balance: ${fmt(options.walletBalanceAfter)}`
            : ''
        }`
      : booking.paymentStatus === 'refunded'
        ? `Refund credited (${fmt(netSettled)}) back to Main Balance.`
        : 'Issued by MTI Settlement Terminal · Officially Verified Money Receipt',
  };

  await deliverPdfDocument(doc, {
    fileName: safeFile,
    title: receiptTitle,
    subtitle: `${stampTitle} · ${fmt(netSettled)} · ${booking.paymentMethod || 'Settlement'}`,
    kind: 'receipt',
    preferPrint: options?.preferPrint,
    preview: receiptPreview,
  });
  } catch (err) {
    notifyPdfError(
      receiptTitle,
      err instanceof Error ? err.message : 'Unable to generate Official E-Receipt PDF.',
    );
    throw err;
  }
}

export async function downloadDepositReceiptPdf(
  deposit: DepositReceiptPdfInput,
  settings: Pick<
    BusinessSettings,
    'companyName' | 'brandShortName' | 'officeAddress1' | 'supportPhone' | 'supportEmail' | 'defaultCurrency' | 'exchangeRateBdt'
  >,
  payer?: {
    name?: string;
    email?: string;
    preferPrint?: boolean;
  },
): Promise<void> {
  const safeFile = `MTI-Deposit-E-Receipt-${toPdfSafeText(deposit.txId.toUpperCase())}.pdf`;
  const depTitle = `Deposit E-Receipt (${deposit.txId.toUpperCase()})`;
  notifyPdfPreparing({
    title: depTitle,
    subtitle: `Main Balance Deposit · ${deposit.methodLabel}`,
    kind: 'deposit',
    fileName: safeFile,
    preferPrint: payer?.preferPrint,
  });

  try {
  const [{ jsPDF }, mtiLogoAsset] = await Promise.all([
    import('jspdf'),
    loadMtiBrandLogoDataUrl(),
  ]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;

  const dispCurr = deposit.displayCurrency || settings.defaultCurrency || 'BDT';
  const rate = settings.exchangeRateBdt || 120;
  const fmt = (amtUsd: number) => pdfSafeMoney(amtUsd, dispCurr, rate, 'USD');

  const agencyName = (settings.companyName || 'Maliha Travels International').toUpperCase();
  const agencyShort = settings.brandShortName || 'MTI';
  const agencyAddr = settings.officeAddress1 || 'Banani Experience Center, House 58, Road 6 & 11, Dhaka';
  const agencyPhone = settings.supportPhone || '+88 09678 332211';
  const agencyEmail = settings.supportEmail || 'info@malihatravels.com';

  const receiptNo = `DEP-${deposit.txId.toUpperCase()}`;

  drawSpectrumTopBar(doc, pageWidth, 0, 3.4);
  let y = 8.5;

  drawMtiBrandLogoInPdf(doc, marginX, y - 0.3, 25.5, 17, mtiLogoAsset, { align: 'left' });
  const infoX = marginX + 28.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.2);
  doc.setTextColor(0, 2, 110);
  safeText(doc, agencyName, infoX, y + 4.4);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  safeText(doc, agencyAddr, infoX, y + 8.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(13, 148, 136);
  safeText(doc, `Hotline: ${agencyPhone}  |  ${agencyEmail}`, infoX, y + 12.6);

  const rcptBoxW = 60;
  const rcptBoxX = pageWidth - marginX - rcptBoxW;
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(0.45);
  doc.roundedRect(rcptBoxX, y, rcptBoxW, 16.5, 2.0, 2.0, 'FD');
  doc.setFillColor(6, 95, 70);
  doc.rect(rcptBoxX, y, rcptBoxW, 4.4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(255, 255, 255);
  safeText(doc, 'ADVANCE DEPOSIT E-RECEIPT', rcptBoxX + rcptBoxW / 2, y + 3.1, 'center');
  doc.setFontSize(8.2);
  doc.setTextColor(0, 2, 110);
  safeText(doc, receiptNo.slice(0, 24), rcptBoxX + rcptBoxW / 2, y + 9.2, 'center');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  safeText(doc, deposit.createdAtLabel, rcptBoxX + rcptBoxW / 2, y + 13.7, 'center');

  y += 21.5;

  const isPendingDeposit = Boolean(deposit.pendingVerification);
  // Hero Deposit Banner
  const heroH = 34;
  if (isPendingDeposit) {
    doc.setFillColor(120, 53, 15);
  } else {
    doc.setFillColor(6, 78, 59);
  }
  doc.roundedRect(marginX, y, contentWidth, heroH, 3.0, 3.0, 'F');
  doc.setFillColor(0, 2, 110);
  doc.triangle(marginX + contentWidth * 0.45, y, marginX + contentWidth, y, marginX + contentWidth, y + heroH, 'F');
  doc.setFillColor(252, 205, 3);
  doc.rect(marginX + 2.5, y + heroH - 1.5, contentWidth - 5, 1.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(252, 205, 3);
  safeText(
    doc,
    isPendingDeposit
      ? `${agencyShort} ADVANCE DEPOSIT SUBMITTED FOR DESK VERIFICATION`
      : `${agencyShort} MAIN BALANCE ADVANCE DEPOSIT CREDITED`,
    marginX + 6,
    y + 7.2,
  );

  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  safeText(doc, isPendingDeposit ? `${fmt(deposit.amountUsd)} (PENDING)` : `+ ${fmt(deposit.amountUsd)}`, marginX + 6, y + 16.2);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.0);
  doc.setTextColor(209, 250, 229);
  safeText(
    doc,
    isPendingDeposit
      ? `Submitted via ${deposit.methodLabel} | TrxID: ${deposit.paymentRef}`
      : `Credited via ${deposit.methodLabel} | Reference: ${deposit.paymentRef}`,
    marginX + 6,
    y + 23.0,
  );

  drawCircularSettlementStamp(
    doc,
    pageWidth - marginX - 21,
    y + heroH / 2 - 0.5,
    isPendingDeposit ? 'PROCESSING' : 'DEPOSIT CREDITED',
    isPendingDeposit ? 'ADMIN / MANAGER' : 'MAIN BALANCE',
    isPendingDeposit ? 'amber' : 'emerald',
  );

  y += heroH + 6.5;

  // 3 Balance Metric Cards
  const gap = 4.0;
  const cardW = (contentWidth - gap * 2) / 3;
  const metricCards = isPendingDeposit
    ? [
        { label: 'CURRENT BALANCE', value: fmt(deposit.balanceBefore), bg: [248, 250, 252], border: [203, 213, 225], text: [51, 65, 85] },
        { label: 'SUBMITTED DEPOSIT', value: fmt(deposit.amountUsd), bg: [255, 251, 235], border: [245, 158, 11], text: [146, 64, 14] },
        { label: 'AFTER CONFIRMATION', value: fmt(deposit.balanceBefore + deposit.amountUsd), bg: [238, 242, 255], border: [0, 2, 110], text: [0, 2, 110] },
      ]
    : [
        { label: 'PREVIOUS BALANCE', value: fmt(deposit.balanceBefore), bg: [248, 250, 252], border: [203, 213, 225], text: [51, 65, 85] },
        { label: 'DEPOSIT CREDITED', value: `+ ${fmt(deposit.amountUsd)}`, bg: [236, 253, 245], border: [16, 185, 129], text: [6, 95, 70] },
        { label: 'NEW MAIN BALANCE', value: fmt(deposit.balanceAfter), bg: [238, 242, 255], border: [0, 2, 110], text: [0, 2, 110] },
      ];

  metricCards.forEach((mc, idx) => {
    const cx = marginX + idx * (cardW + gap);
    doc.setFillColor(mc.bg[0], mc.bg[1], mc.bg[2]);
    doc.setDrawColor(mc.border[0], mc.border[1], mc.border[2]);
    doc.setLineWidth(0.45);
    doc.roundedRect(cx, y, cardW, 20, 2.0, 2.0, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(100, 116, 139);
    safeText(doc, mc.label, cx + 4, y + 6.0);

    doc.setFontSize(10.8);
    doc.setTextColor(mc.text[0], mc.text[1], mc.text[2]);
    safeText(doc, mc.value, cx + 4, y + 14.5);
  });

  y += 26;

  // Deposit Details Table
  doc.setFillColor(0, 2, 110);
  doc.roundedRect(marginX, y, contentWidth, 8.0, 1.4, 1.4, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(255, 255, 255);
  safeText(doc, 'DEPOSIT ACCOUNT & PAYMENT DETAILS', marginX + 4, y + 5.2);
  y += 8.0;

  const detailRows = [
    ['Account Holder', payer?.name || 'Traveler Account'],
    ['Account Email', payer?.email || 'Registered Member'],
    ['Wallet Transaction ID', deposit.txId.toUpperCase()],
    ['Payment Channel', deposit.methodLabel],
    ['Gateway Reference', deposit.paymentRef],
    ['USD Equivalent Credit', `USD ${deposit.amountUsd.toFixed(2)}`],
  ];

  detailRows.forEach(([k, v], idx) => {
    doc.setFillColor(idx % 2 === 0 ? 255 : 248, idx % 2 === 0 ? 255 : 250, idx % 2 === 0 ? 255 : 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.24);
    doc.rect(marginX, y, contentWidth, 8.4, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(71, 85, 105);
    safeText(doc, k, marginX + 4, y + 5.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(0, 2, 110);
    safeText(doc, v, pageWidth - marginX - 4, y + 5.5, 'right');
    y += 8.4;
  });

  // Verification Barcode Footer Box
  const secY = pageHeight - 40;
  doc.setFillColor(240, 253, 250);
  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(0.35);
  doc.roundedRect(marginX, secY, contentWidth, 22, 2.2, 2.2, 'FD');
  drawGeometricVerificationGrid(doc, marginX + 3.2, secY + 3.0, 16, receiptNo);
  drawSecurityBarcode(doc, marginX + 23, secY + 4.2, 62, 9.2, receiptNo);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(0, 2, 110);
  safeText(doc, 'AVAILABLE FOR INSTANT TICKET ISSUANCE', pageWidth - marginX - 4, secY + 7.5, 'right');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  safeText(
    doc,
    'Use Main Balance directly inside checkout to confirm flights, hotels & packages.',
    pageWidth - marginX - 4,
    secY + 12.2,
    'right',
  );
  safeText(
    doc,
    `Support: ${agencyPhone} | ${agencyEmail}`,
    pageWidth - marginX - 4,
    secY + 16.5,
    'right',
  );

  drawReceiptFooter(doc, pageWidth, pageHeight, agencyName, receiptNo);

  const depositPreview: PdfPreviewData = {
    title: depTitle,
    subtitle: `Main Balance Advance Deposit · ${deposit.methodLabel}`,
    badge: isPendingDeposit ? 'PROCESSING REVIEW' : 'DEPOSIT CREDITED',
    amountLabel: isPendingDeposit ? 'Submitted Deposit' : 'Deposited Amount',
    amountValue: isPendingDeposit ? `${fmt(deposit.amountUsd)} (Pending)` : `+ ${fmt(deposit.amountUsd)}`,
    fields: [
      { label: 'Receipt Number', value: receiptNo },
      { label: 'Wallet Tx ID', value: deposit.txId.toUpperCase() },
      { label: 'Account Holder', value: payer?.name || 'Traveler Account' },
      { label: 'Account Email', value: payer?.email || 'Registered Member' },
      { label: 'Payment Channel', value: deposit.methodLabel },
      { label: 'Gateway Reference', value: deposit.paymentRef },
      { label: 'Current Balance', value: fmt(deposit.balanceBefore) },
      {
        label: isPendingDeposit ? 'Status' : 'New Main Balance',
        value: isPendingDeposit ? 'Awaiting Admin/Manager Confirmation' : fmt(deposit.balanceAfter),
      },
    ],
    footerNote: isPendingDeposit
      ? 'Held in Processing · Balance will be added after Admin or Operations Manager confirms TrxID & slip.'
      : 'Credited to MTI Main Balance · Available immediately for booking checkout',
  };

  await deliverPdfDocument(doc, {
    fileName: safeFile,
    title: depTitle,
    subtitle: isPendingDeposit
      ? `Pending Verification (${fmt(deposit.amountUsd)}) via ${deposit.methodLabel}`
      : `Credited +${fmt(deposit.amountUsd)} via ${deposit.methodLabel}`,
    kind: 'deposit',
    preferPrint: payer?.preferPrint,
    preview: depositPreview,
  });
  } catch (err) {
    notifyPdfError(
      depTitle,
      err instanceof Error ? err.message : 'Unable to generate Deposit E-Receipt PDF.',
    );
    throw err;
  }
}
