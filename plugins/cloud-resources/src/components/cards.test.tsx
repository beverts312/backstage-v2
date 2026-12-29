import { Entity } from '@backstage/catalog-model';
import { convertLegacyRouteRef } from '@backstage/core-compat-api';
import { renderInTestApp } from '@backstage/frontend-test-utils';
import {
  EntityProvider,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { screen } from '@testing-library/react';
import { DetailsCard } from './DetailsCard';
import { OverviewCard } from './OverviewCard';
import { RelatedResourcesCard } from './RelatedResourcesCard';

const resource = (
  spec: Record<string, unknown>,
  extra: Partial<Entity> = {},
  kind = 'Resource',
): Entity =>
  ({
    apiVersion: 'backstage.io/v1alpha1',
    kind,
    metadata: { name: 'self' },
    spec: { owner: 'team-a', ...spec },
    ...extra,
  } as Entity);

function renderCard(element: JSX.Element, entity: Entity) {
  return renderInTestApp(
    <EntityProvider entity={entity}>{element}</EntityProvider>,
    {
      mountedRoutes: {
        '/catalog/:namespace/:kind/:name':
          convertLegacyRouteRef(entityRouteRef),
      },
      apis: [catalogApiMock({ entities: [] })],
    },
  );
}

describe('OverviewCard', () => {
  it('shows an AWS database with a console link', async () => {
    await renderCard(
      <OverviewCard />,
      resource({
        type: 'database',
        vendor: 'aws',
        account: 'aws-prod',
        region: 'us-east-1',
        environment: 'production',
        externalId: 'arn:aws:rds:us-east-1:123456789012:db:orders',
      }),
    );

    expect(screen.getByText('Overview')).toBeInTheDocument();
    expect(screen.getByText('RDS database')).toBeInTheDocument();
    expect(screen.getByText('AWS')).toBeInTheDocument();
    expect(screen.getByText('AWS account')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'aws-prod' })).toHaveAttribute(
      'href',
      '/catalog/default/resource/aws-prod',
    );
    expect(screen.getByText('us-east-1')).toBeInTheDocument();
    expect(screen.getByText('production')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open in AWS' })).toHaveAttribute(
      'href',
      expect.stringContaining('us-east-1.console.aws.amazon.com/go/view'),
    );
  });

  it('uses the vendor terminology for the account', async () => {
    await renderCard(
      <OverviewCard />,
      resource({
        type: 'bucket',
        vendor: 'google',
        account: 'my-project',
        externalId: 'assets',
      }),
    );
    expect(screen.getByText('Google project')).toBeInTheDocument();
    expect(screen.getByText('Cloud Storage bucket')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Open in Google Cloud' }),
    ).toHaveAttribute(
      'href',
      'https://console.cloud.google.com/storage/browser/assets',
    );
  });

  it('falls back to metadata.links when the vendor has no console link', async () => {
    await renderCard(
      <OverviewCard />,
      resource(
        { type: 'vm', vendor: 'hetzner', externalId: '42' },
        {
          metadata: {
            name: 'self',
            links: [{ url: 'https://console.hetzner.cloud/servers/42' }],
          },
        },
      ),
    );
    expect(screen.getByText('hetzner')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Open in hetzner' }),
    ).toHaveAttribute('href', 'https://console.hetzner.cloud/servers/42');
  });

  it('says which kind of cluster it is', async () => {
    await renderCard(
      <OverviewCard />,
      resource({
        type: 'cluster',
        vendor: 'aws',
        externalId: 'arn:aws:ecs:us-east-1:123456789012:cluster/shop',
      }),
    );
    expect(screen.getByText('ECS cluster')).toBeInTheDocument();
  });

  it('shows only what is set', async () => {
    await renderCard(<OverviewCard />, resource({ type: 'queue' }));
    expect(screen.getByText('queue')).toBeInTheDocument();
    expect(screen.queryByText('Vendor')).not.toBeInTheDocument();
    expect(screen.queryByText('Region')).not.toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it.each([
    ['an unknown type', resource({ type: 'website' })],
    ['another kind', resource({ type: 'database' }, {}, 'Component')],
  ])('renders nothing for %s', async (_, entity) => {
    await renderCard(<OverviewCard />, entity);
    expect(screen.queryByText('Overview')).not.toBeInTheDocument();
  });
});

describe('DetailsCard', () => {
  it('shows database fields', async () => {
    await renderCard(
      <DetailsCard />,
      resource({
        type: 'database',
        engine: 'postgres',
        engineVersion: '17',
        highAvailability: true,
        endpoint: 'orders.example.com:5432',
      }),
    );
    expect(screen.getByText('Details')).toBeInTheDocument();
    expect(screen.getByText('postgres')).toBeInTheDocument();
    expect(screen.getByText('17')).toBeInTheDocument();
    expect(screen.getByText('High availability')).toBeInTheDocument();
    expect(screen.getByText('Yes')).toBeInTheDocument();
    expect(screen.getByText('orders.example.com:5432')).toBeInTheDocument();
    expect(screen.queryByText('Tier')).not.toBeInTheDocument();
  });

  it('shows DNS record fields', async () => {
    await renderCard(
      <DetailsCard />,
      resource({
        type: 'dns-record',
        domain: 'example.com',
        recordType: 'TXT',
        values: ['a, b', 'c'],
        ttl: 300,
      }),
    );
    expect(screen.getByText('TXT')).toBeInTheDocument();
    expect(screen.getByText('TTL (seconds)')).toBeInTheDocument();
    expect(
      screen.getByText(
        (_, element) =>
          element?.children.length === 0 && element.textContent === 'a, b\nc',
      ),
    ).toBeInTheDocument();
  });

  it('shows certificate expiry and domains', async () => {
    await renderCard(
      <DetailsCard />,
      resource({
        type: 'certificate',
        domains: ['example.com', '*.example.com'],
        expiresAt: '2027-01-01',
        autoRenew: false,
      }),
    );
    expect(screen.getByText('example.com, *.example.com')).toBeInTheDocument();
    expect(screen.getByText('2027-01-01')).toBeInTheDocument();
    expect(screen.getByText('No')).toBeInTheDocument();
  });

  it.each([
    ['2020-01-01', 'Expired'],
    [new Date(Date.now() + 5 * 86_400_000).toISOString(), 'Expiring soon'],
  ])('flags a certificate expiring at %s', async (expiresAt, badge) => {
    await renderCard(
      <DetailsCard />,
      resource({ type: 'certificate', expiresAt }),
    );
    expect(screen.getByText(badge)).toBeInTheDocument();
  });

  it('does not flag a certificate that is valid for a while', async () => {
    const expiresAt = new Date(Date.now() + 90 * 86_400_000).toISOString();
    await renderCard(
      <DetailsCard />,
      resource({ type: 'certificate', expiresAt }),
    );
    expect(screen.getByText(expiresAt)).toBeInTheDocument();
    expect(screen.queryByText('Expired')).not.toBeInTheDocument();
    expect(screen.queryByText('Expiring soon')).not.toBeInTheDocument();
  });

  it('shows load balancer scheme and layer', async () => {
    await renderCard(
      <DetailsCard />,
      resource({ type: 'load-balancer', scheme: 'internal', layer: 'l7' }),
    );
    expect(screen.getByText('internal')).toBeInTheDocument();
    expect(screen.getByText('l7')).toBeInTheDocument();
  });

  it('lists firewall rules, one per line', async () => {
    await renderCard(
      <DetailsCard />,
      resource({
        type: 'firewall',
        rules: [
          {
            direction: 'ingress',
            action: 'allow',
            protocol: 'tcp',
            ports: '443',
            cidrBlocks: ['0.0.0.0/0'],
            description: 'HTTPS',
          },
          { direction: 'egress', protocol: 'all', cidrBlocks: ['10.0.0.0/16'] },
        ],
      }),
    );
    const value = screen.getByText('Rules').closest('dt')?.nextElementSibling;
    expect(value?.textContent).toBe(
      'allow ingress tcp port 443 from 0.0.0.0/0 (HTTPS)\negress all to 10.0.0.0/16',
    );
  });

  it('shows gateway and private endpoint fields', async () => {
    await renderCard(
      <DetailsCard />,
      resource({
        type: 'gateway',
        gatewayType: 'nat',
        publicIps: ['203.0.113.10', '203.0.113.11'],
      }),
    );
    expect(screen.getByText('nat')).toBeInTheDocument();
    expect(screen.getByText('203.0.113.10, 203.0.113.11')).toBeInTheDocument();
  });

  it('shows numeric fields, including zero', async () => {
    await renderCard(
      <DetailsCard />,
      resource({ type: 'container-service', image: 'web:1', desiredCount: 0 }),
    );
    expect(screen.getByText('Desired count')).toBeInTheDocument();
    expect(screen.getByText('0')).toBeInTheDocument();
  });

  it('describes rotation', async () => {
    await renderCard(
      <DetailsCard />,
      resource({
        type: 'secret',
        rotation: { enabled: true, interval: '30d' },
      }),
    );
    expect(screen.getByText('Enabled, every 30d')).toBeInTheDocument();
  });

  it('renders nothing when the type has no fields set', async () => {
    await renderCard(<DetailsCard />, resource({ type: 'topic' }));
    expect(screen.queryByText('Details')).not.toBeInTheDocument();
    await renderCard(<DetailsCard />, resource({ type: 'database' }));
    expect(screen.queryByText('Details')).not.toBeInTheDocument();
  });

  it('renders nothing for other resources', async () => {
    await renderCard(
      <DetailsCard />,
      resource({ type: 'website', engine: 'x' }),
    );
    expect(screen.queryByText('Details')).not.toBeInTheDocument();
  });
});

describe('RelatedResourcesCard', () => {
  it('groups relations', async () => {
    await renderCard(
      <RelatedResourcesCard />,
      resource(
        { type: 'database' },
        {
          relations: [
            { type: 'partOf', targetRef: 'resource:default/aws-prod' },
            { type: 'dependsOn', targetRef: 'resource:default/prod-vpc' },
            { type: 'dependsOn', targetRef: 'resource:default/main-key' },
            { type: 'dependencyOf', targetRef: 'component:default/orders' },
            { type: 'ownedBy', targetRef: 'group:default/team-a' },
          ],
        },
      ),
    );
    expect(screen.getByText('Lives in')).toBeInTheDocument();
    expect(screen.getByText('Depends on')).toBeInTheDocument();
    expect(screen.getByText('Used by')).toBeInTheDocument();
    expect(screen.queryByText('Contains')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'aws-prod' })).toHaveAttribute(
      'href',
      '/catalog/default/resource/aws-prod',
    );
    expect(screen.getByRole('link', { name: 'prod-vpc' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'main-key' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /orders/ })).toBeInTheDocument();
    expect(screen.queryByText(/team-a/)).not.toBeInTheDocument();
  });

  it('shows what an account contains', async () => {
    await renderCard(
      <RelatedResourcesCard />,
      resource(
        { type: 'account' },
        {
          relations: [{ type: 'hasPart', targetRef: 'resource:default/db' }],
        },
      ),
    );
    expect(screen.getByText('Contains')).toBeInTheDocument();
  });

  it('renders nothing without relations', async () => {
    await renderCard(<RelatedResourcesCard />, resource({ type: 'database' }));
    expect(screen.queryByText('Related resources')).not.toBeInTheDocument();
  });
});
