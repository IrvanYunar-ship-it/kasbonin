import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import type { WarungDoc } from './validation.js';

const WARUNG_PHONES_COLLECTION = 'warung_phones';
const INVITE_CODES_COLLECTION = 'invite_codes';

export function toWarungPhoneDocId(phoneKey: string): string {
  return createHash('sha256').update(phoneKey).digest('hex');
}

export class WarungPhoneConflictError extends Error {
  constructor(message = 'Nomor HP / WhatsApp sudah terdaftar pada akun warung lain.') {
    super(message);
    this.name = 'WarungPhoneConflictError';
  }
}

export class WarungNotFoundError extends Error {
  constructor(message = 'Akun warung tidak ditemukan.') {
    super(message);
    this.name = 'WarungNotFoundError';
  }
}

export class InviteCodeInvalidError extends Error {
  constructor(message = 'Kode undangan tidak ditemukan atau tidak valid.') {
    super(message);
    this.name = 'InviteCodeInvalidError';
  }
}

export class InviteCodeUsedError extends Error {
  constructor(message = 'Kode undangan ini sudah pernah digunakan.') {
    super(message);
    this.name = 'InviteCodeUsedError';
  }
}

export class InviteCodeExpiredError extends Error {
  constructor(message = 'Kode undangan sudah kedaluwarsa (berlaku 24 jam). Minta kode baru ke Admin.') {
    super(message);
    this.name = 'InviteCodeExpiredError';
  }
}

export async function createWarungAccountAtomic(
  db: Firestore,
  params: {
    idWarung: string;
    docData: WarungDoc;
    inviteCode?: string;
    nowMs?: number;
  },
): Promise<{ inviteLabel?: string }> {
  const { idWarung, docData, inviteCode, nowMs = Date.now() } = params;
  const phoneKey = docData.phoneKey ?? docData.nomorWa;
  if (!phoneKey) {
    throw new Error('phoneKey / nomorWa wajib diisi saat membuat akun warung.');
  }

  const warungCollection = db.collection('warung');
  const warungRef = warungCollection.doc(idWarung);
  const phoneRef = db.collection(WARUNG_PHONES_COLLECTION).doc(toWarungPhoneDocId(phoneKey));
  const inviteRef = inviteCode ? db.collection(INVITE_CODES_COLLECTION).doc(inviteCode) : null;

  return db.runTransaction(async (tx) => {
    const [phoneSnap, byPhoneKeySnap, byNomorWaSnap, inviteSnap] = await Promise.all([
      tx.get(phoneRef),
      tx.get(warungCollection.where('phoneKey', '==', phoneKey).limit(1)),
      tx.get(warungCollection.where('nomorWa', '==', phoneKey).limit(1)),
      inviteRef ? tx.get(inviteRef) : Promise.resolve(null),
    ]);

    let inviteLabel: string | undefined;
    if (inviteRef) {
      if (!inviteSnap || !inviteSnap.exists) {
        throw new InviteCodeInvalidError();
      }
      const inviteData = (inviteSnap.data() ?? {}) as Record<string, unknown>;
      const status = inviteData.status;
      if (status === 'used') {
        throw new InviteCodeUsedError();
      }
      if (status === 'revoked') {
        throw new InviteCodeInvalidError('Kode undangan sudah dicabut oleh Admin.');
      }
      const expiresAtMs =
        typeof inviteData.expiresAt === 'string' ? Date.parse(inviteData.expiresAt) : Number.NaN;
      if (!Number.isFinite(expiresAtMs) || expiresAtMs <= nowMs) {
        throw new InviteCodeExpiredError();
      }
      if (typeof inviteData.label === 'string' && inviteData.label.trim().length > 0) {
        inviteLabel = inviteData.label.trim();
      }
    }

    if (phoneSnap.exists || !byPhoneKeySnap.empty || !byNomorWaSnap.empty) {
      throw new WarungPhoneConflictError();
    }

    const nowIso = docData.updatedAt ?? docData.createdAt ?? new Date(nowMs).toISOString();
    if (inviteRef) {
      tx.update(inviteRef, {
        status: 'used',
        usedAt: nowIso,
        usedByWarungId: idWarung,
        usedByNamaWarung: docData.namaWarung,
        usedByNomorWa: phoneKey,
      });
    }

    tx.set(phoneRef, {
      idWarung,
      phoneKey,
      updatedAt: nowIso,
    });
    tx.set(warungRef, {
      ...docData,
      phoneKey,
      nomorWa: phoneKey,
      ...(inviteCode ? { inviteCodeUsed: inviteCode } : {}),
    });

    return { inviteLabel };
  });
}

export async function updateWarungAccountAtomic(
  db: Firestore,
  params: {
    idWarung: string;
    nextNomorWa?: string;
    nextPhoneKey?: string;
    updates: Record<string, unknown>;
    updatedAt: string;
  },
): Promise<Partial<WarungDoc>> {
  const { idWarung, nextNomorWa, nextPhoneKey, updates, updatedAt } = params;
  const warungCollection = db.collection('warung');
  const phonesCollection = db.collection(WARUNG_PHONES_COLLECTION);
  const warungRef = warungCollection.doc(idWarung);

  return db.runTransaction(async (tx) => {
    const warungSnap = await tx.get(warungRef);
    if (!warungSnap.exists) {
      throw new WarungNotFoundError();
    }

    const currentData = (warungSnap.data() ?? {}) as Partial<WarungDoc>;
    const oldPhoneKey =
      typeof currentData.phoneKey === 'string' && currentData.phoneKey
        ? currentData.phoneKey
        : typeof currentData.nomorWa === 'string'
          ? currentData.nomorWa
          : '';
    const finalUpdates: Record<string, unknown> = {
      ...updates,
      updatedAt,
    };

    if (nextNomorWa !== undefined && nextPhoneKey !== undefined) {
      const newPhoneRef = phonesCollection.doc(toWarungPhoneDocId(nextPhoneKey));
      if (nextPhoneKey !== oldPhoneKey) {
        const oldPhoneRef = oldPhoneKey
          ? phonesCollection.doc(toWarungPhoneDocId(oldPhoneKey))
          : null;

        const [newPhoneSnap, byPhoneKeySnap, byNomorWaSnap, oldPhoneSnap] = await Promise.all([
          tx.get(newPhoneRef),
          tx.get(warungCollection.where('phoneKey', '==', nextPhoneKey).limit(1)),
          tx.get(warungCollection.where('nomorWa', '==', nextPhoneKey).limit(1)),
          oldPhoneRef ? tx.get(oldPhoneRef) : Promise.resolve(null),
        ]);

        const phoneTakenByOther =
          newPhoneSnap.exists && newPhoneSnap.data()?.idWarung !== idWarung;
        const legacyKeyTakenByOther = byPhoneKeySnap.docs.some((doc) => doc.id !== idWarung);
        const legacyWaTakenByOther = byNomorWaSnap.docs.some((doc) => doc.id !== idWarung);

        if (phoneTakenByOther || legacyKeyTakenByOther || legacyWaTakenByOther) {
          throw new WarungPhoneConflictError();
        }

        tx.set(newPhoneRef, {
          idWarung,
          phoneKey: nextPhoneKey,
          updatedAt,
        });

        if (oldPhoneRef && oldPhoneSnap?.exists && oldPhoneSnap.data()?.idWarung === idWarung) {
          tx.delete(oldPhoneRef);
        }
      } else {
        const newPhoneSnap = await tx.get(newPhoneRef);
        if (!newPhoneSnap.exists) {
          tx.set(
            newPhoneRef,
            {
              idWarung,
              phoneKey: nextPhoneKey,
              updatedAt,
            },
            { merge: true },
          );
        }
      }

      finalUpdates.nomorWa = nextNomorWa;
      finalUpdates.phoneKey = nextPhoneKey;
    }

    tx.update(warungRef, finalUpdates);

    return {
      ...currentData,
      ...finalUpdates,
    };
  });
}

export async function releaseWarungPhoneLock(
  db: Firestore,
  idWarung: string,
  phoneKey?: string,
): Promise<void> {
  if (!phoneKey) return;
  const phoneRef = db.collection(WARUNG_PHONES_COLLECTION).doc(toWarungPhoneDocId(phoneKey));
  const snap = await phoneRef.get();
  if (snap.exists && snap.data()?.idWarung === idWarung) {
    await phoneRef.delete();
  }
}
