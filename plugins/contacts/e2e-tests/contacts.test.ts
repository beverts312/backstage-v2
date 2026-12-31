import { APIRequestContext, expect, Page, test } from '@playwright/test';

/**
 * The contacts plugin against its dev app and packages/dev-backend, which has a fake
 * GitHub, and a real Temporal server with a fake of the Sherlock worker. Everyone in
 * here is made up, and no real site is asked.
 */

const API = 'http://localhost:7025/api';

/** Signs in through the dev app's user picker, in this page's own tab. */
async function signInAs(page: Page, name: string, path: string) {
  await page.goto(path);
  await page.getByRole('button', { name: `Sign in as ${name}` }).click();
}

const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });

/** Makes requests as a user, without the app. */
const as = (request: APIRequestContext, user: string) => {
  const headers = {
    authorization: `Bearer mock-user-token:{"sub":"user:default/${user}"}`,
  };
  return {
    get: (path: string) => request.get(`${API}${path}`, { headers }),
    post: (path: string, data: object) =>
      request.post(`${API}${path}`, { headers, data }),
  };
};

/** Tomorrow, as a birthday without a year. */
function tomorrow() {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

test.describe('contacts', () => {
  test('an admin adds and edits one, whose birthday is on the home page', async ({
    page,
  }) => {
    // Another one for each attempt, as the backend keeps them.
    const id = Date.now().toString(36);
    await signInAs(page, 'Ada Admin', '/contacts');
    await button(page, 'Add contact').click();
    const dialog = page.getByRole('dialog');
    await dialog
      .getByRole('textbox', { name: /^Name(?! in)/ })
      .fill(`Zoë ${id}`);
    await expect(
      dialog.getByRole('textbox', { name: 'Name in the catalog' }),
    ).toHaveValue(`zoe-${id}`);
    await dialog.getByRole('textbox', { name: 'Birthday' }).fill(tomorrow());
    await button(page, 'Add').click();
    await expect(page).toHaveURL(new RegExp(`/contacts/user/zoe-${id}$`));
    await expect(page.getByText('Birthday tomorrow')).toBeVisible();

    await button(page, 'Edit contact').click();
    await dialog.getByRole('textbox', { name: 'Location' }).fill('Springfield');
    await button(page, 'Save').click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Springfield')).toBeVisible();

    await page.goto('/home');
    await expect(
      page
        .getByRole('list', { name: 'Upcoming birthdays' })
        .getByRole('link', { name: `Zoë ${id}` }),
    ).toBeVisible();
  });

  test('an admin finds a profile and adds it', async ({ page, request }) => {
    const name = `kim-${Date.now().toString(36)}`;
    const added = await as(request, 'admin').post('/contacts/contacts', {
      name,
      fields: {
        displayName: 'Kim Sample',
        details: { phones: [], usernames: [] },
        profiles: [],
        relationships: [],
      },
    });
    expect(added.status()).toBe(201);
    const path = `/catalog/contacts/user/${name}`;
    await expect
      .poll(async () =>
        (
          await as(request, 'admin').get(
            `/catalog/entities/by-name/user/contacts/${name}`,
          )
        ).status(),
      )
      .toBe(200);

    await signInAs(page, 'Ada Admin', path);
    await button(page, 'Find profiles').click();
    const guess = page.getByRole('checkbox', { name: 'kim.sample' });
    await expect(guess).not.toBeChecked();
    // The input itself is hidden, below what it looks like.
    await page.getByText('kim.sample', { exact: true }).click();
    await expect(guess).toBeChecked();
    await button(page, 'Search').click();
    await expect(page.getByText(/of 4 checked/)).toBeVisible();

    // It goes on, and the page finds it again.
    await page.reload();
    await button(page, 'Find profiles').click();
    const found = page.getByRole('list', { name: 'Found profiles' });
    await expect(found.getByRole('listitem')).toHaveCount(2);
    await expect(found.getByRole('checkbox', { checked: true })).toHaveCount(0);
    await expect(page.getByText('These may be someone else')).toBeVisible();
    await expect(page.getByText("Couldn't check (1)")).toBeVisible();
    await expect(page.getByText('Not found (1)')).toBeVisible();
    await expect(button(page, 'Add selected')).toBeDisabled();

    await found
      .getByRole('listitem')
      .filter({ hasText: 'GitLab' })
      .locator('label')
      .click();
    await button(page, 'Add selected').click();
    await expect(found.getByText('GitLab (already saved)')).toBeVisible();
    await button(page, 'Close').last().click();
    const profiles = page.getByRole('list', { name: 'Social profiles' });
    await expect(profiles.getByRole('link')).toHaveText(['GitLab']);
    await expect(profiles.getByRole('link')).toHaveAttribute(
      'href',
      'https://gitlab.com/kim.sample',
    );
  });

  test('someone without access finds no contact', async ({ page, request }) => {
    const [admin, bob] = [as(request, 'admin'), as(request, 'bob')];
    const entity = '/catalog/entities/by-name/user/contacts/jane-example';
    const list = '/catalog/entities?filter=metadata.namespace=contacts';
    const search = '/search/query?term=Jane%20Example';
    const refsIn = async (response: Promise<{ json(): Promise<any> }>) =>
      JSON.stringify(await (await response).json()).match(/jane-example/g) ??
      [];

    // They are there, for those who may see them.
    expect((await admin.get(entity)).status()).toBe(200);
    expect(await refsIn(admin.get(list))).not.toHaveLength(0);
    await expect
      .poll(async () => (await refsIn(admin.get(search))).length, {
        timeout: 50_000,
      })
      .toBeGreaterThan(0);

    expect((await bob.get(entity)).status()).toBe(404);
    expect(await (await bob.get(list)).json()).toEqual([]);
    expect(await refsIn(bob.get(search))).toHaveLength(0);
    expect((await bob.get('/contacts/contacts/jane-example')).status()).toBe(
      403,
    );
    expect((await bob.get('/contacts/profile-search')).status()).toBe(403);

    await signInAs(page, 'Bob Reader', '/contacts');
    await expect(
      page.getByText('There are no contacts that you may see.'),
    ).toBeVisible();
    await expect(button(page, 'Add contact')).toBeHidden();
    await page.goto('/home');
    // Once it has loaded. Alice may be on it, as everyone can see her birthday.
    await expect(
      page
        .getByRole('list', { name: 'Upcoming birthdays' })
        .or(page.getByText(/^No birthdays in the next/)),
    ).toBeVisible();
    await expect(page.getByText(/ Example$/)).toHaveCount(0);
    // Alice's page doesn't say that Jane knows her.
    await page.goto('/catalog/default/user/alice');
    await expect(
      page.getByRole('heading', { name: 'Alice Owner' }).first(),
    ).toBeVisible();
    await expect(page.getByText('Jane Example')).toHaveCount(0);
    await page.goto('/catalog/contacts/user/jane-example');
    await expect(page.getByText(/not found/i).first()).toBeVisible();
    await expect(page.getByText('Springfield')).toHaveCount(0);
  });
});
