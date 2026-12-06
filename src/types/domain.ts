export type ThemeName = 'violet-pink' | 'warung-segar' | 'berry-velvet';

export type SyncStatus = 'pending' | 'synced' | 'failed';

export type TransaksiTipe = 'utang' | 'bayar';

export interface TransaksiItem {
  nama: string;
  qty: number;
  harga: number;
}

export type StatusPelanggan = 'belum_lunas' | 'lunas';

export interface WarungSession {
  idWarung: string;
  namaWarung: string;
  loggedInAt: string;
}

export interface Pelanggan {
  idPelanggan: string;
  idWarung: string;
  nama: string;
  catatan: string;
  totalUtang: number;
  totalBayar: number;
  sisaUtang: number;
  status: StatusPelanggan;
  lastDate: string;
  createdAt: string;
  updatedAt: string;
  syncStatus: SyncStatus;
}

export interface Transaksi {
  idTransaksi: string;
  idPelanggan: string;
  idWarung: string;
  tipe: TransaksiTipe;
  nominal: number;
  catatanBarang: string;
  items?: TransaksiItem[];
  tanggal: string;
  createdAt: string;
  updatedAt: string;
  syncStatus: SyncStatus;
}

export type SyncFailureReason =
  | 'warung_name_conflict'
  | 'invalid_payload'
  | 'forbidden_entity'
  | 'server_error';

export interface SyncQueueItem {
  id?: number;
  entityType: 'pelanggan' | 'transaksi' | 'warung';
  entityId: string;
  action: 'upsert' | 'delete';
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  permanentFailure?: boolean;
  failureReason?: SyncFailureReason;
  failureMessage?: string;
}
