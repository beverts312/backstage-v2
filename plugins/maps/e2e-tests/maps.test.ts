import { APIRequestContext, expect, Page, test } from '@playwright/test';
import { resolve } from 'node:path';

/**
 * The maps plugin against its dev app and packages/dev-backend, which has a fake geocoder.
 * Nothing here may reach Google.
 */

const BACKEND = 'http://localhost:7026';

// The browser connects to the host of a frame before the route below can stop it.
test.use({
  launchOptions: { args: ['--host-rules=MAP *.google.com localhost:1'] },
});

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
  page.getByRole('list', { name: 'Places and people' });

/** Signs in as one of the dev backend's users, for every page that is opened after this. */
const signIn = (page: Page, user: string) =>
  // Not in the frame, which can't have any storage.
  page.addInitScript(ref => {
    if (window === window.top) {
      sessionStorage.setItem('maps-dev-user', ref);
    }
  }, `user:default/${user}`);

/** Opens the page as one of them. */
async function open(
  page: Page,
  user: string,
  count: number,
  search = '?list=shown',
) {
  await signIn(page, user);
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
    ['Jane Example', 'Person · Found: city'],
    ['John Example', 'Person · Found: state or region'],
    ['Mary Example', 'Person · Found: country'],
  ]) {
    await expect(
      list(page).getByRole('listitem').filter({ hasText: title }),
    ).toContainText(found);
  }
  await list(page).getByRole('link', { name: 'Jane Example' }).click();
  await expect(page).toHaveURL(/\/catalog\/people\/user\/jane-example/);
});

test('filters by type and precision, and keeps that in the URL', async ({
  page,
}) => {
  await open(page, 'alice', 6);
  await page.getByRole('radio', { name: 'People', exact: true }).click();
  await expect(list(page).getByRole('listitem')).toHaveCount(3);
  await page.getByRole('radio', { name: 'City' }).click();
  await expect(list(page).getByRole('link')).toHaveText(['Jane Example']);
  await expect(page).toHaveURL(/type=person&precision=city/);

  await page.reload();
  await expect(list(page).getByRole('link')).toHaveText(['Jane Example']);
});

test('has the list collapsed until someone opens it', async ({ page }) => {
  await open(page, 'alice', 6);
  await page.goto('/map');
  const toggle = page.getByRole('button', { name: 'List', exact: true });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(list(page)).toHaveCount(0);
  await toggle.click();
  await expect(list(page).getByRole('listitem')).toHaveCount(6);
  await expect(page).toHaveURL(/list=shown/);
  await toggle.click();
  await expect(list(page)).toHaveCount(0);
});

test("doesn't tell those without access that there are people", async ({
  page,
}) => {
  const response = page.waitForResponse(/\/api\/maps\/locations$/);
  await open(page, 'bob', 3);
  expect(await (await response).text()).not.toMatch(/person/i);
  await page.getByRole('radio', { name: 'People', exact: true }).click();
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

test.describe('media', () => {
  const COLLECTION = '/catalog/default/mediacollection/house-pictures';
  const mapOf = (page: Page) => page.frameLocator('iframe[title="Map"]');
  const chosenOn = (page: Page) =>
    page.getByRole('region', { name: 'Chosen on the map' });
  const assets = (page: Page) =>
    page.getByRole('list', { name: 'Media assets' });

  /** What the backend answers a user, whatever the page makes of it. */
  async function getLocated(request: APIRequestContext, user: string) {
    const sub = JSON.stringify({ sub: `user:default/${user}` });
    const answer = await request.get(`${BACKEND}/api/maps/media`, {
      headers: { Authorization: `Bearer mock-user-token:${sub}` },
    });
    return answer.text();
  }

  test.beforeAll(async ({ request }) => {
    // The catalog takes a while to read the examples after the backend starts.
    for (const name of ['sunset', 'planning-session', 'summer-banner']) {
      await expect
        .poll(() => getLocated(request, 'admin'), { timeout: 60_000 })
        .toContain(name);
    }
  });

  test('shows an asset on its page, where someone corrected it', async ({
    page,
  }) => {
    await signIn(page, 'bob');
    await page.goto('/catalog/default/mediaasset/sunset');
    const map = page.locator('iframe[title^="Map of"]');
    // Not in Chicago, as the file says.
    await expect(map).toHaveAttribute('title', 'Map of 39.7817, -89.6501');
    const src = (await map.getAttribute('src'))!;
    expect(new URL(src).hostname).toBe('www.google.com');
    expect(src).not.toMatch(/sunset|41\.8/i);
  });

  test('puts an asset on the map once an editor sets its location', async ({
    page,
  }) => {
    await signIn(page, 'alice');
    await page.goto('/catalog/default/mediaasset/launch-jingle');
    const setLocation = async (text: string) => {
      await page.getByRole('button', { name: 'Edit asset' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByLabel('Location').fill(text);
      await dialog.getByRole('button', { name: 'Save' }).click();
      await expect(dialog).toHaveCount(0);
    };
    await setLocation('10.5, 20.25');
    await expect(
      page.locator('iframe[title="Map of 10.5, 20.25"]'),
    ).toBeVisible();
    await page.goto('/map?list=shown&type=media');
    await expect(
      assets(page).getByRole('link', { name: 'Launch jingle' }),
    ).toBeVisible();

    await page.goBack();
    await setLocation('');
    await expect(page.locator('iframe[title^="Map of"]')).toHaveCount(0);
  });

  test('has a tab for collections, which asks Google only once it is open', async ({
    page,
  }) => {
    await signIn(page, 'alice');
    await page.goto(COLLECTION);
    const tab = page.locator(`a[href$="${COLLECTION}/map"]`);
    await expect(tab).toBeVisible();
    expect([...hosts]).toEqual([]);

    await tab.click();
    await expect(page.getByText('2 of 3 assets have a location')).toBeVisible();
    await mapOf(page).getByTitle('2 media assets').click();
    // They are apart, so this zooms in.
    await expect(mapOf(page).getByTitle('Media asset')).toHaveCount(2);
    await mapOf(page).getByTitle('Media asset').first().click();
    await expect(chosenOn(page).getByRole('listitem')).toHaveCount(1);
    expect([...hosts]).toEqual(['maps.googleapis.com']);
  });

  test('tells nobody about an asset that they may not view', async ({
    page,
    request,
  }) => {
    expect(await getLocated(request, 'alice')).toContain('planning-session');
    expect(await getLocated(request, 'bob')).not.toMatch(/planning/i);

    await signIn(page, 'bob');
    await page.goto(`${COLLECTION}/map`);
    await expect(page.getByText('1 of 2 assets have a location')).toBeVisible();
    await expect(mapOf(page).getByTitle(/media asset/i)).toHaveCount(1);
    await page.goto('/map?list=shown&type=media');
    await expect(
      assets(page).getByRole('link', { name: 'Sunset' }),
    ).toBeVisible();
    await expect(page.getByText('Planning session')).toHaveCount(0);
  });

  test('shows thumbnails of what is chosen, and not to Google', async ({
    page,
  }) => {
    const askedByFrame: string[] = [];
    page.on('request', each => {
      if (!each.isNavigationRequest() && each.frame() !== page.mainFrame()) {
        askedByFrame.push(each.url());
      }
    });
    await open(page, 'alice', 6);
    await expect(mapOf(page).getByRole('button')).toHaveCount(4);
    await page.getByRole('radio', { name: 'Media', exact: true }).click();
    await expect(page).toHaveURL(/type=media/);
    await page
      .getByRole('button', { name: 'Show Sunset on the map' })
      .press('Enter');
    const card = chosenOn(page).getByRole('listitem');
    await expect(card).toContainText('SunsetImage');
    await expect
      .poll(() =>
        card
          .locator('img')
          .evaluate((image: HTMLImageElement) => image.naturalWidth),
      )
      .toBeGreaterThan(0);
    // Only its script.
    expect(askedByFrame.map(url => new URL(url).hostname)).toEqual([
      'maps.googleapis.com',
    ]);

    await card.click();
    await expect(page).toHaveURL(/\/mediaasset\/sunset/);
  });
});
