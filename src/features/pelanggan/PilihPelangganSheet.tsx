import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowRight, ChevronRight, Plus, Search, UserPlus, Users, X } from 'lucide-react';
import {
  AvatarSquircle,
  Badge,
  BottomSheet,
  ClayButton,
  ClayInput,
  pickAvatarTone,
} from '../../components/ui';
import { localDb } from '../../db/localDb';
import { formatRupiah, isValidNomorWa, normalisasiNomorWa } from '../../services/saldo';
import type { Pelanggan } from '../../types/domain';
import { filterAndSortPelanggan, getPelangganDisplayStatus } from './pelangganUtils';

export interface PilihPelangganSheetProps {
  open: boolean;
  idWarung: string;
  onClose: () => void;
  onSelectExisting: (pelanggan: Pelanggan) => void;
  onCreateNewDraft: (draft: { nama: string; catatan: string; nomorWa?: string }) => void;
}

export function PilihPelangganSheet({
  open,
  idWarung,
  onClose,
  onSelectExisting,
  onCreateNewDraft,
}: PilihPelangganSheetProps) {
  const formId = useId();
  const [query, setQuery] = useState('');
  const [modeOverride, setModeOverride] = useState<'pick' | 'new' | null>(null);
  const [namaBaru, setNamaBaru] = useState('');
  const [nomorWaBaru, setNomorWaBaru] = useState('');
  const [catatanBaru, setCatatanBaru] = useState('');
  const [namaError, setNamaError] = useState<string | undefined>(undefined);
  const [nomorWaError, setNomorWaError] = useState<string | undefined>(undefined);

  const pelangganList = useLiveQuery(
    () => localDb.pelanggan.where('idWarung').equals(idWarung).toArray(),
    [idWarung],
    undefined,
  );

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setModeOverride(null);
    setNamaBaru('');
    setNomorWaBaru('');
    setCatatanBaru('');
    setNamaError(undefined);
    setNomorWaError(undefined);
  }, [open]);

  const hasPelanggan = (pelangganList?.length ?? 0) > 0;
  const effectiveMode: 'pick' | 'new' =
    modeOverride ?? (pelangganList !== undefined && pelangganList.length === 0 ? 'new' : 'pick');

  const sortedPelanggan = useMemo(
    () =>
      filterAndSortPelanggan(pelangganList ?? [], {
        query,
        filter: 'semua',
        sort: 'terbaru',
      }).allVisible,
    [pelangganList, query],
  );

  const trimmedQuery = query.trim();
  const hasExactMatch = useMemo(() => {
    if (!trimmedQuery || !pelangganList) return false;
    const lowered = trimmedQuery.toLowerCase();
    return pelangganList.some((p) => p.nama.trim().toLowerCase() === lowered);
  }, [pelangganList, trimmedQuery]);

  const switchToNewMode = (prefillNama = '') => {
    setNamaBaru(prefillNama);
    setNamaError(undefined);
    setModeOverride('new');
  };

  const handleSubmitNewDraft = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedNama = namaBaru.trim();
    if (!trimmedNama) {
      setNamaError('Nama pelanggan wajib diisi.');
      return;
    }
    const trimmedWa = nomorWaBaru.trim();
    if (trimmedWa && !isValidNomorWa(trimmedWa)) {
      setNomorWaError('Format nomor WhatsApp tidak valid (9–15 digit, diawali 08 atau 62).');
      return;
    }
    setNamaError(undefined);
    setNomorWaError(undefined);
    onCreateNewDraft({
      nama: trimmedNama,
      catatan: catatanBaru.trim(),
      ...(trimmedWa ? { nomorWa: normalisasiNomorWa(trimmedWa) } : {}),
    });
  };

  const footer =
    effectiveMode === 'pick' ? (
      <ClayButton
        variant="primary"
        size="md"
        fullWidth
        leftIcon={<UserPlus className="w-4 h-4" />}
        onClick={() => switchToNewMode(trimmedQuery)}
      >
        Pelanggan Baru
      </ClayButton>
    ) : (
      <>
        {hasPelanggan ? (
          <ClayButton
            variant="secondary"
            size="md"
            fullWidth
            onClick={() => setModeOverride('pick')}
          >
            Kembali
          </ClayButton>
        ) : null}
        <ClayButton
          type="submit"
          form={formId}
          variant="primary"
          size="md"
          fullWidth
          rightIcon={<ArrowRight className="w-4 h-4" />}
        >
          Lanjut Catat Kasbon
        </ClayButton>
      </>
    );

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={effectiveMode === 'pick' ? 'Siapa yang kasbon?' : 'Pelanggan Baru'}
      subtitle={
        effectiveMode === 'pick'
          ? 'Pilih pelanggan atau tambah nama baru'
          : 'Data pelanggan otomatis tersimpan setelah kasbon dicatat.'
      }
      footer={footer}
    >
      {effectiveMode === 'pick' ? (
        <div className="flex flex-col gap-3">
          <ClayInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari atau ketik nama pelanggan"
            aria-label="Cari atau ketik nama pelanggan"
            leftIcon={<Search className="w-4 h-4" />}
            rightSlot={
              query ? (
                <button
                  type="button"
                  aria-label="Hapus pencarian"
                  onClick={() => setQuery('')}
                  className="w-10 h-10 rounded-xl border-0 bg-transparent cursor-pointer inline-flex items-center justify-center"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <X className="w-4 h-4" />
                </button>
              ) : undefined
            }
          />

          {trimmedQuery && !hasExactMatch ? (
            <button
              type="button"
              onClick={() => switchToNewMode(trimmedQuery)}
              className="clay-press w-full rounded-[14px] px-3.5 py-3 flex items-center justify-between gap-2 text-left cursor-pointer"
              style={{
                background: 'var(--primary-tint)',
                border: '1.5px solid var(--border-input)',
                color: 'var(--primary)',
              }}
            >
              <span className="inline-flex items-center gap-2 min-w-0 text-xs font-bold">
                <Plus className="w-4 h-4 shrink-0" />
                <span className="truncate">{`Pelanggan baru "${trimmedQuery}"`}</span>
              </span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </button>
          ) : null}

          {pelangganList === undefined ? (
            <div className="flex flex-col gap-2">
              <div className="clay-skeleton h-14 rounded-[14px]" />
              <div className="clay-skeleton h-14 rounded-[14px]" />
            </div>
          ) : sortedPelanggan.length === 0 ? (
            <div
              className="rounded-[16px] px-4 py-6 text-center flex flex-col items-center gap-2"
              style={{
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-input)',
              }}
            >
              <Users className="w-5 h-5" style={{ color: 'var(--text-muted)' }} />
              <p className="m-0 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                {trimmedQuery
                  ? `Belum ada pelanggan bernama "${trimmedQuery}".`
                  : 'Belum ada daftar pelanggan.'}
              </p>
            </div>
          ) : (
            <div
              className="rounded-[16px] overflow-hidden"
              style={{
                background: 'var(--surface-white)',
                border: '1px solid var(--border-input)',
              }}
            >
              {sortedPelanggan.map((item, idx) => {
                const status = getPelangganDisplayStatus(item);
                return (
                  <button
                    key={item.idPelanggan}
                    type="button"
                    onClick={() => onSelectExisting(item)}
                    className="clay-press w-full px-3.5 py-2.5 flex items-center gap-3 text-left cursor-pointer bg-transparent hover:bg-[var(--bg-subtle)] transition"
                    style={{
                      borderTop: idx > 0 ? '1px solid var(--border-input)' : 'none',
                    }}
                  >
                    <AvatarSquircle
                      name={item.nama}
                      tone={pickAvatarTone(item.idPelanggan)}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div
                        className="text-sm font-semibold truncate"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {item.nama}
                      </div>
                      <div
                        className="text-xs font-normal truncate mt-0.5"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {item.catatan.trim() || 'Ketuk untuk catat kasbon'}
                      </div>
                    </div>
                    <div className="shrink-0 flex items-center gap-1.5">
                      {status === 'belum_lunas' ? (
                        <span
                          className="text-xs font-bold tabular whitespace-nowrap"
                          style={{ color: 'var(--debt)' }}
                        >
                          {formatRupiah(item.sisaUtang)}
                        </span>
                      ) : status === 'lunas' ? (
                        <Badge variant="lunas" />
                      ) : null}
                      <ChevronRight
                        className="w-4 h-4 shrink-0"
                        style={{ color: 'var(--text-muted)' }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <form id={formId} onSubmit={handleSubmitNewDraft} noValidate className="flex flex-col gap-3.5">
          <ClayInput
            label="Nama Pelanggan *"
            placeholder="Masukkan nama pelanggan"
            autoFocus
            value={namaBaru}
            onChange={(event) => {
              setNamaBaru(event.target.value);
              if (namaError) setNamaError(undefined);
            }}
            error={namaError}
          />

          <ClayInput
            type="tel"
            inputMode="tel"
            label="Nomor WhatsApp (Opsional)"
            placeholder="0812xxxxxxxx"
            value={nomorWaBaru}
            onChange={(event) => {
              setNomorWaBaru(event.target.value);
              if (nomorWaError) setNomorWaError(undefined);
            }}
            error={nomorWaError}
          />

          <ClayInput
            multiline
            rows={2}
            label="Catatan (Opsional)"
            placeholder="Alamat atau keterangan tambahan"
            value={catatanBaru}
            onChange={(event) => setCatatanBaru(event.target.value)}
          />
        </form>
      )}
    </BottomSheet>
  );
}
