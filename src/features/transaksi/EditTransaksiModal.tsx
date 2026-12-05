import { useEffect, useId, useState, type FormEvent } from 'react';
import { ArrowDownLeft, ArrowUpRight, Trash2 } from 'lucide-react';
import { ClayButton, ClayInput, Modal } from '../../components/ui';
import { useToast } from '../../hooks';
import { editTransaksi, hapusTransaksi, pulihkanTransaksi } from '../../services/kasbonService';
import { formatRupiah } from '../../services/saldo';
import type { Pelanggan, Transaksi } from '../../types/domain';
import {
  dateInputToStoredTanggal,
  formatTanggalInputHelper,
  getTodayDateInputValue,
  toDateInputValue,
  validateEditTransaksiForm,
  type EditTransaksiFormErrors,
} from './transaksiUtils';

export interface EditTransaksiModalProps {
  open: boolean;
  transaksi: Transaksi | null;
  pelanggan: Pelanggan | null;
  onClose: () => void;
}

export function EditTransaksiModal({
  open,
  transaksi,
  pelanggan,
  onClose,
}: EditTransaksiModalProps) {
  const formId = useId();
  const { showToast, showUndoToast } = useToast();

  const [nominal, setNominal] = useState(0);
  const [catatanBarang, setCatatanBarang] = useState('');
  const [tanggal, setTanggal] = useState(() => getTodayDateInputValue());
  const [errors, setErrors] = useState<EditTransaksiFormErrors>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!open || !transaksi) return;
    setNominal(transaksi.nominal);
    setCatatanBarang(transaksi.catatanBarang);
    setTanggal(toDateInputValue(transaksi.tanggal));
    setErrors({});
  }, [open, transaksi?.idTransaksi]);

  if (!transaksi) {
    return null;
  }

  const isUtang = transaksi.tipe === 'utang';
  const busy = isSaving || isDeleting;
  const todayStr = getTodayDateInputValue();

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;

    const maxBayar =
      transaksi.tipe === 'bayar' && pelanggan
        ? Math.max(0, pelanggan.sisaUtang + transaksi.nominal)
        : undefined;

    const validationErrors = validateEditTransaksiForm({
      tipe: transaksi.tipe,
      nominal,
      catatanBarang,
      tanggal,
      maxBayar,
    });
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setErrors({});
    setIsSaving(true);
    try {
      await editTransaksi(transaksi.idTransaksi, {
        nominal,
        catatanBarang: catatanBarang.trim(),
        tanggal: dateInputToStoredTanggal(tanggal),
      });
      onClose();
      showToast({
        message: 'Perubahan transaksi disimpan',
        tone: 'success',
      });
    } catch (error) {
      showToast({
        message: error instanceof Error ? error.message : 'Gagal menyimpan perubahan transaksi.',
        tone: 'danger',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (busy) return;
    setIsDeleting(true);
    try {
      const { deleted } = await hapusTransaksi(transaksi.idTransaksi);
      onClose();
      showUndoToast(
        `Transaksi ${formatRupiah(deleted.nominal)} dihapus`,
        async () => {
          try {
            await pulihkanTransaksi(deleted);
            showToast({
              message: 'Transaksi berhasil dikembalikan',
              tone: 'success',
            });
          } catch (restoreError) {
            showToast({
              message:
                restoreError instanceof Error
                  ? restoreError.message
                  : 'Gagal mengembalikan transaksi.',
              tone: 'danger',
            });
          }
        },
        5000,
      );
    } catch (error) {
      showToast({
        message: error instanceof Error ? error.message : 'Gagal menghapus transaksi.',
        tone: 'danger',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      closeOnBackdrop={!busy}
      title={isUtang ? 'Edit Catatan Kasbon' : 'Edit Pembayaran'}
      subtitle={pelanggan?.nama}
      footer={
        <>
          <ClayButton
            variant="secondary"
            size="md"
            fullWidth
            disabled={busy}
            onClick={onClose}
          >
            Batal
          </ClayButton>
          <ClayButton
            type="submit"
            form={formId}
            variant="primary"
            size="md"
            fullWidth
            loading={isSaving}
            disabled={isDeleting}
          >
            Simpan
          </ClayButton>
        </>
      }
    >
      <div className="flex flex-col gap-3.5">
        <div
          className="inline-flex items-center gap-1.5 self-start rounded-full px-3 py-1 text-xs font-extrabold"
          style={{
            background: isUtang ? 'var(--debt-tint)' : 'var(--paid-tint)',
            color: isUtang ? 'var(--debt)' : 'var(--paid)',
            border: isUtang ? '1px solid var(--debt-border)' : '1px solid var(--paid-border)',
          }}
        >
          {isUtang ? (
            <>
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>+ Kasbon</span>
            </>
          ) : (
            <>
              <ArrowDownLeft className="w-3.5 h-3.5" />
              <span>- Bayar</span>
            </>
          )}
        </div>

        <form id={formId} onSubmit={handleSave} noValidate className="flex flex-col gap-3.5">
          <ClayInput
            isCurrency
            label="Nominal (Rp) *"
            placeholder="0"
            value={nominal}
            onNominalChange={(val) => {
              setNominal(val);
              if (errors.nominal) {
                setErrors((prev) => ({ ...prev, nominal: undefined }));
              }
            }}
            error={errors.nominal}
            disabled={busy}
          />

          <ClayInput
            multiline
            rows={2}
            label={isUtang ? 'Rincian Barang *' : 'Catatan (Opsional)'}
            placeholder={isUtang ? 'Tulis daftar barang' : 'Metode bayar atau catatan'}
            value={catatanBarang}
            onChange={(event) => {
              setCatatanBarang(event.target.value);
              if (errors.catatanBarang) {
                setErrors((prev) => ({ ...prev, catatanBarang: undefined }));
              }
            }}
            error={errors.catatanBarang}
            disabled={busy}
          />

          <ClayInput
            type="date"
            label="Tanggal"
            value={tanggal}
            helperText={formatTanggalInputHelper(tanggal, todayStr)}
            onChange={(event) => {
              setTanggal(event.target.value);
              if (errors.tanggal) {
                setErrors((prev) => ({ ...prev, tanggal: undefined }));
              }
            }}
            error={errors.tanggal}
            disabled={busy}
          />
        </form>

        <div className="pt-2" style={{ borderTop: '1px solid var(--border-input)' }}>
          <ClayButton
            variant="debt"
            size="sm"
            fullWidth
            loading={isDeleting}
            disabled={isSaving}
            leftIcon={<Trash2 className="w-4 h-4" />}
            onClick={handleDelete}
          >
            Hapus Transaksi Ini
          </ClayButton>
        </div>
      </div>
    </Modal>
  );
}
