# FleetWala V2 — Production Readiness & Release Checklist

## 1. Build, Lockfile & SEO/PWA Readiness

- `corepack pnpm install --frozen-lockfile`: Passed cleanly across all 9 workspace packages (`pnpm v10.34.9`).
- `@workspace/api-server run build`: Passed cleanly (`dist/index.mjs` bundled).
- `@workspace/fleetwala run build`: Passed cleanly (`dist/public` built in 52.83s, largest JS chunk `index` at 277.33 kB / 76.22 kB gzip).
- SEO & PWA assets verified in `artifacts/fleetwala/public/`:
  - `manifest.webmanifest`, `favicon.svg`, `sw.js`, `robots.txt` (with `Sitemap: https://fleetwala.app/sitemap.xml`), `sitemap.xml`, and JSON-LD `WebSite` schema in `index.html`.

## 2. Production Environment Checklist (Requires Owner Approval Before Deploy)

1. **Render (`api.fleetwala.app`) Environment Variables:**
   - `ENABLE_PHONE_AUTH=true`
   - `MSG91_AUTH_KEY=<secret>`
   - `MSG91_TEMPLATE_ID=<dlt_approved_template_id>`
   - `MSG91_SENDER_ID=FLTWLA`
   - `SUPABASE_AUTH_SMS_HOOK_SECRET=v1,whsec_<base64_secret>`
   - Keep `LOCAL_TEST_SMS_ENABLED` unset (`false`) in production.
2. **Hosted Supabase (`jigbzsaaowtyaqhreplg`) — Only After Owner Approval:**
   - Apply migration 028 carefully after backup verification.
   - Configure Auth -> Hooks -> `send_sms` (HTTP) -> `https://api.fleetwala.app/api/auth/sms-hook` with matching `v1,whsec_...` secret.
3. **Vercel (`fleetwala.app`):**
   - Deploy `real-preproduction-conversion` (or merged release branch) only after owner sign-off.
   - Verify `VITE_API_BASE_URL=https://api.fleetwala.app` (or rely on `resolveApiBaseUrl()` `fleetwala.app` fallback).
