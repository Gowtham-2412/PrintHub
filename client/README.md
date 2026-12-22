# Client (Business System)

React + Vite frontend for the Business System print-service app.

## Scripts

- `npm run dev` - start development server
- `npm run build` - create production build
- `npm run preview` - preview production build locally
- `npm run lint` - run ESLint

## Backend Connection

Production API calls use the same-origin `/api/v1` path. The Vercel configuration proxies `/api/*` to the deployed backend, so refresh cookies remain first-party.

Local development uses `VITE_API_BASE_URL` from `client/.env` or defaults to the Vite proxy.

Configured in:

- `src/services/AxiosSetup.jsx`
- `src/services/apiUrlConfig.js`
- `vercel.json`

## Key Routes

- `/` - home
- `/login` - login page
- `/register` - registration page
- `/cart` - customer cart
- `/my-orders` - customer order history
- `/admin/*` - admin dashboard, services, orders

## Main Frontend Areas

- `src/customer` - customer pages and sections
- `src/admin` - admin dashboard pages
- `src/context` - auth and cart context providers
- `src/services` - axios client setup

See root README for full-stack setup (frontend + backend + environment variables).
