import { Entity } from '@backstage/catalog-model';
import { convertLegacyRouteRef } from '@backstage/core-compat-api';
import { renderInTestApp } from '@backstage/frontend-test-utils';
import {
  EntityProvider,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CLOUD_RESOURCE_TYPES } from '@beverts312/backstage-plugin-cloud-resources-common';
import { AccountPage } from './AccountPage';

const resource = (
  name: string,
  spec: Record<string, unknown>,
  relations: Entity['relations'] = [],
): Entity =>
  ({
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Resource',
    metadata: { name, namespace: 'default' },
    spec: { owner: 'team-a', ...spec },
    relations,
  } as Entity);

const parts = (...names: string[]): Entity['relations'] =>
  names.map(name => ({
    type: 'hasPart',
    targetRef: `resource:default/${name}`,
  }));

function renderPage(entity: Entity, others: Entity[] = []) {
  return renderInTestApp(
    <EntityProvider entity={entity}>
      <AccountPage />
    </EntityProvider>,
    {
      mountedRoutes: {
        '/catalog/:namespace/:kind/:name':
          convertLegacyRouteRef(entityRouteRef),
      },
      apis: [catalogApiMock({ entities: [entity, ...others] })],
    },
  );
}

const account = (relations: Entity['relations'] = []) =>
  resource('aws-prod', { type: 'account', vendor: 'aws' }, relations);

const db = resource('orders-db', {
  type: 'database',
  vendor: 'aws',
  region: 'us-east-1',
  environment: 'production',
});
const bucket = resource('assets', {
  type: 'bucket',
  vendor: 'google',
  region: 'europe-west1',
  environment: 'staging',
});
const queue = resource('jobs', {
  type: 'queue',
  vendor: 'aws',
  region: 'us-west-2',
  environment: 'production',
});

describe('AccountPage', () => {
  it('groups the account resources by type', async () => {
    await renderPage(account(parts('orders-db', 'assets', 'jobs')), [
      db,
      bucket,
      queue,
    ]);

    const database = await screen.findByRole('region', { name: 'database' });
    expect(within(database).getByText('database (1)')).toBeInTheDocument();
    expect(
      within(database).getByRole('link', { name: 'orders-db' }),
    ).toHaveAttribute('href', '/catalog/default/resource/orders-db');
    expect(within(database).getByText('AWS')).toBeInTheDocument();
    expect(within(database).getByText('us-east-1')).toBeInTheDocument();
    expect(within(database).getByText('production')).toBeInTheDocument();

    expect(screen.getByRole('region', { name: 'bucket' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'queue' })).toBeInTheDocument();
    expect(
      screen.queryByRole('region', { name: 'vm' }),
    ).not.toBeInTheDocument();
  });

  it.each([
    ['Vendor', 'Google Cloud', ['bucket']],
    ['Region', 'us-west-2', ['queue']],
    ['Environment', 'staging', ['bucket']],
  ])('filters by %s', async (label, option, expected) => {
    await renderPage(account(parts('orders-db', 'assets', 'jobs')), [
      db,
      bucket,
      queue,
    ]);
    await screen.findByRole('region', { name: 'database' });

    await userEvent.click(
      screen.getByRole('button', { name: new RegExp(label) }),
    );
    await userEvent.click(await screen.findByRole('option', { name: option }));

    const shown = screen
      .getAllByRole('region')
      .map(el => el.getAttribute('aria-label'))
      .filter(name => CLOUD_RESOURCE_TYPES.includes(name as never));
    expect(shown).toEqual(expected);
  });

  it('says when nothing matches the filters', async () => {
    await renderPage(account(parts('orders-db', 'assets')), [db, bucket]);
    await screen.findByRole('region', { name: 'database' });

    await userEvent.click(screen.getByRole('button', { name: /Vendor/ }));
    await userEvent.click(await screen.findByRole('option', { name: 'AWS' }));
    await userEvent.click(screen.getByRole('button', { name: /Environment/ }));
    await userEvent.click(
      await screen.findByRole('option', { name: 'staging' }),
    );

    expect(
      screen.getByText('No resources match the filters.'),
    ).toBeInTheDocument();
  });

  it('says when the account has no resources', async () => {
    await renderPage(account());
    expect(
      await screen.findByText('This account has no resources yet.'),
    ).toBeInTheDocument();
  });

  it('ignores parts that are not cloud resources', async () => {
    const other = resource('site', { type: 'website' });
    await renderPage(account(parts('site')), [other]);
    expect(
      await screen.findByText('This account has no resources yet.'),
    ).toBeInTheDocument();
  });

  it('flags expired and expiring certificates', async () => {
    const soon = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const later = new Date(Date.now() + 90 * 86_400_000).toISOString();
    const certs = [
      resource('old-cert', { type: 'certificate', expiresAt: '2020-01-01' }),
      resource('soon-cert', { type: 'certificate', expiresAt: soon }),
      resource('fine-cert', { type: 'certificate', expiresAt: later }),
    ];
    await renderPage(
      account(parts('old-cert', 'soon-cert', 'fine-cert')),
      certs,
    );

    const group = await screen.findByRole('region', { name: 'certificate' });
    const row = (name: string) =>
      screen.getByRole('link', { name }).closest('tr') as HTMLElement;
    expect(within(group).getByText('certificate (3)')).toBeInTheDocument();
    expect(within(row('old-cert')).getByText('Expired')).toBeInTheDocument();
    expect(
      within(row('soon-cert')).getByText('Expiring soon'),
    ).toBeInTheDocument();
    expect(within(row('fine-cert')).queryByText(/Expir/)).toBeNull();
  });

  it('renders nothing for entities that are not accounts', async () => {
    await renderPage(resource('orders-db', { type: 'database' }));
    expect(screen.queryByText('Resources')).not.toBeInTheDocument();
  });

  describe('hierarchy', () => {
    const depends = (name: string) => ({
      type: 'dependsOn',
      targetRef: `resource:default/${name}`,
    });
    const org = resource('org', { type: 'account' });
    const ou = resource('prod-ou', { type: 'account' }, [
      depends('org'),
      { type: 'dependencyOf', targetRef: 'resource:default/aws-prod' },
    ]);
    const prod = (extra: Entity['relations'] = []) =>
      resource('aws-prod', { type: 'account' }, [
        depends('prod-ou'),
        ...(extra ?? []),
      ]);

    it('shows breadcrumbs from the top account down', async () => {
      await renderPage(prod(), [org, ou]);

      const nav = await screen.findByRole('navigation', {
        name: 'Account hierarchy',
      });
      expect(
        within(nav)
          .getAllByRole('link')
          .map(link => link.textContent),
      ).toEqual(['org', 'prod-ou']);
      expect(within(nav).getByText('aws-prod')).toBeInTheDocument();
    });

    it('lists child accounts', async () => {
      const child = resource('team-sandbox', { type: 'account' });
      await renderPage(
        resource('aws-prod', { type: 'account' }, [
          {
            type: 'dependencyOf',
            targetRef: 'resource:default/team-sandbox',
          },
          {
            type: 'dependencyOf',
            targetRef: 'resource:default/orders-db',
          },
        ]),
        [child, db],
      );
      expect(await screen.findByText('Child accounts')).toBeInTheDocument();
      expect(
        screen.getByRole('link', { name: 'team-sandbox' }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('link', { name: 'orders-db' }),
      ).not.toBeInTheDocument();
    });

    it('stops at a cycle', async () => {
      const a = resource('a', { type: 'account' }, [depends('b')]);
      const b = resource('b', { type: 'account' }, [depends('a')]);
      await renderPage(a, [b]);

      const nav = await screen.findByRole('navigation', {
        name: 'Account hierarchy',
      });
      expect(within(nav).getAllByRole('link')).toHaveLength(1);
    });

    it('skips dependencies that are not accounts', async () => {
      const vpc = resource('prod-vpc', { type: 'network' });
      await renderPage(
        resource('aws-prod', { type: 'account' }, [
          depends('prod-vpc'),
          depends('org'),
        ]),
        [vpc, org],
      );
      const nav = await screen.findByRole('navigation', {
        name: 'Account hierarchy',
      });
      expect(
        within(nav)
          .getAllByRole('link')
          .map(link => link.textContent),
      ).toEqual(['org']);
    });

    it('is not shown for a standalone account', async () => {
      await renderPage(resource('aws-prod', { type: 'account' }));
      await screen.findByText('This account has no resources yet.');
      expect(
        screen.queryByRole('navigation', { name: 'Account hierarchy' }),
      ).not.toBeInTheDocument();
    });
  });
});
