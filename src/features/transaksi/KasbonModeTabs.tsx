import { triggerHaptic } from '../../hooks';
import type { KasbonInputMode } from './transaksiUtils';

export interface KasbonModeTabsProps {
  mode: KasbonInputMode;
  onChange: (nextMode: KasbonInputMode) => void;
  disabled?: boolean;
  ariaLabel?: string;
}

const KASBON_MODE_OPTIONS: ReadonlyArray<{ id: KasbonInputMode; label: string }> = [
  { id: 'items', label: 'Rincian Barang' },
  { id: 'direct', label: 'Total Langsung' },
];

export function KasbonModeTabs({
  mode,
  onChange,
  disabled = false,
  ariaLabel = 'Mode pencatatan kasbon',
}: KasbonModeTabsProps) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="grid grid-cols-2 gap-1.5 p-1.5 rounded-[16px]"
      style={{
        background: 'var(--bg-subtle)',
        border: '1px solid var(--border-input)',
      }}
    >
      {KASBON_MODE_OPTIONS.map((tab) => {
        const active = mode === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={disabled}
            onClick={() => {
              if (mode !== tab.id) {
                triggerHaptic(8);
                onChange(tab.id);
              }
            }}
            className="clay-press min-h-[40px] rounded-[12px] px-2 py-2 text-xs font-extrabold whitespace-nowrap cursor-pointer transition disabled:opacity-55"
            style={
              active
                ? {
                    background: 'var(--surface-white)',
                    color: 'var(--text-primary)',
                    boxShadow: 'var(--clay-btn-secondary-shadow)',
                  }
                : {
                    background: 'transparent',
                    color: 'var(--text-secondary)',
                  }
            }
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
