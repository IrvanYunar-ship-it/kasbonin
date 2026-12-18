import { localDb, SESSION_META_KEYS } from '../db/localDb';
import type {
  DendaSkema,
  Pelanggan,
  SyncStatus,
  Transaksi,
  TransaksiItem,
  TransaksiTipe,
  WarungSession,
} from '../types/domain';
import { formatRupiah, hitungUlangSaldo, isValidNomorWa, normalisasiNomorWa } from './saldo';
import { syncManager } from './syncManager';

export interface EditPelangganInput {
  nama: string;
  catatan?: string;
  nomorWa?: string | null;
}

export interface TenggatDendaInput {
  jatuhTempo?: string | null;
  dendaNominal?: number | null;
  dendaSkema?: DendaSkema | null;
  dendaKeterangan?: string | null;
  dendaDibebaskan?: boolean;
}

export interface CatatTransaksiInput {
  idWarung: string;
  idPelanggan: string;
  tipe: TransaksiTipe;
  nominal: number;
  catatanBarang: string;
  items?: TransaksiItem[];
  tanggal: string;
  buktiBayarDataUrl?: string;
  buktiBayarSizeBytes?: number;
  dendaNominalDibayar?: number;
  dendaKeterangan?: string;
  jatuhTempo?: string;
  dendaNominal?: number;
  dendaSkema?: DendaSkema;
}

export interface CatatKasbonPelangganBaruInput {
  idWarung: string;
  namaPelanggan: string;
  catatanPelanggan?: string;
  nomorWa?: string;
  nominal: number;
  catatanBarang: string;
  items?: TransaksiItem[];
  tanggal: string;
  jatuhTempo?: string;
  dendaNominal?: number;
  dendaSkema?: DendaSkema;
  dendaKeterangan?: string;
}

export interface EditTransaksiInput {
  tipe?: TransaksiTipe;
  nominal: number;
  catatanBarang: string;
  items?: TransaksiItem[] | null;
  tanggal: string;
  buktiBayarDataUrl?: string | null;
  buktiBayarSizeBytes?: number | null;
}

export function sanitizeTransaksiItems(
  items?: ReadonlyArray<TransaksiItem>,
): TransaksiItem[] | undefined {
  if (!items || items.length === 0) return undefined;
  const cleaned: TransaksiItem[] = [];
  for (const entry of items) {
    const nama = typeof entry.nama === 'string' ? entry.nama.trim().slice(0, 120) : '';
    const qty = Number.isFinite(entry.qty) ? Math.min(9999, Math.max(1, Math.round(entry.qty))) : 0;
    const harga = Number.isFinite(entry.harga) ? Math.round(entry.harga) : 0;
    if (!nama || qty < 1 || harga <= 0) continue;
    cleaned.push({ nama, qty, harga });
    if (cleaned.length >= 100) break;
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

export function formatRingkasanBarang(items: ReadonlyArray<TransaksiItem>): string {
  return items
    .map((item) => (item.qty > 1 ? `${item.nama} ×${item.qty}` : item.nama))
    .join(', ')
    .slice(0, 500);
}

function generateId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const rand = Math.floor(Math.random() * 16);
    const value = char === 'x' ? rand : (rand & 0x3) | 0x8;
    return value.toString(16);
  });
}

function toCloudPayload<T extends { syncStatus: SyncStatus }>(record: T): Record<string, unknown> {
  const { syncStatus: _ignored, ...payload } = record;
  return payload;
}

function todayNoonUtcIso(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}T12:00:00.000Z`;
}

function resolveLastDate(transaksiList: ReadonlyArray<Transaksi>, fallbackDate: string): string {
  if (transaksiList.length === 0) {
    return fallbackDate;
  }
  return transaksiList.reduce(
    (latest, tx) => (tx.tanggal > latest ? tx.tanggal : latest),
    transaksiList[0].tanggal,
  );
}

export function formatLastNoteFromTransaksi(
  tx: Pick<Transaksi, 'tipe' | 'catatanBarang' | 'nominal'>,
): string {
  const trimmed = tx.catatanBarang.trim();
  if (tx.tipe === 'bayar') {
    return trimmed ? `Bayar · ${trimmed}` : `Bayar ${formatRupiah(tx.nominal)}`;
  }
  return trimmed || 'Kasbon';
}

function resolveLastNote(transaksiList: ReadonlyArray<Transaksi>): string | undefined {
  if (transaksiList.length === 0) {
    return undefined;
  }
  let latest = transaksiList[0];
  for (let i = 1; i < transaksiList.length; i += 1) {
    const tx = transaksiList[i];
    if (
      tx.tanggal > latest.tanggal ||
      (tx.tanggal === latest.tanggal && tx.createdAt > latest.createdAt)
    ) {
      latest = tx;
    }
  }
  return formatLastNoteFromTransaksi(latest).slice(0, 500);
}

function sanitizeOptionalNomorWa(raw?: string | null): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (!isValidNomorWa(trimmed)) {
    throw new Error('Format nomor WhatsApp tidak valid (9–15 digit, contoh: 081234567890).');
  }
  return normalisasiNomorWa(trimmed);
}

function sanitizeBuktiBayar(
  dataUrl?: string | null,
  sizeBytes?: number | null,
): { buktiBayarDataUrl?: string; buktiBayarSizeBytes?: number } {
  if (!dataUrl) {
    return {};
  }
  const trimmed = dataUrl.trim();
  if (!trimmed) return {};
  if (
    trimmed.length > 150_000 ||
    !/^data:image\/(webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
  ) {
    throw new Error('Format atau ukuran foto bukti pembayaran tidak valid (maks. 100 KB).');
  }
  const computedBytes =
    typeof sizeBytes === 'number' && Number.isFinite(sizeBytes) && sizeBytes >= 0
      ? Math.min(110_000, Math.round(sizeBytes))
      : Math.round((trimmed.split(',')[1]?.length ?? 0) * 0.75);
  return {
    buktiBayarDataUrl: trimmed,
    buktiBayarSizeBytes: computedBytes,
  };
}

function sanitizeJatuhTempo(raw?: string | null): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const dateMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (dateMatch) {
    return dateMatch[1];
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error('Format tanggal jatuh tempo tidak valid.');
  }
  return parsed.toISOString().slice(0, 10);
}

function stripTenggatDendaFields(pelanggan: Pelanggan): Pelanggan {
  const {
    jatuhTempo: _jt,
    dendaNominal: _dn,
    dendaSkema: _ds,
    dendaKeterangan: _dk,
    dendaDibebaskan: _dd,
    ...rest
  } = pelanggan;
  return rest;
}

function applyTenggatDendaFields(pelanggan: Pelanggan, input: TenggatDendaInput): Pelanggan {
  const base = stripTenggatDendaFields(pelanggan);
  const jatuhTempo = sanitizeJatuhTempo(input.jatuhTempo);
  if (!jatuhTempo) {
    return base;
  }

  const rawNominal = input.dendaNominal ?? 0;
  const dendaNominal =
    Number.isFinite(rawNominal) && rawNominal > 0
      ? Math.min(1_000_000_000, Math.round(rawNominal))
      : 0;
  const dendaSkema: DendaSkema =
    input.dendaSkema === 'harian' || input.dendaSkema === 'bulanan'
      ? input.dendaSkema
      : 'sekali';
  const dendaKeterangan = (input.dendaKeterangan ?? '').trim().slice(0, 160);

  return {
    ...base,
    jatuhTempo,
    ...(dendaNominal > 0
      ? {
          dendaNominal,
          dendaSkema,
          ...(dendaKeterangan ? { dendaKeterangan } : {}),
        }
      : {}),
    dendaDibebaskan: Boolean(input.dendaDibebaskan),
  };
}

async function recalculatePelanggan(idPelanggan: string, now: string): Promise<Pelanggan> {
  const existing = await localDb.pelanggan.get(idPelanggan);
  if (!existing) {
    throw new Error('Pelanggan tidak ditemukan.');
  }

  const transaksiList = await localDb.transaksi
    .where('idPelanggan')
    .equals(idPelanggan)
    .toArray();

  const summary = hitungUlangSaldo(transaksiList);
  const lastNote = resolveLastNote(transaksiList);
  const { lastNote: _prevLastNote, ...baseExisting } = existing;
  const updated: Pelanggan = {
    ...baseExisting,
    totalUtang: summary.totalUtang,
    totalBayar: summary.totalBayar,
    sisaUtang: summary.sisaUtang,
    status: summary.status,
    lastDate: resolveLastDate(transaksiList, todayNoonUtcIso(new Date(existing.createdAt))),
    ...(lastNote ? { lastNote } : {}),
    updatedAt: now,
    syncStatus: 'pending',
  };

  await localDb.pelanggan.put(updated);
  return updated;
}

export async function editPelanggan(
  idPelanggan: string,
  input: EditPelangganInput,
): Promise<Pelanggan> {
  const nama = input.nama.trim().slice(0, 120);
  if (!nama) {
    throw new Error('Nama pelanggan wajib diisi.');
  }

  return localDb.transaction(
    'rw',
    [localDb.pelanggan, localDb.transaksi, localDb.syncQueue, localDb.sessionMeta],
    async () => {
      const existing = await localDb.pelanggan.get(idPelanggan);
      if (!existing) {
        throw new Error('Pelanggan tidak ditemukan.');
      }

      const now = new Date().toISOString();
      const { nomorWa: _prevWa, ...baseExisting } = existing;
      const nextNomorWa =
        input.nomorWa !== undefined ? sanitizeOptionalNomorWa(input.nomorWa) : existing.nomorWa;
      const updated: Pelanggan = {
        ...baseExisting,
        nama,
        catatan:
          input.catatan !== undefined ? input.catatan.trim().slice(0, 500) : existing.catatan,
        ...(nextNomorWa ? { nomorWa: nextNomorWa } : {}),
        updatedAt: now,
        syncStatus: 'pending',
      };

      await localDb.pelanggan.put(updated);
      await syncManager.simpanLokal({
        entityType: 'pelanggan',
        entityId: updated.idPelanggan,
        action: 'upsert',
        payload: toCloudPayload(updated),
      });

      return updated;
    },
  );
}

export async function hapusPelangganMassal(idPelangganList: string[]): Promise<void> {
  const uniqueIds = Array.from(new Set(idPelangganList)).filter(Boolean);
  if (uniqueIds.length === 0) return;

  await localDb.transaction(
    'rw',
    [localDb.pelanggan, localDb.transaksi, localDb.syncQueue, localDb.sessionMeta],
    async () => {
      for (const idPelanggan of uniqueIds) {
        const transaksiList = await localDb.transaksi
          .where('idPelanggan')
          .equals(idPelanggan)
          .toArray();

        const transaksiIds = transaksiList.map((tx) => tx.idTransaksi);
        if (transaksiIds.length > 0) {
          await localDb.transaksi.bulkDelete(transaksiIds);
        }
        await localDb.pelanggan.delete(idPelanggan);

        for (const tx of transaksiList) {
          await syncManager.simpanLokal({
            entityType: 'transaksi',
            entityId: tx.idTransaksi,
            action: 'delete',
            payload: { idTransaksi: tx.idTransaksi, idPelanggan },
          });
        }

        await syncManager.simpanLokal({
          entityType: 'pelanggan',
          entityId: idPelanggan,
          action: 'delete',
          payload: { idPelanggan },
        });
      }
    },
  );
}

export async function hapusPelanggan(idPelanggan: string): Promise<void> {
  await hapusPelangganMassal([idPelanggan]);
}

export async function catatTransaksi(
  input: CatatTransaksiInput,
): Promise<{ transaksi: Transaksi; pelanggan: Pelanggan; dendaTransaksi?: Transaksi }> {
  const sanitizedItems =
    input.tipe === 'utang' ? sanitizeTransaksiItems(input.items) : undefined;
  const computedNominal = sanitizedItems
    ? sanitizedItems.reduce((sum, item) => sum + item.qty * item.harga, 0)
    : input.nominal;
  const nominal = Math.round(computedNominal);
  if (!Number.isFinite(nominal) || nominal <= 0) {
    throw new Error('Nominal harus lebih dari Rp 0.');
  }

  const bukti =
    input.tipe === 'bayar'
      ? sanitizeBuktiBayar(input.buktiBayarDataUrl, input.buktiBayarSizeBytes)
      : {};
  const dendaDibayar =
    input.tipe === 'bayar' &&
    typeof input.dendaNominalDibayar === 'number' &&
    Number.isFinite(input.dendaNominalDibayar) &&
    input.dendaNominalDibayar > 0
      ? Math.round(input.dendaNominalDibayar)
      : 0;

  return localDb.transaction(
    'rw',
    [localDb.pelanggan, localDb.transaksi, localDb.syncQueue, localDb.sessionMeta],
    async () => {
      const existingPelanggan = await localDb.pelanggan.get(input.idPelanggan);
      if (!existingPelanggan) {
        throw new Error('Pelanggan tidak ditemukan.');
      }

      const nowDate = new Date();
      const now = nowDate.toISOString();
      const tanggalTx = input.tanggal || todayNoonUtcIso(nowDate);
      const defaultNote = input.tipe === 'bayar' ? 'Pembayaran tunai' : 'Catatan kasbon';
      const fallbackNote = sanitizedItems ? formatRingkasanBarang(sanitizedItems) : defaultNote;

      let dendaTransaksi: Transaksi | undefined;
      if (dendaDibayar > 0) {
        const dendaNote = (
          input.dendaKeterangan?.trim() ||
          existingPelanggan.dendaKeterangan?.trim() ||
          'Denda keterlambatan'
        ).slice(0, 500);
        dendaTransaksi = {
          idTransaksi: generateId(),
          idPelanggan: input.idPelanggan,
          idWarung: input.idWarung,
          tipe: 'utang',
          nominal: dendaDibayar,
          catatanBarang: dendaNote,
          isDenda: true,
          tanggal: tanggalTx,
          createdAt: now,
          updatedAt: now,
          syncStatus: 'pending',
        };
        await localDb.transaksi.put(dendaTransaksi);
      }

      const transaksi: Transaksi = {
        idTransaksi: generateId(),
        idPelanggan: input.idPelanggan,
        idWarung: input.idWarung,
        tipe: input.tipe,
        nominal,
        catatanBarang: (input.catatanBarang.trim() || fallbackNote || defaultNote).slice(0, 500),
        ...(sanitizedItems ? { items: sanitizedItems } : {}),
        ...(bukti.buktiBayarDataUrl
          ? {
              buktiBayarDataUrl: bukti.buktiBayarDataUrl,
              buktiBayarSizeBytes: bukti.buktiBayarSizeBytes,
            }
          : {}),
        tanggal: tanggalTx,
        createdAt: now,
        updatedAt: now,
        syncStatus: 'pending',
      };

      await localDb.transaksi.put(transaksi);

      // Jika mencatat kasbon baru beserta aturan tenggat/denda, perbarui metadata pelanggan
      if (input.tipe === 'utang' && input.jatuhTempo !== undefined) {
        const withTenggat = applyTenggatDendaFields(existingPelanggan, {
          jatuhTempo: input.jatuhTempo,
          dendaNominal: input.dendaNominal,
          dendaSkema: input.dendaSkema,
          dendaKeterangan: input.dendaKeterangan,
          dendaDibebaskan: false,
        });
        await localDb.pelanggan.put(withTenggat);
      }

      let pelanggan = await recalculatePelanggan(input.idPelanggan, now);

      // Jika pembayaran melunasi seluruh saldo, bersihkan tenggat/denda aktif agar siklus kasbon berikutnya bersih
      if (input.tipe === 'bayar' && pelanggan.sisaUtang === 0 && pelanggan.jatuhTempo) {
        pelanggan = {
          ...stripTenggatDendaFields(pelanggan),
          updatedAt: now,
          syncStatus: 'pending',
        };
        await localDb.pelanggan.put(pelanggan);
      }

      if (dendaTransaksi) {
        await syncManager.simpanLokal({
          entityType: 'transaksi',
          entityId: dendaTransaksi.idTransaksi,
          action: 'upsert',
          payload: toCloudPayload(dendaTransaksi),
        });
      }
      await syncManager.simpanLokal({
        entityType: 'transaksi',
        entityId: transaksi.idTransaksi,
        action: 'upsert',
        payload: toCloudPayload(transaksi),
      });
      await syncManager.simpanLokal({
        entityType: 'pelanggan',
        entityId: pelanggan.idPelanggan,
        action: 'upsert',
        payload: toCloudPayload(pelanggan),
      });

      return { transaksi, pelanggan, ...(dendaTransaksi ? { dendaTransaksi } : {}) };
    },
  );
}

export async function catatKasbonPelangganBaru(
  input: CatatKasbonPelangganBaruInput,
): Promise<{ transaksi: Transaksi; pelanggan: Pelanggan }> {
  const namaPelanggan = input.namaPelanggan.trim().slice(0, 120);
  if (!namaPelanggan) {
    throw new Error('Nama pelanggan wajib diisi.');
  }

  const sanitizedItems = sanitizeTransaksiItems(input.items);
  const computedNominal = sanitizedItems
    ? sanitizedItems.reduce((sum, item) => sum + item.qty * item.harga, 0)
    : input.nominal;
  const nominal = Math.round(computedNominal);
  if (!Number.isFinite(nominal) || nominal <= 0) {
    throw new Error('Nominal harus lebih dari Rp 0.');
  }

  const nomorWa = sanitizeOptionalNomorWa(input.nomorWa);

  const nowDate = new Date();
  const now = nowDate.toISOString();
  const idPelanggan = generateId();
  const tanggal = input.tanggal || todayNoonUtcIso(nowDate);
  const fallbackNote = sanitizedItems ? formatRingkasanBarang(sanitizedItems) : 'Catatan kasbon';

  const transaksi: Transaksi = {
    idTransaksi: generateId(),
    idPelanggan,
    idWarung: input.idWarung,
    tipe: 'utang',
    nominal,
    catatanBarang: (input.catatanBarang.trim() || fallbackNote || 'Catatan kasbon').slice(0, 500),
    ...(sanitizedItems ? { items: sanitizedItems } : {}),
    tanggal,
    createdAt: now,
    updatedAt: now,
    syncStatus: 'pending',
  };

  const summary = hitungUlangSaldo([transaksi]);
  const basePelanggan: Pelanggan = {
    idPelanggan,
    idWarung: input.idWarung,
    nama: namaPelanggan,
    catatan: (input.catatanPelanggan ?? '').trim().slice(0, 500),
    ...(nomorWa ? { nomorWa } : {}),
    totalUtang: summary.totalUtang,
    totalBayar: summary.totalBayar,
    sisaUtang: summary.sisaUtang,
    status: summary.status,
    lastDate: tanggal,
    lastNote: formatLastNoteFromTransaksi(transaksi).slice(0, 500),
    createdAt: now,
    updatedAt: now,
    syncStatus: 'pending',
  };
  const pelanggan =
    input.jatuhTempo !== undefined
      ? applyTenggatDendaFields(basePelanggan, {
          jatuhTempo: input.jatuhTempo,
          dendaNominal: input.dendaNominal,
          dendaSkema: input.dendaSkema,
          dendaKeterangan: input.dendaKeterangan,
          dendaDibebaskan: false,
        })
      : basePelanggan;

  await localDb.transaction(
    'rw',
    [localDb.pelanggan, localDb.transaksi, localDb.syncQueue, localDb.sessionMeta],
    async () => {
      await localDb.pelanggan.put(pelanggan);
      await localDb.transaksi.put(transaksi);

      await syncManager.simpanLokal({
        entityType: 'pelanggan',
        entityId: pelanggan.idPelanggan,
        action: 'upsert',
        payload: toCloudPayload(pelanggan),
      });
      await syncManager.simpanLokal({
        entityType: 'transaksi',
        entityId: transaksi.idTransaksi,
        action: 'upsert',
        payload: toCloudPayload(transaksi),
      });
    },
  );

  return { transaksi, pelanggan };
}

export async function editTransaksi(
  idTransaksi: string,
  input: EditTransaksiInput,
): Promise<{ transaksi: Transaksi; pelanggan: Pelanggan }> {
  const sanitizedInputItems =
    input.items !== undefined ? sanitizeTransaksiItems(input.items ?? undefined) : undefined;
  const preliminaryNominal = Math.round(
    sanitizedInputItems && input.tipe !== 'bayar'
      ? sanitizedInputItems.reduce((sum, item) => sum + item.qty * item.harga, 0)
      : input.nominal,
  );
  if (!Number.isFinite(preliminaryNominal) || preliminaryNominal <= 0) {
    throw new Error('Nominal harus lebih dari Rp 0.');
  }

  return localDb.transaction(
    'rw',
    [localDb.pelanggan, localDb.transaksi, localDb.syncQueue, localDb.sessionMeta],
    async () => {
      const existing = await localDb.transaksi.get(idTransaksi);
      if (!existing) {
        throw new Error('Transaksi tidak ditemukan.');
      }

      const now = new Date().toISOString();
      const nextTipe = input.tipe ?? existing.tipe;
      const nextItems =
        nextTipe === 'bayar'
          ? undefined
          : input.items !== undefined
            ? sanitizedInputItems
            : sanitizeTransaksiItems(existing.items);
      const finalNominal = Math.round(
        nextItems && input.items !== undefined
          ? nextItems.reduce((sum, item) => sum + item.qty * item.harga, 0)
          : input.nominal,
      );
      if (!Number.isFinite(finalNominal) || finalNominal <= 0) {
        throw new Error('Nominal harus lebih dari Rp 0.');
      }

      const defaultNote = nextTipe === 'bayar' ? 'Pembayaran tunai' : 'Catatan kasbon';
      const fallbackNote = nextItems ? formatRingkasanBarang(nextItems) : defaultNote;
      const {
        items: _prevItems,
        buktiBayarDataUrl: _prevBukti,
        buktiBayarSizeBytes: _prevSize,
        ...baseExisting
      } = existing;
      const nextBukti =
        nextTipe !== 'bayar'
          ? {}
          : input.buktiBayarDataUrl === null
            ? {}
            : input.buktiBayarDataUrl !== undefined
              ? sanitizeBuktiBayar(input.buktiBayarDataUrl, input.buktiBayarSizeBytes)
              : existing.buktiBayarDataUrl
                ? {
                    buktiBayarDataUrl: existing.buktiBayarDataUrl,
                    buktiBayarSizeBytes: existing.buktiBayarSizeBytes,
                  }
                : {};
      const updatedTx: Transaksi = {
        ...baseExisting,
        tipe: nextTipe,
        nominal: finalNominal,
        catatanBarang: (input.catatanBarang.trim() || fallbackNote || defaultNote).slice(0, 500),
        ...(nextItems ? { items: nextItems } : {}),
        ...(nextBukti.buktiBayarDataUrl
          ? {
              buktiBayarDataUrl: nextBukti.buktiBayarDataUrl,
              buktiBayarSizeBytes: nextBukti.buktiBayarSizeBytes,
            }
          : {}),
        tanggal: input.tanggal || existing.tanggal,
        updatedAt: now,
        syncStatus: 'pending',
      };

      await localDb.transaksi.put(updatedTx);
      const pelanggan = await recalculatePelanggan(existing.idPelanggan, now);

      await syncManager.simpanLokal({
        entityType: 'transaksi',
        entityId: updatedTx.idTransaksi,
        action: 'upsert',
        payload: toCloudPayload(updatedTx),
      });
      await syncManager.simpanLokal({
        entityType: 'pelanggan',
        entityId: pelanggan.idPelanggan,
        action: 'upsert',
        payload: toCloudPayload(pelanggan),
      });

      return { transaksi: updatedTx, pelanggan };
    },
  );
}

export async function hapusTransaksi(
  idTransaksi: string,
): Promise<{ deleted: Transaksi; pelanggan: Pelanggan }> {
  return localDb.transaction(
    'rw',
    [localDb.pelanggan, localDb.transaksi, localDb.syncQueue, localDb.sessionMeta],
    async () => {
      const existing = await localDb.transaksi.get(idTransaksi);
      if (!existing) {
        throw new Error('Transaksi tidak ditemukan.');
      }

      const now = new Date().toISOString();
      await localDb.transaksi.delete(idTransaksi);
      const pelanggan = await recalculatePelanggan(existing.idPelanggan, now);

      await syncManager.simpanLokal({
        entityType: 'transaksi',
        entityId: idTransaksi,
        action: 'delete',
        payload: { idTransaksi, idPelanggan: existing.idPelanggan },
      });
      await syncManager.simpanLokal({
        entityType: 'pelanggan',
        entityId: pelanggan.idPelanggan,
        action: 'upsert',
        payload: toCloudPayload(pelanggan),
      });

      return { deleted: existing, pelanggan };
    },
  );
}

export async function pulihkanTransaksi(
  snapshot: Transaksi,
): Promise<{ transaksi: Transaksi; pelanggan: Pelanggan }> {
  return localDb.transaction(
    'rw',
    [localDb.pelanggan, localDb.transaksi, localDb.syncQueue, localDb.sessionMeta],
    async () => {
      const existingPelanggan = await localDb.pelanggan.get(snapshot.idPelanggan);
      if (!existingPelanggan) {
        throw new Error('Pelanggan tidak ditemukan.');
      }

      const now = new Date().toISOString();
      const restored: Transaksi = {
        ...snapshot,
        updatedAt: now,
        syncStatus: 'pending',
      };

      await localDb.transaksi.put(restored);
      const pelanggan = await recalculatePelanggan(snapshot.idPelanggan, now);

      await syncManager.simpanLokal({
        entityType: 'transaksi',
        entityId: restored.idTransaksi,
        action: 'upsert',
        payload: toCloudPayload(restored),
      });
      await syncManager.simpanLokal({
        entityType: 'pelanggan',
        entityId: pelanggan.idPelanggan,
        action: 'upsert',
        payload: toCloudPayload(pelanggan),
      });

      return { transaksi: restored, pelanggan };
    },
  );
}

export async function hapusTransaksiMassal(
  idPelanggan: string,
  idTransaksiList: string[],
): Promise<Pelanggan> {
  const uniqueIds = Array.from(new Set(idTransaksiList)).filter(Boolean);

  return localDb.transaction(
    'rw',
    [localDb.pelanggan, localDb.transaksi, localDb.syncQueue, localDb.sessionMeta],
    async () => {
      const existingPelanggan = await localDb.pelanggan.get(idPelanggan);
      if (!existingPelanggan) {
        throw new Error('Pelanggan tidak ditemukan.');
      }

      const ownedTransactions = await localDb.transaksi
        .where('idPelanggan')
        .equals(idPelanggan)
        .toArray();
      const ownedIds = new Set(ownedTransactions.map((tx) => tx.idTransaksi));
      const verifiedIds = uniqueIds.filter((id) => ownedIds.has(id));

      if (verifiedIds.length > 0) {
        await localDb.transaksi.bulkDelete(verifiedIds);
      }

      const now = new Date().toISOString();
      const pelanggan = await recalculatePelanggan(idPelanggan, now);

      for (const idTransaksi of verifiedIds) {
        await syncManager.simpanLokal({
          entityType: 'transaksi',
          entityId: idTransaksi,
          action: 'delete',
          payload: { idTransaksi, idPelanggan },
        });
      }

      await syncManager.simpanLokal({
        entityType: 'pelanggan',
        entityId: pelanggan.idPelanggan,
        action: 'upsert',
        payload: toCloudPayload(pelanggan),
      });

      return pelanggan;
    },
  );
}

export async function bersihkanAntreanNamaWarung(idWarung: string): Promise<void> {
  const queuedWarung = await localDb.syncQueue
    .where('entityType')
    .equals('warung')
    .toArray();
  const idsToDelete = queuedWarung
    .filter((item) => item.entityId === idWarung && item.id !== undefined)
    .map((item) => item.id as number);
  if (idsToDelete.length > 0) {
    await localDb.syncQueue.bulkDelete(idsToDelete);
  }
}

export async function ubahNamaWarungLokal(
  idWarung: string,
  namaWarung: string,
): Promise<WarungSession> {
  const trimmed = namaWarung.trim().slice(0, 80);
  if (!trimmed) {
    throw new Error('Nama warung wajib diisi.');
  }

  return localDb.transaction(
    'rw',
    [localDb.pelanggan, localDb.transaksi, localDb.syncQueue, localDb.sessionMeta],
    async () => {
      const existingMeta = await localDb.sessionMeta.get(SESSION_META_KEYS.WARUNG_SESSION);
      let baseSession: WarungSession = {
        idWarung,
        namaWarung: trimmed,
        loggedInAt: new Date().toISOString(),
      };

      if (existingMeta) {
        try {
          const parsed = JSON.parse(existingMeta.value) as WarungSession;
          if (parsed.idWarung === idWarung) {
            baseSession = {
              ...parsed,
              namaWarung: trimmed,
            };
          }
        } catch {
          // Gunakan baseSession baru jika JSON lama tidak valid
        }
      }

      const now = new Date().toISOString();
      await localDb.sessionMeta.put({
        key: SESSION_META_KEYS.WARUNG_SESSION,
        value: JSON.stringify(baseSession),
      });

      await bersihkanAntreanNamaWarung(idWarung);
      await syncManager.simpanLokal({
        entityType: 'warung',
        entityId: idWarung,
        action: 'upsert',
        payload: {
          idWarung,
          namaWarung: trimmed,
          updatedAt: now,
        },
      });

      return baseSession;
    },
  );
}

export async function aturTenggatPelanggan(
  idPelanggan: string,
  input: TenggatDendaInput,
): Promise<Pelanggan> {
  return localDb.transaction(
    'rw',
    [localDb.pelanggan, localDb.transaksi, localDb.syncQueue, localDb.sessionMeta],
    async () => {
      const existing = await localDb.pelanggan.get(idPelanggan);
      if (!existing) {
        throw new Error('Pelanggan tidak ditemukan.');
      }

      const now = new Date().toISOString();
      const updated: Pelanggan = {
        ...applyTenggatDendaFields(existing, input),
        updatedAt: now,
        syncStatus: 'pending',
      };

      await localDb.pelanggan.put(updated);
      await syncManager.simpanLokal({
        entityType: 'pelanggan',
        entityId: updated.idPelanggan,
        action: 'upsert',
        payload: toCloudPayload(updated),
      });

      return updated;
    },
  );
}

export async function bebaskanDendaPelanggan(
  idPelanggan: string,
  dibebaskan = true,
): Promise<Pelanggan> {
  return localDb.transaction(
    'rw',
    [localDb.pelanggan, localDb.transaksi, localDb.syncQueue, localDb.sessionMeta],
    async () => {
      const existing = await localDb.pelanggan.get(idPelanggan);
      if (!existing) {
        throw new Error('Pelanggan tidak ditemukan.');
      }

      const now = new Date().toISOString();
      const updated: Pelanggan = {
        ...existing,
        dendaDibebaskan: Boolean(dibebaskan),
        updatedAt: now,
        syncStatus: 'pending',
      };

      await localDb.pelanggan.put(updated);
      await syncManager.simpanLokal({
        entityType: 'pelanggan',
        entityId: updated.idPelanggan,
        action: 'upsert',
        payload: toCloudPayload(updated),
      });

      return updated;
    },
  );
}
