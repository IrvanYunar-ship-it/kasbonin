import type { Firestore } from 'firebase-admin/firestore';
import {
  computeAdminStorageOverview,
  markStorageAlertSent,
  markStorageCheckCompleted,
  type StorageQuotaConfig,
} from './storageQuota.js';

export const STORAGE_ALERT_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 jam
export const STORAGE_CHECK_COOLDOWN_MS = 6 * 60 * 60 * 1000; // 6 jam
export const STORAGE_CHECK_BYPASS_DELTA_BYTES = 50 * 1024; // 50 KB lonjakan per sync -> tetap cek
const TELEGRAM_REQUEST_TIMEOUT_MS = 4_000;

function getTelegramCredentials(): { token: string; chatId: string } | null {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? '';
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID?.trim() ?? '';
  if (!token || !chatId) {
    return null;
  }
  return { token, chatId };
}

export function isTelegramConfigured(): boolean {
  return getTelegramCredentials() !== null;
}

function escapeTelegramHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatMb(bytes: number): string {
  const mb = Math.max(0, bytes) / (1024 * 1024);
  return `${mb.toFixed(mb >= 100 ? 0 : 2)} MB`;
}

/**
 * Mengirim pesan HTML ke Telegram Admin secara fail-safe (tidak pernah melempar error).
 */
export async function sendTelegramMessage(htmlText: string): Promise<boolean> {
  const creds = getTelegramCredentials();
  if (!creds) {
    return false;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TELEGRAM_REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`https://api.telegram.org/bot${creds.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: creds.chatId,
        text: htmlText,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
      signal: controller.signal,
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function notifyAdminWarungRegistered(params: {
  namaWarung: string;
  nomorWa: string;
}): Promise<boolean> {
  if (!isTelegramConfigured()) {
    return false;
  }

  const safeNama = escapeTelegramHtml(params.namaWarung.trim() || 'Warung');
  const safeWa = escapeTelegramHtml(params.nomorWa.trim());

  const lines = [
    '<b>Warung Baru Terdaftar — Kasbonin</b>',
    '',
    `<b>Nama Warung:</b> ${safeNama}`,
    `<b>Nomor HP/WA:</b> <code>${safeWa}</code>`,
    `<b>WhatsApp:</b> https://wa.me/${safeWa}`,
  ];

  return sendTelegramMessage(lines.join('\n'));
}

export async function maybeNotifyAdminStorageWarning(
  db: Firestore,
  config: StorageQuotaConfig,
  nowMs = Date.now(),
  addedBytes = 0,
): Promise<boolean> {
  if (!isTelegramConfigured()) {
    return false;
  }

  if (config.lastStorageAlertAt) {
    const lastSentMs = Date.parse(config.lastStorageAlertAt);
    if (Number.isFinite(lastSentMs) && nowMs - lastSentMs < STORAGE_ALERT_COOLDOWN_MS) {
      return false;
    }
  }

  if (config.lastStorageCheckAt && addedBytes < STORAGE_CHECK_BYPASS_DELTA_BYTES) {
    const lastCheckMs = Date.parse(config.lastStorageCheckAt);
    if (Number.isFinite(lastCheckMs) && nowMs - lastCheckMs < STORAGE_CHECK_COOLDOWN_MS) {
      return false;
    }
  }

  try {
    const nowIso = new Date(nowMs).toISOString();
    const overview = await computeAdminStorageOverview(db);
    if (overview.usagePercent < overview.config.warningThresholdPercent) {
      await markStorageCheckCompleted(db, nowIso);
      return false;
    }

    const lines = [
      '<b>Peringatan Kuota Database — Kasbonin</b>',
      '',
      `<b>Pemakaian:</b> ${overview.usagePercent}% (${formatMb(overview.totalEstimatedBytes)} / ${formatMb(overview.config.globalStorageLimitBytes)})`,
      `<b>Ambang Peringatan:</b> ${overview.config.warningThresholdPercent}%`,
      `<b>Total Warung:</b> ${overview.totalWarung} (${overview.activeWarung} aktif)`,
      `<b>Foto Bukti:</b> ${overview.totalBuktiBayar}`,
    ];

    const sent = await sendTelegramMessage(lines.join('\n'));
    if (sent) {
      await markStorageAlertSent(db, nowIso);
    } else {
      await markStorageCheckCompleted(db, nowIso);
    }
    return sent;
  } catch {
    return false;
  }
}
