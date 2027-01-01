import { APIRequestContext, expect, Page, test } from '@playwright/test';

/**
 * The people plugin against its dev app and packages/dev-backend, which has a fake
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

test.describe('people', () => {
  test('an admin adds and edits one, whose birthday is on the home page', async ({
    page,
  }) => {
    // Another one for each attempt, as the backend keeps them.
    const id = Date.now().toString(36);
    await signInAs(page, 'Ada Admin', '/people');
    await button(page, 'Add person').click();
    const dialog = page.getByRole('dialog');
    await dialog
      .getByRole('textbox', { name: /^Name(?! in)/ })
      .fill(`Zoë ${id}`);
    await expect(
      dialog.getByRole('textbox', { name: 'Name in the catalog' }),
    ).toHaveValue(`zoe-${id}`);
    await dialog.getByRole('textbox', { name: 'Birthday' }).fill(tomorrow());
    await button(page, 'Add').click();
    await expect(page).toHaveURL(new RegExp(`/people/user/zoe-${id}$`));
    await expect(page.getByText('Birthday tomorrow')).toBeVisible();

    await button(page, 'Edit person').click();
    await dialog.getByRole('textbox', { name: 'Location' }).fill('Springfield');
    await button(page, 'Save').click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Springfield')).toBeVisible();

    await expect(page.getByText('None yet')).toBeVisible();
    await button(page, 'Edit relationships').click();
    await expect(
      dialog.getByRole('textbox', { name: 'Location' }),
    ).toBeHidden();
    await button(page, 'Add relationship').click();
    // With the one who is signed in, by default.
    await dialog.getByRole('textbox', { name: /^Start/ }).fill('2015-06');
    await button(page, 'Save').click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('link', { name: 'Ada Admin' })).toBeVisible();
    await expect(page.getByText('Since June 2015')).toBeVisible();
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
    const added = await as(request, 'admin').post('/people/people', {
      name,
      fields: {
        displayName: 'Kim Sample',
        details: { phones: [], usernames: [] },
        profiles: [],
        companies: [],
        relationships: [],
      },
    });
    expect(added.status()).toBe(201);
    const path = `/catalog/people/user/${name}`;
    await expect
      .poll(async () =>
        (
          await as(request, 'admin').get(
            `/catalog/entities/by-name/user/people/${name}`,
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

  test('an admin merges two who are the same', async ({ page, request }) => {
    const id = Date.now().toString(36);
    const admin = as(request, 'admin');
    const add = async (name: string, more: object, relationships = [{}]) => {
      const { details, ...fields } = more as any;
      const added = await admin.post('/people/people', {
        name: `${name}-${id}`,
        fields: {
          displayName: `Lee ${id}`,
          details: { phones: [], usernames: [], ...details },
          profiles: [],
          companies: [],
          relationships: relationships.filter(r => 'type' in r),
          ...fields,
        },
      });
      expect(added.status()).toBe(201);
    };
    await add('lee', { details: { location: 'Springfield' } });
    await add('leigh', {
      email: 'lee@example.com',
      details: { location: 'Shelbyville' },
    });
    await add('pat', { displayName: `Pat ${id}` }, [
      { type: 'friend', target: `user:people/leigh-${id}` },
    ]);
    const entity = (name: string) =>
      admin.get(`/catalog/entities/by-name/user/people/${name}-${id}`);
    await expect.poll(async () => (await entity('pat')).status()).toBe(200);

    await signInAs(page, 'Ada Admin', `/catalog/people/user/lee-${id}`);
    await button(page, 'Merge with another person').click();
    await page
      .getByRole('listitem')
      .filter({ hasText: 'Same name' })
      .getByRole('button')
      .click();
    await page.getByText('Shelbyville', { exact: true }).click();
    await button(page, 'Merge').click();
    await expect(page.getByRole('dialog')).toBeHidden({ timeout: 60_000 });
    expect((await entity('leigh')).status()).toBe(404);
    // The one with more in it was suggested to be kept, or the page's own.
    await expect(page).toHaveURL(new RegExp(`/lee-${id}$`));
    await expect(page.getByText('lee@example.com')).toBeVisible();
    await expect(page.getByText('Shelbyville')).toBeVisible();
    await expect(page.getByRole('link', { name: `Pat ${id}` })).toBeVisible();
  });

  test('an admin adds a relationship to several people', async ({
    page,
    request,
  }) => {
    const id = Date.now().toString(36);
    const admin = as(request, 'admin');
    for (const name of ['ana', 'ben', 'cy']) {
      const added = await admin.post('/people/people', {
        name: `${name}-${id}`,
        fields: {
          displayName: `${name} ${id}`,
          details: { phones: [], usernames: [] },
          profiles: [],
          companies: [],
          relationships: [],
        },
      });
      expect(added.status()).toBe(201);
    }
    const entity = (name: string) =>
      admin.get(`/catalog/entities/by-name/user/people/${name}-${id}`);
    await expect.poll(async () => (await entity('cy')).status()).toBe(200);

    await signInAs(page, 'Ada Admin', '/people');
    await page.getByLabel('Search people').fill(id);
    const cards = page.getByRole('list', { name: 'People' });
    await expect(cards.getByRole('listitem')).toHaveCount(3);
    await expect(button(page, 'Add relationships')).toBeDisabled();
    // On the name of one, and beside that of the other.
    await cards.getByRole('link', { name: `ana ${id}` }).click();
    await expect(button(page, 'Merge')).toBeDisabled();
    await cards.getByRole('listitem').filter({ hasText: 'ben' }).click();
    await expect(page.getByText('2 selected')).toBeVisible();
    await expect(button(page, 'Merge')).toBeEnabled();
    await button(page, 'Add relationships').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: /What each of them is/ }).click();
    await page.getByRole('option', { name: 'Child' }).click();
    await dialog.getByRole('combobox', { name: /To whom/ }).fill(`cy ${id}`);
    await page.getByRole('option', { name: `cy ${id}` }).click();
    await button(page, 'Add').click();
    await expect(dialog).toBeHidden({ timeout: 60_000 });

    const relationships = async (name: string) =>
      (await (await admin.get(`/people/people/${name}-${id}`)).json()).fields
        .relationships;
    const cy = { type: 'parent', target: `user:people/cy-${id}` };
    expect(await relationships('ana')).toEqual([cy]);
    expect(await relationships('ben')).toEqual([cy]);
    expect(await relationships('cy')).toEqual(
      ['ana', 'ben'].map(name => ({
        type: 'child',
        target: `user:people/${name}-${id}`,
      })),
    );

    await cards.getByRole('listitem').filter({ hasText: 'cy' }).dblclick();
    await expect(page).toHaveURL(new RegExp(`/people/user/cy-${id}$`));
  });

  test('an admin says where colleagues worked together', async ({
    page,
    request,
  }) => {
    const id = Date.now().toString(36);
    const admin = as(request, 'admin');
    for (const name of ['dee', 'eli']) {
      const added = await admin.post('/people/people', {
        name: `${name}-${id}`,
        fields: {
          displayName: `${name} ${id}`,
          details: { phones: [], usernames: [] },
          profiles: [],
          companies: [],
          relationships:
            name === 'dee'
              ? []
              : [{ type: 'colleague', target: `user:people/dee-${id}` }],
        },
      });
      expect(added.status()).toBe(201);
    }
    const entity = (name: string) =>
      admin.get(`/catalog/entities/by-name/user/people/${name}-${id}`);
    await expect.poll(async () => (await entity('eli')).status()).toBe(200);

    await signInAs(page, 'Ada Admin', `/catalog/people/user/eli-${id}`);
    await button(page, 'Edit person').click();
    // The lists to choose from are dialogs too.
    const dialog = page.getByRole('dialog', { name: /^Edit eli/ });
    const choose = async (group: string, name: string) => {
      const box = dialog
        .getByRole('group', { name: group })
        .getByRole('combobox', { name: /Company/ });
      // The list opens for what is typed once the companies are there, and
      // closes when the dialog scrolls.
      await box.scrollIntoViewIfNeeded();
      await expect(async () => {
        await box.fill('');
        await box.fill(name);
        const option = page.getByRole('option', { name });
        await expect(option).toBeVisible({ timeout: 1000 });
        await box.press('ArrowDown');
        await box.press('Enter');
        // Leaving it clears what was only typed.
        await box.press('Tab');
        await expect(box).toHaveValue(name, { timeout: 1000 });
      }).toPass();
    };
    await button(page, 'Add company').click();
    await choose('Companies', 'Example Corp');
    await dialog.getByLabel('From, such as 2015-06').fill('2020');
    await button(page, 'Add shared company').click();
    await choose('Worked together', 'Sample Labs');
    await dialog.getByRole('button', { name: /As$/ }).click();
    await page.getByRole('option', { name: 'Partner' }).click();
    await button(page, 'Save').click();
    await expect(dialog).toBeHidden({ timeout: 60_000 });
    await expect(page.getByText('Since 2020')).toBeVisible();
    await expect(page.getByText('Partner')).toBeVisible();

    const dee = await admin.get(`/people/people/dee-${id}`);
    expect((await dee.json()).fields.relationships).toEqual([
      {
        type: 'colleague',
        target: `user:people/eli-${id}`,
        details: [{ company: 'company:default/sample-labs', type: 'partner' }],
      },
    ]);

    await page.getByRole('link', { name: 'Example Corp' }).first().click();
    await expect(page).toHaveURL(/\/default\/company\/example-corp$/);
    await expect(page.getByRole('link', { name: `eli ${id}` })).toBeVisible();
  });

  test('a reader sees whom they know in a graph', async ({ page }) => {
    await signInAs(page, 'Alice Owner', '/people');
    await expect(page).toHaveURL(/\/people\/list$/);
    const people = page.getByRole('list', { name: 'People' });
    await expect(
      people.getByRole('link', { name: 'Mary Example' }),
    ).toBeVisible();
    await page.getByRole('button', { name: /Relationship to you/ }).click();
    await page.getByRole('option', { name: 'Not set' }).click();
    await expect(page.getByText('Jane Example')).toHaveCount(0);
    await expect(page.getByText('Mary Example')).toBeVisible();
    await page.getByRole('option', { name: 'Not set' }).click();
    await page.getByRole('option', { name: 'Friend' }).click();
    await page.keyboard.press('Escape');
    await expect(
      people.getByRole('link', { name: 'Jane Example', exact: true }),
    ).toBeVisible();
    await expect(
      people.getByRole('link', { name: 'Mary Example' }),
    ).toBeHidden();
    await page.getByRole('tab', { name: 'Relationships' }).click();
    await expect(page).toHaveURL(/\/people\/relationships$/);
    const graph = page.getByLabel('Relationship graph');
    // Jane has Alice as a friend, and only John knows Sam.
    for (const name of ['Alice Owner (you)', 'Jane Example']) {
      await expect(graph.getByRole('link', { name })).toBeVisible();
    }
    const sam = graph.getByRole('link', { name: 'sam-sample' });
    await expect(sam).toBeHidden();
    const toggle = (name: string) =>
      graph.getByRole('button', { name: `Relationships of ${name}` });
    await toggle('Jane Example').click();
    await toggle('John Example').click();
    await expect(sam).toBeVisible();
    // How they met is in its tooltip, which is part of its text.
    await expect(
      graph.locator('text').filter({ hasText: /Friend$/ }),
    ).toBeVisible();
    await expect(graph.getByText('climbing partner')).toBeVisible();
    // Friends are on the left, and whom they know is further out.
    const xOf = async (name: string) =>
      (await graph.getByRole('link', { name }).boundingBox())!.x;
    expect(await xOf('Jane Example')).toBeLessThan(
      await xOf('Alice Owner (you)'),
    );
    expect(await xOf('sam-sample')).toBeLessThan(await xOf('Jane Example'));
    await toggle('John Example').click();
    await expect(sam).toBeHidden();
    await graph.getByRole('link', { name: 'Jane Example' }).click();
    await expect(page).toHaveURL(/\/catalog\/people\/user\/jane-example$/);
    // It is as it was, also without the filters in the URL.
    for (const comeBack of [
      () => page.goBack(),
      () => page.goto('/people/relationships'),
    ]) {
      await comeBack();
      await expect(
        graph.getByRole('link', { name: 'John Example' }),
      ).toBeVisible();
      await expect(sam).toBeHidden();
    }
    await page.goto('/people/list');
    await expect(
      people.getByRole('link', { name: 'Jane Example', exact: true }),
    ).toBeVisible();
    await expect(
      people.getByRole('link', { name: 'Mary Example' }),
    ).toBeHidden();
  });

  test('someone without access finds no person', async ({ page, request }) => {
    const [admin, bob] = [as(request, 'admin'), as(request, 'bob')];
    const entity = '/catalog/entities/by-name/user/people/jane-example';
    const list = '/catalog/entities?filter=metadata.namespace=people';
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
    expect((await bob.get('/people/people/jane-example')).status()).toBe(403);
    expect((await bob.get('/people/profile-search')).status()).toBe(403);

    await signInAs(page, 'Bob Reader', '/people');
    await expect(
      page.getByText('There are no people that you may see.'),
    ).toBeVisible();
    await expect(button(page, 'Add person')).toBeHidden();
    await page.goto('/people/relationships');
    await expect(
      page.getByText('There are no relationships of yours that you may see.'),
    ).toBeVisible();
    await page.goto('/catalog/default/company/example-corp');
    await expect(page.getByText('Nobody that you may see')).toBeVisible();
    await expect(page.getByText('Jane Example')).toBeHidden();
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
    await page.goto('/catalog/people/user/jane-example');
    await expect(page.getByText(/not found/i).first()).toBeVisible();
    await expect(page.getByText('Springfield')).toHaveCount(0);
  });
});
