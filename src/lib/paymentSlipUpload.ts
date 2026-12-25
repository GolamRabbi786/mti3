import {
  MAX_PAYMENT_SLIP_DATA_URL_LENGTH,
  sanitizePaymentSlipDataUrl,
  validatePaymentSlipFileInput,
} from './businessLogic';

export interface ProcessedPaymentSlip {
  dataUrl: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected slip file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read payment slip file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode uploaded image slip.'));
    img.src = src;
  });
}

export async function readAndCompressPaymentSlip(file: File): Promise<ProcessedPaymentSlip> {
  const mimeType = (file.type || '').trim().toLowerCase();
  const initialCheck = validatePaymentSlipFileInput({
    mimeType,
    sizeBytes: file.size,
  });
  if (!initialCheck.ok) {
    throw new Error(initialCheck.error || 'Unsupported payment slip file.');
  }

  const fileName = (file.name || 'payment-slip').trim().slice(0, 120) || 'payment-slip';
  const rawDataUrl = await readFileAsDataUrl(file);

  if (mimeType === 'application/pdf') {
    const valid = validatePaymentSlipFileInput({
      mimeType,
      sizeBytes: file.size,
      dataUrl: rawDataUrl,
    });
    if (!valid.ok) {
      throw new Error(valid.error || 'PDF slip exceeds size limit.');
    }
    const clean = sanitizePaymentSlipDataUrl(rawDataUrl);
    if (!clean) {
      throw new Error('PDF payment slip could not be verified.');
    }
    return {
      dataUrl: clean,
      fileName,
      mimeType,
      sizeBytes: clean.length,
    };
  }

  // Image: compress cleanly via HTML5 Canvas so even large phone screenshots fit comfortably under 600 KB.
  if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
    try {
      const img = await loadImageElement(rawDataUrl);
      const maxDim = 1200;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const targetWidth = Math.max(1, Math.round((img.width || 1) * scale));
      const targetHeight = Math.max(1, Math.round((img.height || 1) * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetWidth, targetHeight);
        ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

        const qualities = [0.78, 0.65, 0.5];
        for (const q of qualities) {
          const jpegUrl = canvas.toDataURL('image/jpeg', q);
          if (jpegUrl.length <= MAX_PAYMENT_SLIP_DATA_URL_LENGTH) {
            const clean = sanitizePaymentSlipDataUrl(jpegUrl);
            if (clean) {
              return {
                dataUrl: clean,
                fileName,
                mimeType: 'image/jpeg',
                sizeBytes: clean.length,
              };
            }
          }
        }
      }
    } catch {
      // Fallback to raw image validation below if canvas rendering fails
    }
  }

  const fallbackClean = sanitizePaymentSlipDataUrl(rawDataUrl);
  if (!fallbackClean) {
    throw new Error('Compressed payment slip is still too large. Please crop or use a smaller image.');
  }
  return {
    dataUrl: fallbackClean,
    fileName,
    mimeType: mimeType || 'image/jpeg',
    sizeBytes: fallbackClean.length,
  };
}
