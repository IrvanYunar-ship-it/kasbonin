import { useId, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { AppShell, FixedBottomBar, TopBar } from '../../components/layout';
import { ClayButton, ClayCard, ClayInput, IconButton } from '../../components/ui';
import { useToast } from '../../hooks';
import { tambahPelanggan } from '../../services/kasbonService';
import type { Pelanggan } from '../../types/domain';

export type TambahPelangganNextAction = 'catat-kasbon' | 'beranda';

export interface TambahPelangganScreenProps {
  idWarung: string;
  onBack: () => void;
  onSuccess: (pelanggan: Pelanggan, nextAction: TambahPelangganNextAction) => void;
}

export function TambahPelangganScreen({
  idWarung,
  onBack,
  onSuccess,
}: TambahPelangganScreenProps) {
  const formId = useId();
  const { showToast } = useToast();

  const [nama, setNama] = useState('');
  const [catatan, setCatatan] = useState('');
  const [namaError, setNamaError] = useState<string | undefined>(undefined);
  const [submittingAction, setSubmittingAction] = useState<TambahPelangganNextAction | null>(null);
  const isSubmitting = submittingAction !== null;

  const submitPelanggan = async (nextAction: TambahPelangganNextAction) => {
    if (isSubmitting) return;

    const trimmedNama = nama.trim();
    if (!trimmedNama) {
      setNamaError('Nama pelanggan wajib diisi.');
      return;
    }

    setNamaError(undefined);
    setSubmittingAction(nextAction);

    try {
      const created = await tambahPelanggan({
        idWarung,
        nama: trimmedNama,
        catatan,
      });

      showToast({
        message:
          nextAction === 'catat-kasbon'
            ? 'Pelanggan ditambahkan, lanjut catat kasbon'
            : 'Pelanggan berhasil ditambahkan',
        tone: 'success',
      });
      onSuccess(created, nextAction);
    } catch (error) {
      showToast({
        message: error instanceof Error ? error.message : 'Gagal menyimpan pelanggan.',
        tone: 'danger',
      });
    } finally {
      setSubmittingAction(null);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitPelanggan('catat-kasbon');
  };

  return (
    <AppShell
      topBar={
        <TopBar
          title="Tambah Pelanggan"
          leftAction={
            <IconButton aria-label="Kembali" onClick={onBack}>
              <ArrowLeft className="w-4 h-4" />
            </IconButton>
          }
        />
      }
      bottomBar={
        <FixedBottomBar>
          <div className="flex flex-col gap-2">
            <ClayButton
              type="submit"
              form={formId}
              variant="primary"
              size="lg"
              fullWidth
              loading={submittingAction === 'catat-kasbon'}
              disabled={submittingAction === 'beranda'}
              leftIcon={<ArrowUpRight className="w-4 h-4" />}
            >
              Simpan & Catat Kasbon
            </ClayButton>
            <ClayButton
              type="button"
              variant="secondary"
              size="md"
              fullWidth
              loading={submittingAction === 'beranda'}
              disabled={submittingAction === 'catat-kasbon'}
              onClick={() => void submitPelanggan('beranda')}
            >
              Simpan Saja
            </ClayButton>
          </div>
        </FixedBottomBar>
      }
      contentClassName="pt-4"
    >
      <ClayCard padding="lg">
        <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <ClayInput
            label="Nama Pelanggan *"
            placeholder="Masukkan nama pelanggan"
            autoFocus
            value={nama}
            onChange={(event) => {
              setNama(event.target.value);
              if (namaError) setNamaError(undefined);
            }}
            error={namaError}
            disabled={isSubmitting}
          />

          <ClayInput
            multiline
            rows={3}
            label="Catatan Awal (Opsional)"
            placeholder="Alamat atau keterangan tambahan"
            value={catatan}
            onChange={(event) => setCatatan(event.target.value)}
            disabled={isSubmitting}
          />

          <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            Pelanggan tanpa transaksi akan ditandai Belum ada kasbon.
          </p>
        </form>
      </ClayCard>
    </AppShell>
  );
}
