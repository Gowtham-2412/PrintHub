import {
  db,
  type LocalOrderRecord,
  type PrintHubDatabase,
  type StoredDocumentRecord,
  type TransferMetadataRecord,
} from './db';

export class StorageManagerError extends Error {
  code: 'QUOTA_EXCEEDED' | 'TRANSACTION_FAILED' | 'CORRUPTED_FILE' | 'NOT_FOUND' | 'EXPIRED';

  constructor(
    code: 'QUOTA_EXCEEDED' | 'TRANSACTION_FAILED' | 'CORRUPTED_FILE' | 'NOT_FOUND' | 'EXPIRED',
    message: string
  ) {
    super(message);
    this.name = 'StorageManagerError';
    this.code = code;
  }
}

export interface SaveDocumentParams {
  localStorageKey: string;
  shopId: string;
  orderId: string;
  transferId: string;
  fileId: string;
  originalName: string;
  mimeType: string;
  size: number;
  checksum: string;
  blob: Blob;
  retentionDays?: number;
}

export interface StorageUsageSummary {
  shopBytes: number;
  shopFileCount: number;
  browserUsageBytes: number | null;
  browserQuotaBytes: number | null;
  persisted: boolean | null;
}

const isQuotaError = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false;
  const anyErr = err as { name?: string; message?: string; inner?: { name?: string } };
  const name = anyErr.name || anyErr.inner?.name || '';
  const msg = (anyErr.message || '').toLowerCase();
  return name === 'QuotaExceededError' || msg.includes('quota');
};

export const requestPersistentStorage = async (): Promise<{
  supported: boolean;
  persisted: boolean;
}> => {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return { supported: false, persisted: false };
  }
  try {
    const already = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    if (already) return { supported: true, persisted: true };
    if (navigator.storage.persist) {
      const granted = await navigator.storage.persist();
      return { supported: true, persisted: granted };
    }
    return { supported: true, persisted: false };
  } catch {
    return { supported: false, persisted: false };
  }
};

export const saveDocument = async (
  params: SaveDocumentParams,
  database: PrintHubDatabase = db
): Promise<StoredDocumentRecord> => {
  if (!(params.blob instanceof Blob) || params.blob.size !== params.size) {
    throw new StorageManagerError(
      'CORRUPTED_FILE',
      `Received blob for "${params.originalName}" failed size verification.`
    );
  }

  const retentionDays = Math.max(1, Math.min(90, params.retentionDays || 7));
  const now = Date.now();
  const record: StoredDocumentRecord = {
    localStorageKey: params.localStorageKey,
    shopId: params.shopId,
    orderId: params.orderId,
    transferId: params.transferId,
    fileId: params.fileId,
    originalName: params.originalName,
    mimeType: params.mimeType,
    size: params.size,
    checksum: params.checksum,
    blob: params.blob,
    createdAt: now,
    expiresAt: now + retentionDays * 24 * 60 * 60 * 1000,
  };

  try {
    const existing = await database.documents
      .where('localStorageKey')
      .equals(params.localStorageKey)
      .first();

    if (existing?.id !== undefined) {
      await database.documents.update(existing.id, record);
      return { ...record, id: existing.id };
    }

    const id = await database.documents.add(record);
    return { ...record, id };
  } catch (error) {
    if (isQuotaError(error)) {
      throw new StorageManagerError(
        'QUOTA_EXCEEDED',
        'Browser storage quota exceeded. Please free up local storage by deleting old documents.'
      );
    }
    throw new StorageManagerError(
      'TRANSACTION_FAILED',
      error instanceof Error ? error.message : 'Failed to save document to IndexedDB'
    );
  }
};

export const getDocument = async (
  localStorageKey: string,
  database: PrintHubDatabase = db
): Promise<StoredDocumentRecord | null> => {
  try {
    const record = await database.documents
      .where('localStorageKey')
      .equals(localStorageKey)
      .first();

    if (!record) return null;

    if (record.expiresAt <= Date.now()) {
      await deleteDocument(localStorageKey, database);
      return null;
    }

    if (!(record.blob instanceof Blob) || record.blob.size !== record.size) {
      throw new StorageManagerError(
        'CORRUPTED_FILE',
        `Stored file "${record.originalName}" is missing or corrupted in browser storage.`
      );
    }

    return record;
  } catch (error) {
    if (error instanceof StorageManagerError) throw error;
    throw new StorageManagerError(
      'TRANSACTION_FAILED',
      error instanceof Error ? error.message : 'Failed to retrieve document from IndexedDB'
    );
  }
};

export const deleteDocument = async (
  localStorageKey: string,
  database: PrintHubDatabase = db
): Promise<number> => {
  try {
    return await database.documents.where('localStorageKey').equals(localStorageKey).delete();
  } catch (error) {
    throw new StorageManagerError(
      'TRANSACTION_FAILED',
      error instanceof Error ? error.message : 'Failed to delete document'
    );
  }
};

export const listDocumentsByOrder = async (
  shopId: string,
  orderId: string,
  database: PrintHubDatabase = db
): Promise<StoredDocumentRecord[]> => {
  const now = Date.now();
  const docs = await database.documents.where('orderId').equals(orderId).toArray();
  const valid: StoredDocumentRecord[] = [];
  for (const doc of docs) {
    if (doc.shopId !== shopId) continue;
    if (doc.expiresAt <= now) {
      await deleteDocument(doc.localStorageKey, database);
      continue;
    }
    valid.push(doc);
  }
  return valid;
};

export const listShopDocuments = async (
  shopId: string,
  database: PrintHubDatabase = db
): Promise<StoredDocumentRecord[]> => {
  const now = Date.now();
  const docs = await database.documents.where('shopId').equals(shopId).toArray();
  const valid: StoredDocumentRecord[] = [];
  for (const doc of docs) {
    if (doc.expiresAt <= now) {
      await deleteDocument(doc.localStorageKey, database);
      continue;
    }
    valid.push(doc);
  }
  return valid.sort((a, b) => b.createdAt - a.createdAt);
};

export const deleteDocumentsForOrder = async (
  shopId: string,
  orderId: string,
  database: PrintHubDatabase = db
): Promise<number> => {
  const docs = await database.documents.where('orderId').equals(orderId).toArray();
  const targetKeys = docs.filter((d) => d.shopId === shopId).map((d) => d.localStorageKey);
  if (targetKeys.length === 0) return 0;
  return database.documents.where('localStorageKey').anyOf(targetKeys).delete();
};

export const calculateStorageUsage = async (
  shopId: string,
  database: PrintHubDatabase = db
): Promise<StorageUsageSummary> => {
  const docs = await listShopDocuments(shopId, database);
  const shopBytes = docs.reduce((sum, doc) => sum + (doc.size || 0), 0);

  let browserUsageBytes: number | null = null;
  let browserQuotaBytes: number | null = null;
  let persisted: boolean | null = null;

  if (typeof navigator !== 'undefined' && navigator.storage) {
    try {
      if (navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        browserUsageBytes = typeof est.usage === 'number' ? est.usage : null;
        browserQuotaBytes = typeof est.quota === 'number' ? est.quota : null;
      }
      if (navigator.storage.persisted) {
        persisted = await navigator.storage.persisted();
      }
    } catch {
      // Ignore browser storage estimate errors
    }
  }

  return {
    shopBytes,
    shopFileCount: docs.length,
    browserUsageBytes,
    browserQuotaBytes,
    persisted,
  };
};

export const saveLocalOrder = async (
  record: LocalOrderRecord,
  database: PrintHubDatabase = db
): Promise<void> => {
  try {
    await database.localOrders.put(record);
  } catch (error) {
    if (isQuotaError(error)) {
      throw new StorageManagerError('QUOTA_EXCEEDED', 'Browser storage quota exceeded.');
    }
    throw new StorageManagerError('TRANSACTION_FAILED', 'Failed to cache local order metadata');
  }
};

export const saveTransferMetadata = async (
  record: TransferMetadataRecord,
  database: PrintHubDatabase = db
): Promise<void> => {
  try {
    await database.transferMetadata.put(record);
  } catch {
    // Non-critical metadata
  }
};

export const cleanupExpiredDocuments = async (
  shopId?: string,
  nowMs: number = Date.now(),
  database: PrintHubDatabase = db
): Promise<{ deletedDocuments: number; deletedOrders: number; deletedTransfers: number }> => {
  const expiredDocs = await database.documents.where('expiresAt').belowOrEqual(nowMs).toArray();
  const docIds = expiredDocs
    .filter((d) => (!shopId || d.shopId === shopId) && d.id !== undefined)
    .map((d) => d.id as number);

  const expiredOrders = await database.localOrders.where('expiresAt').belowOrEqual(nowMs).toArray();
  const orderIds = expiredOrders
    .filter((o) => !shopId || o.shopId === shopId)
    .map((o) => o.orderId);

  const expiredTransfers = await database.transferMetadata
    .where('expiresAt')
    .belowOrEqual(nowMs)
    .toArray();
  const transferIds = expiredTransfers
    .filter((t) => !shopId || t.shopId === shopId)
    .map((t) => t.transferId);

  if (docIds.length > 0) await database.documents.bulkDelete(docIds);
  if (orderIds.length > 0) await database.localOrders.bulkDelete(orderIds);
  if (transferIds.length > 0) await database.transferMetadata.bulkDelete(transferIds);

  return {
    deletedDocuments: docIds.length,
    deletedOrders: orderIds.length,
    deletedTransfers: transferIds.length,
  };
};

export const clearAllShopDocuments = async (
  shopId: string,
  database: PrintHubDatabase = db
): Promise<number> => {
  const docs = await database.documents.where('shopId').equals(shopId).toArray();
  const ids = docs.map((d) => d.id).filter((id): id is number => id !== undefined);
  if (ids.length > 0) {
    await database.documents.bulkDelete(ids);
  }
  return ids.length;
};
