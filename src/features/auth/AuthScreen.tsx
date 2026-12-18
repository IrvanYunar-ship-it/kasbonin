import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  CloudOff,
  Info,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { AppShell } from '../../components/layout';
import { AppLogo, ClayButton, ClayCard, ClayInput, IconButton } from '../../components/ui';
import { useOnlineStatus, useToast } from '../../hooks';
import { normalisasiNomorWa } from '../../services/saldo';
import type { AuthLoginResponse, AuthRegisterStatusResponse } from '../../types/api';
import {
  AuthApiError,
  checkRegistrationStatus,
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

const PENDING_REGISTRATION_STORAGE_KEY = 'kasbonin:pending-registration';
const REGISTRATION_POLL_INTERVAL_MS = 8000;

interface PendingRegistrationState {
  idWarung: string;
  nomorWa: string;
}

type RegistrationBannerStatus = 'pending' | 'approved' | 'rejected' | null;

function readPendingRegistration(): PendingRegistrationState | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_REGISTRATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingRegistrationState>;
    if (
      typeof parsed.idWarung === 'string' &&
      parsed.idWarung.trim().length > 0 &&
      typeof parsed.nomorWa === 'string'
    ) {
      return { idWarung: parsed.idWarung.trim(), nomorWa: parsed.nomorWa };
    }
    return null;
  } catch {
    return null;
  }
}

function writePendingRegistration(value: PendingRegistrationState): void {
  try {
    window.sessionStorage.setItem(PENDING_REGISTRATION_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Abaikan jika sessionStorage tidak tersedia
  }
}

function clearPendingRegistration(): void {
  try {
    window.sessionStorage.removeItem(PENDING_REGISTRATION_STORAGE_KEY);
  } catch {
    // Abaikan jika sessionStorage tidak tersedia
  }
}

export interface AuthScreenProps {
  initialTab?: AuthTab;
  initialIdentifier?: string;
  onLoginSuccess: (result: AuthLoginResponse) => void | Promise<void>;
}

export function AuthScreen({
  initialTab = 'login',
  initialIdentifier = '',
  onLoginSuccess,
}: AuthScreenProps) {
  const { isOnline, pendingCount } = useOnlineStatus();
  const { showToast } = useToast();

  const [pendingRegistration, setPendingRegistration] = useState<PendingRegistrationState | null>(
    () => readPendingRegistration(),
  );
  const [registrationBannerStatus, setRegistrationBannerStatus] =
    useState<RegistrationBannerStatus>(() => (readPendingRegistration() ? 'pending' : null));
  const [isCheckingRegistration, setIsCheckingRegistration] = useState(false);

  const [tab, setTab] = useState<AuthTab>(initialTab);
  const [identifier, setIdentifier] = useState(
    () => initialIdentifier || readPendingRegistration()?.nomorWa || '',
  );
  const [namaWarung, setNamaWarung] = useState('');
  const [nomorWa, setNomorWa] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [website, setWebsite] = useState('');

  const [errors, setErrors] = useState<AuthFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [registerStatus, setRegisterStatus] = useState<AuthRegisterStatusResponse | null>(null);
  const [isCheckingRegisterStatus, setIsCheckingRegisterStatus] = useState(false);

  const checkPendingStatus = useCallback(
    async (manual: boolean) => {
      if (!pendingRegistration || !isOnline) {
        return;
      }

      if (manual) {
        setIsCheckingRegistration(true);
      }

      try {
        const res = await checkRegistrationStatus(pendingRegistration.idWarung);
        if (res.status === 'active') {
          clearPendingRegistration();
          setPendingRegistration(null);
          setRegistrationBannerStatus('approved');
          setPendingNotice(null);
          showToast({
            message: 'Akun disetujui! Silakan masuk sekarang.',
            tone: 'success',
          });
        } else if (res.status === 'rejected') {
          clearPendingRegistration();
          setPendingRegistration(null);
          setRegistrationBannerStatus('rejected');
          setPendingNotice(null);
          showToast({
            message: 'Pendaftaran tidak disetujui oleh Admin.',
            tone: 'danger',
          });
        } else if (manual) {
          showToast({
            message: 'Masih menunggu persetujuan Admin.',
            tone: 'info',
          });
        }
      } catch {
        if (manual) {
          showToast({
            message: 'Gagal mengecek status. Coba lagi sebentar.',
            tone: 'danger',
          });
        }
      } finally {
        if (manual) {
          setIsCheckingRegistration(false);
        }
      }
    },
    [pendingRegistration, isOnline, showToast],
  );

  useEffect(() => {
    if (
      tab !== 'login' ||
      !pendingRegistration ||
      registrationBannerStatus !== 'pending' ||
      !isOnline
    ) {
      return;
    }

    const intervalId = window.setInterval(() => {
      void checkPendingStatus(false);
    }, REGISTRATION_POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkPendingStatus(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [tab, pendingRegistration, registrationBannerStatus, isOnline, checkPendingStatus]);

  useEffect(() => {
    if (tab !== 'register' || !isOnline) {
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
  }, [tab, isOnline]);

  const handleSwitchMode = (nextTab: AuthTab) => {
    if (nextTab === tab) return;
    if (
      nextTab === 'register' &&
      (registrationBannerStatus === 'approved' || registrationBannerStatus === 'rejected')
    ) {
      setRegistrationBannerStatus(null);
    }
    setTab(nextTab);
    setErrors({});
    setServerError(null);
    setPendingNotice(null);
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

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    const validationErrors = validateAuthForm(tab, {
      identifier,
      namaWarung,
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
      if (tab === 'login') {
        const result = await loginAccount({
          identifier: identifier.trim(),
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
        clearPendingRegistration();
        setPendingRegistration(null);
        setRegistrationBannerStatus(null);
        await onLoginSuccess(result);
      } else {
        const submittedWa = nomorWa.trim();
        const result = await registerWarung({
          namaWarung: namaWarung.trim(),
          nomorWa: normalisasiNomorWa(submittedWa),
          password,
          website,
        });
        if (result.status === 'pending' || result.warung.accountStatus === 'pending') {
          const nextPending: PendingRegistrationState = {
            idWarung: result.warung.idWarung,
            nomorWa: submittedWa,
          };
          writePendingRegistration(nextPending);
          setPendingRegistration(nextPending);
          setRegistrationBannerStatus('pending');
          setIdentifier(submittedWa);
          setNamaWarung('');
          setNomorWa('');
          setPassword('');
          setConfirmPassword('');
          setErrors({});
          setServerError(null);
          setPendingNotice(null);
          setTab('login');
          showToast({
            message: 'Pendaftaran dikirim · Menunggu persetujuan Admin',
            tone: 'success',
          });
        } else {
          showToast({
            message: `Akun ${result.warung.namaWarung} aktif`,
            tone: 'success',
          });
          await onLoginSuccess({
            role: 'warung',
            warung: result.warung,
          });
        }
      }
    } catch (error) {
      if (error instanceof AuthApiError && error.code === 'account_pending') {
        setPendingNotice(error.message);
      } else if (error instanceof AuthApiError && error.code === 'registration_closed') {
        setRegisterStatus((prev) => ({
          allowSelfRegister: error.status === 403 ? false : (prev?.allowSelfRegister ?? true),
          quotaFull: error.status === 409 ? true : (prev?.quotaFull ?? false),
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
    (!registerStatus.allowSelfRegister || registerStatus.quotaFull);

  const screenKey = tab === 'register' ? 'register' : 'login';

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

        {tab === 'login' ? (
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
                  Masuk dengan nomor HP dan password akun warung Anda.
                </p>
              </div>
            </header>

            <ClayCard padding="md" className="flex flex-col gap-3.5">
              <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
                <ClayInput
                  label="Nomor HP / Username"
                  type="text"
                  placeholder="0812xxxxxxxx"
                  autoComplete="username"
                  value={identifier}
                  onChange={(event) => {
                    setIdentifier(event.target.value);
                    clearFieldError('identifier');
                  }}
                  error={errors.identifier}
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

                {registrationBannerStatus === 'pending' ? (
                  <div
                    role="status"
                    className="rounded-[10px] px-3 py-2.5 flex items-start justify-between gap-2 text-xs leading-snug"
                    style={{
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <Clock
                        className="w-4 h-4 shrink-0 mt-0.5"
                        style={{ color: 'var(--primary)' }}
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-bold">Menunggu persetujuan Admin</div>
                        <div style={{ color: 'var(--text-secondary)' }}>
                          Status dicek otomatis. Anda bisa masuk begitu disetujui.
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void checkPendingStatus(true)}
                      disabled={isCheckingRegistration || !isOnline}
                      className="shrink-0 bg-transparent border-0 p-0 text-xs font-bold underline underline-offset-2 cursor-pointer disabled:opacity-50"
                      style={{ color: 'var(--primary)' }}
                    >
                      {isCheckingRegistration ? 'Mengecek...' : 'Cek'}
                    </button>
                  </div>
                ) : null}

                {registrationBannerStatus === 'approved' ? (
                  <div
                    role="status"
                    className="rounded-[10px] px-3 py-2.5 flex items-start gap-2 text-xs leading-snug"
                    style={{
                      background: 'var(--paid-tint)',
                      border: '1px solid var(--paid-border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <CheckCircle2
                      className="w-4 h-4 shrink-0 mt-0.5"
                      style={{ color: 'var(--paid)' }}
                    />
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-bold" style={{ color: 'var(--paid)' }}>
                        Akun sudah disetujui
                      </div>
                      <div style={{ color: 'var(--text-secondary)' }}>
                        Silakan masukkan password untuk mulai menggunakan Kasbonin.
                      </div>
                    </div>
                  </div>
                ) : null}

                {registrationBannerStatus === 'rejected' ? (
                  <div
                    role="status"
                    className="rounded-[10px] px-3 py-2.5 flex items-start justify-between gap-2 text-xs leading-snug"
                    style={{
                      background: 'var(--debt-tint)',
                      border: '1px solid var(--debt-border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <XCircle
                        className="w-4 h-4 shrink-0 mt-0.5"
                        style={{ color: 'var(--debt)' }}
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-bold" style={{ color: 'var(--debt)' }}>
                          Pendaftaran tidak disetujui
                        </div>
                        <div style={{ color: 'var(--text-secondary)' }}>
                          Silakan daftar ulang dengan data warung yang benar.
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSwitchMode('register')}
                      className="shrink-0 bg-transparent border-0 p-0 text-xs font-bold underline underline-offset-2 cursor-pointer"
                      style={{ color: 'var(--debt)' }}
                    >
                      Daftar Ulang
                    </button>
                  </div>
                ) : null}

                {!registrationBannerStatus && pendingNotice ? (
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
                Lupa password? Hubungi Admin Kasbonin lewat WhatsApp untuk reset password.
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
                Daftar Warung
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
                  Daftar Akun Warung
                </h1>
                <p
                  className="m-0 mt-0.5 text-xs leading-relaxed"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Daftar dengan Nama Warung dan Nomor HP aktif. Akun akan aktif setelah disetujui Admin.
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
                        : 'Kapasitas Akun Warung Penuh'}
                    </div>
                    <p
                      className="m-0 text-xs leading-relaxed"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {!registerStatus.allowSelfRegister
                        ? 'Pendaftaran mandiri saat ini dinonaktifkan oleh Admin. Silakan coba lagi nanti.'
                        : 'Kapasitas akun warung saat ini sedang penuh. Silakan hubungi Admin Kasbonin.'}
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
                    label="Nomor HP / WhatsApp"
                    type="tel"
                    inputMode="tel"
                    placeholder="0812xxxxxxxx"
                    autoComplete="tel"
                    helperText="Dipakai untuk masuk ke akun dan kontak bantuan Admin."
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
                    Daftar Akun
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
