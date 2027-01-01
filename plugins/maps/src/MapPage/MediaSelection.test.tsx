import { Entity } from '@backstage/catalog-model';
import { renderInTestApp } from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { mediaApiRef } from '@beverts312/backstage-plugin-media-react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MediaSelection } from './MediaSelection';

jest.mock('@backstage/plugin-auth-react', () => ({
  useCookieAuthRefresh: () => ({ status: 'success', data: { expiresAt: '' } }),
}));

const entityOf = (name: string, type: string, roles: string[]): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: { name, namespace: 'default', title: `The ${name}` },
  spec: {
    type,
    owner: 'group:default/studio',
    duration: type === 'video' ? 93 : undefined,
    metadata: { camera: { make: 'x' } },
    files: roles.map(role => ({
      ...{ role, store: 'nas', path: `${name}/${role}` },
      mimeType: role === 'thumbnail' ? 'image/jpeg' : `${type}/x`,
    })),
  } as Entity['spec'],
});
const locate = (name: string) => ({
  ...{ entityRef: `mediaasset:default/${name}`, title: `The ${name}` },
  ...{ latitude: 1, longitude: 2 },
});

function render(
  entities: Entity[],
  options: { hasMediaPlugin?: boolean; catalogApi?: object } = {},
) {
  const catalogApi = catalogApiMock({ entities });
  const getEntitiesByRefs = jest.spyOn(catalogApi, 'getEntitiesByRefs');
  const mediaApi = {
    getFileUrls: async ({ metadata }: Entity, count: number) =>
      Array.from({ length: count }, (_, i) => ({
        url: `http://media/${metadata.name}/${i}`,
      })),
  };
  renderInTestApp(
    <MediaSelection
      assets={entities.map(({ metadata }) => locate(metadata.name))}
      onClose={jest.fn()}
    />,
    {
      apis: [
        [catalogApiRef, options.catalogApi ?? catalogApi],
        ...(options.hasMediaPlugin === false ? [] : [[mediaApiRef, mediaApi]]),
      ] as any,
      mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
    },
  );
  return getEntitiesByRefs;
}

const assets = [
  entityOf('beach', 'image', ['original', 'thumbnail']),
  entityOf('pier', 'video', ['original']),
];

describe('MediaSelection', () => {
  it('has a card for each asset, with its thumbnail or an icon', async () => {
    render(assets);
    const [beach, pier] = await screen.findAllByRole('listitem');
    expect(
      within(beach).getByRole('link', { name: 'The beach' }),
    ).toHaveAttribute('href', '/catalog/default/mediaasset/beach');
    expect(beach).toHaveTextContent('The beachImage');
    await waitFor(() =>
      expect(beach.querySelector('img')).toHaveAttribute(
        'src',
        'http://media/beach/1',
      ),
    );
    expect(pier).toHaveTextContent('The pierVideo · 1:33');
    expect(pier.querySelector('img')).toBeNull();
    expect(pier.querySelector('svg')).toBeInTheDocument();
  });

  it('has icons without the media plugin', async () => {
    render(assets, { hasMediaPlugin: false });
    const [beach] = await screen.findAllByRole('listitem');
    expect(beach.querySelector('svg')).toBeInTheDocument();
    expect(beach.querySelector('img')).toBeNull();
  });

  it('loads only some of many, and more when asked', async () => {
    const getEntitiesByRefs = render(
      Array.from({ length: 12 }, (_, i) =>
        entityOf(`a${i}`, 'image', ['original', 'thumbnail']),
      ),
    );
    expect(await screen.findAllByRole('listitem')).toHaveLength(8);
    expect(getEntitiesByRefs.mock.calls[0][0].entityRefs).toHaveLength(8);
    await userEvent.click(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() =>
      expect(screen.getAllByRole('listitem')).toHaveLength(12),
    );
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('still links to the assets if the catalog fails', async () => {
    render(assets, {
      catalogApi: {
        getEntitiesByRefs: async () => {
          throw new Error('Oh no');
        },
      },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Oh no');
    expect(screen.getByRole('link', { name: 'The pier' })).toHaveAttribute(
      'href',
      '/catalog/default/mediaasset/pier',
    );
  });
});
