import { expect, Locator, Page, test } from '@playwright/test';

/**
 * The media plugin against its dev app and packages/dev-backend, which has example
 * assets.
 */

const BACKEND = 'http://localhost:7021';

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

    await page.getByRole('searchbox', { name: 'Search media' }).fill('chimes');
    await expect(cards(page)).toHaveCount(1);
    await expect(page).toHaveURL(/text.*=chimes/);
    await page.reload();
    await expect(card(page, 'Chimes')).toBeVisible();
    await expect(cards(page)).toHaveCount(1);

    await card(page, 'Chimes').click();
    await expect(heading(page, 'Chimes')).toBeVisible();
    await expect(player(page, 'audio')).toBeVisible();
  });

  test('selects several assets, to run a workflow on them', async ({
    page,
  }) => {
    await signInTo(page, 'Bob Reader', '/media');
    // The box itself is hidden, and its label takes the click.
    for (const name of ['Fractal zoom', 'Chimes']) {
      await card(page, name).locator('label').click();
    }
    await expect(page.getByText('2 selected')).toBeVisible();
    await expect(page).toHaveURL(/\/media\/assets/);
    await page.getByRole('button', { name: 'Run workflow' }).click();
    // Bob may see these, but not edit them.
    await expect(
      page.getByRole('dialog').getByText(/There are no workflows that you can/),
    ).toBeVisible();
  });

  test('has tabs for storage locations and workflow runs', async ({ page }) => {
    // What was shared before there were tabs still works.
    await signInTo(page, 'Bob Reader', '/media?filters[text]=chimes');
    await expect(page).toHaveURL(/\/media\/assets\?.*chimes/);
    await expect(cards(page)).toHaveCount(1);

    await page.getByRole('tab', { name: 'Storage locations' }).click();
    await expect(page).toHaveURL(/\/media\/storage$/);
    // Only buckets have a cost, if the size of a file in it is known.
    const usage = page.getByRole('grid', { name: 'Media files' });
    await expect(
      usage.getByRole('row', { name: /storefront-media/ }),
    ).toContainText('Unknown');
    await expect(
      usage.getByRole('row').filter({ hasText: /^example-media.*S3/ }),
    ).toContainText('$0.01');
    await expect(usage.getByRole('row', { name: /^nas/ })).toContainText('—');
    await expect(
      page.getByRole('img', { name: /^Share of each storage location/ }),
    ).toBeVisible();
    const defaults = page.getByRole('grid', { name: 'Default buckets' });
    await expect(
      defaults.getByRole('row', { name: /storefront-media/ }),
    ).toContainText('Imported assets, Thumbnails, Proxies');
    const others = page.getByRole('grid', { name: 'Other media buckets' });
    await expect(
      others.getByRole('link', { name: 'prod-assets' }),
    ).toBeVisible();
    await expect(others.getByText('storefront-media')).toHaveCount(0);

    await page.getByRole('tab', { name: 'Workflow runs' }).click();
    await expect(page).toHaveURL(/\/media\/workflow-runs$/);
    // There can be some, from trying it out on the same backend.
    await expect(
      page
        .getByText(/^There are no runs/)
        .or(page.getByRole('grid', { name: 'Workflow runs' })),
    ).toBeVisible();
  });

  test('plays and seeks a video in a folder', async ({ page }) => {
    await signInTo(page, 'Bob Reader', assetPath('fractal-zoom'));
    const video = player(page, 'video');
    await expectPlaysAndSeeks(video, 8);
    // The files are in the column beside it.
    const files = (await heading(page, 'Files').boundingBox())!;
    const { x, width } = (await video.boundingBox())!;
    expect(files.x).toBeGreaterThan(x + width);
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
    const picture = card(page, 'Summer banner').locator('img');
    await picture.scrollIntoViewIfNeeded();
    await expect.poll(() => isLoaded(picture)).toBe(true);
    const answer = await page.request.get(fileUrl('summer-banner'), {
      maxRedirects: 0,
    });
    expect(answer.status()).toBe(302);
    expect(answer.headers().location).toContain('/fixtures/signed-storage/');
  });

  test('lets the owner change the title, with a commit to the repo', async ({
    page,
  }) => {
    await signInTo(page, 'Alice Owner', assetPath('summer-banner'));
    await expect(heading(page, 'Summer banner')).toBeVisible();
    await page.getByRole('button', { name: 'Edit asset' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Title').fill('Autumn banner');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(heading(page, 'Autumn banner')).toBeVisible();
  });

  test('shows media on the page of a place, and adds some there', async ({
    page,
    browser,
  }) => {
    const house = '/catalog/default/place/example-house';
    const media = (on: Page) => on.getByRole('list', { name: 'Related media' });
    const other = await (await browser.newContext()).newPage();
    await signInTo(other, 'Bob Reader', house);
    await expect(
      media(other).getByRole('link', { name: 'Sunset' }),
    ).toBeVisible();
    // Bob may not see this one.
    await expect(media(other).getByText('Planning session')).toHaveCount(0);

    await signInTo(page, 'Alice Owner', house);
    await expect(media(page).getByText('Planning session')).toBeVisible();
    await page.getByRole('button', { name: 'Add media' }).click();
    const dialog = page.getByRole('dialog');
    // Alice may see this one, but not edit it.
    await expect(
      dialog.getByRole('checkbox', { name: /Launch poster/ }),
    ).toBeDisabled();
    // The box itself is hidden, and its label takes the click.
    await dialog.locator('label').filter({ hasText: 'Fractal zoom' }).click();
    await dialog.getByRole('button', { name: 'Add 1 asset' }).click();
    await expect(dialog.getByText('Saved 1 asset')).toBeVisible();
    await dialog.getByRole('button', { name: 'Close' }).last().click();
    await media(page)
      .getByRole('listitem')
      .filter({ hasText: 'Fractal zoom' })
      .click();
    await expect(heading(page, 'Fractal zoom')).toBeVisible();
    await expect(page.getByText('Related to', { exact: true })).toBeVisible();
  });

  test('has a tab with the workflow history, for editors', async ({
    page,
    browser,
  }) => {
    await signInTo(page, 'Alice Owner', assetPath('fractal-zoom'));
    await page.getByRole('link', { name: 'Workflow history' }).click();
    await expect(page).toHaveURL(/fractal-zoom\/workflow-history$/);
    // There may be no Temporal, or runs from trying it out on the same backend.
    await expect(
      page
        .getByText(/^No workflows have been run|^Temporal can't be reached/)
        .or(page.getByRole('grid', { name: 'Workflow runs' }))
        .first(),
    ).toBeVisible();

    const other = await (await browser.newContext()).newPage();
    await signInTo(
      other,
      'Bob Reader',
      `${assetPath('fractal-zoom')}/workflow-history`,
    );
    await expect(
      other.getByText(/^Only people who can edit this asset/),
    ).toBeVisible();
  });

  test('imports a file from a bucket that is no media store', async ({
    page,
    browser,
  }) => {
    const objects = '/catalog/default/resource/prod-assets/objects?folder=';
    await signInTo(page, 'Ada Admin', `${objects}css/`);
    await expect(page.getByText('site.css')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Import/ })).toHaveCount(0);

    await page.goto(`${objects}images/`);
    await page.getByRole('button', { name: 'Import evening_sky.jpg' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByLabel('Title')).toHaveValue('evening sky');
    await dialog.getByLabel('Title').fill('Evening sky');
    // All by themselves, as the app config says.
    const automatic = dialog.getByRole('list', { name: 'Runs automatically' });
    await expect(automatic.getByRole('listitem')).toHaveCount(3);
    await expect(dialog.getByText('Run after the import')).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Import' }).click();
    await dialog.getByRole('link', { name: 'Open evening-sky' }).click();
    await expect(heading(page, 'Evening sky')).toBeVisible();

    // Its YAML is in the default entity bucket, where it can be changed.
    await page.getByRole('button', { name: 'Edit asset' }).click();
    await page.getByRole('dialog').getByLabel('Title').fill('Late sky');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(heading(page, 'Late sky')).toBeVisible();
    await page.goto(
      '/catalog/default/resource/storefront-media/objects?folder=assets/evening-sky/',
    );
    await expect(page.getByText('asset.yaml')).toBeVisible();

    // Others see it, but can't import.
    const other = await (await browser.newContext()).newPage();
    await signInTo(other, 'Bob Reader', '/media');
    await expect(card(other, 'Late sky')).toBeVisible();
    const file = await other.request.get(fileUrl('evening-sky'));
    expect(file.status()).toBe(200);
    expect((await file.body()).length).toBe(33635);
    const imports = `${BACKEND}/api/media/imports?bucket=resource:default/prod-assets`;
    const token = JSON.stringify({ sub: 'user:default/bob' });
    const refused = await other.request.get(imports, {
      headers: { Authorization: `Bearer mock-user-token:${token}` },
    });
    expect(refused.status()).toBe(403);
  });

  test('goes by the settings of a bucket for automatic workflows', async ({
    page,
  }) => {
    await signInTo(page, 'Ada Admin', '/media/storage');
    const row = page
      .getByRole('grid', { name: 'Other media buckets' })
      .getByRole('row', { name: /storefront-shoots/ });
    await expect(row).toContainText('Own settings');
    await row.getByRole('link', { name: 'storefront-shoots' }).click();
    await page.getByRole('link', { name: 'Objects', exact: true }).click();
    await page.getByRole('button', { name: 'Import lamp_front.jpg' }).click();
    const dialog = page.getByRole('dialog');
    const automatic = dialog.getByRole('list', { name: 'Runs automatically' });
    await expect(automatic.getByRole('listitem')).toHaveCount(2);
    await expect(automatic).not.toContainText('Extract metadata');
    await expect(
      dialog.getByRole('checkbox', { name: /Extract metadata/ }),
    ).not.toBeChecked();
    await dialog.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(
      dialog.getByRole('link', { name: 'Open lamp-front' }),
    ).toBeVisible({ timeout: 30_000 });
    // Nothing was ticked, so nothing needs the browser.
    await expect(dialog.getByText(/close or reload Backstage/)).toHaveCount(0);
  });

  test('browses a mounted file system, and imports a file from it', async ({
    page,
  }) => {
    await signInTo(page, 'Ada Admin', '/media/storage');
    const row = page
      .getByRole('grid', { name: 'File systems' })
      .getByRole('row', { name: /studio-nas-media/ });
    await expect(row).toContainText('/media');
    await expect(row).toContainText('Mounted');
    await row.getByRole('link', { name: 'studio-nas-media' }).click();
    await page.getByRole('link', { name: 'Objects', exact: true }).click();

    await page.getByRole('button', { name: 'fractal-zoom' }).click();
    await expect(
      page.getByRole('button', { name: 'Download proxy.webm' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Upload' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Delete/ })).toHaveCount(0);

    await page.getByRole('button', { name: 'Import proxy.webm' }).click();
    const dialog = page.getByRole('dialog', { name: 'Import proxy.webm' });
    await dialog.getByLabel('Title').fill('Zoom from the NAS');
    await dialog.getByRole('button', { name: 'Import', exact: true }).click();
    await dialog
      .getByRole('link', { name: 'Open zoom-from-the-nas' })
      .click({ timeout: 45_000 });
    await expect(heading(page, 'Zoom from the NAS')).toBeVisible();
    await expectPlaysAndSeeks(player(page, 'video'), 2);
  });

  test('imports many files at once', async ({ page }) => {
    await signInTo(
      page,
      'Ada Admin',
      '/catalog/default/resource/prod-assets/objects?folder=campaign/',
    );
    const start = page.getByRole('button', { name: 'Import selected' });
    await expect(start).toBeDisabled();
    // The box itself is hidden, and its label takes the click.
    await page
      .getByRole('columnheader')
      .filter({ has: page.getByRole('checkbox', { name: 'Select all' }) })
      .locator('label')
      .click();
    await expect(page.getByText('2 selected')).toBeVisible();
    await start.click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Tags').fill('harbor');
    await dialog.getByRole('button', { name: 'Import' }).click();
    await expect(dialog.getByText('Imported 2 files')).toBeVisible();
    await expect(
      dialog.getByRole('link', { name: 'harbor-night' }),
    ).toBeVisible({ timeout: 30_000 });
    await dialog.getByRole('link', { name: 'harbor-day' }).click();
    await expect(heading(page, 'harbor day')).toBeVisible();
  });

  test('scans a folder for files that are not in the library', async ({
    page,
    browser,
  }) => {
    await signInTo(
      page,
      'Ada Admin',
      '/catalog/default/resource/prod-assets/objects?folder=shoot/',
    );
    await page.getByRole('button', { name: 'Scan for media' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Scan', exact: true })
      .click();
    await expect(page).toHaveURL(/\/media\/scans\?scan=/);
    const files = page.getByRole('grid', {
      name: "Files that aren't in the library",
    });
    await expect(files.getByRole('row', { name: /pier/ })).toBeVisible();
    await files.getByRole('row', { name: /dunes/ }).locator('label').click();
    await page.getByRole('button', { name: 'Import selected' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Import' }).click();
    await expect(dialog.getByText('Imported 1 file')).toBeVisible();
    // As the catalog has it then.
    await expect(dialog.getByRole('link', { name: 'dunes' })).toBeVisible({
      timeout: 45_000,
    });
    await dialog.getByRole('button', { name: 'Close' }).last().click();
    await expect(files.getByRole('row', { name: /dunes/ })).toHaveCount(0);

    await page.getByRole('button', { name: 'Scan again' }).click();
    await expect(page.getByText(/^Looked at 2 files, and 1 of/)).toBeVisible();
    await expect(files.getByRole('row')).toHaveCount(2);
    await page.getByRole('link', { name: 'All scans' }).click();
    await expect(
      page.getByRole('grid', { name: 'Scans' }).getByText('shoot/'),
    ).toBeVisible();

    await page.getByRole('tab', { name: 'Imports', exact: true }).click();
    await page
      .getByRole('grid', { name: 'Imports' })
      .getByRole('link', { name: '1 of 1 file done' })
      .first()
      .click();
    await expect(page.getByRole('link', { name: 'dunes' })).toBeVisible();

    const other = await (await browser.newContext()).newPage();
    await signInTo(other, 'Bob Reader', '/media');
    await expect(other.getByText('Storage locations')).toBeVisible();
    await expect(
      other.getByRole('tab', { name: 'Scans', exact: true }),
    ).toHaveCount(0);
    await expect(
      other.getByRole('link', { name: 'Scans', exact: true }),
    ).toHaveCount(0);
    const refused = await other.request.get(`${BACKEND}/api/media/scans`, {
      headers: {
        Authorization: `Bearer mock-user-token:${JSON.stringify({
          sub: 'user:default/bob',
        })}`,
      },
    });
    expect(refused.status()).toBe(403);
  });

  test('scans a file system, and knows files by other stores in it', async ({
    page,
  }) => {
    await signInTo(page, 'Ada Admin', '/media/storage');
    await page.getByRole('button', { name: 'Scan studio-nas-media' }).click();
    await expect(page.getByText(/^Looked at \d+ files/)).toBeVisible();
    // It is in an asset, as a file of the store "nas".
    await expect(page.getByRole('row', { name: /sunset\.jpg/ })).toHaveCount(0);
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
    await other
      .getByRole('searchbox', { name: 'Search media' })
      .fill('planning');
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

  test('groups assets in a collection, where others see only some', async ({
    page,
    browser,
  }) => {
    // A new one each time, also when it is tried again.
    const title = `Trip ${Date.now()}`;
    await signInTo(page, 'Ada Admin', '/media');
    await page.getByRole('tab', { name: 'Collections' }).click();
    await expect(page).toHaveURL(/\/media\/collections$/);
    await page.getByRole('button', { name: 'New collection' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Title').fill(title);
    await dialog.getByRole('button', { name: 'Create' }).click();
    await expect(heading(page, title)).toBeVisible();
    await expect(page.getByText(/no assets in this collection/)).toBeVisible();
    const path = new URL(page.url()).pathname;

    // Several at once, from the list of all assets.
    await page.goto('/media');
    for (const name of ['Game of Life', 'Planning session']) {
      await card(page, name).locator('label').click();
    }
    await page.getByRole('button', { name: 'Relate to' }).click();
    await dialog.getByRole('combobox', { name: /Related to/ }).fill(title);
    await page.getByRole('option', { name: `${title} (collection)` }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText('Saved 2 assets')).toBeVisible();

    // And from its own page.
    const media = (on: Page) => on.getByRole('list', { name: 'Related media' });
    await page.goto(path);
    await page.getByRole('button', { name: 'Add media' }).click();
    // The banner has no date, and another test changes its title.
    for (const [term, name] of [
      ['Old tape', 'Old tape'],
      ['summer-banner', 'banner'],
    ]) {
      // The dialog only lists the first ones.
      await dialog.getByRole('searchbox', { name: 'Search media' }).fill(term);
      await dialog.locator('label').filter({ hasText: name }).click();
    }
    await dialog.getByRole('button', { name: 'Add 2 assets' }).click();
    await expect(dialog.getByText('Saved 2 assets')).toBeVisible();
    await dialog.getByRole('button', { name: 'Close' }).last().click();
    await expect(media(page).getByRole('listitem')).toHaveCount(4);

    // Bob may not see the planning session, and it isn't counted for him.
    const other = await (await browser.newContext()).newPage();
    await signInTo(other, 'Bob Reader', '/media/collections');
    const collection = other
      .getByRole('list', { name: 'Collections' })
      .getByRole('listitem')
      .filter({ hasText: title });
    await expect(collection).toContainText('3 assets');
    await expect(
      other.getByRole('button', { name: 'New collection' }),
    ).toHaveCount(0);
    await collection.click();
    await expect(media(other).getByRole('listitem')).toHaveCount(3);
    await expect(media(other).getByText('Planning session')).toHaveCount(0);
  });

  test('shows a restricted collection only to those who may see it', async ({
    page,
    browser,
  }) => {
    const path = '/catalog/default/mediacollection/launch-material';
    const list = (on: Page) => on.getByRole('list', { name: 'Collections' });
    await signInTo(page, 'Alice Owner', '/media/collections');
    await expect(list(page).getByText('Launch material')).toBeVisible();
    await page.goto(path);
    await expect(heading(page, 'Launch material')).toBeVisible();

    const other = await (await browser.newContext()).newPage();
    await signInTo(other, 'Bob Reader', '/media/collections');
    await expect(list(other).getByText('House pictures')).toBeVisible();
    await expect(list(other).getByText('Launch material')).toHaveCount(0);
    await other.goto(
      '/catalog?filters[kind]=mediacollection&filters[user]=all',
    );
    await expect(
      other.getByRole('link', { name: 'House pictures' }),
    ).toBeVisible();
    await expect(
      other.getByRole('link', { name: 'Launch material' }),
    ).toHaveCount(0);
    await other.goto(path);
    await expect(other.getByText(/not found/i).first()).toBeVisible();
  });

  test('finds an asset by its checksum, and others with the same file', async ({
    page,
    browser,
  }) => {
    const sha256 =
      '5eb14e1d0b61c325d5aa04050ffa024b87b32dd87ecae9bec2876123a8f2d851';
    await signInTo(page, 'Ada Admin', '/media');
    await page.getByRole('searchbox', { name: 'Search media' }).fill(sha256);
    await expect(cards(page)).toHaveCount(2);
    await card(page, 'Planning session').click();
    await expect(page.getByText('Same file as')).toBeVisible();
    await page.getByRole('link', { name: /bobs-demo|Bob's demo/ }).click();
    await expect(heading(page, "Bob's demo")).toBeVisible();

    // Bob may not see the other one, so he doesn't get to know of it.
    const other = await (await browser.newContext()).newPage();
    await signInTo(other, 'Bob Reader', assetPath('bobs-demo'));
    const answer = other.waitForResponse(response =>
      response.url().includes('/entities/by-query'),
    );
    await other.reload();
    await expect(other.getByText(/^SHA-256: /)).toBeVisible();
    await answer;
    await expect(other.getByText('Same file as')).toHaveCount(0);
  });
});
