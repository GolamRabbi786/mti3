import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ExternalLink, FileText, Loader2, ZoomIn, ZoomOut } from 'lucide-react';
import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

if (typeof window !== 'undefined' && GlobalWorkerOptions) {
  GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

interface PdfCanvasFrameProps {
  /** Direct PDF URL (HTTP/HTTPS, blob:, or data:application/pdf;base64,...) */
  src?: string;
  /** Optional raw Blob (avoids re-fetching inside Android WebView) */
  blob?: Blob | null;
  title?: string;
  className?: string;
  fallbackHref?: string;
  onFallbackClick?: () => void;
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binStr = atob(base64.replace(/\s+/g, ''));
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return bytes;
}

/**
 * Renders every PDF page as crisp high-DPI canvas images using pdf.js.
 * Works natively inside Android WebView (APK), iOS Safari, Windows .exe,
 * and Desktop browsers where <iframe> PDF viewers render blank.
 */
export function PdfCanvasFrame({
  src,
  blob,
  title = 'PDF Document',
  className = '',
  fallbackHref,
  onFallbackClick,
}: PdfCanvasFrameProps) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [pageCount, setPageCount] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [docObj, setDocObj] = useState<PDFDocumentProxy | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasHostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    let activeLoadingTask: ReturnType<typeof getDocument> | null = null;

    async function loadPdf() {
      if (!blob && !src) {
        setStatus('error');
        setErrorMsg('No PDF document source provided.');
        return;
      }
      setStatus('loading');
      setErrorMsg('');
      setPageCount(0);
      setDocObj(null);

      try {
        let dataBytes: Uint8Array;
        if (blob) {
          dataBytes = new Uint8Array(await blob.arrayBuffer());
        } else if (src && src.startsWith('data:')) {
          dataBytes = dataUrlToUint8Array(src);
        } else if (src) {
          const resp = await fetch(src, { credentials: 'include' });
          if (!resp.ok) {
            throw new Error(`Unable to fetch PDF (${resp.status}).`);
          }
          dataBytes = new Uint8Array(await resp.arrayBuffer());
        } else {
          throw new Error('Missing PDF data.');
        }

        if (cancelled) return;

        const loadingTask = getDocument({ data: dataBytes });
        activeLoadingTask = loadingTask;
        const activeDoc = await loadingTask.promise;
        if (cancelled) {
          void loadingTask.destroy().catch(() => undefined);
          return;
        }
        setDocObj(activeDoc);
        setPageCount(activeDoc.numPages);
        setStatus('ready');
      } catch (err) {
        if (!cancelled) {
          setStatus('error');
          setErrorMsg(
            err instanceof Error && err.message
              ? err.message
              : 'Could not render this PDF frame on your device.',
          );
        }
      }
    }

    void loadPdf();

    return () => {
      cancelled = true;
      if (activeLoadingTask) {
        void activeLoadingTask.destroy().catch(() => undefined);
      }
    };
  }, [src, blob]);

  useEffect(() => {
    if (status !== 'ready' || !docObj || !canvasHostRef.current) return;
    let cancelled = false;
    const host = canvasHostRef.current;

    async function renderPages() {
      host.innerHTML = '';
      const hostWidth = Math.max(260, (containerRef.current?.clientWidth || 560) - 24);
      const dpr = Math.min(2.25, Math.max(1.25, window.devicePixelRatio || 1.5));

      for (let pageNum = 1; pageNum <= docObj!.numPages; pageNum++) {
        if (cancelled) return;
        const page = await docObj!.getPage(pageNum);
        const baseViewport = page.getViewport({ scale: 1 });
        const fitScale = (hostWidth / baseViewport.width) * zoom;
        const viewport = page.getViewport({ scale: fitScale });

        const pageWrap = document.createElement('div');
        pageWrap.className =
          'relative rounded-lg overflow-hidden bg-white shadow-md border border-slate-200/90 mx-auto';
        pageWrap.style.width = `${Math.round(viewport.width)}px`;
        pageWrap.style.maxWidth = zoom <= 1 ? '100%' : 'none';

        const canvas = document.createElement('canvas');
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.round(viewport.width)}px`;
        canvas.style.height = `${Math.round(viewport.height)}px`;
        canvas.style.display = 'block';
        canvas.setAttribute('aria-label', `${title} — Page ${pageNum}`);

        const ctx = canvas.getContext('2d');
        if (!ctx) continue;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        pageWrap.appendChild(canvas);
        if (docObj!.numPages > 1) {
          const pill = document.createElement('span');
          pill.className =
            'absolute bottom-2 right-2 rounded-md bg-slate-900/75 text-white px-2 py-0.5 text-[10px] font-bold';
          pill.textContent = `Page ${pageNum} / ${docObj!.numPages}`;
          pageWrap.appendChild(pill);
        }

        host.appendChild(pageWrap);
        await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      }
    }

    void renderPages().catch((err) => {
      if (!cancelled) {
        setStatus('error');
        setErrorMsg(err instanceof Error ? err.message : 'PDF page rendering failed.');
      }
    });

    return () => {
      cancelled = true;
    };
  }, [status, docObj, zoom, title]);

  return (
    <div
      className={`rounded-xl border border-indigo-200/90 bg-slate-100/90 overflow-hidden flex flex-col ${className}`}
    >
      {/* Compact toolbar */}
      <div className="bg-gradient-to-r from-[#00026E] via-indigo-800 to-blue-700 text-white px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] shrink-0">
        <div className="inline-flex items-center gap-1.5 min-w-0 font-bold">
          <FileText className="h-3.5 w-3.5 text-[#FCCD03] shrink-0" />
          <span className="truncate">{title}</span>
          {status === 'ready' && pageCount > 0 && (
            <span className="rounded bg-white/15 px-1.5 py-0.5 text-[10px] font-extrabold text-[#FCCD03] shrink-0 tabular-nums">
              {pageCount} {pageCount === 1 ? 'Page' : 'Pages'}
            </span>
          )}
        </div>
        {status === 'ready' && (
          <div className="inline-flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.75, Math.round((z - 0.2) * 100) / 100))}
              className="rounded-md bg-white/15 hover:bg-white/25 p-1 text-white cursor-pointer"
              aria-label="Zoom out PDF"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="rounded-md bg-white/15 hover:bg-white/25 px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums cursor-pointer"
              title="Reset zoom"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.2) * 100) / 100))}
              className="rounded-md bg-white/15 hover:bg-white/25 p-1 text-white cursor-pointer"
              aria-label="Zoom in PDF"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Render viewport */}
      <div
        ref={containerRef}
        className="flex-1 min-h-[260px] max-h-[50dvh] overflow-auto p-3"
      >
        {status === 'loading' && (
          <div className="h-full min-h-[240px] flex flex-col items-center justify-center gap-2.5 text-center">
            <Loader2 className="h-7 w-7 text-[#00026E] animate-spin" />
            <p className="text-xs font-extrabold text-[#00026E]">Rendering PDF Frame…</p>
            <p className="text-[11px] text-slate-500">
              High-clarity preview works on Android APK, PC &amp; Mobile browsers
            </p>
          </div>
        )}

        {status === 'error' && (
          <div className="h-full min-h-[220px] flex flex-col items-center justify-center gap-2.5 text-center p-4">
            <AlertCircle className="h-7 w-7 text-rose-600" />
            <p className="text-xs font-extrabold text-rose-800">Could not load PDF preview</p>
            <p className="text-[11px] text-slate-600 max-w-sm">{errorMsg}</p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {onFallbackClick && (
                <button
                  type="button"
                  onClick={onFallbackClick}
                  className="rounded-lg bg-[#00026E] text-white px-3 py-1.5 text-[11px] font-bold cursor-pointer"
                >
                  Open Visual Slip
                </button>
              )}
              {fallbackHref && (
                <a
                  href={fallbackHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg bg-white border border-indigo-300 text-[#00026E] px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1 no-underline"
                >
                  <ExternalLink className="h-3 w-3" /> Open Full Tab
                </a>
              )}
            </div>
          </div>
        )}

        <div
          ref={canvasHostRef}
          className={status === 'ready' ? 'flex flex-col items-center gap-3' : 'hidden'}
        />
      </div>
    </div>
  );
}
