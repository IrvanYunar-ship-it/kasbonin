import { useId, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowLeft, WifiOff } from 'lucide-react';
import { AppShell, FixedBottomBar, TopBar } from '../../components/layout';
import { ClayButton, ClayCard, ClayInput, IconButton } from '../../components/ui';
import { useOnlineStatus, useToast } from '../../hooks';
import { resetPasswordWarung } from './authApi';
import { validateResetForm, type ResetFormErrors, type ResetFormValues } from './validation';

export interface ResetPasswordScreenProps {
  initialNamaWarung?: string;
  onBack: () => void;
  onResetSuccess: (namaWarung: string) => void;
}

export function ResetPasswordScreen({
  initialNamaWarung = '',
  onBack,
  onResetSuccess,
}: ResetPasswordScreenProps) {
  const formId = useId();
  const { isOnline } = useOnlineStatus();
  const { showToast } = useToast();

  const [namaWarung, setNamaWarung] = useState(initialNamaWarung);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [passwordBaru, setPasswordBaru] = useState('');
  const [errors, setErrors] = useState<ResetFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const clearFieldError = (field: keyof ResetFormValues) => {
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (serverError) {
      setServerError(null);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    const validationErrors = validateResetForm({
      namaWarung,
      recoveryCode,
      passwordBaru,
    });
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      setServerError(null);
      return;
    }

    setErrors({});
    setServerError(null);
    setIsSubmitting(true);

    try {
      const trimmedNama = namaWarung.trim();
      const normalizedCode = recoveryCode.trim().toUpperCase();

      await resetPasswordWarung({
        namaWarung: trimmedNama,
        recoveryCode: normalizedCode,
        passwordBaru,
      });

      showToast({
        message: 'Password berhasil diperbarui. Silakan masuk.',
        tone: 'success',
      });
      onResetSuccess(trimmedNama);
    } catch (error) {
      setServerError(
        error instanceof Error ? error.message : 'Gagal mereset password warung.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AppShell
      topBar={
        <TopBar
          title="Reset Password"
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
            Simpan Password Baru
          </ClayButton>
        </FixedBottomBar>
      }
      contentClassName="gap-4 pt-4"
    >
      <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
        Masukkan nama warung &amp; kode pemulihan tersimpan.
      </p>

      {!isOnline ? (
        <div
          role="status"
          className="rounded-[16px] px-3.5 py-2.5 flex items-center gap-2.5 text-xs font-semibold"
          style={{
            background: 'var(--debt-tint)',
            border: '1.5px solid var(--debt-border)',
            color: 'var(--debt)',
          }}
        >
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Sedang offline. Reset password memerlukan koneksi internet.</span>
        </div>
      ) : null}

      <ClayCard padding="lg">
        <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-3.5">
          <ClayInput
            label="Nama Warung"
            placeholder="Masukkan nama warung"
            autoComplete="username"
            value={namaWarung}
            onChange={(event) => {
              setNamaWarung(event.target.value);
              clearFieldError('namaWarung');
            }}
            error={errors.namaWarung}
            disabled={isSubmitting}
          />

          <ClayInput
            label="Kode Pemulihan"
            placeholder="WRG-XXXX-XXXX"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            value={recoveryCode}
            onChange={(event) => {
              setRecoveryCode(event.target.value.toUpperCase());
              clearFieldError('recoveryCode');
            }}
            error={errors.recoveryCode}
            disabled={isSubmitting}
            className="uppercase tracking-wider tabular"
            style={{ fontFamily: 'var(--font-mono)' }}
          />

          <ClayInput
            label="Password Baru"
            type="password"
            placeholder="Minimal 4 karakter"
            autoComplete="new-password"
            value={passwordBaru}
            onChange={(event) => {
              setPasswordBaru(event.target.value);
              clearFieldError('passwordBaru');
            }}
            error={errors.passwordBaru}
            disabled={isSubmitting}
          />

          {serverError ? (
            <div
              role="alert"
              className="rounded-[14px] px-3 py-2.5 flex items-start gap-2 text-xs font-semibold"
              style={{
                background: 'var(--debt-tint)',
                border: '1.5px solid var(--debt-border)',
                color: 'var(--debt)',
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{serverError}</span>
            </div>
          ) : null}
        </form>
      </ClayCard>
    </AppShell>
  );
}
