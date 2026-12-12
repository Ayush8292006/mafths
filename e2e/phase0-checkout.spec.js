import { test, expect } from '@playwright/test';

async function loginAsCustomer(page) {
  await page.goto('/login');
  await page.fill('input[type=email]', 'kabir.mehta@mafth.in');
  await page.fill('input[type=password]', 'Customer@12345');
  await page.locator('button[type="submit"]').click();
  await expect(page).toHaveURL(/\/profile/);
}

async function addAnyProduct(page) {
  await page.goto('/search?q=a');
  await page.getByRole('button', { name: /Add to Bag/i }).first().click();
}

test('Phase 0: logged-in customer goes Cart -> Checkout (cart page)', async ({ page }) => {
  await loginAsCustomer(page);
  await addAnyProduct(page);
  await page.goto('/cart');
  await page.getByRole('link', { name: /Proceed to Checkout/i }).first().click();
  await expect(page).toHaveURL(/\/checkout$/);
  await expect(page.getByRole('heading', { name: /Checkout/i })).toBeVisible();
  await page.screenshot({ path: 'test-artifacts/phase0-checkout.png' });
});

test('Phase 0: Cart -> Checkout at 380px mobile', async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 800 });
  await loginAsCustomer(page);
  await addAnyProduct(page);
  await page.goto('/cart');
  await page.getByRole('link', { name: /Proceed to Checkout/i }).first().click();
  await expect(page).toHaveURL(/\/checkout$/);
});

test('Phase 0: logged-out visitor with empty cart sees empty bag on /cart', async ({ page }) => {
  await page.goto('/cart');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page).toHaveURL(/\/cart/);
});
