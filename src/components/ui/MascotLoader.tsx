import earLeftImg from '../../assets/mascot/rig/ear-left.webp';
import earRightImg from '../../assets/mascot/rig/ear-right.webp';
import eyesBlinkImg from '../../assets/mascot/rig/eyes-blink.webp';
import eyesOpenImg from '../../assets/mascot/rig/eyes-open.webp';
import headImg from '../../assets/mascot/rig/head.webp';
import mouthSmileImg from '../../assets/mascot/rig/mouth-smile.webp';
import pawLeftImg from '../../assets/mascot/rig/paw-left.webp';
import pawRightImg from '../../assets/mascot/rig/paw-right.webp';
import propSparkleImg from '../../assets/mascot/rig/prop-sparkle.webp';
import receiptImg from '../../assets/mascot/rig/receipt.webp';
import registerImg from '../../assets/mascot/rig/register.webp';
import squircleImg from '../../assets/mascot/rig/squircle.webp';
import runCoinSheetImg from '../../assets/mascot/run-coin-sheet.webp';

export type MascotLoaderSize = 'sm' | 'md' | 'lg';
export type MascotLoaderVariant = 'run' | 'cashier';

export interface MascotLoaderProps {
  /** Varian animasi loading: `run` (kucing lari ngejar koin) atau `cashier` (rig mesin kasir). Default `run`. */
  variant?: MascotLoaderVariant;
  /** Ukuran kanvas rig maskot. Default `md`. */
  size?: MascotLoaderSize;
  /** Label teks opsional di bawah maskot (misal: "Memuat sesi..."). */
  label?: string;
  className?: string;
}

const CASHIER_SIZE_CLASS: Record<MascotLoaderSize, string> = {
  sm: 'w-24 h-24',
  md: 'w-32 h-32',
  lg: 'w-40 h-40',
};

const RUN_STAGE_SIZE: Record<MascotLoaderSize, { width: number; height: number; catW: number }> = {
  sm: { width: 148, height: 84, catW: 96 },
  md: { width: 196, height: 108, catW: 126 },
  lg: { width: 244, height: 132, catW: 156 },
};

/**
 * Animasi loading maskot Kasbonin (zero library tambahan):
 * - `run` (default): Kucing Warung Putih berlari mengejar koin emas yang melayang & berputar
 *   dengan kepulan debu kecil (sprite sheet 4 frame + CSS `steps(4)`).
 * - `cashier`: Rig modular kucing mengintip dari balik mesin kasir mini.
 */
export function MascotLoader({
  variant = 'run',
  size = 'md',
  label,
  className = '',
}: MascotLoaderProps) {
  if (variant === 'run') {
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
              <circle cx="18" cy="18" r="15" fill="#FDE047" stroke="#1F2937" strokeWidth="2.6" />
              <circle cx="18" cy="18" r="10.2" fill="#FACC15" stroke="#B45309" strokeWidth="1.4" />
              <path
                d="M12.5 11.5C14.3 9.7 16.5 9 19 9"
                fill="none"
                stroke="#FEF9C3"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <text
                x="18"
                y="21.5"
                textAnchor="middle"
                fontSize="10"
                fontWeight="800"
                fill="#78350F"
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
              fill="#FEF08A"
              stroke="#1F2937"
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

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label ?? 'Memuat'}
      className={`flex flex-col items-center justify-center gap-2.5 text-center select-none ${className}`.trim()}
    >
      <div className={`relative shrink-0 ${CASHIER_SIZE_CLASS[size]}`} aria-hidden="true">
        {/* Latar squircle Butter Yellow */}
        <img
          src={squircleImg}
          alt=""
          draggable={false}
          decoding="async"
          className="absolute block pointer-events-none"
          style={{
            width: '81%',
            left: '9.5%',
            top: '12%',
          }}
        />

        {/* Kertas struk melayang di kiri */}
        <img
          src={receiptImg}
          alt=""
          draggable={false}
          decoding="async"
          className="mascot-rig-loader-receipt absolute block pointer-events-none"
          style={{
            width: '14.5%',
            left: '8%',
            top: '28%',
          }}
        />

        {/* Grup kepala (telinga + kepala + mata + mulut) */}
        <div
          className="mascot-rig-loader-head absolute inset-0 pointer-events-none"
          style={{ transformOrigin: '50% 48%' }}
        >
          <img
            src={earLeftImg}
            alt=""
            draggable={false}
            decoding="async"
            className="mascot-rig-loader-ear-l absolute block"
            style={{
              width: '19%',
              left: '23.5%',
              top: '11.5%',
              transformOrigin: '60% 90%',
            }}
          />
          <img
            src={earRightImg}
            alt=""
            draggable={false}
            decoding="async"
            className="mascot-rig-loader-ear-r absolute block"
            style={{
              width: '19%',
              left: '57.5%',
              top: '11.5%',
              transformOrigin: '40% 90%',
            }}
          />
          <img
            src={headImg}
            alt=""
            draggable={false}
            decoding="async"
            className="absolute block"
            style={{
              width: '50%',
              left: '25%',
              top: '15.5%',
            }}
          />
          <img
            src={eyesOpenImg}
            alt=""
            draggable={false}
            decoding="async"
            className="mascot-rig-loader-eyes-open absolute block"
            style={{
              width: '23.5%',
              left: '38.25%',
              top: '29%',
            }}
          />
          <img
            src={eyesBlinkImg}
            alt=""
            draggable={false}
            decoding="async"
            className="mascot-rig-loader-eyes-blink absolute block"
            style={{
              width: '23.5%',
              left: '38.25%',
              top: '31.5%',
            }}
          />
          <img
            src={mouthSmileImg}
            alt=""
            draggable={false}
            decoding="async"
            className="absolute block"
            style={{
              width: '12.5%',
              left: '43.75%',
              top: '39%',
            }}
          />
        </div>

        {/* Mesin kasir mini */}
        <img
          src={registerImg}
          alt=""
          draggable={false}
          decoding="async"
          className="mascot-rig-loader-register absolute block pointer-events-none"
          style={{
            width: '54%',
            left: '23%',
            top: '45.5%',
            transformOrigin: '50% 95%',
          }}
        />

        {/* Cakar kiri & kanan mengetuk */}
        <img
          src={pawLeftImg}
          alt=""
          draggable={false}
          decoding="async"
          className="mascot-rig-loader-paw-l absolute block pointer-events-none"
          style={{
            width: '11%',
            left: '29.5%',
            top: '60%',
            transformOrigin: '40% 90%',
          }}
        />
        <img
          src={pawRightImg}
          alt=""
          draggable={false}
          decoding="async"
          className="mascot-rig-loader-paw-r absolute block pointer-events-none"
          style={{
            width: '11%',
            left: '59.5%',
            top: '60%',
            transformOrigin: '60% 90%',
          }}
        />

        {/* Bintang sparkle berkilau di kanan atas */}
        <img
          src={propSparkleImg}
          alt=""
          draggable={false}
          decoding="async"
          className="mascot-rig-loader-sparkle absolute block pointer-events-none"
          style={{
            width: '12.5%',
            left: '79%',
            top: '15%',
            transformOrigin: '50% 50%',
          }}
        />
      </div>

      {label ? (
        <p className="m-0 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
          {label}
        </p>
      ) : null}
    </div>
  );
}
