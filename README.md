# PrintHub — Multi-Tenant Printing Shop Management & Direct P2P Document Transfer

PrintHub is a multi-tenant SaaS platform for printing shops. Each registered shop gets an isolated dashboard, business profile, service catalog, customer CRM, downloadable QR code, and mobile-first public submission page (`/shop/:slug`).

Customer documents are transferred **directly browser-to-browser over DTLS-encrypted WebRTC DataChannels** (STUN-only, zero cloud document storage).

## Architecture Overview

- **Frontend (`client/`)**: React 19, Vite, TypeScript + JSX, Tailwind CSS, Lucide icons, Dexie (IndexedDB), `qrcode`, `socket.io-client`, `recharts`, `print-js`.
- **Backend (`server/`)**: Node.js (ESM), Express 5 (`/api/v1`), MongoDB + Mongoose 9, Socket.IO signalling, Helmet, Zod validation, `cookie-parser`, `express-rate-limit`.
- **Zero Cloud Document Storage**: No Cloudinary, S3, Firebase Storage, or MongoDB binary/base64 document storage. MongoDB stores order and transfer metadata only; received files are stored as `Blob` objects in the shop owner's browser IndexedDB.

## Key Features

- **Multi-Tenant Shop Accounts**: Shop owners register/log in with short-lived in-memory access tokens and `HttpOnly` refresh cookies (`POST /api/v1/auth/*`).
- **Permanent QR & Public Slug**: Every shop receives `/shop/:slug` and downloadable PNG/SVG QR codes containing only the public URL. Editing the business name preserves the slug and QR code.
- **Customer Passport (IndexedDB)**: Local-first customer profile autofill across PrintHub shops with edit, clear, opt-out, and explicit per-shop consent.
- **WebRTC Direct Transfer Engine**: STUN-only `RTCPeerConnection` (rejects relay candidates), ordered `RTCDataChannel`, 16 KB binary chunk framing, `bufferedAmountLowThreshold` flow control, chunk ACKs, and SHA-256 verification.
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

## Testing

```bash
cd server && npm test
cd client && npm run typecheck && npm test
```
