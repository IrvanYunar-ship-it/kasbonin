import { useId, useMemo, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, ReceiptText } from 'lucide-react';
import { AppShell, FixedBottomBar, TopBar } from '../../components/layout';
import {
  AvatarSquircle,
  Badge,
  ClayButton,
  ClayCard,
  ClayInput,
  ConfirmDialog,
  EmptyState,
  IconButton,
  pickAvatarTone,
  QuickChip,
} from '../../components/ui';
import { localDb } from '../../db/localDb';
import { triggerHaptic, useToast } from '../../hooks';
import { catatKasbonPelangganBaru, catatTransaksi } from '../../services/kasbonService';
import { formatRupiah } from '../../services/saldo';
import { KasbonItemListEditor } from './KasbonItemListEditor';
import {
  addQuickNominal,
  buildCatatanBarangFromItems,
  createEmptyKasbonItemDraft,
  dateInputToStoredTanggal,
  formatTanggalInputHelper,
  getTodayDateInputValue,
  hitungTotalItems,
  isKasbonItemsDirty,
  isTransaksiFormDirty,
  KASBON_QUICK_CHIPS,
  validateKasbonForm,
  validateKasbonItemsForm,
  type KasbonFormErrors,
  type KasbonInputMode,
  type KasbonItemDraft,
  type KasbonItemsFormErrors,
} from './transaksiUtils';

export interface DraftPelangganBaru {
  nama: string;
  catatan?: string;
}

export interface CatatKasbonScreenProps {
  idWarung: string;
  idPelanggan?: string;
  draftPelanggan?: DraftPelangganBaru;
  onBack: () => void;
  onSuccess: (idPelanggan: string) => void;
}

export function CatatKasbonScreen({
  idWarung,
  idPelanggan,
  draftPelanggan,
  onBack,
  onSuccess,
}: CatatKasbonScreenProps) {
  const formId = useId();
  const { showToast } = useToast();
  const initialTanggal = useMemo(() => getTodayDateInputValue(), []);
  const isDraftMode = Boolean(draftPelanggan && !idPelanggan);

  const pelanggan = useLiveQuery(
    async () => {
      if (!idPelanggan) return null;
      return (await localDb.pelanggan.get(idPelanggan)) ?? null;
    },
    [idPelanggan],
    idPelanggan ? undefined : null,
  );

  const [mode, setMode] = useState<KasbonInputMode>('items');
  const [items, setItems] = useState<KasbonItemDraft[]>(() => [createEmptyKasbonItemDraft()]);
  const [itemsErrors, setItemsErrors] = useState<KasbonItemsFormErrors>({});

  const [nominal, setNominal] = useState(0);
  const [catatanBarang, setCatatanBarang] = useState('');
  const [tanggal, setTanggal] = useState(initialTanggal);
  const [errors, setErrors] = useState<KasbonFormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const itemsTotal = useMemo(() => hitungTotalItems(items), [items]);
  const activeTotal = mode === 'items' ? itemsTotal : nominal;

  const isDirty =
    isKasbonItemsDirty({ items, tanggal, initialTanggal }) ||
    isTransaksiFormDirty({
      nominal,
      catatan: catatanBarang,
      tanggal,
      initialTanggal,
    });

  const handleClearItemError = (itemId: string, field: 'nama' | 'qty' | 'harga') => {
    setItemsErrors((prev) => {
      const existingRow = prev.itemErrors?.[itemId];
      if (!existingRow?.[field]) return prev;
      const nextRow = { ...existingRow, [field]: undefined };
      const hasRowErrors = Boolean(nextRow.nama || nextRow.qty || nextRow.harga);
      const nextItemErrors = { ...(prev.itemErrors ?? {}) };
      if (hasRowErrors) {
        nextItemErrors[itemId] = nextRow;
      } else {
        delete nextItemErrors[itemId];
      }
      return {
        ...prev,
        itemErrors: Object.keys(nextItemErrors).length > 0 ? nextItemErrors : undefined,
      };
    });
  };

  const handleBack = () => {
    if (isSubmitting) return;
    if (isDirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    onBack();
  };

  const handleQuickAdd = (delta: number) => {
    triggerHaptic(8);
    setNominal((prev) => addQuickNominal(prev, delta));
    if (errors.nominal) {
      setErrors((prev) => ({ ...prev, nominal: undefined }));
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting || (!isDraftMode && !pelanggan)) return;

    if (mode === 'items') {
      const validation = validateKasbonItemsForm({ items, tanggal });
      if (Object.keys(validation.errors).length > 0) {
        setItemsErrors(validation.errors);
        return;
      }

      setItemsErrors({});
      setErrors({});
      setIsSubmitting(true);

      try {
        let targetPelangganId = idPelanggan ?? '';
        if (isDraftMode && draftPelanggan) {
          const created = await catatKasbonPelangganBaru({
            idWarung,
            namaPelanggan: draftPelanggan.nama,
            catatanPelanggan: draftPelanggan.catatan,
            nominal: validation.totalNominal,
            catatanBarang: buildCatatanBarangFromItems(validation.validItems),
            items: validation.validItems,
            tanggal: dateInputToStoredTanggal(tanggal),
          });
          targetPelangganId = created.pelanggan.idPelanggan;
        } else if (idPelanggan) {
          await catatTransaksi({
            idWarung,
            idPelanggan,
            tipe: 'utang',
            nominal: validation.totalNominal,
            catatanBarang: buildCatatanBarangFromItems(validation.validItems),
            items: validation.validItems,
            tanggal: dateInputToStoredTanggal(tanggal),
          });
        }

        triggerHaptic(15);
        showToast({
          message: `Kasbon ${formatRupiah(validation.totalNominal)} berhasil dicatat`,
          tone: 'success',
        });
        onSuccess(targetPelangganId);
      } catch (error) {
        showToast({
          message: error instanceof Error ? error.message : 'Gagal mencatat kasbon.',
          tone: 'danger',
        });
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    const validationErrors = validateKasbonForm({
      nominal,
      catatanBarang,
      tanggal,
    });
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      return;
    }

    setItemsErrors({});
    setErrors({});
    setIsSubmitting(true);

    try {
      let targetPelangganId = idPelanggan ?? '';
      if (isDraftMode && draftPelanggan) {
        const created = await catatKasbonPelangganBaru({
          idWarung,
          namaPelanggan: draftPelanggan.nama,
          catatanPelanggan: draftPelanggan.catatan,
          nominal,
          catatanBarang: catatanBarang.trim(),
          tanggal: dateInputToStoredTanggal(tanggal),
        });
        targetPelangganId = created.pelanggan.idPelanggan;
      } else if (idPelanggan) {
        await catatTransaksi({
          idWarung,
          idPelanggan,
          tipe: 'utang',
          nominal,
          catatanBarang: catatanBarang.trim(),
          tanggal: dateInputToStoredTanggal(tanggal),
        });
      }

      triggerHaptic(15);
      showToast({
        message: `Kasbon ${formatRupiah(nominal)} berhasil dicatat`,
        tone: 'success',
      });
      onSuccess(targetPelangganId);
    } catch (error) {
      showToast({
        message: error instanceof Error ? error.message : 'Gagal mencatat kasbon.',
        tone: 'danger',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isDraftMode && pelanggan === undefined) {
    return (
      <AppShell
        topBar={
          <TopBar
            title="Catat Kasbon"
            leftAction={
              <IconButton aria-label="Kembali" onClick={onBack}>
                <ArrowLeft className="w-4 h-4" />
              </IconButton>
            }
          />
        }
        contentClassName="gap-4 pt-4"
      >
        <div className="clay-skeleton h-16 rounded-[22px]" />
        <div className="clay-skeleton h-52 rounded-[22px]" />
      </AppShell>
    );
  }

  if (!isDraftMode && pelanggan === null) {
    return (
      <AppShell
        topBar={
          <TopBar
            title="Catat Kasbon"
            leftAction={
              <IconButton aria-label="Kembali" onClick={onBack}>
                <ArrowLeft className="w-4 h-4" />
              </IconButton>
            }
          />
        }
      >
        <EmptyState
          icon={<ReceiptText className="w-6 h-6" />}
          title="Pelanggan tidak ditemukan"
          description="Data pelanggan ini mungkin sudah dihapus."
          actionLabel="Kembali"
          onAction={onBack}
        />
      </AppShell>
    );
  }

  const contextNama = isDraftMode ? (draftPelanggan?.nama ?? '') : (pelanggan?.nama ?? '');
  const contextCatatan = isDraftMode
    ? (draftPelanggan?.catatan?.trim() || 'Pelanggan baru')
    : (pelanggan?.catatan.trim() || 'Pelanggan');
  const contextAvatarKey = isDraftMode ? contextNama : (pelanggan?.idPelanggan ?? '');
  const contextSisaUtang = isDraftMode ? 0 : (pelanggan?.sisaUtang ?? 0);

  return (
    <AppShell
      topBar={
        <TopBar
          title="Catat Kasbon"
          leftAction={
            <IconButton aria-label="Kembali" onClick={handleBack}>
              <ArrowLeft className="w-4 h-4" />
            </IconButton>
          }
        />
      }
      bottomBar={
        <FixedBottomBar>
          <ClayButton
            type="submit"
            form={formId}
            variant="primary"
            size="lg"
            fullWidth
            loading={isSubmitting}
          >
            {activeTotal > 0 ? `Simpan Kasbon · ${formatRupiah(activeTotal)}` : 'Simpan Kasbon'}
          </ClayButton>
        </FixedBottomBar>
      }
      overlay={
        <ConfirmDialog
          open={confirmDiscardOpen}
          title="Buang catatan ini?"
          description="Catatan kasbon yang belum disimpan akan hilang."
          cancelLabel="Batal"
          confirmLabel="Buang"
          tone="danger"
          onConfirm={() => {
            setConfirmDiscardOpen(false);
            onBack();
          }}
          onCancel={() => setConfirmDiscardOpen(false)}
        />
      }
      contentClassName="gap-4 pt-4"
    >
      <ClayCard padding="sm" className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <AvatarSquircle
            name={contextNama}
            tone={pickAvatarTone(contextAvatarKey)}
            size="sm"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <div
                className="text-sm font-semibold truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                {contextNama}
              </div>
              {isDraftMode ? <Badge variant="brand" label="Baru" /> : null}
            </div>
            <div className="text-xs font-normal truncate" style={{ color: 'var(--text-secondary)' }}>
              {contextCatatan}
            </div>
          </div>
        </div>

        <div className="shrink-0 text-right">
          <div className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
            Sisa Kasbon
          </div>
          <div
            className="text-sm font-extrabold tabular"
            style={{ color: contextSisaUtang > 0 ? 'var(--debt)' : 'var(--paid)' }}
          >
            {formatRupiah(contextSisaUtang)}
          </div>
        </div>
      </ClayCard>

      <ClayCard padding="md">
        <form id={formId} onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <div
            role="tablist"
            aria-label="Mode pencatatan kasbon"
            className="grid grid-cols-2 gap-1.5 p-1.5 rounded-[16px]"
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-input)',
            }}
          >
            {(
              [
                { id: 'items', label: 'Rincian Barang' },
                { id: 'direct', label: 'Total Langsung' },
              ] as const
            ).map((tab) => {
              const active = mode === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  disabled={isSubmitting}
                  onClick={() => {
                    if (mode !== tab.id) {
                      triggerHaptic(8);
                      setMode(tab.id);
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

          {mode === 'items' ? (
            <KasbonItemListEditor
              items={items}
              onChange={setItems}
              errors={itemsErrors}
              onClearItemError={handleClearItemError}
              onClearGlobalError={() => {
                if (itemsErrors.items) {
                  setItemsErrors((prev) => ({ ...prev, items: undefined }));
                }
              }}
              disabled={isSubmitting}
              autoFocusFirst
            />
          ) : (
            <>
              <div className="flex flex-col gap-2.5">
                <ClayInput
                  isCurrency
                  currencySize="lg"
                  label="Jumlah Kasbon (Rp) *"
                  placeholder="0"
                  autoFocus
                  value={nominal}
                  onNominalChange={(val) => {
                    setNominal(val);
                    if (errors.nominal) {
                      setErrors((prev) => ({ ...prev, nominal: undefined }));
                    }
                  }}
                  error={errors.nominal}
                  disabled={isSubmitting}
                />

                <div className="grid grid-cols-4 gap-2">
                  {KASBON_QUICK_CHIPS.map((chip) => (
                    <QuickChip
                      key={chip.label}
                      variant="neutral"
                      disabled={isSubmitting}
                      className="w-full px-1.5"
                      onClick={() => handleQuickAdd(chip.amount)}
                    >
                      {chip.label}
                    </QuickChip>
                  ))}
                </div>
              </div>

              <ClayInput
                multiline
                rows={3}
                label="Catatan Barang *"
                placeholder="Tulis daftar barang"
                value={catatanBarang}
                onChange={(event) => {
                  setCatatanBarang(event.target.value);
                  if (errors.catatanBarang) {
                    setErrors((prev) => ({ ...prev, catatanBarang: undefined }));
                  }
                }}
                error={errors.catatanBarang}
                disabled={isSubmitting}
              />
            </>
          )}

          <ClayInput
            type="date"
            label="Tanggal"
            value={tanggal}
            helperText={formatTanggalInputHelper(tanggal, initialTanggal)}
            onChange={(event) => {
              setTanggal(event.target.value);
              if (errors.tanggal) {
                setErrors((prev) => ({ ...prev, tanggal: undefined }));
              }
              if (itemsErrors.tanggal) {
                setItemsErrors((prev) => ({ ...prev, tanggal: undefined }));
              }
            }}
            error={mode === 'items' ? itemsErrors.tanggal : errors.tanggal}
            disabled={isSubmitting}
          />
        </form>
      </ClayCard>
    </AppShell>
  );
}
