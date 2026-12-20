import alertMascot from '../../assets/mascot/alert.webp';
import celebrateMascot from '../../assets/mascot/celebrate.webp';
import defaultMascot from '../../assets/mascot/default.webp';
import monochromeMascot from '../../assets/mascot/monochrome.webp';
import offlineMascot from '../../assets/mascot/offline.webp';
import peekMascot from '../../assets/mascot/peek.webp';

export type MascotMood = 'default' | 'peek' | 'celebrate' | 'offline' | 'alert' | 'monochrome';
export type MascotSize = 'xs' | 'sm' | 'md' | 'lg';

export interface KasboninMascotProps {
  mood?: MascotMood;
  size?: MascotSize;
  monochrome?: boolean;
  animated?: boolean;
  className?: string;
}

const SIZE_CLASS: Record<MascotSize, string> = {
  xs: 'w-9 h-9',
  sm: 'w-12 h-12',
  md: 'w-16 h-16',
  lg: 'w-24 h-24',
};

const MASCOT_SRC: Record<MascotMood, string> = {
  default: defaultMascot,
  peek: peekMascot,
  celebrate: celebrateMascot,
  offline: offlineMascot,
  alert: alertMascot,
  monochrome: monochromeMascot,
};

const RIG_CLASS: Record<MascotMood, string> = {
  default: 'mascot-rig-default',
  peek: 'mascot-rig-default',
  celebrate: 'mascot-rig-celebrate',
  offline: 'mascot-rig-offline',
  alert: 'mascot-rig-alert',
  monochrome: '',
};

/**
 * Maskot Kucing Warung Putih modular dengan 6 ekspresi (diam/statis secara default):
 * - `default`: Senyum ramah di balik mesin kasir (Empty state awal)
 * - `peek`: Mengintip mencari data (Empty state pencarian/filter kosong)
 * - `celebrate`: Mata ceria + lencana centang hijau (Kartu Lunas Detail Pelanggan & Hero Beranda saat semua lunas)
 * - `offline`: Tidur tenang + Zzz (Hero Beranda saat offline)
 * - `alert`: Kaget lucu + lencana tanda seru merah (Konfirmasi hapus / Guarded Delete & empty state error)
 * - `monochrome`: Cap struk abu-tinta untuk nota
 */
export function KasboninMascot({
  mood = 'default',
  size = 'md',
  monochrome = false,
  animated = false,
  className = '',
}: KasboninMascotProps) {
  const imgClass = [
    'w-full h-full object-contain block',
    animated && !monochrome ? RIG_CLASS[mood] : '',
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
