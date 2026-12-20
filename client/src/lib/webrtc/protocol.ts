export const CHUNK_SIZE_BYTES = 16 * 1024; // 16 KB per chunk
export const MAX_BUFFERED_AMOUNT = 1024 * 1024; // 1 MB
export const BUFFERED_AMOUNT_LOW_THRESHOLD = 256 * 1024; // 256 KB
export const MAX_CONCURRENT_FILES = 1;

const CHUNK_MAGIC = new Uint8Array([0x50, 0x48, 0x43, 0x4b]); // "PHCK"
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export interface TransferCustomerPayload {
  name: string;
  phone: string;
  email?: string;
  consentGiven: boolean;
}

export type TransferControlMessage =
  | {
      type: 'transfer-start';
      transferId: string;
      totalFiles: number;
      totalBytes: number;
      customer?: TransferCustomerPayload;
    }
  | {
      type: 'file-meta';
      transferId: string;
      fileId: string;
      originalName: string;
      mimeType: string;
      fileSize: number;
      totalChunks: number;
      checksum: string;
    }
  | {
      type: 'chunk-ack';
      transferId: string;
      fileId: string;
      seq: number;
    }
  | {
      type: 'file-complete';
      transferId: string;
      fileId: string;
      checksum: string;
    }
  | {
      type: 'file-verified';
      transferId: string;
      fileId: string;
      ok: boolean;
      reason?: string;
    }
  | {
      type: 'transfer-complete';
      transferId: string;
    }
  | {
      type: 'transfer-complete-ack';
      transferId: string;
      orderId?: string;
      orderNumber?: string;
      trackingToken?: string;
    }
  | {
      type: 'transfer-cancel';
      transferId: string;
      reason?: string;
    }
  | {
      type: 'transfer-error';
      transferId: string;
      message: string;
    };

export interface ChunkHeader {
  transferId: string;
  fileId: string;
  seq: number;
  size: number;
}

export interface DecodedBinaryChunk {
  header: ChunkHeader;
  payload: Uint8Array;
}

export const encodeBinaryChunk = (header: ChunkHeader, payload: Uint8Array): ArrayBuffer => {
  const headerBytes = textEncoder.encode(JSON.stringify(header));
  const totalLen = 8 + headerBytes.byteLength + payload.byteLength;
  const buffer = new ArrayBuffer(totalLen);
  const view = new DataView(buffer);
  const out = new Uint8Array(buffer);

  out.set(CHUNK_MAGIC, 0);
  view.setUint32(4, headerBytes.byteLength, false);
  out.set(headerBytes, 8);
  out.set(payload, 8 + headerBytes.byteLength);

  return buffer;
};

export const decodeBinaryChunk = (buffer: ArrayBuffer): DecodedBinaryChunk => {
  if (buffer.byteLength < 8) {
    throw new Error('Malformed binary chunk frame: buffer too short');
  }

  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < 4; i += 1) {
    if (bytes[i] !== CHUNK_MAGIC[i]) {
      throw new Error('Malformed binary chunk frame: invalid magic header');
    }
  }

  const view = new DataView(buffer);
  const headerLen = view.getUint32(4, false);
  if (headerLen <= 0 || 8 + headerLen > buffer.byteLength) {
    throw new Error('Malformed binary chunk frame: invalid header length');
  }

  const headerJson = textDecoder.decode(bytes.subarray(8, 8 + headerLen));
  const header = JSON.parse(headerJson) as ChunkHeader;
  if (
    !header ||
    typeof header.transferId !== 'string' ||
    typeof header.fileId !== 'string' ||
    typeof header.seq !== 'number' ||
    typeof header.size !== 'number'
  ) {
    throw new Error('Malformed binary chunk header fields');
  }

  const payload = bytes.subarray(8 + headerLen);
  if (payload.byteLength !== header.size) {
    throw new Error(
      `Chunk payload size mismatch for seq ${header.seq}: expected ${header.size}, got ${payload.byteLength}`
    );
  }

  return { header, payload };
};

export const parseControlMessage = (raw: string): TransferControlMessage => {
  const parsed = JSON.parse(raw) as TransferControlMessage;
  if (!parsed || typeof parsed.type !== 'string' || typeof parsed.transferId !== 'string') {
    throw new Error('Invalid control message payload');
  }
  return parsed;
};
