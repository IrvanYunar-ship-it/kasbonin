export const MAX_BUKTI_DIMENSION = 960;
export const TARGET_BUKTI_BYTES = 80 * 1024;
export const HARD_LIMIT_BUKTI_BYTES = 100 * 1024;
export const MAX_INPUT_FILE_BYTES = 15 * 1024 * 1024;

export interface KompresBuktiResult {
  dataUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
  mimeType: 'image/webp' | 'image/jpeg';
}

export interface KompresBuktiOptions {
  maxDimension?: number;
  targetBytes?: number;
  hardLimitBytes?: number;
}

export function hitungDimensiProporsional(
  width: number,
  height: number,
  maxDimension = MAX_BUKTI_DIMENSION,
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const maxSide = Math.max(safeW, safeH);
  if (maxSide <= maxDimension) {
    return { width: safeW, height: safeH };
  }
  const scale = maxDimension / maxSide;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

export function hitungUkuranBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  if (!base64) return 0;
  let padding = 0;
  if (base64.endsWith('==')) padding = 2;
  else if (base64.endsWith('=')) padding = 1;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined') {
      reject(new Error('Kompresi gambar hanya tersedia di lingkungan browser.'));
      return;
    }

    const useObjectUrl =
      typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function';
    const img = new Image();

    if (useObjectUrl) {
      const objectUrl = URL.createObjectURL(blob);
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Gagal membaca file gambar. Pastikan file berupa foto yang valid.'));
      };
      img.src = objectUrl;
      return;
    }

    if (typeof FileReader !== 'undefined') {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== 'string') {
          reject(new Error('Gagal membaca file gambar.'));
          return;
        }
        img.onload = () => resolve(img);
        img.onerror = () =>
          reject(new Error('Gagal membaca file gambar. Pastikan file berupa foto yang valid.'));
        img.src = reader.result;
      };
      reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
      reader.readAsDataURL(blob);
      return;
    }

    reject(new Error('Browser tidak mendukung pembacaan file gambar.'));
  });
}

function encodeCanvasAdaptive(
  canvas: HTMLCanvasElement,
  targetBytes: number,
  hardLimitBytes: number,
): { dataUrl: string; sizeBytes: number; mimeType: 'image/webp' | 'image/jpeg' } {
  const qualitySteps = [0.82, 0.72, 0.62, 0.52, 0.42, 0.34, 0.26];
  const webpProbe = canvas.toDataURL('image/webp', 0.82);
  const preferredMime: 'image/webp' | 'image/jpeg' = webpProbe.startsWith('data:image/webp')
    ? 'image/webp'
    : 'image/jpeg';

  let bestDataUrl = preferredMime === 'image/webp' ? webpProbe : canvas.toDataURL('image/jpeg', 0.82);
  let bestBytes = hitungUkuranBase64Bytes(bestDataUrl);

  if (bestBytes <= targetBytes) {
    return { dataUrl: bestDataUrl, sizeBytes: bestBytes, mimeType: preferredMime };
  }

  for (let i = 1; i < qualitySteps.length; i += 1) {
    const candidate = canvas.toDataURL(preferredMime, qualitySteps[i]);
    const candidateBytes = hitungUkuranBase64Bytes(candidate);
    if (candidateBytes < bestBytes) {
      bestDataUrl = candidate;
      bestBytes = candidateBytes;
    }
    if (candidateBytes <= targetBytes) {
      return { dataUrl: candidate, sizeBytes: candidateBytes, mimeType: preferredMime };
    }
  }

  if (preferredMime === 'image/webp') {
    for (const q of [0.65, 0.45, 0.3]) {
      const jpegCandidate = canvas.toDataURL('image/jpeg', q);
      const jpegBytes = hitungUkuranBase64Bytes(jpegCandidate);
      if (jpegBytes < bestBytes) {
        bestDataUrl = jpegCandidate;
        bestBytes = jpegBytes;
      }
      if (jpegBytes <= hardLimitBytes) {
        return { dataUrl: jpegCandidate, sizeBytes: jpegBytes, mimeType: 'image/jpeg' };
      }
    }
  }

  return {
    dataUrl: bestDataUrl,
    sizeBytes: bestBytes,
    mimeType: bestDataUrl.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg',
  };
}

/**
 * Mengompresi foto bukti pembayaran di sisi klien menggunakan HTML5 Canvas
 * (maks. 960px, target <= 80 KB, batas keras <= 100 KB, 100% offline).
 */
export async function kompresBuktiPembayaran(
  file: Blob,
  options?: KompresBuktiOptions,
): Promise<KompresBuktiResult> {
  if (typeof document === 'undefined') {
    throw new Error('Kompresi foto hanya tersedia di lingkungan browser.');
  }
  if (!file || file.size <= 0) {
    throw new Error('File foto bukti pembayaran kosong.');
  }
  if (file.size > MAX_INPUT_FILE_BYTES) {
    throw new Error('Ukuran file foto terlalu besar (maksimal 15 MB).');
  }
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('File harus berupa gambar (JPG, PNG, atau WebP).');
  }

  const maxDimension = options?.maxDimension ?? MAX_BUKTI_DIMENSION;
  const targetBytes = options?.targetBytes ?? TARGET_BUKTI_BYTES;
  const hardLimitBytes = options?.hardLimitBytes ?? HARD_LIMIT_BUKTI_BYTES;

  const img = await loadImageFromBlob(file);
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (!naturalW || !naturalH) {
    throw new Error('Dimensi foto tidak valid.');
  }

  let dims = hitungDimensiProporsional(naturalW, naturalH, maxDimension);
  const dimensionScales = [1, 0.75, 0.55];

  for (const scaleFactor of dimensionScales) {
    const targetW = Math.max(1, Math.round(dims.width * scaleFactor));
    const targetH = Math.max(1, Math.round(dims.height * scaleFactor));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Gagal menginisialisasi Canvas 2D untuk kompresi foto.');
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const encoded = encodeCanvasAdaptive(canvas, targetBytes, hardLimitBytes);
    if (encoded.sizeBytes <= hardLimitBytes) {
      return {
        dataUrl: encoded.dataUrl,
        sizeBytes: encoded.sizeBytes,
        width: targetW,
        height: targetH,
        mimeType: encoded.mimeType,
      };
    }
  }

  throw new Error('Foto terlalu detail untuk dikompres di bawah 100 KB. Coba foto lain.');
}
