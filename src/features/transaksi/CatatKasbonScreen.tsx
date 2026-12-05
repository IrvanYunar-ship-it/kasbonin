import { useId, useMemo, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, ReceiptText } from 'lucide-react';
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
  dateInputToStoredTanggal,
  formatTanggalInputHelper,
  getTodayDateInputValue,
  isTransaksiFormDirty,
  KASBON_QUICK_CHIPS,
  validateKasbonForm,
  type KasbonFormErrors,
} from './transaksiUtils';

export interface CatatKasbonScreenProps {
  idWarung: string;
  idPelanggan: string;
  onBack: () => void;
  onSuccess: () => void;
}

export function CatatKasbonScreen({
  idWarung,
  idPelanggan,
  onBack,
  onSuccess,
}: CatatKasbonScreenProps) {
  const formId = useId();
  const { showToast } = useToast();
  const initialTanggal = useMemo(() => getTodayDateInputValue(), []);

  const pelanggan = useLiveQuery(
    async () => (await localDb.pelanggan.get(idPelanggan)) ?? null,
    [idPelanggan],
    undefined,
  );

  const [nominal, setNominal] = useState(0);
  const [catatanBarang, setCatatanBarang] = useState('');
  const [tanggal, setTanggal] = useState(initialTanggal);
  const [errors, setErrors] = useState<KasbonFormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const isDirty = isTransaksiFormDirty({
    nominal,
    catatan: catatanBarang,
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

    const validationErrors = validateKasbonForm({
      nominal,
      catatanBarang,
      tanggal,
    });
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      await catatTransaksi({
        idWarung,
        idPelanggan,
        tipe: 'utang',
        nominal,
        catatanBarang: catatanBarang.trim(),
        tanggal: dateInputToStoredTanggal(tanggal),
      });

      triggerHaptic(15);
      showToast({
        message: `Kasbon ${formatRupiah(nominal)} berhasil dicatat`,
        tone: 'success',
      });
      onSuccess();
    } catch (error) {
      showToast({
        message: error instanceof Error ? error.message : 'Gagal mencatat kasbon.',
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
            title="Catat Kasbon"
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
            title="Catat Kasbon"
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

  return (
    <AppShell
      topBar={
        <TopBar
          title="Catat Kasbon"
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
          >
            Simpan Kasbon
          </ClayButton>
        </FixedBottomBar>
      }
      overlay={
        <ConfirmDialog
          open={confirmDiscardOpen}
          title="Buang catatan ini?"
          description="Catatan kasbon yang belum disimpan akan hilang."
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

      <ClayCard padding="lg">
        <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-2.5">
            <ClayInput
              isCurrency
              label="Jumlah Kasbon (Rp) *"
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
              disabled={isSubmitting}
            />

            <div className="flex flex-wrap gap-2">
              {KASBON_QUICK_CHIPS.map((chip) => (
                <QuickChip
                  key={chip.label}
                  variant="neutral"
                  disabled={isSubmitting}
                  onClick={() => handleQuickAdd(chip.amount)}
                >
                  {chip.label}
                </QuickChip>
              ))}
            </div>
          </div>

          <ClayInput
            multiline
            rows={3}
            label="Rincian Barang *"
            placeholder="Tulis daftar barang"
            value={catatanBarang}
            onChange={(event) => {
              setCatatanBarang(event.target.value);
              if (errors.catatanBarang) {
                setErrors((prev) => ({ ...prev, catatanBarang: undefined }));
              }
            }}
            error={errors.catatanBarang}
            disabled={isSubmitting}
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
            disabled={isSubmitting}
          />
        </form>
      </ClayCard>
    </AppShell>
  );
}
