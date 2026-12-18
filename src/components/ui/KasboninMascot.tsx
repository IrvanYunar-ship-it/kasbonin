export type MascotMood = 'default' | 'celebrate' | 'offline' | 'alert';
export type MascotSize = 'xs' | 'sm' | 'md' | 'lg';

export interface KasboninMascotProps {
  mood?: MascotMood;
  size?: MascotSize;
  monochrome?: boolean;
  className?: string;
}

const SIZE_CLASS: Record<MascotSize, string> = {
  xs: 'w-7 h-7',
  sm: 'w-10 h-10',
  md: 'w-14 h-14',
  lg: 'w-20 h-20',
};

/**
 * Maskot Kucing Warung Putih modular dengan 4 ekspresi konsisten:
 * - `default`: Senyum ramah (Header / Login / Tentang Aplikasi)
 * - `celebrate`: Mata ceria + lencana centang hijau (Lunas / Empty state positif)
 * - `offline`: Tidur tenang + Zzz (Status offline / pending)
 * - `alert`: Kaget lucu + lencana tanda seru merah (Konfirmasi hapus / Guarded Delete)
 */
export function KasboninMascot({
  mood = 'default',
  size = 'md',
  monochrome = false,
  className = '',
}: KasboninMascotProps) {
  const ink = monochrome ? 'currentColor' : '#1F2937';
  const fill = monochrome ? 'none' : '#FFFFFF';
  const ear = monochrome ? 'none' : '#FDA4AF';
  const blush = monochrome ? 'none' : '#FDA4AF';

  return (
    <div
      aria-hidden="true"
      className={`inline-flex items-center justify-center shrink-0 select-none ${SIZE_CLASS[size]} ${className}`.trim()}
    >
      <svg viewBox="0 0 128 116" fill="none" className="w-full h-full block">
        {/* Telinga Kiri & Kanan */}
        <path
          d="M30 56L24 24C23 19 29 16 33 19L53 34"
          fill={fill}
          stroke={ink}
          strokeWidth="5.5"
          strokeLinejoin="round"
        />
        {!monochrome ? <path d="M32 48L29 29L44 40Z" fill={ear} /> : null}
        <path
          d="M98 56L104 24C105 19 99 16 95 19L75 34"
          fill={fill}
          stroke={ink}
          strokeWidth="5.5"
          strokeLinejoin="round"
        />
        {!monochrome ? <path d="M96 48L99 29L84 40Z" fill={ear} /> : null}

        {/* Kepala Bulat */}
        <ellipse cx="64" cy="66" rx="40" ry="34" fill={fill} stroke={ink} strokeWidth="5.5" />

        {/* Pipi Merah Muda */}
        {!monochrome ? (
          <>
            <ellipse cx="40" cy="74" rx="5.5" ry="3.2" fill={blush} opacity="0.8" />
            <ellipse cx="88" cy="74" rx="5.5" ry="3.2" fill={blush} opacity="0.8" />
          </>
        ) : null}

        {/* Kumis */}
        <line x1="14" y1="66" x2="25" y2="68" stroke={ink} strokeWidth="4" strokeLinecap="round" />
        <line x1="15" y1="76" x2="26" y2="75" stroke={ink} strokeWidth="4" strokeLinecap="round" />
        <line x1="114" y1="66" x2="103" y2="68" stroke={ink} strokeWidth="4" strokeLinecap="round" />
        <line x1="113" y1="76" x2="102" y2="75" stroke={ink} strokeWidth="4" strokeLinecap="round" />

        {/* Ekspresi Wajah */}
        {mood === 'default' ? (
          <>
            <circle cx="50" cy="66" r="5.5" fill={ink} />
            {!monochrome ? <circle cx="48" cy="64" r="1.8" fill="#FFFFFF" /> : null}
            <circle cx="78" cy="66" r="5.5" fill={ink} />
            {!monochrome ? <circle cx="76" cy="64" r="1.8" fill="#FFFFFF" /> : null}
            <path
              d="M57 76C59 80 63 80 64 76C65 80 69 80 71 76"
              stroke={ink}
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : null}

        {mood === 'celebrate' ? (
          <>
            <path
              d="M43 66C46 60 54 60 57 66"
              stroke={ink}
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <path
              d="M71 66C74 60 82 60 85 66"
              stroke={ink}
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <path
              d="M56 75C58 84 70 84 72 75Z"
              fill={monochrome ? ink : '#FB7185'}
              stroke={ink}
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
            <circle cx="100" cy="40" r="15" fill="#22C55E" stroke={ink} strokeWidth="4.5" />
            <path
              d="M93 40L98 45L108 34"
              stroke="#FFFFFF"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </>
        ) : null}

        {mood === 'offline' ? (
          <>
            <path
              d="M43 67C46 72 54 72 57 67"
              stroke={ink}
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <path
              d="M71 67C74 72 82 72 85 67"
              stroke={ink}
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <path
              d="M58 78C60 81 63 81 64 78C65 81 68 81 70 78"
              stroke={ink}
              strokeWidth="3.8"
              strokeLinecap="round"
            />
            <text
              x="95"
              y="34"
              fill={ink}
              fontFamily="ui-monospace, monospace"
              fontWeight="900"
              fontSize="16"
            >
              Z
            </text>
            <text
              x="106"
              y="24"
              fill={ink}
              fontFamily="ui-monospace, monospace"
              fontWeight="900"
              fontSize="12"
            >
              z
            </text>
          </>
        ) : null}

        {mood === 'alert' ? (
          <>
            <circle cx="50" cy="65" r="7.5" fill="#FFFFFF" stroke={ink} strokeWidth="4" />
            <circle cx="50" cy="65" r="3" fill={ink} />
            <circle cx="78" cy="65" r="7.5" fill="#FFFFFF" stroke={ink} strokeWidth="4" />
            <circle cx="78" cy="65" r="3" fill={ink} />
            <ellipse
              cx="64"
              cy="79"
              rx="4.5"
              ry="5.5"
              fill={monochrome ? ink : '#FB7185'}
              stroke={ink}
              strokeWidth="3.5"
            />
            <circle cx="100" cy="40" r="15" fill="#E11D48" stroke={ink} strokeWidth="4.5" />
            <line
              x1="100"
              y1="32"
              x2="100"
              y2="42"
              stroke="#FFFFFF"
              strokeWidth="4.5"
              strokeLinecap="round"
            />
            <circle cx="100" cy="48.5" r="2.3" fill="#FFFFFF" />
          </>
        ) : null}
      </svg>
    </div>
  );
}
