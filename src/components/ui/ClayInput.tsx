import { useId, useState, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { AlertCircle, Calendar, Eye, EyeOff, X } from 'lucide-react';
import { parseRupiah } from '../../services/saldo';

interface BaseClayInputProps {
  label?: string;
  helperText?: string;
  error?: string;
  leftIcon?: ReactNode;
  rightSlot?: ReactNode;
  containerClassName?: string;
}

export interface ClaySingleInputProps
  extends BaseClayInputProps,
    Omit<InputHTMLAttributes<HTMLInputElement>, 'size'> {
  multiline?: false;
  rows?: never;
  isCurrency?: boolean;
  currencySize?: 'md' | 'lg';
  onNominalChange?: (nominal: number) => void;
}

export interface ClayTextareaProps
  extends BaseClayInputProps,
    TextareaHTMLAttributes<HTMLTextAreaElement> {
  multiline: true;
  rows?: number;
  isCurrency?: never;
  onNominalChange?: never;
}

export type ClayInputProps = ClaySingleInputProps | ClayTextareaProps;

function formatRibuan(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '';
  return new Intl.NumberFormat('id-ID').format(Math.round(value));
}

export function ClayInput(props: ClayInputProps) {
  const generatedId = useId();
  const [showPassword, setShowPassword] = useState(false);

  if (props.multiline) {
    const {
      label,
      helperText,
      error,
      leftIcon,
      rightSlot,
      containerClassName = '',
      className = '',
      id,
      name,
      rows = 3,
      multiline: _multiline,
      ...textareaProps
    } = props;

    const inputId = id ?? generatedId;

    return (
      <div className={`flex flex-col gap-1.5 ${containerClassName}`.trim()}>
        {label ? (
          <label
            htmlFor={inputId}
            className="text-xs font-semibold tracking-tight"
            style={{ color: 'var(--text-secondary)' }}
          >
            {label}
          </label>
        ) : null}

        <div className="relative flex items-start">
          {leftIcon ? (
            <span
              className="absolute left-3.5 top-3.5 pointer-events-none"
              style={{ color: 'var(--text-muted)' }}
            >
              {leftIcon}
            </span>
          ) : null}

          <textarea
            id={inputId}
            name={name ?? inputId}
            rows={rows}
            aria-invalid={Boolean(error)}
            className={`clay-input w-full py-3 px-3.5 text-sm font-medium leading-relaxed resize-none ${
              leftIcon ? 'pl-10' : ''
            } ${rightSlot ? 'pr-11' : ''} ${error ? 'clay-input-error' : ''} ${className}`.trim()}
            {...textareaProps}
          />

          {rightSlot ? <span className="absolute right-3 top-3">{rightSlot}</span> : null}
        </div>

        {error ? (
          <p className="m-0 flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--debt)' }}>
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{error}</span>
          </p>
        ) : helperText ? (
          <p className="m-0 text-xs tabular" style={{ color: 'var(--text-muted)' }}>
            {helperText}
          </p>
        ) : null}
      </div>
    );
  }

  const {
    label,
    helperText,
    error,
    leftIcon,
    rightSlot,
    containerClassName = '',
    className = '',
    id,
    name,
    type = 'text',
    isCurrency = false,
    currencySize = 'md',
    onNominalChange,
    onChange,
    value,
    multiline: _multiline,
    ...inputProps
  } = props;

  const isLargeCurrency = isCurrency && currencySize === 'lg';

  const inputId = id ?? generatedId;
  const isPassword = type === 'password';
  const isDate = type === 'date';
  const resolvedType = isPassword ? (showPassword ? 'text' : 'password') : isCurrency ? 'text' : type;

  const displayValue = (() => {
    if (!isCurrency) return value;
    if (typeof value === 'number') return formatRibuan(value);
    if (typeof value === 'string') {
      const parsed = parseRupiah(value);
      return parsed > 0 ? formatRibuan(parsed) : '';
    }
    return value;
  })();

  const handleInputChange: InputHTMLAttributes<HTMLInputElement>['onChange'] = (event) => {
    if (isCurrency) {
      const numeric = parseRupiah(event.target.value);
      onNominalChange?.(numeric);
    }
    onChange?.(event);
  };

  const hasCurrencyValue =
    isCurrency && typeof displayValue === 'string' && displayValue.length > 0;
  const showCurrencyClear =
    hasCurrencyValue && Boolean(onNominalChange) && !inputProps.disabled && !rightSlot;
  const effectiveRightSlot = showCurrencyClear ? (
    <button
      type="button"
      onClick={() => onNominalChange?.(0)}
      aria-label="Hapus nominal"
      className="w-10 h-10 rounded-xl border-0 bg-transparent cursor-pointer inline-flex items-center justify-center"
      style={{ color: 'var(--text-muted)' }}
    >
      <X className="w-4 h-4" />
    </button>
  ) : (
    rightSlot
  );

  return (
    <div className={`flex flex-col gap-1.5 ${containerClassName}`.trim()}>
      {label ? (
        <label
          htmlFor={inputId}
          className="text-xs font-semibold tracking-tight"
          style={{ color: 'var(--text-secondary)' }}
        >
          {label}
        </label>
      ) : null}

      <div className="relative flex items-center">
        {isCurrency ? (
          <span
            className={`absolute left-3.5 select-none pointer-events-none ${
              isLargeCurrency ? 'text-sm font-bold' : 'text-sm font-semibold'
            }`}
            style={{ color: isLargeCurrency ? 'var(--text-muted)' : 'var(--text-secondary)' }}
          >
            Rp
          </span>
        ) : leftIcon ? (
          <span
            className="absolute left-3.5 pointer-events-none flex items-center"
            style={{ color: 'var(--text-muted)' }}
          >
            {leftIcon}
          </span>
        ) : null}

        <input
          id={inputId}
          name={name ?? inputId}
          type={resolvedType}
          inputMode={isCurrency ? 'numeric' : inputProps.inputMode}
          value={displayValue}
          onChange={handleInputChange}
          aria-invalid={Boolean(error)}
          maxLength={isCurrency ? (inputProps.maxLength ?? 18) : inputProps.maxLength}
          className={`clay-input w-full px-3.5 ${
            isLargeCurrency
              ? 'min-h-[56px] text-[22px] font-semibold tracking-tight'
              : isCurrency
                ? 'text-[15px] sm:text-sm font-bold'
                : 'text-sm font-semibold'
          } ${isCurrency || isDate ? 'tabular' : ''} ${
            isLargeCurrency ? 'pl-11' : isCurrency || leftIcon ? 'pl-10' : ''
          } ${isPassword || isDate || effectiveRightSlot ? 'pr-12' : ''} ${
            error ? 'clay-input-error' : ''
          } ${className}`.trim()}
          {...inputProps}
        />

        {isPassword ? (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
            className="absolute right-1.5 w-10 h-10 rounded-xl cursor-pointer flex items-center justify-center"
            style={{ color: 'var(--text-secondary)' }}
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        ) : isDate ? (
          <span
            className="absolute right-3.5 pointer-events-none flex items-center"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Calendar className="w-4 h-4" />
          </span>
        ) : effectiveRightSlot ? (
          <span className="absolute right-1.5 flex items-center">{effectiveRightSlot}</span>
        ) : null}
      </div>

      {error ? (
        <p className="m-0 flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--debt)' }}>
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : helperText ? (
        <p className="m-0 text-xs tabular" style={{ color: 'var(--text-muted)' }}>
          {helperText}
        </p>
      ) : null}
    </div>
  );
}
