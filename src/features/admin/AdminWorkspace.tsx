import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Plus, Trash2 } from 'lucide-react';
import { ClayButton, ConfirmDialog } from '../../components/ui';
import { useToast } from '../../hooks';
import type {
  AdminAccountsCounts,
  AdminCreateWarungRequest,
  AdminInviteCode,
  AdminInvitesCounts,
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
import { AdminInvitesTab } from './AdminInvitesTab';
import { AdminShell, type AdminTabKey } from './AdminShell';
import { AdminPurgeProofsModal, AdminStorageTab } from './AdminStorageTab';
import {
  AdminApiError,
  createAdminAccount,
  createAdminInvite,
  deleteAdminAccount,
  deleteAdminInvite,
  fetchAdminAccounts,
  fetchAdminInvites,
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

const EMPTY_INVITE_COUNTS: AdminInvitesCounts = {
  total: 0,
  active: 0,
  used: 0,
  revoked: 0,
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
  const [invites, setInvites] = useState<AdminInviteCode[]>([]);
  const [inviteCounts, setInviteCounts] = useState<AdminInvitesCounts>(EMPTY_INVITE_COUNTS);
  const [storageOverview, setStorageOverview] = useState<AdminStorageOverview | null>(null);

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
        const [accountsRes, invitesRes, storageRes] = await Promise.all([
          fetchAdminAccounts(),
          fetchAdminInvites(),
          fetchAdminStorage(),
        ]);
        setAccounts(accountsRes.accounts);
        setCounts(accountsRes.counts);
        setMaxWarungAccounts(accountsRes.maxWarungAccounts);
        setInvites(invitesRes.invites);
        setInviteCounts(invitesRes.counts);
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
          message: `Password "${updated.namaWarung}" berhasil direset`,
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

  const handleCreateInvite = async (label?: string): Promise<AdminInviteCode> => {
    try {
      const res = await createAdminInvite(label ? { label } : {});
      showToast({
        message: `Kode undangan ${res.invite.code} berhasil dibuat`,
        tone: 'success',
      });
      await loadAllData({ silent: true });
      return res.invite;
    } catch (err) {
      if (await handleApiError(err)) {
        throw err;
      }
      throw err;
    }
  };

  const handleRevokeInvite = async (code: string) => {
    try {
      await deleteAdminInvite({ code });
      showToast({
        message: `Kode ${code} dicabut`,
        tone: 'info',
      });
      await loadAllData({ silent: true });
    } catch (err) {
      if (await handleApiError(err)) return;
      throw err;
    }
  };

  const handlePurgeInviteHistory = async () => {
    try {
      const res = await deleteAdminInvite({ action: 'purge_history' });
      showToast({
        message: `${res.deletedCount ?? 0} riwayat kode undangan dibersihkan`,
        tone: 'success',
      });
      await loadAllData({ silent: true });
    } catch (err) {
      if (await handleApiError(err)) return;
      throw err;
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
        activeInvitesCount={inviteCounts.active}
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
        onRefresh={() => void loadAllData({ silent: true })}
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
            isLoading={isLoading}
            approvedWaBanner={approvedWaBanner}
            onDismissApprovedBanner={() => setApprovedWaBanner(null)}
            onSelectAccount={(acc) => setSelectedAccountId(acc.idWarung)}
            onQuickApprove={handleQuickApprove}
            onQuickReject={handleQuickReject}
            onPurgeAllPending={handlePurgeAllPending}
          />
        ) : activeTab === 'invites' ? (
          <AdminInvitesTab
            invites={invites}
            counts={inviteCounts}
            isLoading={isLoading}
            onCreateInvite={handleCreateInvite}
            onRevokeInvite={handleRevokeInvite}
            onPurgeHistory={handlePurgeInviteHistory}
          />
        ) : (
          <AdminStorageTab
            overview={storageOverview}
            isLoading={isLoading}
            onSaveConfig={handleSaveStorageConfig}
          />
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
        description="Sesi Admin akan diakhiri dan Anda harus masuk kembali dengan username serta password Admin."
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
