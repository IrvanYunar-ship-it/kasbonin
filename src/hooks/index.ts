/**
 * Custom React hooks lintas fitur (tema Light/Dark, status koneksi online/offline, toast, sesi warung).
 * Mengekspor hooks bersama yang dipakai oleh fitur.
 */
export { triggerHaptic } from './haptic';
export { useOnlineStatus } from './useOnlineStatus';
export { usePengingatNotif, type UsePengingatNotifOptions } from './usePengingatNotif';
export {
  detectPwaPlatform,
  detectSafariIos,
  detectStandaloneMode,
  initPwaInstallListeners,
  parsePwaShortcutAction,
  stripPwaShortcutActionFromUrl,
  usePwaInstall,
  type BeforeInstallPromptEvent,
  type PwaInstallOutcome,
  type PwaPlatform,
  type PwaShortcutAction,
  type UsePwaInstallResult,
} from './usePwaInstall';
export {
  DEFAULT_THEME,
  THEME_OPTIONS,
  normalizeTheme,
  useTheme,
  type ThemeOption,
} from './useTheme';
export {
  ToastProvider,
  useToast,
  type ShowToastOptions,
  type ToastContextValue,
} from './useToast';
export {
  isAdminSession,
  isWarungSession,
  useWarungSession,
} from './useWarungSession';
