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
import { SystemPage } from './SystemPage';

const entity = (
  kind: string,
  name: string,
  spec: Record<string, unknown> = {},
  relations: [string, string][] = [],
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind,
  metadata: { name, namespace: 'default' },
  spec: spec as Entity['spec'],
  relations: relations.map(([type, targetRef]) => ({ type, targetRef })),
});

const shop = entity('System', 'shop', {}, [
  ['hasPart', 'component:default/web'],
]);
const web = entity('Component', 'web', { type: 'service' }, [
  ['dependsOn', 'resource:default/bucket'],
]);
const bucket = entity('Resource', 'bucket', {
  type: 'bucket',
  encryptionKey: 'key',
});
const key = entity('Resource', 'key', { type: 'key' });

const show = (root: Entity, entities: Entity[]) =>
  renderInTestApp(
    <EntityProvider entity={root}>
      <SystemPage />
    </EntityProvider>,
    {
      mountedRoutes: {
        '/catalog/:namespace/:kind/:name':
          convertLegacyRouteRef(entityRouteRef),
      },
      apis: [catalogApiMock({ entities })],
    },
  );
const names = (drawing: HTMLElement) =>
  within(drawing)
    .queryAllByRole('link')
    .map(link => link.getAttribute('aria-label')?.split(',')[0]);

describe('SystemPage', () => {
  it('shows what a system uses through its components, and security on request', async () => {
    await show(shop, [shop, web, bucket, key]);
    const drawing = await screen.findByRole('group', {
      name: 'Diagram of shop',
    });
    await waitFor(() =>
      expect(names(drawing)).toEqual(['shop', 'web', 'bucket']),
    );
    const security = screen.getByRole('switch', {
      name: 'Show security resources',
    });
    expect(security).not.toBeChecked();
    await userEvent.click(security);
    await waitFor(() =>
      expect(names(drawing)).toEqual(['shop', 'web', 'bucket', 'key']),
    );
  });

  it('goes as far as asked', async () => {
    await show(shop, [shop, web, bucket, key]);
    await screen.findByRole('group', { name: 'Diagram of shop' });
    await userEvent.click(screen.getByRole('button', { name: /Steps away/ }));
    await userEvent.click(await screen.findByRole('option', { name: '1' }));
    expect(
      await screen.findByText('No cloud resources within 1 step.'),
    ).toBeInTheDocument();
  });

  it('shows security from the start for a key', async () => {
    await show(key, [key]);
    const drawing = await screen.findByRole('group', {
      name: 'Diagram of key',
    });
    await waitFor(() => expect(names(drawing)).toEqual(['key']));
  });
});
