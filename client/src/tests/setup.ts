import 'fake-indexeddb/auto';
import { webcrypto } from 'node:crypto';
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';

if (!globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, 'crypto', {
    value: webcrypto,
  });
}

// Use Node's native Blob & File so structuredClone inside fake-indexeddb preserves Blob instances
Object.defineProperty(globalThis, 'Blob', { value: NodeBlob, configurable: true });
Object.defineProperty(globalThis, 'File', { value: NodeFile, configurable: true });
