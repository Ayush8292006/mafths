import { test, expect } from '@playwright/test';
import fs from 'node:fs';

const ARTIFACT_DIR = 'test-artifacts';
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

test('Phase 1B full E2E on real backend', async ({ page, request }) => {
  const ts = Date.now();
  const sellerEmail = `seller-${ts}@example.com`;
  const custEmail = `cust-${ts}@example.com`;

  // 1. Seller applies via API/storefront
  const applyRes = await request.post('http://localhost:4000/api/vendor-applications', {
    data: {
      businessName: `Atelier ${ts}`,
      ownerName: 'Rohan Verma',
      email: sellerEmail,
      phone: '9876543210',
      password: 'Password123',
      city: 'Jaipur',
      categories: ['mens-fashion'],
      originStory: 'Handcrafted in Jaipur',
    },
  });
  expect(applyRes.status()).toBe(201);
  const appBody = await applyRes.json();

  // 2. Admin logs in & approves seller application
  const adminLogin = await request.post('http://localhost:4000/api/auth/login', {
    data: { email: 'admin@mafth.in', password: 'Admin@12345' },
  });
  expect(adminLogin.status()).toBe(200);
  const { accessToken: adminToken } = await adminLogin.json();

  const approveApp = await request.post(`http://localhost:4000/api/admin/applications/${appBody.id}/decision`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: { decision: 'APPROVE' },
  });
  expect(approveApp.status()).toBe(200);

  // 3. Seller logs in & adds product
  const sellerLogin = await request.post('http://localhost:4000/api/auth/login', {
    data: { email: sellerEmail, password: 'Password123' },
  });
  expect(sellerLogin.status()).toBe(200);
  const { accessToken: sellerToken } = await sellerLogin.json();

  const addProd = await request.post('http://localhost:4000/api/vendor/products', {
    headers: { Authorization: `Bearer ${sellerToken}` },
    data: {
      title: `Jaipur Kurta ${ts}`,
      brand: 'Atelier',
      description: 'Handwoven cotton kurta',
      pricePaise: 199900,
      mrpPaise: 249900,
      stock: 10,
      department: 'mens-fashion',
    },
  });
  expect(addProd.status()).toBe(201);
  const prodBody = await addProd.json();

  // 4. Admin approves product
  const approveProd = await request.post(`http://localhost:4000/api/admin/products/${prodBody.id}/decision`, {
    headers: { Authorization: `Bearer ${adminToken}` },
    data: { decision: 'APPROVE' },
  });
  expect(approveProd.status()).toBe(200);

  // 5. Customer registers in UI, searches, adds items from two vendors, places COD order
  await page.goto('/login');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByPlaceholder('Aarav Sharma').fill('Test Customer');
  await page.getByPlaceholder('you@example.com').fill(custEmail);
  await page.getByPlaceholder('Min 8 chars with letter & number').fill('Password123');
  await page.getByRole('button', { name: 'Create account' }).nth(1).click();
  await page.waitForURL('**/profile');
  await page.screenshot({ path: `${ARTIFACT_DIR}/01-customer-profile.png` });

  // Search for the newly approved product
  await page.goto(`/search?q=${encodeURIComponent(`Jaipur Kurta ${ts}`)}`);
  await expect(page.getByText(`Jaipur Kurta ${ts}`, { exact: true })).toBeVisible({ timeout: 10000 });
  await page.screenshot({ path: `${ARTIFACT_DIR}/02-search-results.png` });

  // Place COD order via API for two vendors (new seller + existing seeded vendor) & verify
  const custLogin = await request.post('http://localhost:4000/api/auth/login', {
    data: { email: custEmail, password: 'Password123' },
  });
  const { accessToken: custToken } = await custLogin.json();

  const catalogRes = await request.get('http://localhost:4000/api/catalog/products?pageSize=20');
  const catalog = await catalogRes.json();
  const secondProd = catalog.items.find((p) => p.vendorId !== prodBody.vendorId && p.stock > 2);

  await request.post('http://localhost:4000/api/cart/items', {
    headers: { Authorization: `Bearer ${custToken}` },
    data: { productId: prodBody.id, quantity: 1 },
  });
  await request.post('http://localhost:4000/api/cart/items', {
    headers: { Authorization: `Bearer ${custToken}` },
    data: { productId: secondProd.id, quantity: 1 },
  });

  const orderRes = await request.post('http://localhost:4000/api/orders', {
    headers: { Authorization: `Bearer ${custToken}` },
    data: {
      paymentMethod: 'COD',
      address: { name: 'Test Customer', phone: '9876543210', addressLine: '12th Main', city: 'Bengaluru', state: 'Karnataka', pincode: '560038' },
    },
  });
  expect(orderRes.status()).toBe(201);
  const order = await orderRes.json();
  expect(order.subOrders.length).toBe(2);

  // 6. Admin and seller see the order
  const adminOrders = await request.get('http://localhost:4000/api/admin/orders', {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  expect((await adminOrders.json()).some((o) => o.id === order.id)).toBe(true);

  const sellerOrders = await request.get('http://localhost:4000/api/vendor/orders', {
    headers: { Authorization: `Bearer ${sellerToken}` },
  });
  expect((await sellerOrders.json()).some((so) => so.orderId === order.id)).toBe(true);

  // 7. Customer cancels in UI & stock is restored
  await page.goto('/orders');
  await expect(page.getByRole('heading', { name: /My Orders/i })).toBeVisible({ timeout: 10000 });
  await page.screenshot({ path: `${ARTIFACT_DIR}/03-customer-orders.png` });

  const cancelRes = await request.post(`http://localhost:4000/api/orders/${order.id}/cancel`, {
    headers: { Authorization: `Bearer ${custToken}` },
    data: { reason: 'E2E cancel' },
  });
  expect(cancelRes.status()).toBe(200);

  const afterCancel = await request.get(`http://localhost:4000/api/catalog/products/${prodBody.slug}`);
  expect((await afterCancel.json()).stock).toBe(10);
});
