import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AlertCircle, AlertTriangle, Check, Copy, Download, Info, WifiOff } from 'lucide-react';
import { ClayButton, ClayCard, ClayInput, Modal } from '../../components/ui';
import { useToast } from '../../hooks';
import {
  AuthApiError,
  copyRecoveryCodeToClipboard,
  downloadRecoveryCodeFile,
  regenerateRecoveryCode,
} from '../auth';
import { validateRecoveryPassword } from './settingsUtils';

export interface RecoveryCodeRegenerateModalProps {
  open: boolean;
  isOnline: boolean;
  namaWarung: string;
  onClose: () => void;
  onSessionExpired?: () => void | Promise<void>;
}

export function RecoveryCodeRegenerateModal({
  open,
  isOnline,
  namaWarung,
  onClose,
  onSessionExpired,
}: RecoveryCodeRegenerateModalProps) {
  const { showToast } = useToast();

  const [step, setStep] = useState<'verify' | 'result'>('verify');
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | undefined>(undefined);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    if (copyTimerRef.current !== null) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setStep('verify');
    setPassword('');
    setPasswordError(undefined);
    setServerError(null);
    setIsSubmitting(false);
    setNewCode('');
    setCopied(false);
  }, [open]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!isOnline || isSubmitting) return;

    const validationError = validateRecoveryPassword(password);
    setPasswordError(validationError);
    setServerError(null);
    if (validationError) return;

    setIsSubmitting(true);
    try {
      const res = await regenerateRecoveryCode({ password });
      setNewCode(res.recoveryCode);
      setStep('result');
      showToast({
        message: 'Kode pemulihan baru berhasil dibuat',
        tone: 'success',
      });
    } catch (error) {
      if (error instanceof AuthApiError && error.status === 401) {
        onClose();
        await onSessionExpired?.();
        return;
      }
      const message = error instanceof Error ? error.message : 'Gagal membuat kode pemulihan baru.';
      setServerError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopy = async () => {
    const ok = await copyRecoveryCodeToClipboard(newCode);
    if (ok) {
      setCopied(true);
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
      showToast({
        message: 'Kode pemulihan berhasil disalin',
        tone: 'success',
      });
    } else {
      showToast({
        message: 'Gagal menyalin kode. Catat kode secara manual.',
        tone: 'danger',
      });
    }
  };

  const handleDownload = () => {
    downloadRecoveryCodeFile(newCode, namaWarung);
    showToast({
      message: 'Kode pemulihan berhasil diunduh',
      tone: 'success',
    });
  };

  if (step === 'result') {
    return (
      <Modal
        open={open}
        onClose={onClose}
        title="Kode Pemulihan Baru"
        subtitle="Simpan kode ini di tempat yang aman"
        hideCloseButton
        closeOnBackdrop={false}
        footer={
          <ClayButton variant="primary" size="md" fullWidth onClick={onClose}>
            Selesai
          </ClayButton>
        }
      >
        <div className="flex flex-col gap-3.5">
          <div
            className="rounded-[18px] py-4 px-3 text-center"
            style={{
              background: 'var(--surface-white)',
              border: '1.5px dashed var(--receipt-border)',
              boxShadow: 'var(--clay-card-shadow)',
            }}
          >
            <div
              className="text-lg font-extrabold tracking-[0.14em] tabular select-all"
              style={{
                fontFamily: 'var(--font-mono)',
                color: 'var(--text-primary)',
              }}
            >
              {newCode}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <ClayButton
              variant="secondary"
              size="sm"
              fullWidth
              leftIcon={copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              onClick={() => void handleCopy()}
            >
              Salin Kode
            </ClayButton>
            <ClayButton
              variant="secondary"
              size="sm"
              fullWidth
              leftIcon={<Download className="w-4 h-4" />}
              onClick={handleDownload}
            >
              Unduh
            </ClayButton>
          </div>

          <ClayCard variant="subtle" padding="sm" className="flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--primary)' }} />
            <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Kode ini hanya ditampilkan sekali. Kode pemulihan lama sudah tidak berlaku.
            </p>
          </ClayCard>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      title="Buat Kode Pemulihan Baru"
      subtitle="Verifikasi password akun warung terlebih dahulu"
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
            form="regenerate-recovery-form"
            variant="primary"
            size="md"
            fullWidth
            loading={isSubmitting}
            disabled={!isOnline}
          >
            Buat Kode Baru
          </ClayButton>
        </>
      }
    >
      <form
        id="regenerate-recovery-form"
        onSubmit={(e) => void handleSubmit(e)}
        className="flex flex-col gap-3.5"
      >
        <div
          className="rounded-[14px] p-3 flex items-start gap-2 text-xs leading-relaxed"
          style={{
            background: 'var(--debt-tint)',
            border: '1.5px solid var(--debt-border)',
            color: 'var(--text-primary)',
          }}
        >
          <AlertTriangle
            className="w-4 h-4 shrink-0 mt-0.5"
            style={{ color: 'var(--debt)' }}
          />
          <span>
            Membuat kode baru akan langsung menghanguskan kode pemulihan lama. Pastikan Anda segera menyimpannya.
          </span>
        </div>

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
            <span>Butuh internet untuk buat kode baru.</span>
          </div>
        ) : null}

        <ClayInput
          type="password"
          label="Password Saat Ini"
          placeholder="Masukkan password akun warung"
          autoComplete="current-password"
          value={password}
          error={passwordError}
          disabled={isSubmitting || !isOnline}
          onChange={(e) => {
            setPassword(e.target.value);
            if (passwordError) setPasswordError(undefined);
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
