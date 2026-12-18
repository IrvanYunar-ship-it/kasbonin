export type ThemeName = 'violet-pink' | 'warung-segar' | 'berry-velvet';

export type SyncStatus = 'pending' | 'synced' | 'failed';

export type TransaksiTipe = 'utang' | 'bayar';

export type UserRole = 'warung' | 'admin';

export type WarungAccountStatus = 'pending' | 'active' | 'disabled';

export type DendaSkema = 'sekali' | 'harian' | 'bulanan';

export interface TransaksiItem {
  nama: string;
  qty: number;
  harga: number;
}

export type StatusPelanggan = 'belum_lunas' | 'lunas';

export interface WarungSession {
  role?: 'warung';
  idWarung: string;
  namaWarung: string;
  email?: string;
  nomorWa?: string;
  isActive?: boolean;
  accountStatus?: WarungAccountStatus;
  loggedInAt: string;
}

export interface AdminSession {
  role: 'admin';
  email: string;
  loggedInAt: string;
}

export type AppSession = WarungSession | AdminSession;

export interface Pelanggan {
  idPelanggan: string;
  idWarung: string;
  nama: string;
  catatan: string;
  nomorWa?: string;
  jatuhTempo?: string;
  dendaNominal?: number;
  dendaSkema?: DendaSkema;
  dendaKeterangan?: string;
  dendaDibebaskan?: boolean;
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
  buktiBayarDataUrl?: string;
  buktiBayarSizeBytes?: number;
  isDenda?: boolean;
  tanggal: string;
  createdAt: string;
  updatedAt: string;
  syncStatus: SyncStatus;
}

export type SyncFailureReason =
  | 'warung_name_conflict'
  | 'invalid_payload'
  | 'forbidden_entity'
  | 'quota_exceeded'
  | 'account_disabled'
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
