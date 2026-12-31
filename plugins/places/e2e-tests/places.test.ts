import { expect, Page, test } from '@playwright/test';

/**
 * The places plugin against its dev app and packages/dev-backend, which has
 * the example house.
 */

const HOUSE = '/catalog/default/place/example-house';

const plan = (page: Page, name: string) =>
  page.getByRole('group', { name, exact: true });

const in3d = (page: Page) => page.getByRole('img', { name: /, in 3D$/ });

/** The dev app has no sign-in, so this says who makes the requests. */
const actAs = (page: Page, user: string) =>
  page.route(/:7014\/api\//, route =>
    route.continue({
      headers: {
        ...route.request().headers(),
        authorization: `Bearer mock-user-token:{"sub":"user:default/${user}"}`,
      },
    }),
  );

test.describe('places in 3D', () => {
  test('shows a floor, opens a room, and keeps both in 2D and back', async ({
    page,
  }) => {
    await page.goto(`${HOUSE}/plan?floor=ground`);
    await expect(in3d(page).locator('canvas')).toBeVisible();
    // Below its name, where there is nothing else.
    const name = in3d(page).getByText('Kitchen');
    await expect(name).toBeVisible();
    const { x, y, width } = (await name.boundingBox())!;
    await page.mouse.click(x + width / 2, y + 30);
    await expect(page).toHaveURL(/room=example-house-kitchen/);
    const panel = page.getByRole('region', { name: 'Kitchen' });
    await expect(panel).toBeFocused();

    await page.getByRole('radio', { name: '2D' }).click();
    await expect(plan(page, 'Example house, Ground floor')).toBeVisible();
    await expect(page.locator('canvas')).toHaveCount(0);
    await expect(panel).toBeVisible();
    // Also the next time, without it in the URL.
    await page.goto(`${HOUSE}/plan?floor=upstairs`);
    await expect(plan(page, 'Example house, Upstairs')).toBeVisible();
    await page.getByRole('radio', { name: '3D' }).click();
    await expect(in3d(page).locator('canvas')).toBeVisible();

    await page.getByRole('radio', { name: 'All floors' }).click();
    await expect(in3d(page).getByText('Bedroom')).toBeVisible();
    await expect(in3d(page).getByText('Back yard')).toBeVisible();
  });

  test('turns by dragging and with buttons, which selects nothing', async ({
    page,
  }) => {
    await page.goto(`${HOUSE}/plan`);
    const name = in3d(page).getByText('Kitchen');
    await expect(name).toBeVisible();
    const box = async () => (await name.boundingBox())!;
    const before = await box();
    await page.mouse.move(before.x + 10, before.y + 30);
    await page.mouse.down();
    await page.mouse.move(before.x - 60, before.y + 30, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => (await box()).x).not.toBe(before.x);
    await expect(page).not.toHaveURL(/room=/);
    await page.getByRole('button', { name: 'Fit to view' }).click();
    await expect.poll(async () => (await box()).x).toBeCloseTo(before.x, 0);
    await page.getByRole('button', { name: 'Turn left' }).click();
    await expect.poll(async () => (await box()).x).not.toBe(before.x);
  });

  test('shows a layer, whose updates leave the view as it is', async ({
    page,
  }) => {
    await page.goto(`${HOUSE}/plan?layer=places-examples/contents`);
    const kitchen = in3d(page).getByText(/^Kitchen\s+3$/);
    await expect(kitchen).toBeVisible();
    await expect(
      page.getByRole('group', { name: 'Legend' }).getByText('6 or more'),
    ).toBeVisible();

    // It says that something else is off every few seconds.
    await page.getByRole('radio', { name: 'Example status' }).click();
    const name = in3d(page).getByText('Kitchen', { exact: true });
    await expect(name).toBeVisible();
    const before = (await name.boundingBox())!;
    await page.getByRole('button', { name: 'Turn left' }).click();
    // It has stopped when it is twice in the same place.
    let turned = before;
    await expect
      .poll(async () => {
        const last = turned;
        turned = (await name.boundingBox())!;
        return turned.x !== before.x && turned.x === last.x;
      })
      .toBe(true);
    const canvas = await in3d(page).locator('canvas').elementHandle();
    const off = page.getByText('switched off').locator('..');
    const texts = await off.allTextContents();
    await expect
      .poll(() => off.allTextContents(), { timeout: 10_000 })
      .not.toEqual(texts);
    expect(await name.boundingBox()).toEqual(turned);
    expect(await canvas!.evaluate(element => element.isConnected)).toBe(true);

    await page.getByRole('radio', { name: 'All floors' }).click();
    await expect(page).toHaveURL(/layer=places-examples/);
    await expect(in3d(page).getByText('off').first()).toBeVisible();
  });

  test('filters what is shown, which leaves the view as it is', async ({
    page,
  }) => {
    await page.goto(`${HOUSE}/plan?floor=ground`);
    const canvas = in3d(page).locator('canvas');
    const kitchen = in3d(page).getByText('Kitchen', { exact: true });
    await expect(kitchen).toBeVisible();
    await page.getByRole('button', { name: 'Turn left' }).click();
    // It has stopped when it is twice in the same place.
    let turned = (await kitchen.boundingBox())!;
    await expect
      .poll(async () => {
        const last = turned;
        turned = (await kitchen.boundingBox())!;
        return turned.x === last.x;
      })
      .toBe(true);
    const element = await canvas.elementHandle();
    const before = await canvas.screenshot();

    await page.getByRole('button', { name: 'Hide all' }).click();
    await expect(page).toHaveURL(/items=none/);
    const list = page.getByRole('group', { name: /^Everything in/ });
    await expect(list.getByRole('listitem')).toHaveCount(0);
    await expect
      .poll(async () => (await canvas.screenshot()).equals(before))
      .toBe(false);
    expect(await element!.evaluate(({ isConnected }) => isConnected)).toBe(
      true,
    );

    await page.getByRole('button', { name: /Vendor$/ }).click();
    await page.getByRole('option', { name: 'Philips Hue' }).click();
    await page.keyboard.press('Escape');
    await expect(list.getByRole('listitem')).not.toHaveCount(0);
    await expect(page).toHaveURL(/vendor=Philips/);
    await expect(page).not.toHaveURL(/items=/);
    await page.getByRole('button', { name: 'Show all' }).click();
    await expect(page).not.toHaveURL(/vendor=/);
  });

  test('has a page for the plans of all buildings', async ({ page }) => {
    await page.goto('/floor-plan?building=example-house');
    await expect(in3d(page).getByText('Kitchen')).toBeVisible();
    // Also has what other plugins add.
    await page.getByRole('radio', { name: 'Contents' }).click();
    await expect(page).toHaveURL(/layer=places-examples/);
    await page.getByRole('button', { name: 'Full screen' }).click();
    await page.getByRole('button', { name: 'Exit full screen' }).click();
    await page.getByRole('radio', { name: 'Example cabin' }).click();
    await expect(page).toHaveURL(/building=example-cabin/);
    await expect(
      page.getByRole('link', { name: 'Open Example cabin' }),
    ).toBeVisible();
    await expect(
      page.getByRole('group', { name: /^Everything in Example cabin/ }),
    ).toBeVisible();
  });

  for (const view of ['2d', '3d']) {
    test(`goes to the page of a room on a double click, in ${view}`, async ({
      page,
    }) => {
      await page.goto(`${HOUSE}/plan?floor=ground&view=${view}`);
      // The first click then opens the panel, which makes the plan smaller.
      await page.getByRole('button', { name: 'List' }).click();
      const drawn =
        view === '3d' ? in3d(page) : plan(page, 'Example house, Ground floor');
      const name = drawn.getByText('Kitchen', { exact: true });
      await expect(name).toBeVisible();
      await name.scrollIntoViewIfNeeded();
      const { x, y, width } = (await name.boundingBox())!;
      // Slow enough for the panel to be there before the second click.
      await page.mouse.dblclick(x + width / 2, y + 30, { delay: 60 });
      await expect(page).toHaveURL(/place\/example-house-kitchen$/);
      await page.goBack();
      await expect(page.getByRole('region', { name: 'Kitchen' })).toBeVisible();
    });
  }

  test('goes to the page of a thing on a double click', async ({ page }) => {
    await page.goto(`${HOUSE}/plan?floor=ground&view=2d`);
    await plan(page, 'Example house, Ground floor')
      .getByRole('link', { name: 'Fridge, in Kitchen' })
      .dblclick();
    await expect(page).toHaveURL(/resource\/fridge$/);
  });

  test('opens an overlay for a thing, which Escape closes', async ({
    page,
  }) => {
    await page.goto(`${HOUSE}/plan?floor=ground&view=2d`);
    const fridge = plan(page, 'Example house, Ground floor').getByRole('link', {
      name: 'Fridge, in Kitchen',
    });
    const overlay = page.getByRole('dialog', { name: 'Fridge' });
    await fridge.click();
    await expect(overlay).toBeFocused();
    await expect(page).toHaveURL(/plan\?/);
    await page.keyboard.press('Escape');
    await expect(overlay).toHaveCount(0);
    await expect(fridge).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(overlay).toBeFocused();
    // Not over what it is about, so that a slow double click still works.
    await fridge.click({ trial: true });
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect(overlay).toHaveCount(0);

    await page.getByRole('button', { name: 'Fit to view' }).click();
    await page.getByRole('button', { name: 'Full screen' }).click();
    await fridge.click();
    await expect(overlay).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(overlay).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Exit full screen' }),
    ).toBeVisible();
  });

  test('opens an overlay and the page of a thing in 3D', async ({ page }) => {
    await page.goto(`${HOUSE}/plan?floor=ground&view=3d`);
    const kitchen = in3d(page).getByText('Kitchen', { exact: true });
    const name = in3d(page).getByText('Fridge', { exact: true });
    // Its marker is only in the canvas, and its name only shows when pointed at.
    const findFridge = async () => {
      await kitchen.scrollIntoViewIfNeeded();
      const { x, y } = (await kitchen.boundingBox())!;
      const hits: { x: number; y: number }[] = [];
      for (let dy = -130; dy < 0; dy += 8) {
        for (let dx = 0; dx < 180; dx += 8) {
          await page.mouse.move(x + dx, y + dy);
          await page.evaluate(() => new Promise(requestAnimationFrame));
          if (await name.isVisible()) {
            hits.push({ x: x + dx, y: y + dy });
          }
        }
      }
      // Its middle, as a click at its edge can be rounded to beside it.
      const middle = (axis: 'x' | 'y') =>
        hits.reduce((sum, hit) => sum + hit[axis], 0) / hits.length;
      return [middle('x'), middle('y')] as const;
    };
    await expect(kitchen).toBeVisible();
    await page.mouse.click(...(await findFridge()));
    const overlay = page.getByRole('dialog', { name: 'Fridge' });
    await expect(overlay).toBeFocused();
    // The camera is elsewhere then.
    await page.getByRole('button', { name: 'Turn left' }).click();
    await expect(overlay).toHaveCount(0);

    await page.getByRole('button', { name: 'Fit to view' }).click();
    // Until it is there.
    await page.waitForTimeout(500);
    await page.mouse.dblclick(...(await findFridge()));
    await expect(page).toHaveURL(/resource\/fridge$/);
  });

  test('is 2D without WebGL, and only downloads 3D to show it', async ({
    page,
  }) => {
    const loaded: string[] = [];
    page.on('request', request => loaded.push(request.url()));
    await page.goto(`${HOUSE}/plan?view=2d`);
    await expect(plan(page, 'Example house, Ground floor')).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(loaded.filter(url => /three|Plan3D_Plan3D/.test(url))).toEqual([]);
    await page.getByRole('radio', { name: '3D' }).click();
    await expect(in3d(page).locator('canvas')).toBeVisible();
    expect(loaded.some(url => /three|Plan3D_Plan3D/.test(url))).toBe(true);

    await page.addInitScript(() => {
      const { getContext } = HTMLCanvasElement.prototype;
      HTMLCanvasElement.prototype.getContext = function get(
        this: HTMLCanvasElement,
        type: string,
        ...rest: any[]
      ) {
        return type === 'webgl2'
          ? null
          : (getContext as any).call(this, type, ...rest);
      } as typeof getContext;
    });
    await page.goto(`${HOUSE}/plan?floor=all`);
    await expect(page.getByText(/this browser can't show 3D/)).toBeVisible();
    await expect(plan(page, 'Example house, Ground floor')).toBeVisible();
    await expect(page.getByRole('radio', { name: 'All floors' })).toHaveCount(
      0,
    );
  });
});

test.describe('places', () => {
  test.beforeEach(({ page }) =>
    page.addInitScript(() => localStorage.setItem('places.view', '2d')),
  );

  test('from a house to a room, a light in it and back', async ({ page }) => {
    // It opens on the floor plan, with the overview a click away.
    await page.goto(HOUSE);
    const ground = plan(page, 'Example house, Ground floor');
    await expect(ground).toBeVisible();
    await page.getByRole('link', { name: 'Overview' }).click();
    await expect(page).toHaveURL(/place\/example-house\/overview$/);
    await expect(page.getByText('1 Example Street')).toBeVisible();
    await expect(page.getByText(/^1,440 ft²/)).toBeVisible();

    await page.getByRole('link', { name: 'Floor plan', exact: true }).click();
    await expect(page).toHaveURL(/place\/example-house\/plan$/);
    await expect(
      ground.getByRole('link', { name: 'Kitchen', exact: true }),
    ).toBeVisible();

    await page.getByRole('radio', { name: 'Upstairs' }).click();
    const upstairs = plan(page, 'Example house, Upstairs');
    await expect(
      upstairs.getByRole('link', { name: 'Bed, in Bedroom' }),
    ).toBeVisible();
    await expect(ground).toHaveCount(0);

    await page.getByRole('radio', { name: 'Ground floor' }).click();
    // Not in its middle, where there may be something else.
    await ground
      .getByRole('link', { name: 'Office', exact: true })
      .click({ position: { x: 20, y: 10 } });
    await expect(page).toHaveURL(/room=example-house-office/);
    const panel = page.getByRole('region', { name: 'Office' });
    await expect(panel).toBeFocused();
    await expect(panel.getByText('A desk is here')).toBeVisible();
    await expect(panel.getByRole('link', { name: 'Printer' })).toBeVisible();
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await page.goForward();
    await panel.getByRole('link', { name: 'Open room' }).click();
    await expect(page).toHaveURL(/place\/example-house-office$/);

    await plan(page, 'Office')
      .getByRole('link', { name: 'Desk lamp, in Office' })
      .dblclick();
    await expect(page).toHaveURL(/resource\/hue-light-000000000002/);

    await expect(page.getByText('Located in', { exact: true })).toBeVisible();
    const location = plan(page, 'Example house, Ground floor, Office');
    await expect(
      location.getByRole('img', { name: 'Desk lamp, in Office' }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Example house' }).last().click();
    await expect(page).toHaveURL(/place\/example-house$/);
  });

  test('zooms with the mouse, and a link still works by keyboard', async ({
    page,
  }) => {
    await page.goto(`${HOUSE}/plan?floor=upstairs`);
    const upstairs = plan(page, 'Example house, Upstairs');
    const bedroom = upstairs.getByRole('link', {
      name: 'Bedroom',
      exact: true,
    });
    const before = (await bedroom.boundingBox())!;
    await upstairs.hover();
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -300);
    await page.keyboard.up('Control');
    await expect
      .poll(async () => (await bedroom.boundingBox())!.width)
      .toBeGreaterThan(before.width * 1.1);

    await bedroom.focus();
    await page.keyboard.press('Enter');
    const panel = page.getByRole('region', { name: 'Bedroom' });
    await expect(panel).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(bedroom).toBeFocused();
  });

  test('shows a layer, which stays on the way to another floor', async ({
    page,
  }) => {
    await page.goto(`${HOUSE}/plan`);
    const ground = plan(page, 'Example house, Ground floor');
    await expect(
      ground.getByRole('link', { name: 'Hall', exact: true }),
    ).toBeVisible();
    await page.getByRole('radio', { name: 'Contents' }).click();
    await expect(
      ground.getByRole('link', { name: 'Kitchen, 3 things', exact: true }),
    ).toBeVisible();
    await expect(page).toHaveURL(/layer=places-examples/);

    await page.getByRole('radio', { name: 'Upstairs' }).click();
    await expect(
      plan(page, 'Example house, Upstairs').getByRole('link', {
        name: 'Bathroom, 0 things',
        exact: true,
      }),
    ).toBeVisible();
    await page.getByRole('radio', { name: 'None' }).click();
    await expect(page).not.toHaveURL(/layer=/);
  });

  test('fills the window, in 2D and 3D', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(`${HOUSE}/plan?floor=ground`);
    const drawn = plan(page, 'Example house, Ground floor');
    const heightOf = async () => (await drawn.boundingBox())!.height;
    await expect(drawn).toBeVisible();
    expect(await heightOf()).toBeGreaterThan(650);
    await page.setViewportSize({ width: 1440, height: 800 });
    await expect.poll(heightOf).toBeLessThan(600);
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole('radio', { name: '3D' }).click();
    await expect(in3d(page).locator('canvas')).toBeVisible();
    expect((await in3d(page).boundingBox())!.height).toBeGreaterThan(650);
  });

  test('fills the screen, also on another floor and in 3D', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${HOUSE}/plan?floor=ground`);
    const ground = plan(page, 'Example house, Ground floor');
    await expect(ground).toBeVisible();
    const before = (await ground.boundingBox())!;
    await page.getByRole('button', { name: 'Full screen' }).click();
    const exit = page.getByRole('button', { name: 'Exit full screen' });
    await expect(exit).toBeVisible();
    const isFullScreen = () =>
      page.evaluate(() => document.fullscreenElement !== null);
    await expect.poll(isFullScreen).toBe(true);
    await expect
      .poll(async () => (await ground.boundingBox())!.width)
      .toBeGreaterThan(before.width);
    // The header of the page is out of the way.
    await expect(page.getByRole('link', { name: 'Overview' })).toBeHidden();
    // All of the plan and its buttons are on the screen.
    const zoom = page.getByRole('group', { name: 'Zoom' });
    const { y, height } = (await zoom.boundingBox())!;
    const windowHeight = await page.evaluate(() => window.innerHeight);
    expect(y + height).toBeLessThanOrEqual(windowHeight);
    expect(y + height).toBeGreaterThan(windowHeight - 100);

    await page.getByRole('radio', { name: 'Upstairs' }).click();
    await expect(plan(page, 'Example house, Upstairs')).toBeVisible();
    await expect(exit).toBeVisible();
    await page.getByRole('radio', { name: '3D' }).click();
    await expect(in3d(page).locator('canvas')).toBeVisible();

    await exit.click();
    await expect.poll(isFullScreen).toBe(false);
    await expect(page.getByRole('link', { name: 'Overview' })).toBeVisible();
  });

  test('has more space with the list hidden', async ({ page }) => {
    await page.goto(`${HOUSE}/plan?floor=ground`);
    const drawn = plan(page, 'Example house, Ground floor');
    const list = page.getByRole('group', { name: /^Everything in/ });
    await expect(list).toBeVisible();
    const before = (await drawn.boundingBox())!.width;
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await expect(list).toHaveCount(0);
    await expect
      .poll(async () => (await drawn.boundingBox())!.width)
      .toBeGreaterThan(before * 1.3);
    await page.reload();
    await expect(drawn).toBeVisible();
    await expect(list).toHaveCount(0);
  });

  test('shows what is outdoors, around the house', async ({ page }) => {
    await page.goto(`${HOUSE}/plan`);
    await page.getByRole('radio', { name: 'Outdoors' }).click();
    await expect(page).toHaveURL(/floor=outdoors/);
    const outdoors = plan(page, 'Example house, Outdoors');
    await expect(
      outdoors.getByRole('link', { name: 'Back yard sensor, in Back yard' }),
    ).toBeVisible();
    await outdoors
      .getByRole('link', { name: 'Back yard', exact: true })
      .click({ position: { x: 20, y: 60 } });
    const panel = page.getByRole('region', { name: 'Back yard' });
    await expect(panel).toBeFocused();
    await panel.getByRole('link', { name: 'Back yard sensor' }).click();
    await expect(
      plan(page, 'Example house, Outdoors, Back yard'),
    ).toBeVisible();

    await page.goto(`${HOUSE}/plan?floor=outdoors`);
    await plan(page, 'Not measured in Example house, Outdoors')
      .getByRole('link', { name: 'Front yard', exact: true })
      .click({ position: { x: 20, y: 15 } });
    await expect(
      page
        .getByRole('region', { name: 'Front yard' })
        .getByRole('link', { name: 'Front yard sensor' }),
    ).toBeVisible();
  });

  test('shows a building that is not measured', async ({ page }) => {
    await page.goto('/catalog/default/place/example-cabin/plan');
    const ground = plan(page, 'Example cabin, Ground floor');
    await expect(ground.getByText(/^Not measured yet/)).toBeVisible();
    await page.getByRole('radio', { name: 'Contents' }).click();
    // An item is above the link of its tile.
    await ground.getByRole('link', { name: 'Radio, in Den' }).click();
    await page
      .getByRole('dialog', { name: 'Radio' })
      .getByRole('link', { name: 'Open page' })
      .click();
    await expect(page).toHaveURL(/resource\/radio/);
    await page.goBack();
    await ground
      .getByRole('link', { name: 'Den, 2 things', exact: true })
      .click({ position: { x: 20, y: 15 } });
    await expect(page.getByRole('region', { name: 'Den' })).toBeFocused();

    await page.getByRole('radio', { name: 'Loft' }).click();
    await expect(
      plan(page, 'Example cabin, Loft').getByRole('link', {
        name: 'Sleeping loft, 1 thing',
      }),
    ).toBeVisible();
  });

  test('fits on a phone', async ({ browser }) => {
    const page = await (
      await browser.newContext({ viewport: { width: 375, height: 700 } })
    ).newPage();
    const getOverflow = () =>
      page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
    await page.goto(`${HOUSE}/plan?view=2d&layer=places-examples/contents`);
    await expect(plan(page, 'Example house, Ground floor')).toBeVisible();
    await expect(page.getByRole('group', { name: 'Legend' })).toBeVisible();
    expect(await getOverflow()).toBeLessThanOrEqual(0);
    await page.getByRole('radio', { name: '3D' }).click();
    await expect(in3d(page).locator('canvas')).toBeVisible();
    expect(await getOverflow()).toBeLessThanOrEqual(0);

    // Those who can edit have more buttons.
    await page.setViewportSize({ width: 340, height: 700 });
    await actAs(page, 'admin');
    await page.goto(`${HOUSE}/plan?view=2d`);
    await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();
    expect(await getOverflow()).toBeLessThanOrEqual(0);
    await page.getByRole('button', { name: 'Edit' }).click();
    await page.getByRole('button', { name: /^Sofa, in / }).click();
    await expect(page.getByRole('textbox', { name: /^Width/ })).toBeVisible();
    expect(await getOverflow()).toBeLessThanOrEqual(0);
  });
});

test.describe('setting the place', () => {
  // In the fake Nest account, and in no place.
  const THERMOSTAT = '/catalog/default/resource/nest-thermostat-1e5f34887de0';

  test('an admin puts a thermostat in a room, and takes it out', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await actAs(page, 'admin');
    await page.goto(THERMOSTAT);
    await expect(page.getByText('Not in a place yet')).toBeVisible();
    await page.getByRole('button', { name: 'Set place' }).click();
    const dialog = page.getByRole('dialog', { name: 'Where is Garage?' });
    await dialog.getByRole('button', { name: /Choose a place/ }).click();
    await page.getByPlaceholder('Search places').fill('hall');
    await page
      .getByRole('option', { name: 'Example house › Ground floor › Hall' })
      .click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    // Once the catalog has read the commit.
    await expect(dialog).toBeHidden({ timeout: 30_000 });
    await expect(page.getByText('Only the room is known')).toBeVisible();
    await expect(plan(page, 'Example house, Ground floor, Hall')).toBeVisible();

    await page.getByRole('button', { name: 'Change place' }).click();
    await dialog.getByRole('button', { name: /› Hall/ }).click();
    await page.getByRole('option', { name: 'Not in a place' }).click();
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Not in a place yet')).toBeVisible({
      timeout: 30_000,
    });
  });

  test('others can only see where things are', async ({ page }) => {
    await actAs(page, 'bob');
    await page.goto('/catalog/default/resource/nest-thermostat-e28aca15ff7e');
    await expect(page.getByText('Located in')).toBeVisible();
    await expect(
      plan(page, 'Example house, Ground floor, Living room'),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Change place' }),
    ).toBeHidden();
  });
});

test('an admin imports, restores and exports a layout', async ({
  page,
  request,
}) => {
  const room = 'place:default/example-workshop-floor';
  const headers = {
    authorization: 'Bearer mock-user-token:{"sub":"user:default/admin"}',
  };
  const getStored = async () => {
    const response = await request.post(
      'http://localhost:7014/api/places/layouts/query',
      {
        data: { placeRefs: [room] },
        headers,
      },
    );
    return (await response.json()).layouts;
  };
  await page.addInitScript(() => localStorage.setItem('places.view', '2d'));
  await actAs(page, 'admin');
  await page.goto('/catalog/default/place/example-workshop/plan?floor=ground');
  const link = plan(page, 'Example workshop, Ground floor').getByRole('link', {
    name: 'Workshop floor',
  });
  await expect(link).toBeVisible();
  // It is still there if the backend was running already.
  if (!(await getStored()).length) {
    await page.getByRole('button', { name: 'Import' }).click();
    await expect.poll(getStored).toHaveLength(1);
  }
  await page.reload();
  await expect(link).toBeVisible();

  // Its history and file, here as the tests of the house need its layout.
  const history = page.getByRole('dialog', { name: 'Layout history' });
  await page.getByRole('button', { name: 'History' }).click();
  await expect(history.getByText(/, now$/)).toBeVisible();
  const downloading = page.waitForEvent('download');
  await history.getByRole('button', { name: 'Export file' }).click();
  const file = await (await downloading).path();
  await history.getByRole('button', { name: 'Close' }).click();

  // A wrong save, which takes the room off the plan.
  const [{ version, layout }] = await getStored();
  const wrong = await request.put('http://localhost:7014/api/places/layouts', {
    data: { layouts: [{ placeRef: room, version, layout: {} }] },
    headers,
  });
  expect(wrong.ok()).toBe(true);
  await page.reload();
  const notMeasured = page.getByText('Not measured yet');
  await expect(notMeasured).toBeVisible();
  await page.getByRole('button', { name: 'History' }).click();
  await history.getByRole('link').first().click();
  await expect(page.getByText(/^This is the layout of/)).toBeVisible();
  await expect(notMeasured).toBeHidden();
  await expect(link).toBeVisible();
  expect((await getStored())[0].layout.outline).toBeUndefined();
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText(/^This is the layout of/)).toBeHidden();
  await expect(notMeasured).toBeHidden();
  await expect(link).toBeVisible();
  expect((await getStored())[0].layout).toEqual(layout);

  await page.getByRole('button', { name: 'History' }).click();
  await history.getByLabel('Layout file').setInputFiles({
    name: 'wrong.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{}'),
  });
  await expect(history.getByText('Could not import the file')).toBeVisible();
  await history.getByLabel('Layout file').setInputFiles(file);
  await expect(history.getByText('Imported the file')).toBeVisible();
  expect((await getStored())[0]).toMatchObject({
    version: version + 3,
    layout,
  });
});

test('an admin puts something on the plan, and moves it', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('places.view', '2d'));
  await actAs(page, 'admin');
  const loaded: string[] = [];
  page.on('request', request => loaded.push(request.url()));
  await page.goto('/catalog/default/place/example-house/plan?floor=upstairs');
  await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  // Only those who edit download the editor.
  const isEditor = (url: string) => /PlanEditor_PlanEditor/.test(url);
  expect(loaded.filter(isEditor)).toEqual([]);

  const editor = page.getByRole('region', { name: 'Editing Example house' });
  const save = editor.getByRole('button', { name: 'Save' });
  const bed = editor.getByRole('button', { name: /^Bed, in / });
  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(bed).toBeVisible();
  expect(loaded.some(isEditor)).toBe(true);
  // Tests may run again on the same backend, so it is taken off first.
  await bed.click();
  await editor.getByRole('button', { name: 'Take off the plan' }).click();
  await expect(bed).toBeHidden();

  // From the list to a wall of its room, which is the middle of the plan's.
  const inList = editor.getByRole('button', { name: 'Bed', exact: true });
  await editor.getByRole('button', { name: 'Put on the plan' }).click();
  const target = (await bed.boundingBox())!;
  const middle = { x: target.x + 12, y: target.y + 12 };
  await editor.getByRole('button', { name: 'Undo' }).click();
  await expect(bed).toBeHidden();
  await inList.hover();
  await page.mouse.down();
  await page.mouse.move(middle.x + 10, middle.y + 10, { steps: 5 });
  await page.mouse.up();
  await expect(bed).toBeVisible();

  // Far outside its room.
  await bed.hover();
  await page.mouse.down();
  await page.mouse.move(target.x + 12, target.y + 600, { steps: 5 });
  const plan2d = editor.getByRole('group', {
    name: 'Example house, Upstairs',
    exact: true,
  });
  const box = (await plan2d.boundingBox())!;
  await page.mouse.move(box.x + 5, box.y + 5);
  await page.mouse.up();
  await expect(editor.getByText("Bed can't go there")).toBeVisible();

  const left = editor.getByRole('textbox', { name: 'From the left (ft)' });
  await left.fill('6');
  await left.press('Tab');
  // Another one than an earlier run saved, or there would be nothing to save.
  const width = editor.getByRole('textbox', { name: /^Width/ });
  await width.fill((await width.inputValue()) === '5' ? '6' : '5');
  await page.keyboard.press('Tab');
  await save.click();
  await expect(editor).toBeHidden();
  await page.reload();
  await expect(page.getByRole('link', { name: /^Bed, in / })).toBeVisible();
  await page.getByRole('button', { name: 'Edit' }).click();
  await bed.click();
  await expect(left).toHaveValue('6');
  await editor.getByRole('button', { name: 'Cancel' }).click();
});

test('an admin draws rooms, and takes them off again', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('places.view', '2d'));
  await actAs(page, 'admin');
  // Nothing of it is measured, which another test needs too.
  const url = '/catalog/default/place/example-cabin/plan?floor=ground';
  await page.goto(url);
  const editor = page.getByRole('region', { name: 'Editing Example cabin' });
  const edit = page.getByRole('button', { name: 'Edit' });
  const save = editor.getByRole('button', { name: 'Save' });
  const den = editor.getByRole('group', { name: 'Den', exact: true });
  const field = (name: string) => den.getByRole('textbox', { name });
  const drawing = editor.getByTestId('canvas');
  await edit.click();

  await editor.getByRole('button', { name: 'Den', exact: true }).click();
  await editor.getByRole('button', { name: 'Draw a rectangle' }).click();
  const box = (await drawing.boundingBox())!;
  const at = (x: number, y: number) =>
    [box.x + box.width * x, box.y + box.height * y] as const;
  await page.mouse.move(...at(0.3, 0.3));
  await page.mouse.down();
  await page.mouse.move(...at(0.5, 0.6), { steps: 5 });
  await page.mouse.up();
  await expect(drawing).toBeHidden();
  for (const [name, value] of [
    ['From the left (m)', '2'],
    ['From the top (m)', '2'],
    ['Width (m)', '4.25'],
    ['Depth (m)', '3.5'],
  ]) {
    await field(name).fill(value);
    await field(name).press('Tab');
  }
  await expect(den.getByText('Area: 14.88 m²')).toBeVisible();

  // The porch by its corners, of which two are near those of the den.
  await editor.getByRole('button', { name: 'Porch', exact: true }).click();
  await editor.getByRole('button', { name: 'Draw by corners' }).click();
  const outline = await editor
    .getByRole('group', { name: 'Example cabin, Ground floor', exact: true })
    .evaluate(svg => {
      const path = svg.querySelector('path')!.getBoundingClientRect();
      return { right: path.right, top: path.top, bottom: path.bottom };
    });
  const { right, top, bottom } = outline;
  await page.mouse.click(right + 4, top + 4);
  await page.mouse.click(right + 80, top + 3);
  await editor.getByRole('button', { name: 'Finish' }).click();
  await expect(editor.getByText(/at least three corners/)).toBeVisible();
  await page.mouse.click(right + 80, bottom + 3);
  await page.mouse.click(right - 4, bottom - 3);
  await page.mouse.click(right + 3, top + 3);
  await expect(drawing).toBeHidden();
  await expect(editor.getByText('Some rooms overlap')).toBeHidden();
  await save.click();
  await expect(editor).toBeHidden();

  await page.reload();
  const layouts = await page.request.post(
    'http://localhost:7014/api/places/layouts/query',
    {
      headers: {
        authorization: 'Bearer mock-user-token:{"sub":"user:default/admin"}',
      },
      data: {
        placeRefs: [
          'place:default/example-cabin-den',
          'place:default/example-cabin-porch',
        ],
      },
    },
  );
  const stored = (await layouts.json()).layouts as {
    placeRef: string;
    layout: { outline: { x: number; y: number }[] };
  }[];
  const outlineOf = (name: string) =>
    stored.find(({ placeRef }) => placeRef.endsWith(name))!.layout.outline;
  expect(outlineOf('den')).toEqual([
    { x: 2, y: 2 },
    { x: 6.25, y: 2 },
    { x: 6.25, y: 5.5 },
    { x: 2, y: 5.5 },
  ]);
  // They meet exactly.
  expect(outlineOf('porch')).toHaveLength(4);
  expect(outlineOf('porch')).toEqual(
    expect.arrayContaining([
      { x: 6.25, y: 2 },
      { x: 6.25, y: 5.5 },
    ]),
  );

  // A height makes it 3D, and a door goes on a wall.
  const in3dRadio = page.getByRole('radio', { name: '3D' });
  await expect(in3dRadio).toBeHidden();
  await edit.click();
  await editor.getByRole('radio', { name: 'Rooms' }).click();
  await editor.getByRole('button', { name: 'Den', exact: true }).click();
  await editor.getByRole('button', { name: 'Wall 1 of Den' }).press('Enter');
  await editor.getByRole('button', { name: 'Add a door' }).click();
  const door = editor.getByRole('button', { name: 'Door 1 of Den' });
  const doorBox = (await door.boundingBox())!;
  // Not hover(), as a level line has no height and counts as hidden.
  await page.mouse.move(
    doorBox.x + doorBox.width / 2,
    doorBox.y + doorBox.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(doorBox.x - 20, doorBox.y + 30, { steps: 5 });
  await page.mouse.up();
  expect((await door.boundingBox())!.x).toBeLessThan(doorBox.x);
  expect((await door.boundingBox())!.y).toBeCloseTo(doorBox.y, 0);
  await editor.getByRole('radio', { name: 'Heights and units' }).click();
  const height = editor
    .getByRole('group', { name: 'Ground floor', exact: true })
    .getByRole('textbox', { name: 'Height (m)' });
  await height.fill('2.4');
  await height.press('Tab');
  await save.click();
  await expect(editor).toBeHidden();
  await expect(in3dRadio).toBeVisible();
  await expect(page.getByTestId('door')).toBeVisible();

  await edit.click();
  await editor.getByRole('radio', { name: 'Heights and units' }).click();
  await height.fill('');
  await height.press('Tab');
  await editor.getByRole('radio', { name: 'Rooms' }).click();
  for (const name of ['Den', 'Porch']) {
    await editor.getByRole('button', { name, exact: true }).click();
    await editor.getByRole('button', { name: 'Take off the plan' }).click();
  }
  await save.click();
  await expect(editor).toBeHidden();
  await expect(
    plan(page, 'Example cabin, Ground floor').getByText(/^Not measured yet/),
  ).toBeVisible();
});

test('an admin draws a room and puts something in it by keyboard', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => localStorage.setItem('places.view', '2d'));
  await actAs(page, 'admin');
  await page.goto('/catalog/default/place/example-cabin/plan?floor=ground');
  await page.getByRole('button', { name: 'Edit' }).focus();
  await page.keyboard.press('Enter');
  const editor = page.getByRole('region', { name: 'Editing Example cabin' });
  await expect(editor).toBeFocused();

  /** Only by Tab, so that it fails for what can't be reached. */
  const tabTo = async (role: 'button' | 'textbox' | 'radio', name: string) => {
    const target = editor.getByRole(role, { name, exact: true });
    await expect(target).toBeEnabled();
    const isFocused = () =>
      target.evaluate(element => element === document.activeElement);
    for (const key of ['Tab', 'Shift+Tab']) {
      for (let i = 0; i < 60; i++) {
        if (await isFocused()) {
          return;
        }
        await page.keyboard.press(key);
      }
    }
    throw new Error(`Can't get to ${name} with Tab`);
  };
  const press = async (name: string) => {
    await tabTo('button', name);
    await page.keyboard.press('Enter');
  };
  const type = async (name: string, value: string) => {
    await tabTo('textbox', name);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type(value);
    await page.keyboard.press('Tab');
  };

  await press('Den');
  await press('Draw a rectangle');
  await type('Width (m)', '4');
  await press('Draw it');
  await press('Wall 2 of Den');
  await press('Add a door');
  await press('Door 1 of Den');
  await page.keyboard.press('ArrowDown');
  await expect(
    editor.getByText('Door 1: 1.2 m from corner 2, 0.8 m wide'),
  ).toBeAttached();

  // The switch is one stop, at its start, with arrow keys for the others.
  await tabTo('radio', 'Things');
  await page.keyboard.press('Enter');
  await press('Radio');
  await press('Put on the plan');
  await press('Radio, in Den');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(
    editor.getByText('Radio: 3.1 m from the left, 1.5 m from the top'),
  ).toBeAttached();
  await press('Save');
  await expect(editor).toBeHidden();
  await expect(page.getByRole('button', { name: 'Edit' })).toBeFocused();
  await page.reload();
  await expect(page.getByRole('link', { name: 'Radio, in Den' })).toBeVisible();
  await expect(page.getByTestId('door')).toBeVisible();

  // As it was, for the other tests.
  await page.getByRole('button', { name: 'Edit' }).focus();
  await page.keyboard.press('Enter');
  await press('Radio, in Den');
  await page.keyboard.press('Delete');
  await tabTo('radio', 'Things');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await press('Den, on the plan');
  await page.keyboard.press('Delete');
  await press('Save');
  await expect(editor).toBeHidden();
});

test('an admin edits on a phone', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 375, height: 700 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await page.addInitScript(() => localStorage.setItem('places.view', '2d'));
  await actAs(page, 'admin');
  const session = await context.newCDPSession(page);
  /** With one finger. */
  const swipe = async (
    from: { x: number; y: number },
    by: { x: number; y: number },
  ) => {
    const touch = (type: 'touchStart' | 'touchMove', part: number) =>
      session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: [{ x: from.x + by.x * part, y: from.y + by.y * part }],
      });
    await touch('touchStart', 0);
    for (let i = 1; i <= 8; i++) {
      await touch('touchMove', i / 8);
    }
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchEnd',
      touchPoints: [],
    });
  };
  const middleOf = async (name: string) => {
    const box = (await page
      .getByRole('button', { name, exact: true })
      .boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  /** That of what scrolls, which is not always the page itself. */
  const getScroll = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('*')].reduce(
        (sum, { scrollTop }) => sum + scrollTop,
        0,
      ),
    );
  const getZoom = () => page.evaluate(() => window.visualViewport!.scale);

  await page.goto(`${HOUSE}/plan?floor=ground`);
  await page.getByRole('button', { name: 'Edit' }).tap();
  const undo = page.getByRole('button', { name: 'Undo' });
  const sofa = page.getByRole('button', { name: 'Sofa, in Living room' });
  await sofa.scrollIntoViewIfNeeded();
  // A finger on what isn't selected scrolls.
  const start = await getScroll();
  await swipe(await middleOf('Sofa, in Living room'), { x: 0, y: -60 });
  await expect.poll(getScroll).not.toBe(start);
  await expect(undo).toBeDisabled();
  await expect(sofa).toHaveAttribute('aria-pressed', 'false');

  // Once it is selected, it moves, and the page stays.
  await page.waitForTimeout(500);
  await sofa.tap();
  await expect(sofa).toHaveAttribute('aria-pressed', 'true');
  const scroll = await getScroll();
  const before = await middleOf('Sofa, in Living room');
  await swipe(before, { x: -15, y: -25 });
  await expect(undo).toBeEnabled();
  const after = await middleOf('Sofa, in Living room');
  expect(after.y).toBeLessThan(before.y - 10);
  expect(await getScroll()).toBe(scroll);

  // A field with small text would make a phone zoom in.
  const size = await page
    .getByRole('textbox', { name: /^Width/ })
    .evaluate(element => parseFloat(getComputedStyle(element).fontSize));
  expect(size).toBeGreaterThanOrEqual(16);

  await page.goto('/catalog/default/place/example-cabin/plan?floor=ground');
  await page.getByRole('button', { name: 'Edit' }).tap();
  await page.getByRole('button', { name: 'Den', exact: true }).tap();
  await page.getByRole('button', { name: 'Draw a rectangle' }).tap();
  const canvas = page.getByTestId('canvas');
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const scrolled = await getScroll();
  await swipe(
    { x: box.x + box.width * 0.3, y: box.y + box.height * 0.35 },
    { x: 130, y: 100 },
  );
  await expect(canvas).toBeHidden();
  expect(await getScroll()).toBe(scrolled);
  const wall = await middleOf('Wall 1 of Den');
  await page.touchscreen.tap(wall.x, wall.y);
  await page.getByRole('button', { name: 'Add a door' }).tap();
  await expect(
    page.getByRole('button', { name: 'Door 1 of Den' }),
  ).toHaveAttribute('aria-pressed', 'true');
  expect(await getZoom()).toBe(1);
  await context.close();
});

test('an admin draws a room, and restores the version before', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('places.view', '2d'));
  await actAs(page, 'admin');
  const getDen = async () => {
    const response = await page.request.post(
      'http://localhost:7014/api/places/layouts/query',
      {
        headers: {
          authorization: 'Bearer mock-user-token:{"sub":"user:default/admin"}',
        },
        data: { placeRefs: ['place:default/example-cabin-den'] },
      },
    );
    return (await response.json()).layouts[0]?.layout ?? {};
  };
  await page.goto('/catalog/default/place/example-cabin/plan?floor=ground');
  const cabin = plan(page, 'Example cabin, Ground floor');
  const radio = page.getByRole('link', { name: 'Radio, in Den' });
  const door = page.getByTestId('door');
  const edit = page.getByRole('button', { name: 'Edit' });
  const editor = page.getByRole('region', { name: 'Editing Example cabin' });
  const save = editor.getByRole('button', { name: 'Save' });

  // As it is with nothing drawn.
  await expect(cabin.getByText(/^Not measured yet/)).toBeVisible();
  await edit.click();
  await editor.getByRole('radio', { name: 'Rooms' }).click();
  await editor.getByRole('button', { name: 'Den', exact: true }).click();
  await editor.getByRole('button', { name: 'Draw a rectangle' }).click();
  await editor.getByRole('button', { name: 'Draw it' }).click();
  await save.click();
  await expect(editor).toBeHidden();
  const drawn = await getDen();
  expect(drawn.outline).toHaveLength(4);
  expect(drawn.openings ?? []).toEqual([]);

  await edit.click();
  await editor.getByRole('radio', { name: 'Rooms' }).click();
  await editor.getByRole('button', { name: 'Den', exact: true }).click();
  await editor.getByRole('button', { name: 'Wall 1 of Den' }).press('Enter');
  await editor.getByRole('button', { name: 'Add a door' }).click();
  await editor.getByRole('radio', { name: 'Things' }).click();
  await editor.getByRole('button', { name: 'Radio', exact: true }).click();
  await editor.getByRole('button', { name: 'Put on the plan' }).click();
  await save.click();
  await expect(editor).toBeHidden();
  await expect(radio).toBeVisible();
  await expect(door).toBeVisible();

  // The version before has the room, without the door and the radio.
  await page.getByRole('button', { name: 'History' }).click();
  await page
    .getByRole('dialog', { name: 'Layout history' })
    .getByRole('link')
    .first()
    .click();
  await expect(page.getByText(/^This is the layout of/)).toBeVisible();
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByText(/^This is the layout of/)).toBeHidden();
  await expect(door).toBeHidden();
  await expect(radio).toBeHidden();
  await expect(
    cabin.getByRole('link', { name: 'Den', exact: true }),
  ).toBeVisible();
  expect((await getDen()).outline).toEqual(drawn.outline);

  // As it was, for the other tests.
  await edit.click();
  await editor.getByRole('radio', { name: 'Rooms' }).click();
  await editor.getByRole('button', { name: 'Den', exact: true }).click();
  await editor.getByRole('button', { name: 'Take off the plan' }).click();
  await save.click();
  await expect(editor).toBeHidden();
  await expect(cabin.getByText(/^Not measured yet/)).toBeVisible();
});
