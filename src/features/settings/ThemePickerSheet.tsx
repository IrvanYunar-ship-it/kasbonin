import { Check } from 'lucide-react';
import { BottomSheet } from '../../components/ui';
import type { ThemeOption } from '../../hooks';
import type { ThemeName } from '../../types/domain';

export interface ThemePickerSheetProps {
  open: boolean;
  theme: ThemeName;
  themes: readonly ThemeOption[];
  onSelectTheme: (theme: ThemeName) => void;
  onClose: () => void;
}

export function ThemePickerSheet({
  open,
  theme,
  themes,
  onSelectTheme,
  onClose,
}: ThemePickerSheetProps) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Tampilan & Tema"
      subtitle="Pilih warna tampilan"
    >
      <div className="flex flex-col gap-2.5">
        {themes.map((item) => {
          const isActive = theme === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTheme(item.id);
                onClose();
              }}
              className="clay-press w-full rounded-[18px] p-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
              style={
                isActive
                  ? {
                      background: 'var(--primary-tint)',
                      border: '1.5px solid var(--primary)',
                      boxShadow: 'var(--clay-input-shadow)',
                    }
                  : {
                      background: 'var(--clay-card-bg)',
                      border: '1.5px solid var(--border-input)',
                      boxShadow: 'var(--clay-card-shadow)',
                    }
              }
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  aria-hidden="true"
                  data-theme={item.id}
                  className="w-11 h-11 rounded-[14px] shrink-0 overflow-hidden flex flex-col justify-between p-1.5"
                  style={{
                    background: 'var(--bg-app)',
                    border: '1.5px solid var(--border-input)',
                    boxShadow: 'var(--clay-avatar-shadow)',
                  }}
                >
                  <span
                    className="w-full h-4 rounded-[6px] block"
                    style={{ background: 'var(--brand-grad)' }}
                  />
                  <span className="flex items-center justify-between gap-1 px-0.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full block"
                      style={{ background: 'var(--debt)' }}
                    />
                    <span
                      className="w-2.5 h-2.5 rounded-full block"
                      style={{ background: 'var(--paid)' }}
                    />
                  </span>
                </span>
                <div className="min-w-0">
                  <div
                    className="text-sm font-extrabold tracking-tight"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {item.label}
                  </div>
                  <div
                    className="text-xs font-medium mt-0.5 truncate"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {item.description}
                  </div>
                </div>
              </div>

              <span
                aria-hidden="true"
                className="w-6 h-6 rounded-full inline-flex items-center justify-center shrink-0"
                style={
                  isActive
                    ? {
                        background: 'var(--brand-grad)',
                        color: 'var(--text-on-brand)',
                      }
                    : {
                        background: 'var(--bg-subtle)',
                        color: 'transparent',
                        border: '1px solid var(--border-input)',
                      }
                }
              >
                <Check className="w-3.5 h-3.5" />
              </span>
            </button>
          );
        })}
      </div>
    </BottomSheet>
  );
}
