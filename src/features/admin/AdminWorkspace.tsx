import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Plus, Trash2 } from 'lucide-react';
import { ClayButton, ConfirmDialog } from '../../components/ui';
import { useToast } from '../../hooks';
import type {
  AdminAccountsCounts,
  AdminAuditLogItem,
  AdminCreateWarungRequest,
  AdminPurgeProofsRequest,
  AdminStorageOverview,
  AdminStoragePatchRequest,
  AdminUpdateWarungRequest,
  AdminWarungSummary,
} from '../../types/api';
import type { AdminSession } from '../../types/domain';
import {
  AdminAccountInspector,
  AdminCreateAccountModal,
} from './AdminAccountModal';
import { AdminAccountsTab } from './AdminAccountsTab';
import { AdminLogsTab } from './AdminLogsTab';
import { AdminShell, type AdminTabKey } from './AdminShell';
import { AdminPurgeProofsModal, AdminStorageTab } from './AdminStorageTab';
import {
  AdminApiError,
  createAdminAccount,
  deleteAdminAccount,
  fetchAdminLogs,
  fetchAdminStorage,
  formatStorageBytes,
  purgeOldProofs,
  updateAdminAccount,
  updateAdminStorageConfig,
} from './adminApi';

export interface AdminWorkspaceProps {
  session: AdminSession;
  onLogout: () => Promise<void>;
  onSessionExpired: () => Promise<void>;
}

const EMPTY_COUNTS: AdminAccountsCounts = {
  total: 0,
  pending: 0,
  active: 0,
  disabled: 0,
};

export function AdminWorkspace({
  session,
  onLogout,
  onSessionExpired,
}: AdminWorkspaceProps) {
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<AdminTabKey>('accounts');
  const [accounts, setAccounts] = useState<AdminWarungSummary[]>([]);
  const [counts, setCounts] = useState<AdminAccountsCounts>(EMPTY_COUNTS);
  const [maxWarungAccounts, setMaxWarungAccounts] = useState(50);
  const [storageOverview, setStorageOverview] = useState<AdminStorageOverview | null>(null);
  const [logs, setLogs] = useState<AdminAuditLogItem[]>([]);
  const [logsLoaded, setLogsLoaded] = useState(false);
  const [logsLoading, setLogsLoading] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [purgeModalOpen, setPurgeModalOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [approvedWaBanner, setApprovedWaBanner] = useState<AdminWarungSummary | null>(null);

  const handleApiError = useCallback(
    async (err: unknown): Promise<boolean> => {
      if (err instanceof AdminApiError && err.status === 401) {
        await onSessionExpired();
        return true;
      }
      return false;
    },
    [onSessionExpired],
  );

  const loadAllData = useCallback(
    async (options?: { silent?: boolean }) => {
      if (options?.silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setLoadError(null);

      try {
        // Cukup 1 request ke /api/admin-storage karena sudah mencakup perWarung, config, & overview
        const storageRes = await fetchAdminStorage();
        const sortedAccounts = [...storageRes.perWarung].sort((a, b) =>
          (b.createdAt ?? '').localeCompare(a.createdAt ?? ''),
        );
        let pending = 0;
        let active = 0;
        let disabled = 0;
        for (const acc of sortedAccounts) {
          if (acc.accountStatus === 'pending') pending += 1;
          else if (acc.accountStatus === 'disabled') disabled += 1;
          else active += 1;
        }
        setAccounts(sortedAccounts);
        setCounts({
          total: sortedAccounts.length,
          pending,
          active,
          disabled,
        });
        setMaxWarungAccounts(storageRes.config.maxWarungAccounts);
        setStorageOverview(storageRes);
      } catch (err) {
        if (await handleApiError(err)) return;
        setLoadError(err instanceof Error ? err.message : 'Gagal memuat data Panel Admin.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [handleApiError],
  );

  useEffect(() => {
    void loadAllData();
  }, [loadAllData]);

  const loadLogs = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setLogsLoading(true);
      }
      try {
        const res = await fetchAdminLogs(60);
        setLogs(res.logs);
        setLogsLoaded(true);
      } catch (err) {
        if (await handleApiError(err)) return;
        if (!options?.silent) {
          showToast({
            message: err instanceof Error ? err.message : 'Gagal memuat riwayat aktivitas.',
            tone: 'danger',
          });
        }
      } finally {
        setLogsLoading(false);
      }
    },
    [handleApiError, showToast],
  );

  useEffect(() => {
    if (activeTab === 'logs' && !logsLoaded) {
      void loadLogs();
    }
  }, [activeTab, loadLogs, logsLoaded]);

  const selectedAccount =
    selectedAccountId !== null
      ? (accounts.find((item) => item.idWarung === selectedAccountId) ?? null)
      : null;

  const handleCreateAccount = async (payload: AdminCreateWarungRequest) => {
    try {
      const res = await createAdminAccount(payload);
      showToast({
        message: `Akun "${res.account.namaWarung}" berhasil dibuat`,
        tone: 'success',
      });
      await loadAllData({ silent: true });
    } catch (err) {
      if (await handleApiError(err)) return;
      throw err;
    }
  };

  const handleUpdateAccount = async (
    payload: AdminUpdateWarungRequest,
  ): Promise<AdminWarungSummary> => {
    try {
      const res = await updateAdminAccount(payload);
      const updated = res.account;
      setAccounts((prev) =>
        prev.map((item) => (item.idWarung === updated.idWarung ? updated : item)),
      );
      if (payload.action === 'approve') {
        showToast({
          message: `Akun "${updated.namaWarung}" disetujui aktif`,
          tone: 'success',
        });
      } else if (payload.passwordBaru) {
        showToast({
          message: `Kata sandi "${updated.namaWarung}" berhasil diatur ulang`,
          tone: 'success',
        });
      } else {
        showToast({
          message: `Perubahan "${updated.namaWarung}" disimpan`,
          tone: 'success',
        });
      }
      void loadAllData({ silent: true });
      return updated;
    } catch (err) {
      if (await handleApiError(err)) {
        throw err;
      }
      throw err;
    }
  };

  const handleQuickApprove = async (account: AdminWarungSummary) => {
    try {
      const updated = await handleUpdateAccount({
        idWarung: account.idWarung,
        action: 'approve',
      });
      setApprovedWaBanner(updated);
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Gagal menyetujui akun.',
        tone: 'danger',
      });
    }
  };

  const handleDeleteAccount = async (idWarung: string) => {
    try {
      await deleteAdminAccount({ idWarung });
      showToast({
        message: 'Akun warung dihapus permanen',
        tone: 'success',
      });
      if (approvedWaBanner?.idWarung === idWarung) {
        setApprovedWaBanner(null);
      }
      await loadAllData({ silent: true });
    } catch (err) {
      if (await handleApiError(err)) return;
      throw err;
    }
  };

  const handleQuickReject = async (account: AdminWarungSummary) => {
    try {
      await deleteAdminAccount({ idWarung: account.idWarung });
      showToast({
        message: `Pendaftaran "${account.namaWarung}" ditolak & dihapus`,
        tone: 'info',
      });
      await loadAllData({ silent: true });
    } catch (err) {
      if (await handleApiError(err)) return;
      showToast({
        message: err instanceof Error ? err.message : 'Gagal menolak akun.',
        tone: 'danger',
      });
    }
  };

  const handlePurgeAllPending = async () => {
    try {
      const res = await deleteAdminAccount({ action: 'purge_pending' });
      showToast({
        message: `${res.deletedCount ?? 0} akun menunggu berhasil dibersihkan`,
        tone: 'success',
      });
      await loadAllData({ silent: true });
    } catch (err) {
      if (await handleApiError(err)) return;
      showToast({
        message: err instanceof Error ? err.message : 'Gagal menghapus akun pending.',
        tone: 'danger',
      });
    }
  };

  const handleSaveStorageConfig = async (payload: AdminStoragePatchRequest) => {
    try {
      await updateAdminStorageConfig(payload);
      showToast({
        message: 'Pengaturan sistem berhasil disimpan',
        tone: 'success',
      });
      await loadAllData({ silent: true });
    } catch (err) {
      if (await handleApiError(err)) return;
      throw err;
    }
  };

  const handlePurgeOldProofs = async (payload: AdminPurgeProofsRequest) => {
    try {
      const res = await purgeOldProofs(payload);
      showToast({
        message:
          res.purgedCount > 0
            ? `${res.purgedCount} foto dibersihkan (hemat ${formatStorageBytes(res.freedBytes)})`
            : 'Tidak ada foto bukti lama yang perlu dibersihkan',
        tone: 'success',
      });
      await loadAllData({ silent: true });
    } catch (err) {
      if (await handleApiError(err)) return;
      throw err;
    }
  };

  const handleConfirmLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setIsLoggingOut(false);
      setLogoutConfirmOpen(false);
    }
  };

  const topbarAction =
    activeTab === 'accounts' ? (
      <ClayButton
        variant="primary"
        size="sm"
        leftIcon={<Plus className="w-3.5 h-3.5" />}
        onClick={() => setCreateModalOpen(true)}
      >
        <span className="hidden sm:inline">Tambah Warung</span>
        <span className="sm:hidden">Tambah</span>
      </ClayButton>
    ) : activeTab === 'storage' ? (
      <ClayButton
        variant="secondary"
        size="sm"
        leftIcon={<Trash2 className="w-3.5 h-3.5" />}
        onClick={() => setPurgeModalOpen(true)}
      >
        <span className="hidden sm:inline">Bersihkan Foto Lama</span>
        <span className="sm:hidden">Bersihkan</span>
      </ClayButton>
    ) : null;

  return (
    <>
      <AdminShell
        adminUsername={session.username}
        activeTab={activeTab}
        pendingCount={counts.pending}
        storageUsage={
          storageOverview
            ? {
                usedBytes: storageOverview.totalEstimatedBytes,
                limitBytes: storageOverview.sparkPlanLimitBytes,
                usagePercent: storageOverview.usagePercent,
                status: storageOverview.status,
              }
            : null
        }
        isRefreshing={isRefreshing}
        onSelectTab={setActiveTab}
        onRefresh={() => {
          void loadAllData({ silent: true });
          if (activeTab === 'logs' || logsLoaded) {
            void loadLogs({ silent: true });
          }
        }}
        onRequestLogout={() => setLogoutConfirmOpen(true)}
        topbarAction={topbarAction}
      >
        {loadError ? (
          <div
            role="alert"
            className="mb-4 rounded-[12px] p-3.5 flex flex-wrap items-center justify-between gap-3"
            style={{
              background: 'var(--debt-tint)',
              border: '1px solid var(--debt-border)',
              color: 'var(--debt)',
            }}
          >
            <div className="flex items-center gap-2 text-xs font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{loadError}</span>
            </div>
            <ClayButton
              variant="secondary"
              size="sm"
              onClick={() => void loadAllData()}
            >
              Coba Lagi
            </ClayButton>
          </div>
        ) : null}

        {activeTab === 'accounts' ? (
          <AdminAccountsTab
            accounts={accounts}
            counts={counts}
            maxWarungAccounts={maxWarungAccounts}
            storageOverview={storageOverview}
            isLoading={isLoading}
            approvedWaBanner={approvedWaBanner}
            onDismissApprovedBanner={() => setApprovedWaBanner(null)}
            onSelectAccount={(acc) => setSelectedAccountId(acc.idWarung)}
            onQuickApprove={handleQuickApprove}
            onQuickReject={handleQuickReject}
            onPurgeAllPending={handlePurgeAllPending}
          />
        ) : activeTab === 'storage' ? (
          <AdminStorageTab
            overview={storageOverview}
            isLoading={isLoading}
            onSaveConfig={handleSaveStorageConfig}
          />
        ) : (
          <AdminLogsTab logs={logs} isLoading={logsLoading} />
        )}
      </AdminShell>

      <AdminCreateAccountModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onSubmit={handleCreateAccount}
      />

      <AdminAccountInspector
        account={selectedAccount}
        onClose={() => setSelectedAccountId(null)}
        onUpdate={handleUpdateAccount}
        onDelete={handleDeleteAccount}
      />

      <AdminPurgeProofsModal
        open={purgeModalOpen}
        accounts={accounts}
        onClose={() => setPurgeModalOpen(false)}
        onPurge={handlePurgeOldProofs}
      />

      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Keluar dari Panel Admin?"
        description="Sesi Admin akan diakhiri dan Anda harus masuk kembali dengan username serta kata sandi Admin."
        confirmLabel="Keluar"
        tone="danger"
        loading={isLoggingOut}
        onConfirm={handleConfirmLogout}
        onCancel={() => {
          if (!isLoggingOut) setLogoutConfirmOpen(false);
        }}
      />
    </>
  );
}
