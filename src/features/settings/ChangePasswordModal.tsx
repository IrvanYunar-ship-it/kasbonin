import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, WifiOff } from 'lucide-react';
import { ClayButton, ClayInput, Modal } from '../../components/ui';
import { useToast } from '../../hooks';
import { AuthApiError, updatePasswordWarung } from '../auth';
import { validateChangePasswordForm, type ChangePasswordFormErrors } from './settingsUtils';

export interface ChangePasswordModalProps {
  open: boolean;
  isOnline: boolean;
  onClose: () => void;
  onSessionExpired?: () => void | Promise<void>;
}

export function ChangePasswordModal({
  open,
  isOnline,
  onClose,
  onSessionExpired,
}: ChangePasswordModalProps) {
  const { showToast } = useToast();

  const [passwordLama, setPasswordLama] = useState('');
  const [passwordBaru, setPasswordBaru] = useState('');
  const [konfirmasiPassword, setKonfirmasiPassword] = useState('');
  const [errors, setErrors] = useState<ChangePasswordFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPasswordLama('');
    setPasswordBaru('');
    setKonfirmasiPassword('');
    setErrors({});
    setServerError(null);
    setIsSubmitting(false);
  }, [open]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!isOnline || isSubmitting) return;

    const nextErrors = validateChangePasswordForm({
      passwordLama,
      passwordBaru,
      konfirmasiPassword,
    });
    setErrors(nextErrors);
    setServerError(null);

    if (nextErrors.passwordLama || nextErrors.passwordBaru || nextErrors.konfirmasiPassword) {
      return;
    }

    setIsSubmitting(true);
    try {
      await updatePasswordWarung({ passwordLama, passwordBaru });
      showToast({
        message: 'Kata sandi berhasil diperbarui',
        tone: 'success',
      });
      onClose();
    } catch (error) {
      if (error instanceof AuthApiError && error.status === 401) {
        onClose();
        await onSessionExpired?.();
        return;
      }
      const message = error instanceof Error ? error.message : 'Gagal memperbarui kata sandi.';
      setServerError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      title="Ganti Kata Sandi"
      subtitle="Perbarui kata sandi masuk akun warung"
      closeOnBackdrop={!isSubmitting}
      footer={
        <>
          <ClayButton
            variant="secondary"
            size="md"
            fullWidth
            disabled={isSubmitting}
            onClick={onClose}
          >
            Batal
          </ClayButton>
          <ClayButton
            type="submit"
            form="change-password-form"
            variant="primary"
            size="md"
            fullWidth
            loading={isSubmitting}
            disabled={!isOnline}
          >
            Simpan Kata Sandi Baru
          </ClayButton>
        </>
      }
    >
      <form id="change-password-form" onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-3.5">
        {!isOnline ? (
          <div
            className="rounded-[14px] p-3 flex items-start gap-2 text-xs font-semibold"
            style={{
              background: 'var(--debt-tint)',
              border: '1px solid var(--debt-border)',
              color: 'var(--debt)',
            }}
          >
            <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Ganti kata sandi memerlukan koneksi internet aktif.</span>
          </div>
        ) : null}

        <ClayInput
          type="password"
          label="Kata Sandi Lama"
          placeholder="Masukkan kata sandi saat ini"
          autoComplete="current-password"
          value={passwordLama}
          error={errors.passwordLama}
          disabled={isSubmitting || !isOnline}
          onChange={(e) => {
            setPasswordLama(e.target.value);
            if (errors.passwordLama) setErrors((prev) => ({ ...prev, passwordLama: undefined }));
            if (serverError) setServerError(null);
          }}
        />

        <ClayInput
          type="password"
          label="Kata Sandi Baru"
          placeholder="Minimal 6 karakter"
          autoComplete="new-password"
          value={passwordBaru}
          error={errors.passwordBaru}
          disabled={isSubmitting || !isOnline}
          onChange={(e) => {
            setPasswordBaru(e.target.value);
            if (errors.passwordBaru) setErrors((prev) => ({ ...prev, passwordBaru: undefined }));
            if (serverError) setServerError(null);
          }}
        />

        <ClayInput
          type="password"
          label="Konfirmasi Kata Sandi Baru"
          placeholder="Ulangi kata sandi baru"
          autoComplete="new-password"
          value={konfirmasiPassword}
          error={errors.konfirmasiPassword}
          disabled={isSubmitting || !isOnline}
          onChange={(e) => {
            setKonfirmasiPassword(e.target.value);
            if (errors.konfirmasiPassword) {
              setErrors((prev) => ({ ...prev, konfirmasiPassword: undefined }));
            }
            if (serverError) setServerError(null);
          }}
        />

        {serverError ? (
          <p
            className="m-0 flex items-center gap-1.5 text-xs font-semibold"
            style={{ color: 'var(--debt)' }}
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{serverError}</span>
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
