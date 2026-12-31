import { expect, Locator, Page, test } from '@playwright/test';

/**
 * The ubiquiti plugin against its dev app and packages/dev-backend, which has
 * a fake UniFi console and a fake GitHub with the catalog repo.
 */

const SITE = '/catalog/default/resource/ubiquiti-site-home-default';

/** Signs in through the dev app's user picker, in this page's own tab. */
async function signInAs(page: Page, name: string, path: string) {
  await page.goto(path);
  await page.getByRole('button', { name: `Sign in as ${name}` }).click();
}

/**
 * Opens the pull request of a dialog that shows a preview, and merges it.
 * Returns the URL of the backend, which is where the fake GitHub is.
 */
async function openAndMerge(page: Page, dialog: Locator) {
  await dialog.getByRole('button', { name: 'Open pull request' }).click();
  const url = await dialog
    .getByRole('link', { name: 'See the pull request' })
    .getAttribute('href');
  const [, fixtures, repo, number] = url!.match(
    /^(.+\/fixtures\/github)\/(.+)\/pull\/(\d+)$/,
  )!;
  const response = await page.request.put(
    `${fixtures}/repos/${repo}/pulls/${number}/merge`,
    { headers: { authorization: 'Bearer fake-token' } },
  );
  expect(response.ok()).toBe(true);
  await dialog.getByRole('button', { name: 'Done' }).click();
  return new URL(fixtures).origin;
}

/** Reloads until it is there, as the catalog takes a while to read a merge. */
const expectSoon = (page: Page, locator: Locator) =>
  expect(async () => {
    await page.reload();
    await expect(locator).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 45_000 });

const removeButton = (page: Page, title: string) =>
  page.getByRole('button', { name: `Remove ${title} from this site` });

test.describe('ubiquiti', () => {
  // The tests share one fake GitHub, and what they merge stays there. So one
  // can't run again until the dev backend is restarted.
  test.describe.configure({ mode: 'serial', retries: 0, timeout: 120_000 });
  test.use({ actionTimeout: 15_000 });

  // The browser reports this when a combobox's list changes size while it is
  // being positioned. It is harmless, but the dev server would cover the page
  // with its error overlay. Other errors still open that.
  test.beforeEach(({ context }) =>
    context.addInitScript(() =>
      window.addEventListener('error', event => {
        if (event.message.startsWith('ResizeObserver loop')) {
          event.stopImmediatePropagation();
        }
      }),
    ),
  );

  test('a site shows its devices, and clients to those who may see them', async ({
    page,
    browser,
  }) => {
    await signInAs(page, 'Alice Owner', SITE);
    await expect(page.getByText('Connected', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Garden AP' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'NAS' })).toBeVisible();
    await page.getByRole('link', { name: 'Devices', exact: true }).click();
    await expect(
      page.getByRole('row', { name: 'Garden AP' }).getByText('Access point'),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Clients', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: '6 connected clients' }),
    ).toBeVisible();
    // Its entity is from UniFi Protect, with the same MAC address.
    await expect(
      page
        .getByRole('row', { name: 'Back yard camera' })
        .getByRole('link', { name: 'Back yard camera' }),
    ).toHaveAttribute('href', /\/device\/protect-camera-/);
    // She may only look.
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Link / })).toHaveCount(0);

    const other = await (await browser.newContext()).newPage();
    await signInAs(other, 'Bob Reader', `${SITE}/clients`);
    await expect(
      other.getByText('You are not allowed to see the connected clients'),
    ).toBeVisible();
    await expect(other.getByText('Doorbell')).toHaveCount(0);
  });

  test('an admin imports two clients', async ({ page }) => {
    await signInAs(page, 'Ada Admin', `${SITE}/clients`);
    const row = (name: string) => page.getByRole('row', { name });
    for (const name of ['Hue Bridge', "Jane's phone"]) {
      // The box that is drawn over it gets the click.
      await row(name).getByRole('checkbox').click({ force: true });
    }
    await page.getByRole('button', { name: /^Import/ }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('combobox', { name: 'Owner' })).toHaveValue(
      'Ubiquiti admins',
    );
    await dialog
      .getByRole('combobox', { name: 'Place' })
      .first()
      .fill('office');
    await page.getByRole('option', { name: 'Example house / Office' }).click();
    // Another entity has the name of the first one's.
    const name = dialog.getByRole('textbox', { name: 'Name' }).first();
    await name.fill('nas');
    await dialog.getByRole('button', { name: 'Preview' }).click();
    await expect(dialog.getByRole('alert')).toContainText(
      'There is a problem with 1 client',
    );
    await name.fill('bridge');
    await dialog.getByRole('button', { name: 'Preview' }).click();
    await expect(
      dialog.getByText('ubiquiti/home-default/bridge.yaml').first(),
    ).toBeVisible();
    const backend = await openAndMerge(page, dialog);

    await expectSoon(
      page,
      row('Hue Bridge').getByRole('link', { name: 'Hue Bridge' }),
    );
    await expectSoon(
      page,
      row("Jane's phone").getByRole('link', { name: "Jane's phone" }),
    );
    const response = await page.request.get(
      `${backend}/api/catalog/entities/by-name/resource/default/bridge`,
      {
        headers: {
          authorization: 'Bearer mock-user-token:{"sub":"user:default/admin"}',
        },
      },
    );
    expect((await response.json()).relations).toContainEqual({
      type: 'partOf',
      targetRef: 'place:default/example-house-office',
    });
    await page.getByRole('link', { name: 'Overview', exact: true }).click();
    await expect(removeButton(page, "Jane's phone")).toBeVisible();
  });

  test('an admin imports a client into a system, without a pull request', async ({
    page,
  }) => {
    await signInAs(page, 'Ada Admin', `${SITE}/clients`);
    const row = page.getByRole('row', { name: 'Doorbell' });
    await row.getByRole('checkbox').click({ force: true });
    await page.getByRole('button', { name: /^Import/ }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('textbox', { name: 'Name' }).fill('front-door');
    await dialog.getByRole('combobox', { name: 'System' }).click();
    const system = page.getByRole('option').first();
    await system.click();
    await dialog.getByRole('button', { name: /Kasa device/ }).click();
    await page.getByRole('option', { name: 'Plug', exact: true }).click();
    await dialog.getByRole('button', { name: 'Preview' }).click();
    await expect(dialog.getByText(/system: system:default/)).toBeVisible();
    await expect(dialog.getByText(/provider: kasa/)).toBeVisible();
    await dialog.getByRole('button', { name: 'Import directly' }).click();
    await expect(dialog.getByText('Imported', { exact: true })).toBeVisible();
    const url = await dialog
      .getByRole('link', { name: 'See the commit' })
      .getAttribute('href');
    const commit = await page.request.get(url!);
    expect(await commit.text()).toContain('ubiquiti/home-default/front-door');
    await dialog.getByRole('button', { name: 'Done' }).click();
    await expectSoon(page, row.getByRole('link', { name: 'Doorbell' }));
  });

  test('an admin associates two entities, and removes one', async ({
    page,
  }) => {
    await signInAs(page, 'Ada Admin', SITE);
    await page.getByRole('button', { name: 'Associate entities' }).click();
    const dialog = page.getByRole('dialog');
    // One with a file in the catalog repo, and one from the Hue module.
    for (const [text, ref] of [
      ['media', 'resource:default/media-player'],
      ['bridge', 'device:default/hue-bridge-home'],
    ]) {
      await dialog.getByRole('searchbox').fill(text);
      await dialog.getByRole('checkbox', { name: ref }).press('Space');
    }
    await expect(dialog.getByText('2 picked')).toBeVisible();
    await dialog.getByRole('button', { name: 'Preview' }).click();
    const recorded = dialog.getByRole('listitem');
    await expect(recorded).toHaveText([
      /Media player.*in its own file/,
      /Hue Bridge.*in the site's associations file/,
    ]);
    await openAndMerge(page, dialog);
    await expectSoon(page, removeButton(page, 'Media player'));
    // The bridge that was imported, and the one from the Hue module.
    await expect(async () => {
      await page.reload();
      await expect(removeButton(page, 'Hue Bridge')).toHaveCount(2, {
        timeout: 5_000,
      });
    }).toPass({ timeout: 45_000 });

    await removeButton(page, 'NAS').click();
    await expect(dialog.getByText('- ref: resource:default/nas')).toBeVisible();
    const backend = await openAndMerge(page, dialog);
    await expect(async () => {
      await page.reload();
      await expect(removeButton(page, 'Media player')).toBeVisible({
        timeout: 5_000,
      });
      await expect(removeButton(page, 'NAS')).toHaveCount(0);
    }).toPass({ timeout: 45_000 });

    // The entity has the site in its relations too.
    const response = await page.request.get(
      `${backend}/api/catalog/entities/by-name/resource/default/media-player`,
      {
        headers: {
          authorization: 'Bearer mock-user-token:{"sub":"user:default/admin"}',
        },
      },
    );
    expect((await response.json()).relations).toContainEqual({
      type: 'dependsOn',
      targetRef: 'resource:default/ubiquiti-site-home-default',
    });
  });
});
