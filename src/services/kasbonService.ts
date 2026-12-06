import { localDb, SESSION_META_KEYS } from '../db/localDb';
import type {
  Pelanggan,
  SyncStatus,
  Transaksi,
  TransaksiItem,
  TransaksiTipe,
  WarungSession,
} from '../types/domain';
import { hitungUlangSaldo } from './saldo';
import { syncManager } from './syncManager';

export interface TambahPelangganInput {
  idWarung: string;
  nama: string;
  catatan?: string;
}

export interface EditPelangganInput {
  nama: string;
  catatan?: string;
}

export interface CatatTransaksiInput {
  idWarung: string;
  idPelanggan: string;
  tipe: TransaksiTipe;
  nominal: number;
  catatanBarang: string;
  items?: TransaksiItem[];
  tanggal: string;
}

export interface CatatKasbonPelangganBaruInput {
  idWarung: string;
  namaPelanggan: string;
  catatanPelanggan?: string;
  nominal: number;
  catatanBarang: string;
  items?: TransaksiItem[];
  tanggal: string;
}

export interface EditTransaksiInput {
  tipe?: TransaksiTipe;
  nominal: number;
  catatanBarang: string;
  items?: TransaksiItem[] | null;
  tanggal: string;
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
  const updated: Pelanggan = {
    ...existing,
    totalUtang: summary.totalUtang,
    totalBayar: summary.totalBayar,
    sisaUtang: summary.sisaUtang,
    status: summary.status,
    lastDate: resolveLastDate(transaksiList, todayNoonUtcIso(new Date(existing.createdAt))),
    updatedAt: now,
    syncStatus: 'pending',
  };

  await localDb.pelanggan.put(updated);
  return updated;
}

export async function tambahPelanggan(input: TambahPelangganInput): Promise<Pelanggan> {
  const nama = input.nama.trim().slice(0, 120);
  if (!nama) {
    throw new Error('Nama pelanggan wajib diisi.');
  }

  const nowDate = new Date();
  const now = nowDate.toISOString();
  const pelanggan: Pelanggan = {
    idPelanggan: generateId(),
    idWarung: input.idWarung,
    nama,
    catatan: (input.catatan ?? '').trim().slice(0, 500),
    totalUtang: 0,
    totalBayar: 0,
    sisaUtang: 0,
    status: 'lunas',
    lastDate: todayNoonUtcIso(nowDate),
    createdAt: now,
    updatedAt: now,
    syncStatus: 'pending',
  };

  await localDb.transaction(
    'rw',
    [localDb.pelanggan, localDb.transaksi, localDb.syncQueue, localDb.sessionMeta],
    async () => {
      await localDb.pelanggan.put(pelanggan);
      await syncManager.simpanLokal({
        entityType: 'pelanggan',
        entityId: pelanggan.idPelanggan,
        action: 'upsert',
        payload: toCloudPayload(pelanggan),
      });
    },
  );

  return pelanggan;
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
      const updated: Pelanggan = {
        ...existing,
        nama,
        catatan:
          input.catatan !== undefined ? input.catatan.trim().slice(0, 500) : existing.catatan,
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
): Promise<{ transaksi: Transaksi; pelanggan: Pelanggan }> {
  const sanitizedItems =
    input.tipe === 'utang' ? sanitizeTransaksiItems(input.items) : undefined;
  const computedNominal = sanitizedItems
    ? sanitizedItems.reduce((sum, item) => sum + item.qty * item.harga, 0)
    : input.nominal;
  const nominal = Math.round(computedNominal);
  if (!Number.isFinite(nominal) || nominal <= 0) {
    throw new Error('Nominal harus lebih dari Rp 0.');
  }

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
      const defaultNote = input.tipe === 'bayar' ? 'Pembayaran tunai' : 'Catatan kasbon';
      const fallbackNote = sanitizedItems ? formatRingkasanBarang(sanitizedItems) : defaultNote;
      const transaksi: Transaksi = {
        idTransaksi: generateId(),
        idPelanggan: input.idPelanggan,
        idWarung: input.idWarung,
        tipe: input.tipe,
        nominal,
        catatanBarang: (input.catatanBarang.trim() || fallbackNote || defaultNote).slice(0, 500),
        ...(sanitizedItems ? { items: sanitizedItems } : {}),
        tanggal: input.tanggal || todayNoonUtcIso(nowDate),
        createdAt: now,
        updatedAt: now,
        syncStatus: 'pending',
      };

      await localDb.transaksi.put(transaksi);
      const pelanggan = await recalculatePelanggan(input.idPelanggan, now);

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

      return { transaksi, pelanggan };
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
  const pelanggan: Pelanggan = {
    idPelanggan,
    idWarung: input.idWarung,
    nama: namaPelanggan,
    catatan: (input.catatanPelanggan ?? '').trim().slice(0, 500),
    totalUtang: summary.totalUtang,
    totalBayar: summary.totalBayar,
    sisaUtang: summary.sisaUtang,
    status: summary.status,
    lastDate: tanggal,
    createdAt: now,
    updatedAt: now,
    syncStatus: 'pending',
  };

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
      const { items: _prevItems, ...baseExisting } = existing;
      const updatedTx: Transaksi = {
        ...baseExisting,
        tipe: nextTipe,
        nominal: finalNominal,
        catatanBarang: (input.catatanBarang.trim() || fallbackNote || defaultNote).slice(0, 500),
        ...(nextItems ? { items: nextItems } : {}),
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
