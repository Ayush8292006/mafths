# MAFTH – changes in this build

## Fixes / features
1. **Returns (Flipkart-style)** – refund is created ONLY after the item is picked up (already enforced in
   `server/src/routes/adminLifecycle.js`). Order Detail page now shows a live return status under each item
   (requested / approved / pickup scheduled / refund initiated / refund completed) with the note
   "Your refund will be initiated only after the item is picked up". Refund Tracker shows friendly labels.
   -> `src/pages/store/OrderDetailPage.jsx`
2. **Header crash for logged-out users** (`Cannot read properties of null (reading 'name')`) fixed.
   -> `src/components/storefront/Header.jsx`
3. **Profile header** – broken avatar replaced with initials circle; empty tier badge hidden;
   "Member since" now filled (server sends `createdAt`).
   -> `src/pages/store/ProfilePage.jsx`, `src/store/useAuthStore.js`, `server/src/routes/auth.js`
4. **Checkout 401** – expired session now redirects to `/login?next=/checkout` instead of showing an error.
   -> `src/pages/store/CheckoutPage.jsx`

## After unzipping
- Log out once and log in again so "Member since" fills in.

## Run locally (Windows PowerShell)
```
docker compose up -d          # MySQL on port 3307 (this was why db:reset / tests failed: ECONNREFUSED)
npm run install:all
copy server\.env.example server\.env
npm run db:reset
npm run dev
```

## Login fixes (round 2)
- Login page now honours `?next=/checkout` – after login the customer returns to checkout (same-site paths only).
- Added `autocomplete` attributes to email / password inputs (removes the Chrome DOM warning).
- If login says "Invalid email or password" for an account you created earlier: `npm run db:reset` wipes all users.
  Register again at /login (Create account), or use the seeded demo customer:
  `kabir.mehta@mafth.in` / `Customer@12345`  (also `isha@mafth.in`, same password).
  Staff: `admin@mafth.in` / `Admin@12345`, `vendor@mafth.in` / `Vendor@12345`, `superadmin@mafth.in` / `Super@12345`.

## Session / checkout 401 fix (round 3)
Root cause (reproduced): refresh tokens rotate, and the app fired several refreshes in parallel with the SAME cookie
(app bootstrap `refreshSession` + 401-retry from the checkout page's parallel requests). The loser got 401 AND the
server cleared the cookie, wiping the winner's fresh cookie -> session dead -> `create-order 401` -> login page loop.
- `src/lib/api.js`: `refreshAccessToken` is exported and single-flight; a 401 retries with the newer token if another
  request already refreshed.
- `src/store/useAuthStore.js`: `refreshSession` uses the shared single-flight refresh.
- `server/src/routes/auth.js`: a failed refresh no longer clears the cookie.
- Backend tests: 61 pass; 2 pre-existing failures unrelated to this work
  (razorpay-guards "live with non-live key" message text; refund-policy "admin cancel with BANK" – COD orders are coerced to WALLET).
After updating: hard refresh (Ctrl+Shift+R), log out and log in once.
