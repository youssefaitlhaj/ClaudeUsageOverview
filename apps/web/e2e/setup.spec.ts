import { expect, test } from '@playwright/test';
import { E2E_PASSWORD, payload } from './fixture';

test('first run: create the owner, a device token, and sync', async ({ page, request }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/setup$/);
  await page.locator('#password').fill(E2E_PASSWORD);
  await page.locator('#confirm').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Create owner account' }).click();
  await expect(page).toHaveURL(/\/settings\?welcome=1$/);

  await page.locator('#device-name').fill('e2e-mac');
  await page.getByRole('button', { name: 'Create device token' }).click();
  const token = (await page.locator('#device-token').textContent())!;
  expect(token).toMatch(/^cuo_/);

  const res = await request.post('/api/ingest', { headers: { authorization: `Bearer ${token}` }, data: payload });
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ sessions: 1, events: 1 });
});
