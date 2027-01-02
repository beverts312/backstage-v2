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
    // The neighborhood card has the type too, once it has loaded.
    await expect(
      page.getByRole('definition').filter({ hasText: 'RDS database' }),
    ).toBeVisible();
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
    await expect(
      page.getByRole('link', { name: 'prod-vpc', exact: true }),
    ).toBeVisible();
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

  test('the topology of a network shows what is in it and leads there', async ({
    page,
  }) => {
    await signInAs(page, 'Bob Reader', `${resourcePath('prod-vpc')}/topology`);

    const topology = page.getByRole('group', { name: 'Topology of prod-vpc' });
    await expect(
      topology.getByRole('link', {
        name: /^prod-private-a, .*10\.0\.1\.0\/24/,
      }),
    ).toBeVisible();
    await expect(
      topology.getByRole('link', { name: /^orders-db, RDS database/ }),
    ).toBeVisible();
    // The peered network, but nothing that has no part in this one.
    await expect(
      topology.getByRole('link', { name: /^staging-vpc,/ }),
    ).toBeVisible();
    await expect(
      topology.getByRole('link', { name: /^order-topic,/ }),
    ).toHaveCount(0);

    await topology.getByRole('link', { name: /^bastion,/ }).click();
    await expect(page).toHaveURL(/\/resource\/bastion$/);
  });

  test('the topology of an account has all of its resources', async ({
    page,
  }) => {
    await signInAs(page, 'Bob Reader', `${resourcePath('aws-prod')}/topology`);

    const topology = page.getByRole('group', { name: 'Topology of aws-prod' });
    // Not in a network, and from another vendor.
    await expect(
      topology.getByRole('link', { name: /^order-topic,/ }),
    ).toBeVisible();
    await expect(
      topology.getByRole('link', { name: /^assets-cdn,/ }),
    ).toBeVisible();

    await page.getByRole('button', { name: 'Show as list' }).click();
    const list = page.getByRole('list', { name: 'Topology of aws-prod' });
    await expect(list.getByText('Not in a network')).toBeVisible();
    await expect(list.getByText('Peers with staging-vpc')).toBeVisible();
  });

  test('the diagram of a system leads to the resources it uses', async ({
    page,
  }) => {
    await signInAs(
      page,
      'Bob Reader',
      '/catalog/default/system/payments/diagram',
    );

    const diagram = page.getByRole('group', { name: 'Diagram of Payments' });
    await expect(
      diagram.getByRole('link', { name: /^Payments API, Component/ }),
    ).toBeVisible();
    // What triggers it is a queue that a component uses.
    await expect(
      diagram.getByRole('link', { name: /^order-handler,/ }),
    ).toBeVisible();

    const password = diagram.getByRole('link', {
      name: /^orders-db-password,/,
    });
    await expect(password).toHaveCount(0);
    await page.getByText('Show security resources').click();
    await expect(password).toBeVisible();

    await diagram.getByRole('link', { name: /^orders-db,/ }).click();
    await expect(page).toHaveURL(/\/resource\/orders-db$/);
  });

  test('the topology of a network has its tiers and peers', async ({
    page,
  }) => {
    await signInAs(
      page,
      'Bob Reader',
      `${resourcePath('storefront-vpc')}/topology`,
    );

    const topology = page.getByRole('group', {
      name: 'Topology of storefront-vpc',
    });
    for (const name of [
      /^storefront-public-a,/,
      /^storefront-nat,/,
      /^storefront-alb,/,
      // On the cluster, which has the network.
      /^storefront-checkout,/,
      /^storefront-db,/,
      // Networks of two other accounts.
      /^prod-vpc,/,
      /^shared-vpc,/,
    ]) {
      await expect(topology.getByRole('link', { name })).toBeVisible();
    }
    // In a peered network, which is only shown itself.
    await expect(
      topology.getByRole('link', { name: /^ci-runner,/ }),
    ).toHaveCount(0);

    await topology
      .getByRole('link', { name: /^storefront-ecs, ECS cluster/ })
      .click();
    await expect(page).toHaveURL(/\/resource\/storefront-ecs$/);
    await expect(
      page.getByRole('definition').filter({ hasText: 'ECS cluster' }),
    ).toBeVisible();
  });

  test('the diagram of a system goes from DNS to data', async ({ page }) => {
    await signInAs(
      page,
      'Bob Reader',
      '/catalog/default/system/storefront/diagram',
    );

    const diagram = page.getByRole('group', { name: 'Diagram of Storefront' });
    for (const name of [
      /^storefront-alb,/,
      /^storefront-web,/,
      /^storefront-db,/,
      // In the production account.
      /^order-topic,/,
    ]) {
      await expect(diagram.getByRole('link', { name })).toBeVisible();
    }

    // The CDN is a step further, and its bucket and DNS record another.
    const bucket = diagram.getByRole('link', { name: /^storefront-media,/ });
    await expect(bucket).toHaveCount(0);
    await page.getByRole('button', { name: /Steps away/ }).click();
    await page.getByRole('option', { name: '5' }).click();
    await expect(
      diagram.getByRole('link', { name: /^shop-example-com-cname,/ }),
    ).toBeVisible();

    await bucket.click();
    await expect(page).toHaveURL(/\/resource\/storefront-media$/);
  });

  test('the neighborhood card leads to the full diagram', async ({ page }) => {
    await signInAs(page, 'Bob Reader', resourcePath('order-handler'));

    // On in the dev app's config, as it is off by default.
    const card = page.getByRole('group', {
      name: 'Neighborhood of order-handler',
    });
    await expect(
      card.getByRole('link', { name: /^order-events,/ }),
    ).toBeVisible();
    // Two steps away.
    await expect(
      card.getByRole('link', { name: /^order-events-dlq,/ }),
    ).toHaveCount(0);

    await page.getByRole('link', { name: 'Open full diagram' }).click();
    await expect(page).toHaveURL(/\/resource\/order-handler\/diagram$/);
    await expect(
      page.getByRole('group', { name: 'Diagram of order-handler' }),
    ).toBeVisible();
  });

  test('from a function to its identity, and to what that can access', async ({
    page,
  }) => {
    await signInAs(
      page,
      'Bob Reader',
      `${resourcePath('order-handler')}/diagram`,
    );
    const diagram = page.getByRole('group', {
      name: 'Diagram of order-handler',
    });
    const role = diagram.getByRole('link', { name: /^order-handler-role,/ });
    await expect(diagram).toHaveAttribute('aria-busy', 'false');
    await expect(role).toHaveCount(0);
    await page.getByText('Show security resources').click();
    // By keyboard.
    await role.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/resource\/order-handler-role$/);

    await expect(
      page.getByRole('list', { name: 'Who may act as it' }),
    ).toContainText(/AWS service lambda\.amazonaws\.com.*order-deployer/);
    const access = page.getByRole('list', { name: 'What it can access' });
    await expect(
      access.getByRole('listitem').filter({ hasText: 'orders-db-password' }),
    ).toContainText('read');

    await access.getByRole('link', { name: 'prod-assets' }).focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/resource\/prod-assets$/);
    const identities = page.getByRole('list', {
      name: 'Identities that can access it',
    });
    await expect(
      identities.getByRole('listitem').filter({ hasText: 'order-deployer' }),
    ).toContainText('write');
    await expect(
      identities
        .getByRole('listitem')
        .filter({ hasText: 'order-handler-role' }),
    ).toContainText('read');
  });

  test('an identity at phone width', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await signInAs(page, 'Bob Reader', resourcePath('order-deployer'));

    await expect(
      page.getByText('GitHub Actions of example/orders'),
    ).toBeVisible();
    const access = page.getByRole('list', { name: 'What it can access' });
    await expect(access.getByText('write')).toBeVisible();
    const box = await access.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(375);

    await page.goto(`${resourcePath('order-deployer')}/diagram`);
    const diagram = page.getByRole('group', {
      name: 'Diagram of order-deployer',
    });
    await expect(diagram.getByText('write', { exact: true })).toBeVisible();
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

    const resource = (name: string) =>
      page.getByRole('link', { name, exact: true });
    const search = page.getByRole('textbox', { name: 'Search' });
    // How many resources match the search and filters. Not in the title while
    // that is loading. Examples get added, so only compare it.
    const total = async () =>
      Number(
        (
          await page.getByText(/^All Resources \(\d+\)$/).textContent()
        )?.replace(/\D/g, ''),
      );

    // One of Cloudflare's and one of AWS's. Searching keeps both on the first
    // page, however many resources there are.
    await search.fill('cdn');
    await expect(resource('assets-cdn')).toBeVisible();
    await expect(resource('storefront-cdn')).toBeVisible();
    const totalBefore = await total();

    await page.getByRole('textbox', { name: 'Vendor' }).click();
    await expect(page.getByRole('option', { name: 'aws' })).toBeVisible();
    await expect(page.getByRole('option', { name: 'google' })).toBeVisible();
    await page.getByRole('option', { name: 'cloudflare' }).click();

    // Only Cloudflare's is left.
    await expect.poll(total).toBeLessThan(totalBefore);
    await expect(resource('storefront-cdn')).toHaveCount(0);
    await expect(resource('assets-cdn')).toBeVisible();

    // Another of Cloudflare's, which the first search left out.
    await search.fill('edge-router');
    await expect(resource('edge-router')).toBeVisible();
  });
});
