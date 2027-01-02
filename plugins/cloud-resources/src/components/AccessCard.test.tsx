import { Entity } from '@backstage/catalog-model';
import { convertLegacyRouteRef } from '@backstage/core-compat-api';
import { renderInTestApp } from '@backstage/frontend-test-utils';
import {
  EntityProvider,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { screen, waitFor, within } from '@testing-library/react';
import { AccessCard } from './AccessCard';

const resource = (
  name: string,
  spec: Record<string, unknown>,
  dependencyOf: string[] = [],
): Entity =>
  ({
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Resource',
    metadata: { name, namespace: 'default' },
    spec: { owner: 'team-a', vendor: 'aws', ...spec },
    relations: dependencyOf.map(other => ({
      type: 'dependencyOf',
      targetRef: `resource:default/${other}`,
    })),
  } as Entity);

const bucket = resource('assets', { type: 'bucket' }, ['reader', 'cdn']);
const reader = resource('reader', {
  type: 'identity',
  trustedBy: [
    { service: 'lambda.amazonaws.com' },
    { github: 'example/orders', branch: 'main' },
    { github: 'example/tools', anyBranch: true },
    { identity: 'deployer' },
    { identity: 'gone-role' },
  ],
  access: [
    { resource: 'assets', level: 'read' },
    { resource: 'gone', level: 'admin' },
  ],
});
const others = [
  resource('deployer', { type: 'identity' }),
  resource('cdn', { type: 'cdn', origins: ['assets'] }),
];

async function show(entity: Entity, fail = false) {
  const catalog = catalogApiMock({ entities: [bucket, reader, ...others] });
  const request = jest.spyOn(catalog, 'getEntitiesByRefs');
  if (fail) {
    request.mockRejectedValue(new Error('no answer'));
  }
  await renderInTestApp(
    <EntityProvider entity={entity}>
      <AccessCard />
    </EntityProvider>,
    {
      mountedRoutes: {
        '/catalog/:namespace/:kind/:name':
          convertLegacyRouteRef(entityRouteRef),
      },
      apis: [catalog],
    },
  );
  return request;
}
const entries = (name: string) =>
  within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map(item => item.textContent);

describe('AccessCard', () => {
  it('shows who may act as an identity and what it can access', async () => {
    await show(reader);
    await waitFor(() =>
      expect(entries('What it can access')).toEqual([
        'assets read',
        'gone admin, not in catalog',
      ]),
    );
    expect(entries('Who may act as it')).toEqual([
      'AWS service lambda.amazonaws.com',
      'GitHub Actions of example/orders branch main',
      'GitHub Actions of example/tools any branch, and pull requests',
      'deployer',
      'gone-role not in catalog',
    ]);
    expect(screen.getByRole('link', { name: 'assets' })).toHaveAttribute(
      'href',
      '/catalog/default/resource/assets',
    );
    expect(screen.queryByRole('link', { name: /gone/ })).toBeNull();
    expect(screen.getByText(/granted elsewhere isn't shown/)).toBeVisible();
  });

  it('shows which identities can access a resource', async () => {
    await show(bucket);
    expect(
      await screen.findByRole('list', {
        name: 'Identities that can access it',
      }),
    ).toBeVisible();
    // Not the CDN, which also uses it.
    expect(entries('Identities that can access it')).toEqual(['reader read']);
  });

  it('still shows what an identity says itself if the catalog fails', async () => {
    await show(reader, true);
    expect(entries('What it can access')).toEqual([
      'assets read',
      'gone admin',
    ]);
  });

  it('says that it does not know for a resource if the catalog fails', async () => {
    await show(bucket, true);
    expect(
      await screen.findByText('Failed to load access: no answer'),
    ).toBeVisible();
  });

  it.each([
    ['an identity without the fields', resource('old', { type: 'identity' })],
    ['a resource with other uses', resource('b', { type: 'bucket' }, ['cdn'])],
    ['another resource', resource('p', { type: 'printer' }, ['reader'])],
    [
      'an invalid identity',
      resource('bad', { type: 'identity', access: [{ resource: 'assets' }] }),
    ],
  ])('renders nothing for %s', async (_, entity) => {
    const request = await show(entity);
    await Promise.all(request.mock.results.map(({ value }) => value));
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });
});
