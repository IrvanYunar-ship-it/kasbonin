import { ClayInput, QuickChip } from '../../components/ui';
import type { DendaSkema } from '../../types/domain';

export interface TenggatDendaFieldsProps {
  jatuhTempo: string;
  onChangeJatuhTempo: (val: string) => void;
  dendaNominal: number;
  onChangeDendaNominal: (val: number) => void;
  dendaSkema: DendaSkema;
  onChangeDendaSkema: (val: DendaSkema) => void;
  dendaKeterangan: string;
  onChangeDendaKeterangan: (val: string) => void;
  baseDateInput?: string;
  disabled?: boolean;
}

const TENGGAT_PRESETS = [
  { label: '7 Hari', days: 7 },
  { label: '14 Hari', days: 14 },
  { label: '1 Bulan', days: 30 },
] as const;

const DENDA_SKEMA_OPTIONS: ReadonlyArray<{ value: DendaSkema; label: string }> = [
  { value: 'sekali', label: 'Sekali' },
  { value: 'harian', label: 'Per Hari' },
  { value: 'bulanan', label: 'Per Bulan' },
];

export function addDaysToDateInput(baseDateInput: string | undefined, days: number): string {
  let base = new Date();
  if (baseDateInput && /^\d{4}-\d{2}-\d{2}$/.test(baseDateInput)) {
    const [y, m, d] = baseDateInput.split('-').map((n) => Number.parseInt(n, 10));
    base = new Date(y, m - 1, d, 12, 0, 0, 0);
  } else {
    base = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 12, 0, 0, 0);
  }
  base.setDate(base.getDate() + days);
  const year = base.getFullYear();
  const month = String(base.getMonth() + 1).padStart(2, '0');
  const day = String(base.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Kumpulan input tenggat jatuh tempo dan denda keterlambatan yang dipakai ulang
 * pada CatatKasbonScreen dan modal Atur Tenggat di DetailPelangganScreen.
 */
export function TenggatDendaFields({
  jatuhTempo,
  onChangeJatuhTempo,
  dendaNominal,
  onChangeDendaNominal,
  dendaSkema,
  onChangeDendaSkema,
  dendaKeterangan,
  onChangeDendaKeterangan,
  baseDateInput,
  disabled = false,
}: TenggatDendaFieldsProps) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-1.5">
          {TENGGAT_PRESETS.map((preset) => {
            const targetDate = addDaysToDateInput(baseDateInput, preset.days);
            const active = jatuhTempo === targetDate;
            return (
              <QuickChip
                key={preset.label}
                variant="neutral"
                active={active}
                disabled={disabled}
                onClick={() => onChangeJatuhTempo(targetDate)}
              >
                {preset.label}
              </QuickChip>
            );
          })}
          {jatuhTempo ? (
            <QuickChip
              variant="neutral"
              disabled={disabled}
              onClick={() => onChangeJatuhTempo('')}
            >
              Hapus
            </QuickChip>
          ) : null}
        </div>

        <ClayInput
          type="date"
          label="Tanggal Jatuh Tempo"
          value={jatuhTempo}
          onChange={(event) => onChangeJatuhTempo(event.target.value)}
          disabled={disabled}
        />
      </div>

      <ClayInput
        isCurrency
        label="Denda Keterlambatan (Rp, Opsional)"
        placeholder="0"
        value={dendaNominal}
        onNominalChange={onChangeDendaNominal}
        disabled={disabled}
      />

      {dendaNominal > 0 ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
              Skema Denda
            </span>
            <div className="grid grid-cols-3 gap-2">
              {DENDA_SKEMA_OPTIONS.map((opt) => (
                <QuickChip
                  key={opt.value}
                  variant="neutral"
                  active={dendaSkema === opt.value}
                  disabled={disabled}
                  className="w-full"
                  onClick={() => onChangeDendaSkema(opt.value)}
                >
                  {opt.label}
                </QuickChip>
              ))}
            </div>
          </div>

          <ClayInput
            label="Keterangan Denda (Opsional)"
            placeholder="Misal: Denda beras"
            value={dendaKeterangan}
            onChange={(event) => onChangeDendaKeterangan(event.target.value)}
            disabled={disabled}
          />
        </div>
      ) : null}
    </div>
  );
}
