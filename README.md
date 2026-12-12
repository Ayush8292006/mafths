# MAFTH — Multi-Vendor Marketplace

React + Vite frontend (`src/`) · Node/Express + Drizzle + MySQL 8 backend (`server/`) · Razorpay payments.

## Roles
| Role | How the account is created | Panel |
|---|---|---|
| Customer | registers on the login page | storefront |
| Vendor (partner) | applies on **Sell on MAFTH / Partner With Us** → Admin approves in *Vendor Applications* | `/partner` |
| Admin | **only** the Super Admin can create it (*Super Admin → Team & Staff → Add Admin*). Public sign-up can never create an Admin | `/admin` |
| Super Admin | only from the server (`create:superadmin` script below) | `/super-admin` |

A new Admin gets a one-time temporary password (emailed, or visible in `email_outbox` if SMTP is off) and must change it at first login. What an Admin can see is controlled in *Super Admin → Roles & Permissions*.

## Money rules (refunds & withdrawals)
* **Online orders:** when the customer cancels or returns, they choose **MAFTH Wallet** (instant) or the **original payment method** (card / UPI / netbanking — money goes straight back through Razorpay in 5–7 working days).
* **COD orders:** the refund always goes to the **MAFTH Wallet** (there is no online payment to reverse). The customer can then use *Wallet → Withdraw to Bank / UPI* and fill in bank details.
* **Admin one-click actions:** *Returns* → **Mark Received & Refund** (for online orders the admin may override the destination: customer's choice / original payment method / wallet); *Refunds* → **Retry** a failed refund; *Withdrawals* → **Approve & Transfer** a COD withdrawal.
* Rules are enforced on the server (`server/src/lib/refundPolicy.js`). `ALLOW_SOURCE_REFUND=false` switches off original-source refunds (also set `VITE_ENABLE_SOURCE_REFUND=false` before building the frontend). Direct bank refunds (`ALLOW_BANK_REFUND`) are off by default.
* **Withdrawals (COD refunds → bank/UPI):** the amount is held from the wallet at request time; admin opens *Withdrawals*, checks the details and clicks **Approve & Transfer**.
  * Only wallet money that came from COD refunds is withdrawable. Minimum `WITHDRAWAL_MIN_PAISE` (default ₹100). One open request per customer.
  * Reject / customer cancel / failed payout returns the money to the wallet automatically. Double clicks cannot pay twice.
  * `PAYOUT_PROVIDER=manual` (default): admin pays from their own bank/UPI app and pastes the UTR; one click marks it paid. `PAYOUT_PROVIDER=razorpayx`: automatic payout via RazorpayX (needs a RazorpayX account + funded balance; **not tested against the live API**).
  * Bank details are AES-256-GCM encrypted (`BANK_DATA_KEY`), masked everywhere, and every reveal by staff is written to the Activity Log.
  * The *withdrawals* permission is OFF for Admins by default; the Super Admin enables it in Roles & Permissions.

## Returns (Flipkart-style)
Customer requests a return → admin **Approve** → **Schedule Pickup** → **Mark Picked Up & Refund (1 click)** → later **Mark Received at Warehouse** (restock).
* **No money moves before the item is picked up.** The server refuses to refund (or mark received) on a return that has not been picked up (`409 PICKUP_REQUIRED`).
* The refund starts at *picked up*, to the destination the customer chose (Wallet, or the original payment method for online orders; COD = Wallet, then bank withdrawal). A refund is created once only.
* The customer sees a tracking timeline on **My Returns** (Return requested → approved → pickup scheduled → picked up → refund initiated → refund completed) with a message at every step, the line "Your refund will be initiated only after the item is picked up" until pickup, and an email at each stage. They can cancel the return until pickup.

## Local development
```bash
npm run install:all
cp server/.env.example server/.env      # fill values; BANK_DATA_KEY: openssl rand -hex 32
npm run db:reset                        # migrate + DEMO seed (dev only)
npm run dev                             # web :3000 + api :4000
npm run test:api                        # needs MySQL (see docker-compose.yml)
npm run test:e2e                        # Playwright
```
Demo logins exist only after the dev seed (`server/src/db/seed.js`); they use publicly known passwords and **must never exist in production**.

## Production checklist
1. MySQL 8 database + `server/.env` with `NODE_ENV=production`. The server refuses to start with weak/default secrets, `COOKIE_SECURE!=true`, a non-https `FRONTEND_ORIGIN`, or the sample `BANK_DATA_KEY`.
2. Generate fresh secrets: `openssl rand -hex 32` for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (different), `BANK_DATA_KEY`, `RAZORPAY_WEBHOOK_SECRET`.
3. Live Razorpay keys (`RAZORPAY_MODE=live`, `rzp_live_…`) and the webhook URL `https://<api>/api/payments/webhook`.
4. Real SMTP (`SMTP_HOST/USER/PASS`). Without it, password-reset / temp-password / withdrawal emails only land in `email_outbox`.
5. `npm --prefix server run db:migrate` → `npm --prefix server run db:seed:base` (permissions, cancel/return reasons, categories — **no demo users**).
6. First Super Admin: `SUPER_ADMIN_EMAIL=you@domain.com SUPER_ADMIN_PASSWORD='Str0ng#Pass123' npm --prefix server run create:superadmin` (must change password at first login).
7. `npm run build`, serve `dist/` over HTTPS, reverse-proxy `/api` to the server.
8. Never ship or share `server/.env`.

## Influencer tracking
Admin / Super Admin → **Influencers**: create a link/code, see visits, orders and net revenue per influencer. Attribution is browser based (30-day cookie, last click wins); an order placed from a different device is not attributed.

## Tests
`server/test/*` (API, includes `refund-policy` and `withdrawals`) and `e2e/*` (Playwright). `postman/ROUTES.md` lists the API.
