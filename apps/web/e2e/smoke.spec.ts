import { expect, test } from '@playwright/test';
import { E2E_PASSWORD } from './fixture';

test('sign in and see the synced usage', async ({ page }, info) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await page.locator('#password').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: /Sign in with password/ }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByText('$4.00').first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sample' }).first()).toBeVisible();
  await expect(page.getByText(/^Synced /).filter({ visible: true }).first()).toBeVisible();
  if (info.project.name === 'mobile') {
    await expect(page.locator('nav.tabs')).toBeVisible();
    await expect(page.locator('aside.side')).toBeHidden();
  } else {
    await expect(page.locator('aside.side')).toBeVisible();
    await expect(page.locator('nav.tabs')).toBeHidden();
  }
  const noOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(noOverflow).toBe(true);
});

test('is installable', async ({ request }) => {
  const manifest = await request.get('/manifest.webmanifest');
  expect(manifest.status()).toBe(200);
  const m = await manifest.json();
  expect(m.display).toBe('standalone');
  expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  for (const icon of m.icons) expect((await request.get(icon.src)).headers()['content-type']).toContain('image/png');
  const sw = await request.get('/sw.js');
  expect(sw.status()).toBe(200);
  expect(sw.headers()['cache-control']).toContain('no-cache');
});
