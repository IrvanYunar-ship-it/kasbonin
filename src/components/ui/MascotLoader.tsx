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

export type MascotLoaderSize = 'sm' | 'md' | 'lg';

export interface MascotLoaderProps {
  /** Ukuran kanvas rig maskot. Default `md` (128px). */
  size?: MascotLoaderSize;
  /** Label teks opsional di bawah maskot (misal: "Memuat sesi..."). */
  label?: string;
  className?: string;
}

const SIZE_CLASS: Record<MascotLoaderSize, string> = {
  sm: 'w-24 h-24',
  md: 'w-32 h-32',
  lg: 'w-40 h-40',
};

/**
 * Animasi loading rigging modular Kasbonin (zero library tambahan):
 * Kucing Warung Putih mengintip dari balik Mesin Kasir Mini dengan
 * kepala mengangguk, telinga bergoyang, mata berkedip, cakar mengetuk,
 * struk melayang, dan bintang berkilau — bekerja rapi di tema light & dark.
 */
export function MascotLoader({ size = 'md', label, className = '' }: MascotLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={label ?? 'Memuat'}
      className={`flex flex-col items-center justify-center gap-2.5 text-center select-none ${className}`.trim()}
    >
      <div className={`relative shrink-0 ${SIZE_CLASS[size]}`} aria-hidden="true">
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
