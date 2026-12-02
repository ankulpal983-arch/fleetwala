# FleetWala 2.0 — Accessibility, Mobile & Bilingual UX

## 1. Bilingual EN / हिन्दी (`src/lib/i18n.tsx`)
- Root `<I18nProvider>` wraps the entire React tree in `src/App.tsx`, persisting user selection in `localStorage` and setting `<html lang="en|hi">`.
- `LanguageSwitch` button sits in the public landing header, auth headers, onboarding headers, and authenticated `Shell` top bar.
- Taxonomy labels (`deliveryCategoryLabel`, `employmentTypeLabel`, `deliveryModeLabel`) support natural English and Hindi script (`Noto Sans Devanagari` font loaded in `index.html`).

## 2. Responsive Mobile-First & Desktop Patterns
- Supports viewports from `320px` (compact Android phones) through `1920px` desktops.
- Worker mobile navigation uses a sticky 5-item bottom bar (`Home | Jobs | Applied | Chat | Profile`); Employer mobile navigation uses `Overview | Jobs | Applicants | Chat | More` slide-over sheet (`Shell`).
- Complex desktop tables (`EmployerJobs`, `EmployerApplicants` Kanban) switch to stacked mobile cards or horizontally scrollable Kanban columns so pages do not overflow horizontally at `320px–414px`.
- `JobDetail` pins a sticky Apply & Bookmark bar above the mobile bottom navigation bar (`bottom-16 md:hidden`).

## 3. Accessibility Practices
- Semantic landmarks (`<header>`, `<nav>`, `<main>`, `<aside>`, `<footer>`) and `<dl>/<dt>/<dd>` spec pairs.
- Interactive controls use accessible `<button>`/`<Link>` semantics, `aria-label` on icon-only controls, `aria-pressed` on filter toggles, `role="status"` / `aria-live="polite"` on alerts and chat streams, and visible primary focus rings.
