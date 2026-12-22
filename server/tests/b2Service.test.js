import { describe, expect, it, vi } from 'vitest';

const getSignedUrlMock = vi.fn(async (_client, _command, options) => {
  expect(options.signableHeaders).toEqual(
    new Set(['host', 'x-amz-meta-sha256'])
  );
  expect(options.unhoistableHeaders).toEqual(
    new Set(['x-amz-meta-sha256'])
  );
  return 'https://example.invalid/upload';
});

vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: getSignedUrlMock,
}));

describe('B2 signed upload URLs', () => {
  it('signs the metadata checksum header', async () => {
    const { createB2UploadUrls } = await import('../services/b2Service.js');

    const [signed] = await createB2UploadUrls('transfer-1', [
      {
        fileId: 'file-1',
        originalName: 'doc.pdf',
        mimeType: 'application/pdf',
        checksum: 'a'.repeat(64),
      },
    ]);

    expect(signed.requiredHeaders['x-amz-meta-sha256']).toBe('a'.repeat(64));
    expect(getSignedUrlMock).toHaveBeenCalledOnce();
  });
});
