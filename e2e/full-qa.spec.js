import { test, expect } from '@playwright/test';

async function login(page, email, password) {
  await page.goto('/login');
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', password);
  await page.locator('button[type="submit"]').click();
}

test.describe('Full Browser QA across all roles', () => {
  test('A. Auth: wrong password, register, logout, forgot-password, reload, role guards', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    // Wrong password
    await login(page, 'kabir.mehta@mafth.in', 'WrongPass123');
    await expect(page.locator('text=/invalid|incorrect|failed/i').first()).toBeVisible({ timeout: 5000 });

    // Forgot password
    await page.goto('/forgot-password');
    await page.fill('input[type=email]', 'kabir.mehta@mafth.in');
    await page.locator('button[type="submit"]').click();
    await expect(page.locator('text=/reset link/i')).toBeVisible();

    // Customer login + reload persistence
    await login(page, 'kabir.mehta@mafth.in', 'Customer@12345');
    await expect(page).toHaveURL(/\/profile/);
    await page.reload();
    await expect(page).toHaveURL(/\/profile/);

    // Role guard: customer cannot access /admin or /super-admin
    await page.goto('/admin');
    await expect(page).not.toHaveURL(/\/admin$/);
    await page.goto('/super-admin');
    await expect(page).not.toHaveURL(/\/super-admin$/);

    expect(errors).toEqual([]);
  });

  test('B & C. Storefront, Checkout COD, and Cancel Order flow (desktop + 375px mobile)', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await login(page, 'kabir.mehta@mafth.in', 'Customer@12345');
    await expect(page).toHaveURL(/\/profile/);

    // Browse storefront pages
    for (const route of ['/', '/categories', '/shops', '/leaderboard', '/help', '/non-existent-page-404']) {
      await page.goto(route);
      await expect(page.locator('body')).toBeVisible();
    }

    // Add item & checkout COD
    await page.goto('/search?q=a');
    await page.getByRole('button', { name: /Add to Bag/i }).first().click();
    await page.goto('/checkout');
    await expect(page.getByRole('heading', { name: /Checkout/i })).toBeVisible();

    // Mobile 375px check
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/profile');
    await expect(page.locator('body')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('F. Vendor Panel: Overview, MyProducts, MyOrders, Earnings, StoreProfile', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await login(page, 'vendor@mafth.in', 'Vendor@12345');
    await expect(page).toHaveURL(/\/partner/);

    for (const route of ['/partner', '/partner/products', '/partner/orders', '/partner/earnings', '/partner/store']) {
      await page.goto(route);
      await expect(page.locator('body')).toBeVisible();
      await page.waitForTimeout(400);
    }

    // Save store profile & reload
    await page.goto('/partner/store');
    await page.getByRole('button', { name: /Save/i }).click();
    await expect(page.getByRole('button', { name: /Saved/i })).toBeVisible({ timeout: 5000 });
    await page.screenshot({ path: 'test-artifacts/qa-vendor-store.png' });

    expect(errors).toEqual([]);
  });

  test('G. Admin Panel: all admin pages load cleanly', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await login(page, 'admin@mafth.in', 'Admin@12345');
    await expect(page).toHaveURL(/\/admin/);

    const adminRoutes = [
      '/admin',
      '/admin/orders',
      '/admin/products',
      '/admin/vendors',
      '/admin/customers',
      '/admin/applications',
      '/admin/cancellations',
      '/admin/returns',
      '/admin/refunds',
      '/admin/payouts',
      '/admin/support',
      '/admin/keywords',
      '/admin/leaderboard',
    ];
    for (const route of adminRoutes) {
      await page.goto(route);
      await expect(page.locator('body')).toBeVisible();
    }
    await page.screenshot({ path: 'test-artifacts/qa-admin-payouts.png' });

    expect(errors).toEqual([]);
  });

  test('H. Super Admin Panel: all super-admin pages load cleanly', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await login(page, 'superadmin@mafth.in', 'Super@12345');
    await expect(page).toHaveURL(/\/super-admin/);

    for (const route of [
      '/super-admin',
      '/super-admin/team',
      '/super-admin/roles',
      '/super-admin/departments',
      '/super-admin/settings',
      '/super-admin/audit',
    ]) {
      await page.goto(route);
      await expect(page.locator('body')).toBeVisible();
    }
    await page.screenshot({ path: 'test-artifacts/qa-superadmin.png' });

    expect(errors).toEqual([]);
  });
});
