import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { localDb } from '../db/localDb';
import {
  bacaPrefPengingat,
  buatCopyNotifikasi,
  dateKeyHariIni,
  hitungRingkasanPengingat,
  kirimNotifikasiOs,
  sudahDiberitahu,
  tandaiTerkirim,
} from '../services/pengingatNotif';
import type { Pelanggan } from '../types/domain';

const INTERVAL_CEK_PENGINGAT_MS = 60 * 60 * 1000;
const TAG_NOTIF_PENGINGAT = 'pengingat-jatuh-tempo';

export interface UsePengingatNotifOptions {
  idWarung: string | null;
  onBukaPengingat: () => void;
}

/**
 * Notifikasi pengingat jatuh tempo untuk pemilik warung:
 * cek saat app dibuka, kembali ke foreground, dan interval ringan;
 * supresi anti-spam per hari + per status tenggat.
 */
export function usePengingatNotif({ idWarung, onBukaPengingat }: UsePengingatNotifOptions) {
  const onBukaPengingatRef = useRef(onBukaPengingat);
  onBukaPengingatRef.current = onBukaPengingat;

  const sedangCekRef = useRef(false);

  const pelangganList = useLiveQuery(
    () =>
      idWarung
        ? localDb.pelanggan.where('idWarung').equals(idWarung).toArray()
        : Promise.resolve<Pelanggan[]>([]),
    [idWarung],
    undefined,
  );
  const list = useMemo(() => pelangganList ?? [], [pelangganList]);

  const jalankanCek = useCallback(async () => {
    if (typeof window === 'undefined' || !idWarung) return;
    if (sedangCekRef.current) return;
    sedangCekRef.current = true;
    try {
      if (!bacaPrefPengingat()) return;
      const ringkasan = hitungRingkasanPengingat(list);
      if (!ringkasan.adaYangPerlu) return;
      const copy = buatCopyNotifikasi(ringkasan);
      if (!copy) return;
      const dateKey = dateKeyHariIni();
      if (sudahDiberitahu(idWarung, dateKey, copy.stateKey)) return;
      const dikirim = await kirimNotifikasiOs({
        title: copy.title,
        body: copy.body,
        tag: TAG_NOTIF_PENGINGAT,
      });
      if (dikirim) {
        tandaiTerkirim(idWarung, dateKey, copy.stateKey);
      }
    } finally {
      sedangCekRef.current = false;
    }
  }, [idWarung, list]);

  // 1) Cek saat pertama kali dimuat / data berubah
  useEffect(() => {
    void jalankanCek();
  }, [jalankanCek]);

  // 2) Cek saat kembali ke foreground
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisible = () => {
      if (document.visibilityState === 'visible') {
        void jalankanCek();
      }
    };
    document.addEventListener('visibilitychange', handleVisible);
    return () => document.removeEventListener('visibilitychange', handleVisible);
  }, [jalankanCek]);

  // 3) Interval ringan saat tab masih terbuka
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void jalankanCek();
      }
    }, INTERVAL_CEK_PENGINGAT_MS);
    return () => window.clearInterval(timer);
  }, [jalankanCek]);

  // 4) Klik notifikasi dari service worker -> buka daftar pengingat
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.serviceWorker) return;
    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string } | undefined;
      if (data?.type === 'pengingat-klik') {
        onBukaPengingatRef.current();
      }
    };
    navigator.serviceWorker.addEventListener('message', handleSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', handleSwMessage);
  }, []);
}