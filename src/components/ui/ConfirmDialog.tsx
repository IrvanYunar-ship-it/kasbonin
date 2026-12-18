import { useEffect, useId, useState } from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import { formatRupiah } from '../../services/saldo';
import { ClayButton } from './ClayButton';
import { KasboninMascot } from './KasboninMascot';
import { Modal } from './Modal';

export interface GuardedDeleteConfig {
  warningTitle?: string;
  totalSisaKasbon: number;
  warningDetail?: string;
  checkboxLabel: string;
}

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  cancelLabel?: string;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  loading?: boolean;
  guarded?: GuardedDeleteConfig;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  cancelLabel = 'Batal',
  confirmLabel,
  tone = 'danger',
  loading = false,
  guarded,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const checkboxId = useId();
  const [agreed, setAgreed] = useState(false);

  useEffect(() => {
    setAgreed(false);
  }, [open, guarded?.totalSisaKasbon]);

  const confirmDisabled = loading || (Boolean(guarded) && !agreed);

  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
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
            {cancelLabel}
          </ClayButton>
          <ClayButton
            variant={tone === 'danger' ? 'danger' : 'primary'}
            size="md"
            fullWidth
            loading={loading}
            disabled={confirmDisabled}
            onClick={() => void onConfirm()}
          >
            {confirmLabel}
          </ClayButton>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-start gap-3">
          {tone === 'danger' ? (
            <KasboninMascot mood="alert" size="sm" className="mt-0.5" />
          ) : null}
          <p className="m-0 text-xs leading-relaxed flex-1" style={{ color: 'var(--text-secondary)' }}>
            {description}
          </p>
        </div>

        {guarded ? (
          <div className="flex flex-col gap-3">
            <div
              className="rounded-[12px] p-3.5 flex flex-col gap-1.5"
              style={{
                background: 'var(--debt-tint)',
                border: '1px solid var(--debt-border)',
              }}
            >
              <div
                className="flex items-center gap-1.5 text-xs font-extrabold"
                style={{ color: 'var(--debt)' }}
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{guarded.warningTitle ?? 'Kasbon Belum Lunas'}</span>
              </div>
              <div className="text-xs leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                Total sisa kasbon yang akan hilang:{' '}
                <strong className="tabular font-extrabold" style={{ color: 'var(--debt)' }}>
                  {formatRupiah(guarded.totalSisaKasbon)}
                </strong>
              </div>
              {guarded.warningDetail ? (
                <div className="text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                  {guarded.warningDetail}
                </div>
              ) : null}
            </div>

            <label
              htmlFor={checkboxId}
              className="flex items-start gap-2.5 p-2.5 rounded-[10px] cursor-pointer select-none"
              style={{
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border)',
              }}
            >
              <input
                id={checkboxId}
                name="guarded-delete-agree"
                type="checkbox"
                checked={agreed}
                onChange={(event) => setAgreed(event.target.checked)}
                className="sr-only peer"
              />
              <span
                aria-hidden="true"
                className="mt-0.5 w-5 h-5 rounded-[7px] inline-flex items-center justify-center shrink-0 transition peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-[var(--primary)] peer-focus-visible:outline-offset-2"
                style={
                  agreed
                    ? {
                        background: 'var(--debt-grad)',
                        color: 'var(--text-on-brand)',
                        border: '1.5px solid transparent',
                      }
                    : {
                        background: 'var(--surface-white)',
                        color: 'transparent',
                        border: '1.5px solid var(--debt-border)',
                      }
                }
              >
                <Check className="w-3.5 h-3.5" />
              </span>
              <span className="tabular text-xs font-semibold leading-snug" style={{ color: 'var(--text-primary)' }}>
                {guarded.checkboxLabel}
              </span>
            </label>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
