import Dexie, { type Table } from 'dexie';

export interface StoredDocumentRecord {
  id?: number;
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
  createdAt: number;
  expiresAt: number;
}

export interface LocalOrderRecord {
  orderId: string;
  shopId: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  status: string;
  printDetails: {
    copies: number;
    colorMode: 'bw' | 'color';
    paperSize: string;
    sided: 'single' | 'double';
    serviceName?: string;
    instructions?: string;
  };
  fileKeys: string[];
  totalAmount: number;
  createdAt: number;
  expiresAt: number;
}

export interface TransferMetadataRecord {
  transferId: string;
  shopId: string;
  status: string;
  direction: 'incoming' | 'outgoing';
  fileCount: number;
  totalBytes: number;
  createdAt: number;
  expiresAt: number;
}

export interface CustomerPassportRecord {
  id: string; // 'default'
  name: string;
  phone: string;
  email: string;
  enabled: boolean;
  createdAt: number;
  lastUsedAt: number;
}

export class PrintHubDatabase extends Dexie {
  documents!: Table<StoredDocumentRecord, number>;
  localOrders!: Table<LocalOrderRecord, string>;
  transferMetadata!: Table<TransferMetadataRecord, string>;
  customerProfiles!: Table<CustomerPassportRecord, string>;

  constructor(dbName = 'printhub_local_v1') {
    super(dbName);
    this.version(1).stores({
      documents: '++id, &localStorageKey, shopId, orderId, transferId, fileId, expiresAt, createdAt',
      localOrders: '&orderId, shopId, orderNumber, status, expiresAt, createdAt',
      transferMetadata: '&transferId, shopId, status, expiresAt, createdAt',
      customerProfiles: '&id, lastUsedAt',
    });
  }
}

export const db = new PrintHubDatabase();
