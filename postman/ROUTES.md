# MAFTH API Routes & Postman Reference

## Deterministic Run Sequence
1. `npm run db:reset`
2. Start API: `npm --prefix server run start`
3. Run collection: `npx newman run postman/MAFTH.postman_collection.json -e postman/MAFTH.local.postman_environment.json`

| Folder | Name | Method | Full URL | Auth/role | Purpose | Body fields |
|---|---|---|---|---|---|---|
| 00 Health | GET /api/health - Health check | GET | {{baseUrl}}/api/health | Public | Role: Public. Verify API is up | - |
| 01 Auth | POST /api/auth/register - Register customer | POST | {{baseUrl}}/api/auth/register | Public | Role: Public. Register new customer | name, email, phone, password |
| 01 Auth | POST /api/auth/login - Login Customer (Kabir) | POST | {{baseUrl}}/api/auth/login | Public | Role: Public. Seeded customer login | email, password |
| 01 Auth | POST /api/auth/login - Login Vendor | POST | {{baseUrl}}/api/auth/login | Public | Role: Public. Seeded vendor login | email, password |
| 01 Auth | POST /api/auth/login - Login Admin | POST | {{baseUrl}}/api/auth/login | Public | Role: Public. Seeded admin login | email, password |
| 01 Auth | POST /api/auth/login - Login Super Admin | POST | {{baseUrl}}/api/auth/login | Public | Role: Public. Seeded super admin login | email, password |
| 01 Auth | GET /api/auth/me - Get current user | GET | {{baseUrl}}/api/auth/me | Public | Role: Any authenticated. Uses customerToken | - |
| 01 Auth | POST /api/auth/refresh - Refresh access token | POST | {{baseUrl}}/api/auth/refresh | Public | Role: Public. Uses httpOnly mafth_rt cookie |  |
| 01 Auth | POST /api/auth/forgot-password - Forgot password | POST | {{baseUrl}}/api/auth/forgot-password | Public | Role: Public. Queues reset email | email |
| 01 Auth | POST /api/auth/reset-password - Reset password (invalid token sample) | POST | {{baseUrl}}/api/auth/reset-password | Public | Role: Public. Requires valid reset token | token, password |
| 01 Auth | POST /api/auth/logout - Logout | POST | {{baseUrl}}/api/auth/logout | Public | Role: Public. Revokes refresh cookie |  |
| 02 Public catalog | GET /api/catalog/categories - List categories tree | GET | {{baseUrl}}/api/catalog/categories | Public | Role: Public.  | - |
| 02 Public catalog | GET /api/catalog/products - List products with filters | GET | {{baseUrl}}/api/catalog/products?pageSize=20 | Public | Role: Public.  | - |
| 02 Public catalog | GET /api/catalog/products/{{productSlug}} - Get product by slug | GET | {{baseUrl}}/api/catalog/products/{{productSlug}} | Public | Role: Public.  | - |
| 02 Public catalog | GET /api/catalog/products/{{productSlug}}/similar - Get similar products | GET | {{baseUrl}}/api/catalog/products/{{productSlug}}/similar | Public | Role: Public.  | - |
| 02 Public catalog | GET /api/catalog/suggest - Search suggestions | GET | {{baseUrl}}/api/catalog/suggest?q=linen | Public | Role: Public.  | - |
| 02 Public catalog | GET /api/catalog/keywords/popular - Popular keywords | GET | {{baseUrl}}/api/catalog/keywords/popular | Public | Role: Public.  | - |
| 02 Public catalog | GET /api/catalog/vendors - List active vendors | GET | {{baseUrl}}/api/catalog/vendors | Public | Role: Public.  | - |
| 02 Public catalog | GET /api/catalog/vendors/{{vendorSlug}} - Get vendor by slug | GET | {{baseUrl}}/api/catalog/vendors/{{vendorSlug}} | Public | Role: Public.  | - |
| 02 Public catalog | GET /api/public-settings - Get public settings | GET | {{baseUrl}}/api/public-settings | Public | Role: Public.  | - |
| 02 Public catalog | POST /api/vendor-applications - Submit vendor application | POST | {{baseUrl}}/api/vendor-applications | Public | Role: Public.  | businessName, ownerName, email, phone, password, city, categories, originStory |
| 03 Cart | GET /api/cart - Get cart | GET | {{baseUrl}}/api/cart | {{customerToken}} | Role: CUSTOMER.  | - |
| 03 Cart | POST /api/cart/items - Add item to cart | POST | {{baseUrl}}/api/cart/items | {{customerToken}} | Role: CUSTOMER.  | productId, size, color, quantity |
| 03 Cart | PATCH /api/cart/items/{{cartItemId}} - Update cart item quantity | PATCH | {{baseUrl}}/api/cart/items/{{cartItemId}} | {{customerToken}} | Role: CUSTOMER.  | quantity |
| 03 Cart | DELETE /api/cart/items/{{cartItemId}} - Remove cart item | DELETE | {{baseUrl}}/api/cart/items/{{cartItemId}} | {{customerToken}} | Role: CUSTOMER.  | - |
| 03 Cart | DELETE /api/cart - Clear cart | DELETE | {{baseUrl}}/api/cart | {{customerToken}} | Role: CUSTOMER.  | - |
| 04 Checkout & Payments | DELETE /api/cart - Setup: Clear cart | DELETE | {{baseUrl}}/api/cart | {{customerToken}} | Role: CUSTOMER.  | - |
| 04 Checkout & Payments | POST /api/cart/items - Setup: Add item 1 to cart | POST | {{baseUrl}}/api/cart/items | {{customerToken}} | Role: CUSTOMER.  | productId, quantity |
| 04 Checkout & Payments | POST /api/cart/items - Setup: Add item 2 to cart | POST | {{baseUrl}}/api/cart/items | {{customerToken}} | Role: CUSTOMER.  | productId, quantity |
| 04 Checkout & Payments | POST /api/checkout/preview - Checkout preview | POST | {{baseUrl}}/api/checkout/preview | {{customerToken}} | Role: CUSTOMER.  | coinsToRedeem |
| 04 Checkout & Payments | POST /api/checkout/create-order - Create ONLINE order (Razorpay) | POST | {{baseUrl}}/api/checkout/create-order | {{customerToken}} | Role: CUSTOMER.  | paymentMethod, coinsToRedeem, address |
| 04 Checkout & Payments | POST /api/checkout/create-order - Create COD order | POST | {{baseUrl}}/api/checkout/create-order | {{customerToken}} | Role: CUSTOMER.  | paymentMethod, coinsToRedeem, address |
| 04 Checkout & Payments | POST /api/payments/verify - Verify payment (computed HMAC) | POST | {{baseUrl}}/api/payments/verify | {{customerToken}} | Role: CUSTOMER. Computes razorpay_signature using razorpayKeySecret. Fails if paymentId is not a real captured Razorpay payment. | orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature |
| 04 Checkout & Payments | POST /api/payments/verify - Verify payment (paste from browser popup) | POST | {{baseUrl}}/api/payments/verify | {{customerToken}} | Role: CUSTOMER. Paste razorpayOrderId, razorpayPaymentId, razorpaySignature from browser Razorpay popup into environment. | orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature |
| 04 Checkout & Payments | POST /api/payments/webhook - Razorpay webhook (signed raw body) | POST | {{baseUrl}}/api/payments/webhook | {{customerToken}} | Role: Razorpay Webhook. Server verifies payment with real Razorpay API; made-up paymentId is rejected with 4xx, real paymentId passes. | event, payload |
| 05 Orders | GET /api/orders - List my orders | GET | {{baseUrl}}/api/orders | {{customerToken}} | Role: CUSTOMER.  | - |
| 05 Orders | DELETE /api/cart - Setup: Clear cart for /api/orders | DELETE | {{baseUrl}}/api/cart | {{customerToken}} | Role: CUSTOMER.  | - |
| 05 Orders | POST /api/cart/items - Setup: Add item for /api/orders | POST | {{baseUrl}}/api/cart/items | {{customerToken}} | Role: CUSTOMER.  | productId, quantity |
| 05 Orders | POST /api/orders - Create COD order (legacy /api/orders) | POST | {{baseUrl}}/api/orders | {{customerToken}} | Role: CUSTOMER.  | paymentMethod, coinsToRedeem, address |
| 05 Orders | GET /api/orders/{{orderId}} - Get order detail | GET | {{baseUrl}}/api/orders/{{orderId}} | {{customerToken}} | Role: CUSTOMER.  | - |
| 05 Orders | GET /api/orders/{{orderId}}/refund-preview - Get refund preview | GET | {{baseUrl}}/api/orders/{{orderId}}/refund-preview | {{customerToken}} | Role: CUSTOMER.  | - |
| 05 Orders | POST /api/orders/{{orderId}}/cancel - Cancel order (COINS) | POST | {{baseUrl}}/api/orders/{{orderId}}/cancel | {{customerToken}} | Role: CUSTOMER.  | refundDestination, reason |
| 05 Orders | POST /api/orders/{{orderId}}/returns - Request return | POST | {{baseUrl}}/api/orders/{{orderId}}/returns | {{customerToken}} | Role: CUSTOMER.  | orderItemId, quantity, reason, refundDestination, images |
| 06 Support | GET /api/support - List my support tickets | GET | {{baseUrl}}/api/support | {{customerToken}} | Role: CUSTOMER.  | - |
| 06 Support | POST /api/support - Create support ticket | POST | {{baseUrl}}/api/support | {{customerToken}} | Role: CUSTOMER.  | name, email, subject, issueType, orderId, message |
| 07 Customer Profile & Coins | GET /api/profile - Get customer profile & coin ledger | GET | {{baseUrl}}/api/profile | {{customerToken}} | Role: CUSTOMER.  | - |
| 08 Vendor Panel | GET /api/vendor/me - Get vendor profile | GET | {{baseUrl}}/api/vendor/me | {{vendorToken}} | Role: VENDOR.  | - |
| 08 Vendor Panel | PATCH /api/vendor/me - Update vendor profile | PATCH | {{baseUrl}}/api/vendor/me | {{vendorToken}} | Role: VENDOR.  | tagline |
| 08 Vendor Panel | GET /api/vendor/products - List vendor products | GET | {{baseUrl}}/api/vendor/products | {{vendorToken}} | Role: VENDOR.  | - |
| 08 Vendor Panel | POST /api/vendor/products - Create vendor product | POST | {{baseUrl}}/api/vendor/products | {{vendorToken}} | Role: VENDOR.  | title, brand, description, department, pricePaise, mrpPaise, stock, images |
| 08 Vendor Panel | PATCH /api/vendor/products/{{productId}} - Update vendor product | PATCH | {{baseUrl}}/api/vendor/products/{{productId}} | {{vendorToken}} | Role: VENDOR.  | stock |
| 08 Vendor Panel | GET /api/vendor/orders - List vendor orders | GET | {{baseUrl}}/api/vendor/orders | {{vendorToken}} | Role: VENDOR.  | - |
| 08 Vendor Panel | GET /api/vendor/earnings - Get vendor earnings | GET | {{baseUrl}}/api/vendor/earnings | {{vendorToken}} | Role: VENDOR.  | - |
| 09 Admin | GET /api/admin/applications - List vendor applications | GET | {{baseUrl}}/api/admin/applications | {{adminToken}} | Role: ADMIN.  | - |
| 09 Admin | POST /api/admin/applications/{{applicationId}}/decision - Decide vendor application | POST | {{baseUrl}}/api/admin/applications/{{applicationId}}/decision | {{adminToken}} | Role: ADMIN.  | decision, note |
| 09 Admin | GET /api/admin/products - List products queue | GET | {{baseUrl}}/api/admin/products | {{adminToken}} | Role: ADMIN.  | - |
| 09 Admin | POST /api/admin/products/{{productId}}/decision - Moderate product | POST | {{baseUrl}}/api/admin/products/{{productId}}/decision | {{adminToken}} | Role: ADMIN.  | decision |
| 09 Admin | GET /api/admin/vendors - List vendors | GET | {{baseUrl}}/api/admin/vendors | {{adminToken}} | Role: ADMIN.  | - |
| 09 Admin | PATCH /api/admin/vendors/{{vendorId}} - Update vendor | PATCH | {{baseUrl}}/api/admin/vendors/{{vendorId}} | {{adminToken}} | Role: ADMIN.  | commissionBps |
| 09 Admin | GET /api/admin/customers - List customers | GET | {{baseUrl}}/api/admin/customers | {{adminToken}} | Role: ADMIN.  | - |
| 09 Admin | POST /api/admin/customers/{{customerId}}/block - Block/unblock customer | POST | {{baseUrl}}/api/admin/customers/{{customerId}}/block | {{adminToken}} | Role: ADMIN.  | blocked |
| 09 Admin | GET /api/admin/orders - List all orders | GET | {{baseUrl}}/api/admin/orders | {{adminToken}} | Role: ADMIN.  | - |
| 09 Admin | POST /api/admin/returns/{{returnId}}/decision - Decide return | POST | {{baseUrl}}/api/admin/returns/{{returnId}}/decision | {{adminToken}} | Role: ADMIN.  | status, note |
| 09 Admin | GET /api/admin/payouts - List payouts | GET | {{baseUrl}}/api/admin/payouts | {{adminToken}} | Role: ADMIN.  | - |
| 09 Admin | POST /api/admin/payouts/{{payoutId}}/mark-paid - Mark payout paid | POST | {{baseUrl}}/api/admin/payouts/{{payoutId}}/mark-paid | {{adminToken}} | Role: ADMIN.  | reference |
| 09 Admin | GET /api/admin/support - List support tickets | GET | {{baseUrl}}/api/admin/support | {{adminToken}} | Role: ADMIN.  | - |
| 09 Admin | POST /api/admin/support/{{ticketId}}/reply - Reply to support ticket | POST | {{baseUrl}}/api/admin/support/{{ticketId}}/reply | {{adminToken}} | Role: ADMIN.  | reply, status |
| 09 Admin | GET /api/admin/keywords - List keywords & search logs | GET | {{baseUrl}}/api/admin/keywords | {{adminToken}} | Role: ADMIN.  | - |
| 09 Admin | PATCH /api/admin/keywords/{{keywordId}} - Update keyword | PATCH | {{baseUrl}}/api/admin/keywords/{{keywordId}} | {{adminToken}} | Role: ADMIN.  | pinned |
| 09 Admin | POST /api/admin/coins/mature - Mature delivered coins | POST | {{baseUrl}}/api/admin/coins/mature | {{adminToken}} | Role: ADMIN.  |  |
| 09 Admin | POST /api/admin/customers/{{customerId}}/coins - Adjust customer coins | POST | {{baseUrl}}/api/admin/customers/{{customerId}}/coins | {{adminToken}} | Role: ADMIN.  | amount, reason |
| 10 Super Admin | GET /api/admin/departments - List departments | GET | {{baseUrl}}/api/admin/departments | {{superAdminToken}} | Role: SUPER_ADMIN.  | - |
| 10 Super Admin | PATCH /api/admin/departments/{{departmentId}} - Update department | PATCH | {{baseUrl}}/api/admin/departments/{{departmentId}} | {{superAdminToken}} | Role: SUPER_ADMIN.  | enabled |
| 10 Super Admin | GET /api/admin/settings - Get platform settings | GET | {{baseUrl}}/api/admin/settings | {{superAdminToken}} | Role: SUPER_ADMIN.  | - |
| 10 Super Admin | PATCH /api/admin/settings - Update platform settings | PATCH | {{baseUrl}}/api/admin/settings | {{superAdminToken}} | Role: SUPER_ADMIN.  | codEnabled |
| 10 Super Admin | GET /api/admin/permissions - Get role permissions | GET | {{baseUrl}}/api/admin/permissions | {{superAdminToken}} | Role: SUPER_ADMIN.  | - |
| 10 Super Admin | PATCH /api/admin/permissions/ADMIN - Update role permission | PATCH | {{baseUrl}}/api/admin/permissions/ADMIN | {{superAdminToken}} | Role: SUPER_ADMIN.  | module, action, allowed |
| 10 Super Admin | POST /api/admin/admins - Create admin user | POST | {{baseUrl}}/api/admin/admins | {{superAdminToken}} | Role: SUPER_ADMIN.  | name, email, password |
| 10 Super Admin | GET /api/admin/audit - List audit logs | GET | {{baseUrl}}/api/admin/audit | {{superAdminToken}} | Role: SUPER_ADMIN.  | - |
| 99 Destructive (run last, manual only) | POST /api/admin/reset-demo - Reset demo data (non-prod only) | POST | {{baseUrl}}/api/admin/reset-demo | {{superAdminToken}} | Role: SUPER_ADMIN.  |  |
| 11 Negative & RBAC Tests | GET /api/orders - No token -> 401 | GET | {{baseUrl}}/api/orders | {{customerToken}} | Role: Anonymous.  | - |
| 11 Negative & RBAC Tests | GET /api/admin/orders - Customer on admin route -> 403 | GET | {{baseUrl}}/api/admin/orders | {{customerToken}} | Role: CUSTOMER.  | - |
| 11 Negative & RBAC Tests | POST /api/payments/verify - Tampered verify signature -> 400 | POST | {{baseUrl}}/api/payments/verify | {{customerToken}} | Role: CUSTOMER.  | orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature |
| 11 Negative & RBAC Tests | POST /api/payments/webhook - Bad webhook signature -> 400 | POST | {{baseUrl}}/api/payments/webhook | {{customerToken}} | Role: Public.  | event |
| 11 Negative & RBAC Tests | POST /api/orders/{{orderId}}/cancel - COD refund to SOURCE -> 400 | POST | {{baseUrl}}/api/orders/{{orderId}}/cancel | {{customerToken}} | Role: CUSTOMER.  | refundDestination |
| 12 Full happy path | POST /api/auth/login - 1. Login Customer | POST | {{baseUrl}}/api/auth/login | {{customerToken}} | Role: Public.  | email, password |
| 12 Full happy path | GET /api/catalog/products - 2. Fetch two-vendor products | GET | {{baseUrl}}/api/catalog/products?pageSize=20 | {{customerToken}} | Role: Public.  | - |
| 12 Full happy path | DELETE /api/cart - 3. Clear cart | DELETE | {{baseUrl}}/api/cart | {{customerToken}} | Role: Public.  | - |
| 12 Full happy path | POST /api/cart/items - 4. Add vendor 1 item | POST | {{baseUrl}}/api/cart/items | {{customerToken}} | Role: Public.  | productId, quantity |
| 12 Full happy path | POST /api/cart/items - 5. Add vendor 2 item | POST | {{baseUrl}}/api/cart/items | {{customerToken}} | Role: Public.  | productId, quantity |
| 12 Full happy path | POST /api/checkout/preview - 6. Checkout preview | POST | {{baseUrl}}/api/checkout/preview | {{customerToken}} | Role: Public.  | coinsToRedeem |
| 12 Full happy path | POST /api/checkout/create-order - 7. Create COD order | POST | {{baseUrl}}/api/checkout/create-order | {{customerToken}} | Role: Public.  | paymentMethod, coinsToRedeem, address |
| 12 Full happy path | GET /api/orders/{{orderId}} - 8. Get order detail & item id | GET | {{baseUrl}}/api/orders/{{orderId}} | {{customerToken}} | Role: Public.  | - |
| 12 Full happy path | POST /api/orders/{{orderId}}/returns - 9. Request return (COINS) | POST | {{baseUrl}}/api/orders/{{orderId}}/returns | {{customerToken}} | Role: Public.  | orderItemId, quantity, reason, refundDestination |
| 12 Full happy path | GET /api/profile - 10. Check coin balance | GET | {{baseUrl}}/api/profile | {{customerToken}} | Role: Public.  | - |
