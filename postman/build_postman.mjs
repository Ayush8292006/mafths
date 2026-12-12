import fs from 'node:fs';

const bearer = (tokenVar) => ({
  type: 'bearer',
  bearer: [{ key: 'token', value: `{{${tokenVar}}}`, type: 'string' }],
});

const req = ({ name, method, path, role = 'Public', desc = '', body = null, tests = [], prerequest = [], query = [] }) => {
  const urlPath = path.replace(/^\/+/, '').split('/');
  const item = {
    name: `${method} ${path} - ${name}`,
    request: {
      method,
      header: body !== null ? [{ key: 'Content-Type', value: 'application/json' }] : [],
      url: {
        raw: `{{baseUrl}}${path}${query.length ? '?' + query.map(([k, v]) => `${k}=${v}`).join('&') : ''}`,
        host: ['{{baseUrl}}'],
        path: urlPath,
        ...(query.length ? { query: query.map(([key, value]) => ({ key, value })) } : {}),
      },
      description: `Role: ${role}. ${desc}`,
    },
    event: [],
  };
  if (body !== null) {
    let raw = typeof body === 'string' ? body : JSON.stringify(body, null, 2);
    raw = raw.replace(/"\{\{(productId|productId2|orderId|orderItemId|vendorId|customerId|departmentId|keywordId|payoutId|returnId|ticketId|applicationId)\}\}"/g, '{{$1}}');
    item.request.body = { mode: 'raw', raw };
  }
  if (prerequest.length) {
    item.event.push({ listen: 'prerequest', script: { type: 'text/javascript', exec: prerequest } });
  }
  if (tests.length) {
    item.event.push({ listen: 'test', script: { type: 'text/javascript', exec: tests } });
  }
  return item;
};

const statusTest = (code) => [
  `pm.test("Status is ${code}", function () { pm.response.to.have.status(${code}); });`,
];

const folder = (name, authVar, items) => ({
  name,
  ...(authVar ? { auth: bearer(authVar) } : { auth: { type: 'noauth' } }),
  item: items,
});

const verifyPre = [
  'const CryptoJS = require("crypto-js");',
  'const oid = pm.environment.get("razorpayOrderId") || "order_test_1";',
  'const pid = pm.environment.get("razorpayPaymentId") || "pay_test_1";',
  'const sec = pm.environment.get("razorpayKeySecret") || "";',
  'const sig = CryptoJS.HmacSHA256(oid + "|" + pid, sec).toString(CryptoJS.enc.Hex);',
  'pm.environment.set("razorpaySignature", sig);',
];

const webhookPre = [
  'const CryptoJS = require("crypto-js");',
  'const raw = pm.request.body.raw;',
  'const sec = pm.environment.get("razorpayWebhookSecret") || "";',
  'const sig = CryptoJS.HmacSHA256(raw, sec).toString(CryptoJS.enc.Hex);',
  'pm.request.headers.upsert({ key: "X-Razorpay-Signature", value: sig });',
  'pm.request.headers.upsert({ key: "X-Razorpay-Event-Id", value: "evt_pm_" + Date.now() });',
];

const folders = [
  folder('00 Health', null, [
    req({ name: 'Health check', method: 'GET', path: '/api/health', desc: 'Verify API is up', tests: statusTest(200) }),
  ]),
  folder('01 Auth', null, [
    req({
      name: 'Register customer', method: 'POST', path: '/api/auth/register', desc: 'Register new customer',
      body: { name: 'Postman Customer', email: 'pm.cust.{{$timestamp}}@example.com', phone: '9876543210', password: 'Password123' },
      tests: [...statusTest(201), 'const d = pm.response.json(); if (d.accessToken) pm.environment.set("customer2Token", d.accessToken);'],
    }),
    req({
      name: 'Login Customer (Kabir)', method: 'POST', path: '/api/auth/login', desc: 'Seeded customer login',
      body: { email: 'kabir.mehta@mafth.in', password: 'Customer@12345' },
      tests: [...statusTest(200), 'const d = pm.response.json(); pm.environment.set("customerToken", d.accessToken); pm.environment.set("customerId", d.user.id);'],
    }),
    req({
      name: 'Login Vendor', method: 'POST', path: '/api/auth/login', desc: 'Seeded vendor login',
      body: { email: 'vendor@mafth.in', password: 'Vendor@12345' },
      tests: [...statusTest(200), 'pm.environment.set("vendorToken", pm.response.json().accessToken);'],
    }),
    req({
      name: 'Login Admin', method: 'POST', path: '/api/auth/login', desc: 'Seeded admin login',
      body: { email: 'admin@mafth.in', password: 'Admin@12345' },
      tests: [...statusTest(200), 'pm.environment.set("adminToken", pm.response.json().accessToken);'],
    }),
    req({
      name: 'Login Super Admin', method: 'POST', path: '/api/auth/login', desc: 'Seeded super admin login',
      body: { email: 'superadmin@mafth.in', password: 'Super@12345' },
      tests: [...statusTest(200), 'pm.environment.set("superAdminToken", pm.response.json().accessToken);'],
    }),
    req({ name: 'Get current user', method: 'GET', path: '/api/auth/me', role: 'Any authenticated', desc: 'Uses customerToken', tests: statusTest(200), }),
    req({ name: 'Refresh access token', method: 'POST', path: '/api/auth/refresh', desc: 'Uses httpOnly mafth_rt cookie', body: {}, tests: statusTest(200) }),
    req({ name: 'Forgot password', method: 'POST', path: '/api/auth/forgot-password', desc: 'Queues reset email', body: { email: 'kabir.mehta@mafth.in' }, tests: statusTest(200) }),
    req({ name: 'Reset password (invalid token sample)', method: 'POST', path: '/api/auth/reset-password', desc: 'Requires valid reset token', body: { token: '01234567890123456789012345678901', password: 'NewPassword123' }, tests: statusTest(400) }),
    req({ name: 'Logout', method: 'POST', path: '/api/auth/logout', desc: 'Revokes refresh cookie', body: {}, tests: statusTest(200) }),
  ]),
  folder('02 Public catalog', null, [
    req({ name: 'List categories tree', method: 'GET', path: '/api/catalog/categories', tests: statusTest(200) }),
    req({
      name: 'List products with filters', method: 'GET', path: '/api/catalog/products', query: [['pageSize', '20']],
      tests: [...statusTest(200), 'const items = pm.response.json().items || []; if (items.length > 1) { pm.environment.set("productId", items[0].id); pm.environment.set("productSlug", items[0].slug); const other = items.find(x => x.vendorId !== items[0].vendorId); if (other) pm.environment.set("productId2", other.id); }'],
    }),
    req({ name: 'Get product by slug', method: 'GET', path: '/api/catalog/products/{{productSlug}}', tests: statusTest(200) }),
    req({ name: 'Get similar products', method: 'GET', path: '/api/catalog/products/{{productSlug}}/similar', tests: statusTest(200) }),
    req({ name: 'Search suggestions', method: 'GET', path: '/api/catalog/suggest', query: [['q', 'linen']], tests: statusTest(200) }),
    req({ name: 'Popular keywords', method: 'GET', path: '/api/catalog/keywords/popular', tests: statusTest(200) }),
    req({
      name: 'List active vendors', method: 'GET', path: '/api/catalog/vendors',
      tests: [...statusTest(200), 'const v = pm.response.json(); if (v.length) { pm.environment.set("vendorId", v[0].id); pm.environment.set("vendorSlug", v[0].slug); }'],
    }),
    req({ name: 'Get vendor by slug', method: 'GET', path: '/api/catalog/vendors/{{vendorSlug}}', tests: statusTest(200) }),
    req({ name: 'Get public settings', method: 'GET', path: '/api/public-settings', tests: statusTest(200) }),
    req({
      name: 'Submit vendor application', method: 'POST', path: '/api/vendor-applications',
      body: { businessName: 'PM Crafts {{$timestamp}}', ownerName: 'Rohan', email: 'pm.seller.{{$timestamp}}@example.com', phone: '9876543210', password: 'Password123', city: 'Jaipur', categories: ['mens-fashion'], originStory: 'Crafted in Jaipur' },
      tests: [...statusTest(201), 'pm.environment.set("applicationId", pm.response.json().id);'],
    }),
  ]),
  folder('03 Cart', 'customerToken', [
    req({ name: 'Get cart', method: 'GET', path: '/api/cart', role: 'CUSTOMER', tests: statusTest(200) }),
    req({
      name: 'Add item to cart', method: 'POST', path: '/api/cart/items', role: 'CUSTOMER',
      body: { productId: '{{productId}}', size: 'Standard', color: 'Default', quantity: 1 },
      tests: [...statusTest(201), 'const items = pm.response.json().items || []; if (items.length) pm.environment.set("cartItemId", items[0].id);'],
    }),
    req({ name: 'Update cart item quantity', method: 'PATCH', path: '/api/cart/items/{{cartItemId}}', role: 'CUSTOMER', body: { quantity: 2 }, tests: statusTest(200) }),
    req({ name: 'Remove cart item', method: 'DELETE', path: '/api/cart/items/{{cartItemId}}', role: 'CUSTOMER', tests: statusTest(200) }),
    req({ name: 'Clear cart', method: 'DELETE', path: '/api/cart', role: 'CUSTOMER', tests: statusTest(200) }),
  ]),
  folder('04 Checkout & Payments', 'customerToken', [
    req({ name: 'Setup: Clear cart', method: 'DELETE', path: '/api/cart', role: 'CUSTOMER', tests: statusTest(200) }),
    req({ name: 'Setup: Add item 1 to cart', method: 'POST', path: '/api/cart/items', role: 'CUSTOMER', body: { productId: '{{productId}}', quantity: 1 }, tests: statusTest(201) }),
    req({ name: 'Setup: Add item 2 to cart', method: 'POST', path: '/api/cart/items', role: 'CUSTOMER', body: { productId: '{{productId2}}', quantity: 1 }, tests: statusTest(201) }),
    req({ name: 'Checkout preview', method: 'POST', path: '/api/checkout/preview', role: 'CUSTOMER', body: { coinsToRedeem: 0 }, tests: statusTest(200) }),
    req({
      name: 'Create ONLINE order (Razorpay)', method: 'POST', path: '/api/checkout/create-order', role: 'CUSTOMER',
      body: { paymentMethod: 'ONLINE', coinsToRedeem: 0, address: { name: 'Kabir Mehta', phone: '9876543210', addressLine: '12th Main, Indiranagar', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' } },
      tests: [...statusTest(201), 'const d = pm.response.json(); pm.environment.set("orderId", d.order.id); pm.environment.set("razorpayOrderId", d.razorpayOrderId);'],
    }),
    req({
      name: 'Create COD order', method: 'POST', path: '/api/checkout/create-order', role: 'CUSTOMER',
      body: { paymentMethod: 'COD', coinsToRedeem: 0, address: { name: 'Kabir Mehta', phone: '9876543210', addressLine: '12th Main, Indiranagar', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' } },
      tests: [...statusTest(201), 'pm.environment.set("orderId", pm.response.json().order.id);'],
    }),
    req({
      name: 'Verify payment (computed HMAC)', method: 'POST', path: '/api/payments/verify', role: 'CUSTOMER',
      desc: 'Computes razorpay_signature using razorpayKeySecret. Fails if paymentId is not a real captured Razorpay payment.',
      prerequest: verifyPre,
      body: { orderId: '{{orderId}}', razorpay_order_id: '{{razorpayOrderId}}', razorpay_payment_id: '{{razorpayPaymentId}}', razorpay_signature: '{{razorpaySignature}}' },
      tests: ['pm.test("Responds 200 or 4xx/5xx for fake paymentId", function () { pm.expect([200, 400, 502]).to.include(pm.response.code); });'],
    }),
    req({
      name: 'Verify payment (paste from browser popup)', method: 'POST', path: '/api/payments/verify', role: 'CUSTOMER',
      desc: 'Paste razorpayOrderId, razorpayPaymentId, razorpaySignature from browser Razorpay popup into environment.',
      body: { orderId: '{{orderId}}', razorpay_order_id: '{{razorpayOrderId}}', razorpay_payment_id: '{{razorpayPaymentId}}', razorpay_signature: '{{razorpaySignature}}' },
      tests: ['pm.test("Responds", function () { pm.expect(pm.response.code).to.be.below(500); });'],
    }),
    req({
      name: 'Razorpay webhook (signed raw body)', method: 'POST', path: '/api/payments/webhook', role: 'Razorpay Webhook',
      desc: 'Server verifies payment with real Razorpay API; made-up paymentId is rejected with 4xx, real paymentId passes.',
      prerequest: webhookPre,
      body: { event: 'payment.failed', payload: { payment: { entity: { id: 'pay_pm_test', order_id: '{{razorpayOrderId}}' } } } },
      tests: statusTest(200),
    }),
  ]),
  folder('05 Orders', 'customerToken', [
    req({ name: 'List my orders', method: 'GET', path: '/api/orders', role: 'CUSTOMER', tests: statusTest(200) }),
    req({ name: 'Setup: Clear cart for /api/orders', method: 'DELETE', path: '/api/cart', role: 'CUSTOMER', tests: statusTest(200) }),
    req({ name: 'Setup: Add item for /api/orders', method: 'POST', path: '/api/cart/items', role: 'CUSTOMER', body: { productId: '{{productId}}', quantity: 1 }, tests: statusTest(201) }),
    req({
      name: 'Create COD order (legacy /api/orders)', method: 'POST', path: '/api/orders', role: 'CUSTOMER',
      body: { paymentMethod: 'COD', coinsToRedeem: 0, address: { name: 'Kabir Mehta', phone: '9876543210', addressLine: '12th Main', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' } },
      tests: [...statusTest(201), 'const d = pm.response.json(); pm.environment.set("orderId", d.id); if (d.items?.length) pm.environment.set("orderItemId", d.items[0].id); if (d.subOrders?.length) pm.environment.set("subOrderId", d.subOrders[0].id);'],
    }),
    req({ name: 'Get order detail', method: 'GET', path: '/api/orders/{{orderId}}', role: 'CUSTOMER', tests: statusTest(200) }),
    req({ name: 'Get refund preview', method: 'GET', path: '/api/orders/{{orderId}}/refund-preview', role: 'CUSTOMER', tests: statusTest(200) }),
    req({ name: 'Cancel order (COINS)', method: 'POST', path: '/api/orders/{{orderId}}/cancel', role: 'CUSTOMER', body: { refundDestination: 'COINS', reason: 'Changed mind' }, tests: statusTest(200) }),
    req({
      name: 'Request return', method: 'POST', path: '/api/orders/{{orderId}}/returns', role: 'CUSTOMER',
      body: { orderItemId: '{{orderItemId}}', quantity: 1, reason: 'Size issue', refundDestination: 'COINS', images: ['https://example.com/photo.jpg'] },
      tests: [...statusTest(201), 'pm.environment.set("returnId", pm.response.json().id);'],
    }),
  ]),
  folder('06 Support', 'customerToken', [
    req({ name: 'List my support tickets', method: 'GET', path: '/api/support', role: 'CUSTOMER', tests: statusTest(200) }),
    req({
      name: 'Create support ticket', method: 'POST', path: '/api/support', role: 'CUSTOMER',
      body: { name: 'Kabir Mehta', email: 'kabir.mehta@mafth.in', subject: 'Need help with order', issueType: 'DELIVERY', orderId: '{{orderId}}', message: 'Where is my package?' },
      tests: [...statusTest(201), 'pm.environment.set("ticketId", pm.response.json().id);'],
    }),
  ]),
  folder('07 Customer Profile & Coins', 'customerToken', [
    req({ name: 'Get customer profile & coin ledger', method: 'GET', path: '/api/profile', role: 'CUSTOMER', tests: statusTest(200) }),
  ]),
  folder('08 Vendor Panel', 'vendorToken', [
    req({ name: 'Get vendor profile', method: 'GET', path: '/api/vendor/me', role: 'VENDOR', tests: statusTest(200) }),
    req({ name: 'Update vendor profile', method: 'PATCH', path: '/api/vendor/me', role: 'VENDOR', body: { tagline: 'Heritage weaves from Rajasthan' }, tests: statusTest(200) }),
    req({ name: 'List vendor products', method: 'GET', path: '/api/vendor/products', role: 'VENDOR', tests: statusTest(200) }),
    req({ name: 'Create vendor product', method: 'POST', path: '/api/vendor/products', role: 'VENDOR', body: { title: 'PM Test Kurta {{$timestamp}}', brand: 'Rawat', description: 'Handwoven kurta', department: 'mens-fashion', pricePaise: 149900, mrpPaise: 199900, stock: 10, images: [] }, tests: statusTest(201) }),
    req({ name: 'Update vendor product', method: 'PATCH', path: '/api/vendor/products/{{productId}}', role: 'VENDOR', body: { stock: 15 }, tests: ['pm.test("200 or 404 if not owned", function () { pm.expect([200, 404]).to.include(pm.response.code); });'] }),
    req({ name: 'List vendor orders', method: 'GET', path: '/api/vendor/orders', role: 'VENDOR', tests: statusTest(200) }),
    req({ name: 'Get vendor earnings', method: 'GET', path: '/api/vendor/earnings', role: 'VENDOR', tests: statusTest(200) }),
  ]),
  folder('09 Admin', 'adminToken', [
    req({ name: 'List vendor applications', method: 'GET', path: '/api/admin/applications', role: 'ADMIN', tests: statusTest(200) }),
    req({ name: 'Decide vendor application', method: 'POST', path: '/api/admin/applications/{{applicationId}}/decision', role: 'ADMIN', body: { decision: 'APPROVE', note: 'KYC verified' }, tests: statusTest(200) }),
    req({ name: 'List products queue', method: 'GET', path: '/api/admin/products', role: 'ADMIN', tests: statusTest(200) }),
    req({ name: 'Moderate product', method: 'POST', path: '/api/admin/products/{{productId}}/decision', role: 'ADMIN', body: { decision: 'APPROVE' }, tests: statusTest(200) }),
    req({ name: 'List vendors', method: 'GET', path: '/api/admin/vendors', role: 'ADMIN', tests: statusTest(200) }),
    req({ name: 'Update vendor', method: 'PATCH', path: '/api/admin/vendors/{{vendorId}}', role: 'ADMIN', body: { commissionBps: 1000 }, tests: statusTest(200) }),
    req({ name: 'List customers', method: 'GET', path: '/api/admin/customers', role: 'ADMIN', tests: statusTest(200) }),
    req({ name: 'Block/unblock customer', method: 'POST', path: '/api/admin/customers/{{customerId}}/block', role: 'ADMIN', body: { blocked: false }, tests: statusTest(200) }),
    req({ name: 'List all orders', method: 'GET', path: '/api/admin/orders', role: 'ADMIN', tests: statusTest(200) }),
    req({ name: 'Decide return', method: 'POST', path: '/api/admin/returns/{{returnId}}/decision', role: 'ADMIN', body: { status: 'APPROVED', note: 'Approved' }, tests: statusTest(200) }),
    req({ name: 'List payouts', method: 'GET', path: '/api/admin/payouts', role: 'ADMIN', tests: statusTest(200) }),
    req({ name: 'Mark payout paid', method: 'POST', path: '/api/admin/payouts/{{payoutId}}/mark-paid', role: 'ADMIN', body: { reference: 'TXN-PM-1' }, tests: statusTest(200) }),
    req({ name: 'List support tickets', method: 'GET', path: '/api/admin/support', role: 'ADMIN', tests: statusTest(200) }),
    req({ name: 'Reply to support ticket', method: 'POST', path: '/api/admin/support/{{ticketId}}/reply', role: 'ADMIN', body: { reply: 'We are checking your order.', status: 'RESOLVED' }, tests: statusTest(200) }),
    req({ name: 'List keywords & search logs', method: 'GET', path: '/api/admin/keywords', role: 'ADMIN', tests: statusTest(200) }),
    req({ name: 'Update keyword', method: 'PATCH', path: '/api/admin/keywords/{{keywordId}}', role: 'ADMIN', body: { pinned: true }, tests: statusTest(200) }),
    req({ name: 'Mature delivered coins', method: 'POST', path: '/api/admin/coins/mature', role: 'ADMIN', body: {}, tests: statusTest(200) }),
    req({ name: 'Adjust customer coins', method: 'POST', path: '/api/admin/customers/{{customerId}}/coins', role: 'ADMIN', body: { amount: 50, reason: 'Goodwill bonus' }, tests: statusTest(200) }),
  ]),
  folder('10 Super Admin', 'superAdminToken', [
    req({ name: 'List departments', method: 'GET', path: '/api/admin/departments', role: 'SUPER_ADMIN', tests: statusTest(200) }),
    req({ name: 'Update department', method: 'PATCH', path: '/api/admin/departments/{{departmentId}}', role: 'SUPER_ADMIN', body: { enabled: true }, tests: statusTest(200) }),
    req({ name: 'Get platform settings', method: 'GET', path: '/api/admin/settings', role: 'SUPER_ADMIN', tests: statusTest(200) }),
    req({ name: 'Update platform settings', method: 'PATCH', path: '/api/admin/settings', role: 'SUPER_ADMIN', body: { codEnabled: true }, tests: statusTest(200) }),
    req({ name: 'Get role permissions', method: 'GET', path: '/api/admin/permissions', role: 'SUPER_ADMIN', tests: statusTest(200) }),
    req({
      name: 'Update role permission', method: 'PATCH', path: '/api/admin/permissions/ADMIN', role: 'SUPER_ADMIN',
      body: { module: 'orders', action: 'view', allowed: true }, tests: statusTest(200),
    }),
    req({ name: 'Create admin user', method: 'POST', path: '/api/admin/admins', role: 'SUPER_ADMIN', body: { name: 'PM Admin', email: 'pm.admin.{{$timestamp}}@mafth.in', password: 'Password123' }, tests: statusTest(201) }),
    req({ name: 'List audit logs', method: 'GET', path: '/api/admin/audit', role: 'SUPER_ADMIN', tests: statusTest(200) }),
  ]),
  folder('99 Destructive (run last, manual only)', 'superAdminToken', [
    req({ name: 'Reset demo data (non-prod only)', method: 'POST', path: '/api/admin/reset-demo', role: 'SUPER_ADMIN', body: {}, tests: statusTest(200) }),
  ]),
  folder('11 Negative & RBAC Tests', 'customerToken', [
    req({ name: 'No token -> 401', method: 'GET', path: '/api/orders', role: 'Anonymous', tests: statusTest(401) }),
    req({ name: 'Customer on admin route -> 403', method: 'GET', path: '/api/admin/orders', role: 'CUSTOMER', tests: statusTest(403) }),
    req({ name: 'Tampered verify signature -> 400', method: 'POST', path: '/api/payments/verify', role: 'CUSTOMER', body: { orderId: 1, razorpay_order_id: 'order_1', razorpay_payment_id: 'pay_1', razorpay_signature: '0000000000000000' }, tests: statusTest(400) }),
    req({ name: 'Bad webhook signature -> 400', method: 'POST', path: '/api/payments/webhook', role: 'Public', body: { event: 'payment.captured' }, tests: statusTest(400) }),
    req({ name: 'COD refund to SOURCE -> 400', method: 'POST', path: '/api/orders/{{orderId}}/cancel', role: 'CUSTOMER', body: { refundDestination: 'SOURCE' }, tests: ['pm.test("400 or 409", function () { pm.expect([400, 409]).to.include(pm.response.code); });'] }),
  ]),
  folder('12 Full happy path', 'customerToken', [
    req({
      name: '1. Login Customer', method: 'POST', path: '/api/auth/login',
      body: { email: 'kabir.mehta@mafth.in', password: 'Customer@12345' },
      tests: [...statusTest(200), 'pm.environment.set("customerToken", pm.response.json().accessToken);'],
    }),
    req({
      name: '2. Fetch two-vendor products', method: 'GET', path: '/api/catalog/products', query: [['pageSize', '20']],
      tests: [...statusTest(200), 'const items = pm.response.json().items; pm.environment.set("productId", items[0].id); const p2 = items.find(x => x.vendorId !== items[0].vendorId); pm.environment.set("productId2", p2.id);'],
    }),
    req({ name: '3. Clear cart', method: 'DELETE', path: '/api/cart', tests: statusTest(200) }),
    req({ name: '4. Add vendor 1 item', method: 'POST', path: '/api/cart/items', body: { productId: '{{productId}}', quantity: 1 }, tests: statusTest(201) }),
    req({ name: '5. Add vendor 2 item', method: 'POST', path: '/api/cart/items', body: { productId: '{{productId2}}', quantity: 1 }, tests: statusTest(201) }),
    req({ name: '6. Checkout preview', method: 'POST', path: '/api/checkout/preview', body: { coinsToRedeem: 0 }, tests: statusTest(200) }),
    req({
      name: '7. Create COD order', method: 'POST', path: '/api/checkout/create-order',
      body: { paymentMethod: 'COD', coinsToRedeem: 0, address: { name: 'Kabir Mehta', phone: '9876543210', addressLine: '12th Main', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' } },
      tests: [...statusTest(201), 'pm.environment.set("orderId", pm.response.json().order.id);'],
    }),
    req({
      name: '8. Get order detail & item id', method: 'GET', path: '/api/orders/{{orderId}}',
      tests: [...statusTest(200), 'const o = pm.response.json(); pm.environment.set("orderItemId", o.items[0].id);'],
    }),
    req({
      name: '9. Request return (COINS)', method: 'POST', path: '/api/orders/{{orderId}}/returns',
      body: { orderItemId: '{{orderItemId}}', quantity: 1, reason: 'Happy path return', refundDestination: 'COINS' },
      tests: [...statusTest(201), 'pm.environment.set("returnId", pm.response.json().id);'],
    }),
    req({ name: '10. Check coin balance', method: 'GET', path: '/api/profile', tests: statusTest(200) }),
  ]),
];

// Fix No token -> 401 to use noauth, and GET /api/auth/me to use customerToken
folders[1].item[5].request.auth = bearer('customerToken');
folders[11].item[0].request.auth = { type: 'noauth' };

const collection = {
  info: {
    name: 'MAFTH Marketplace API',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
    description: 'Complete Postman collection for MAFTH backend. Refresh tokens use httpOnly cookies (mafth_rt), handled automatically by Postman cookie jar.',
  },
  item: folders,
};

fs.writeFileSync('postman/MAFTH.postman_collection.json', JSON.stringify(collection, null, 2));

const rows = [
  '# MAFTH API Routes & Postman Reference',
  '',
  '## Deterministic Run Sequence',
  '1. `npm run db:reset`',
  '2. Start API: `npm --prefix server run start`',
  '3. Run collection: `npx newman run postman/MAFTH.postman_collection.json -e postman/MAFTH.local.postman_environment.json`',
  '',
  '| Folder | Name | Method | Full URL | Auth/role | Purpose | Body fields |',
  '|---|---|---|---|---|---|---|',
];
let count = 0;
for (const f of folders) {
  for (const it of f.item) {
    count++;
    const bodyFields = it.request.body?.raw ? Object.keys(JSON.parse(it.request.body.raw.replace(/:\s*\{\{[^}]+\}\}/g, ': 0'))).join(', ') : '-';
    rows.push(`| ${f.name} | ${it.name} | ${it.request.method} | ${it.request.url.raw} | ${f.auth?.type === 'bearer' ? f.auth.bearer[0].value : 'Public'} | ${it.request.description || '-'} | ${bodyFields} |`);
  }
}
fs.writeFileSync('postman/ROUTES.md', rows.join('\n') + '\n');
console.log(`Generated ${count} requests across ${folders.length} folders.`);
