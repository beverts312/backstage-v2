import { Entity } from '@backstage/catalog-model';
import { convertLegacyRouteRef } from '@backstage/core-compat-api';
import { renderInTestApp } from '@backstage/frontend-test-utils';
import {
  EntityProvider,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TopologyPage } from './TopologyPage';

const resource = (
  name: string,
  spec: Record<string, unknown>,
  usedBy: string[] = [],
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name, namespace: 'default' },
  spec: { vendor: 'aws', ...spec } as Entity['spec'],
  relations: usedBy.map(user => ({
    type: 'dependencyOf',
    targetRef: `resource:default/${user}`,
  })),
});

const net = resource('net', { type: 'network' }, ['db', 'fn']);
const db = resource('db', { type: 'database', network: 'net', region: 'east' });
const fn = resource('fn', { type: 'function', network: 'net', region: 'west' });

const show = (api = catalogApiMock({ entities: [net, db, fn] })) =>
  renderInTestApp(
    <EntityProvider entity={net}>
      <TopologyPage />
    </EntityProvider>,
    {
      mountedRoutes: {
        '/catalog/:namespace/:kind/:name':
          convertLegacyRouteRef(entityRouteRef),
      },
      apis: [api],
    },
  );

describe('TopologyPage', () => {
  it('draws the network, and filters what is in it', async () => {
    await show();
    const drawing = await screen.findByRole('group', {
      name: 'Topology of net',
    });
    const names = () =>
      within(drawing)
        .queryAllByRole('link')
        .map(link => link.getAttribute('aria-label')?.split(',')[0]);
    await waitFor(() => expect(names()).toEqual(['net', 'db', 'fn']));

    await userEvent.click(screen.getByRole('button', { name: /Region/ }));
    await userEvent.click(await screen.findByRole('option', { name: 'west' }));
    await waitFor(() => expect(names()).toEqual(['net', 'fn']));
  });

  it('says when the catalog fails', async () => {
    const api = catalogApiMock({ entities: [net] });
    jest
      .spyOn(api, 'getEntitiesByRefs')
      .mockRejectedValue(new Error('no catalog'));
    await show(api);
    expect(await screen.findByText(/no catalog/)).toBeInTheDocument();
  });
});
