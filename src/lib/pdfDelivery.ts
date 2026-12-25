import type { Booking, BusinessSettings } from './types.ts';

type JsPdfInstance = InstanceType<typeof import('jspdf').jsPDF>;

export type PdfDocumentKind = 'receipt' | 'deposit' | 'eticket' | 'booking';

export interface PdfPreviewField {
  label: string;
  value: string;
}

export interface PdfHotelPreviewMeta {
  hotelName: string;
  starRating: number;
  city: string;
  address?: string;
  checkIn: string;
  checkInTime: string;
  checkOut: string;
  checkOutTime: string;
  nights: number;
  rooms: number;
  roomCategory: string;
  mealPlan: string;
  voucherNo: string;
  couponCode?: string;
  isConfirmed: boolean;
}

export interface PdfPreviewData {
  title: string;
  subtitle: string;
  badge: string;
  amountLabel?: string;
  amountValue?: string;
  fields: PdfPreviewField[];
  footerNote?: string;
  hotelMeta?: PdfHotelPreviewMeta;
}

export interface PdfOverlayState {
  status: 'idle' | 'preparing' | 'ready' | 'error';
  id: string;
  fileName: string;
  title: string;
  subtitle: string;
  kind: PdfDocumentKind;
  blob?: Blob;
  blobUrl?: string;
  dataUri?: string;
  preview?: PdfPreviewData;
  serverDownloadUrl?: string | null;
  serverInlineUrl?: string | null;
  serverPrintUrl?: string | null;
  preferPrint?: boolean;
  nativePrintAttempted?: boolean;
  nativePrintBlocked?: boolean;
  errorMessage?: string;
  createdAt: number;
}

export interface PdfDeliveryMeta {
  fileName: string;
  title: string;
  subtitle: string;
  kind: PdfDocumentKind;
  preferPrint?: boolean;
  preview?: PdfPreviewData;
}

const PDF_OVERLAY_EVENT = 'mti:pdf-overlay';

let currentOverlayState: PdfOverlayState = {
  status: 'idle',
  id: '',
  fileName: '',
  title: '',
  subtitle: '',
  kind: 'receipt',
  createdAt: 0,
};

const activeBlobUrls: string[] = [];

function trackBlobUrl(url: string) {
  activeBlobUrls.push(url);
  if (activeBlobUrls.length > 8) {
    const old = activeBlobUrls.shift();
    if (old) {
      try {
        URL.revokeObjectURL(old);
      } catch {
        // ignore
      }
    }
  }
}

function sanitizePdfFilename(raw: string): string {
  const cleaned = (raw || 'MTI-Document.pdf')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!cleaned) return 'MTI-Document.pdf';
  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
}

function escapeHtmlClient(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function emitOverlayState(next: PdfOverlayState) {
  currentOverlayState = next;
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<PdfOverlayState>(PDF_OVERLAY_EVENT, { detail: next }));
}

export function getCurrentPdfOverlayState(): PdfOverlayState {
  return currentOverlayState;
}

export function closePdfOverlay() {
  emitOverlayState({
    ...currentOverlayState,
    status: 'idle',
  });
}

export function subscribePdfOverlay(listener: (state: PdfOverlayState) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const custom = ev as CustomEvent<PdfOverlayState>;
    if (custom.detail) listener(custom.detail);
  };
  window.addEventListener(PDF_OVERLAY_EVENT, handler);
  return () => window.removeEventListener(PDF_OVERLAY_EVENT, handler);
}

export function notifyPdfPreparing(meta: {
  title: string;
  subtitle: string;
  kind: PdfDocumentKind;
  fileName?: string;
  preferPrint?: boolean;
  preview?: PdfPreviewData;
}) {
  if (typeof window === 'undefined') return;
  emitOverlayState({
    status: 'preparing',
    id: `pdf_${Date.now()}`,
    fileName: sanitizePdfFilename(meta.fileName || 'MTI-Document.pdf'),
    title: meta.title,
    subtitle: meta.subtitle,
    kind: meta.kind,
    preferPrint: meta.preferPrint,
    preview: meta.preview,
    createdAt: Date.now(),
  });
}

export function notifyPdfError(title: string, errorMessage: string) {
  if (typeof window === 'undefined') return;
  emitOverlayState({
    ...currentOverlayState,
    status: 'error',
    title,
    errorMessage,
    createdAt: Date.now(),
  });
}

export function triggerAnchorDownload(href: string, fileName: string, openInNewTab = false): boolean {
  if (typeof document === 'undefined' || !href) return false;
  try {
    const a = document.createElement('a');
    a.href = href;
    if (!openInNewTab) {
      a.download = fileName;
    } else {
      a.target = '_blank';
      a.download = fileName;
    }
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    window.setTimeout(() => {
      try {
        a.remove();
      } catch {
        // ignore
      }
    }, 1000);
    return true;
  } catch {
    return false;
  }
}

async function stagePdfOnServer(
  fileName: string,
  dataUri: string,
  preview?: PdfPreviewData,
): Promise<{ downloadUrl: string; inlineUrl: string; printUrl: string | null } | null> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch('/api/pdf-stage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName, pdfBase64: dataUri, preview }),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      ok?: boolean;
      downloadUrl?: string;
      inlineUrl?: string;
      printUrl?: string;
    };
    if (json?.ok && json.downloadUrl && json.inlineUrl) {
      return {
        downloadUrl: json.downloadUrl,
        inlineUrl: json.inlineUrl,
        printUrl: json.printUrl || null,
      };
    }
    return null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export function buildPrintableHtmlFromPreview(preview: PdfPreviewData): string {
  const rowsHtml = preview.fields
    .map(
      (f) => `
        <div class="field-card">
          <div class="field-lbl">${escapeHtmlClient(f.label)}</div>
          <div class="field-val">${escapeHtmlClient(f.value)}</div>
        </div>`,
    )
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtmlClient(preview.title)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .sheet {
      width: 100%;
      background: #ffffff;
      border-radius: 14px;
      overflow: hidden;
      border: 1px solid #cbd5e1;
    }
    .ribbon {
      height: 7px;
      background: linear-gradient(90deg, #00026e, #2563eb, #0ea5e9, #10b981, #fccd03, #f59e0b);
    }
    .hero {
      background: linear-gradient(125deg, #00026e 0%, #1d4ed8 58%, #0d9488 100%);
      color: #ffffff;
      padding: 18px 22px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 14px;
    }
    .badge {
      display: inline-block;
      background: #fccd03;
      color: #00026e;
      font-size: 10px;
      font-weight: 800;
      padding: 4px 10px;
      border-radius: 999px;
      letter-spacing: 0.05em;
      text-transform: uppercase;
    }
    .hero h1 { margin: 8px 0 4px; font-size: 19px; line-height: 1.25; }
    .hero p { margin: 0; font-size: 12px; color: #e0f2fe; }
    .amt-box {
      background: rgba(255,255,255,0.14);
      border: 1px solid rgba(255,255,255,0.35);
      border-radius: 12px;
      padding: 10px 14px;
      text-align: right;
      flex-shrink: 0;
    }
    .amt-box .lbl { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #fde047; }
    .amt-box .val { font-size: 18px; font-weight: 900; margin-top: 2px; color: #ffffff; }
    .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      padding: 18px 22px;
    }
    .field-card {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 10px 12px;
      break-inside: avoid;
    }
    .field-lbl {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      color: #64748b;
      letter-spacing: 0.04em;
    }
    .field-val {
      margin-top: 3px;
      font-size: 13px;
      font-weight: 700;
      color: #00026e;
      word-break: break-word;
    }
    .footer-note {
      margin: 0 22px 18px;
      padding: 11px 14px;
      border-radius: 10px;
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      font-size: 11px;
      color: #065f46;
      font-weight: 600;
    }
    .brand-foot {
      border-top: 1px solid #e2e8f0;
      padding: 10px 22px;
      font-size: 10px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
    }
    .hotel-timeline {
      margin: 14px 22px 0;
      border-radius: 12px;
      border: 1px solid #99f6e4;
      background: linear-gradient(135deg, #f0fdfa 0%, #eff6ff 55%, #fffbeb 100%);
      padding: 12px 16px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    .hotel-col-label { font-size: 9px; font-weight: 800; color: #0f766e; text-transform: uppercase; letter-spacing: 0.05em; }
    .hotel-col-val { font-size: 13px; font-weight: 800; color: #00026e; margin-top: 2px; }
    .hotel-col-sub { font-size: 10px; font-weight: 600; color: #475569; }
    .hotel-mid-pill {
      background: #00026e;
      color: #fccd03;
      border-radius: 999px;
      padding: 5px 12px;
      font-size: 11px;
      font-weight: 800;
      white-space: nowrap;
    }
  </style>
</head>
<body>
  <main class="sheet">
    <div class="ribbon"></div>
    <div class="hero">
      <div>
        <span class="badge">${escapeHtmlClient(preview.badge)}</span>
        <h1>${escapeHtmlClient(preview.title)}</h1>
        <p>${escapeHtmlClient(preview.subtitle)}</p>
      </div>
      ${
        preview.amountValue
          ? `<div class="amt-box"><div class="lbl">${escapeHtmlClient(preview.amountLabel || 'Amount')}</div><div class="val">${escapeHtmlClient(preview.amountValue)}</div></div>`
          : ''
      }
    </div>
    ${
      preview.hotelMeta
        ? `<div class="hotel-timeline">
            <div>
              <div class="hotel-col-label">Check-In</div>
              <div class="hotel-col-val">${escapeHtmlClient(preview.hotelMeta.checkIn)}</div>
              <div class="hotel-col-sub">From ${escapeHtmlClient(preview.hotelMeta.checkInTime)}</div>
            </div>
            <div class="hotel-mid-pill">${escapeHtmlClient(`${preview.hotelMeta.nights} Night(s) · ${preview.hotelMeta.rooms} Room(s)`)}</div>
            <div style="text-align:right;">
              <div class="hotel-col-label">Check-Out</div>
              <div class="hotel-col-val">${escapeHtmlClient(preview.hotelMeta.checkOut)}</div>
              <div class="hotel-col-sub">Until ${escapeHtmlClient(preview.hotelMeta.checkOutTime)}</div>
            </div>
          </div>`
        : ''
    }
    <div class="grid">${rowsHtml}</div>
    ${
      preview.footerNote
        ? `<div class="footer-note">${escapeHtmlClient(preview.footerNote)}</div>`
        : ''
    }
    <div class="brand-foot">
      <span>Maliha Travels International (MTI) · Verified Travel Document</span>
      <span>Printed ${escapeHtmlClient(new Date().toLocaleDateString('en-GB'))}</span>
    </div>
  </main>
</body>
</html>`;
}

export function printPreviewHtml(preview: PdfPreviewData): {
  attempted: boolean;
  likelyBlocked: boolean;
} {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { attempted: false, likelyBlocked: true };
  }

  let printFrame: HTMLIFrameElement | null = null;
  try {
    printFrame = document.createElement('iframe');
    printFrame.setAttribute('aria-hidden', 'true');
    printFrame.style.position = 'fixed';
    printFrame.style.left = '-9999px';
    printFrame.style.top = '0';
    printFrame.style.width = '820px';
    printFrame.style.height = '1100px';
    printFrame.style.border = '0';
    document.body.appendChild(printFrame);

    const pDoc = printFrame.contentDocument || printFrame.contentWindow?.document;
    const frameWin = printFrame.contentWindow;
    if (!pDoc || !frameWin) {
      printFrame.remove();
      return { attempted: false, likelyBlocked: true };
    }

    pDoc.open();
    pDoc.write(buildPrintableHtmlFromPreview(preview));
    pDoc.close();

    let sawAfterPrint = false;
    const onAfter = () => {
      sawAfterPrint = true;
    };
    frameWin.addEventListener('afterprint', onAfter);
    window.addEventListener('afterprint', onAfter);

    frameWin.focus();
    const t0 = Date.now();
    frameWin.print();
    const elapsed = Date.now() - t0;

    frameWin.removeEventListener('afterprint', onAfter);
    window.removeEventListener('afterprint', onAfter);

    window.setTimeout(() => {
      try {
        printFrame?.remove();
      } catch {
        // ignore
      }
    }, 3000);

    return { attempted: true, likelyBlocked: !sawAfterPrint && elapsed < 75 };
  } catch {
    try {
      printFrame?.remove();
    } catch {
      // ignore
    }
    return { attempted: false, likelyBlocked: true };
  }
}

export function printPdfIframeUrl(url: string): { attempted: boolean; blocked: boolean } {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { attempted: false, blocked: true };
  }
  const nav = typeof navigator !== 'undefined' ? (navigator as { pdfViewerEnabled?: boolean }) : undefined;
  if (nav && nav.pdfViewerEnabled === false) {
    return { attempted: false, blocked: true };
  }

  let iframe: HTMLIFrameElement | null = null;
  try {
    iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '1px';
    iframe.style.height = '1px';
    iframe.style.opacity = '0.01';
    iframe.style.pointerEvents = 'none';
    iframe.style.border = '0';
    iframe.src = url;
    document.body.appendChild(iframe);

    const frameWin = iframe.contentWindow;
    iframe.onload = () => {
      try {
        frameWin?.focus();
        frameWin?.print();
      } catch {
        // ignore
      }
      window.setTimeout(() => {
        try {
          iframe?.remove();
        } catch {
          // ignore
        }
      }, 4000);
    };
    return { attempted: true, blocked: false };
  } catch {
    try {
      iframe?.remove();
    } catch {
      // ignore
    }
    return { attempted: false, blocked: true };
  }
}

export function printHtmlTargetElement(targetEl?: HTMLElement | null, docTitle = 'MTI Document'): {
  attempted: boolean;
  likelyBlocked: boolean;
} {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { attempted: false, likelyBlocked: true };
  }

  const candidate =
    targetEl ||
    (document.querySelector('[data-mti-printable="true"]') as HTMLElement | null);

  if (candidate) {
    let printFrame: HTMLIFrameElement | null = null;
    try {
      printFrame = document.createElement('iframe');
      printFrame.setAttribute('aria-hidden', 'true');
      printFrame.style.position = 'fixed';
      printFrame.style.left = '-9999px';
      printFrame.style.top = '0';
      printFrame.style.width = '820px';
      printFrame.style.height = '1100px';
      printFrame.style.border = '0';
      document.body.appendChild(printFrame);

      const pDoc = printFrame.contentDocument || printFrame.contentWindow?.document;
      if (pDoc) {
        const styleNodes = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
          .map((el) => el.outerHTML)
          .join('\n');
        const clone = candidate.cloneNode(true) as HTMLElement;
        clone.querySelectorAll('.print\\:hidden, [data-no-print="true"]').forEach((el) => el.remove());
        clone.style.maxHeight = 'none';
        clone.style.overflow = 'visible';
        clone.style.position = 'static';
        clone.style.width = '100%';
        clone.style.boxShadow = 'none';

        pDoc.open();
        pDoc.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtmlClient(docTitle)}</title>
  ${styleNodes}
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    html, body {
      background: #ffffff !important;
      color: #0f172a !important;
      height: auto !important;
      overflow: visible !important;
      margin: 0 !important;
      padding: 0 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .print\\:hidden { display: none !important; }
  </style>
</head>
<body>
  <div id="mti-print-root" style="padding: 8px; background: #fff;"></div>
</body>
</html>`);
        pDoc.close();
        const mount = pDoc.getElementById('mti-print-root');
        if (mount) {
          mount.appendChild(pDoc.importNode(clone, true));
        }

        const frameWin = printFrame.contentWindow;
        let sawAfterPrint = false;
        const onAfter = () => {
          sawAfterPrint = true;
        };
        frameWin?.addEventListener('afterprint', onAfter);
        window.addEventListener('afterprint', onAfter);

        frameWin?.focus();
        const t0 = Date.now();
        frameWin?.print();
        const elapsed = Date.now() - t0;

        frameWin?.removeEventListener('afterprint', onAfter);
        window.removeEventListener('afterprint', onAfter);

        window.setTimeout(() => {
          try {
            printFrame?.remove();
          } catch {
            // ignore
          }
        }, 3000);

        const likelyBlocked = !sawAfterPrint && elapsed < 75;
        return { attempted: true, likelyBlocked };
      }
    } catch {
      try {
        printFrame?.remove();
      } catch {
        // ignore
      }
    }
  }

  let sawAfterPrint = false;
  const onAfter = () => {
    sawAfterPrint = true;
  };
  window.addEventListener('afterprint', onAfter);
  try {
    const t0 = Date.now();
    window.print();
    const elapsed = Date.now() - t0;
    window.removeEventListener('afterprint', onAfter);
    return { attempted: true, likelyBlocked: !sawAfterPrint && elapsed < 75 };
  } catch {
    window.removeEventListener('afterprint', onAfter);
    return { attempted: false, likelyBlocked: true };
  }
}

function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2,
): string[] {
  const clean = String(text || '').trim();
  if (!clean) return [''];
  const words = clean.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      cur = test;
    } else {
      if (cur) lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  if (lines.length <= maxLines) return lines;
  const trimmed = lines.slice(0, maxLines);
  const last = trimmed[maxLines - 1];
  trimmed[maxLines - 1] = last.length > 3 ? `${last.slice(0, -3)}...` : last;
  return trimmed;
}

export async function renderSlipPngFile(
  preview: PdfPreviewData,
  pdfFileName: string,
): Promise<{ blob: Blob; dataUrl: string; fileName: string } | null> {
  if (typeof document === 'undefined') return null;
  try {
    const width = 1000;
    const padX = 40;
    const gap = 24;
    const colW = (width - padX * 2 - gap) / 2;
    const fields = preview.fields.slice(0, 14);
    const rows = Math.max(1, Math.ceil(fields.length / 2));
    const cardH = 108;
    const heroH = 216;
    const footerBoxH = preview.footerNote ? 88 : 0;
    const totalH = Math.max(
      700,
      12 + heroH + 34 + rows * (cardH + 18) + (footerBoxH ? footerBoxH + 20 : 0) + 74,
    );

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = totalH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // White sheet background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, totalH);

    // Top rainbow spectrum bar
    const stops = ['#00026E', '#2563EB', '#0EA5E9', '#10B981', '#FCCD03', '#F59E0B'];
    const segW = width / stops.length;
    stops.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(i * segW, 0, segW + 2, 12);
    });

    // Hero navy -> blue -> teal gradient
    const heroGrad = ctx.createLinearGradient(0, 12, width, heroH + 12);
    heroGrad.addColorStop(0, '#00026E');
    heroGrad.addColorStop(0.58, '#1D4ED8');
    heroGrad.addColorStop(1, '#0D9488');
    ctx.fillStyle = heroGrad;
    ctx.fillRect(0, 12, width, heroH);

    // Gold bottom accent under hero
    ctx.fillStyle = '#FCCD03';
    ctx.fillRect(0, 12 + heroH - 6, width, 6);

    // Badge pill
    ctx.font = '800 18px sans-serif';
    const badgeTxt = preview.badge.toUpperCase();
    const badgeW = Math.min(460, ctx.measureText(badgeTxt).width + 38);
    ctx.fillStyle = '#FCCD03';
    ctx.beginPath();
    ctx.roundRect(padX, 36, badgeW, 34, 17);
    ctx.fill();
    ctx.fillStyle = '#00026E';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeTxt, padX + 19, 53);

    // Hero title + subtitle
    const titleMaxW = preview.amountValue ? 560 : width - padX * 2;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 32px sans-serif';
    const titleLines = wrapCanvasLines(ctx, preview.title, titleMaxW, 2);
    let ty = 104;
    titleLines.forEach((ln) => {
      ctx.fillText(ln, padX, ty);
      ty += 38;
    });

    ctx.fillStyle = '#E0F2FE';
    ctx.font = '600 20px sans-serif';
    const subLines = wrapCanvasLines(ctx, preview.subtitle, titleMaxW, 1);
    ctx.fillText(subLines[0] || '', padX, Math.min(188, ty + 8));

    // Amount card on right
    if (preview.amountValue) {
      const boxW = 300;
      const boxX = width - padX - boxW;
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.strokeStyle = 'rgba(255,255,255,0.42)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(boxX, 52, boxW, 118, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FDE047';
      ctx.font = '800 17px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText((preview.amountLabel || 'TOTAL AMOUNT').toUpperCase(), boxX + boxW - 22, 84);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '900 34px sans-serif';
      const amtLines = wrapCanvasLines(ctx, preview.amountValue, boxW - 36, 1);
      ctx.fillText(amtLines[0] || preview.amountValue, boxX + boxW - 22, 132);
      ctx.textAlign = 'left';
    }

    // 2-column field grid
    let curY = 12 + heroH + 30;
    fields.forEach((field, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const fx = padX + col * (colW + gap);
      const fy = curY + row * (cardH + 18);

      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(fx, fy, colW, cardH, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#64748B';
      ctx.font = '800 16px sans-serif';
      ctx.fillText(field.label.toUpperCase(), fx + 20, fy + 28);

      ctx.fillStyle = '#00026E';
      ctx.font = '700 22px sans-serif';
      const valLines = wrapCanvasLines(ctx, field.value || 'N/A', colW - 40, 2);
      let vy = fy + 60;
      valLines.forEach((ln) => {
        ctx.fillText(ln, fx + 20, vy);
        vy += 26;
      });
    });

    curY += rows * (cardH + 18) + 8;

    // Footer status note
    if (preview.footerNote) {
      ctx.fillStyle = '#ECFDF5';
      ctx.strokeStyle = '#6EE7B7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(padX, curY, width - padX * 2, footerBoxH, 14);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#065F46';
      ctx.font = '700 20px sans-serif';
      const fLines = wrapCanvasLines(ctx, preview.footerNote, width - padX * 2 - 40, 2);
      let fy = curY + 34;
      fLines.forEach((ln) => {
        ctx.fillText(ln, padX + 20, fy);
        fy += 28;
      });
      curY += footerBoxH + 20;
    }

    // Bottom verification line
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX, totalH - 54);
    ctx.lineTo(width - padX, totalH - 54);
    ctx.stroke();

    ctx.fillStyle = '#475569';
    ctx.font = '600 17px sans-serif';
    ctx.fillText('Maliha Travels International (MTI) · Verified Travel Document', padX, totalH - 26);

    const dataUrl = canvas.toDataURL('image/png');
    const pngName = pdfFileName.replace(/\.pdf$/i, '') + '.png';
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), 'image/png'));
    if (!blob) return null;
    return { blob, dataUrl, fileName: pngName };
  } catch {
    return null;
  }
}

export async function deliverPdfDocument(doc: JsPdfInstance, meta: PdfDeliveryMeta): Promise<void> {
  // Always safe in Node.js unit tests
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }

  const fileName = sanitizePdfFilename(meta.fileName);
  const blob = doc.output('blob');
  const blobUrl = URL.createObjectURL(blob);
  trackBlobUrl(blobUrl);
  const dataUri = doc.output('datauristring');
  const opId = `pdf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  // 1. Trigger immediate blob download if permitted by browser when not print-only
  if (!meta.preferPrint) {
    triggerAnchorDownload(blobUrl, fileName);
  }

  // 2. Stage real HTTP endpoints (/api/pdf-file/:token and /api/pdf-print/:token)
  const staged = await stagePdfOnServer(fileName, dataUri, meta.preview);

  // 3. For print requests, prefer crisp HTML print (works reliably vs blank PDF iframes)
  let nativePrintBlocked = false;
  let nativePrintAttempted = false;
  if (meta.preferPrint) {
    const res = meta.preview
      ? printPreviewHtml(meta.preview)
      : printHtmlTargetElement(null, meta.title);
    nativePrintAttempted = res.attempted;
    nativePrintBlocked = res.likelyBlocked;
  }

  emitOverlayState({
    status: 'ready',
    id: opId,
    fileName,
    title: meta.title,
    subtitle: meta.subtitle,
    kind: meta.kind,
    blob,
    blobUrl,
    dataUri,
    preview: meta.preview,
    serverDownloadUrl: staged?.downloadUrl ?? null,
    serverInlineUrl: staged?.inlineUrl ?? null,
    serverPrintUrl: staged?.printUrl ?? null,
    preferPrint: meta.preferPrint,
    nativePrintAttempted,
    nativePrintBlocked,
    createdAt: Date.now(),
  });
}

export interface SmartPrintOptions {
  title?: string;
  booking?: Booking;
  settings?: Pick<
    BusinessSettings,
    | 'companyName'
    | 'brandShortName'
    | 'officeAddress1'
    | 'supportPhone'
    | 'supportEmail'
    | 'defaultCurrency'
    | 'exchangeRateBdt'
  >;
  currency?: string;
  mode?: 'receipt' | 'ticket';
  withPrice?: boolean;
  forceShowUnmasked?: boolean;
  printableElement?: HTMLElement | null;
}

export async function triggerSmartPrint(options: SmartPrintOptions = {}): Promise<void> {
  if (typeof window === 'undefined') return;

  const docTitle =
    options.title ||
    (options.mode === 'receipt' ? 'MTI Official Money E-Receipt' : 'MTI Travel Voucher / E-Ticket');

  const res = printHtmlTargetElement(options.printableElement, docTitle);

  // If native print dialog appeared cleanly (desktop browser not inside blocked sandbox), we're done!
  if (!res.likelyBlocked) {
    return;
  }

  // When running inside a sandboxed iframe / Android WebView where window.print() is suppressed,
  // generate the PDF + structured preview + unsandboxed /api/pdf-print/:token view!
  if (options.booking && options.settings) {
    if (options.mode === 'receipt') {
      const { downloadPaymentReceiptPdf } = await import('./receiptPdf.ts');
      await downloadPaymentReceiptPdf(options.booking, options.settings, {
        displayCurrency: options.currency,
        exchangeRateBdt: options.settings.exchangeRateBdt || 120,
        preferPrint: true,
      });
      return;
    }
    const { downloadETicketPdf } = await import('./eticketPdf.ts');
    await downloadETicketPdf(options.booking, options.settings, {
      withPrice: options.withPrice ?? true,
      forceShowUnmasked: options.forceShowUnmasked,
      displayCurrency: options.currency,
      exchangeRateBdt: options.settings.exchangeRateBdt || 120,
      preferPrint: true,
    });
    return;
  }

  emitOverlayState({
    status: 'ready',
    id: `print_${Date.now()}`,
    fileName: 'MTI-Print-Document.pdf',
    title: docTitle,
    subtitle: 'Browser preview blocked automatic print dialog — use Print or Save PDF below.',
    kind: options.mode === 'receipt' ? 'receipt' : 'booking',
    preferPrint: true,
    nativePrintAttempted: true,
    nativePrintBlocked: true,
    createdAt: Date.now(),
  });
}

export const MTI_BRAND_LOGO_URL = '/assets/aistudio/file_0000000061f08208baf928e3d3de02f1_0a1a4fb9.png';
export const MTI_BRAND_LOGO_ASPECT = 1536 / 1024;

export interface MtiBrandLogoAsset {
  dataUrl: string;
  format: 'JPEG' | 'PNG';
  width: number;
  height: number;
}

let cachedMtiLogoAssetPromise: Promise<MtiBrandLogoAsset | null> | null = null;

export function computeContainFitRect(
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  imgW: number,
  imgH: number,
  align: 'left' | 'center' | 'right' = 'left',
): { x: number; y: number; w: number; h: number } {
  const safeBoxW = Math.max(1, boxW);
  const safeBoxH = Math.max(1, boxH);
  const safeRatio = imgW > 0 && imgH > 0 ? imgW / imgH : MTI_BRAND_LOGO_ASPECT;
  const boxRatio = safeBoxW / safeBoxH;

  let drawW = safeBoxW;
  let drawH = safeBoxH;
  if (safeRatio > boxRatio) {
    drawW = safeBoxW;
    drawH = safeBoxW / safeRatio;
  } else {
    drawH = safeBoxH;
    drawW = safeBoxH * safeRatio;
  }

  const x =
    align === 'right'
      ? boxX + (safeBoxW - drawW)
      : align === 'center'
        ? boxX + (safeBoxW - drawW) / 2
        : boxX;
  const y = boxY + (safeBoxH - drawH) / 2;

  return { x, y, w: drawW, h: drawH };
}

export async function loadMtiBrandLogoDataUrl(): Promise<MtiBrandLogoAsset | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  if (cachedMtiLogoAssetPromise) return cachedMtiLogoAssetPromise;

  cachedMtiLogoAssetPromise = (async () => {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.crossOrigin = 'anonymous';
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to load MTI brand logo'));
        el.src = MTI_BRAND_LOGO_URL;
      });

      const natW = img.naturalWidth || 1536;
      const natH = img.naturalHeight || 1024;
      const maxDimW = 720;
      const scale = Math.min(1, maxDimW / Math.max(1, natW));
      const targetW = Math.max(1, Math.round(natW * scale));
      const targetH = Math.max(1, Math.round(natH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.93);
      if (dataUrl && dataUrl.startsWith('data:image/jpeg')) {
        return { dataUrl, format: 'JPEG', width: targetW, height: targetH };
      }
      const pngUrl = canvas.toDataURL('image/png');
      return { dataUrl: pngUrl, format: 'PNG', width: targetW, height: targetH };
    } catch {
      cachedMtiLogoAssetPromise = null;
      return null;
    }
  })();

  return cachedMtiLogoAssetPromise;
}

export function drawMtiBrandLogoInPdf(
  doc: JsPdfInstance,
  boxX: number,
  boxY: number,
  boxW: number,
  boxH: number,
  logoAsset?: MtiBrandLogoAsset | null,
  options?: {
    align?: 'left' | 'center' | 'right';
    whiteBackdrop?: boolean;
  },
): { x: number; y: number; w: number; h: number } {
  const align = options?.align ?? 'left';
  if (logoAsset?.dataUrl) {
    const rect = computeContainFitRect(
      boxX,
      boxY,
      boxW,
      boxH,
      logoAsset.width,
      logoAsset.height,
      align,
    );
    if (options?.whiteBackdrop) {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(rect.x - 0.6, rect.y - 0.6, rect.w + 1.2, rect.h + 1.2, 1.4, 1.4, 'F');
    }
    try {
      doc.addImage(
        logoAsset.dataUrl,
        logoAsset.format,
        rect.x,
        rect.y,
        rect.w,
        rect.h,
        'mti_brand_logo',
        'FAST',
      );
      return rect;
    } catch {
      // Fall through to clean vector fallback
    }
  }

  const rect = computeContainFitRect(boxX, boxY, boxW, boxH, 1536, 1024, align);
  doc.setFillColor(0, 2, 110);
  doc.setDrawColor(252, 205, 3);
  doc.setLineWidth(0.45);
  doc.roundedRect(rect.x, rect.y, rect.w, rect.h, 2.0, 2.0, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(Math.max(8, Math.min(13, rect.h * 0.68)));
  doc.setTextColor(255, 255, 255);
  doc.text('MTI', rect.x + rect.w / 2, rect.y + rect.h * 0.66, { align: 'center' });
  return rect;
}

