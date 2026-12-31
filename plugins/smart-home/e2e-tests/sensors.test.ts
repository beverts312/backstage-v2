import { APIRequestContext, expect, Page, test } from '@playwright/test';

/**
 * The digital twin: what sensors measure, with places, against its dev app and
 * packages/dev-backend, which has fake sensors in the example house and cabin.
 */

const HOUSE = '/catalog/default/place/example-house/plan';
const CABIN = '/catalog/default/place/example-cabin/plan';
const SENSOR = '/catalog/default/device/living-room-sensor';
const BACKEND = 'http://localhost:7024';

/** Signs in through the dev app's user picker, in this page's own tab. */
async function signInTo(page: Page, name: string, path: string) {
  await page.goto(path);
  await page.getByRole('button', { name: `Sign in as ${name}` }).click();
}

/** Sets a fake sensor, which then no longer changes by itself. */
async function setSensor(
  request: APIRequestContext,
  id: string,
  values: Record<string, number | boolean>,
) {
  const response = await request.patch(`${BACKEND}/fixtures/sensors/${id}`, {
    data: values,
  });
  expect(response.ok()).toBe(true);
}

const plan = (page: Page, name: string) =>
  page.getByRole('group', { name, exact: true });
const in3d = (page: Page) => page.getByRole('img', { name: /, in 3D$/ });
const radio = (page: Page, name: string) => page.getByRole('radio', { name });

/** How many colors the 3D view has, without the text on top of it. */
async function countColors(page: Page) {
  const picture = await in3d(page)
    .locator('canvas')
    .screenshot({ style: 'canvas + div { visibility: hidden }' });
  return page.evaluate(async base64 => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    return new Set(new Uint32Array(data.buffer)).size;
  }, picture.toString('base64'));
}

// Well under the 30 seconds after which readings are refreshed anyway, so this
// only passes if signals work.
const live = { timeout: 10_000 };

test.describe('sensors on floor plans', () => {
  // The tests share the fake sensors.
  test.describe.configure({ mode: 'serial' });

  test.beforeAll(async ({ request }) => {
    await setSensor(request, 'all', { temperature: 21, motion: false });
    // The thermostat has 19.2 °C, so the mean of the living room is 21 °C.
    await setSensor(request, 'climate', { temperature: 22.8, humidity: 45 });
    await setSensor(request, 'porch', { temperature: 9, light: 400 });
    await setSensor(request, 'back-yard', { temperature: 12 });
    await setSensor(request, 'contact', { contact: false });
    await setSensor(request, 'leak', { leak: false });
  });

  test('from a house to a room, its sensor and back, in 2D', async ({
    page,
    request,
  }) => {
    await signInTo(page, 'Alice Owner', `${HOUSE}?view=2d`);
    await radio(page, 'Temperature').click();
    const ground = plan(page, 'Example house, Ground floor');
    const livingRoom = ground.getByRole('link', {
      name: /^Living room, 21\.0 °C, mean of 3 sensors/,
    });
    await expect(livingRoom).toBeVisible();
    // Nobody measured the others, and the office's reading is from days ago.
    await expect(
      ground.getByRole('link', { name: 'Hall', exact: true }),
    ).toBeVisible();
    await expect(
      ground.getByRole('link', { name: /^Office, .*stale/ }),
    ).toBeVisible();

    // Changes without a reload.
    await setSensor(request, 'all', { temperature: 24 });
    await expect(
      ground.getByRole('link', { name: /^Living room, 22\.0 °C/ }),
    ).toBeVisible(live);

    // The thermostat, which has the name of its room.
    await expect(
      ground.getByRole('link', {
        name: /^Living room, in Living room, 19\.2 °C/,
      }),
    ).toBeVisible();

    await ground.getByRole('link', { name: /^Living room, 22\.0 °C/ }).focus();
    await page.keyboard.press('Enter');
    const panel = page.getByRole('region', { name: 'Living room' });
    await expect(panel.getByText('22.0 °C, mean of 3 sensors')).toBeVisible();
    // Everything in the room, and not only its sensors.
    await expect(panel.getByRole('link', { name: 'Sofa' })).toBeVisible();

    await panel
      .getByRole('link', { name: 'Living room sensor', exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`${SENSOR}$`));
    await expect(page.getByText('24.0 °C')).toBeVisible();
    await page
      .getByRole('link', { name: 'Example house', exact: true })
      .click();
    await expect(page).toHaveURL(/place\/example-house/);
    await page.getByRole('link', { name: 'Floor plan', exact: true }).click();
    await expect(radio(page, 'Temperature')).toBeVisible();
  });

  test('draws in 3D, and keeps the layer and room in 2D and back', async ({
    page,
  }) => {
    await signInTo(
      page,
      'Alice Owner',
      `${HOUSE}?layer=smart-home/temperature`,
    );
    await expect(in3d(page).locator('canvas')).toBeVisible();
    const name = in3d(page).getByText(/^Living room\s+[\d.]+ °C$/);
    await expect(name).toBeVisible();
    await expect(page.getByRole('group', { name: 'Legend' })).toBeVisible();
    // Not only an empty canvas with names on it.
    expect(await countColors(page)).toBeGreaterThan(20);

    await page
      .getByRole('link', { name: 'Living room', exact: true })
      .first()
      .click();
    const panel = page.getByRole('region', { name: 'Living room' });
    await expect(panel).toBeVisible();
    for (const view of ['2D', '3D']) {
      await radio(page, view).click();
      await expect(
        view === '3D'
          ? in3d(page).locator('canvas')
          : plan(page, 'Example house, Ground floor'),
      ).toBeVisible();
      await expect(panel).toBeVisible();
      await expect(radio(page, 'Temperature')).toBeChecked();
    }

    // The yard isn't part of any room.
    await radio(page, 'All floors').click();
    await expect(in3d(page).getByText(/^Back yard\s+12\.0 °C$/)).toBeVisible();
  });

  test('shows a building that nobody measured', async ({ page }) => {
    await signInTo(page, 'Alice Owner', CABIN);
    await radio(page, 'Temperature').click();
    const ground = plan(page, 'Example cabin, Ground floor');
    await expect(ground.getByText(/^Not measured yet/)).toBeVisible();
    await expect(page.getByRole('radio', { name: '3D' })).toHaveCount(0);

    await page
      .getByRole('link', { name: /^Porch, 9\.0 °C/ })
      .click({ position: { x: 20, y: 15 } });
    const panel = page.getByRole('region', { name: 'Porch' });
    await expect(panel.getByText('400 lx')).toBeVisible();
    await panel
      .getByRole('link', { name: 'Porch sensor', exact: true })
      .click();
    await page
      .getByRole('link', { name: 'Example cabin', exact: true })
      .click();
    await expect(page).toHaveURL(/place\/example-cabin/);
  });

  test('shows open doors and leaks, without a reload', async ({
    page,
    request,
  }) => {
    await signInTo(page, 'Alice Owner', `${HOUSE}?view=2d`);
    const ground = plan(page, 'Example house, Ground floor');
    const hall = (state: string) =>
      ground.getByRole('link', { name: new RegExp(`^Hall, ${state}`) });
    await radio(page, 'Doors and windows').click();
    await expect(hall('door or window closed')).toBeVisible();
    await expect(
      ground.getByRole('link', { name: 'Living room', exact: true }).first(),
    ).toBeVisible();
    await setSensor(request, 'contact', { contact: true });
    await expect(hall('door or window open')).toBeVisible(live);
    await expect(ground.getByText('open', { exact: true })).toBeVisible();

    await radio(page, 'Leaks').click();
    await expect(hall('no leak')).toBeVisible();
    await setSensor(request, 'leak', { leak: true });
    await expect(hall('leak now')).toBeVisible(live);
    await expect(page.getByRole('group', { name: 'Legend' })).toContainText(
      'Leak now',
    );

    await hall('leak now').focus();
    await page.keyboard.press('Enter');
    const panel = page.getByRole('region', { name: 'Hall' });
    await expect(panel.getByText('Doors and windows')).toBeVisible();
    await expect(panel.getByText('Leak now', { exact: true })).toBeVisible();

    // There is nothing upstairs, but the layer stays on the way.
    await radio(page, 'Upstairs').click();
    await expect(radio(page, 'Leaks')).toBeChecked();
  });

  test('shows an open door where nobody measured', async ({
    page,
    request,
  }) => {
    await setSensor(request, 'porch', { contact: false });
    await signInTo(page, 'Alice Owner', CABIN);
    await radio(page, 'Doors and windows').click();
    await expect(
      page.getByRole('link', { name: /^Porch, door or window closed/ }),
    ).toBeVisible();
    // Nothing here can measure one.
    await expect(radio(page, 'Leaks')).toHaveCount(0);
    await setSensor(request, 'porch', { contact: true });
    await expect(
      page.getByRole('link', { name: /^Porch, door or window open/ }),
    ).toBeVisible(live);
  });

  test("shows someone who isn't a reader no readings", async ({
    page,
    request,
  }) => {
    const answers: Promise<string>[] = [];
    page.on('response', response => {
      if (
        response.url().startsWith(`${BACKEND}/api/smart-home/devices`) &&
        response.request().method() !== 'OPTIONS'
      ) {
        answers.push(response.text().catch(() => ''));
      }
    });
    await signInTo(
      page,
      'Bob Reader',
      `${HOUSE}?layer=smart-home/motion&view=2d`,
    );
    const ground = plan(page, 'Example house, Ground floor');
    await expect(
      ground.getByRole('link', { name: 'Living room', exact: true }),
    ).toBeVisible();
    await expect(radio(page, 'Motion')).toHaveCount(0);
    await expect(radio(page, 'Leaks')).toHaveCount(0);
    const list = page.getByRole('group', { name: /^Everything in/ });
    // What there is isn't secret.
    await expect(
      list.getByRole('link', { name: 'Living room sensor', exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/°C|motion now/)).toHaveCount(0);

    await page.goto(SENSOR);
    await expect(page.getByText(/not allowed/).first()).toBeVisible();
    await expect(page.getByText('°C')).toHaveCount(0);
    // Lights can be in there, but no reading.
    expect(answers.length).toBeGreaterThan(0);
    expect((await Promise.all(answers)).join()).not.toContain('observedAt');

    // Nor by asking the backend.
    const response = await request.get(
      `${BACKEND}/api/smart-home/devices/default/living-room-sensor`,
      {
        headers: {
          Authorization: 'Bearer mock-user-token:{"sub":"user:default/bob"}',
        },
      },
    );
    expect(response.status()).toBe(403);
  });
});
