import { APIRequestContext, expect, Page, test } from '@playwright/test';

/**
 * The security plugin against its dev app and packages/dev-backend, from a
 * report of a scanner until what it found is resolved. Nothing is scanned: the
 * tests send the reports, as a CI job would.
 *
 * Alice owns the `status-page` component, Ada decides about exemptions, and Bob
 * may see no findings.
 *
 * What is reported is new on each run, so the tests can rerun against a backend
 * that is still running.
 */

const BACKEND_URL =
  process.env.PLAYWRIGHT_SECURITY_BACKEND_URL ?? 'http://localhost:7019';

const number = Math.floor(Math.random() * 1e9);
const CVE = `CVE-1901-${number}`;
const PACKAGE = `made-up-${number}`;
const REPO = { githubRepo: 'example/status-page' };
const STATUS_PAGE = '/catalog/default/component/status-page/security';

/** Signs in through the dev app's user picker, in this page's own tab. */
async function signInTo(page: Page, name: string, path: string) {
  await page.goto(path);
  await page.getByRole('button', { name: `Sign in as ${name}` }).click();
}

/** Sends a report as a scanner of its own. */
async function report(request: APIRequestContext, body: object) {
  const response = await request.post(`${BACKEND_URL}/api/security/reports`, {
    headers: {
      Authorization: 'Bearer mock-service-token:{"sub":"e2e-scanner"}',
    },
    data: { scope: 'e2e', completedAt: new Date().toISOString(), ...body },
  });
  expect(response.ok(), await response.text()).toBe(true);
  return response.json();
}

/** A tab of an entity page. */
const tab = (page: Page, name: string) =>
  page
    .getByRole('navigation', { name: 'Content navigation' })
    .getByRole('link', { name, exact: true });

const cveRow = (page: Page) =>
  page.getByRole('grid', { name: 'CVEs' }).getByRole('row', { name: CVE });

test.describe('security', () => {
  // Each test goes on from the one before.
  test.describe.configure({ mode: 'serial' });

  test('a reported CVE is on the entity page', async ({ page, request }) => {
    const { entityRef, findings } = await report(request, {
      target: REPO,
      status: 'succeeded',
      vulnerabilities: [
        {
          id: CVE,
          severity: 'high',
          package: PACKAGE,
          installed: '1.0.0',
          fixed: '1.0.1',
        },
      ],
    });
    expect(entityRef).toBe('component:default/status-page');
    expect(findings).toMatchObject({ opened: 1 });

    await signInTo(page, 'Alice Owner', STATUS_PAGE);
    await expect(cveRow(page)).toContainText(`${PACKAGE} 1.0.0`);
    await expect(cveRow(page)).toContainText('1.0.1');
    await expect(cveRow(page)).toContainText('High');
    await expect(tab(page, 'Security')).toBeVisible();
  });

  test('a failed scan resolves nothing', async ({ page, request }) => {
    await report(request, {
      target: REPO,
      status: 'failed',
      error: 'The registry did not answer',
    });
    await signInTo(page, 'Alice Owner', STATUS_PAGE);
    await expect(cveRow(page)).toBeVisible();
  });

  test('who may not see findings has no tab and no number', async ({
    page,
  }) => {
    await signInTo(
      page,
      'Bob Reader',
      '/catalog/default/component/status-page',
    );
    await expect(tab(page, 'Overview')).toBeVisible();
    await expect(tab(page, 'Security')).toHaveCount(0);

    await page.goto(`/security/vulnerabilities/${CVE}`);
    await expect(page.getByText(`${CVE} isn't open on any`)).toBeVisible();
    await expect(page.getByText(PACKAGE)).toHaveCount(0);
  });

  test('the owner requests an exemption', async ({ page }) => {
    await signInTo(page, 'Alice Owner', STATUS_PAGE);
    await page
      .getByRole('button', { name: `Request an exemption for ${CVE}` })
      .click();
    const dialog = page.getByRole('dialog', { name: 'Request an exemption' });
    await dialog.getByRole('button', { name: /Reason/ }).click();
    await page.getByRole('option', { name: 'False positive' }).click();
    await dialog.getByLabel('Why').fill('We never call that function.');
    await dialog.getByRole('button', { name: 'Request' }).click();
    await expect(dialog).toBeHidden();
    await expect(cveRow(page)).toContainText('Requested');
  });

  test('an admin approves it, and the CVE is exempt', async ({ page }) => {
    await signInTo(page, 'Ada Admin', '/security/exemptions');
    await page
      .getByRole('grid', { name: 'Exemptions' })
      .getByRole('button', { name: CVE })
      .click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Why').fill('Checked with Alice.');
    await dialog.getByRole('button', { name: 'Approve' }).click();
    await expect(dialog).toBeHidden();

    await page.goto(STATUS_PAGE);
    await expect(cveRow(page)).toContainText('Exempt until');
  });

  test('the next scan without it resolves it', async ({ page, request }) => {
    const { findings } = await report(request, {
      target: REPO,
      status: 'succeeded',
      vulnerabilities: [],
    });
    expect(findings).toMatchObject({ resolved: 1 });

    await signInTo(page, 'Alice Owner', STATUS_PAGE);
    await expect(
      page.getByRole('heading', { name: 'CVEs', exact: true }),
    ).toBeVisible();
    await expect(cveRow(page)).toHaveCount(0);
  });

  test('a cloud resource fails a policy, and passes once it is fixed', async ({
    page,
    request,
  }) => {
    const scan = (result: object) =>
      report(request, {
        target: { externalId: 'arn:aws:rds:us-east-1:123456789012:db:orders' },
        status: 'succeeded',
        // An ID that the scanner has for EX_DB_02.
        policies: [{ id: 'fake-cloud/encryption-at-rest', ...result }],
      });
    const message = `Encryption is off (${number})`;
    await scan({ result: 'fail', message });

    const path = '/catalog/default/resource/orders-db/security';
    await signInTo(page, 'Ada Admin', path);
    await expect(page.getByText(message)).toBeVisible();

    await scan({ result: 'pass' });
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Open findings' }),
    ).toBeVisible();
    await expect(page.getByText(message)).toHaveCount(0);
  });

  test('search has the policies, but no findings and CVEs', async ({
    page,
    request,
  }) => {
    await signInTo(page, 'Bob Reader', '/security/policies');
    // The dev backend indexes policies every 10 seconds.
    const result = page.getByRole('link', {
      name: 'Databases are backed up (EX_DB_01)',
    });
    await expect(async () => {
      await page.goto('/search?query=EX_DB_01&types%5B0%5D=security-policy');
      await expect(result).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 45_000 });
    await result.click();
    await expect(
      page.getByRole('heading', { name: 'Databases are backed up' }),
    ).toBeVisible();

    // Not even for an admin. These are in the example data.
    for (const term of ['CVE-1900-0001', 'Automatic backups are off']) {
      const response = await request.get(`${BACKEND_URL}/api/search/query`, {
        params: { term },
        headers: {
          Authorization: 'Bearer mock-user-token:{"sub":"user:default/admin"}',
        },
      });
      expect(response.ok()).toBe(true);
      expect(await response.text()).not.toContain(term);
    }
  });
});
