import { Entity } from '@backstage/catalog-model';
import { renderTestApp } from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import {
  catalogApiMock,
  createTestEntityPage,
} from '@backstage/plugin-catalog-react/testUtils';
import { screen, waitFor, within } from '@testing-library/react';
import { diagramContent, neighborhoodCard } from '../../extensions';

const resource = (name: string, spec: Record<string, unknown>): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name, namespace: 'default' },
  spec: spec as Entity['spec'],
});
const bucket = resource('bucket', { type: 'bucket', encryptionKey: 'key' });
const key = resource('key', { type: 'key' });

const show = (
  entity: Entity,
  options: { isOn?: boolean; withTab?: boolean; catalogApi?: any } = {},
) => {
  const { isOn = true, withTab = true, catalogApi } = options;
  return renderTestApp({
    extensions: [
      createTestEntityPage({ entity }),
      isOn ? neighborhoodCard.override({ disabled: false }) : neighborhoodCard,
      ...(withTab ? [diagramContent] : []),
    ],
    apis: [
      [
        catalogApiRef,
        catalogApi ?? catalogApiMock({ entities: [bucket, key] }),
      ],
    ],
    mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
  } as Parameters<typeof renderTestApp>[0]);
};

describe('NeighborhoodCard', () => {
  it('shows what is next to the entity, with a link to the diagram', async () => {
    show(bucket);
    const drawing = await screen.findByRole('group', {
      name: 'Neighborhood of bucket',
    });
    await waitFor(() =>
      expect(
        within(drawing)
          .queryAllByRole('link')
          .map(link => link.getAttribute('aria-label')?.split(',')[0]),
      ).toEqual(['bucket', 'key']),
    );
    expect(
      screen.getByRole('link', { name: 'Open full diagram' }),
    ).toHaveAttribute('href', expect.stringMatching(/\/diagram$/));
  });

  it('has no link when there is no diagram tab', async () => {
    show(bucket, { withTab: false });
    await screen.findByRole('group', { name: 'Neighborhood of bucket' });
    expect(screen.queryByText('Open full diagram')).not.toBeInTheDocument();
  });

  it('is not there for a resource on its own', async () => {
    show(key);
    // The test page has the tab too, which loads the same.
    await screen.findByRole('group', { name: 'Diagram of key' });
    await waitFor(() =>
      expect(screen.queryByText('Neighborhood')).not.toBeInTheDocument(),
    );
  });

  it('says when it fails to load', async () => {
    const catalogApi = catalogApiMock.mock({
      getEntitiesByRefs: jest.fn().mockRejectedValue(new Error('No catalog')),
    });
    show(bucket, { catalogApi });
    expect(
      await screen.findByText('Failed to load the neighborhood: No catalog'),
    ).toBeInTheDocument();
  });

  it('is off by default', async () => {
    const getEntitiesByRefs = jest.fn();
    show(bucket, {
      isOn: false,
      withTab: false,
      catalogApi: catalogApiMock.mock({ getEntitiesByRefs }),
    });
    await waitFor(() => expect(document.body).not.toBeEmptyDOMElement());
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(screen.queryByText('Neighborhood')).not.toBeInTheDocument();
    expect(getEntitiesByRefs).not.toHaveBeenCalled();
  });
});
