import { expect, Page, test } from '@playwright/test';
import { resolve } from 'node:path';

/**
 * The maps plugin against its dev app and packages/dev-backend, which has a fake geocoder.
 * Nothing here may reach Google.
 */

/** Hosts other than this machine that the page asked for something. */
let hosts: Set<string>;

test.beforeEach(async ({ context }) => {
  hosts = new Set();
  await context.route(
    url => url.hostname !== 'localhost',
    route => {
      const { hostname, pathname } = new URL(route.request().url());
      hosts.add(hostname);
      return hostname === 'maps.googleapis.com' && pathname === '/maps/api/js'
        ? route.fulfill({
            contentType: 'text/javascript',
            path: resolve(__dirname, 'fakeGoogleMaps.js'),
          })
        : route.abort();
    },
  );
});

const list = (page: Page) =>
  page.getByRole('list', { name: 'Places and contacts' });

/** Opens the page as one of the dev backend's users. */
async function open(page: Page, user: string, count: number, search = '') {
  // Not in the frame, which can't have any storage.
  await page.addInitScript(ref => {
    if (window === window.top) {
      sessionStorage.setItem('maps-dev-user', ref);
    }
  }, `user:default/${user}`);
  // The catalog takes a while to read the examples after the backend starts.
  await expect(async () => {
    await page.goto(`/map${search}`);
    await expect(list(page).getByRole('listitem')).toHaveCount(count, {
      timeout: 5_000,
    });
  }).toPass({ timeout: 50_000 });
}

test('lists everything with how exactly it was found, and opens one', async ({
  page,
}) => {
  await open(page, 'alice', 6);
  for (const [title, found] of [
    ['Example house', 'Building · Found: address'],
    ['Example cabin', 'Building · Found: state or region'],
    ['Example workshop', 'Building · Not found'],
    ['Jane Example', 'Contact · Found: city'],
    ['John Example', 'Contact · Found: state or region'],
    ['Mary Example', 'Contact · Found: country'],
  ]) {
    await expect(
      list(page).getByRole('listitem').filter({ hasText: title }),
    ).toContainText(found);
  }
  await list(page).getByRole('link', { name: 'Jane Example' }).click();
  await expect(page).toHaveURL(/\/catalog\/contacts\/user\/jane-example/);
});

test('filters by type and precision, and keeps that in the URL', async ({
  page,
}) => {
  await open(page, 'alice', 6);
  await page.getByRole('radio', { name: 'Contacts', exact: true }).click();
  await expect(list(page).getByRole('listitem')).toHaveCount(3);
  await page.getByRole('radio', { name: 'City' }).click();
  await expect(list(page).getByRole('link')).toHaveText(['Jane Example']);
  await expect(page).toHaveURL(/type=contact&precision=city/);

  await page.reload();
  await expect(list(page).getByRole('link')).toHaveText(['Jane Example']);
});

test("doesn't tell those without access that there are contacts", async ({
  page,
}) => {
  const response = page.waitForResponse(/\/api\/maps\/locations$/);
  await open(page, 'bob', 3);
  expect(await (await response).text()).not.toMatch(/contact/i);
  await page.getByRole('radio', { name: 'Contacts', exact: true }).click();
  await expect(page.getByText('Nothing to show')).toBeVisible();
});

test('has a marker for each area, which opens what is there', async ({
  page,
}) => {
  const violations: string[] = [];
  page.on('console', message => {
    if (/content security policy/i.test(message.text())) {
      violations.push(message.text());
    }
  });
  await open(page, 'alice', 6);
  const map = page.frameLocator('iframe[title="Map"]');
  await expect(map.getByRole('button')).toHaveCount(4);
  await expect(
    map.getByTitle('1 Example Street, Springfield, IL 00000, US'),
  ).toHaveText('Pin');

  await map.getByTitle('Somewhere in Colorado, US (2)').click();
  const chosen = page.getByRole('region', { name: 'Chosen on the map' });
  await expect(chosen).toBeFocused();
  await expect(chosen.getByRole('link')).toHaveText([
    'Example cabin',
    'John Example',
  ]);

  await page
    .getByRole('button', { name: 'Show Example house on the map' })
    .press('Enter');
  await expect(chosen.getByRole('link')).toHaveText(['Example house']);
  await expect(map.locator('#map')).toHaveAttribute('data-zoom', '15');

  expect(violations).toEqual([]);
  // Only its script, which is the stand-in.
  expect([...hosts]).toEqual(['maps.googleapis.com']);
});

test("keeps Google's script away from the app", async ({ page }) => {
  await open(page, 'alice', 6);
  await expect(
    page.frameLocator('iframe[title="Map"]').getByRole('button'),
  ).toHaveCount(4);
  const frame = page.frames().find(each => each.url().endsWith('/maps/frame'))!;
  const attempt = (what: 'parent' | 'storage') =>
    frame.evaluate(name => {
      try {
        return String(
          name === 'parent' ? window.parent.document : window.localStorage,
        );
      } catch (error) {
        return (error as Error).name;
      }
    }, what);
  expect(await attempt('parent')).toBe('SecurityError');
  expect(await attempt('storage')).toBe('SecurityError');
});

test('still has the list if Google cannot be reached', async ({
  context,
  page,
}) => {
  await context.route(/maps\.googleapis\.com/, route => route.abort());
  await open(page, 'alice', 6);
  await expect(page.getByRole('alert')).toContainText('Could not load the map');
  await expect(list(page).getByRole('listitem')).toHaveCount(6);
});
