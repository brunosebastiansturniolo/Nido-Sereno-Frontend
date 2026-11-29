import { expect, test } from '@playwright/test';

test('muestra el logo de Nido Sereno y carga su imagen', async ({ page }) => {
  await page.goto('/');

  const logo = page.locator('header img[src="nido-sereno-logo.svg"]');
  await expect(logo).toBeVisible();
  await expect.poll(() => logo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);

  const brandName = page.locator('header a').first();
  await expect(brandName).toHaveCSS('color', 'rgb(23, 74, 53)');
});

test('publica un favicon raster de marca que Google puede indexar', async ({ page }) => {
  await page.goto('/');

  const favicon = page.locator('link[rel="icon"]');
  await expect(favicon).toHaveAttribute('type', 'image/png');
  await expect(favicon).toHaveAttribute('sizes', '128x128');

  const faviconPath = await favicon.getAttribute('href');
  expect(faviconPath).toBeTruthy();
  const response = await page.request.get(new URL(faviconPath!, page.url()).toString());
  expect(response.ok()).toBeTruthy();
  expect(response.headers()['content-type']).toContain('image/png');
});