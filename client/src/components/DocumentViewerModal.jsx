import React, { useEffect, useState } from 'react';
import { Download, FileText, Printer, X, AlertCircle } from 'lucide-react';
import printJS from 'print-js';
import { getDocument } from '../lib/storage/shopStorageManager';

const formatBytes = (bytes = 0) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const DocumentViewerModal = ({ fileMeta, onClose }) => {
  const [objectUrl, setObjectUrl] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!fileMeta) return undefined;
    let active = true;
    let createdUrl = null;

    const loadBlob = async () => {
      setLoading(true);
      setErrorMsg('');
      try {
        const record = await getDocument(fileMeta.localStorageKey);
        if (!active) return;
        if (!record) {
          setErrorMsg(
            'This document is no longer stored in this browser (deleted, expired, or cleared).'
          );
          return;
        }
        createdUrl = URL.createObjectURL(record.blob);
        setObjectUrl(createdUrl);
      } catch (err) {
        if (active) {
          setErrorMsg(err instanceof Error ? err.message : 'Unable to load local document');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    loadBlob();

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [fileMeta]);

  if (!fileMeta) return null;

  const isPdf = fileMeta.mimeType === 'application/pdf';
  const isImage = fileMeta.mimeType?.startsWith('image/');

  const handleDownload = () => {
    if (!objectUrl) return;
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fileMeta.originalName || 'document';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrint = () => {
    if (!objectUrl) return;
    if (isImage) {
      printJS({ printable: objectUrl, type: 'image' });
    } else if (isPdf) {
      printJS({ printable: objectUrl, type: 'pdf' });
    } else {
      handleDownload();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="flex h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-border bg-card text-card-foreground shadow-lg">
        <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <FileText size={18} className="shrink-0 text-primary" />
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold">{fileMeta.originalName}</h3>
              <p className="font-mono text-[11px] text-muted-foreground">
                {formatBytes(fileMeta.size)} · Verified intact
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {objectUrl && (
              <>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
                >
                  <Download size={13} /> Download
                </button>
                {(isPdf || isImage) && (
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90"
                  >
                    <Printer size={13} /> Print
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center overflow-auto bg-secondary p-4">
          {loading ? (
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          ) : errorMsg ? (
            <div className="max-w-md rounded-lg border border-border bg-card p-6 text-center space-y-2.5">
              <AlertCircle className="mx-auto text-amber-600" size={26} />
              <p className="text-sm font-semibold">Document Unavailable</p>
              <p className="text-xs leading-relaxed text-muted-foreground">{errorMsg}</p>
            </div>
          ) : isImage ? (
            <img
              src={objectUrl}
              alt={fileMeta.originalName}
              className="max-h-full max-w-full rounded-md object-contain shadow-sm"
            />
          ) : isPdf ? (
            <iframe
              src={objectUrl}
              title={fileMeta.originalName}
              className="h-full w-full rounded-md border border-border bg-white"
            />
          ) : (
            <div className="max-w-md rounded-lg border border-border bg-card p-8 text-center space-y-3">
              <FileText className="mx-auto text-primary" size={32} />
              <div className="space-y-1">
                <p className="text-sm font-semibold">Preview not supported in browser</p>
                <p className="text-xs text-muted-foreground">
                  Download ({fileMeta.originalName}) to open in your desktop print software.
                </p>
              </div>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-xs font-medium text-primary-foreground"
              >
                <Download size={14} /> Download File
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DocumentViewerModal;
