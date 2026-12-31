import { renderTestApp } from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import {
  catalogApiMock,
  createTestEntityPage,
} from '@backstage/plugin-catalog-react/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { screen, waitFor } from '@testing-library/react';
import { house, layoutsOf } from '../../__testUtils__/house';
import { placesApiRef } from '@beverts312/backstage-plugin-places-react';
import { planContent, planExtensionsApi } from '../../plugin';

// In a file of its own, as answers about permissions are cached between tests.
it('offers neither the import nor the editor to those who may not', async () => {
  const entities = house();
  const authorize = jest.fn(async () => ({ result: AuthorizeResult.DENY }));
  renderTestApp({
    extensions: [
      createTestEntityPage({ entity: entities[0] }),
      planContent,
      planExtensionsApi,
    ],
    apis: [
      [catalogApiRef, catalogApiMock({ entities })],
      [placesApiRef, layoutsOf()],
      [permissionApiRef, { authorize }],
    ],
    mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
  } as Parameters<typeof renderTestApp>[0]);
  await screen.findByRole('group', { name: 'My house, Ground floor' });
  await waitFor(() =>
    expect(authorize).toHaveBeenCalledWith({
      permission: expect.objectContaining({ name: 'places.layout.write' }),
    }),
  );
  expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
});
