# FleetWala 2.0 — Design System & Responsive Layout Specification

**Document:** `docs/v2/03-design-system-and-responsive-layouts.md`  
**Date:** 2026-12-01  
**Branch:** `fleetwala-v2-delivery-rebuild`

---

## 1. Visual Design System
FleetWala 2.0 replaces generic decorative templates with a crisp, utilitarian **light-first logistics marketplace aesthetic** legible on budget Android screens in outdoor daylight as well as desktop recruiter monitors:

- **Primary Brand Color (`--primary`):** Deep Royal Blue (`hsl(224 72% 36%)` / `#1A419E`) — high contrast (`>= 7:1` with white text) for primary CTAs, active tabs, and role selection.
- **Secondary Accent (`--accent` / `--signal`):** Logistics Teal (`hsl(174 72% 29%)` / `#157F73`) — trustworthy delivery/verified accent, fuel/EV allowance chips, and positive match indicators.
- **Semantic Status Palette:**
  - **Success (`--signal`):** Emerald/Teal `#157F73` (`Verified`, `Published`, `Hired`, `Joined`, `Free to Apply`)
  - **Warning (`--plate` / Amber):** Warm Amber `#D97706` (`Pending Review`, `Under Review`, `Expiring Soon`, `Info Required`)
  - **Error (`--destructive`):** Crisp Red `#DC2626` (`Rejected`, `Paused`, `Fraud Warning`, `Validation Error`)
- **Neutral Surfaces:** Soft neutral off-white canvas (`#F7F8FA` / `hsl(220 20% 97%)`), pure white elevated cards (`#FFFFFF`), 1px hairline borders (`#E2E8F0`), deep charcoal ink (`#0F172A`), muted slate secondary text (`#475569`).
- **Typography:**
  - Display headings: `Bricolage Grotesque` / `DM Sans` with `Noto Sans Devanagari` fallback so Hindi labels render cleanly without clipping.
  - UI & body: `DM Sans`, system sans-serif, crisp `14px`–`16px` readable copy.
  - Tabular numbers & IDs: `JetBrains Mono` / `tabular-nums` for monthly/daily/per-order salary numbers and anonymous candidate IDs.
- **Anti-Clutter Rules:** Maximum 4 core signal chips per job card, `44px+` minimum mobile touch targets, zero multi-stop gradients inside dashboards, zero fake charts or synthetic stat counters, crisp loading skeletons, actionable empty states.

---

## 2. Responsive Breakpoints & Navigation Architecture
Tested across `320px`, `360px`, `390px`, `414px`, `768px`, `1024px`, `1280px`, `1440px`, and `1920px` with zero horizontal overflow:

| Role | Mobile (`< 768px`) | Tablet & Desktop (`>= 768px` / `1024px+`) |
|---|---|---|
| **Public Visitor** | Clean header (`FleetWala` + Sign in + EN/HI toggle), full-width search bar, stacked cards, sticky CTA where relevant. | Multi-column hero + city/category quick links + structured real-job showcase + clean footer. |
| **Worker** | Compact top bar (`Logo · Selected City/Locality · Bell · EN/HI`) + fixed safe-area bottom nav (`Home`, `Find Jobs`, `Applications`, `Messages`, `Profile`) + `pb-24` clearance so no CTA is hidden. | Compact top header + workspace sidebar + split job-list & job-detail experience (`lg:grid-cols-[1fr_420px]` optional quick preview or full detail route). |
| **Employer** | Compact top bar (`Logo · Org Status · Post Job CTA`) + fixed safe-area bottom nav (`Overview`, `Jobs`, `Applicants`, `Messages`, `More` drawer for Candidates/Interviews/Billing/Team/Company/Help). | Persistent collapsible desktop recruiter sidebar (`Overview`, `My Jobs`, `Applicants`, `Find Candidates`, `Interviews`, `Messages`, `Notifications`, `Billing`, `Team`, `Company Profile`, `Settings`, `Help`) + compact desktop tables (`overflow-x-auto`) + detail panels. |
| **Admin** | Mobile-accessible header + horizontal quick-nav pill bar for urgent employer/job/report moderation. | Desktop-first operations console (`Overview`, `Workers`, `Employers`, `Job Moderation`, `Applications`, `Reports & Fraud`, `Support`, `Billing`, `Platform Config`, `Audit Log`). |
