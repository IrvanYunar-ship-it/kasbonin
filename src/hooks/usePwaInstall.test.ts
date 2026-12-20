import { describe, expect, it } from 'vitest';
import {
  detectPwaPlatform,
  detectSafariIos,
  detectStandaloneMode,
  parsePwaShortcutAction,
  stripPwaShortcutActionFromUrl,
} from './usePwaInstall';

const UA_IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const UA_IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1';
const UA_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';
const UA_DESKTOP =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const UA_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/17.0 Safari/605.1.15';

describe('detectPwaPlatform & detectSafariIos', () => {
  it('detects ios, android, and desktop platforms', () => {
    expect(detectPwaPlatform(UA_IPHONE_SAFARI)).toBe('ios');
    expect(detectPwaPlatform(UA_ANDROID)).toBe('android');
    expect(detectPwaPlatform(UA_DESKTOP)).toBe('desktop');
    expect(detectPwaPlatform('')).toBe('desktop');
  });

  it('treats touch-enabled Macintosh (iPadOS) as ios but plain Mac as desktop', () => {
    expect(detectPwaPlatform(UA_MAC, 5)).toBe('ios');
    expect(detectPwaPlatform(UA_MAC, 0)).toBe('desktop');
    expect(detectPwaPlatform(UA_MAC, 1)).toBe('desktop');
  });

  it('distinguishes Safari iOS from other iOS browsers and non-iOS', () => {
    expect(detectSafariIos(UA_IPHONE_SAFARI)).toBe(true);
    expect(detectSafariIos(UA_IPHONE_CHROME)).toBe(false);
    expect(detectSafariIos(UA_ANDROID)).toBe(false);
    expect(detectSafariIos(UA_MAC, 5)).toBe(true);
    expect(detectSafariIos(UA_MAC, 0)).toBe(false);
  });
});

describe('detectStandaloneMode', () => {
  it('returns false without window', () => {
    expect(detectStandaloneMode(undefined)).toBe(false);
  });

  it('detects display-mode standalone via matchMedia', () => {
    const win = {
      matchMedia: (query: string) => ({ matches: query === '(display-mode: standalone)' }),
      navigator: {},
    } as unknown as Window;
    expect(detectStandaloneMode(win)).toBe(true);
  });

  it('detects iOS navigator.standalone and ignores non-standalone browsers', () => {
    const iosWin = {
      matchMedia: () => ({ matches: false }),
      navigator: { standalone: true },
    } as unknown as Window;
    expect(detectStandaloneMode(iosWin)).toBe(true);

    const browserWin = {
      matchMedia: () => ({ matches: false }),
      navigator: { standalone: false },
    } as unknown as Window;
    expect(detectStandaloneMode(browserWin)).toBe(false);

    const noMatchMedia = { navigator: {} } as unknown as Window;
    expect(detectStandaloneMode(noMatchMedia)).toBe(false);
  });
});

describe('parsePwaShortcutAction', () => {
  it('parses valid shortcut actions including legacy tambah-pelanggan alias', () => {
    expect(parsePwaShortcutAction('?action=catat-kasbon')).toBe('catat-kasbon');
    expect(parsePwaShortcutAction('?action=tambah-pelanggan')).toBe('catat-kasbon');
    expect(parsePwaShortcutAction('?action=pengaturan')).toBe('pengaturan');
    expect(parsePwaShortcutAction('?foo=1&action=pengaturan')).toBe('pengaturan');
    expect(parsePwaShortcutAction('action=pengaturan')).toBe('pengaturan');
  });

  it('returns null for empty, missing, unknown, or differently-cased actions', () => {
    expect(parsePwaShortcutAction('')).toBeNull();
    expect(parsePwaShortcutAction('?foo=bar')).toBeNull();
    expect(parsePwaShortcutAction('?action=')).toBeNull();
    expect(parsePwaShortcutAction('?action=hapus-semua')).toBeNull();
    expect(parsePwaShortcutAction('?action=Pengaturan')).toBeNull();
  });
});

describe('stripPwaShortcutActionFromUrl', () => {
  it('removes only the action param and keeps other query params and hash', () => {
    expect(stripPwaShortcutActionFromUrl('/', '?action=pengaturan', '')).toBe('/');
    expect(stripPwaShortcutActionFromUrl('/', '?action=pengaturan&ref=pwa', '#top')).toBe(
      '/?ref=pwa#top',
    );
    expect(stripPwaShortcutActionFromUrl('/app', '', '')).toBe('/app');
  });
});
