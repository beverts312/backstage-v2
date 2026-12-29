import { cp, mkdir, readFile, utimes } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { expect, Locator, Page, test } from '@playwright/test';

/**
 * The media plugin against its dev app and packages/dev-backend, which has example
 * assets, and scans a folder that starts empty.
 */

const BACKEND = 'http://localhost:7021';
const EXAMPLES = resolve(
  __dirname,
  '../../../packages/dev-backend/examples/media',
);

/** Signs in through the dev app's user picker, in this page's own tab. */
async function signInTo(page: Page, name: string, path: string) {
  await page.goto(path);
  await page.getByRole('button', { name: `Sign in as ${name}` }).click();
}

const assetPath = (name: string) => `/catalog/default/mediaasset/${name}`;
const fileUrl = (name: string, index = 0) =>
  `${BACKEND}/api/media/assets/default/${name}/files/${index}`;

const cards = (page: Page) =>
  page.getByRole('list', { name: 'Media assets' }).getByRole('listitem');
const card = (page: Page, name: string) =>
  cards(page).filter({ hasText: name });
const heading = (page: Page, name: string) =>
  page.getByRole('heading', { name, exact: true }).first();
/** The player has the asset's title as its name. */
const player = (page: Page, type: 'audio' | 'video') => page.locator(type);

/** Whether the picture is really there, and not only its element. */
const isLoaded = (picture: Locator) =>
  picture.evaluate(
    (img: HTMLImageElement) => img.complete && img.naturalWidth > 0,
  );

type Media = HTMLVideoElement | HTMLAudioElement;
const timeOf = (media: Locator) =>
  media.evaluate((element: Media) => element.currentTime);

async function expectPlaysAndSeeks(media: Locator, seekTo: number) {
  await expect
    .poll(() => media.evaluate((element: Media) => element.duration))
    .toBeGreaterThan(seekTo + 1);

  await media.evaluate(async (element: Media) => {
    element.muted = true;
    await element.play();
  });
  await expect.poll(() => timeOf(media)).toBeGreaterThan(0.2);

  await media.evaluate((element: Media, time) => {
    element.currentTime = time;
  }, seekTo);
  // It goes on from there, and doesn't start anew.
  await expect.poll(() => timeOf(media)).toBeGreaterThan(seekTo + 0.2);
  expect(
    await media.evaluate((element: Media) => element.error?.message),
  ).toBeUndefined();
}

test.describe('media', () => {
  // The backend answers before its catalog has the example assets, and pages don't
  // look again.
  test.beforeAll(async ({ request }) => {
    const user = JSON.stringify({ sub: 'user:default/admin' });
    const entities = `${BACKEND}/api/catalog/entities/by-name/mediaasset/default`;
    for (const name of [
      'fractal-zoom',
      'game-of-life',
      'planning-session',
      'summer-banner',
    ]) {
      await expect
        .poll(
          async () => {
            const answer = await request.get(`${entities}/${name}`, {
              headers: { Authorization: `Bearer mock-user-token:${user}` },
            });
            return answer.status();
          },
          { timeout: 60_000 },
        )
        .toBe(200);
    }
  });

  // Harmless: a list changed size while it was being positioned. But the dev server
  // would cover the page with it.
  test.beforeEach(({ context }) =>
    context.addInitScript(() =>
      window.addEventListener('error', event => {
        if (event.message.startsWith('ResizeObserver loop')) {
          event.stopImmediatePropagation();
        }
      }),
    ),
  );

  test('shows assets as cards, with filters in the URL', async ({ page }) => {
    await signInTo(page, 'Bob Reader', '/media');
    await expect(card(page, 'Fractal zoom')).toBeVisible();
    await expect(card(page, 'Fractal zoom')).toContainText('Video · 0:12');
    await expect(card(page, 'Chimes')).toContainText('Audio · 0:16');

    // One thumbnail is in a folder, and the other in a bucket.
    for (const name of ['Fractal zoom', 'Chimes']) {
      const picture = card(page, name).locator('img');
      await picture.scrollIntoViewIfNeeded();
      await expect.poll(() => isLoaded(picture)).toBe(true);
    }

    await page.getByRole('textbox', { name: 'Search' }).fill('chimes');
    await expect(cards(page)).toHaveCount(1);
    await expect(page).toHaveURL(/text.*=chimes/);
    await page.reload();
    await expect(card(page, 'Chimes')).toBeVisible();
    await expect(cards(page)).toHaveCount(1);

    await card(page, 'Chimes').click();
    await expect(heading(page, 'Chimes')).toBeVisible();
    await expect(player(page, 'audio')).toBeVisible();
  });

  test('plays and seeks a video in a folder', async ({ page }) => {
    await signInTo(page, 'Bob Reader', assetPath('fractal-zoom'));
    const video = player(page, 'video');
    await expectPlaysAndSeeks(video, 8);
    // The proxy in the folder, which Backstage streams.
    expect(
      await video.evaluate((element: Media) => element.currentSrc),
    ).toContain('/api/media/assets/default/fractal-zoom/files/1');
    const part = await page.request.get(fileUrl('fractal-zoom', 1), {
      headers: { Range: 'bytes=100-199' },
    });
    expect(part.status()).toBe(206);
    expect((await part.body()).length).toBe(100);
  });

  test('plays and seeks files in buckets without going through Backstage', async ({
    page,
  }) => {
    await signInTo(page, 'Bob Reader', assetPath('game-of-life'));
    await expectPlaysAndSeeks(player(page, 'video'), 6);
    const answer = await page.request.get(fileUrl('game-of-life'), {
      maxRedirects: 0,
    });
    expect(answer.status()).toBe(302);
    expect(answer.headers().location).toContain('/fixtures/signed-gcs/');

    await page.goto(assetPath('chimes'));
    await expectPlaysAndSeeks(player(page, 'audio'), 10);
  });

  test('shows files of a bucket that is only in the catalog', async ({
    page,
  }) => {
    await signInTo(page, 'Bob Reader', '/media');
    const picture = card(page, 'summer-banner').locator('img');
    await picture.scrollIntoViewIfNeeded();
    await expect.poll(() => isLoaded(picture)).toBe(true);
    const answer = await page.request.get(fileUrl('summer-banner'), {
      maxRedirects: 0,
    });
    expect(answer.status()).toBe(302);
    expect(answer.headers().location).toContain('/fixtures/signed-storage/');
  });

  test('shows a restricted asset only to those who may see it', async ({
    page,
    browser,
  }) => {
    const other = await (await browser.newContext()).newPage();
    await signInTo(page, 'Alice Owner', '/media');
    await signInTo(other, 'Bob Reader', '/media');

    await expect(card(page, 'Planning session')).toBeVisible();
    await expect(card(other, 'Bob')).toBeVisible();
    await expect(card(other, 'Planning session')).toHaveCount(0);
    await other.getByRole('textbox', { name: 'Search' }).fill('planning');
    await expect(
      other.getByText('No media assets match these filters.'),
    ).toBeVisible();

    await page.goto(assetPath('planning-session'));
    await expectPlaysAndSeeks(player(page, 'video'), 2);

    await other.goto(assetPath('planning-session'));
    await expect(other.getByText(/not found/i).first()).toBeVisible();
    await expect(player(other, 'video')).toHaveCount(0);

    // Bob has the cookie, and gets the same answer as for an asset that isn't there.
    expect((await other.request.get(fileUrl('fractal-zoom', 1))).status()).toBe(
      200,
    );
    const restricted = await other.request.get(fileUrl('planning-session'));
    const missing = await other.request.get(fileUrl('no-such-asset'));
    expect(restricted.status()).toBe(404);
    expect(missing.status()).toBe(404);
    expect((await page.request.get(fileUrl('planning-session'))).status()).toBe(
      200,
    );
  });

  test('makes an asset of files that are put in a scanned folder', async ({
    page,
  }) => {
    const name = `drop-${Date.now()}`;
    const folder = join(process.env.MEDIA_E2E_INBOX!, name);
    await mkdir(folder, { recursive: true });
    // A file counts once it hasn't changed for a minute.
    const earlier = new Date(Date.now() - 5 * 60_000);
    for (const [from, to] of [
      ['nas/fractal-zoom/thumb.jpg', 'thumb.jpg'],
      ['gcs/game-of-life/life.webm', 'original.webm'],
    ]) {
      await cp(join(EXAMPLES, from), join(folder, to));
      await utimes(join(folder, to), earlier, earlier);
    }

    // The scan writes YAML beside the files.
    const yaml = () => readFile(join(folder, 'asset.yaml'), 'utf8');
    await expect.poll(() => yaml().catch(() => '')).toContain('MediaAsset');

    await signInTo(page, 'Alice Owner', `/media?filters[text]=${name}`);
    await expect(async () => {
      await page.reload();
      await expect(card(page, name)).toBeVisible({ timeout: 3_000 });
    }).toPass();
    const picture = card(page, name).locator('img');
    await expect.poll(() => isLoaded(picture)).toBe(true);
    await card(page, name).click();
    await expectPlaysAndSeeks(player(page, 'video'), 6);

    // Its owner names it, which goes to the same YAML and stays there.
    await page.getByRole('button', { name: 'Edit asset' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Title').fill(`Dropped ${name}`);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(heading(page, `Dropped ${name}`)).toBeVisible();
    expect(await yaml()).toContain(`title: Dropped ${name}`);
  });
});
