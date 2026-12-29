import { expect, Page, test } from '@playwright/test';

/**
 * The places plugin against its dev app and packages/dev-backend, which has
 * the example house.
 */

const HOUSE = '/catalog/default/place/example-house';

const plan = (page: Page, name: string) =>
  page.getByRole('group', { name, exact: true });

test.describe('places', () => {
  test('from a house to a room, a light in it and back', async ({ page }) => {
    await page.goto(HOUSE);
    await expect(page.getByText('1 Example Street')).toBeVisible();
    await expect(page.getByText(/^1,440 ft²/)).toBeVisible();

    await page.getByRole('link', { name: 'Floor plan' }).click();
    const ground = plan(page, 'Example house, Ground floor');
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
    await expect(page).toHaveURL(/place\/example-house-office/);

    await page.getByRole('link', { name: 'Floor plan' }).click();
    await plan(page, 'Office')
      .getByRole('link', { name: 'Desk lamp, in Office' })
      .click();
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
    await page.goto(`${HOUSE}/plan?layer=places-examples/contents`);
    await expect(plan(page, 'Example house, Ground floor')).toBeVisible();
    await expect(page.getByRole('group', { name: 'Legend' })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
