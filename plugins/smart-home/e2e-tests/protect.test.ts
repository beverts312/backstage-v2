import { expect, Page, test } from '@playwright/test';

/**
 * The devices of the fake UniFi Protect console of packages/dev-backend, on their entity
 * pages.
 */

const BACKEND = 'http://localhost:7024';
const pageOf = (type: string, id: string) =>
  `/catalog/default/device/protect-${type}-${id.padStart(24, '0')}`;
const CAMERA = pageOf('camera', 'c1');
const OFFLINE_CAMERA = pageOf('camera', 'c2');
const RECORDER = pageOf('recorder', 'a1');
const WINDOW_SENSOR = pageOf('sensor', 'b1');

/** Signs in through the dev app's user picker, in this page's own tab. */
async function signInTo(page: Page, name: string, path: string) {
  await page.goto(path);
  await page.getByRole('button', { name: `Sign in as ${name}` }).click();
}

const take = (page: Page) =>
  page.getByRole('button', { name: 'Show last snapshot' });

test('an admin takes a snapshot by keyboard, and leaving drops it', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', request => {
    if (request.url().endsWith('/snapshot')) requests.push(request.url());
  });
  await signInTo(page, 'Ada Admin', CAMERA);
  await expect(take(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Watch live' })).toHaveCount(0);
  expect(requests).toEqual([]);

  await take(page).focus();
  await page.keyboard.press('Enter');
  const image = page.getByAltText(/^Snapshot of .* from /);
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  expect(requests).toHaveLength(1);

  await page.goto(RECORDER);
  await page.goBack();
  await expect(take(page)).toBeVisible();
  await expect(image).toHaveCount(0);
  expect(requests).toHaveLength(1);
});

test('a camera that is offline says so', async ({ page }) => {
  await signInTo(page, 'Ada Admin', OFFLINE_CAMERA);
  await take(page).click();
  await expect(page.getByText('The camera is offline')).toBeVisible();
  await expect(page.getByAltText(/^Snapshot/)).toHaveCount(0);
});

test('a recorder has its devices, and a sensor what it is mounted on', async ({
  page,
}) => {
  await signInTo(page, 'Ada Admin', RECORDER);
  const devices = page.getByRole('list', { name: 'Its devices' });
  await expect(devices.getByRole('link')).toHaveCount(7);
  await page.goto(WINDOW_SENSOR);
  await expect(page.getByText('Mounted on')).toBeVisible();
  await expect(page.getByText('85%')).toBeVisible();
});

test('who may not see images has no button, and none from the backend', async ({
  page,
  request,
}) => {
  await signInTo(page, 'Alice Owner', CAMERA);
  await expect(page.getByText(/not allowed to see snapshots/)).toBeVisible();
  await expect(take(page)).toHaveCount(0);
  const name = CAMERA.split('/').at(-1);
  const response = await request.get(
    `${BACKEND}/api/smart-home/devices/default/${name}/snapshot`,
    {
      headers: {
        authorization: 'Bearer mock-user-token:{"sub":"user:default/alice"}',
      },
    },
  );
  expect(response.status()).toBe(403);
});
