# SpotMe — Fitness Coaching Web Application (PWA + Trainer Dashboard)

SpotMe is a responsive, production-ready fitness coaching web application for both desktop and mobile. Trainers invite clients with single-use hashed invitation tokens, build versioned workout plans, review logged workouts against prescribed targets, leave coaching feedback, maintain private notes, and manage availability and appointments. Clients follow assigned plans, log sets/reps/RPE/duration/distance with one-handed mobile ergonomics, offline autosave retry, and rest timers, track progress and PRs, and book available sessions.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Radix UI / shadcn patterns, React Router v7, TanStack Query, React Hook Form + Zod, Recharts, `@dnd-kit`, `date-fns` + `date-fns-tz`, `vite-plugin-pwa`, Lucide icons
- **Backend:** Supabase PostgreSQL 17, Supabase Auth, Row-Level Security (RLS), Storage, Edge Functions (Deno)
- **Testing:** Vitest, React Testing Library, Playwright (desktop + mobile), PostgreSQL RLS & concurrency test suite

---

## Official Branding Assets

Supplied official assets are preserved under `public/branding/`:
- `public/branding/splash-logo.webp` — Orange rounded-square smiling dumbbell icon (used for app icons, favicon, PWA icons, splash loader, and lockup)
- `public/branding/splash-wordmark.webp` — Navy "Spot" + orange "Me" wordmark (used on auth, onboarding, invitation acceptance, navigation, and transactional emails; automatically placed in a light container on dark surfaces for contrast)
- Derived icons in `public/icons/` (`192x192`, `512x512`, maskable `192x192` & `512x512`, `apple-touch-icon.png`, favicons)

Primary sampled orange token: `#E7480E` (hover `#CF3E0A`, soft `#FFF0E8`), Navy `#0F172B`.

---

## Local Setup

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
Fill in your Supabase project URL and **publishable** key (`VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`). Never put `service_role` keys in client `.env` files.

### 3. Set up Supabase database & seed data

**Option A — Supabase CLI (Local Docker)**
```bash
supabase start
supabase db reset   # Applies all migrations in supabase/migrations/ + supabase/seed.sql
```

**Option B — Hosted Supabase Project**
```bash
supabase link --project-ref <your-project-ref>
supabase db push
psql "$DATABASE_URL" -f supabase/seed.sql
```

Migrations included in `supabase/migrations/`:
1. `20261226000001_initial_schema.sql` — Tables, UUIDs, FK indexes, `pgcrypto` + `btree_gist`, role-escalation guard trigger, and atomic appointment overlap exclusion constraints (`EXCLUDE USING gist`).
2. `20261226000002_rls_policies.sql` — RLS enabled on every public table enforcing active trainer-client links, trainer-only private notes, and tenant isolation.
3. `20261226000003_rpc_functions.sql` — Transactional RPCs for single-use SHA-256 hashed invitations, plan assignment, immutable workout prescription snapshots, PR detection, and atomic availability-enforced booking/rescheduling/cancellation.

### 4. Deploy Edge Functions (Transactional Email, Reminders & Account Deletion)
```bash
supabase secrets set \
  RESEND_API_KEY=re_... \
  EMAIL_FROM="SpotMe <noreply@yourdomain.com>" \
  APP_PUBLIC_URL="https://your-domain.com" \
  CRON_SECRET="$(openssl rand -hex 32)"

supabase functions deploy send-transactional-email
supabase functions deploy process-reminders --no-verify-jwt
supabase functions deploy delete-account
```
Schedule `process-reminders` every 15 minutes via Supabase Cron (`pg_cron` + `pg_net`) passing header `x-cron-secret: <CRON_SECRET>` to deliver deduplicated 24-hour and 1-hour appointment reminders.

### 5. Run the development server
```bash
npm run dev
```

---

## Verification & Tests

```bash
# TypeScript typecheck
npm run lint

# Unit & component tests (units, volume formula, DST slot generation, branding, offline queue)
npm test

# Production build + PWA service worker bundle
npm run build

# End-to-end Playwright suite (Desktop Chrome + Pixel 7 mobile)
npx playwright install chromium
npm run test:e2e

# PostgreSQL RLS, role-escalation, invitation single-use, and atomic overlap exclusion tests
DATABASE_URL="postgres://..." npm run test:rls
```

---

## Deployment (Cloudflare Pages or Vercel)

- **Build command:** `npm run build`
- **Output directory:** `dist`
- **SPA fallback:** Configure `/* -> /index.html` (200) for client-side React Router routes (`/invite/:token`, `/trainer/*`, `/client/*`).
- **Environment variables:** Set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_APP_URL` in your hosting dashboard, and add your production domain to Supabase Auth → URL Configuration → Redirect URLs.
