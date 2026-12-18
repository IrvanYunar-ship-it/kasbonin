import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowLeft, Clock, CloudOff, Info, WifiOff } from 'lucide-react';
import { AppShell } from '../../components/layout';
import { AppLogo, ClayButton, ClayCard, ClayInput, IconButton } from '../../components/ui';
import { useOnlineStatus, useToast } from '../../hooks';
import type { AuthLoginResponse, AuthRegisterStatusResponse } from '../../types/api';
import {
  AuthApiError,
  fetchRegisterStatus,
  loginAccount,
  registerWarung,
} from './authApi';
import {
  validateAuthForm,
  type AuthFormErrors,
  type AuthFormValues,
  type AuthTab,
} from './validation';

export interface AuthScreenProps {
  initialTab?: AuthTab;
  initialEmail?: string;
  onLoginSuccess: (result: AuthLoginResponse) => void | Promise<void>;
}

export function AuthScreen({
  initialTab = 'login',
  initialEmail = '',
  onLoginSuccess,
}: AuthScreenProps) {
  const { isOnline, pendingCount } = useOnlineStatus();
  const { showToast } = useToast();

  const [tab, setTab] = useState<AuthTab>(initialTab);
  const [namaWarung, setNamaWarung] = useState('');
  const [email, setEmail] = useState(initialEmail);
  const [nomorWa, setNomorWa] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [website, setWebsite] = useState('');

  const [errors, setErrors] = useState<AuthFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);
  const [registeredPendingEmail, setRegisteredPendingEmail] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [registerStatus, setRegisterStatus] = useState<AuthRegisterStatusResponse | null>(null);
  const [isCheckingRegisterStatus, setIsCheckingRegisterStatus] = useState(false);

  useEffect(() => {
    if (tab !== 'register' || !isOnline || registeredPendingEmail) {
      return;
    }

    let active = true;
    setIsCheckingRegisterStatus(true);
    void fetchRegisterStatus()
      .then((status) => {
        if (active) {
          setRegisterStatus(status);
        }
      })
      .catch(() => {
        // Biarkan form tetap tampil saat gagal cek status awal; validasi tetap dicek server saat submit.
      })
      .finally(() => {
        if (active) {
          setIsCheckingRegisterStatus(false);
        }
      });

    return () => {
      active = false;
    };
  }, [tab, isOnline, registeredPendingEmail]);

  const handleSwitchMode = (nextTab: AuthTab) => {
    if (nextTab === tab) return;
    setTab(nextTab);
    setErrors({});
    setServerError(null);
    setPendingNotice(null);
    setRegisteredPendingEmail(null);
    setPassword('');
    setConfirmPassword('');
  };

  const clearFieldError = (field: keyof AuthFormValues) => {
    if (errors[field]) {
      setErrors((prev) => ({ ...prev, [field]: undefined }));
    }
    if (serverError) setServerError(null);
    if (pendingNotice) setPendingNotice(null);
  };

  const handleReturnToLogin = () => {
    const savedEmail = registeredPendingEmail ?? email;
    setRegisteredPendingEmail(null);
    setTab('login');
    setEmail(savedEmail);
    setPassword('');
    setConfirmPassword('');
    setNamaWarung('');
    setNomorWa('');
    setWebsite('');
    setErrors({});
    setServerError(null);
    setPendingNotice(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    const validationErrors = validateAuthForm(tab, {
      namaWarung,
      email,
      nomorWa,
      password,
      confirmPassword,
    });
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      setServerError(null);
      setPendingNotice(null);
      return;
    }

    setErrors({});
    setServerError(null);
    setPendingNotice(null);
    setIsSubmitting(true);

    try {
      const normalizedEmail = email.trim().toLowerCase();
      if (tab === 'login') {
        const result = await loginAccount({
          email: normalizedEmail,
          password,
        });
        if (result.role === 'warung' && result.warung) {
          showToast({
            message: `Selamat datang, ${result.warung.namaWarung}`,
            tone: 'success',
          });
        } else if (result.role === 'admin') {
          showToast({
            message: 'Masuk ke Panel Admin Kasbonin',
            tone: 'success',
          });
        }
        await onLoginSuccess(result);
      } else {
        const result = await registerWarung({
          namaWarung: namaWarung.trim(),
          email: normalizedEmail,
          nomorWa: nomorWa.trim(),
          password,
          website,
        });
        setRegisteredPendingEmail(result.email);
        setPassword('');
        setConfirmPassword('');
        showToast({
          message: 'Pendaftaran diterima · menunggu konfirmasi Admin',
          tone: 'success',
        });
      }
    } catch (error) {
      if (error instanceof AuthApiError && error.code === 'account_pending') {
        setPendingNotice(error.message);
      } else if (error instanceof AuthApiError && error.code === 'registration_closed') {
        setRegisterStatus((prev) => ({
          allowSelfRegister: error.status === 403 ? false : (prev?.allowSelfRegister ?? true),
          queueFull: error.status === 409 ? true : (prev?.queueFull ?? false),
        }));
        setServerError(error.message);
      } else {
        setServerError(
          error instanceof Error ? error.message : 'Terjadi kesalahan saat memproses akun.',
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const isRegistrationBlocked =
    tab === 'register' &&
    registerStatus !== null &&
    (!registerStatus.allowSelfRegister || registerStatus.queueFull);

  const screenKey = registeredPendingEmail
    ? 'pending-success'
    : tab === 'register'
      ? 'register'
      : 'login';

  return (
    <AppShell contentClassName="justify-center py-6">
      <div key={screenKey} className="animate-screen-enter flex flex-col gap-4">
        {/* Status Jaringan & Antrean Offline */}
        {!isOnline ? (
          <div
            role="status"
            className="rounded-[10px] px-3 py-2 flex items-center gap-2 text-xs font-semibold leading-snug"
            style={{
              background: 'var(--debt-tint)',
              border: '1px solid var(--debt-border)',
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
            className="rounded-[10px] px-3 py-2 flex items-start gap-2 text-xs font-semibold leading-snug"
            style={{
              background: 'var(--primary-tint)',
              border: '1px solid var(--border)',
              color: 'var(--primary)',
            }}
          >
            <CloudOff className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              {`${pendingCount} catatan offline tersimpan aman di HP dan akan disinkronkan setelah masuk kembali.`}
            </span>
          </div>
        ) : null}

        {registeredPendingEmail ? (
          /* ================= LAYAR STATUS: MENUNGGU KONFIRMASI ADMIN ================= */
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-2.5">
              <AppLogo size="sm" />
              <span
                className="text-base font-extrabold tracking-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                Kasbonin
              </span>
            </div>

            <ClayCard padding="lg" className="flex flex-col gap-4" role="status">
              <div
                className="w-11 h-11 rounded-[12px] inline-flex items-center justify-center"
                style={{
                  background: 'var(--primary-tint)',
                  color: 'var(--primary)',
                  border: '1px solid var(--border)',
                }}
              >
                <Clock className="w-5 h-5" />
              </div>

              <div className="space-y-1.5">
                <h1
                  className="m-0 text-lg font-extrabold tracking-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Menunggu Konfirmasi Admin
                </h1>
                <p
                  className="m-0 text-xs leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Pendaftaran akun untuk{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>{registeredPendingEmail}</strong>{' '}
                  sudah diterima. Anda akan dikabari melalui WhatsApp setelah akun disetujui.
                </p>
              </div>

              <ClayButton
                type="button"
                variant="primary"
                size="md"
                fullWidth
                onClick={handleReturnToLogin}
              >
                Kembali ke Masuk
              </ClayButton>
            </ClayCard>
          </div>
        ) : tab === 'login' ? (
          /* ================= LAYAR MASUK (DEFAULT, FOKUS & BERSIH) ================= */
          <div className="flex flex-col gap-5">
            <header className="flex flex-col gap-3 px-0.5">
              <div className="flex items-center gap-2.5">
                <AppLogo size="sm" />
                <span
                  className="text-base font-extrabold tracking-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Kasbonin
                </span>
              </div>

              <div>
                <h1
                  className="m-0 text-[22px] font-extrabold tracking-tight leading-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Masuk
                </h1>
                <p
                  className="m-0 mt-1 text-xs leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Masuk dengan email dan password akun warung Anda.
                </p>
              </div>
            </header>

            <ClayCard padding="md" className="flex flex-col gap-3.5">
              <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
                <ClayInput
                  label="Email"
                  type="email"
                  placeholder="Masukkan alamat email"
                  autoComplete="email"
                  inputMode="email"
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    clearFieldError('email');
                  }}
                  error={errors.email}
                  disabled={isSubmitting}
                />

                <ClayInput
                  label="Password"
                  type="password"
                  placeholder="Masukkan password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => {
                    setPassword(event.target.value);
                    clearFieldError('password');
                  }}
                  error={errors.password}
                  disabled={isSubmitting}
                />

                {pendingNotice ? (
                  <div
                    role="status"
                    className="rounded-[10px] px-3 py-2.5 flex items-start gap-2 text-xs font-semibold leading-snug"
                    style={{
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Clock
                      className="w-4 h-4 shrink-0 mt-0.5"
                      style={{ color: 'var(--primary)' }}
                    />
                    <span>{pendingNotice}</span>
                  </div>
                ) : null}

                {serverError ? (
                  <div
                    role="alert"
                    className="rounded-[10px] px-3 py-2.5 flex items-start gap-2 text-xs font-semibold"
                    style={{
                      background: 'var(--debt-tint)',
                      border: '1px solid var(--debt-border)',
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
                  Masuk
                </ClayButton>
              </form>

              <p
                className="m-0 text-[11px] leading-relaxed"
                style={{ color: 'var(--text-muted)' }}
              >
                Lupa password? Hubungi Admin lewat chat WhatsApp konfirmasi akun Anda.
              </p>
            </ClayCard>

            <div
              className="text-center text-xs"
              style={{ color: 'var(--text-secondary)' }}
            >
              Belum punya akun warung?{' '}
              <button
                type="button"
                onClick={() => handleSwitchMode('register')}
                className="bg-transparent border-0 p-1 font-extrabold cursor-pointer underline-offset-4 hover:underline"
                style={{ color: 'var(--primary)' }}
              >
                Daftar
              </button>
            </div>
          </div>
        ) : (
          /* ================= LAYAR DAFTAR AKUN WARUNG ================= */
          <div className="flex flex-col gap-4">
            <header className="flex items-start gap-3">
              <IconButton
                aria-label="Kembali ke Masuk"
                onClick={() => handleSwitchMode('login')}
              >
                <ArrowLeft className="w-4 h-4" />
              </IconButton>

              <div className="min-w-0 pt-0.5">
                <h1
                  className="m-0 text-lg font-extrabold tracking-tight leading-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Buat Akun Warung
                </h1>
                <p
                  className="m-0 mt-0.5 text-xs leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Akun aktif setelah dikonfirmasi Admin via WhatsApp.
                </p>
              </div>
            </header>

            <ClayCard padding="md">
              {isRegistrationBlocked ? (
                <div
                  role="status"
                  className="py-2 flex flex-col items-start gap-3"
                >
                  <div
                    className="w-10 h-10 rounded-[10px] inline-flex items-center justify-center"
                    style={{
                      background: 'var(--bg-subtle)',
                      color: 'var(--text-secondary)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    <Info className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <div
                      className="text-sm font-extrabold"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {!registerStatus.allowSelfRegister
                        ? 'Pendaftaran Sedang Ditutup'
                        : 'Antrean Pendaftaran Penuh'}
                    </div>
                    <p
                      className="m-0 text-xs leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {!registerStatus.allowSelfRegister
                        ? 'Pendaftaran mandiri saat ini dinonaktifkan oleh Admin. Silakan coba lagi nanti.'
                        : 'Antrean konfirmasi pendaftaran sedang penuh. Silakan coba kembali beberapa saat lagi.'}
                    </p>
                  </div>
                  <ClayButton
                    type="button"
                    variant="secondary"
                    size="md"
                    fullWidth
                    onClick={() => handleSwitchMode('login')}
                  >
                    Kembali ke Masuk
                  </ClayButton>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
                  <ClayInput
                    label="Nama Warung"
                    placeholder="Masukkan nama warung"
                    autoComplete="organization"
                    value={namaWarung}
                    onChange={(event) => {
                      setNamaWarung(event.target.value);
                      clearFieldError('namaWarung');
                    }}
                    error={errors.namaWarung}
                    disabled={isSubmitting}
                  />

                  <ClayInput
                    label="Email"
                    type="email"
                    placeholder="Masukkan alamat email"
                    autoComplete="email"
                    inputMode="email"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      clearFieldError('email');
                    }}
                    error={errors.email}
                    disabled={isSubmitting}
                  />

                  <ClayInput
                    label="Nomor WhatsApp"
                    type="tel"
                    inputMode="tel"
                    placeholder="0812xxxxxxxx"
                    autoComplete="tel"
                    helperText="Digunakan Admin untuk mengirim kabar persetujuan akun."
                    value={nomorWa}
                    onChange={(event) => {
                      setNomorWa(event.target.value);
                      clearFieldError('nomorWa');
                    }}
                    error={errors.nomorWa}
                    disabled={isSubmitting}
                  />

                  <ClayInput
                    label="Password"
                    type="password"
                    placeholder="Minimal 6 karakter"
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value);
                      clearFieldError('password');
                    }}
                    error={errors.password}
                    disabled={isSubmitting}
                  />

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

                  {/* Field honeypot tersembunyi untuk menyaring bot otomatis */}
                  <div
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: '-9999px',
                      width: '1px',
                      height: '1px',
                      overflow: 'hidden',
                      opacity: 0,
                      pointerEvents: 'none',
                    }}
                  >
                    <label htmlFor="auth-website-hp">Website</label>
                    <input
                      id="auth-website-hp"
                      name="website"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={website}
                      onChange={(event) => setWebsite(event.target.value)}
                    />
                  </div>

                  {serverError ? (
                    <div
                      role="alert"
                      className="rounded-[10px] px-3 py-2.5 flex items-start gap-2 text-xs font-semibold"
                      style={{
                        background: 'var(--debt-tint)',
                        border: '1px solid var(--debt-border)',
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
                    disabled={isSubmitting || isCheckingRegisterStatus}
                    className="mt-1"
                  >
                    Daftar
                  </ClayButton>
                </form>
              )}
            </ClayCard>

            {!isRegistrationBlocked ? (
              <div
                className="text-center text-xs"
                style={{ color: 'var(--text-secondary)' }}
              >
                Sudah punya akun?{' '}
                <button
                  type="button"
                  onClick={() => handleSwitchMode('login')}
                  className="bg-transparent border-0 p-1 font-extrabold cursor-pointer underline-offset-4 hover:underline"
                  style={{ color: 'var(--primary)' }}
                >
                  Masuk
                </button>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </AppShell>
  );
}
