import { screen, waitFor } from '@testing-library/react';
import { renderInTestApp } from '@backstage/frontend-test-utils';
import {
  catalogApiRef,
  entityRouteRef,
  starredEntitiesApiRef,
  MockStarredEntitiesApi,
} from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { EntitiesPage } from './EntitiesPage';

const entity = (kind: string, name: string, type: string) => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name, namespace: 'default' },
  spec: { type },
});

const renderPage = (props: { kind: string; type?: string }) =>
  renderInTestApp(<EntitiesPage {...props} />, {
    apis: [
      [
        catalogApiRef,
        catalogApiMock({
          entities: [
            entity('Resource', 'photos', 'bucket'),
            entity('Resource', 'example-com', 'dns-zone'),
            entity('Location', 'shop', 'url'),
          ],
        }),
      ],
      [starredEntitiesApiRef, new MockStarredEntitiesApi()],
    ],
    mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
  });

describe('EntitiesPage', () => {
  it('lists the entities of a type', async () => {
    await renderPage({ kind: 'Resource', type: 'bucket' });
    await waitFor(() => expect(screen.getByText('photos')).toBeInTheDocument());
    expect(screen.queryByText('example-com')).toBeNull();
    expect(screen.queryByText('shop')).toBeNull();
  });

  it('lists every entity of a kind without a type', async () => {
    await renderPage({ kind: 'Location' });
    await waitFor(() => expect(screen.getByText('shop')).toBeInTheDocument());
    expect(screen.queryByText('photos')).toBeNull();
  });
});
