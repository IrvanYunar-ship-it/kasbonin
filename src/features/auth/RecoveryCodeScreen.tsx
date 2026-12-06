import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, Copy, Download, Info } from 'lucide-react';
import { AppShell, FixedBottomBar, TopBar } from '../../components/layout';
import { ClayButton, ClayCard, IconButton } from '../../components/ui';
import { useToast } from '../../hooks';
import { copyRecoveryCodeToClipboard, downloadRecoveryCodeFile } from './authApi';

export interface RecoveryCodeScreenProps {
  recoveryCode: string;
  namaWarung?: string;
  onContinue: () => void | Promise<void>;
  onBack?: () => void;
}

export function RecoveryCodeScreen({
  recoveryCode,
  namaWarung,
  onContinue,
  onBack,
}: RecoveryCodeScreenProps) {
  const { showToast } = useToast();
  const [copied, setCopied] = useState(false);
  const [isContinuing, setIsContinuing] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    const ok = await copyRecoveryCodeToClipboard(recoveryCode);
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
    downloadRecoveryCodeFile(recoveryCode, namaWarung);
    showToast({
      message: 'Kode pemulihan berhasil diunduh',
      tone: 'success',
    });
  };

  const handleContinue = async () => {
    if (isContinuing) return;
    setIsContinuing(true);
    try {
      await onContinue();
    } finally {
      setIsContinuing(false);
    }
  };

  return (
    <AppShell
      topBar={
        <TopBar
          title="Kode Pemulihan"
          leftAction={
            onBack ? (
              <IconButton aria-label="Kembali" onClick={onBack}>
                <ArrowLeft className="w-4 h-4" />
              </IconButton>
            ) : undefined
          }
        />
      }
      bottomBar={
        <FixedBottomBar>
          <ClayButton
            variant="primary"
            size="lg"
            fullWidth
            loading={isContinuing}
            onClick={handleContinue}
          >
            Lanjut ke Beranda
          </ClayButton>
        </FixedBottomBar>
      }
      contentClassName="gap-4 pt-5"
    >
      <div>
        {namaWarung ? (
          <span
            className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold mb-2"
            style={{
              background: 'var(--primary-tint)',
              color: 'var(--primary)',
            }}
          >
            {namaWarung}
          </span>
        ) : null}
        <h2
          className="m-0 text-lg font-extrabold tracking-tight"
          style={{ color: 'var(--text-primary)' }}
        >
          Simpan Kode Pemulihan Akun
        </h2>
        <p className="m-0 mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Gunakan kode ini jika lupa password.
        </p>
      </div>

      <div
        className="rounded-[20px] py-5 px-4 text-center"
        style={{
          background: 'var(--surface-white)',
          border: '1.5px dashed var(--receipt-border)',
          boxShadow: 'var(--clay-card-shadow)',
        }}
      >
        <div
          className="text-xl font-extrabold tracking-[0.14em] tabular select-all"
          style={{
            fontFamily: 'var(--font-mono)',
            color: 'var(--text-primary)',
          }}
        >
          {recoveryCode}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <ClayButton
          variant="secondary"
          size="md"
          fullWidth
          leftIcon={copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          onClick={handleCopy}
        >
          Salin Kode
        </ClayButton>

        <ClayButton
          variant="secondary"
          size="md"
          fullWidth
          leftIcon={<Download className="w-4 h-4" />}
          onClick={handleDownload}
        >
          Unduh
        </ClayButton>
      </div>

      <ClayCard variant="subtle" padding="sm" className="flex items-start gap-2.5">
        <Info className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--primary)' }} />
        <p className="m-0 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Simpan kode ini di catatan HP atau kirim ke WhatsApp sendiri.
        </p>
      </ClayCard>
    </AppShell>
  );
}
