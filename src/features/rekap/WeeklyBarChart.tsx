import { useId } from 'react';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';
import {
  computeChartScaleMax,
  formatNominalRingkas,
  type RekapHarian,
} from '../../services/rekapMingguan';
import { formatRupiah } from '../../services/saldo';

export interface WeeklyBarChartProps {
  days: ReadonlyArray<RekapHarian>;
  maxNominal: number;
  selectedDayKey: string | null;
  filteredDayKey?: string | null;
  onSelectDay: (dateKey: string) => void;
}

const SVG_WIDTH = 320;
const SVG_HEIGHT = 156;
const PLOT_LEFT = 42;
const PLOT_RIGHT = 314;
const PLOT_TOP = 12;
const PLOT_BOTTOM = 144;
const PLOT_WIDTH = PLOT_RIGHT - PLOT_LEFT;
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;

function buildTopRoundedBarPath(
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): string {
  const r = Math.max(0, Math.min(radius, width / 2, height));
  const right = x + width;
  const bottom = y + height;
  return [
    `M ${x} ${bottom}`,
    `L ${x} ${y + r}`,
    `Q ${x} ${y} ${x + r} ${y}`,
    `L ${right - r} ${y}`,
    `Q ${right} ${y} ${right} ${y + r}`,
    `L ${right} ${bottom}`,
    'Z',
  ].join(' ');
}

export function WeeklyBarChart({
  days,
  maxNominal,
  selectedDayKey,
  filteredDayKey = null,
  onSelectDay,
}: WeeklyBarChartProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const debtGradId = `rekap-debt-${uid}`;
  const paidGradId = `rekap-paid-${uid}`;

  const scaleMax = computeChartScaleMax(maxNominal);
  const colCount = Math.max(1, days.length);
  const colWidth = PLOT_WIDTH / colCount;
  const barWidth = 10;
  const barGap = 4;

  const selectedDay =
    days.find((day) => day.dateKey === selectedDayKey) ?? days[0] ?? null;
  const isSelectedFiltered = Boolean(selectedDay && filteredDayKey === selectedDay.dateKey);

  const ticks = [1, 0.5, 0] as const;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2
          className="m-0 text-sm font-extrabold tracking-tight"
          style={{ color: 'var(--text-primary)' }}
        >
          Grafik 7 Hari
        </h2>

        <div className="flex items-center gap-3 text-xs font-bold">
          <span
            className="inline-flex items-center gap-1.5"
            style={{ color: 'var(--debt)' }}
          >
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-full inline-block"
              style={{ background: 'var(--debt-grad)' }}
            />
            <span>Kasbon</span>
          </span>

          <span
            className="inline-flex items-center gap-1.5"
            style={{ color: 'var(--paid)' }}
          >
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-full inline-block"
              style={{ background: 'var(--paid-grad)' }}
            />
            <span>Bayar</span>
          </span>
        </div>
      </div>

      <div className="w-full">
        <svg
          viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
          role="img"
          aria-label="Grafik batang perbandingan kasbon baru dan uang masuk selama 7 hari"
          className="w-full h-auto overflow-visible select-none"
        >
          <defs>
            <linearGradient id={debtGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--debt)" stopOpacity="0.72" />
              <stop offset="100%" stopColor="var(--debt)" stopOpacity="1" />
            </linearGradient>
            <linearGradient id={paidGradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--paid)" stopOpacity="0.72" />
              <stop offset="100%" stopColor="var(--paid)" stopOpacity="1" />
            </linearGradient>
          </defs>

          {days.map((day, index) => {
            const colX = PLOT_LEFT + colWidth * index;
            const isSelected = selectedDay?.dateKey === day.dateKey;
            return (
              <rect
                key={`bg-${day.dateKey}`}
                x={colX + 2}
                y={PLOT_TOP - 4}
                width={Math.max(12, colWidth - 4)}
                height={PLOT_HEIGHT + 4}
                rx="8"
                fill={isSelected ? 'var(--primary-tint)' : 'transparent'}
                onClick={() => onSelectDay(day.dateKey)}
                className="cursor-pointer"
              />
            );
          })}

          {ticks.map((ratio) => {
            const y = PLOT_TOP + (1 - ratio) * PLOT_HEIGHT;
            return (
              <g key={ratio}>
                <line
                  x1={PLOT_LEFT}
                  y1={y}
                  x2={PLOT_RIGHT}
                  y2={y}
                  stroke="var(--border-input)"
                  strokeWidth={ratio === 0 ? 1.2 : 1}
                  strokeDasharray={ratio === 0 ? undefined : '3 3'}
                />
                <text
                  x={PLOT_LEFT - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="var(--text-muted)"
                  fontSize="9.5"
                  fontWeight="600"
                  className="tabular"
                >
                  {formatNominalRingkas(scaleMax * ratio)}
                </text>
              </g>
            );
          })}

          {days.map((day, index) => {
            const colX = PLOT_LEFT + colWidth * index;
            const centerX = colX + colWidth / 2;

            const utangHeight =
              scaleMax > 0 && day.totalUtang > 0
                ? Math.max(4, (day.totalUtang / scaleMax) * PLOT_HEIGHT)
                : 0;
            const bayarHeight =
              scaleMax > 0 && day.totalBayar > 0
                ? Math.max(4, (day.totalBayar / scaleMax) * PLOT_HEIGHT)
                : 0;

            const hasUtang = utangHeight > 0;
            const hasBayar = bayarHeight > 0;
            const utangX =
              hasUtang && hasBayar
                ? centerX - barWidth - barGap / 2
                : centerX - barWidth / 2;
            const bayarX =
              hasUtang && hasBayar ? centerX + barGap / 2 : centerX - barWidth / 2;

            return (
              <g
                key={day.dateKey}
                onClick={() => onSelectDay(day.dateKey)}
                className="cursor-pointer"
              >
                {hasUtang ? (
                  <path
                    d={buildTopRoundedBarPath(
                      utangX,
                      PLOT_BOTTOM - utangHeight,
                      barWidth,
                      utangHeight,
                      4,
                    )}
                    fill={`url(#${debtGradId})`}
                  />
                ) : null}

                {hasBayar ? (
                  <path
                    d={buildTopRoundedBarPath(
                      bayarX,
                      PLOT_BOTTOM - bayarHeight,
                      barWidth,
                      bayarHeight,
                      4,
                    )}
                    fill={`url(#${paidGradId})`}
                  />
                ) : null}
              </g>
            );
          })}
        </svg>

        <div
          className="grid grid-cols-7 gap-0 mt-1"
          style={{
            paddingLeft: `${(PLOT_LEFT / SVG_WIDTH) * 100}%`,
            paddingRight: `${((SVG_WIDTH - PLOT_RIGHT) / SVG_WIDTH) * 100}%`,
          }}
        >
          {days.map((day) => {
            const isSelected = selectedDay?.dateKey === day.dateKey;
            return (
              <button
                key={day.dateKey}
                type="button"
                aria-pressed={isSelected}
                aria-label={`${day.labelHariLengkap} ${day.labelTanggal}`}
                onClick={() => onSelectDay(day.dateKey)}
                className="clay-press mx-0.5 rounded-[10px] min-h-[42px] py-1.5 flex flex-col items-center justify-center gap-0.5 text-xs cursor-pointer transition"
                style={{
                  background: isSelected ? 'var(--primary-tint)' : 'transparent',
                  color: isSelected
                    ? 'var(--primary)'
                    : day.isToday
                      ? 'var(--text-primary)'
                      : 'var(--text-secondary)',
                  fontWeight: isSelected || day.isToday ? 800 : 600,
                }}
              >
                <span>{day.labelHari}</span>
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full"
                  style={{
                    background: day.isToday
                      ? 'var(--primary)'
                      : day.jumlahTransaksi > 0
                        ? 'var(--border-input)'
                        : 'transparent',
                  }}
                />
              </button>
            );
          })}
        </div>
      </div>

      {selectedDay ? (
        <div
          className="rounded-[14px] px-3 py-2.5 flex flex-col gap-2"
          style={{
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border-input)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="text-xs font-extrabold tabular truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                {`${selectedDay.labelHariLengkap}, ${selectedDay.labelTanggal}`}
                {selectedDay.isToday ? ' (Hari ini)' : ''}
              </span>
              {isSelectedFiltered ? (
                <span
                  className="inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0"
                  style={{
                    background: 'var(--primary-tint)',
                    color: 'var(--primary)',
                    border: '1px solid var(--border-input)',
                  }}
                >
                  Filter aktif
                </span>
              ) : null}
            </div>
            <span
              className="text-xs font-semibold tabular shrink-0"
              style={{ color: 'var(--text-secondary)' }}
            >
              {selectedDay.jumlahTransaksi > 0
                ? `${selectedDay.jumlahTransaksi} transaksi`
                : 'Kosong'}
            </span>
          </div>

          {selectedDay.jumlahTransaksi > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold tabular"
                style={
                  selectedDay.totalUtang > 0
                    ? {
                        background: 'var(--debt-tint)',
                        color: 'var(--debt)',
                        border: '1px solid var(--debt-border)',
                      }
                    : {
                        background: 'var(--surface-white)',
                        color: 'var(--text-muted)',
                        border: '1px solid var(--border-input)',
                      }
                }
              >
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {selectedDay.totalUtang > 0
                    ? `Kasbon +${formatRupiah(selectedDay.totalUtang)}`
                    : 'Kasbon Rp 0'}
                </span>
              </span>

              <span
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold tabular"
                style={
                  selectedDay.totalBayar > 0
                    ? {
                        background: 'var(--paid-tint)',
                        color: 'var(--paid)',
                        border: '1px solid var(--paid-border)',
                      }
                    : {
                        background: 'var(--surface-white)',
                        color: 'var(--text-muted)',
                        border: '1px solid var(--border-input)',
                      }
                }
              >
                <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {selectedDay.totalBayar > 0
                    ? `Masuk ${formatRupiah(selectedDay.totalBayar)}`
                    : 'Masuk Rp 0'}
                </span>
              </span>
            </div>
          ) : (
            <p className="m-0 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
              Tidak ada catatan transaksi pada hari ini
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
