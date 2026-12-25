import { createHash, timingSafeEqual } from 'node:crypto';
import { recordAdminLog } from './_lib/adminLogs.js';
import { getFirestoreDb } from './_lib/firebase.js';
import {
  errorResponse,
  handleUnexpectedError,
  jsonResponse,
  methodNotAllowedResponse,
} from './_lib/http.js';
import {
  answerTelegramCallbackQuery,
  editTelegramMessageText,
  escapeTelegramHtml,
  getTelegramAdminChatId,
  getTelegramWebhookSecret,
  type TelegramInlineKeyboardMarkup,
} from './_lib/telegram.js';
import { resolveAccountStatus, type WarungDoc } from './_lib/validation.js';
import { releaseWarungPhoneLock, updateWarungAccountAtomic } from './_lib/warungPhones.js';

interface TelegramWebhookUpdate {
  callback_query?: {
    id?: string;
    data?: string;
    message?: {
      message_id?: number;
      chat?: {
        id?: string | number;
      };
    };
  };
}

function isValidWebhookSecret(provided: string, expected: string): boolean {
  if (!provided || !expected) {
    return false;
  }
  const providedDigest = createHash('sha256').update(provided).digest();
  const expectedDigest = createHash('sha256').update(expected).digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

function buildApprovedReplyMarkup(namaWarung: string, nomorWa: string): TelegramInlineKeyboardMarkup {
  if (!nomorWa) {
    return { inline_keyboard: [] };
  }
  const message = `Halo ${namaWarung}, akun Kasbonin Anda sudah disetujui dan aktif. Silakan masuk menggunakan nomor HP dan password yang didaftarkan.`;
  const waUrl = `https://wa.me/${nomorWa}?text=${encodeURIComponent(message)}`;
  return {
    inline_keyboard: [[{ text: '💬 Kabari via WhatsApp', url: waUrl }]],
  };
}

function buildStatusMessageLines(params: {
  title: string;
  namaWarung: string;
  nomorWa: string;
  statusLabel: string;
}): string {
  const safeNama = escapeTelegramHtml(params.namaWarung || 'Warung');
  const safeWa = escapeTelegramHtml(params.nomorWa || '-');

  const lines = [
    `<b>${params.title}</b>`,
    '',
    `<b>Nama Warung:</b> ${safeNama}`,
    `<b>Nomor HP/WA:</b> <code>${safeWa}</code>`,
    `<b>Status:</b> ${params.statusLabel}`,
  ];
  if (params.nomorWa) {
    lines.push(`<b>WhatsApp:</b> https://wa.me/${safeWa}`);
  }
  return lines.join('\n');
}

/**
 * POST /api/telegram-webhook — Menerima callback tombol inline Telegram (Setujui / Tolak pendaftaran warung).
 * Dilindungi oleh header x-telegram-bot-api-secret-token (TELEGRAM_WEBHOOK_SECRET) dan TELEGRAM_ADMIN_CHAT_ID.
 */
export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'POST') {
      return methodNotAllowedResponse(['POST']);
    }

    const expectedSecret = getTelegramWebhookSecret();
    if (!expectedSecret) {
      return errorResponse('Webhook Telegram belum dikonfigurasi.', 503);
    }

    const providedSecret = req.headers.get('x-telegram-bot-api-secret-token')?.trim() ?? '';
    if (!isValidWebhookSecret(providedSecret, expectedSecret)) {
      return errorResponse('Unauthorized webhook request.', 401);
    }

    let update: TelegramWebhookUpdate | null = null;
    try {
      update = (await req.json()) as TelegramWebhookUpdate;
    } catch {
      return errorResponse('Payload JSON webhook tidak valid.', 400);
    }

    const callbackQuery = update?.callback_query;
    if (!callbackQuery || typeof callbackQuery.id !== 'string') {
      return jsonResponse({ ok: true, ignored: true }, { status: 200 });
    }

    const callbackQueryId = callbackQuery.id;
    const rawChatId = callbackQuery.message?.chat?.id;
    const chatId = rawChatId !== undefined && rawChatId !== null ? String(rawChatId).trim() : '';
    const messageId =
      typeof callbackQuery.message?.message_id === 'number'
        ? callbackQuery.message.message_id
        : null;

    const adminChatId = getTelegramAdminChatId();
    if (!adminChatId || chatId !== adminChatId) {
      await answerTelegramCallbackQuery(callbackQueryId, 'Akses ditolak.', true);
      return jsonResponse({ ok: false, error: 'forbidden_chat' }, { status: 403 });
    }

    const rawData = typeof callbackQuery.data === 'string' ? callbackQuery.data.trim() : '';
    const match = /^(approve|reject):([0-9a-f-]{8,64})$/i.exec(rawData);
    if (!match) {
      await answerTelegramCallbackQuery(callbackQueryId, 'Aksi tidak dikenali.');
      return jsonResponse({ ok: true, ignored: true }, { status: 200 });
    }

    const action = match[1].toLowerCase() as 'approve' | 'reject';
    const idWarung = match[2];

    try {
      const db = getFirestoreDb();
      const warungRef = db.collection('warung').doc(idWarung);
      const snap = await warungRef.get();

      if (!snap.exists) {
        await answerTelegramCallbackQuery(
          callbackQueryId,
          'Akun tidak ditemukan atau sudah dihapus.',
        );
        if (messageId !== null) {
          await editTelegramMessageText({
            chatId,
            messageId,
            htmlText: '<b>ℹ️ Akun Warung Tidak Ditemukan — Kasbonin</b>\n\nData pendaftaran ini sudah tidak ada atau telah diproses.',
            replyMarkup: { inline_keyboard: [] },
          });
        }
        return jsonResponse({ ok: true, status: 'not_found', idWarung }, { status: 200 });
      }

      const currentData = (snap.data() ?? {}) as Partial<WarungDoc>;
      const currentStatus = resolveAccountStatus(currentData);
      const namaWarung =
        typeof currentData.namaWarung === 'string' && currentData.namaWarung.trim()
          ? currentData.namaWarung.trim()
          : 'Warung';
      const nomorWa =
        typeof currentData.nomorWa === 'string' && currentData.nomorWa.trim()
          ? currentData.nomorWa.trim()
          : typeof currentData.phoneKey === 'string'
            ? currentData.phoneKey.trim()
            : '';

      if (action === 'approve') {
        const replyMarkup = buildApprovedReplyMarkup(namaWarung, nomorWa);

        if (currentStatus === 'active') {
          await answerTelegramCallbackQuery(callbackQueryId, 'Akun ini sudah aktif sebelumnya.');
          if (messageId !== null) {
            await editTelegramMessageText({
              chatId,
              messageId,
              htmlText: buildStatusMessageLines({
                title: '✅ Pendaftaran Sudah Disetujui — Kasbonin',
                namaWarung,
                nomorWa,
                statusLabel: 'Aktif',
              }),
              replyMarkup,
            });
          }
          return jsonResponse({ ok: true, status: 'already_active', idWarung }, { status: 200 });
        }

        const nowIso = new Date().toISOString();
        await updateWarungAccountAtomic(db, {
          idWarung,
          updates: {
            isActive: true,
            accountStatus: 'active',
            approvedAt: nowIso,
          },
          updatedAt: nowIso,
        });

        await recordAdminLog(db, {
          action: 'approve_warung',
          actor: 'Telegram Admin',
          targetId: idWarung,
          targetName: namaWarung,
          summary: `Menyetujui pendaftaran "${namaWarung}" melalui bot Telegram.`,
        });

        await answerTelegramCallbackQuery(callbackQueryId, `Akun ${namaWarung} berhasil disetujui!`);
        if (messageId !== null) {
          await editTelegramMessageText({
            chatId,
            messageId,
            htmlText: buildStatusMessageLines({
              title: '✅ Pendaftaran Disetujui — Kasbonin',
              namaWarung,
              nomorWa,
              statusLabel: 'Aktif (Disetujui via Telegram)',
            }),
            replyMarkup,
          });
        }
        return jsonResponse({ ok: true, status: 'approved', idWarung }, { status: 200 });
      }

      // action === 'reject'
      if (currentStatus !== 'pending') {
        await answerTelegramCallbackQuery(
          callbackQueryId,
          'Akun sudah aktif/diproses dan tidak dapat ditolak dari pesan ini.',
          true,
        );
        if (messageId !== null) {
          await editTelegramMessageText({
            chatId,
            messageId,
            htmlText: buildStatusMessageLines({
              title:
                currentStatus === 'active'
                  ? '✅ Akun Sudah Aktif — Kasbonin'
                  : 'ℹ️ Akun Sudah Diproses — Kasbonin',
              namaWarung,
              nomorWa,
              statusLabel: currentStatus === 'active' ? 'Aktif' : 'Nonaktif',
            }),
            replyMarkup:
              currentStatus === 'active'
                ? buildApprovedReplyMarkup(namaWarung, nomorWa)
                : { inline_keyboard: [] },
          });
        }
        return jsonResponse({ ok: true, status: 'not_pending', idWarung }, { status: 200 });
      }

      await releaseWarungPhoneLock(db, idWarung, currentData.phoneKey ?? currentData.nomorWa);
      await warungRef.delete();

      await recordAdminLog(db, {
        action: 'reject_warung',
        actor: 'Telegram Admin',
        targetId: idWarung,
        targetName: namaWarung,
        summary: `Menolak & menghapus pendaftaran "${namaWarung}" melalui bot Telegram.`,
      });

      await answerTelegramCallbackQuery(
        callbackQueryId,
        `Pendaftaran ${namaWarung} ditolak & dihapus.`,
      );
      if (messageId !== null) {
        await editTelegramMessageText({
          chatId,
          messageId,
          htmlText: buildStatusMessageLines({
            title: '❌ Pendaftaran Ditolak — Kasbonin',
            namaWarung,
            nomorWa,
            statusLabel: 'Ditolak & Dihapus',
          }),
          replyMarkup: { inline_keyboard: [] },
        });
      }
      return jsonResponse({ ok: true, status: 'rejected', idWarung }, { status: 200 });
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal memproses callback Telegram.');
    }
  },
};
