import { expect, Page, test } from '@playwright/test';

/**
 * The glossary from browsing to search, against the dev app and
 * packages/dev-backend, which has example terms and these users:
 *
 * - Bob Reader is in no group, so he may only propose terms;
 * - Ada Admin is a glossary admin, so she may approve new terms.
 *
 * The proposed term's name is new on each run, so the tests can rerun
 * against a backend that is still running.
 */

const id = Math.random().toString(36).slice(2, 7);
const termName = `Game Day ${id}`;
const acronym = `GD${id.toUpperCase()}`;
const definition =
  'A planned exercise in which a team breaks part of a system on purpose to practise its incident response.';

const importedName = `Chaos Experiment ${id}`;
const importCsv = [
  'name,definition,owner,acronyms,related',
  `${importedName},"A controlled test of how a system copes with failure, run as part of a game day.",group:sre,CE${id.toUpperCase()},Error Budget; Imported Runbook ${id}`,
  `Imported Runbook ${id},Step-by-step instructions for handling an incident.,group:sre,,`,
].join('\n');

/** Signs in through the dev app's user picker, in this page's own tab. */
async function signInAs(page: Page, name: string, path: string) {
  await page.goto(path);
  await page.getByRole('button', { name: `Sign in as ${name}` }).click();
}

test.describe.serial('glossary', () => {
  test('browse the glossary A–Z', async ({ page }) => {
    await signInAs(page, 'Bob Reader', '/glossary');

    const terms = page.getByRole('list', { name: 'Terms' });
    await expect(
      terms.getByRole('link', { name: 'Error Budget' }),
    ).toBeVisible();

    await page
      .getByRole('group', { name: 'First letter' })
      .getByText('S', { exact: true })
      .click();
    await expect(page).toHaveURL(/letter=s/i);
    await expect(
      terms.getByRole('link', { name: 'Error Budget' }),
    ).toBeHidden();

    await terms.getByRole('link', { name: 'Service Level Objective' }).click();
    await expect(
      page.getByRole('heading', { name: 'Service Level Objective' }),
    ).toBeVisible();
    await expect(
      page.getByRole('row', { name: 'SLO (acronym)' }),
    ).toBeVisible();
    // Bob may only suggest changes to it.
    await expect(
      page.getByRole('link', { name: 'Suggest an edit' }),
    ).toBeVisible();
    await expect(page.getByText(/measured over a window/)).toBeVisible();
  });

  test('propose a term as a regular user', async ({ page }) => {
    await signInAs(page, 'Bob Reader', '/glossary');

    // Bob may not create terms, so he proposes one for review.
    await page.getByRole('link', { name: 'Propose a term' }).click();
    await expect(
      page.getByRole('heading', { name: 'Propose a term' }),
    ).toBeVisible();

    await page.getByLabel('Name').fill(termName);
    await page.getByRole('textbox', { name: 'Definition' }).fill(definition);
    await page.getByRole('button', { name: 'Add alias' }).click();
    await page
      .getByRole('textbox', { name: 'Alias 1', exact: true })
      .fill(acronym);
    await page.getByRole('button', { name: /Kind of alias 1/ }).click();
    await page.getByRole('option', { name: 'Acronym' }).click();
    await page
      .getByLabel('Comment for the reviewer')
      .fill('We run one every quarter.');
    await page.getByRole('button', { name: 'Send for review' }).click();

    await expect(
      page.getByText('Your suggestion was sent for review'),
    ).toBeVisible();

    await page.goto('/glossary/reviews?tab=mine');
    await expect(
      page.getByRole('link', { name: `New term: ${termName}` }),
    ).toBeVisible();
  });

  test('approve the proposal as a glossary admin', async ({ page }) => {
    await signInAs(page, 'Ada Admin', '/glossary/reviews');

    await page.getByRole('link', { name: `New term: ${termName}` }).click();
    await page.getByRole('button', { name: 'Approve' }).click();

    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Comment (optional)').fill('Thanks, Bob!');
    await dialog.getByRole('button', { name: 'Approve' }).click();
    await expect(dialog).toBeHidden();

    await expect(page.getByText('Added to the glossary as')).toBeVisible();
    await page.getByRole('link', { name: termName }).click();
    await expect(page.getByRole('heading', { name: termName })).toBeVisible();
    await expect(
      page.getByRole('row', { name: `${acronym} (acronym)` }),
    ).toBeVisible();
  });

  test('import terms from CSV as a glossary admin', async ({ page }) => {
    await signInAs(page, 'Ada Admin', '/glossary');
    await page.getByRole('link', { name: 'Import', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Import terms' }),
    ).toBeVisible();

    await page.getByLabel('CSV file').setInputFiles({
      name: 'terms.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(importCsv),
    });
    await page.getByRole('button', { name: 'Preview' }).click();
    await expect(page.getByText('Ready to import')).toBeVisible();
    await expect(
      page.getByText('2 to create, 0 to update, 0 unchanged'),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Import 2 terms' }).click();
    await expect(page.getByText('Import complete')).toBeVisible();
    await page.getByRole('link', { name: importedName }).click();

    await expect(
      page.getByRole('heading', { name: importedName }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Error Budget' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: `Imported Runbook ${id}` }),
    ).toBeVisible();
  });

  test('regular users cannot import', async ({ page }) => {
    await signInAs(page, 'Bob Reader', '/glossary');
    await expect(
      page.getByRole('link', { name: 'Propose a term' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Import', exact: true }),
    ).toBeHidden();
  });

  test('find the new term through search', async ({ page }) => {
    await signInAs(page, 'Bob Reader', '/glossary');

    // The dev backend indexes terms every 10 seconds.
    const result = page.getByRole('link', { name: new RegExp(termName) });
    await expect(async () => {
      await page.goto(`/search?query=${acronym}&types%5B0%5D=glossary-term`);
      await expect(result).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 45_000 });

    await result.click();
    await expect(page.getByRole('heading', { name: termName })).toBeVisible();
  });
});
