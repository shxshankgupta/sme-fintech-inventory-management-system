# StockPilot

StockPilot is a Next.js App Router inventory operations workspace for SMEs. It combines role-based access, transaction-safe stock changes, supplier purchase orders, audit logging, Stripe test-mode checkout, low-stock email delivery, reports, and AI-assisted product search.

## Features

- Server-side JWT authorization for every protected API route.
- Admin-only product creation, CSV bulk import, stock adjustments, purchase orders, reports, alerts, and stock history.
- User product browsing and purchase transaction history.
- MongoDB transaction-backed purchase-order receiving and customer sale stock deductions.
- `StockLog` audit records for imports, manual adjustments, purchases, and sales.
- Resend low-stock alert email delivery.
- Stripe Checkout for supplier purchase orders. Stock changes only after the verified webhook receives `checkout.session.completed`.
- Claude-powered natural-language product search with strict MongoDB filter allowlisting and safe fallback search.
- Responsive StockPilot UI with `next-themes` dark/light mode and Recharts reports.

## Requirements

- Node.js 18 or later.
- MongoDB Atlas or a local MongoDB replica set. Transactions are required for safe order receipt and stock operations.
- Optional service credentials for Stripe, Resend, and Anthropic.

## Setup

```bash
npm install
cp .env.example .env.local
npm run dev
```

Set the values in `.env.local`:

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | MongoDB replica-set or Atlas connection string. |
| `JWT_SECRET` | Long random secret used to sign sessions. |
| `ADMIN_REGISTRATION_KEY` | Required when registering an admin account. |
| `RESEND_API_KEY` | Resend API key for low-stock delivery. |
| `RESEND_FROM_EMAIL` | Verified Resend sender, for example `StockPilot <alerts@example.com>`. |
| `LOW_STOCK_EMAIL_TO` | Operations email recipient. |
| `STRIPE_SECRET_KEY` | Stripe test-mode secret key. |
| `STRIPE_PUBLISHABLE_KEY` | Stripe test-mode publishable key. |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret. |
| `ANTHROPIC_API_KEY` | Anthropic API key for AI search. |
| `ENABLE_PAYMENT_SIMULATION` | Set `true` only for local Stripe-free testing. |
| `NEXT_PUBLIC_ENABLE_PAYMENT_SIMULATION` | Set `true` only when the local UI should show simulation controls. |

## Seed demo data

```bash
npm run seed
```

The seed is idempotent. It keys demo data by SKU and does not duplicate existing products.

## CSV import

Admins can import a CSV from the Inventory tab, or send a multipart request to `POST /api/products/import` with a `file` field.

Required columns:

```text
name,price,stock,category,SKU,threshold
```

Optional columns:

```text
description,isActive
```

The API validates every row, skips invalid or duplicate SKUs, writes import audit logs, and returns inserted/skipped counts with row-level reasons.

## Stripe test mode

Create a draft purchase order in the Purchase orders tab, then select **Checkout with Stripe**. The order becomes `ordered`; it becomes `received` only after Stripe sends a valid `checkout.session.completed` webhook.

For local webhook forwarding:

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe
```

Copy the displayed signing secret into `STRIPE_WEBHOOK_SECRET`.

## RBAC verification

Start the app, sign in as a regular user, then supply that browser cookie to the direct API test:

```bash
STOCKPILOT_USER_COOKIE='inventory-platform-auth=YOUR_COOKIE_VALUE' npm run verify:rbac
```

The script directly calls `POST /api/products` and succeeds only when the server rejects the non-admin request with `401` or `403`.

## Key endpoints

| Endpoint | Access | Purpose |
| --- | --- | --- |
| `POST /api/products/import` | Admin | CSV import with validation and import logs. |
| `GET /api/stock-logs?productId=` | Admin | Recent product stock history. |
| `GET, POST /api/purchase-orders` | Admin | List and create supplier order drafts. |
| `PATCH /api/purchase-orders/:id` | Admin | Move an order to `ordered` or `received`. |
| `POST /api/checkout` | Admin | Create a Stripe Checkout Session for a draft purchase order. |
| `POST /api/webhooks/stripe` | Stripe | Verify checkout completion and receive stock. |
| `GET /api/reports/summary` | Admin | Inventory value, stock status counts, top products. |
| `POST /api/ai-search` | Authenticated | Natural-language product filtering with safe fallback. |

See [CHANGES.md](./CHANGES.md) for the security audit and implementation notes.
