# FleetWala 2.0 — PWA & Notifications Architecture

## 1. Progressive Web App (`manifest.webmanifest` + `sw.js`)
- **Manifest** (`artifacts/fleetwala/public/manifest.webmanifest`): Standalone app mode (`"display": "standalone"`), theme color `#1A419E`, background `#F6F8FB`, SVG maskable icon (`/favicon.svg`).
- **Service Worker Registration** (`src/main.tsx`): Registers `/sw.js` exclusively in production builds (`import.meta.env.PROD && 'serviceWorker' in navigator`).
- **Network-First Static Strategy** (`public/sw.js`):
  - Pre-caches only public shell paths (`/`, `/manifest.webmanifest`, `/favicon.svg`).
  - Fetches same-origin static assets network-first so new deployments take effect immediately, falling back to cache when offline.
  - **Strict Private Route & API Bypass**: Never caches or intercepts `/api`, `/admin`, `/employer`, `/auth/`, `/onboarding/`, `/messages`, `/notifications`, `/applications`, `/interviews`, `/profile`, `/settings`, external origins (`supabase.co`), or non-GET methods.
- **Session Logout Cache Hygiene** (`src/lib/auth-context.tsx`): Calling `logout()` dispatches `{ type: 'CLEAR_CACHES' }` to any active Service Worker controller and deletes all entries in `window.caches` alongside `queryClient.clear()`.

## 2. In-App Notification Architecture
- Notifications live in `public.notifications` protected by user-scoped RLS (`user_id = auth.uid()`).
- Both Worker (`/notifications`) and Employer (`/employer/notifications`) support single-item read (`markLiveNotificationRead`) and bulk read (`markAllLiveNotificationsRead` RPC with direct update fallback for pre-028 databases).
- Shell header polls unread counts at 30s stale-time via `@tanstack/react-query`.
- External SMS/WhatsApp/Push gateways are deferred until post-staging provider authorization.
