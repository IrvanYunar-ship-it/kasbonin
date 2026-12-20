import runCoinSheetImg from '../../assets/mascot/run-coin-sheet.webp';

export type MascotLoaderSize = 'sm' | 'md' | 'lg';

export interface MascotLoaderProps {
  /** Ukuran kanvas animasi loading. Default `md`. */
  size?: MascotLoaderSize;
  /** Label teks opsional di bawah maskot (misal: "Memuat sesi..."). */
  label?: string;
  className?: string;
}

const RUN_STAGE_SIZE: Record<MascotLoaderSize, { width: number; height: number; catW: number }> = {
  sm: { width: 148, height: 84, catW: 96 },
  md: { width: 196, height: 108, catW: 126 },
  lg: { width: 244, height: 132, catW: 156 },
};

/**
 * Animasi loading maskot Kasbonin: kucing Warung Putih berlari mengejar koin emas
 * yang melayang & berputar dengan kepulan debu kecil (sprite sheet 4 frame + CSS `steps(4)`).
 */
export function MascotLoader({ size = 'md', label, className = '' }: MascotLoaderProps) {
  const dim = RUN_STAGE_SIZE[size];
  const catH = Math.round((dim.catW * 160) / 219);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label ?? 'Memuat'}
      className={`flex flex-col items-center justify-center gap-2 text-center select-none ${className}`.trim()}
    >
      <div
        className="relative shrink-0 overflow-visible"
        style={{ width: dim.width, height: dim.height }}
        aria-hidden="true"
      >
        {/* Bayangan tanah yang memipih mengikuti lompatan */}
        <div
          className="mascot-run-shadow absolute rounded-full pointer-events-none"
          style={{
            width: Math.round(dim.catW * 0.62),
            height: Math.max(6, Math.round(dim.height * 0.085)),
            left: Math.round(dim.catW * 0.2),
            bottom: 2,
            background: 'var(--border-strong)',
            opacity: 0.45,
          }}
        />

        {/* Kepulan debu kecil di belakang kaki kucing */}
        <span
          className="mascot-run-dust-1 absolute rounded-full pointer-events-none"
          style={{
            width: Math.max(6, Math.round(dim.height * 0.085)),
            height: Math.max(6, Math.round(dim.height * 0.085)),
            left: Math.round(dim.width * 0.08),
            bottom: Math.round(dim.height * 0.16),
            background: 'var(--border-strong)',
          }}
        />
        <span
          className="mascot-run-dust-2 absolute rounded-full pointer-events-none"
          style={{
            width: Math.max(5, Math.round(dim.height * 0.065)),
            height: Math.max(5, Math.round(dim.height * 0.065)),
            left: Math.round(dim.width * 0.14),
            bottom: Math.round(dim.height * 0.12),
            background: 'var(--border-strong)',
          }}
        />

        {/* Sprite sheet kucing lari 4 frame */}
        <div
          className="mascot-run-sprite absolute pointer-events-none"
          style={{
            width: dim.catW,
            height: catH,
            left: Math.round(dim.width * 0.04),
            bottom: 4,
            backgroundImage: `url(${runCoinSheetImg})`,
            backgroundRepeat: 'no-repeat',
            backgroundSize: '400% 100%',
            backgroundPosition: '0% 0%',
          }}
        />

        {/* Koin emas melayang & berputar di depan kucing */}
        <div
          className="mascot-run-coin-wrap absolute pointer-events-none flex items-center justify-center"
          style={{
            width: Math.round(dim.height * 0.34),
            height: Math.round(dim.height * 0.34),
            right: Math.round(dim.width * 0.06),
            top: Math.round(dim.height * 0.24),
          }}
        >
          <svg
            viewBox="0 0 36 36"
            className="mascot-run-coin w-full h-full block"
            aria-hidden="true"
          >
            <circle
              cx="18"
              cy="18"
              r="15"
              fill="var(--brand-butter)"
              stroke="var(--on-butter)"
              strokeWidth="2.6"
            />
            <circle
              cx="18"
              cy="18"
              r="10.2"
              fill="var(--brand-butter-deep)"
              stroke="var(--warn)"
              strokeWidth="1.4"
            />
            <path
              d="M12.5 11.5C14.3 9.7 16.5 9 19 9"
              fill="none"
              stroke="var(--surface-white)"
              strokeOpacity="0.85"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <text
              x="18"
              y="21.5"
              textAnchor="middle"
              fontSize="10"
              fontWeight="800"
              fill="var(--on-butter)"
              fontFamily="system-ui, sans-serif"
            >
              Rp
            </text>
          </svg>
        </div>

        {/* Sparkle kecil dekat koin */}
        <svg
          viewBox="0 0 20 20"
          className="mascot-run-sparkle absolute pointer-events-none"
          style={{
            width: Math.round(dim.height * 0.14),
            height: Math.round(dim.height * 0.14),
            right: Math.round(dim.width * 0.02),
            top: Math.round(dim.height * 0.14),
          }}
          aria-hidden="true"
        >
          <path
            d="M10 1L12.4 7.6L19 10L12.4 12.4L10 19L7.6 12.4L1 10L7.6 7.6L10 1Z"
            fill="var(--brand-butter)"
            stroke="var(--on-butter)"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {label ? (
        <p className="m-0 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
          {label}
        </p>
      ) : null}
    </div>
  );
}