import type { WarungProfile } from '../../types/api';

const PENDING_RECOVERY_KEY = 'kasbonin:pending-recovery';

export interface PendingRecoveryState {
  warung: WarungProfile;
  recoveryCode: string;
}

export function loadPendingRecovery(): PendingRecoveryState | null {
  if (typeof sessionStorage === 'undefined') {
    return null;
  }

  try {
    const raw = sessionStorage.getItem(PENDING_RECOVERY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingRecoveryState>;
    if (
      parsed?.warung &&
      typeof parsed.warung.idWarung === 'string' &&
      parsed.warung.idWarung.length > 0 &&
      typeof parsed.warung.namaWarung === 'string' &&
      parsed.warung.namaWarung.length > 0 &&
      typeof parsed.recoveryCode === 'string' &&
      parsed.recoveryCode.length > 0
    ) {
      return {
        warung: parsed.warung,
        recoveryCode: parsed.recoveryCode,
      };
    }
    sessionStorage.removeItem(PENDING_RECOVERY_KEY);
    return null;
  } catch {
    return null;
  }
}

export function savePendingRecovery(state: PendingRecoveryState): void {
  if (typeof sessionStorage === 'undefined') {
    return;
  }
  try {
    sessionStorage.setItem(PENDING_RECOVERY_KEY, JSON.stringify(state));
  } catch {
    // Abaikan kegagalan storage (misal private mode)
  }
}

export function clearPendingRecovery(): void {
  if (typeof sessionStorage === 'undefined') {
    return;
  }
  try {
    sessionStorage.removeItem(PENDING_RECOVERY_KEY);
  } catch {
    // Abaikan kegagalan storage
  }
}
