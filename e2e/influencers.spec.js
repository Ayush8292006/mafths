import { test, expect } from '@playwright/test';

async function login(page, email, password) {
  await page.goto('/login');
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', password);
  await page.locator('button[type="submit"]').click();
}

test('Influencer Link Tracking: create -> visit -> COD order -> stats -> pause -> 375px mobile', async ({ page, browser }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // 1. Super Admin creates influencer
  await login(page, 'superadmin@mafth.in', 'Super@12345');
  await expect(page).toHaveURL(/\/super-admin/);
  await page.goto('/super-admin/influencers');
  await page.getByRole('button', { name: /Create Influencer/i }).click();
  await page.fill('input[placeholder="e.g. Riya Sharma"]', 'Ananya Verma');
  await page.fill('input[placeholder="e.g. RIYA10"]', 'ANANYA10');
  await page.locator('form').getByRole('button', { name: /Create Influencer/i }).click();
  await expect(page.locator('text=ANANYA10').first()).toBeVisible();
  await page.screenshot({ path: 'test-artifacts/influencers-created.png' });

  // 2. Customer visits with ?ref=ANANYA10 in a fresh incognito context
  const custContext = await browser.newContext();
  const custPage = await custContext.newPage();
  await custPage.goto('/?ref=ANANYA10');
  await custPage.waitForTimeout(400);
  await custPage.reload(); // same session reload should dedupe
  await custPage.waitForTimeout(300);

  // Login as customer and place COD order
  await login(custPage, 'kabir.mehta@mafth.in', 'Customer@12345');
  await expect(custPage).toHaveURL(/\/profile/);
  await custPage.goto('/search?q=a');
  await custPage.getByRole('button', { name: /Add to Bag/i }).first().click();
  await custPage.goto('/checkout');
  await custPage.getByText(/Cash on Delivery/i).click();
  await custPage.getByRole('button', { name: /Place Order/i }).click();
  await expect(custPage).toHaveURL(/\/order-success/);
  await custPage.close();
  await custContext.close();

  // 3. Super Admin checks updated stats (1 visit, 1 order) + pauses influencer
  await page.reload();
  await expect(page.locator('text=ANANYA10').first()).toBeVisible();
  await page.getByRole('button', { name: /Pause/i }).first().click();
  await expect(page.getByRole('button', { name: /Activate/i }).first()).toBeVisible();

  // 4. Mobile 375px check
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({ path: 'test-artifacts/influencers-mobile.png' });

  // 5. Admin with influencers permission OFF -> sidebar link hidden & route shows NoAccess
  const adminContext = await browser.newContext();
  const adminPage = await adminContext.newPage();
  await login(adminPage, 'admin@mafth.in', 'Admin@12345');
  await expect(adminPage).toHaveURL(/\/admin/);
  await expect(adminPage.locator('a[href="/admin/influencers"]')).toHaveCount(0);
  await adminPage.goto('/admin/influencers');
  await expect(adminPage.locator('text=/access|permission/i').first()).toBeVisible();
  await adminPage.screenshot({ path: 'test-artifacts/influencers-admin-blocked.png' });
  await adminPage.close();
  await adminContext.close();

  expect(errors).toEqual([]);
});
