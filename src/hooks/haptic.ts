/**
 * Memicu getaran haptic singkat pada perangkat yang mendukung Vibration API.
 * Aman dipanggil di desktop, iOS, atau lingkungan test tanpa error.
 */
export function triggerHaptic(pattern: number | number[] = 10): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return;
  }

  try {
    navigator.vibrate(pattern);
  } catch {
    // Abaikan jika browser memblokir Vibration API
  }
}
