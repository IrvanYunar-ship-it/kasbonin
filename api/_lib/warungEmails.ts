import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import type { WarungDoc } from './validation.js';

const WARUNG_EMAILS_COLLECTION = 'warung_emails';

export function toWarungEmailDocId(emailKey: string): string {
  return createHash('sha256').update(emailKey).digest('hex');
}

export class WarungEmailConflictError extends Error {
  constructor(message = 'Email sudah digunakan oleh akun warung lain.') {
    super(message);
    this.name = 'WarungEmailConflictError';
  }
}

export class WarungNotFoundError extends Error {
  constructor(message = 'Akun warung tidak ditemukan.') {
    super(message);
    this.name = 'WarungNotFoundError';
  }
}

export async function createWarungAccountAtomic(
  db: Firestore,
  params: {
    idWarung: string;
    docData: WarungDoc;
  },
): Promise<void> {
  const { idWarung, docData } = params;
  const emailKey = docData.emailKey;
  if (!emailKey) {
    throw new Error('emailKey wajib diisi saat membuat akun warung.');
  }

  const warungCollection = db.collection('warung');
  const warungRef = warungCollection.doc(idWarung);
  const emailRef = db.collection(WARUNG_EMAILS_COLLECTION).doc(toWarungEmailDocId(emailKey));

  await db.runTransaction(async (tx) => {
    const [emailSnap, legacySnap] = await Promise.all([
      tx.get(emailRef),
      tx.get(warungCollection.where('emailKey', '==', emailKey).limit(1)),
    ]);

    if (emailSnap.exists || !legacySnap.empty) {
      throw new WarungEmailConflictError('Email sudah digunakan oleh akun warung lain.');
    }

    tx.set(emailRef, {
      idWarung,
      emailKey,
      updatedAt: docData.updatedAt ?? docData.createdAt ?? new Date().toISOString(),
    });
    tx.set(warungRef, docData);
  });
}

export async function updateWarungAccountAtomic(
  db: Firestore,
  params: {
    idWarung: string;
    nextEmail?: string;
    nextEmailKey?: string;
    updates: Record<string, unknown>;
    updatedAt: string;
  },
): Promise<Partial<WarungDoc>> {
  const { idWarung, nextEmail, nextEmailKey, updates, updatedAt } = params;
  const warungCollection = db.collection('warung');
  const emailsCollection = db.collection(WARUNG_EMAILS_COLLECTION);
  const warungRef = warungCollection.doc(idWarung);

  return db.runTransaction(async (tx) => {
    const warungSnap = await tx.get(warungRef);
    if (!warungSnap.exists) {
      throw new WarungNotFoundError();
    }

    const currentData = (warungSnap.data() ?? {}) as Partial<WarungDoc>;
    const oldEmailKey = typeof currentData.emailKey === 'string' ? currentData.emailKey : '';
    const finalUpdates: Record<string, unknown> = {
      ...updates,
      updatedAt,
    };

    if (nextEmail !== undefined && nextEmailKey !== undefined) {
      const newEmailRef = emailsCollection.doc(toWarungEmailDocId(nextEmailKey));
      if (nextEmailKey !== oldEmailKey) {
        const oldEmailRef = oldEmailKey
          ? emailsCollection.doc(toWarungEmailDocId(oldEmailKey))
          : null;

        const [newEmailSnap, legacySnap, oldEmailSnap] = await Promise.all([
          tx.get(newEmailRef),
          tx.get(warungCollection.where('emailKey', '==', nextEmailKey).limit(1)),
          oldEmailRef ? tx.get(oldEmailRef) : Promise.resolve(null),
        ]);

        const emailTakenByOther =
          newEmailSnap.exists && newEmailSnap.data()?.idWarung !== idWarung;
        const legacyTakenByOther = legacySnap.docs.some((doc) => doc.id !== idWarung);

        if (emailTakenByOther || legacyTakenByOther) {
          throw new WarungEmailConflictError('Email sudah digunakan oleh akun warung lain.');
        }

        tx.set(newEmailRef, {
          idWarung,
          emailKey: nextEmailKey,
          updatedAt,
        });

        if (oldEmailRef && oldEmailSnap?.exists && oldEmailSnap.data()?.idWarung === idWarung) {
          tx.delete(oldEmailRef);
        }
      } else {
        const newEmailSnap = await tx.get(newEmailRef);
        if (!newEmailSnap.exists) {
          tx.set(
            newEmailRef,
            {
              idWarung,
              emailKey: nextEmailKey,
              updatedAt,
            },
            { merge: true },
          );
        }
      }

      finalUpdates.email = nextEmail;
      finalUpdates.emailKey = nextEmailKey;
    }

    tx.update(warungRef, finalUpdates);

    return {
      ...currentData,
      ...finalUpdates,
    };
  });
}

export async function releaseWarungEmailLock(
  db: Firestore,
  idWarung: string,
  emailKey?: string,
): Promise<void> {
  if (!emailKey) return;
  const emailRef = db.collection(WARUNG_EMAILS_COLLECTION).doc(toWarungEmailDocId(emailKey));
  const snap = await emailRef.get();
  if (snap.exists && snap.data()?.idWarung === idWarung) {
    await emailRef.delete();
  }
}
