export interface B2UploadDescriptor {
  fileId: string;
  uploadUrl: string;
  requiredHeaders: Record<string, string>;
}

export interface B2DownloadDescriptor {
  fileId: string;
  downloadUrl: string;
}

export const uploadFileToB2 = (
  descriptor: B2UploadDescriptor,
  file: File,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<void> =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', descriptor.uploadUrl);
    xhr.responseType = 'text';
    xhr.timeout = 15 * 60 * 1000;

    for (const [header, value] of Object.entries(descriptor.requiredHeaders)) {
      xhr.setRequestHeader(header, value);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress?.(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
        return;
      }
      reject(new Error(`B2 upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('B2 upload network error'));
    xhr.onabort = () => reject(new Error('B2 upload was cancelled'));
    xhr.ontimeout = () => reject(new Error('B2 upload timed out'));
    signal?.addEventListener(
      'abort',
      () => {
        xhr.abort();
      },
      { once: true }
    );
    xhr.send(file);
  });

export const downloadFileFromB2 = (
  descriptor: B2DownloadDescriptor,
  onProgress?: (percent: number) => void
): Promise<Blob> =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', descriptor.downloadUrl);
    xhr.responseType = 'blob';
    xhr.timeout = 15 * 60 * 1000;

    xhr.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress?.(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.response as Blob);
        return;
      }
      reject(new Error(`B2 download failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('B2 download network error'));
    xhr.onabort = () => reject(new Error('B2 download was cancelled'));
    xhr.ontimeout = () => reject(new Error('B2 download timed out'));
    xhr.send();
  });
