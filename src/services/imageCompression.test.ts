import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HARD_LIMIT_BUKTI_BYTES,
  MAX_BUKTI_DIMENSION,
  TARGET_BUKTI_BYTES,
  hitungDimensiProporsional,
  hitungUkuranBase64Bytes,
  kompresBuktiPembayaran,
} from './imageCompression';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('imageCompression utilities', () => {
  it('scales dimensions proportionally up to maxDimension', () => {
    expect(hitungDimensiProporsional(800, 600, MAX_BUKTI_DIMENSION)).toEqual({
      width: 800,
      height: 600,
    });
    expect(hitungDimensiProporsional(1920, 1080, MAX_BUKTI_DIMENSION)).toEqual({
      width: 960,
      height: 540,
    });
    expect(hitungDimensiProporsional(1080, 1920, MAX_BUKTI_DIMENSION)).toEqual({
      width: 540,
      height: 960,
    });
  });

  it('computes decoded byte size from base64 data URLs', () => {
    const raw = 'A'.repeat(120);
    const dataUrl = `data:image/webp;base64,${raw}`;
    expect(hitungUkuranBase64Bytes(dataUrl)).toBe(90);
    expect(hitungUkuranBase64Bytes('data:image/webp;base64,AA==')).toBe(1);
    expect(hitungUkuranBase64Bytes('')).toBe(0);
  });
});

describe('kompresBuktiPembayaran', () => {
  function setupMockBrowserImageAndCanvas(options: {
    naturalWidth: number;
    naturalHeight: number;
    toDataUrlHandler: (mime: string, quality: number, width: number) => string;
  }) {
    const canvases: Array<{ width: number; height: number }> = [];

    class FakeImage {
      naturalWidth = options.naturalWidth;
      naturalHeight = options.naturalHeight;
      width = options.naturalWidth;
      height = options.naturalHeight;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_val: string) {
        queueMicrotask(() => {
          this.onload?.();
        });
      }
    }

    vi.stubGlobal('Image', FakeImage);
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:mock-url'),
      revokeObjectURL: vi.fn(),
    });
    vi.stubGlobal('document', {
      createElement: vi.fn((tag: string) => {
        if (tag !== 'canvas') return {};
        const canvasObj = {
          width: 0,
          height: 0,
          getContext: vi.fn(() => ({
            fillStyle: '',
            fillRect: vi.fn(),
            drawImage: vi.fn(),
          })),
          toDataURL: vi.fn((mime: string, quality = 0.82) =>
            options.toDataUrlHandler(mime, quality, canvasObj.width),
          ),
        };
        canvases.push(canvasObj);
        return canvasObj;
      }),
    });

    return { canvases };
  }

  it('rejects empty or non-image blobs', async () => {
    vi.stubGlobal('document', { createElement: vi.fn() });
    await expect(kompresBuktiPembayaran(new Blob([], { type: 'image/jpeg' }))).rejects.toThrow(
      'kosong',
    );
    await expect(
      kompresBuktiPembayaran(new Blob(['hello'], { type: 'text/plain' })),
    ).rejects.toThrow('gambar');
  });

  it('compresses image adaptively to <= 80 KB in WebP', async () => {
    const smallBase64 = 'A'.repeat(40_000); // ~30 KB
    const largeBase64 = 'A'.repeat(130_000); // ~97.5 KB

    const { canvases } = setupMockBrowserImageAndCanvas({
      naturalWidth: 1920,
      naturalHeight: 1080,
      toDataUrlHandler: (mime, quality) => {
        if (mime === 'image/webp' && quality <= 0.72) {
          return `data:image/webp;base64,${smallBase64}`;
        }
        return `data:image/webp;base64,${largeBase64}`;
      },
    });

    const blob = new Blob(['fake-image-bytes'], { type: 'image/jpeg' });
    const result = await kompresBuktiPembayaran(blob);

    expect(result.width).toBe(960);
    expect(result.height).toBe(540);
    expect(result.mimeType).toBe('image/webp');
    expect(result.sizeBytes).toBeLessThanOrEqual(TARGET_BUKTI_BYTES);
    expect(canvases).toHaveLength(1);
  });

  it('scales down dimensions if quality reduction alone still exceeds hard limit 100 KB', async () => {
    const tooLargeBase64 = 'A'.repeat(150_000); // ~112.5 KB
    const okBase64 = 'A'.repeat(80_000); // ~60 KB

    const { canvases } = setupMockBrowserImageAndCanvas({
      naturalWidth: 2000,
      naturalHeight: 2000,
      toDataUrlHandler: (_mime, _quality, width) => {
        if (width < 960) {
          return `data:image/webp;base64,${okBase64}`;
        }
        return `data:image/webp;base64,${tooLargeBase64}`;
      },
    });

    const blob = new Blob(['fake-image-bytes'], { type: 'image/png' });
    const result = await kompresBuktiPembayaran(blob);

    expect(result.width).toBe(720);
    expect(result.height).toBe(720);
    expect(result.sizeBytes).toBeLessThanOrEqual(HARD_LIMIT_BUKTI_BYTES);
    expect(canvases.length).toBeGreaterThan(1);
  });
});
