import { useState, type FormEvent } from 'react';
import { AlertCircle, CloudOff, WifiOff } from 'lucide-react';
import { AppShell } from '../../components/layout';
import { AppLogo, ClayButton, ClayCard, ClayInput } from '../../components/ui';
import { useOnlineStatus, useToast } from '../../hooks';
import type { WarungProfile } from '../../types/api';
import { loginWarung, registerWarung } from './authApi';
import {
  validateAuthForm,
  type AuthFormErrors,
  type AuthFormValues,
  type AuthTab,
} from './validation';

export interface AuthScreenProps {
  initialTab?: AuthTab;
  initialNamaWarung?: string;
  onLoginSuccess: (warung: WarungProfile) => void | Promise<void>;
  onRegisterSuccess: (warung: WarungProfile, recoveryCode: string) => void | Promise<void>;
  onForgotPassword: (namaWarung: string) => void;
}

export function AuthScreen({
  initialTab = 'login',
  initialNamaWarung = '',
  onLoginSuccess,
  onRegisterSuccess,
  onForgotPassword,
}: AuthScreenProps) {
  const { isOnline, pendingCount } = useOnlineStatus();
  const { showToast } = useToast();

  const [tab, setTab] = useState<AuthTab>(initialTab);
  const [namaWarung, setNamaWarung] = useState(initialNamaWarung);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState<AuthFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSwitchTab = (nextTab: AuthTab) => {
    if (nextTab === tab) return;
    setTab(nextTab);
    setErrors({});
    setServerError(null);
    setConfirmPassword('');
  };

  const clearFieldError = (field: keyof AuthFormValues) => {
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

    const validationErrors = validateAuthForm(tab, {
      namaWarung,
      password,
      confirmPassword,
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
      if (tab === 'login') {
        const result = await loginWarung({
          namaWarung: trimmedNama,
          password,
        });
        showToast({
          message: `Selamat datang, ${result.warung.namaWarung}`,
          tone: 'success',
        });
        await onLoginSuccess(result.warung);
      } else {
        const result = await registerWarung({
          namaWarung: trimmedNama,
          password,
        });
        showToast({
          message: 'Akun warung berhasil dibuat',
          tone: 'success',
        });
        await onRegisterSuccess(result.warung, result.recoveryCode);
      }
    } catch (error) {
      setServerError(
        error instanceof Error ? error.message : 'Terjadi kesalahan saat memproses akun.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AppShell contentClassName="justify-center gap-3.5 py-4">
      <div className="flex flex-col items-center text-center">
        <AppLogo size="lg" />
        <h1
          className="m-0 mt-2 text-[22px] font-extrabold tracking-tight"
          style={{ color: 'var(--text-primary)' }}
        >
          Kasbonin
        </h1>
        <p className="m-0 mt-0.5 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
          Catatan kasbon warung
        </p>
      </div>

      {!isOnline ? (
        <div
          role="status"
          className="rounded-[14px] px-3 py-2 flex items-center gap-2 text-xs font-semibold leading-snug"
          style={{
            background: 'var(--debt-tint)',
            border: '1.5px solid var(--debt-border)',
            color: 'var(--debt)',
          }}
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Mode offline · Masuk &amp; daftar butuh internet</span>
        </div>
      ) : null}

      {pendingCount > 0 ? (
        <div
          role="status"
          className="rounded-[14px] px-3 py-2 flex items-start gap-2 text-xs font-semibold leading-snug"
          style={{
            background: 'var(--primary-tint)',
            border: '1.5px solid var(--border-input)',
            color: 'var(--primary)',
          }}
        >
          <CloudOff className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>
            {`${pendingCount} catatan offline tersimpan aman di HP dan akan disinkronkan setelah masuk kembali.`}
          </span>
        </div>
      ) : null}

      <ClayCard padding="md" className="flex flex-col gap-3.5">
        <div
          role="tablist"
          aria-label="Pilih mode autentikasi"
          className="grid grid-cols-2 gap-1.5 p-1 rounded-[14px]"
          style={{
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-input)',
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'login'}
            onClick={() => handleSwitchTab('login')}
            className="clay-press py-2.5 px-3 rounded-[10px] text-xs font-bold cursor-pointer transition"
            style={
              tab === 'login'
                ? {
                    background: 'var(--clay-card-bg)',
                    color: 'var(--text-primary)',
                    boxShadow: 'var(--clay-btn-secondary-shadow)',
                    border: '1px solid var(--border-clay)',
                  }
                : {
                    background: 'transparent',
                    color: 'var(--text-secondary)',
                    border: '1px solid transparent',
                  }
            }
          >
            Masuk
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tab === 'register'}
            onClick={() => handleSwitchTab('register')}
            className="clay-press py-2.5 px-3 rounded-[10px] text-xs font-bold cursor-pointer transition"
            style={
              tab === 'register'
                ? {
                    background: 'var(--clay-card-bg)',
                    color: 'var(--text-primary)',
                    boxShadow: 'var(--clay-btn-secondary-shadow)',
                    border: '1px solid var(--border-clay)',
                  }
                : {
                    background: 'transparent',
                    color: 'var(--text-secondary)',
                    border: '1px solid transparent',
                  }
            }
          >
            Daftar Baru
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3.5">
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
            label="Password"
            type="password"
            placeholder={tab === 'register' ? 'Minimal 4 karakter' : 'Masukkan password'}
            autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              clearFieldError('password');
            }}
            error={errors.password}
            disabled={isSubmitting}
          />

          {tab === 'register' ? (
            <ClayInput
              label="Konfirmasi Password"
              type="password"
              placeholder="Ulangi password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => {
                setConfirmPassword(event.target.value);
                clearFieldError('confirmPassword');
              }}
              error={errors.confirmPassword}
              disabled={isSubmitting}
            />
          ) : null}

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

          <ClayButton
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            loading={isSubmitting}
            className="mt-1"
          >
            {tab === 'login' ? 'Masuk ke Kasbonin' : 'Daftar Warung Baru'}
          </ClayButton>
        </form>

        {tab === 'login' ? (
          <div className="text-center pt-0.5">
            <button
              type="button"
              onClick={() => onForgotPassword(namaWarung.trim())}
              className="bg-transparent border-0 px-2 py-2 min-h-[36px] text-xs font-semibold underline underline-offset-4 cursor-pointer rounded-lg"
              style={{ color: 'var(--text-secondary)' }}
            >
              Lupa Password? Gunakan Kode Pemulihan
            </button>
          </div>
        ) : null}
      </ClayCard>
    </AppShell>
  );
}
