import { useId, useMemo, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, CheckCircle2, ReceiptText } from 'lucide-react';
import { AppShell, FixedBottomBar, TopBar } from '../../components/layout';
import {
  AvatarSquircle,
  ClayButton,
  ClayCard,
  ClayInput,
  ConfirmDialog,
  EmptyState,
  IconButton,
  pickAvatarTone,
  QuickChip,
} from '../../components/ui';
import { localDb } from '../../db/localDb';
import { triggerHaptic, useToast } from '../../hooks';
import { catatTransaksi } from '../../services/kasbonService';
import { formatRupiah } from '../../services/saldo';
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
  const [errors, setErrors] = useState<BayarFormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const isDirty = isTransaksiFormDirty({
    nominal,
    catatan,
    tanggal,
    initialTanggal,
  });

  const handleBack = () => {
    if (isSubmitting) return;
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    onBack();
  };

  const handleBayarLunas = () => {
    if (!pelanggan || pelanggan.sisaUtang <= 0) return;
    triggerHaptic(8);
    setNominal(pelanggan.sisaUtang);
    if (errors.nominal) {
      setErrors((prev) => ({ ...prev, nominal: undefined }));
    }
  };

  const handleQuickAdd = (delta: number) => {
    triggerHaptic(8);
    setNominal((prev) => addQuickNominal(prev, delta));
    if (errors.nominal) {
      setErrors((prev) => ({ ...prev, nominal: undefined }));
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting || !pelanggan) return;

    const validationErrors = validateBayarForm({
      nominal,
      sisaUtang: pelanggan.sisaUtang,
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
      const result = await catatTransaksi({
        idWarung,
        idPelanggan,
        tipe: 'bayar',
        nominal,
        catatanBarang: catatan.trim(),
        tanggal: dateInputToStoredTanggal(tanggal),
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
          icon={<ReceiptText className="w-6 h-6" />}
          title="Pelanggan tidak ditemukan"
          description="Data pelanggan ini mungkin sudah dihapus."
          actionLabel="Kembali"
          onAction={onBack}
        />
      </AppShell>
    );
  }

  const isAlreadyLunas = pelanggan.sisaUtang <= 0;
  const nominalHelperText = (() => {
    if (isAlreadyLunas || nominal <= 0 || nominal > pelanggan.sisaUtang) {
      return undefined;
    }
    if (nominal === pelanggan.sisaUtang) {
      return 'Pembayaran ini melunasi seluruh sisa kasbon';
    }
    return `Sisa kasbon setelah bayar: ${formatRupiah(pelanggan.sisaUtang - nominal)}`;
  })();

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
            variant="primary"
            size="lg"
            fullWidth
            loading={isSubmitting}
            disabled={isAlreadyLunas}
          >
            Simpan Pembayaran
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
            <div className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
              Pelanggan
            </div>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
            Sisa Kasbon
          </div>
          <div
            className="text-xs font-extrabold tabular"
            style={{ color: pelanggan.sisaUtang > 0 ? 'var(--debt)' : 'var(--paid)' }}
          >
            {formatRupiah(pelanggan.sisaUtang)}
          </div>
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
            Kasbon pelanggan ini sudah lunas. Tidak ada sisa tagihan yang perlu dibayar.
          </span>
        </div>
      ) : null}

      <ClayCard padding="lg">
        <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-2.5">
            <ClayInput
              isCurrency
              label="Jumlah Bayar (Rp) *"
              placeholder="0"
              autoFocus
              value={nominal}
              onNominalChange={(val) => {
                setNominal(val);
                if (errors.nominal) {
                  setErrors((prev) => ({ ...prev, nominal: undefined }));
                }
              }}
              helperText={nominalHelperText}
              error={errors.nominal}
              disabled={isSubmitting || isAlreadyLunas}
            />

            <div className="flex flex-wrap gap-2">
              <QuickChip
                variant="paid"
                active={!isAlreadyLunas && nominal === pelanggan.sisaUtang}
                disabled={isSubmitting || isAlreadyLunas}
                onClick={handleBayarLunas}
              >
                Bayar Lunas
              </QuickChip>

              {BAYAR_QUICK_CHIPS.map((chip) => (
                <QuickChip
                  key={chip.label}
                  variant="neutral"
                  disabled={isSubmitting || isAlreadyLunas}
                  onClick={() => handleQuickAdd(chip.amount)}
                >
                  {chip.label}
                </QuickChip>
              ))}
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
