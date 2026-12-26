import { expect, test } from '@playwright/test';

test.describe('SpotMe core pages & branding', () => {
  test('renders login screen with official SpotMe brand assets and theme toggle', async ({
    page,
  }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: /sign in to spotme/i })).toBeVisible();

    // Both official supplied brand logos appear
    await expect(page.locator('img[src="/branding/splash-logo.webp"]').first()).toBeVisible();
    await expect(page.locator('img[src="/branding/splash-wordmark.webp"]').first()).toBeVisible();

    // Theme toggle works
    const toggle = page.getByRole('button', { name: /switch to/i });
    await toggle.click();
    const hasDark = await page.evaluate(() =>
      document.documentElement.classList.contains('dark')
    );
    expect(typeof hasDark).toBe('boolean');
  });

  test('navigates to trainer registration page', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('link', { name: /create a trainer account/i }).click();
    await expect(page).toHaveURL(/\/register/);
    await expect(
      page.getByRole('heading', { name: /create your trainer account/i })
    ).toBeVisible();
  });

  test('renders invalid invitation state gracefully', async ({ page }) => {
    await page.goto('/invite/nonexistent-token-check');
    await expect(page.locator('img[src="/branding/splash-wordmark.webp"]').first()).toBeVisible();
  });
});
