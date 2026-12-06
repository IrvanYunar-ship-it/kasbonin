import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import type { WarungDoc } from './validation.js';

const WARUNG_NAMES_COLLECTION = 'warung_names';

export function toWarungNameDocId(namaWarungKey: string): string {
  return createHash('sha256').update(namaWarungKey).digest('hex');
}

export class WarungNameConflictError extends Error {
  constructor(message = 'Nama warung sudah digunakan oleh akun lain.') {
    super(message);
    this.name = 'WarungNameConflictError';
  }
}

export class WarungNotFoundError extends Error {
  constructor(message = 'Akun warung tidak ditemukan. Silakan masuk kembali.') {
    super(message);
    this.name = 'WarungNotFoundError';
  }
}

export async function registerWarungAtomic(
  db: Firestore,
  params: {
    idWarung: string;
    docData: WarungDoc;
  },
): Promise<void> {
  const { idWarung, docData } = params;
  const warungCollection = db.collection('warung');
  const warungRef = warungCollection.doc(idWarung);
  const nameRef = db
    .collection(WARUNG_NAMES_COLLECTION)
    .doc(toWarungNameDocId(docData.namaWarungKey));

  await db.runTransaction(async (tx) => {
    const [nameSnap, legacySnap] = await Promise.all([
      tx.get(nameRef),
      tx.get(warungCollection.where('namaWarungKey', '==', docData.namaWarungKey).limit(1)),
    ]);

    if (nameSnap.exists || !legacySnap.empty) {
      throw new WarungNameConflictError(
        'Nama warung sudah terdaftar. Gunakan nama lain atau masuk ke akun Anda.',
      );
    }

    tx.set(nameRef, {
      idWarung,
      namaWarungKey: docData.namaWarungKey,
      updatedAt: docData.updatedAt ?? docData.createdAt ?? new Date().toISOString(),
    });
    tx.set(warungRef, docData);
  });
}

export async function renameWarungAtomic(
  db: Firestore,
  params: {
    idWarung: string;
    nextNama: string;
    nextKey: string;
    updatedAt: string;
  },
): Promise<Partial<WarungDoc>> {
  const { idWarung, nextNama, nextKey, updatedAt } = params;
  const warungCollection = db.collection('warung');
  const namesCollection = db.collection(WARUNG_NAMES_COLLECTION);
  const warungRef = warungCollection.doc(idWarung);
  const newNameRef = namesCollection.doc(toWarungNameDocId(nextKey));

  return db.runTransaction(async (tx) => {
    const warungSnap = await tx.get(warungRef);
    if (!warungSnap.exists) {
      throw new WarungNotFoundError();
    }

    const currentData = (warungSnap.data() ?? {}) as Partial<WarungDoc>;
    const oldKey = typeof currentData.namaWarungKey === 'string' ? currentData.namaWarungKey : '';

    if (nextKey !== oldKey) {
      const oldNameRef = oldKey ? namesCollection.doc(toWarungNameDocId(oldKey)) : null;
      const [newNameSnap, legacySnap, oldNameSnap] = await Promise.all([
        tx.get(newNameRef),
        tx.get(warungCollection.where('namaWarungKey', '==', nextKey).limit(1)),
        oldNameRef ? tx.get(oldNameRef) : Promise.resolve(null),
      ]);

      const nameTakenByOther =
        newNameSnap.exists && newNameSnap.data()?.idWarung !== idWarung;
      const legacyTakenByOther = legacySnap.docs.some((doc) => doc.id !== idWarung);

      if (nameTakenByOther || legacyTakenByOther) {
        throw new WarungNameConflictError('Nama warung sudah digunakan oleh akun lain.');
      }

      tx.set(newNameRef, {
        idWarung,
        namaWarungKey: nextKey,
        updatedAt,
      });

      if (oldNameRef && oldNameSnap?.exists && oldNameSnap.data()?.idWarung === idWarung) {
        tx.delete(oldNameRef);
      }
    } else {
      const newNameSnap = await tx.get(newNameRef);
      if (!newNameSnap.exists) {
        tx.set(
          newNameRef,
          {
            idWarung,
            namaWarungKey: nextKey,
            updatedAt,
          },
          { merge: true },
        );
      }
    }

    tx.update(warungRef, {
      namaWarung: nextNama,
      namaWarungKey: nextKey,
      updatedAt,
    });

    return {
      ...currentData,
      namaWarung: nextNama,
      namaWarungKey: nextKey,
      updatedAt,
    };
  });
}
