# FleetWala 2.0 — Phase 1 Homepage, Mobile UX & Job Discovery Refinement Report

## 1. Identified Issues & Root Causes

| Issue | Actual Root Cause | Resolution |
| :--- | :--- | :--- |
| **Bengaluru search showed Delhi NCR & Mumbai jobs under `"4 jobs open around Bengaluru"`** | 1) `/` rendered `<WorkerHome />`, which ignored URL query parameters (`?city=Bengaluru`) and only sorted Pan-India jobs using `evaluateJobMatch()` instead of filtering by location.<br>2) `makeEmptyState().profile` hardcoded `city: 'Bengaluru'` so unauthenticated visitors saw `"around Bengaluru"` while viewing all 4 national jobs.<br>3) `FindJobs` read `window.location.search` only once on mount without syncing `popstate`/Back/Forward URL state. | Implemented shared strict pre-rank filtering (`filterAndRankDeliveryJobs` in `artifacts/fleetwala/src/lib/matching.ts`), reactive Wouter `useSearch()` URL sync on both `/` and `/jobs`, explicit NCR sub-hub vs region precision + pincode matching (`locations.ts`), and separated out-of-area fallback section when 0 results exist. |
| **Logged-out visitor saw `Profile completeness: 67%`, `Applications: 0`, `Interviews: 0`, `Applied today: 0/20` alongside `Sign in`** | `WorkerHome` unconditionally rendered the authenticated worker metrics panel using `state.profile` from `makeEmptyState()` (which pre-filled 4/6 checks -> `67%`) without gating on `session`. | Separated logged-out vs authenticated experiences: `useWorkerLiveState` returns `defaultProfile()` (no fake defaults) when unauthenticated or loading; `/` renders only public job search, location picker, category filters, and a Sign-in/Register prompt when logged out. |
| **Automatic Bengaluru default everywhere** | `makeEmptyState()` (`fixtures.ts`), `Shell` (`shell.tsx`), `WorkerOnboardingPage` (`worker-onboarding.tsx`), and `saveLiveWorkerProfile()` (`repo.ts`) defaulted missing cities to `'Bengaluru'` or `'Delhi NCR'`. | Removed all automatic `'Bengaluru'` defaults. Enforced explicit 4-level location precedence (URL search -> authenticated DB preference -> valid saved anonymous selection -> unselected `"Select your city or area"`), plus manual selector, GPS permission prompt, permission-denied fallback, change, and clear location controls. |
| **Non-delivery listings (`Last-Mile Hub Sorter & Loader`, warehouse, packer, loader)** | Seed fixtures (`fixtures.ts`, `seed_local_v2.mjs`), `public.tsx` hero/FAQ copy, `employer.tsx` Dark Store Associate template, `index.html` SEO meta, and DB trigger allowed standalone `'Warehouse'` / `'Hub'` sorter & loader listings. | Restricted taxonomy (`isDeliveryJobAllowed` in `taxonomy.ts`), employer wizard & `repo.ts` writes, and PostgreSQL via Migration `029_delivery_only_publishing_and_search_hardening.sql` (`is_delivery_only_listing` + `validate_v2_job_guard` trigger) to genuine pickup, delivery, and driver roles while preserving closed historical records. Replaced non-delivery local seed entries cleanly. |
| **Incomplete Hindi localization & technical jargon** | Large sections of `/welcome`, `/`, `/jobs`, `/jobs/:id`, `JobCard`, and `Shell` contained hardcoded English strings and developer phrasing (`Rule-matched`, `Delivery-only taxonomy`, `DPDP-aligned`, `15 km Match`). | Expanded `DICT.en` and `DICT.hi` in `i18n.tsx` with natural Hindi copy, localized static headers, hero, search controls, filters, cards (`अभी आवेदन करें`, `पूरी जानकारी देखें`), FAQ, footer, and status pills (`common.tsx`) while preserving employer-entered job titles, company names, and descriptions verbatim. |
| **Cramped mobile header (`390x844`), clipped desktop city placeholder (`1440x900`), tall mobile illustration, and oversized worker dashboard card** | `PublicHeader` rendered multiple links inline without `whitespace-nowrap` or mobile menu drawer; desktop search squeezed inputs into `[1fr_1fr_auto]` inside `1.15fr`; `heroImg` pushed jobs below the mobile viewport; `JobCard` lacked dedicated action buttons; mobile location chip squished between `FleetWala` and `WORKER`. | Added single-line `PublicHeader` + mobile hamburger `Sheet` drawer; widened desktop search bar (`md:col-span-5` City ~42%, `md:col-span-4` Category ~33%, `md:col-span-3` CTA); hid decorative hero image below `lg`; added dedicated `View Details` and `Apply Now` / `View Application` buttons to `JobCard`; added full-width mobile location sub-bar in `Shell`; replaced giant blue worker box with compact greeting, location bar, and conditional progress bar. |

---

## 2. Files Changed

- [artifacts/fleetwala/index.html](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/index.html)
- [artifacts/fleetwala/src/components/common.tsx](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/components/common.tsx)
- [artifacts/fleetwala/src/components/job-card.tsx](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/components/job-card.tsx)
- [artifacts/fleetwala/src/components/shell.tsx](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/components/shell.tsx)
- [artifacts/fleetwala/src/lib/fixtures.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/lib/fixtures.ts)
- [artifacts/fleetwala/src/lib/i18n.tsx](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/lib/i18n.tsx)
- [artifacts/fleetwala/src/lib/locations.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/lib/locations.ts)
- [artifacts/fleetwala/src/lib/matching.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/lib/matching.ts)
- [artifacts/fleetwala/src/lib/repo.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/lib/repo.ts)
- [artifacts/fleetwala/src/lib/store.tsx](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/lib/store.tsx)
- [artifacts/fleetwala/src/lib/taxonomy.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/lib/taxonomy.ts)
- [artifacts/fleetwala/src/lib/phase1-search-and-delivery.test.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/lib/phase1-search-and-delivery.test.ts) *(new regression suite)*
- [artifacts/fleetwala/src/pages/auth/login.tsx](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/pages/auth/login.tsx)
- [artifacts/fleetwala/src/pages/employer.tsx](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/pages/employer.tsx)
- [artifacts/fleetwala/src/pages/onboarding/worker-onboarding.tsx](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/pages/onboarding/worker-onboarding.tsx)
- [artifacts/fleetwala/src/pages/public.tsx](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/pages/public.tsx)
- [artifacts/fleetwala/src/pages/worker-jobs.tsx](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/pages/worker-jobs.tsx)
- [artifacts/fleetwala/scripts/browser-smoke-test.cjs](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/scripts/browser-smoke-test.cjs)
- [supabase/migrations/029_delivery_only_publishing_and_search_hardening.sql](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/supabase/migrations/029_delivery_only_publishing_and_search_hardening.sql) *(incremental local migration)*
- Isolated external seed & CLI mirror (outside Git repo): `D:\Downloads\Fleet-Wala-Builder\local-supabase\seed_local_v2.mjs` & `D:\Downloads\Fleet-Wala-Builder\local-supabase\supabase\migrations\20260101000029_delivery_only_publishing_and_search_hardening.sql`

---

## 3. Database Changes (Isolated Local Only)

- Added incremental Migration `029_delivery_only_publishing_and_search_hardening.sql` (`public.is_delivery_only_listing()` + updated `public.validate_v2_job_guard()` trigger on `public.jobs`).
  - Applied **only** to isolated local Postgres (`127.0.0.1:54322`) and recorded in `supabase_migrations.schema_migrations` as `20260101000029`.
  - Live PostgreSQL trigger test confirmed inserting `'Warehouse Sorter & Packer'` raises SQL error (`TRIGGER_BLOCKED_NON_DELIVERY: true`).
  - Existing historical/closed records are preserved; hosted Supabase (`jigbzsaaowtyaqhreplg`) was **not** modified.
- Updated local repeatable seed `seed_local_v2.mjs`:
  - Closed prior non-delivery local seed listing `'Last-Mile Hub Sorter & Loader'`.
  - Seeded 6 published genuine delivery openings (`2` Bengaluru: `Quick-Commerce Grocery Delivery Rider` in Koramangala `560034` + `E-Commerce Parcel Rider — HSR Layout` `560102`; `3` Delhi NCR: Dwarka `110075`, Janakpuri `110058`, Gurugram Sec 18 `122015`; `1` Mumbai: Andheri East `400069`) plus draft, pending, flagged, paused (Pune), and closed (Hyderabad) states.

---

## 4. Before & After Screenshots

Verified screenshots archived in conversation artifact directory (`C:\Users\ankul\.gemini\antigravity\brain\1f38b1fa-6ee7-4b6f-8086-2679505c5eb1\screenshots\`):

- **Before:**
  - `before_desktop_welcome.png` (clipped `City (e.g. Delhi NCR, Mumba` placeholder)
  - `before_desktop_bengaluru_search.png` (`4 jobs open around Bengaluru` showing Janakpuri Delhi NCR & Andheri East Mumbai + fake `Profile completeness: 67%`)
  - `before_mobile_welcome.png` (3-line wrapped `Find delivery jobs`, 2-line `Sign in`)
  - `before_mobile_home.png` (oversized unauthenticated blue hero showing `67%`, `0/20 Applied today`)
- **After:**
  - `after_desktop_welcome.png` (`1440x900` single-line header, unclipped `Enter city or area`, wide search bar, accurate trust labels)
  - `after_mobile_welcome.png` (`390x844` single-line header + hamburger menu, no illustration pushing jobs down)
  - `after_hindi_mobile_welcome.png` (`390x844` Hindi UI across header, hero, search, categories, jobs)
  - `after_anon_job_feed.png` (`390x844` logged-out `/` with `"Select your city or area"`, 0 fake metrics, clean location sub-bar)
  - `after_auth_worker_home.png` (`390x844` authenticated Vikram dashboard with `Dwarka, Delhi NCR`, `2 Applications`, `1 Interviews`, `Applied today: 0/20`, `3 jobs open in Delhi NCR`)
  - `after_bengaluru_search.png` (`1440x900` `/?city=Bengaluru` showing strictly `2 jobs open in Bengaluru`)
  - `after_delhi_ncr_search.png` (`1440x900` `/?city=Delhi NCR` showing strictly `3 jobs open in Delhi NCR`)
  - `after_no_results_state.png` (`1440x900` `/jobs?city=Jaipur` showing `"0 jobs open in Jaipur"`, `"No delivery jobs found in this area."`, and separated `"Delivery jobs in other cities"`)
  - `after_mobile_job_card.png` (`390x844` card hierarchy with `View Details` and `Apply Now` buttons)
  - `after_mobile_navigation.png` (`390x844` sticky 5-tab mobile bottom nav cleanly positioned)

---

## 5. Verification Results (Ran After Final Code Edits)

- **Location Filtering Tests (Unit + Live Local DB + Headless Chrome):**
  - `Bengaluru` & `Bangalore` alias -> `2 jobs open in Bengaluru` (`0` Delhi NCR, `0` Mumbai).
  - `Delhi NCR` -> `3 jobs open in Delhi NCR`; `Gurugram` / `Gurgaon` -> matches `Gurugram Sec 18` only.
  - `Mumbai` -> `1` Mumbai job only; `Jaipur` -> `0 jobs open in Jaipur` + honest empty state.
  - Refresh, browser Back, and Forward (`/?city=Bengaluru` <-> `/?city=Delhi%20NCR`) preserve URL filters accurately with zero stale results.
  - Pincode (`110075`, `560034`) & category + toggle filter combinations verified before ranking/pagination.
  - Paused, closed, and expired listings excluded; invalid/missing coordinates do not fabricate distances.
- **Authentication-State Tests:**
  - Unauthenticated `/` displays zero `Profile completeness`, zero `67%`, zero `Applications`/`Interviews`/`Applied today`, and no automatic `'Bengaluru'` default.
  - Login as `worker.local@fleetwala.test` shows Vikram's `Delhi NCR` data -> Logout removes all Vikram data -> Switching to `worker2.local@fleetwala.test` displays Meera's `Mumbai` data cleanly.
- **Translation Completeness Results:**
  - Switching English <-> Hindi translates header, hero, search controls, filters, cards, trust, How It Works, FAQ (`अक्सर पूछे जाने वाले सवाल`), and footer; persists across reload (`html lang="hi"`); leaves employer job titles/business names (`MetroDispatch Local`, `Two-Wheeler Parcel Rider — Dwarka Hub`) untranslated.
- **Responsive Viewport Matrix (`36 / 36` checks PASS):**
  - `320×568`, `360×780`, `390×844`, `414×896`, `768×1024`, `1024×768`, `1280×800`, `1440×900`, `1920×1080` tested on `/welcome` and `/` in both English and Hindi — `0` horizontal overflows (`scrollWidth <= innerWidth`), single-line `Sign in` / `साइन इन`, unclipped search input on desktop and mobile.
- **Build, Regression & Route Gates:**
  - Frontend `typecheck` (`tsc -p tsconfig.json --noEmit`): **PASS (0 errors)**
  - Backend `typecheck` (`tsc -p tsconfig.json --noEmit`): **PASS (0 errors)**
  - Automated unit & integration suite (`tsx --test src/lib/*.test.ts`): **115 / 115 PASS** (`4` suites, `0` failed, `0` skipped)
  - Vite production build (`vite build --config vite.config.ts`): **PASS** (`35.64s`)
  - Browser smoke test (`test:browser`): **16 / 16 PASS** (`0` console errors/exceptions)
  - Production SPA route test (`test:routes -- --serve-dist`): **39 / 39 SPA routes PASS**, **8 / 8 static assets PASS**, **4 / 4 missing asset/API exclusions PASS**
  - Bundle secret scan (`dist/public`): **0 real secret keys** (only `@supabase/supabase-js` client warning string `sb_secret_` check)
- **Local Environment Isolation Evidence:**
  - Headless Chrome network monitor logged **182** requests to `http://127.0.0.1:54321` and **0** requests to `jigbzsaaowtyaqhreplg.supabase.co`, with **0** uncaught page exceptions.

---

## 6. Remaining Non-Blocking Notes

- Corporate legal entity placeholders (`[OWNER ACTION REQUIRED]` in `legal.tsx`) remain intentionally marked pending public launch.
- Google OAuth, Razorpay/Cashfree billing, and MSG91 SMS OTP remain disabled in the isolated local environment; production Vercel/Render/Supabase/Name.com settings remain completely untouched.
