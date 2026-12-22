# PrintHub — Multi-Tenant Printing Shop Management & Direct P2P Document Transfer

PrintHub is a multi-tenant SaaS platform for printing shops. Each registered shop gets an isolated dashboard, business profile, service catalog, customer CRM, downloadable QR code, and mobile-first public submission page (`/shop/:slug`).

Customer documents are uploaded directly from the browser to **Backblaze B2** using short-lived S3-compatible signed URLs. The shop downloads them through signed URLs, verifies their SHA-256 checksums, and stores them locally in IndexedDB.

## Architecture Overview

- **Frontend (`client/`)**: React 19, Vite, TypeScript + JSX, Tailwind CSS, Lucide icons, Dexie (IndexedDB), `qrcode`, `socket.io-client`, `recharts`, `print-js`.
- **Backend (`server/`)**: Node.js (ESM), Express 5 (`/api/v1`), MongoDB + Mongoose 9, Socket.IO signalling, Helmet, Zod validation, `cookie-parser`, `express-rate-limit`.
- **Temporary Cloud Document Storage**: Customer files are uploaded to Backblaze B2 using signed URLs, verified by SHA-256, and deleted automatically after the configured retention period. MongoDB stores metadata only; received files are stored as `Blob` objects in the shop owner's browser IndexedDB.

## Key Features

- **Multi-Tenant Shop Accounts**: Shop owners register/log in with short-lived in-memory access tokens and `HttpOnly` refresh cookies (`POST /api/v1/auth/*`).
- **Permanent QR & Public Slug**: Every shop receives `/shop/:slug` and downloadable PNG/SVG QR codes containing only the public URL. Editing the business name preserves the slug and QR code.
- **Customer Passport (IndexedDB)**: Local-first customer profile autofill across PrintHub shops with edit, clear, opt-out, and explicit per-shop consent.
- **Signed B2 Transfer Engine**: direct browser uploads/downloads with short-lived S3-compatible signed URLs, SHA-256 verification, and lifecycle-based automatic expiry.
- **7-Day Retention & Cleanup**:
  - Cloud metadata (`TransferSession`, `Order`) uses MongoDB TTL indexes plus application-level expiry filtering and periodic cleanup.
  - Shop browser documents (`IndexedDB`) enforce configurable retention (default 7 days) on dashboard startup and document access, plus manual cleanup controls. *Note: Browser IndexedDB cleanup cannot run while the browser is closed, and browser storage persistence is best-effort.*

## Local Setup

### 1) Install dependencies

```bash
cd server && npm install
cd ../client && npm install
```

### 2) Configure environment variables

Copy `server/.env.example` to `server/.env` and `client/.env.example` to `client/.env`.

### 3) Run database migration (if upgrading from single-tenant PrintHub)

```bash
cd server
node scripts/migrateSingleToMultiTenant.js
```

### 4) Start backend and frontend

```bash
cd server && npm run dev
cd client && npm run dev
```

## Vercel Same-Origin API

The client `vercel.json` proxies `/api/*` to the Render backend. Production API calls use `/api/v1` by default, which keeps the refresh cookie on the frontend origin and prevents reload logout. Set `VITE_USE_CROSS_ORIGIN_API=true` only when intentionally calling the backend URL directly.

## Backblaze B2 Setup

1. Create a private B2 bucket, for example `printhub-files`.
2. Create a Backblaze application key with read/write access to that bucket.
3. Configure bucket CORS for the frontend origin using the S3-compatible API:

```json
{
  "corsRules": [
    {
      "corsRuleName": "printhub-s3",
      "allowedOrigins": [
        "http://localhost:5173",
        "https://printhub-sigma.vercel.app"
      ],
      "allowedOperations": ["s3_put", "s3_get", "s3_head"],
      "allowedHeaders": ["*"],
      "exposeHeaders": ["etag", "content-length"],
      "maxAgeSeconds": 3600
    }
  ]
}
```

Add custom frontend domains to `AllowedOrigins`.

4. Add a lifecycle rule for the `transfers/` prefix that hides files after 7 days and deletes hidden files shortly afterward.
5. Configure the server environment:

```env
B2_ENDPOINT=https://s3.us-west-004.backblazeb2.com
B2_REGION=us-west-004
B2_ACCESS_KEY_ID=your_b2_application_key_id
B2_SECRET_ACCESS_KEY=your_b2_application_key
B2_BUCKET=printhub-files
B2_SIGNED_URL_TTL_SECONDS=900
```

Use the S3 endpoint and region shown for your B2 bucket. Never expose the B2 application key or secret in `VITE_*` variables. The frontend only receives short-lived signed URLs from the backend.

## Testing

```bash
cd server && npm test
cd client && npm run typecheck && npm test
```
