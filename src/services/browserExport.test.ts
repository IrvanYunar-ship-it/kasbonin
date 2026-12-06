import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyTextToClipboard, downloadBlobFile } from './browserExport';

interface FakeDomSetup {
  body: {
    appendChild: ReturnType<typeof vi.fn>;
    removeChild: ReturnType<typeof vi.fn>;
  };
  documentStub: {
    body: FakeDomSetup['body'];
    createElement: ReturnType<typeof vi.fn>;
    execCommand: ReturnType<typeof vi.fn>;
  };
  textareas: Array<{
    value: string;
    style: Record<string, string>;
    setAttribute: ReturnType<typeof vi.fn>;
    select: ReturnType<typeof vi.fn>;
  }>;
  anchors: Array<{
    href: string;
    download: string;
    click: ReturnType<typeof vi.fn>;
  }>;
}

function installFakeDom(options?: { execCommand?: () => boolean }): FakeDomSetup {
  const textareas: FakeDomSetup['textareas'] = [];
  const anchors: FakeDomSetup['anchors'] = [];
  const body = {
    appendChild: vi.fn(),
    removeChild: vi.fn(),
  };

  const documentStub: FakeDomSetup['documentStub'] = {
    body,
    execCommand: vi.fn(options?.execCommand ?? (() => true)),
    createElement: vi.fn((tag: string) => {
      if (tag === 'textarea') {
        const textarea = {
          value: '',
          style: {} as Record<string, string>,
          setAttribute: vi.fn(),
          select: vi.fn(),
        };
        textareas.push(textarea);
        return textarea;
      }
      if (tag === 'a') {
        const anchor = {
          href: '',
          download: '',
          click: vi.fn(),
        };
        anchors.push(anchor);
        return anchor;
      }
      return {};
    }),
  };

  vi.stubGlobal('document', documentStub);
  return { body, documentStub, textareas, anchors };
}

describe('browserExport', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('copyTextToClipboard', () => {
    it('uses navigator.clipboard.writeText when available', async () => {
      const writeText = vi.fn(async () => undefined);
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      const { documentStub } = installFakeDom();

      await expect(copyTextToClipboard('halo kasbonin')).resolves.toBe(true);
      expect(writeText).toHaveBeenCalledWith('halo kasbonin');
      expect(documentStub.execCommand).not.toHaveBeenCalled();
    });

    it('falls back to execCommand when clipboard API rejects or is unavailable', async () => {
      const writeText = vi.fn(async () => {
        throw new Error('ditolak');
      });
      vi.stubGlobal('navigator', { clipboard: { writeText } });
      const { body, documentStub, textareas } = installFakeDom();

      await expect(copyTextToClipboard('kode-wrg')).resolves.toBe(true);
      expect(documentStub.execCommand).toHaveBeenCalledWith('copy');
      expect(textareas[0].value).toBe('kode-wrg');
      expect(textareas[0].setAttribute).toHaveBeenCalledWith('readonly', '');
      expect(textareas[0].select).toHaveBeenCalled();
      expect(body.appendChild).toHaveBeenCalledWith(textareas[0]);
      expect(body.removeChild).toHaveBeenCalledWith(textareas[0]);
    });

    it('returns false and cleans up textarea when execCommand fails or throws', async () => {
      vi.stubGlobal('navigator', {});
      const { body: bodyFalse } = installFakeDom({ execCommand: () => false });
      await expect(copyTextToClipboard('x')).resolves.toBe(false);
      expect(bodyFalse.removeChild).toHaveBeenCalledTimes(1);

      const { body: bodyThrow } = installFakeDom({
        execCommand: () => {
          throw new Error('gagal');
        },
      });
      await expect(copyTextToClipboard('x')).resolves.toBe(false);
      expect(bodyThrow.removeChild).toHaveBeenCalledTimes(1);
    });

    it('returns false when neither clipboard nor document is available', async () => {
      vi.stubGlobal('navigator', {});
      vi.stubGlobal('document', undefined);

      await expect(copyTextToClipboard('x')).resolves.toBe(false);
    });
  });

  describe('downloadBlobFile', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    it('creates object URL, clicks anchor, cleans up DOM, and revokes URL after delay', () => {
      const { body, anchors } = installFakeDom();
      const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:file-1');
      const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

      const blob = new Blob(['konten'], { type: 'text/plain;charset=utf-8' });
      const ok = downloadBlobFile(blob, 'contoh.txt');

      expect(ok).toBe(true);
      expect(createUrl).toHaveBeenCalledWith(blob);
      expect(anchors).toHaveLength(1);
      expect(anchors[0].href).toBe('blob:file-1');
      expect(anchors[0].download).toBe('contoh.txt');
      expect(anchors[0].click).toHaveBeenCalledTimes(1);
      expect(body.appendChild).toHaveBeenCalledWith(anchors[0]);
      expect(body.removeChild).toHaveBeenCalledWith(anchors[0]);

      expect(revokeUrl).not.toHaveBeenCalled();
      vi.advanceTimersByTime(999);
      expect(revokeUrl).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(revokeUrl).toHaveBeenCalledWith('blob:file-1');
    });

    it('returns false when document or URL.createObjectURL is unavailable', () => {
      vi.stubGlobal('document', undefined);
      const blob = new Blob(['konten']);
      expect(downloadBlobFile(blob, 'contoh.txt')).toBe(false);

      vi.unstubAllGlobals();
      installFakeDom();
      vi.stubGlobal('URL', undefined);
      expect(downloadBlobFile(blob, 'contoh.txt')).toBe(false);
    });
  });
});
