export interface ValidatedFileEntry {
  fileId: string;
  file: File;
  originalName: string;
  extension: string;
  canonicalMimeType: string;
  size: number;
  checksum: string;
}

const CANONICAL_MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

export const DEFAULT_ALLOWED_EXTENSIONS = Object.keys(CANONICAL_MIME_BY_EXT);

const hasPrefix = (bytes: Uint8Array, prefix: number[]): boolean =>
  bytes.length >= prefix.length && prefix.every((b, i) => bytes[i] === b);

const verifyMagicSignature = (ext: string, bytes: Uint8Array): boolean => {
  if (bytes.length === 0) return false;

  switch (ext) {
    case 'pdf':
      // %PDF-
      return hasPrefix(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]);
    case 'png':
      return hasPrefix(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'jpg':
    case 'jpeg':
      return hasPrefix(bytes, [0xff, 0xd8, 0xff]);
    case 'webp':
      return (
        hasPrefix(bytes, [0x52, 0x49, 0x46, 0x46]) &&
        bytes.length >= 12 &&
        bytes[8] === 0x57 &&
        bytes[9] === 0x45 &&
        bytes[10] === 0x42 &&
        bytes[11] === 0x50
      );
    case 'docx':
    case 'xlsx':
    case 'pptx':
      // ZIP-based OOXML container (PK\x03\x04 or PK\x05\x06)
      return (
        hasPrefix(bytes, [0x50, 0x4b, 0x03, 0x04]) ||
        hasPrefix(bytes, [0x50, 0x4b, 0x05, 0x06])
      );
    case 'doc':
    case 'xls':
    case 'ppt':
      // Legacy OLE2 Compound File Binary Format
      return hasPrefix(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    default:
      return false;
  }
};

export const getExtension = (filename: string): string => {
  const parts = filename.toLowerCase().trim().split('.');
  return parts.length > 1 ? parts.pop() || '' : '';
};

export const computeSha256Hex = async (blob: Blob): Promise<string> => {
  const buffer = await blob.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  const bytes = new Uint8Array(digest);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
};

export const validateDocumentFile = async (
  file: File,
  options: {
    maxFileSizeMB?: number;
    allowedExtensions?: string[];
  } = {}
): Promise<ValidatedFileEntry> => {
  const maxMB = Math.max(1, options.maxFileSizeMB ?? 25);
  const maxBytes = maxMB * 1024 * 1024;
  const allowed = new Set(
    (options.allowedExtensions?.length ? options.allowedExtensions : DEFAULT_ALLOWED_EXTENSIONS).map(
      (ext) => ext.toLowerCase().replace(/^\./, '')
    )
  );

  if (!file || file.size <= 0) {
    throw new Error(`"${file?.name || 'File'}" is empty.`);
  }

  if (file.size > maxBytes) {
    throw new Error(`"${file.name}" exceeds the maximum allowed size of ${maxMB} MB.`);
  }

  const ext = getExtension(file.name);
  if (!ext || !allowed.has(ext) || !CANONICAL_MIME_BY_EXT[ext]) {
    throw new Error(
      `File type ".${ext || 'unknown'}" is not supported. Allowed types: ${Array.from(allowed).join(', ')}.`
    );
  }

  // Do not trust browser-provided file.type — inspect actual magic bytes
  const headerSlice = file.slice(0, 16);
  const headerBytes = new Uint8Array(await headerSlice.arrayBuffer());
  if (!verifyMagicSignature(ext, headerBytes)) {
    throw new Error(
      `"${file.name}" failed file signature verification and does not match a valid .${ext} document.`
    );
  }

  const checksum = await computeSha256Hex(file);
  const fileId =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `file_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

  return {
    fileId,
    file,
    originalName: file.name,
    extension: ext,
    canonicalMimeType: CANONICAL_MIME_BY_EXT[ext],
    size: file.size,
    checksum,
  };
};
