import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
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
const REGISTRATION_POLL_INTERVAL_MS = 4000;

interface PendingRegistrationState {
  idWarung: string;
  nomorWa: string;
  namaWarung?: string;
}

type WaitingScreenStatus = 'pending' | 'approved' | 'rejected' | null;

function readPendingRegistration(): PendingRegistrationState | null {
  try {
    const raw =
      window.localStorage.getItem(PENDING_REGISTRATION_STORAGE_KEY) ??
      window.sessionStorage.getItem(PENDING_REGISTRATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingRegistrationState>;
    if (
      typeof parsed.idWarung === 'string' &&
      parsed.idWarung.trim().length > 0 &&
      typeof parsed.nomorWa === 'string'
    ) {
      return {
        idWarung: parsed.idWarung.trim(),
        nomorWa: parsed.nomorWa,
        namaWarung: typeof parsed.namaWarung === 'string' ? parsed.namaWarung : undefined,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writePendingRegistration(value: PendingRegistrationState): void {
  try {
    window.localStorage.setItem(PENDING_REGISTRATION_STORAGE_KEY, JSON.stringify(value));
    window.sessionStorage.removeItem(PENDING_REGISTRATION_STORAGE_KEY);
  } catch {
    // Abaikan jika storage tidak tersedia
  }
}

function clearPendingRegistration(): void {
  try {
    window.localStorage.removeItem(PENDING_REGISTRATION_STORAGE_KEY);
    window.sessionStorage.removeItem(PENDING_REGISTRATION_STORAGE_KEY);
  } catch {
    // Abaikan jika storage tidak tersedia
  }
}

function parsePendingLoginDetails(details: unknown): PendingRegistrationState | null {
  if (!details || typeof details !== 'object') return null;
  const obj = details as Record<string, unknown>;
  if (typeof obj.idWarung !== 'string' || !obj.idWarung.trim()) return null;
  return {
    idWarung: obj.idWarung.trim(),
    nomorWa: typeof obj.nomorWa === 'string' ? obj.nomorWa : '',
    namaWarung: typeof obj.namaWarung === 'string' ? obj.namaWarung : undefined,
  };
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
  const [waitingStatus, setWaitingStatus] = useState<WaitingScreenStatus>(() =>
    readPendingRegistration() ? 'pending' : null,
  );
  const [isAutoLoggingIn, setIsAutoLoggingIn] = useState(false);

  const autoLoginCredsRef = useRef<{ identifier: string; password: string } | null>(null);
  const checkingStatusRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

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

  const checkPendingStatus = useCallback(async () => {
    if (!pendingRegistration || !isOnline || checkingStatusRef.current) {
      return;
    }

    checkingStatusRef.current = true;
    try {
      const res = await checkRegistrationStatus(pendingRegistration.idWarung);
      if (!mountedRef.current) return;

      if (res.status === 'active') {
        clearPendingRegistration();
        setWaitingStatus('approved');
        setPendingNotice(null);

        const creds = autoLoginCredsRef.current;
        if (creds) {
          autoLoginCredsRef.current = null;
          setIsAutoLoggingIn(true);
          window.setTimeout(() => {
            if (!mountedRef.current) return;
            void loginAccount(creds)
              .then(async (loginResult) => {
                if (!mountedRef.current) return;
                setPendingRegistration(null);
                setWaitingStatus(null);
                showToast({
                  message:
                    loginResult.role === 'warung' && loginResult.warung
                      ? `Akun disetujui · Selamat datang, ${loginResult.warung.namaWarung}`
                      : 'Akun disetujui!',
                  tone: 'success',
                });
                await onLoginSuccess(loginResult);
              })
              .catch(() => {
                if (!mountedRef.current) return;
                setIsAutoLoggingIn(false);
              });
          }, 550);
        }
      } else if (res.status === 'rejected') {
        clearPendingRegistration();
        autoLoginCredsRef.current = null;
        setWaitingStatus('rejected');
        setPendingNotice(null);
      }
    } catch {
      // Abaikan error sementara saat polling latar belakang
    } finally {
      checkingStatusRef.current = false;
    }
  }, [pendingRegistration, isOnline, onLoginSuccess, showToast]);

  useEffect(() => {
    if (!pendingRegistration || waitingStatus !== 'pending' || !isOnline) {
      return;
    }

    // Cek langsung saat layar waiting terbuka (misalnya setelah app ditutup & dibuka lagi)
    void checkPendingStatus();

    const intervalId = window.setInterval(() => {
      void checkPendingStatus();
    }, REGISTRATION_POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void checkPendingStatus();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [pendingRegistration, waitingStatus, isOnline, checkPendingStatus]);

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
    setTab(nextTab);
    setErrors({});
    setServerError(null);
    setPendingNotice(null);
    setPassword('');
    setConfirmPassword('');
  };

  const handleExitWaitingToLogin = (prefillPhone?: string) => {
    clearPendingRegistration();
    autoLoginCredsRef.current = null;
    setIsAutoLoggingIn(false);
    setPendingRegistration(null);
    setWaitingStatus(null);
    setTab('login');
    if (prefillPhone) {
      setIdentifier(prefillPhone);
    }
    setPassword('');
    setErrors({});
    setServerError(null);
    setPendingNotice(null);
  };

  const handleRetryRegisterFromRejected = () => {
    const prevNama = pendingRegistration?.namaWarung ?? '';
    const prevWa = pendingRegistration?.nomorWa ?? '';
    clearPendingRegistration();
    autoLoginCredsRef.current = null;
    setIsAutoLoggingIn(false);
    setPendingRegistration(null);
    setWaitingStatus(null);
    setNamaWarung(prevNama);
    setNomorWa(prevWa);
    setPassword('');
    setConfirmPassword('');
    setErrors({});
    setServerError(null);
    setPendingNotice(null);
    setTab('register');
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
        autoLoginCredsRef.current = null;
        setPendingRegistration(null);
        setWaitingStatus(null);
        await onLoginSuccess(result);
      } else {
        const submittedNama = namaWarung.trim();
        const submittedWa = nomorWa.trim();
        const submittedPassword = password;
        const result = await registerWarung({
          namaWarung: submittedNama,
          nomorWa: normalisasiNomorWa(submittedWa),
          password: submittedPassword,
          website,
        });
        if (result.status === 'pending' || result.warung.accountStatus === 'pending') {
          const nextPending: PendingRegistrationState = {
            idWarung: result.warung.idWarung,
            nomorWa: submittedWa,
            namaWarung: result.warung.namaWarung || submittedNama,
          };
          autoLoginCredsRef.current = {
            identifier: submittedWa,
            password: submittedPassword,
          };
          writePendingRegistration(nextPending);
          setPendingRegistration(nextPending);
          setWaitingStatus('pending');
          setIdentifier(submittedWa);
          setNamaWarung('');
          setNomorWa('');
          setPassword('');
          setConfirmPassword('');
          setErrors({});
          setServerError(null);
          setPendingNotice(null);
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
        const pendingDetails = parsePendingLoginDetails(error.details);
        if (pendingDetails) {
          const nextPending: PendingRegistrationState = {
            ...pendingDetails,
            nomorWa: pendingDetails.nomorWa || identifier.trim(),
          };
          autoLoginCredsRef.current = {
            identifier: identifier.trim(),
            password,
          };
          writePendingRegistration(nextPending);
          setPendingRegistration(nextPending);
          setWaitingStatus('pending');
          setPassword('');
          setErrors({});
          setServerError(null);
          setPendingNotice(null);
        } else {
          setPendingNotice(error.message);
        }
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

  const screenKey = waitingStatus ? `waiting-${waitingStatus}` : tab;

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

        {waitingStatus !== null ? (
          /* ================= LAYAR STATUS TUNGGU ACC ADMIN (MINIMALIS) ================= */
          <div className="flex flex-col gap-5">
            <header className="flex items-center gap-2.5 px-0.5">
              <AppLogo size="sm" />
              <span
                className="text-base font-extrabold tracking-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                Kasbonin
              </span>
            </header>

            <ClayCard padding="md" className="flex flex-col gap-4">
              {waitingStatus === 'pending' ? (
                <>
                  <div className="flex items-start gap-3">
                    <div
                      className="w-10 h-10 rounded-[12px] shrink-0 inline-flex items-center justify-center"
                      style={{
                        background: 'var(--primary-tint)',
                        color: 'var(--primary)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <Clock className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <h1
                        className="m-0 text-base font-extrabold tracking-tight leading-snug"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        Menunggu persetujuan Admin
                      </h1>
                      <p
                        className="m-0 text-xs leading-relaxed"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Akun Anda sedang ditinjau. Anda akan langsung masuk begitu disetujui.
                      </p>
                    </div>
                  </div>

                  {pendingRegistration ? (
                    <div
                      className="rounded-[10px] px-3 py-2.5 flex flex-col gap-1.5 text-xs"
                      style={{
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      {pendingRegistration.namaWarung ? (
                        <div className="flex items-center justify-between gap-2">
                          <span style={{ color: 'var(--text-secondary)' }}>Warung</span>
                          <span
                            className="font-bold truncate"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {pendingRegistration.namaWarung}
                          </span>
                        </div>
                      ) : null}
                      {pendingRegistration.nomorWa ? (
                        <div className="flex items-center justify-between gap-2">
                          <span style={{ color: 'var(--text-secondary)' }}>Nomor HP</span>
                          <span
                            className="font-bold tabular"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {pendingRegistration.nomorWa}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  <div
                    role="status"
                    className="flex items-center gap-2 text-xs"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{
                        background: isOnline ? 'var(--primary)' : 'var(--debt)',
                      }}
                    />
                    <span>
                      {isOnline
                        ? 'Memeriksa status secara otomatis...'
                        : 'Offline · Akan memeriksa otomatis saat terhubung'}
                    </span>
                  </div>
                </>
              ) : waitingStatus === 'approved' ? (
                <>
                  <div className="flex items-start gap-3">
                    <div
                      className="w-10 h-10 rounded-[12px] shrink-0 inline-flex items-center justify-center"
                      style={{
                        background: 'var(--paid-tint)',
                        color: 'var(--paid)',
                        border: '1px solid var(--paid-border)',
                      }}
                    >
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <h1
                        className="m-0 text-base font-extrabold tracking-tight leading-snug"
                        style={{ color: 'var(--paid)' }}
                      >
                        Akun disetujui
                      </h1>
                      <p
                        className="m-0 text-xs leading-relaxed"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {isAutoLoggingIn
                          ? 'Sedang masuk ke beranda...'
                          : 'Akun warung Anda sudah aktif. Silakan masuk dengan password Anda.'}
                      </p>
                    </div>
                  </div>

                  {!isAutoLoggingIn ? (
                    <ClayButton
                      type="button"
                      variant="primary"
                      size="lg"
                      fullWidth
                      onClick={() => handleExitWaitingToLogin(pendingRegistration?.nomorWa)}
                    >
                      Lanjut ke Masuk
                    </ClayButton>
                  ) : null}
                </>
              ) : (
                <>
                  <div className="flex items-start gap-3">
                    <div
                      className="w-10 h-10 rounded-[12px] shrink-0 inline-flex items-center justify-center"
                      style={{
                        background: 'var(--debt-tint)',
                        color: 'var(--debt)',
                        border: '1px solid var(--debt-border)',
                      }}
                    >
                      <XCircle className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <h1
                        className="m-0 text-base font-extrabold tracking-tight leading-snug"
                        style={{ color: 'var(--debt)' }}
                      >
                        Pendaftaran tidak disetujui
                      </h1>
                      <p
                        className="m-0 text-xs leading-relaxed"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        Pengajuan akun tidak disetujui Admin. Nomor HP dapat digunakan untuk mendaftar kembali.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <ClayButton
                      type="button"
                      variant="primary"
                      size="lg"
                      fullWidth
                      onClick={handleRetryRegisterFromRejected}
                    >
                      Daftar Ulang
                    </ClayButton>
                    <ClayButton
                      type="button"
                      variant="secondary"
                      size="md"
                      fullWidth
                      onClick={() => handleExitWaitingToLogin()}
                    >
                      Kembali ke Masuk
                    </ClayButton>
                  </div>
                </>
              )}
            </ClayCard>

            {waitingStatus === 'pending' ? (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => handleExitWaitingToLogin()}
                  className="bg-transparent border-0 p-1 text-xs font-semibold cursor-pointer underline-offset-4 hover:underline"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Masuk dengan akun lain
                </button>
              </div>
            ) : null}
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
                  Masuk dengan nomor HP dan password akun warung Anda.
                </p>
              </div>
            </header>

            <ClayCard padding="md" className="flex flex-col gap-3.5">
              <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3">
                <ClayInput
                  label="Nomor HP"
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
