# AGENTS.md
This file provides guidance to Codex (Codex.ai/code) when working with code in this repository.

## Project Overview

This is a Next.js website for Enconvo, built with Tailwind CSS and deployed as a static site. The site includes authentication, payment processing via Stripe, and user management features.

## Design System

UI changes must read [`../DESIGN.md`](../DESIGN.md) first and keep marketing,
auth, payment, and account surfaces aligned with the Enconvo Crystal language.
Continue using Tailwind and the existing CSS variables, but map new colors,
radius, spacing, controls, and interaction states back to `DESIGN.md` instead of
introducing one-off page palettes.

## Commands

### Development
```bash
npm install          # Install dependencies
npm run dev          # Start development server (http://localhost:3000)
npm run build        # Build for production
npm start           # Start production server
npm run lint        # Run ESLint
```

### Alternative Package Manager
This project supports both npm and pnpm (pnpm-lock.yaml present).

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
- **Deployment**: Static export (out/ directory)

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

### Payment Integration

Stripe integration includes:
- Checkout sessions for cloud points purchase
- Customer management with Supabase user linking
- Webhook handling for payment events (`src/pages/api/subscription/webhook.ts`)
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
- `STRIPE_SECRET_KEY`
- `NEXT_PUBLIC_SITE_URL`

### Static Export

The project builds to a static export in the `out/` directory, suitable for deployment on static hosting platforms.
