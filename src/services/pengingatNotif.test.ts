import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Pelanggan } from '../types/domain';
import {
  bacaPrefPengingat,
  buatCopyNotifikasi,
  dateKeyHariIni,
  hitungRingkasanPengingat,
  kirimNotifikasiOs,
  sudahDiberitahu,
  tandaiTerkirim,
  tulisPrefPengingat,
  statusIzinNotifikasi,
} from './pengingatNotif';
import { formatRupiah } from './saldo';

const TANGGACU = new Date(2026, 11, 19); // 19 Desember 2026

function buatPelanggan(overrides: Partial<Pelanggan>): Pelanggan {
  return {
    idPelanggan: 'p-default',
    idWarung: 'w1',
    nama: 'Pelanggan',
    catatan: '',
    totalUtang: 0,
    totalBayar: 0,
    sisaUtang: 0,
    status: 'belum_lunas',
    lastDate: '',
    createdAt: '',
    updatedAt: '',
    syncStatus: 'synced',
    ...overrides,
  };
}

function stubWindowDenganLocalStorage(): Map<string, string> {
  const store = new Map<string, string>();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
  });
  return store;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('hitungRingkasanPengingat', () => {
  it('memfilter pelanggan tanpa jatuh tempo atau tanpa sisa utang', () => {
    const ringkasan = hitungRingkasanPengingat(
      [
        buatPelanggan({ sisaUtang: 10_000, jatuhTempo: '2026-12-19' }),
        buatPelanggan({ sisaUtang: 10_000, jatuhTempo: undefined }),
        buatPelanggan({ sisaUtang: 0, jatuhTempo: '2026-12-19' }),
        buatPelanggan({ sisaUtang: 10_000, jatuhTempo: '2026-12-25' }),
      ],
      TANGGACU,
    );

    expect(ringkasan.countPerluPengingat).toBe(1);
    expect(ringkasan.adaYangPerlu).toBe(true);
    expect(ringkasan.items[0].pelanggan.nama).toBe('Pelanggan');
  });

  it('menghitung jumlah per status dan mengurutkan dari paling genting', () => {
    const ringkasan = hitungRingkasanPengingat(
      [
        buatPelanggan({ idPelanggan: 'p1', nama: 'Mendung', sisaUtang: 10_000, jatuhTempo: '2026-12-21' }),
        buatPelanggan({ idPelanggan: 'p2', nama: 'Telat', sisaUtang: 20_000, jatuhTempo: '2026-12-10' }),
        buatPelanggan({ idPelanggan: 'p3', nama: 'HariIni', sisaUtang: 30_000, jatuhTempo: '2026-12-19' }),
      ],
      TANGGACU,
    );

    expect(ringkasan.countLewat).toBe(1);
    expect(ringkasan.countJatuhTempo).toBe(1);
    expect(ringkasan.countMendekati).toBe(1);
    expect(ringkasan.items.map((item) => item.pelanggan.idPelanggan)).toEqual(['p2', 'p3', 'p1']);
  });

  it('mengembalikan ringkasan kosong saat tidak ada yang perlu diingatkan', () => {
    const ringkasan = hitungRingkasanPengingat([], TANGGACU);
    expect(ringkasan.adaYangPerlu).toBe(false);
    expect(ringkasan.items).toEqual([]);
  });
});

describe('buatCopyNotifikasi', () => {
  it('menyusun copy untuk satu pelanggan jatuh tempo hari ini', () => {
    const ringkasan = hitungRingkasanPengingat(
      [buatPelanggan({ nama: 'Sari', sisaUtang: 45_000, jatuhTempo: '2026-12-19' })],
      TANGGACU,
    );
    const copy = buatCopyNotifikasi(ringkasan);

    expect(copy).not.toBeNull();
    expect(copy!.title).toBe('Tagihan jatuh tempo');
    expect(copy!.body).toBe(`Kasbon Sari jatuh tempo hari ini. Total ${formatRupiah(45_000)}.`);
  });

  it('menyebut denda saat pelanggan lewat tenggat dengan denda aktif', () => {
    const ringkasan = hitungRingkasanPengingat(
      [
        buatPelanggan({
          nama: 'Sari',
          sisaUtang: 45_000,
          jatuhTempo: '2026-12-10',
          dendaNominal: 5_000,
          dendaSkema: 'sekali',
        }),
      ],
      TANGGACU,
    );
    const copy = buatCopyNotifikasi(ringkasan);

    expect(copy!.title).toBe('Kasbon terlambat');
    expect(copy!.body).toContain('lewat 9 hari');
    expect(copy!.body).toContain('sudah termasuk denda');
    expect(copy!.body).toContain(formatRupiah(50_000));
  });

  it('tidak menyebut denda saat pelanggan lewat tanpa denda', () => {
    const ringkasan = hitungRingkasanPengingat(
      [buatPelanggan({ nama: 'Sari', sisaUtang: 45_000, jatuhTempo: '2026-12-10' })],
      TANGGACU,
    );
    const copy = buatCopyNotifikasi(ringkasan);

    expect(copy!.title).toBe('Kasbon terlambat');
    expect(copy!.body).not.toContain('denda');
    expect(copy!.body).toContain(formatRupiah(45_000));
  });

  it('menyusun copy untuk satu pelanggan mendekati tenggat', () => {
    const ringkasan = hitungRingkasanPengingat(
      [buatPelanggan({ nama: 'Sari', sisaUtang: 45_000, jatuhTempo: '2026-12-21' })],
      TANGGACU,
    );
    const copy = buatCopyNotifikasi(ringkasan);

    expect(copy!.title).toBe('Tenggat 2 hari lagi');
    expect(copy!.body).toContain('Kasbon Sari jatuh tempo');
  });

  it('menggabungkan nama pelanggan hingga tiga dan menambah jumlah sisanya', () => {
    const tiga = hitungRingkasanPengingat(
      [
        buatPelanggan({ idPelanggan: 'a', nama: 'Ayu', sisaUtang: 10_000, jatuhTempo: '2026-12-19' }),
        buatPelanggan({ idPelanggan: 'b', nama: 'Budi', sisaUtang: 10_000, jatuhTempo: '2026-12-19' }),
        buatPelanggan({ idPelanggan: 'c', nama: 'Citra', sisaUtang: 10_000, jatuhTempo: '2026-12-19' }),
      ],
      TANGGACU,
    );
    const copyTiga = buatCopyNotifikasi(tiga);
    expect(copyTiga!.title).toBe('3 kasbon jatuh tempo');
    expect(copyTiga!.body).toBe('Ayu, Budi, dan Citra perlu diingatkan hari ini.');

    const empat = hitungRingkasanPengingat(
      [
        ...tiga.items.map((item) => item.pelanggan),
        buatPelanggan({ idPelanggan: 'd', nama: 'Dewi', sisaUtang: 10_000, jatuhTempo: '2026-12-19' }),
      ],
      TANGGACU,
    );
    const copyEmpat = buatCopyNotifikasi(empat);
    expect(copyEmpat!.title).toBe('4 kasbon jatuh tempo');
    expect(copyEmpat!.body).toContain('dan 1 lainnya');
  });

  it('mengubah judul menjadi terlambat saat ada pelanggan yang lewat', () => {
    const ringkasan = hitungRingkasanPengingat(
      [
        buatPelanggan({ idPelanggan: 'a', nama: 'Ayu', sisaUtang: 10_000, jatuhTempo: '2026-12-10' }),
        buatPelanggan({ idPelanggan: 'b', nama: 'Budi', sisaUtang: 10_000, jatuhTempo: '2026-12-19' }),
        buatPelanggan({ idPelanggan: 'c', nama: 'Citra', sisaUtang: 10_000, jatuhTempo: '2026-12-19' }),
      ],
      TANGGACU,
    );
    const copy = buatCopyNotifikasi(ringkasan);

    expect(copy!.title).toBe('3 kasbon terlambat');
    expect(copy!.body).toContain('sudah melewati batas jatuh tempo');
  });

  it('mengembalikan null saat tidak ada yang perlu diingatkan', () => {
    expect(buatCopyNotifikasi(hitungRingkasanPengingat([], TANGGACU))).toBeNull();
  });

  it('stateKey sama untuk kondisi identik dan berubah saat status berubah', () => {
    const pelanggan = buatPelanggan({ nama: 'Sari', sisaUtang: 45_000, jatuhTempo: '2026-12-19' });
    const ringkasanSatu = hitungRingkasanPengingat([pelanggan], TANGGACU);
    const ringkasanDua = hitungRingkasanPengingat([pelanggan], TANGGACU);

    const copySatu = buatCopyNotifikasi(ringkasanSatu)!;
    const copyDua = buatCopyNotifikasi(ringkasanDua)!;
    expect(copySatu.stateKey).toBe(copyDua.stateKey);

    const berubah = hitungRingkasanPengingat(
      [buatPelanggan({ ...pelanggan, jatuhTempo: '2026-12-10' })],
      TANGGACU,
    );
    expect(buatCopyNotifikasi(berubah)!.stateKey).not.toBe(copySatu.stateKey);
  });
});

describe('dateKeyHariIni', () => {
  it('memformat tanggal lokal menjadi YYYY-MM-DD', () => {
    expect(dateKeyHariIni(new Date(2026, 11, 19))).toBe('2026-12-19');
  });
});

describe('preferensi dan supresi notifikasi', () => {
  it('pref aktif secara default dan bisa dimatikan lalu dinyalakan lagi', () => {
    stubWindowDenganLocalStorage();

    expect(bacaPrefPengingat()).toBe(true);
    tulisPrefPengingat(false);
    expect(bacaPrefPengingat()).toBe(false);
    tulisPrefPengingat(true);
    expect(bacaPrefPengingat()).toBe(true);
  });

  it('supresi per idWarung, tanggal, dan stateKey', () => {
    stubWindowDenganLocalStorage();

    expect(sudahDiberitahu('w1', '2026-12-19', 'abc')).toBe(false);
    tandaiTerkirim('w1', '2026-12-19', 'abc');

    expect(sudahDiberitahu('w1', '2026-12-19', 'abc')).toBe(true);
    expect(sudahDiberitahu('w1', '2026-12-20', 'abc')).toBe(false);
    expect(sudahDiberitahu('w1', '2026-12-19', 'xyz')).toBe(false);
    expect(sudahDiberitahu('w2', '2026-12-19', 'abc')).toBe(false);
  });

  it('status izin dan pengiriman notifikasi aman di lingkungan tanpa Notification', async () => {
    stubWindowDenganLocalStorage();

    expect(statusIzinNotifikasi()).toBe('unsupported');
    await expect(kirimNotifikasiOs({ title: 'x', body: 'y' })).resolves.toBe(false);
  });
});