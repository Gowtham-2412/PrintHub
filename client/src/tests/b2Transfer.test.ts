import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  downloadFileFromB2,
  uploadFileToB2,
} from '../lib/storage/b2Transfer';

class FakeXMLHttpRequest {
  static instances: FakeXMLHttpRequest[] = [];

  status = 200;
  response: Blob | null = null;
  responseType = '';
  timeout = 0;
  upload = {
    onprogress: null as ((event: ProgressEvent) => void) | null,
  };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  onprogress: ((event: ProgressEvent) => void) | null = null;
  headers = new Map<string, string>();

  constructor() {
    FakeXMLHttpRequest.instances.push(this);
  }

  open() {}

  setRequestHeader(name: string, value: string) {
    this.headers.set(name, value);
  }

  send(data?: Blob) {
    if (data) {
      this.upload.onprogress?.({
        lengthComputable: true,
        loaded: data.size,
        total: data.size,
      } as ProgressEvent);
    }
    if (this.responseType === 'blob') {
      this.response = new Blob(['downloaded']);
    }
    this.onload?.();
  }
}

describe('B2 browser transfer helpers', () => {
  afterEach(() => {
    FakeXMLHttpRequest.instances = [];
    vi.unstubAllGlobals();
  });

  it('uploads with the signed required headers', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXMLHttpRequest);
    const file = new File(['document'], 'doc.pdf', { type: 'application/pdf' });

    await uploadFileToB2(
      {
        fileId: 'file-1',
        uploadUrl: 'https://example.invalid/upload',
        requiredHeaders: {
          'Content-Type': 'application/pdf',
          'x-amz-meta-sha256': 'a'.repeat(64),
        },
      },
      file
    );

    const xhr = FakeXMLHttpRequest.instances[0];
    expect(xhr.headers.get('Content-Type')).toBe('application/pdf');
    expect(xhr.headers.get('x-amz-meta-sha256')).toBe('a'.repeat(64));
  });

  it('downloads a signed B2 object as a Blob', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeXMLHttpRequest);

    const blob = await downloadFileFromB2({
      fileId: 'file-1',
      downloadUrl: 'https://example.invalid/download',
    });

    expect(blob).toBeInstanceOf(Blob);
  });
});
