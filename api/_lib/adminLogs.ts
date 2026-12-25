import { randomUUID } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';

export type AdminAuditAction =
  | 'approve_warung'
  | 'reject_warung'
  | 'create_warung'
  | 'update_warung'
  | 'disable_warung'
  | 'enable_warung'
  | 'reset_password'
  | 'delete_warung'
  | 'purge_pending'
  | 'update_storage_config'
  | 'purge_old_proofs';

export interface AdminAuditLogItem {
  id: string;
  action: AdminAuditAction;
  actor: string;
  targetId?: string;
  targetName?: string;
  summary: string;
  createdAt: string;
}

const ADMIN_LOGS_COLLECTION = 'admin_logs';
const DEFAULT_LOG_LIMIT = 50;
const MAX_LOG_LIMIT = 100;

export async function recordAdminLog(
  db: Firestore,
  entry: Omit<AdminAuditLogItem, 'id' | 'createdAt'> & { createdAt?: string },
): Promise<AdminAuditLogItem | null> {
  const item: AdminAuditLogItem = {
    id: randomUUID(),
    action: entry.action,
    actor: entry.actor.trim() || 'admin',
    ...(entry.targetId ? { targetId: entry.targetId } : {}),
    ...(entry.targetName ? { targetName: entry.targetName } : {}),
    summary: entry.summary.trim(),
    createdAt: entry.createdAt ?? new Date().toISOString(),
  };

  try {
    await db.collection(ADMIN_LOGS_COLLECTION).doc(item.id).set(item);
    return item;
  } catch {
    // Pencatatan log tidak boleh menggagalkan aksi utama Admin.
    return null;
  }
}

export async function listAdminLogs(
  db: Firestore,
  requestedLimit?: number,
): Promise<AdminAuditLogItem[]> {
  const safeLimit =
    typeof requestedLimit === 'number' && Number.isFinite(requestedLimit)
      ? Math.max(1, Math.min(MAX_LOG_LIMIT, Math.trunc(requestedLimit)))
      : DEFAULT_LOG_LIMIT;

  const snap = await db
    .collection(ADMIN_LOGS_COLLECTION)
    .orderBy('createdAt', 'desc')
    .limit(safeLimit)
    .get();

  const items: AdminAuditLogItem[] = snap.docs.map((doc) => {
    const data = doc.data() as Partial<AdminAuditLogItem>;
    return {
      id: typeof data.id === 'string' && data.id ? data.id : doc.id,
      action: (typeof data.action === 'string' ? data.action : 'update_warung') as AdminAuditAction,
      actor: typeof data.actor === 'string' && data.actor ? data.actor : 'admin',
      ...(typeof data.targetId === 'string' && data.targetId ? { targetId: data.targetId } : {}),
      ...(typeof data.targetName === 'string' && data.targetName
        ? { targetName: data.targetName }
        : {}),
      summary: typeof data.summary === 'string' ? data.summary : '',
      createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
    };
  });

  items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return items.slice(0, safeLimit);
}
