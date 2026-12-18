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
 * Mesin Kasir Mini Kakeibo di atas squircle Butter Yellow.
 */
export function AppLogo({ size = 'md', className = '' }: AppLogoProps) {
  return (
    <div
      aria-hidden="true"
      className={`${SIZE_CLASS[size]} rounded-[14px] shrink-0 select-none ${className}`.trim()}
    >
      <svg viewBox="0 0 256 256" fill="none" className="w-full h-full block">
        {/* Squircle Butter Yellow */}
        <rect
          x="10"
          y="10"
          width="236"
          height="236"
          rx="58"
          fill="#FEF08A"
          stroke="#1F2937"
          strokeWidth="12"
        />

        {/* Kucing Putih (Kepala di belakang tepi atas mesin kasir) */}
        <g>
          {/* Telinga Kiri & Kanan */}
          <path
            d="M84 96L77 54C76 48 83 44 88 48L113 66"
            fill="#FFFFFF"
            stroke="#1F2937"
            strokeWidth="8.5"
            strokeLinejoin="round"
          />
          <path d="M86 83L83 60L101 73Z" fill="#FDA4AF" />
          <path
            d="M172 96L179 54C180 48 173 44 168 48L143 66"
            fill="#FFFFFF"
            stroke="#1F2937"
            strokeWidth="8.5"
            strokeLinejoin="round"
          />
          <path d="M170 83L173 60L155 73Z" fill="#FDA4AF" />

          {/* Kepala Bulat */}
          <path
            d="M78 106C78 76 100 61 128 61C156 61 178 76 178 106C178 122 169 133 156 138H100C87 133 78 122 78 106Z"
            fill="#FFFFFF"
            stroke="#1F2937"
            strokeWidth="8.5"
            strokeLinejoin="round"
          />

          {/* Mata */}
          <circle cx="108" cy="96" r="7" fill="#1F2937" />
          <circle cx="105.8" cy="93.8" r="2.2" fill="#FFFFFF" />
          <circle cx="148" cy="96" r="7" fill="#1F2937" />
          <circle cx="145.8" cy="93.8" r="2.2" fill="#FFFFFF" />

          {/* Pipi Merah Muda */}
          <ellipse cx="95" cy="107" rx="7.5" ry="4.5" fill="#FDA4AF" opacity="0.8" />
          <ellipse cx="161" cy="107" rx="7.5" ry="4.5" fill="#FDA4AF" opacity="0.8" />

          {/* Hidung & Senyum w */}
          <path d="M124 101H132L128 106Z" fill="#1F2937" />
          <path
            d="M118 109C120 114 126 114 128 109C130 114 136 114 138 109"
            stroke="#1F2937"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Kumis */}
          <line x1="62" y1="97" x2="76" y2="100" stroke="#1F2937" strokeWidth="5.5" strokeLinecap="round" />
          <line x1="63" y1="110" x2="77" y2="109" stroke="#1F2937" strokeWidth="5.5" strokeLinecap="round" />
          <line x1="194" y1="97" x2="180" y2="100" stroke="#1F2937" strokeWidth="5.5" strokeLinecap="round" />
          <line x1="193" y1="110" x2="179" y2="109" stroke="#1F2937" strokeWidth="5.5" strokeLinecap="round" />
        </g>

        {/* Mesin Kasir Mini Hadap Depan */}
        <g>
          {/* Bagian Belakang Atas Hijau Matcha */}
          <path
            d="M54 131C54 123 60 118 68 118H188C196 118 202 123 202 131L206 154H50L54 131Z"
            fill="#4ADE80"
            stroke="#1F2937"
            strokeWidth="8.5"
            strokeLinejoin="round"
          />

          {/* Layar Mini Kanan Atas */}
          <rect
            x="136"
            y="126"
            width="52"
            height="19"
            rx="5"
            fill="#FFFBF2"
            stroke="#1F2937"
            strokeWidth="5.5"
          />

          {/* Badan Miring Putih/Krem Keypad */}
          <path
            d="M50 144H206L218 186H38L50 144Z"
            fill="#FFFBF2"
            stroke="#1F2937"
            strokeWidth="8.5"
            strokeLinejoin="round"
          />

          {/* Kertas Struk Keluar di Kiri */}
          <rect x="58" y="148" width="44" height="8" rx="3" fill="#1F2937" />
          <path
            d="M64 152V120L71 125L78 120L85 125L92 120L98 125V152H64Z"
            fill="#FFFFFF"
            stroke="#1F2937"
            strokeWidth="6"
            strokeLinejoin="round"
          />

          {/* Keypad Grid Kanan */}
          <rect x="116" y="152" width="14" height="9" rx="2.5" fill="#FEF08A" stroke="#1F2937" strokeWidth="3.8" />
          <rect x="135" y="152" width="14" height="9" rx="2.5" fill="#FEF08A" stroke="#1F2937" strokeWidth="3.8" />
          <rect x="154" y="152" width="14" height="9" rx="2.5" fill="#FEF08A" stroke="#1F2937" strokeWidth="3.8" />
          <rect x="174" y="152" width="14" height="9" rx="2.5" fill="#FDA4AF" stroke="#1F2937" strokeWidth="3.8" />

          <rect x="116" y="166" width="14" height="9" rx="2.5" fill="#FEF08A" stroke="#1F2937" strokeWidth="3.8" />
          <rect x="135" y="166" width="14" height="9" rx="2.5" fill="#FEF08A" stroke="#1F2937" strokeWidth="3.8" />
          <rect x="154" y="166" width="14" height="9" rx="2.5" fill="#FEF08A" stroke="#1F2937" strokeWidth="3.8" />
          <rect x="174" y="166" width="14" height="16" rx="3" fill="#4ADE80" stroke="#1F2937" strokeWidth="3.8" />

          {/* Laci Kasir Bawah */}
          <rect
            x="38"
            y="186"
            width="180"
            height="34"
            rx="9"
            fill="#4ADE80"
            stroke="#1F2937"
            strokeWidth="8.5"
            strokeLinejoin="round"
          />
          <path
            d="M112 186H144V193C144 196 141 198 138 198H118C115 198 112 196 112 193V186Z"
            fill="#22C55E"
            stroke="#1F2937"
            strokeWidth="5"
          />
        </g>

        {/* Dua Cakar Mungil Mengintip di Tepi Atas Mesin Kasir */}
        <g>
          <ellipse cx="95" cy="119" rx="14" ry="10.5" fill="#FFFFFF" stroke="#1F2937" strokeWidth="6.5" />
          <line x1="91" y1="116" x2="91" y2="124" stroke="#1F2937" strokeWidth="3.8" strokeLinecap="round" />
          <line x1="99" y1="116" x2="99" y2="124" stroke="#1F2937" strokeWidth="3.8" strokeLinecap="round" />

          <ellipse cx="161" cy="119" rx="14" ry="10.5" fill="#FFFFFF" stroke="#1F2937" strokeWidth="6.5" />
          <line x1="157" y1="116" x2="157" y2="124" stroke="#1F2937" strokeWidth="3.8" strokeLinecap="round" />
          <line x1="165" y1="116" x2="165" y2="124" stroke="#1F2937" strokeWidth="3.8" strokeLinecap="round" />
        </g>
      </svg>
    </div>
  );
}
