import { expect, Page, test } from '@playwright/test';

/**
 * The cloud resources plugin against its dev app and packages/dev-backend,
 * which has the example resources of examples/cloud-resources.yaml: an AWS
 * organization with an OU and two accounts, a Google project, and Cloudflare
 * and GitHub accounts, with resources of every type in them.
 */

/** Signs in through the dev app's user picker, in this page's own tab. */
async function signInAs(page: Page, name: string, path: string) {
  await page.goto(path);
  await page.getByRole('button', { name: `Sign in as ${name}` }).click();
}

const resourcePath = (name: string) => `/catalog/default/resource/${name}`;

test.describe('cloud resources', () => {
  test('the resource page shows what it is, where it lives and what it uses', async ({
    page,
  }) => {
    await signInAs(page, 'Bob Reader', resourcePath('orders-db'));

    // Overview: the AWS name for the type, the account term, the region and a
    // console link built from the ARN.
    await expect(page.getByText('RDS database')).toBeVisible();
    await expect(page.getByText('AWS account')).toBeVisible();
    await expect(page.getByText('us-east-1').first()).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Open in AWS' }),
    ).toHaveAttribute(
      'href',
      /us-east-1\.console\.aws\.amazon\.com\/go\/view\?arn=/,
    );

    // Details: the fields of the type.
    await expect(page.getByText('postgres')).toBeVisible();
    await expect(page.getByText('High availability')).toBeVisible();

    // Related resources: the account, and what it depends on.
    await expect(page.getByText('Lives in')).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'aws-prod' }).first(),
    ).toBeVisible();
    await expect(page.getByText('Depends on')).toBeVisible();
    await expect(page.getByRole('link', { name: 'prod-vpc' })).toBeVisible();
  });

  test('other vendors use their own terms and links', async ({ page }) => {
    await signInAs(page, 'Bob Reader', resourcePath('analytics-exports'));

    await expect(page.getByText('Cloud Storage bucket')).toBeVisible();
    await expect(page.getByText('Google project')).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'Open in Google Cloud' }),
    ).toHaveAttribute(
      'href',
      'https://console.cloud.google.com/storage/browser/analytics-exports-4821',
    );
  });

  test('the account page groups its resources and flags expired certificates', async ({
    page,
  }) => {
    await signInAs(page, 'Bob Reader', `${resourcePath('aws-prod')}/resources`);

    const database = page.getByRole('region', { name: 'database' });
    await expect(database.getByText('database (1)')).toBeVisible();
    await expect(
      database.getByRole('link', { name: 'orders-db' }),
    ).toBeVisible();
    await expect(page.getByRole('region', { name: 'bucket' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'queue' })).toBeVisible();

    // Another account's resources are not here.
    await expect(
      page.getByRole('link', { name: 'analytics-exports' }),
    ).toHaveCount(0);

    // One certificate has expired, the other has years left.
    const certificates = page.getByRole('region', { name: 'certificate' });
    await expect(
      certificates.getByRole('row', { name: /legacy-cert/ }),
    ).toContainText('Expired');
    await expect(
      certificates.getByRole('row', { name: /example-com-cert/ }),
    ).not.toContainText('Expir');

    // The hierarchy: org → OU → this account.
    const hierarchy = page.getByRole('navigation', {
      name: 'Account hierarchy',
    });
    await expect(
      hierarchy.getByRole('link', { name: 'aws-org' }),
    ).toBeVisible();
    await expect(
      hierarchy.getByRole('link', { name: 'aws-workloads-ou' }),
    ).toBeVisible();
  });

  test('an account lists its child accounts', async ({ page }) => {
    await signInAs(
      page,
      'Bob Reader',
      `${resourcePath('aws-workloads-ou')}/resources`,
    );

    await expect(page.getByText('Child accounts')).toBeVisible();
    await expect(page.getByRole('link', { name: 'aws-prod' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'aws-staging' })).toBeVisible();
  });

  test('the catalog can be filtered by vendor', async ({ page }) => {
    await signInAs(page, 'Bob Reader', '/catalog?filters[kind]=resource');

    // All the resources, whatever the vendor.
    await expect(
      page.getByRole('link', { name: 'analytics-exports', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('All Resources (33)')).toBeVisible();

    await page.getByRole('textbox', { name: 'Vendor' }).click();
    await expect(page.getByRole('option', { name: 'aws' })).toBeVisible();
    await expect(page.getByRole('option', { name: 'google' })).toBeVisible();
    await page.getByRole('option', { name: 'cloudflare' }).click();

    // Only Cloudflare's: the account, the zone, the CDN and the worker.
    await expect(page.getByText('Resources (4)')).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'edge-router', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'assets-cdn', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: 'analytics-exports', exact: true }),
    ).toHaveCount(0);
  });
});
