import { describe, it, expect, beforeEach } from 'vitest';
import { PrintHubDatabase } from '../lib/storage/db';
import {
  calculateStorageUsage,
  cleanupExpiredDocuments,
  deleteDocument,
  getDocument,
  saveDocument,
  StorageManagerError,
} from '../lib/storage/shopStorageManager';
import {
  clearCustomerPassport,
  getCustomerPassport,
  saveCustomerPassport,
  setPassportEnabled,
} from '../lib/storage/customerPassport';

describe('IndexedDB Shop Storage & Customer Passport', () => {
  let testDb: PrintHubDatabase;

  beforeEach(async () => {
    testDb = new PrintHubDatabase(`test_db_${Math.random().toString(36).slice(2)}`);
    await testDb.open();
  });

  it('saves, retrieves, deletes, and cleans up expired documents', async () => {
    const content = new Uint8Array([1, 2, 3, 4, 5]);
    const blob = new Blob([content], { type: 'application/pdf' });

    await saveDocument(
      {
        localStorageKey: 'tr1:f1',
        shopId: 'shop1',
        orderId: 'order1',
        transferId: 'tr1',
        fileId: 'f1',
        originalName: 'test.pdf',
        mimeType: 'application/pdf',
        size: blob.size,
        checksum: 'a'.repeat(64),
        blob,
        retentionDays: 7,
      },
      testDb
    );

    const fetched = await getDocument('tr1:f1', testDb);
    expect(fetched).not.toBeNull();
    expect(fetched?.originalName).toBe('test.pdf');
    expect(fetched?.size).toBe(5);

    const usage = await calculateStorageUsage('shop1', testDb);
    expect(usage.shopBytes).toBe(5);
    expect(usage.shopFileCount).toBe(1);

    // Expire document manually and verify cleanup + on-access expiry
    await testDb.documents.where('localStorageKey').equals('tr1:f1').modify({
      expiresAt: Date.now() - 1000,
    });
    const cleanup = await cleanupExpiredDocuments('shop1', Date.now(), testDb);
    expect(cleanup.deletedDocuments).toBe(1);
    expect(await getDocument('tr1:f1', testDb)).toBeNull();

    // Save and explicitly delete
    await saveDocument(
      {
        localStorageKey: 'tr2:f2',
        shopId: 'shop1',
        orderId: 'order2',
        transferId: 'tr2',
        fileId: 'f2',
        originalName: 'doc2.pdf',
        mimeType: 'application/pdf',
        size: blob.size,
        checksum: 'b'.repeat(64),
        blob,
      },
      testDb
    );
    await deleteDocument('tr2:f2', testDb);
    expect(await getDocument('tr2:f2', testDb)).toBeNull();
  });

  it('surfaces StorageManagerError with QUOTA_EXCEEDED on quota errors', async () => {
    const content = new Uint8Array([10, 20]);
    const blob = new Blob([content], { type: 'application/pdf' });

    const originalAdd = testDb.documents.add.bind(testDb.documents);
    testDb.documents.add = (async () => {
      const err = new Error('QuotaExceededError: Storage limit reached');
      err.name = 'QuotaExceededError';
      throw err;
    }) as unknown as typeof testDb.documents.add;

    await expect(
      saveDocument(
        {
          localStorageKey: 'quota:f1',
          shopId: 'shop1',
          orderId: 'order1',
          transferId: 'trq',
          fileId: 'f1',
          originalName: 'huge.pdf',
          mimeType: 'application/pdf',
          size: blob.size,
          checksum: 'c'.repeat(64),
          blob,
        },
        testDb
      )
    ).rejects.toMatchObject({
      code: 'QUOTA_EXCEEDED',
    } satisfies Partial<StorageManagerError>);

    testDb.documents.add = originalAdd;
  });

  it('manages Customer Passport save, retrieve, clear, and opt-out', async () => {
    await saveCustomerPassport(
      { name: 'Ananya Rao', phone: '9876543210', email: 'ananya@example.com' },
      testDb
    );

    const loaded = await getCustomerPassport(testDb);
    expect(loaded?.name).toBe('Ananya Rao');
    expect(loaded?.enabled).toBe(true);

    // Disable wipes PII while preserving disabled flag
    await setPassportEnabled(false, testDb);
    const afterDisable = await getCustomerPassport(testDb);
    expect(afterDisable?.enabled).toBe(false);
    expect(afterDisable?.name).toBe('');

    // Saving while disabled does not persist PII
    await saveCustomerPassport({ name: 'Should Not Save', phone: '1111111111' }, testDb);
    expect((await getCustomerPassport(testDb))?.name).toBe('');

    await setPassportEnabled(true, testDb);
    await saveCustomerPassport({ name: 'Ananya Rao', phone: '9876543210' }, testDb);
    await clearCustomerPassport(testDb);
    expect(await getCustomerPassport(testDb)).toBeNull();
  });
});
