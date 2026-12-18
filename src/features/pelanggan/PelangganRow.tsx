import { memo } from 'react';
import { ArrowUpRight, CalendarClock, Check } from 'lucide-react';
import { AvatarSquircle, Badge, pickAvatarTone } from '../../components/ui';
import { formatRupiah, hitungStatusTenggatDenda } from '../../services/saldo';
import type { Pelanggan } from '../../types/domain';
import { formatShortDate, getPelangganDisplayStatus } from './pelangganUtils';
import { useLongPress } from './useLongPress';

export interface PelangganRowProps {
  pelanggan: Pelanggan;
  latestNote?: string;
  selectionMode?: boolean;
  selected?: boolean;
  hasDivider?: boolean;
  hideStatusLabel?: boolean;
  onSelect: (pelanggan: Pelanggan) => void;
  onLongPress?: (pelanggan: Pelanggan) => void;
}

export const PelangganRow = memo(function PelangganRow({
  pelanggan,
  latestNote,
  selectionMode = false,
  selected = false,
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
  const displayStatus = getPelangganDisplayStatus(pelanggan);
  const tenggat =
    displayStatus === 'belum_lunas' && pelanggan.jatuhTempo
      ? hitungStatusTenggatDenda(pelanggan)
      : null;

  const tenggatLabel =
    tenggat && tenggat.perluPengingat
      ? tenggat.status === 'lewat'
        ? `Lewat ${tenggat.hariTerlambat} hari${
            tenggat.dendaAktif > 0 ? ` · +Denda ${formatRupiah(tenggat.dendaAktif)}` : ''
          }`
        : tenggat.status === 'jatuh_tempo'
          ? 'Jatuh tempo hari ini'
          : `Tenggat ${tenggat.hariMenujuTenggat} hari lagi`
      : null;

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
          className="text-sm font-semibold truncate"
          style={{ color: 'var(--text-primary)' }}
        >
          {pelanggan.nama}
        </div>
        <div
          className="text-xs font-normal truncate mt-0.5"
          style={{ color: 'var(--text-secondary)' }}
        >
          {subtitle}
        </div>
        {tenggatLabel ? (
          <div
            className="inline-flex items-center gap-1 text-[11px] font-semibold truncate mt-0.5 max-w-full tabular"
            style={{
              color:
                tenggat?.status === 'lewat' || tenggat?.status === 'jatuh_tempo'
                  ? 'var(--debt)'
                  : 'var(--warning, var(--text-secondary))',
            }}
          >
            <CalendarClock className="w-3 h-3 shrink-0" />
            <span className="truncate">{tenggatLabel}</span>
          </div>
        ) : null}
      </div>

      <div className="shrink-0 text-right flex flex-col items-end gap-0.5">
        {displayStatus === 'belum_lunas' ? (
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
        ) : displayStatus === 'lunas' ? (
          <Badge variant="lunas" />
        ) : (
          <Badge variant="neutral" label="Belum ada kasbon" />
        )}
        <span
          className="text-xs font-normal tabular"
          style={{ color: 'var(--text-muted)' }}
        >
          {formatShortDate(pelanggan.lastDate)}
        </span>
      </div>
    </>
  );

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selectionMode ? selected : undefined}
      onClick={(event) => {
        if (longPressHandlers.consumeLongPressClick(event)) {
          return;
        }
        onSelect(pelanggan);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onSelect(pelanggan);
        }
      }}
      onPointerDown={longPressHandlers.onPointerDown}
      onPointerMove={longPressHandlers.onPointerMove}
      onPointerUp={longPressHandlers.onPointerUp}
      onPointerCancel={longPressHandlers.onPointerCancel}
      onPointerLeave={longPressHandlers.onPointerLeave}
      className="clay-press w-full px-3.5 py-3 flex items-center gap-3 select-none cursor-pointer transition hover:bg-[var(--bg-subtle)]"
      style={{
        borderTop: hasDivider ? '1px solid var(--border-input)' : 'none',
        background: selectionMode && selected ? 'var(--primary-tint)' : 'transparent',
      }}
    >
      {content}
    </div>
  );
});
