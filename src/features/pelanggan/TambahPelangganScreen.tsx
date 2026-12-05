import { useId, useState, type FormEvent } from 'react';
import { ArrowLeft } from 'lucide-react';
import { AppShell, FixedBottomBar, TopBar } from '../../components/layout';
import { ClayButton, ClayCard, ClayInput, IconButton } from '../../components/ui';
import { useToast } from '../../hooks';
import { tambahPelanggan } from '../../services/kasbonService';
import type { Pelanggan } from '../../types/domain';

export interface TambahPelangganScreenProps {
  idWarung: string;
  onBack: () => void;
  onSuccess: (pelanggan: Pelanggan) => void;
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
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    const trimmedNama = nama.trim();
    if (!trimmedNama) {
      setNamaError('Nama pelanggan wajib diisi.');
      return;
    }

    setNamaError(undefined);
    setIsSubmitting(true);

    try {
      const created = await tambahPelanggan({
        idWarung,
        nama: trimmedNama,
        catatan,
      });

      showToast({
        message: 'Pelanggan berhasil ditambahkan',
        tone: 'success',
      });
      onSuccess(created);
    } catch (error) {
      showToast({
        message: error instanceof Error ? error.message : 'Gagal menyimpan pelanggan.',
        tone: 'danger',
      });
    } finally {
      setIsSubmitting(false);
    }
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
          <ClayButton
            type="submit"
            form={formId}
            variant="primary"
            size="lg"
            fullWidth
            loading={isSubmitting}
          >
            Simpan Pelanggan
          </ClayButton>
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
        </form>
      </ClayCard>
    </AppShell>
  );
}
