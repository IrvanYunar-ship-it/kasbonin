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

export interface TelegramInlineKeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export interface TelegramInlineKeyboardMarkup {
  inline_keyboard: TelegramInlineKeyboardButton[][];
}

function getTelegramCredentials(): { token: string; chatId: string } | null {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? '';
  const chatId = process.env.TELEGRAM_ADMIN_CHAT_ID?.trim() ?? '';
  if (!token || !chatId) {
    return null;
  }
  return { token, chatId };
}

export function getTelegramAdminChatId(): string {
  return process.env.TELEGRAM_ADMIN_CHAT_ID?.trim() ?? '';
}

export function getTelegramWebhookSecret(): string {
  return process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? '';
}

export function isTelegramConfigured(): boolean {
  return getTelegramCredentials() !== null;
}

export function escapeTelegramHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatMb(bytes: number): string {
  const mb = Math.max(0, bytes) / (1024 * 1024);
  return `${mb.toFixed(mb >= 100 ? 0 : 2)} MB`;
}

async function postTelegramBotApi(
  token: string,
  method: string,
  payload: Record<string, unknown>,
): Promise<boolean> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TELEGRAM_REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Mengirim pesan HTML ke Telegram Admin secara fail-safe (tidak pernah melempar error).
 */
export async function sendTelegramMessage(
  htmlText: string,
  options?: { replyMarkup?: TelegramInlineKeyboardMarkup },
): Promise<boolean> {
  const creds = getTelegramCredentials();
  if (!creds) {
    return false;
  }

  return postTelegramBotApi(creds.token, 'sendMessage', {
    chat_id: creds.chatId,
    text: htmlText,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(options?.replyMarkup ? { reply_markup: options.replyMarkup } : {}),
  });
}

export async function answerTelegramCallbackQuery(
  callbackQueryId: string,
  text?: string,
  showAlert = false,
): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? '';
  if (!token || !callbackQueryId) {
    return false;
  }

  return postTelegramBotApi(token, 'answerCallbackQuery', {
    callback_query_id: callbackQueryId,
    ...(text ? { text } : {}),
    show_alert: showAlert,
  });
}

export async function editTelegramMessageText(params: {
  chatId: string | number;
  messageId: number;
  htmlText: string;
  replyMarkup?: TelegramInlineKeyboardMarkup;
}): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? '';
  if (!token) {
    return false;
  }

  return postTelegramBotApi(token, 'editMessageText', {
    chat_id: params.chatId,
    message_id: params.messageId,
    text: params.htmlText,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...(params.replyMarkup ? { reply_markup: params.replyMarkup } : {}),
  });
}

export async function notifyAdminWarungRegistered(params: {
  idWarung: string;
  namaWarung: string;
  nomorWa: string;
}): Promise<boolean> {
  if (!isTelegramConfigured()) {
    return false;
  }

  const rawNama = params.namaWarung.trim() || 'Warung';
  const rawWa = params.nomorWa.trim();
  const safeNama = escapeTelegramHtml(rawNama);
  const safeWa = escapeTelegramHtml(rawWa);
  const verifyMessage = `Halo ${rawNama}, kami menerima pendaftaran akun Kasbonin dengan nomor ini. Apakah benar Anda yang mendaftar? Balas pesan ini agar akun segera kami aktifkan.`;
  const verifyWaUrl = `https://wa.me/${encodeURIComponent(rawWa)}?text=${encodeURIComponent(verifyMessage)}`;

  const lines = [
    '<b>Pendaftaran Warung Baru (Menunggu Persetujuan) — Kasbonin</b>',
    '',
    `<b>Nama Warung:</b> ${safeNama}`,
    `<b>Nomor HP/WA:</b> <code>${safeWa}</code>`,
    '<b>Status:</b> Menunggu Persetujuan Admin',
    `<b>WhatsApp:</b> https://wa.me/${safeWa}`,
  ];

  return sendTelegramMessage(lines.join('\n'), {
    replyMarkup: {
      inline_keyboard: [
        [{ text: '💬 Cek & Konfirmasi via WA', url: verifyWaUrl }],
        [
          { text: '✅ Setujui', callback_data: `approve:${params.idWarung}` },
          { text: '❌ Tolak', callback_data: `reject:${params.idWarung}` },
        ],
      ],
    },
  });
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
