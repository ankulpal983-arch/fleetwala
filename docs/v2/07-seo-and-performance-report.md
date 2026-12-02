# FleetWala 2.0 — SEO & Performance Report

## 1. Search Engine Optimization (SEO)
- **`robots.txt`** (`artifacts/fleetwala/public/robots.txt`): Explicitly allows public delivery discovery & policy pages (`/welcome`, `/jobs`, `/privacy`, `/terms`, `/help`, `/support`) while disallowing private user/recruiter/admin workflows (`/admin`, `/employer`, `/auth/`, `/onboarding/`, `/messages`, `/notifications`, `/applications`, `/interviews`, `/profile`, `/settings`).
- **Dynamic Meta Tags** (`src/App.tsx`): Updates `<title>`, `og:title`, `meta[name="description"]`, and sets `<meta name="robots">` to `index, follow` on public discovery/policy routes and `noindex, nofollow` on all authenticated/auth/onboarding/admin/employer routes.
- **Schema.org `JobPosting` JSON-LD** (`src/pages/worker-jobs.tsx` → `JobDetail`): Injects `<script id="fw-jobposting-jsonld" type="application/ld+json">` strictly for approved, non-expired listings (`job.status === 'approved' && isLiveJob(job)`) with `INR` salary bounds, employment type, hiring organization, and India `PostalAddress`, cleaning up on unmount.

## 2. Code Splitting & Production Bundle Metrics (Observed Vite 7.3.7 Build)
Route-level `React.lazy()` + `<Suspense fallback={<RouteFallback />}>` (`src/App.tsx`) paired with explicit Rollup `manualChunks` (`vite.config.ts`) produced the following measured production chunks under `artifacts/fleetwala/dist/public/assets/` with zero oversized-chunk warnings (`> 500 kB`):

| Chunk | Raw Size | Gzip Size |
| :--- | ---: | ---: |
| `vendor-supabase-*.js` | 260.70 kB | 69.32 kB |
| `index-*.js` (core shell + `/` & `/jobs`) | 234.50 kB | 65.21 kB |
| `vendor-react-*.js` | 191.01 kB | 61.00 kB |
| `vendor-ui-*.js` (Radix primitives) | 145.16 kB | 45.73 kB |
| `form-*.js` (React Hook Form + Zod) | 127.82 kB | 39.23 kB |
| `employer-*.js` | 65.98 kB | 17.57 kB |
| `worker-more-*.js` | 40.90 kB | 11.44 kB |
| `legal-*.js` | 24.26 kB | 6.85 kB |
| `admin-*.js` | 21.87 kB | 6.41 kB |
| `worker-onboarding-*.js` | 21.84 kB | 6.34 kB |
| `vendor-icons-*.js` | 19.08 kB | 6.75 kB |
| `employer-onboarding-*.js` | 12.03 kB | 3.69 kB |
| Auth pages (`login`, `signup`, `verify-email`, `forgot-password`, `reset-password`, `callback`) | 3.14 – 11.73 kB | 1.29 – 3.79 kB |
| `index-*.css` | 129.05 kB | 21.14 kB |
