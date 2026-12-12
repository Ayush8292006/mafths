# MAFTH - Deploy guide (Vercel = frontend, Render = backend, external MySQL)

## 0. Pehle: MySQL 8 database (Render me MySQL nahi milta)
Free/cheap options: Aiven, TiDB Cloud, Railway etc. Connection string lo:
`mysql://USER:PASS@HOST:PORT/DBNAME`  (agar provider SSL maange: `...DBNAME?ssl={"rejectUnauthorized":true}`)

## 1. Backend -> Render
1. Poora project GitHub repo me push karo (frontend + server dono, ek hi repo; demo seed `src/data` use karta hai).
2. Render -> New -> Blueprint -> repo select (render.yaml auto-detect). Ya manual Web Service:
   Root Directory `server`, Build `npm ci`, Start `npm run start:render`, Health check `/api/health`, env `NODE_VERSION=22.12.0`.
3. Environment variables (Render dashboard):
   - `DATABASE_URL`  = MySQL string (upar)
   - `FRONTEND_ORIGIN` = Vercel URL (https:// wala, bina trailing slash) e.g. `https://mafth.vercel.app`
   - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (test keys `rzp_test_...` chalegi), `RAZORPAY_WEBHOOK_SECRET` (koi bhi 32+ char random)
   - JWT_ACCESS_SECRET / JWT_REFRESH_SECRET / BANK_DATA_KEY = blueprint khud generate karta hai (manual deploy me `openssl rand -hex 32` se banao)
   - Client demo ke liye products/demo users chahiye: `ALLOW_DEMO_SEED=true` (sirf pehli baar EMPTY DB par load hota hai). Real launch par `false`.
4. Deploy ke baad `https://<render-app>.onrender.com/api/health` -> `{"ok":true}` aana chahiye.
   (Free plan par 15 min idle ke baad sleep hota hai; pehli request 30-50 sec leti hai.)
5. Real Super Admin (production):
   `SUPER_ADMIN_EMAIL=you@x.com SUPER_ADMIN_PASSWORD='Str0ng#Pass123' npm --prefix server run create:superadmin`

## 2. Frontend -> Vercel
1. `vercel.json` me `YOUR-RENDER-APP.onrender.com` ko apne Render URL se badlo (sirf 1 line). Commit/push.
2. Vercel -> Import repo -> Framework Vite (root directory = repo root). Build `npm run build`, output `dist` (vercel.json me already hai).
3. Koi env var zaroori nahi. `/api/*` calls Vercel se Render par proxy hoti hain (isliye login cookie sahi chalti hai).
4. Render me `FRONTEND_ORIGIN` ko final Vercel URL par set karo (custom domain lagao to wahi).

## Demo logins (sirf ALLOW_DEMO_SEED=true par)
customer `kabir.mehta@mafth.in` / `Customer@12345` - admin `admin@mafth.in` / `Admin@12345`
vendor `vendor@mafth.in` / `Vendor@12345` - super admin `superadmin@mafth.in` / `Super@12345`

## Notes
- Render free disk ephemeral hai: support tickets ke uploaded attachments redeploy par ud jate hain.
- Razorpay webhook: `https://<render-app>.onrender.com/api/payments/webhook`
