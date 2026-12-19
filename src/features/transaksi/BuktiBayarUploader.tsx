import { useRef, useState, type ChangeEvent } from 'react';
import { Camera, RefreshCw, Trash2 } from 'lucide-react';
import { ClayButton } from '../../components/ui';
import { kompresBuktiPembayaran } from '../../services/imageCompression';

export interface BuktiBayarUploaderProps {
  dataUrl?: string;
  sizeBytes?: number;
  onChange: (next: { dataUrl?: string; sizeBytes?: number }) => void;
  disabled?: boolean;
}

/**
 * Kotak unggah foto bukti pembayaran dengan kompresi client-side otomatis (<= 80 KB).
 */
export function BuktiBayarUploader({
  dataUrl,
  sizeBytes,
  onChange,
  disabled = false,
}: BuktiBayarUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | undefined>(undefined);

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setErrorMsg(undefined);
    setIsCompressing(true);
    try {
      const compressed = await kompresBuktiPembayaran(file);
      onChange({
        dataUrl: compressed.dataUrl,
        sizeBytes: compressed.sizeBytes,
      });
    } catch (error) {
      setErrorMsg(error instanceof Error ? error.message : 'Gagal memproses foto bukti.');
    } finally {
      setIsCompressing(false);
    }
  };

  const triggerPick = () => {
    if (disabled || isCompressing) return;
    inputRef.current?.click();
  };

  const kbLabel =
    typeof sizeBytes === 'number' && sizeBytes > 0
      ? `${Math.max(1, Math.round(sizeBytes / 1024))} KB`
      : 'Tersimpan';

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
        Bukti Pembayaran (Opsional)
      </span>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileChange}
        disabled={disabled || isCompressing}
      />

      {dataUrl ? (
        <div
          className="rounded-[12px] p-2.5 flex items-center gap-3"
          style={{
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-input)',
          }}
        >
          <img
            src={dataUrl}
            alt="Pratinjau bukti pembayaran"
            className="w-12 h-12 rounded-[10px] object-cover shrink-0"
            style={{ border: '1px solid var(--border-input)' }}
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
              Foto bukti terlampir
            </div>
            <div className="text-[11px] font-medium tabular" style={{ color: 'var(--text-muted)' }}>
              {kbLabel}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <ClayButton
              type="button"
              variant="secondary"
              size="sm"
              loading={isCompressing}
              disabled={disabled}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
              onClick={triggerPick}
            >
              Ganti
            </ClayButton>
            <ClayButton
              type="button"
              variant="debt"
              size="sm"
              disabled={disabled || isCompressing}
              aria-label="Hapus bukti pembayaran"
              onClick={() => {
                setErrorMsg(undefined);
                onChange({});
              }}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </ClayButton>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={triggerPick}
          disabled={disabled || isCompressing}
          className="clay-press w-full rounded-[12px] px-3.5 py-3 flex items-center gap-3 text-left cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          style={{
            background: 'var(--bg-subtle)',
            border: '1px dashed var(--border-input)',
            color: 'var(--text-primary)',
          }}
        >
          <span
            className="w-9 h-9 rounded-[10px] inline-flex items-center justify-center shrink-0"
            style={{
              background: 'var(--primary-tint)',
              color: 'var(--primary)',
            }}
          >
            <Camera className="w-4 h-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-semibold">
              {isCompressing ? 'Memperkecil foto...' : 'Unggah Foto Bukti'}
            </span>
            <span className="block text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Foto otomatis diperkecil · tetap bisa tanpa sinyal
            </span>
          </span>
        </button>
      )}

      {errorMsg ? (
        <p className="m-0 text-xs font-semibold" style={{ color: 'var(--debt)' }}>
          {errorMsg}
        </p>
      ) : null}
    </div>
  );
}
