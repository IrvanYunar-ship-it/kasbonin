import logoImg from '../../assets/logo.png';

export type AppLogoSize = 'sm' | 'md' | 'lg';

export interface AppLogoProps {
  size?: AppLogoSize;
  className?: string;
}

const SIZE_CLASS: Record<AppLogoSize, string> = {
  sm: 'w-11 h-11',
  md: 'w-12 h-12',
  lg: 'w-14 h-14',
};

/**
 * Logo resmi Kasbonin: Kucing Warung Putih mengintip dari balik
 * Mesin Kasir Mini di atas squircle Butter Yellow.
 */
export function AppLogo({ size = 'md', className = '' }: AppLogoProps) {
  return (
    <div
      aria-hidden="true"
      className={`${SIZE_CLASS[size]} rounded-[14px] shrink-0 select-none overflow-hidden ${className}`.trim()}
    >
      <img
        src={logoImg}
        alt=""
        draggable={false}
        decoding="async"
        className="w-full h-full object-contain block"
      />
    </div>
  );
}
