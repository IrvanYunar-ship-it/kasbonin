import { ArrowUpRight, Check } from 'lucide-react';
import { AvatarSquircle, Badge, ClayCard, pickAvatarTone } from '../../components/ui';
import { formatRupiah } from '../../services/saldo';
import type { Pelanggan } from '../../types/domain';
import { formatShortDate } from './pelangganUtils';
import { useLongPress } from './useLongPress';

export interface PelangganRowProps {
  pelanggan: Pelanggan;
  latestNote?: string;
  selectionMode?: boolean;
  selected?: boolean;
  grouped?: boolean;
  hasDivider?: boolean;
  hideStatusLabel?: boolean;
  onSelect: (pelanggan: Pelanggan) => void;
  onLongPress?: (pelanggan: Pelanggan) => void;
}

export function PelangganRow({
  pelanggan,
  latestNote,
  selectionMode = false,
  selected = false,
  grouped = false,
  hasDivider = false,
  hideStatusLabel = false,
  onSelect,
  onLongPress,
}: PelangganRowProps) {
  const longPressHandlers = useLongPress({
    disabled: selectionMode || !onLongPress,
    onLongPress: () => onLongPress?.(pelanggan),
  });

  const subtitle = latestNote || pelanggan.catatan || 'Belum ada catatan transaksi';
  const isBelumLunas = pelanggan.status === 'belum_lunas';
  const hasTransactions = pelanggan.totalUtang > 0 || pelanggan.totalBayar > 0;

  const content = (
    <>
      {selectionMode ? (
        <span
          aria-hidden="true"
          className="w-6 h-6 rounded-[8px] inline-flex items-center justify-center shrink-0 transition"
          style={
            selected
              ? {
                  background: 'var(--brand-grad)',
                  color: 'var(--text-on-brand)',
                  border: '1.5px solid transparent',
                  boxShadow: 'var(--clay-btn-shadow)',
                }
              : {
                  background: 'var(--surface-white)',
                  color: 'transparent',
                  border: '1.5px solid var(--border-input)',
                  boxShadow: 'var(--clay-input-shadow)',
                }
          }
        >
          <Check className="w-3.5 h-3.5" />
        </span>
      ) : (
        <AvatarSquircle
          name={pelanggan.nama}
          tone={pickAvatarTone(pelanggan.idPelanggan)}
          size="sm"
        />
      )}

      <div className="min-w-0 flex-1">
        <div
          className="text-sm font-extrabold truncate"
          style={{ color: 'var(--text-primary)' }}
        >
          {pelanggan.nama}
        </div>
        <div
          className="text-xs truncate mt-0.5"
          style={{ color: 'var(--text-secondary)' }}
        >
          {subtitle}
        </div>
      </div>

      <div className="shrink-0 text-right flex flex-col items-end gap-0.5">
        {isBelumLunas ? (
          <div className="flex flex-col items-end">
            <span
              className="inline-flex items-center gap-0.5 text-sm font-extrabold tabular whitespace-nowrap"
              style={{ color: 'var(--debt)' }}
            >
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
              <span>{`+${formatRupiah(pelanggan.sisaUtang)}`}</span>
            </span>
            {!hideStatusLabel ? (
              <span
                className="text-[11px] font-bold tracking-tight"
                style={{ color: 'var(--debt)' }}
              >
                Belum Lunas
              </span>
            ) : null}
          </div>
        ) : hasTransactions ? (
          <Badge variant="lunas" />
        ) : (
          <Badge variant="neutral" label="Belum ada kasbon" />
        )}
        <span
          className="text-xs font-medium tabular"
          style={{ color: 'var(--text-muted)' }}
        >
          {formatShortDate(pelanggan.lastDate)}
        </span>
      </div>
    </>
  );

  const interactionProps = {
    role: 'button' as const,
    tabIndex: 0,
    'aria-pressed': selectionMode ? selected : undefined,
    onClick: (event: React.MouseEvent<HTMLDivElement>) => {
      if (longPressHandlers.consumeLongPressClick(event)) {
        return;
      }
      onSelect(pelanggan);
    },
    onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onSelect(pelanggan);
      }
    },
    onPointerDown: longPressHandlers.onPointerDown,
    onPointerMove: longPressHandlers.onPointerMove,
    onPointerUp: longPressHandlers.onPointerUp,
    onPointerCancel: longPressHandlers.onPointerCancel,
    onPointerLeave: longPressHandlers.onPointerLeave,
  };

  if (grouped) {
    return (
      <div
        {...interactionProps}
        className="clay-press w-full px-3.5 py-3 flex items-center gap-3 select-none cursor-pointer transition hover:bg-[var(--bg-subtle)]"
        style={{
          borderTop: hasDivider ? '1px solid var(--border-input)' : 'none',
          background: selectionMode && selected ? 'var(--primary-tint)' : 'transparent',
        }}
      >
        {content}
      </div>
    );
  }

  return (
    <ClayCard
      padding="sm"
      interactive
      {...interactionProps}
      className="flex items-center gap-3 select-none"
      style={
        selectionMode && selected
          ? {
              border: '1.5px solid var(--primary)',
              background: 'var(--primary-tint)',
            }
          : undefined
      }
    >
      {content}
    </ClayCard>
  );
}
