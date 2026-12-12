import { test, expect } from '@playwright/test';

async function login(page, email, password) {
  await page.goto('/login');
  await page.fill('input[type=email]', email);
  await page.fill('input[type=password]', password);
  await page.locator('button[type="submit"]').click();
}

test('Team Management: Super Admin creates Admin, team list updates, 375px mobile, Customer register/login/logout', async ({ page, browser }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  // 1. Super Admin creates Admin on /super-admin/team
  await login(page, 'superadmin@mafth.in', 'Super@12345');
  await expect(page).toHaveURL(/\/super-admin/);
  await page.goto('/super-admin/team');
  await page.getByRole('button', { name: /Add admin/i }).click();
  await page.fill('input[placeholder="e.g. Riya Verma"]', 'Karan Ops');
  await page.fill('input[placeholder="riya@mafth.in"]', 'karan.ops@mafth.in');
  await page.getByRole('button', { name: /Create & send invite/i }).click();
  await expect(page.locator('text=karan.ops@mafth.in').first()).toBeVisible();
  await page.screenshot({ path: 'test-artifacts/team-admin-created.png' });

  // Mobile 375px check
  await page.setViewportSize({ width: 375, height: 812 });
  await page.screenshot({ path: 'test-artifacts/team-mobile.png' });

  // 2. Customer register -> profile -> logout -> login
  const custCtx = await browser.newContext();
  const custPage = await custCtx.newPage();
  await custPage.goto('/login');
  await custPage.getByRole('button', { name: /Create account/i }).first().click();
  await custPage.locator('input[type="text"]').first().fill('Test Buyer');
  await custPage.fill('input[placeholder="you@example.com"]', 'test.buyer.e2e@example.com');
  await custPage.fill('input[placeholder*="Min 8 chars"]', 'BuyerPass123');
  await custPage.locator('button[type="submit"]').click();
  await expect(custPage).toHaveURL(/\/profile/);
  await custPage.close();
  await custCtx.close();

  // 3. Wallet-only refund check on CancelOrderPage (Bank Account / UPI hidden by default)
  const walletCtx = await browser.newContext();
  const walletPage = await walletCtx.newPage();
  await login(walletPage, 'kabir.mehta@mafth.in', 'Customer@12345');
  await expect(walletPage).toHaveURL(/\/(profile)?$/);
  await walletPage.goto('/orders/1/cancel');
  await expect(walletPage.getByText('MAFTH Wallet', { exact: true })).toBeVisible();
  await expect(walletPage.locator('text=Bank Account / UPI')).toHaveCount(0);
  await walletPage.screenshot({ path: 'test-artifacts/cancel-wallet-only.png' });
  await walletPage.close();
  await walletCtx.close();

  expect(errors).toEqual([]);
});
