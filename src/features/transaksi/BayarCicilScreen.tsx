import { useId, useMemo, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { AppShell, FixedBottomBar, TopBar } from '../../components/layout';
import {
  AvatarSquircle,
  ClayButton,
  ClayCard,
  ClayInput,
  ConfirmDialog,
  EmptyState,
  IconButton,
  KasboninMascot,
  pickAvatarTone,
  QuickChip,
} from '../../components/ui';
import { localDb } from '../../db/localDb';
import { triggerHaptic, useToast } from '../../hooks';
import { catatTransaksi } from '../../services/kasbonService';
import { formatRupiah, hitungStatusTenggatDenda } from '../../services/saldo';
import { BuktiBayarUploader } from './BuktiBayarUploader';
import {
  addQuickNominal,
  BAYAR_QUICK_CHIPS,
  dateInputToStoredTanggal,
  formatTanggalInputHelper,
  getTodayDateInputValue,
  isTransaksiFormDirty,
  validateBayarForm,
  type BayarFormErrors,
} from './transaksiUtils';

export interface BayarCicilScreenProps {
  idWarung: string;
  idPelanggan: string;
  onBack: () => void;
  onSuccess: () => void;
}

export function BayarCicilScreen({
  idWarung,
  idPelanggan,
  onBack,
  onSuccess,
}: BayarCicilScreenProps) {
  const formId = useId();
  const { showToast } = useToast();
  const initialTanggal = useMemo(() => getTodayDateInputValue(), []);

  const pelanggan = useLiveQuery(
    async () => (await localDb.pelanggan.get(idPelanggan)) ?? null,
    [idPelanggan],
    undefined,
  );

  const [nominal, setNominal] = useState(0);
  const [catatan, setCatatan] = useState('');
  const [tanggal, setTanggal] = useState(initialTanggal);
  const [buktiBayar, setBuktiBayar] = useState<{ dataUrl?: string; sizeBytes?: number }>({});
  const [errors, setErrors] = useState<BayarFormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const tenggat = useMemo(
    () => (pelanggan ? hitungStatusTenggatDenda(pelanggan) : null),
    [pelanggan],
  );
  const maxBayar = tenggat ? tenggat.totalTagihan : (pelanggan?.sisaUtang ?? 0);

  const isDirty =
    isTransaksiFormDirty({
      nominal,
      catatan,
      tanggal,
      initialTanggal,
    }) || Boolean(buktiBayar.dataUrl);

  const handleBack = () => {
    if (isSubmitting) return;
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    onBack();
  };

  const handleBayarLunas = () => {
    if (!pelanggan || maxBayar <= 0) return;
    triggerHaptic(8);
    setNominal(maxBayar);
    if (errors.nominal) {
      setErrors((prev) => ({ ...prev, nominal: undefined }));
    }
  };

  const handleQuickAdd = (delta: number) => {
    if (!pelanggan || maxBayar <= 0) return;
    triggerHaptic(8);
    setNominal((prev) => Math.min(maxBayar, addQuickNominal(prev, delta)));
    if (errors.nominal) {
      setErrors((prev) => ({ ...prev, nominal: undefined }));
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting || !pelanggan) return;

    const validationErrors = validateBayarForm({
      nominal,
      sisaUtang: maxBayar,
      catatan,
      tanggal,
    });
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      const dendaNominalDibayar =
        tenggat && tenggat.dendaAktif > 0 && nominal > pelanggan.sisaUtang
          ? Math.min(tenggat.dendaAktif, nominal - pelanggan.sisaUtang)
          : 0;

      const result = await catatTransaksi({
        idWarung,
        idPelanggan,
        tipe: 'bayar',
        nominal,
        catatanBarang: catatan.trim(),
        tanggal: dateInputToStoredTanggal(tanggal),
        ...(buktiBayar.dataUrl
          ? {
              buktiBayarDataUrl: buktiBayar.dataUrl,
              buktiBayarSizeBytes: buktiBayar.sizeBytes,
            }
          : {}),
        ...(dendaNominalDibayar > 0
          ? {
              dendaNominalDibayar,
              ...(tenggat?.dendaKeterangan ? { dendaKeterangan: tenggat.dendaKeterangan } : {}),
            }
          : {}),
      });

      const isPaidOff = result.pelanggan.status === 'lunas';
      triggerHaptic(isPaidOff ? [12, 40, 18] : 15);
      showToast({
        message: isPaidOff
          ? `Kasbon ${pelanggan.nama} sudah lunas! ✓`
          : `Pembayaran ${formatRupiah(nominal)} berhasil dicatat`,
        tone: 'success',
      });
      onSuccess();
    } catch (error) {
      showToast({
        message: error instanceof Error ? error.message : 'Gagal mencatat pembayaran.',
        tone: 'danger',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (pelanggan === undefined) {
    return (
      <AppShell
        topBar={
          <TopBar
            title="Catat Pembayaran"
            leftAction={
              <IconButton aria-label="Kembali" onClick={onBack}>
                <ArrowLeft className="w-4 h-4" />
              </IconButton>
            }
          />
        }
        contentClassName="gap-4 pt-4"
      >
        <div className="clay-skeleton h-16 rounded-[22px]" />
        <div className="clay-skeleton h-52 rounded-[22px]" />
      </AppShell>
    );
  }

  if (pelanggan === null) {
    return (
      <AppShell
        topBar={
          <TopBar
            title="Catat Pembayaran"
            leftAction={
              <IconButton aria-label="Kembali" onClick={onBack}>
                <ArrowLeft className="w-4 h-4" />
              </IconButton>
            }
          />
        }
      >
        <EmptyState
          icon={<KasboninMascot mood="alert" size="md" />}
          title="Pelanggan tidak ditemukan"
          description="Data pelanggan ini mungkin sudah dihapus."
          actionLabel="Kembali"
          onAction={onBack}
        />
      </AppShell>
    );
  }

  const isAlreadyLunas = pelanggan.sisaUtang <= 0;
  const isFullPayoff = !isAlreadyLunas && nominal > 0 && nominal === maxBayar;
  const showPayoffFeedback =
    !isAlreadyLunas && !errors.nominal && nominal > 0 && nominal <= maxBayar;
  const submitLabel = isAlreadyLunas
    ? 'Sudah Lunas'
    : isFullPayoff
      ? `Lunasi · ${formatRupiah(nominal)}`
      : nominal > 0
        ? `Simpan Pembayaran · ${formatRupiah(nominal)}`
        : 'Simpan Pembayaran';

  return (
    <AppShell
      topBar={
        <TopBar
          title="Catat Pembayaran"
          leftAction={
            <IconButton aria-label="Kembali" onClick={handleBack}>
              <ArrowLeft className="w-4 h-4" />
            </IconButton>
          }
        />
      }
      bottomBar={
        <FixedBottomBar>
          <ClayButton
            type="submit"
            form={formId}
            variant={isFullPayoff ? 'paid' : 'primary'}
            size="lg"
            fullWidth
            loading={isSubmitting}
            disabled={isAlreadyLunas}
          >
            {submitLabel}
          </ClayButton>
        </FixedBottomBar>
      }
      overlay={
        <ConfirmDialog
          open={confirmDiscardOpen}
          title="Buang catatan ini?"
          description="Catatan pembayaran yang belum disimpan akan hilang."
          cancelLabel="Batal"
          confirmLabel="Buang"
          tone="danger"
          onConfirm={() => {
            setConfirmDiscardOpen(false);
            onBack();
          }}
          onCancel={() => setConfirmDiscardOpen(false)}
        />
      }
      contentClassName="gap-4 pt-4"
    >
      <ClayCard padding="sm" className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <AvatarSquircle
            name={pelanggan.nama}
            tone={pickAvatarTone(pelanggan.idPelanggan)}
            size="sm"
          />
          <div className="min-w-0">
            <div
              className="text-sm font-extrabold truncate"
              style={{ color: 'var(--text-primary)' }}
            >
              {pelanggan.nama}
            </div>
            <div className="text-xs font-medium truncate" style={{ color: 'var(--text-secondary)' }}>
              {pelanggan.catatan.trim() || 'Pelanggan'}
            </div>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <div className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
            {tenggat && tenggat.dendaAktif > 0 ? 'Total Tagihan' : 'Sisa Kasbon'}
          </div>
          <div
            className="text-sm font-extrabold tabular"
            style={{ color: maxBayar > 0 ? 'var(--debt)' : 'var(--paid)' }}
          >
            {formatRupiah(maxBayar)}
          </div>
          {tenggat && tenggat.dendaAktif > 0 ? (
            <div className="text-[10px] font-medium tabular" style={{ color: 'var(--text-secondary)' }}>
              {`Pokok ${formatRupiah(pelanggan.sisaUtang)} + Denda ${formatRupiah(tenggat.dendaAktif)}`}
            </div>
          ) : null}
        </div>
      </ClayCard>

      {isAlreadyLunas ? (
        <div
          className="rounded-[18px] p-3.5 flex items-center gap-2.5"
          style={{
            background: 'var(--paid-tint)',
            border: '1.5px solid var(--paid-border)',
            color: 'var(--paid)',
          }}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="text-xs font-bold leading-snug">
            Kasbon pelanggan ini sudah lunas.
          </span>
        </div>
      ) : null}

      <ClayCard padding="md">
        <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-2.5">
            <ClayInput
              isCurrency
              currencySize="lg"
              label="Jumlah Bayar *"
              placeholder="0"
              autoFocus
              value={nominal}
              onNominalChange={(val) => {
                setNominal(val);
                if (errors.nominal) {
                  setErrors((prev) => ({ ...prev, nominal: undefined }));
                }
              }}
              error={errors.nominal}
              disabled={isSubmitting || isAlreadyLunas}
            />

            {showPayoffFeedback ? (
              isFullPayoff ? (
                <div
                  className="rounded-[14px] px-3 py-2 flex items-center gap-2 text-xs font-bold"
                  style={{
                    background: 'var(--paid-tint)',
                    border: '1px solid var(--paid-border)',
                    color: 'var(--paid)',
                  }}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Pembayaran ini melunasi seluruh sisa kasbon</span>
                </div>
              ) : (
                <div
                  className="rounded-[14px] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  style={{
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-input)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  <span className="font-medium">Sisa tagihan setelah bayar</span>
                  <strong className="font-extrabold tabular" style={{ color: 'var(--text-primary)' }}>
                    {formatRupiah(Math.max(0, maxBayar - nominal))}
                  </strong>
                </div>
              )
            ) : null}

            <div className="flex flex-col gap-2">
              <QuickChip
                variant="paid"
                active={!isAlreadyLunas && nominal === maxBayar}
                disabled={isSubmitting || isAlreadyLunas}
                className="w-full"
                onClick={handleBayarLunas}
              >
                {isAlreadyLunas
                  ? 'Bayar Lunas'
                  : tenggat && tenggat.dendaAktif > 0
                    ? `Bayar Lunas (Pokok + Denda) · ${formatRupiah(maxBayar)}`
                    : `Bayar Lunas · ${formatRupiah(maxBayar)}`}
              </QuickChip>

              <div className="grid grid-cols-3 gap-2">
                {BAYAR_QUICK_CHIPS.map((chip) => {
                  const chipExceeds =
                    isAlreadyLunas ||
                    nominal >= maxBayar ||
                    (nominal === 0 && chip.amount > maxBayar);
                  return (
                    <QuickChip
                      key={chip.label}
                      variant="neutral"
                      disabled={isSubmitting || chipExceeds}
                      className="w-full px-2"
                      onClick={() => handleQuickAdd(chip.amount)}
                    >
                      {chip.label}
                    </QuickChip>
                  );
                })}
              </div>
            </div>
          </div>

          <ClayInput
            multiline
            rows={2}
            label="Catatan (Opsional)"
            placeholder="Metode bayar atau catatan"
            value={catatan}
            onChange={(event) => {
              setCatatan(event.target.value);
              if (errors.catatan) {
                setErrors((prev) => ({ ...prev, catatan: undefined }));
              }
            }}
            error={errors.catatan}
            disabled={isSubmitting || isAlreadyLunas}
          />

          <BuktiBayarUploader
            dataUrl={buktiBayar.dataUrl}
            sizeBytes={buktiBayar.sizeBytes}
            onChange={setBuktiBayar}
            disabled={isSubmitting || isAlreadyLunas}
          />

          <ClayInput
            type="date"
            label="Tanggal"
            value={tanggal}
            helperText={formatTanggalInputHelper(tanggal, initialTanggal)}
            onChange={(event) => {
              setTanggal(event.target.value);
              if (errors.tanggal) {
                setErrors((prev) => ({ ...prev, tanggal: undefined }));
              }
            }}
            error={errors.tanggal}
            disabled={isSubmitting || isAlreadyLunas}
          />
        </form>
      </ClayCard>
    </AppShell>
  );
}
