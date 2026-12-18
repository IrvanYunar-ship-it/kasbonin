import alertMascot from '../../assets/mascot/alert.png';
import celebrateMascot from '../../assets/mascot/celebrate.png';
import defaultMascot from '../../assets/mascot/default.png';
import offlineMascot from '../../assets/mascot/offline.png';

export type MascotMood = 'default' | 'celebrate' | 'offline' | 'alert';
export type MascotSize = 'xs' | 'sm' | 'md' | 'lg';

export interface KasboninMascotProps {
  mood?: MascotMood;
  size?: MascotSize;
  monochrome?: boolean;
  animated?: boolean;
  className?: string;
}

const SIZE_CLASS: Record<MascotSize, string> = {
  xs: 'w-7 h-7',
  sm: 'w-10 h-10',
  md: 'w-14 h-14',
  lg: 'w-20 h-20',
};

const MASCOT_SRC: Record<MascotMood, string> = {
  default: defaultMascot,
  celebrate: celebrateMascot,
  offline: offlineMascot,
  alert: alertMascot,
};

const RIG_CLASS: Record<MascotMood, string> = {
  default: 'mascot-rig-default',
  celebrate: 'mascot-rig-celebrate',
  offline: 'mascot-rig-offline',
  alert: 'mascot-rig-alert',
};

/**
 * Maskot Kucing Warung Putih modular dengan 4 ekspresi dan animasi rigging CSS:
 * - `default`: Senyum ramah (Header / Login / Tentang Aplikasi)
 * - `celebrate`: Mata ceria + lencana centang hijau (Lunas / Empty state positif)
 * - `offline`: Tidur tenang + Zzz (Status offline / pending)
 * - `alert`: Kaget lucu + lencana tanda seru merah (Konfirmasi hapus / Guarded Delete)
 */
export function KasboninMascot({
  mood = 'default',
  size = 'md',
  monochrome = false,
  animated = !monochrome,
  className = '',
}: KasboninMascotProps) {
  const imgClass = [
    'w-full h-full object-contain block',
    animated ? RIG_CLASS[mood] : '',
    monochrome ? 'grayscale contrast-125' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      aria-hidden="true"
      className={`inline-flex items-center justify-center shrink-0 select-none ${SIZE_CLASS[size]} ${className}`.trim()}
    >
      <img
        src={MASCOT_SRC[mood]}
        alt=""
        draggable={false}
        decoding="async"
        className={imgClass}
      />
    </div>
  );
}
