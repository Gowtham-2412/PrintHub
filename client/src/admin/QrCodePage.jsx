import React, { useContext, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import toast from 'react-hot-toast';
import { Copy, Download, ExternalLink, QrCode } from 'lucide-react';
import { AuthContext } from '../context/AuthContext';

const QrCodePage = () => {
  const { shop } = useContext(AuthContext);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [qrSvg, setQrSvg] = useState('');

  const publicUrl = `${window.location.origin}/shop/${shop?.slug || ''}`;

  useEffect(() => {
    if (!shop?.slug) return;

    QRCode.toDataURL(publicUrl, {
      width: 512,
      margin: 2,
      color: { dark: '#1a1917', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => toast.error('Failed to generate QR code'));

    QRCode.toString(publicUrl, {
      type: 'svg',
      margin: 2,
      color: { dark: '#1a1917', light: '#ffffff' },
    })
      .then(setQrSvg)
      .catch(() => {});
  }, [publicUrl, shop?.slug]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      toast.success('Public shop URL copied');
    } catch {
      toast.error('Could not copy URL');
    }
  };

  const downloadPng = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `${shop.slug}-qr.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const downloadSvg = () => {
    if (!qrSvg) return;
    const blob = new Blob([qrSvg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${shop.slug}-qr.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-6">
      <div className="border-b border-border pb-4">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          Counter QR Code
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Print and display this standee card at your counter. Customers scan it to send documents directly with no app install.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {/* Printable Proof Card */}
        <div className="flex flex-col items-center justify-center rounded-lg border border-border bg-card p-8 text-center space-y-4">
          <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
            Scan to Send Print Files
          </p>
          <div className="rounded-md border border-border bg-white p-4">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR code for ${shop?.businessName}`}
                className="h-56 w-56 object-contain"
              />
            ) : (
              <div className="flex h-56 w-56 items-center justify-center">
                <QrCode size={42} className="text-muted-foreground" />
              </div>
            )}
          </div>
          <div>
            <p className="text-lg font-semibold">{shop?.businessName}</p>
            <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">
              /shop/{shop?.slug}
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-lg border border-border bg-card p-6 space-y-6">
          <div className="space-y-3">
            <h2 className="text-base font-semibold">Public Counter Link</h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              This QR encodes only your permanent public shop URL. Changing your business name later will never break printed QR posters.
            </p>

            <div className="flex items-center gap-2 rounded-md border border-border bg-secondary p-2">
              <code className="flex-1 truncate font-mono text-xs">{publicUrl}</code>
              <button
                type="button"
                onClick={handleCopy}
                className="rounded-md border border-border bg-card p-1.5 text-muted-foreground hover:text-foreground"
                title="Copy URL"
              >
                <Copy size={13} />
              </button>
              <a
                href={`/shop/${shop?.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-md border border-border bg-card p-1.5 text-muted-foreground hover:text-foreground"
                title="Open public page"
              >
                <ExternalLink size={13} />
              </a>
            </div>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={downloadPng}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              <Download size={15} /> Download PNG (Counter Print)
            </button>
            <button
              type="button"
              onClick={downloadSvg}
              className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-background px-4 py-2.5 text-sm font-medium hover:bg-muted"
            >
              <Download size={15} /> Download SVG (Vector)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default QrCodePage;
