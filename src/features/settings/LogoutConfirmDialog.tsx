import { AlertTriangle } from 'lucide-react';
import { ClayButton, Modal } from '../../components/ui';

export interface LogoutConfirmDialogProps {
  open: boolean;
  pendingCount: number;
  loading?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function LogoutConfirmDialog({
  open,
  pendingCount,
  loading = false,
  onConfirm,
  onCancel,
}: LogoutConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title="Keluar dari Akun?"
      hideCloseButton
      closeOnBackdrop={!loading}
      footer={
        <>
          <ClayButton
            variant="secondary"
            size="md"
            fullWidth
            disabled={loading}
            onClick={onCancel}
          >
            Batal
          </ClayButton>
          <ClayButton
            variant="danger"
            size="md"
            fullWidth
            loading={loading}
            onClick={() => void onConfirm()}
          >
            Keluar
          </ClayButton>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Anda perlu masuk kembali menggunakan nama warung dan password untuk membuka catatan kasbon.
        </p>

        {pendingCount > 0 ? (
          <div
            className="rounded-[16px] p-3.5 flex flex-col gap-1.5"
            style={{
              background: 'var(--debt-tint)',
              border: '1.5px solid var(--debt-border)',
            }}
          >
            <div
              className="flex items-center gap-1.5 text-xs font-extrabold"
              style={{ color: 'var(--debt)' }}
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>Ada catatan belum tersinkron</span>
            </div>
            <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--text-primary)' }}>
              Masih ada{' '}
              <strong className="tabular font-extrabold" style={{ color: 'var(--debt)' }}>
                {pendingCount}
              </strong>{' '}
              perubahan lokal yang belum tersinkron ke cloud. Sebaiknya sinkronkan terlebih dahulu saat online agar aman di perangkat lain.
            </p>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
