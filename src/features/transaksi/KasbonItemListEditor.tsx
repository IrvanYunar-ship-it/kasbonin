import { useRef } from 'react';
import { AlertCircle, Minus, Plus, X } from 'lucide-react';
import { ClayButton, ClayInput } from '../../components/ui';
import { triggerHaptic } from '../../hooks';
import { formatRupiah } from '../../services/saldo';
import {
  createEmptyKasbonItemDraft,
  hitungRingkasanQty,
  hitungSubtotalItem,
  hitungTotalItems,
  type KasbonItemDraft,
  type KasbonItemErrorField,
  type KasbonItemsFormErrors,
} from './transaksiUtils';

export interface KasbonItemListEditorProps {
  items: KasbonItemDraft[];
  onChange: (nextItems: KasbonItemDraft[]) => void;
  errors?: KasbonItemsFormErrors;
  onClearItemError?: (itemId: string, field: KasbonItemErrorField) => void;
  onClearGlobalError?: () => void;
  disabled?: boolean;
  autoFocusFirst?: boolean;
}

export function KasbonItemListEditor({
  items,
  onChange,
  errors,
  onClearItemError,
  onClearGlobalError,
  disabled = false,
  autoFocusFirst = false,
}: KasbonItemListEditorProps) {
  const listRef = useRef<HTMLDivElement | null>(null);

  const totalNominal = hitungTotalItems(items);
  const { jenisBarang, totalQty } = hitungRingkasanQty(items);

  const countPillText =
    totalQty > jenisBarang
      ? `${jenisBarang} barang · ${totalQty} pcs`
      : `${jenisBarang} barang`;

  const updateItem = (id: string, patch: Partial<KasbonItemDraft>) => {
    onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
    onClearGlobalError?.();
  };

  const handleRemoveOrReset = (id: string) => {
    triggerHaptic(8);
    if (items.length <= 1) {
      onChange([createEmptyKasbonItemDraft(id)]);
      onClearGlobalError?.();
      return;
    }
    onChange(items.filter((item) => item.id !== id));
    onClearGlobalError?.();
  };

  const handleAddItem = () => {
    if (disabled || items.length >= 100) return;
    triggerHaptic(8);
    const nextDraft = createEmptyKasbonItemDraft();
    onChange([...items, nextDraft]);
    onClearGlobalError?.();

    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        const target = listRef.current?.querySelector<HTMLInputElement>(
          `input[data-item-name-id="${nextDraft.id}"]`,
        );
        target?.focus();
      });
    }
  };

  const handleStepQty = (item: KasbonItemDraft, delta: number) => {
    if (disabled) return;
    const nextQty = Math.min(9999, Math.max(1, item.qty + delta));
    if (nextQty !== item.qty) {
      triggerHaptic(8);
      updateItem(item.id, { qty: nextQty });
      onClearItemError?.(item.id, 'qty');
    }
  };

  return (
    <div ref={listRef} className="flex flex-col gap-3">
      <div
        className="rounded-[18px] px-3.5 py-3 flex items-center justify-between gap-2"
        style={{
          background: 'var(--debt-tint)',
          border: '1px solid var(--debt-border)',
        }}
      >
        <div className="min-w-0">
          <div className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
            Total Kasbon
          </div>
          <div
            className="text-lg font-extrabold tabular mt-0.5 truncate"
            style={{ color: totalNominal > 0 ? 'var(--debt)' : 'var(--text-muted)' }}
          >
            {formatRupiah(totalNominal)}
          </div>
        </div>

        <span
          className="shrink-0 rounded-full px-2.5 py-1 text-xs font-bold tabular"
          style={{
            background: 'var(--surface-white)',
            color: 'var(--text-secondary)',
            border: '1px solid var(--debt-border)',
          }}
        >
          {countPillText}
        </span>
      </div>

      <div className="flex flex-col gap-3.5">
        {items.map((item, index) => {
          const rowError = errors?.itemErrors?.[item.id];
          const subtotal = hitungSubtotalItem(item);
          const hasAnyContent = item.nama.trim().length > 0 || item.harga > 0 || item.qty !== 1;
          const namaId = `kasbon-item-nama-${item.id}`;
          const hargaId = `kasbon-item-harga-${item.id}`;
          const qtyId = `kasbon-item-qty-${item.id}`;

          return (
            <div
              key={item.id}
              className={`flex flex-col gap-2.5 ${index > 0 ? 'pt-3.5' : ''}`.trim()}
              style={
                index > 0
                  ? { borderTop: '1px solid var(--border-input)' }
                  : undefined
              }
            >
              <div className="flex items-center justify-between gap-2 min-h-[40px]">
                <span className="text-xs font-extrabold" style={{ color: 'var(--text-secondary)' }}>
                  {`Barang ${index + 1}`}
                </span>

                {items.length > 1 || hasAnyContent ? (
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleRemoveOrReset(item.id)}
                    aria-label={items.length > 1 ? `Hapus barang ${index + 1}` : `Kosongkan barang ${index + 1}`}
                    className="clay-press w-10 h-10 rounded-[12px] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                    style={{
                      background: 'var(--bg-subtle)',
                      color: 'var(--text-secondary)',
                      border: '1px solid var(--border-input)',
                    }}
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : null}
              </div>

              <ClayInput
                id={namaId}
                name={`itemNama-${index}`}
                aria-label={`Nama barang ${index + 1}`}
                placeholder="Nama barang"
                autoFocus={autoFocusFirst && index === 0}
                data-item-name-id={item.id}
                maxLength={120}
                value={item.nama}
                onChange={(event) => {
                  updateItem(item.id, { nama: event.target.value });
                  if (rowError?.nama) {
                    onClearItemError?.(item.id, 'nama');
                  }
                }}
                error={rowError?.nama}
                disabled={disabled}
              />

              <ClayInput
                id={hargaId}
                name={`itemHarga-${index}`}
                isCurrency
                label="Harga Satuan"
                placeholder="0"
                value={item.harga}
                onNominalChange={(val) => {
                  updateItem(item.id, { harga: val });
                  if (rowError?.harga) {
                    onClearItemError?.(item.id, 'harga');
                  }
                }}
                error={rowError?.harga}
                disabled={disabled}
              />

              <div className="flex items-end justify-between gap-3 flex-wrap">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor={qtyId}
                    className="text-xs font-bold tracking-tight"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Jumlah
                  </label>

                  <div
                    className="min-h-[44px] rounded-[14px] px-1 inline-flex items-center gap-0.5"
                    style={{
                      background: 'var(--surface-white)',
                      border: rowError?.qty
                        ? '1.5px solid var(--debt)'
                        : '1.5px solid var(--border-input)',
                      boxShadow: 'var(--clay-input-shadow)',
                    }}
                  >
                    <button
                      type="button"
                      disabled={disabled || item.qty <= 1}
                      onClick={() => handleStepQty(item, -1)}
                      aria-label={`Kurangi jumlah barang ${index + 1}`}
                      className="clay-press w-10 h-10 rounded-[10px] border-0 bg-transparent inline-flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>

                    <input
                      id={qtyId}
                      name={`itemQty-${index}`}
                      type="text"
                      inputMode="numeric"
                      aria-label={`Jumlah barang ${index + 1}`}
                      value={item.qty === 0 ? '' : String(item.qty)}
                      disabled={disabled}
                      onChange={(event) => {
                        const digits = event.target.value.replace(/\D/g, '');
                        if (!digits) {
                          updateItem(item.id, { qty: 0 });
                          return;
                        }
                        const parsed = Math.min(9999, Number.parseInt(digits, 10));
                        updateItem(item.id, { qty: parsed });
                        if (rowError?.qty) {
                          onClearItemError?.(item.id, 'qty');
                        }
                      }}
                      onBlur={() => {
                        if (!Number.isInteger(item.qty) || item.qty < 1) {
                          updateItem(item.id, { qty: 1 });
                          onClearItemError?.(item.id, 'qty');
                        }
                      }}
                      className="w-10 text-center text-sm font-extrabold tabular border-0 bg-transparent focus:outline-none"
                      style={{ color: 'var(--text-primary)' }}
                    />

                    <button
                      type="button"
                      disabled={disabled || item.qty >= 9999}
                      onClick={() => handleStepQty(item, 1)}
                      aria-label={`Tambah jumlah barang ${index + 1}`}
                      className="clay-press w-10 h-10 rounded-[10px] border-0 bg-transparent inline-flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {rowError?.qty ? (
                    <p
                      className="m-0 flex items-center gap-1 text-xs font-semibold"
                      style={{ color: 'var(--debt)' }}
                    >
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{rowError.qty}</span>
                    </p>
                  ) : null}
                </div>

                <div className="text-right min-w-0">
                  <div className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                    Subtotal
                  </div>
                  <div
                    className="text-sm font-extrabold tabular"
                    style={{ color: subtotal > 0 ? 'var(--debt)' : 'var(--text-muted)' }}
                  >
                    {formatRupiah(subtotal)}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {errors?.items ? (
        <p
          className="m-0 flex items-center gap-1.5 text-xs font-semibold"
          style={{ color: 'var(--debt)' }}
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{errors.items}</span>
        </p>
      ) : null}

      <ClayButton
        type="button"
        variant="secondary"
        size="md"
        fullWidth
        disabled={disabled || items.length >= 100}
        leftIcon={<Plus className="w-4 h-4" />}
        onClick={handleAddItem}
      >
        Tambah Barang Lain
      </ClayButton>
    </div>
  );
}
