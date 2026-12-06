# AGENTS.md
This file provides guidance to Codex (Codex.ai/code) when working with code in this repository.

## Project Overview

This is a Next.js website for Enconvo, built with Tailwind CSS and served from Cloudflare Workers (see Deployment). The site includes authentication, payment processing via Stripe, and user management features.

## Design System

UI changes must read [`../DESIGN.md`](../DESIGN.md) first and keep marketing,
auth, payment, and account surfaces aligned with the Enconvo Crystal language.
Continue using Tailwind and the existing CSS variables, but map new colors,
radius, spacing, controls, and interaction states back to `DESIGN.md` instead of
introducing one-off page palettes.

## Commands

### Development
```bash
pnpm install         # Install dependencies (pnpm only: pnpm-lock.yaml is the lockfile)
pnpm run dev         # Start development server (http://localhost:3000)
pnpm run build       # Build for production
pnpm start           # Start production server
pnpm run lint        # Run ESLint (flat config in eslint.config.mjs)
```

### Package Manager
The project uses pnpm, at the version `packageManager` in `package.json` pins (Corepack picks
it up). Commit `pnpm-lock.yaml` with every dependency change and keep it in sync:
`pnpm install --frozen-lockfile` must pass. Don't add a `package-lock.json`.

## Architecture

### Tech Stack
- **Framework**: Next.js 15.5 (pages router) with React 18. Keep `@types/node` in
  devDependencies: without it `next build` stops in CI, or installs it mid-build and
  fails prerendering with "NextRouter was not mounted"
- **Styling**: Tailwind CSS with Headless UI components
- **Authentication**: Supabase Auth
- **Payments**: Stripe integration
- **Database**: Supabase (PostgreSQL)
- **State Management**: React state + Supabase client
- **Deployment**: Cloudflare Workers, built by `@opennextjs/cloudflare` (see Deployment)

### Key Directories

- `src/pages/` - Next.js pages and API routes
- `src/components/` - Reusable React components and UI components
- `src/lib/` - Shared utilities and configurations
- `src/utils/` - Utility functions including Supabase helpers
- `src/styles/` - Global styles (Tailwind CSS)
- `src/images/` - Static images and assets
- `public/` - Public static assets

### Authentication Architecture

The app uses dual Supabase client setup:
- `src/lib/supabase.js` - Legacy client using `@supabase/auth-helpers-nextjs`
- `src/utils/supabase/client.ts` - New client using `@supabase/ssr`

`withAuth` (`src/utils/auth.ts`) guards the signed-in payment routes. It answers 401 only when
Supabase Auth refuses the session, and 503 with `reason: "auth_unavailable"` when Supabase Auth
itself fails: pages send a 401 to /login, which a signed-in visitor can't get past during an
outage.

Never await a Supabase auth call inside an `onAuthStateChange` callback. The client holds its
lock while the callbacks run, so `getSession()` and the rest wait on that lock for good, and
every later auth call on the page waits behind them. /register opened the app from its callback
this way, and Open Enconvo went dead in a browser that was already signed in. Start such work
after the callback returns (`setTimeout`), as /register does (`openAppByItself`).

### Payment Integration

Stripe integration includes:
- Checkout sessions for cloud points purchase
- Customer management with Supabase user linking
- Stripe's webhook goes to the API Worker (`api.enconvo.com/webhooks/stripe`,
  `envonvo.api.workers/src/controller/stripe_webhook.ts`), not to this site
- Billing portal management (`src/pages/api/subscription/billing_portal.ts`). One email can hold
  several Stripe customers; the page opens the one whose subscription is charging
  (`src/lib/billing-customer.ts`), as the API Worker's route for the app does
- The pricing cards and the comparison table start checkout through `src/lib/plan-checkout.ts`.
  When checkout doesn't open, the card or column says so at the head of the note under the
  button that was pressed (`CheckoutFailed` in `src/components/Pricing.tsx`), and the same
  button tries again with the same tier, period and seats. The line lives in the note because
  the button and the note are subgrid rows the cards and the columns share. A 401 is not a
  failure to try again: the page drops the refused session and goes to /login with the plan to
  come back to
- The Cloud points page (`src/pages/cloud-points.tsx`) starts a pack's checkout the same way
  (`startCheckout` with the `cloud_points` placement), with the failure line under the pack's
  button. A checkout that didn't open is said on the page, never in an `alert()`
- A page says a failure where it happened, in the page's language, never in a browser dialog
  (`alert()`, `confirm()`, `prompt()`): `scripts/failure-lines.test.mjs` fails on one anywhere
  under `src/`. A hand-off to the app that opened nothing (`NativeRouter.openApp`,
  `src/utils/app/native_router.ts`) answers the line and why; the page keeps the line in
  `openError` and shows it through `t()` under its Open Enconvo button (`LoginSuccess`,
  `PaySuccess`, /account), and the helper records the GA4 event `open_app_failed` with that
  `reason` (`network`, `handoff`, `account_blocked` or `server`). A line the app can answer
  goes into every catalog under `src/i18n/messages/`
- A buyer who has to sign in first comes back to the same purchase: `purchaseReturnUrl`
  (`src/lib/auth-flow.ts`) writes the plan, the Teams seats and the own-code choice into the
  sign-in `returnUrl`, and `ResumeCheckout` opens checkout with them once signed in. Add a
  choice Pricing sends to checkout there too, or sign-in drops it

### Component Structure

- UI components use Tailwind CSS classes
- Form components in `src/components/` for auth flows
- Feature-specific components for different sections
- Radix UI primitives for accessible components

### API Routes

Located in `src/pages/api/`:
- `subscription/` - Stripe payment handling
- `user-info.js` - User data management

### Environment Variables

Required environment variables:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`
- `NEXT_PUBLIC_SITE_URL` (`https://www.enconvo.com`)
- `STRIPE_SECRET_KEY` (server only)

The `NEXT_PUBLIC_*` values are baked into the build: put them in `.env.production.local` (not
committed) before building. `STRIPE_SECRET_KEY` is a secret of the Worker
(`npx wrangler secret put STRIPE_SECRET_KEY`), never in the build.

## Deployment

Since 2026-12-06 the site runs on Cloudflare Workers (the `enconvo-website` Worker) instead of
Vercel. `wrangler.jsonc` holds the Worker and its addresses: www.enconvo.com, enconvo.com,
www.enconvo.ai and enconvo.ai through Worker routes, and test.enconvo.com, which search engines
skip, as a custom domain. `worker.ts` is the entry: it sends the .ai addresses on to
https://www.enconvo.com (301, except what a flow begun there still needs), http:// and enconvo.com on
to https://www, then hands the request to the Next.js server.

```bash
npx opennextjs-cloudflare build    # next build, then the Worker in .open-next/
npx opennextjs-cloudflare deploy   # upload it, fill the R2 page cache, update the routes
```

- A push doesn't deploy: run both commands. Vercel may still build each push, but it serves no
  address any more.
- The site's DNS records in Cloudflare stay proxied (orange cloud). They still name Vercel, but
  the routes hand every request to the Worker first. To hand an address back to Vercel, set its
  record to DNS only (grey cloud): in the dashboard, or with Cloudflare's `cf` CLI
  (`npx cf dns records list -z <zone>` for the record id, then
  `npx cf dns records edit <id> -z <zone> --body '{"proxied":false}'`). Wrangler's login can't
  change DNS records; `cf auth login` can.
- On Cloudflare (OpenNext), middleware gets the address with the visitor's cookie language
  already added, so locale-sensitive redirects live in `next.config.js` with `locale: false`.
  A `getServerSideProps` `notFound` renders a bare page, so pages return `notFoundPage()`
  (`src/i18n/server.ts`) and render `NotFoundView` instead.
- Images are served as they are (`images.unoptimized`): Workers has no resizing service built in.
- Caching: `public/` and `/_next/static/` are served before the Worker runs, so their
  `Cache-Control` comes from `public/_headers`, not `next.config.js`. Rendered pages live in R2
  with a copy in each data center's cache, and a page's background render after its hour runs in
  the `DOQueueHandler` Durable Object (`open-next.config.ts`, `wrangler.jsonc`).
