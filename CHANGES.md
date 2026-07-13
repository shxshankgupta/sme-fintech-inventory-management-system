# StockPilot Change Log

## July 13, 2026: Full Feature Verification Pass & Bug Fixes

- **Tested**: RBAC authorization, CSV bulk import, Purchase Order checkout (Stripe webhook simulation), Low-stock alerts (Resend notifications), Dark/light theme persistence, and Reports chart rendering.
- **Fixed CSV Import**: Discovered and resolved a parsing error in `sample-products.csv` where unquoted commas in rows 5 and 9 descriptions (`A4 Copier Paper Ream` and `Cable Tie Pack 200mm`) caused inconsistent column parsing failures.
- **Fixed Alerts**: Configured missing `RESEND_FROM_EMAIL` and `LOW_STOCK_EMAIL_TO` variables in `.env.local` to restore low-stock email triggers.
- **Stripe & PO Flow**: Verified checkout webhook processing successfully moves draft purchase orders to `received` status, increments product stock levels, and generates audit stock log entries.

## July 13, 2026: AI Search Swapped to Groq

- Swapped the AI search backend from Anthropic (`@anthropic-ai/sdk`) to Groq (`groq-sdk`).
- Switched the route handler at `POST /api/ai-search` to use Groq's `llama-3.3-70b-versatile` model.
- Reason: Cost savings and accessibility. Groq's free tier eliminates the need for a funded Anthropic API account during local development and demonstration.
- Handled potential markdown code fences from the model output prior to JSON parsing.
- Kept request/response payload signatures, validation constraints, and safe fallback text search behaviors exactly the same.

## Phase 1: Security audit

### Findings

- All existing data-mutating API handlers enforce identity and role authorization on the server using `requireAuth`, which verifies the signed HTTP-only JWT and reloads the user from MongoDB.
- `POST /api/products`, `PATCH /api/products/:id`, and alert mutations require the `admin` role and return `401` when no valid session is present or `403` when the user role is not authorized.
- `POST /api/transactions` requires an authenticated user. This is intentional because both `user` and `admin` roles are allowed to run the existing purchase simulation.
- No existing mutation derives an authorized role from request JSON or query parameters.

### Verification

Run the application, sign in as a non-admin user, copy the `inventory-platform-auth` cookie value, then run:

```bash
STOCKPILOT_USER_COOKIE='inventory-platform-auth=YOUR_COOKIE_VALUE' \
node scripts/verify-rbac.js
```

The script directly posts to `/api/products`, bypassing the UI, and exits successfully only when the server returns `401` or `403`.

### Runtime verification note

- A live registration attempt on July 12, 2026 reached the local Next.js route, but the configured MongoDB Atlas cluster rejected this machine because its IP address is not allowlisted. The request did not create a test user. Add the development IP to the Atlas access list, then run `npm run verify:rbac` with a normal-user cookie to complete the database-backed check.

### Assumptions

- MongoDB is deployed as a replica set (or Atlas) because stock operations use MongoDB transactions.
- The existing JWT cookie auth remains the project authentication mechanism; NextAuth is not installed in this repository.

## Phase 2: Backend operations

- Added admin-only CSV import at `POST /api/products/import`. It validates rows with Zod and the Product Mongoose schema, skips duplicates/invalid rows, writes import stock logs, and returns an insertion summary.
- Added idempotent `scripts/seed.js`, keyed by SKU. Run `npm run seed` or `node scripts/seed.js` to load demo inventory without duplicates.
- Added `StockLog` for all stock-changing operations: initial product stock, CSV imports, manual adjustments, sales, and received purchase orders. Admin history is available through `GET /api/stock-logs?productId=...`.
- Added `PurchaseOrder` lifecycle support: draft, ordered, and received. Receiving is transaction-safe, increases stock, creates `StockLog` entries, and refreshes low-stock alerts.
- Added Resend low-stock email delivery. Email delivery is intentionally skipped when the Resend key/sender/recipient are not configured, so local development remains usable.
- Added Stripe Checkout creation at `POST /api/checkout` and verified webhook handling at `POST /api/webhooks/stripe`. Inventory is increased only after `checkout.session.completed` or the explicit dev-only simulation path completes.
- Added admin reports at `GET /api/reports/summary` and authenticated Claude-backed natural language product search at `POST /api/ai-search`. Model output is parsed as JSON and constrained to an allowlisted MongoDB filter grammar; invalid output falls back to safe text search.

## Phase 3: Interface system

- Replaced the previous single-theme treatment with `next-themes` and CSS variable tokens for dark and light themes.
- Added StockPilot navigation, report charts, AI search, CSV import controls, stock-log history, and purchase-order lifecycle controls.
- Accent color is indigo and status treatment always includes readable text labels in addition to color.

## Additional assumptions

- Stripe Checkout is used for supplier purchase orders, not customer sales. Customer-facing product purchases remain in the transaction ledger.
- Set both simulation flags to `true` only for local development. The server enforces `ENABLE_PAYMENT_SIMULATION`; the public flag only controls whether the UI exposes the controls.
