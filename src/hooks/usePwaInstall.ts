import { useCallback, useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed';
    platform: string;
  }>;
  prompt(): Promise<void>;
}

export type PwaPlatform = 'ios' | 'android' | 'desktop';
export type PwaShortcutAction = 'catat-kasbon' | 'pengaturan';
export type PwaInstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

export interface UsePwaInstallResult {
  platform: PwaPlatform;
  isIos: boolean;
  isSafariIos: boolean;
  isInstalled: boolean;
  canPrompt: boolean;
  isPrompting: boolean;
  promptInstall: () => Promise<PwaInstallOutcome>;
}

interface PwaInstallStore {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  isPrompting: boolean;
}

const VALID_SHORTCUT_ACTIONS = new Set<PwaShortcutAction>([
  'catat-kasbon',
  'pengaturan',
]);

export function detectPwaPlatform(userAgent: string, maxTouchPoints = 0): PwaPlatform {
  const ua = userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) {
    return 'ios';
  }
  if (/Macintosh/i.test(ua) && maxTouchPoints > 1) {
    return 'ios';
  }
  if (/Android/i.test(ua)) {
    return 'android';
  }
  return 'desktop';
}

export function detectSafariIos(userAgent: string, maxTouchPoints = 0): boolean {
  if (detectPwaPlatform(userAgent, maxTouchPoints) !== 'ios') {
    return false;
  }
  const hasSafari = /Safari/i.test(userAgent);
  const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(userAgent);
  return hasSafari && !isOtherIosBrowser;
}

export function detectStandaloneMode(win?: Window): boolean {
  if (!win) {
    return false;
  }
  const matchStandalone =
    typeof win.matchMedia === 'function' &&
    win.matchMedia('(display-mode: standalone)').matches;
  const nav = win.navigator as (Navigator & { standalone?: boolean }) | undefined;
  return Boolean(matchStandalone || nav?.standalone === true);
}

export function parsePwaShortcutAction(search: string): PwaShortcutAction | null {
  if (!search) {
    return null;
  }
  const rawAction = new URLSearchParams(search).get('action');
  if (!rawAction) {
    return null;
  }
  if (rawAction === 'tambah-pelanggan') {
    return 'catat-kasbon';
  }
  return VALID_SHORTCUT_ACTIONS.has(rawAction as PwaShortcutAction)
    ? (rawAction as PwaShortcutAction)
    : null;
}

export function stripPwaShortcutActionFromUrl(
  pathname: string,
  search: string,
  hash: string,
): string {
  const params = new URLSearchParams(search);
  params.delete('action');
  const remaining = params.toString();
  const nextSearch = remaining ? `?${remaining}` : '';
  return `${pathname}${nextSearch}${hash}`;
}

const store: PwaInstallStore = {
  deferredPrompt: null,
  isInstalled: false,
  isPrompting: false,
};

const subscribers = new Set<() => void>();
let listenersInitialized = false;

function notifySubscribers(): void {
  subscribers.forEach((listener) => listener());
}

export function initPwaInstallListeners(): void {
  if (listenersInitialized || typeof window === 'undefined') {
    return;
  }
  listenersInitialized = true;
  store.isInstalled = detectStandaloneMode(window);

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    store.deferredPrompt = event as BeforeInstallPromptEvent;
    notifySubscribers();
  });

  window.addEventListener('appinstalled', () => {
    store.deferredPrompt = null;
    store.isInstalled = true;
    store.isPrompting = false;
    notifySubscribers();
  });

  if (typeof window.matchMedia === 'function') {
    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = () => {
      const nextInstalled = detectStandaloneMode(window);
      if (store.isInstalled !== nextInstalled) {
        store.isInstalled = nextInstalled;
        if (nextInstalled) {
          store.deferredPrompt = null;
        }
        notifySubscribers();
      }
    };

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleDisplayModeChange);
    }
  }
}

export function usePwaInstall(): UsePwaInstallResult {
  const [, setVersion] = useState(0);

  useEffect(() => {
    initPwaInstallListeners();

    const handleStoreChange = () => {
      setVersion((prev) => prev + 1);
    };

    subscribers.add(handleStoreChange);
    handleStoreChange();

    return () => {
      subscribers.delete(handleStoreChange);
    };
  }, []);

  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const maxTouchPoints = typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0;
  const platform = detectPwaPlatform(userAgent, maxTouchPoints);
  const isIos = platform === 'ios';
  const isSafariIos = detectSafariIos(userAgent, maxTouchPoints);

  const promptInstall = useCallback(async (): Promise<PwaInstallOutcome> => {
    const promptEvent = store.deferredPrompt;
    if (!promptEvent || store.isInstalled || store.isPrompting) {
      return 'unavailable';
    }

    store.isPrompting = true;
    notifySubscribers();

    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      store.deferredPrompt = null;
      if (choice.outcome === 'accepted') {
        store.isInstalled = true;
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      store.deferredPrompt = null;
      return 'unavailable';
    } finally {
      store.isPrompting = false;
      notifySubscribers();
    }
  }, []);

  return {
    platform,
    isIos,
    isSafariIos,
    isInstalled: store.isInstalled,
    canPrompt: Boolean(store.deferredPrompt) && !store.isInstalled,
    isPrompting: store.isPrompting,
    promptInstall,
  };
}
