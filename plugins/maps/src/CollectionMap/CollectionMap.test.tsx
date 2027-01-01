import { Entity } from '@backstage/catalog-model';
import { renderTestApp, TestApiPair } from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import {
  catalogApiMock,
  createTestEntityPage,
} from '@backstage/plugin-catalog-react/testUtils';
import { LocatedMedia } from '@beverts312/backstage-plugin-maps-common';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mapsApiRef } from '../api';
import { collectionContent } from '../plugin';

jest.mock('@backstage/plugin-auth-react', () => ({
  useCookieAuthRefresh: () => ({ status: 'success', data: { expiresAt: '' } }),
}));

const entityOf = (kind: string, name: string, spec: object): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind,
  metadata: { name, namespace: 'default', title: `The ${name}` },
  spec: { owner: 'group:default/studio', ...spec } as Entity['spec'],
});
const summer = entityOf('MediaCollection', 'summer', {});
const SUMMER = 'mediacollection:default/summer';
const assets = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    entityOf('MediaAsset', `a${i}`, { type: 'image', relatedTo: [SUMMER] }),
  );
const at = (name: string, latitude: number): LocatedMedia => ({
  entityRef: `mediaasset:default/${name}`,
  title: `The ${name}`,
  latitude,
  longitude: 2,
});
const media = [at('beach', 1), at('cabin', 1), at('pier', 5)];

const getMedia = jest.fn();
const getFrameUrl = jest.fn(async () => 'about:blank');

function render(options: { maps?: object; entity?: Entity; path?: string }) {
  const {
    maps = { media: { enabled: true }, javascript: { mapId: 'map-id' } },
    entity = summer,
    path = '/map',
  } = options;
  renderTestApp({
    extensions: [createTestEntityPage({ entity }), collectionContent],
    config: { maps } as any,
    initialRouteEntries: [path],
    mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
    apis: [
      [mapsApiRef, { getMedia, getFrameUrl }],
      [
        catalogApiRef,
        catalogApiMock({
          entities: [
            ...assets(4),
            ...['beach', 'cabin'].map(name =>
              entityOf('MediaAsset', name, { type: 'image', files: [] }),
            ),
            entityOf('MediaAsset', 'other', { type: 'image' }),
          ],
        }),
      ],
    ] as TestApiPair<unknown>[] as any,
  });
}
const linksIn = (element: HTMLElement) =>
  within(element)
    .getAllByRole('link')
    .map(link => link.textContent);
const findList = () =>
  screen.findByRole('list', { name: 'Assets with a location' });

describe('map of a collection', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getMedia.mockResolvedValue(media);
  });

  it('lists its located assets, and says how many there are', async () => {
    render({});
    const list = await findList();
    expect(getMedia).toHaveBeenCalledWith(SUMMER);
    expect(linksIn(list)).toEqual(['The beach', 'The cabin', 'The pier']);
    expect(
      within(list).getByRole('link', { name: 'The pier' }),
    ).toHaveAttribute('href', '/catalog/default/mediaasset/pier');
    expect(
      screen.getByText('3 of 4 assets have a location'),
    ).toBeInTheDocument();
  });

  it('lists the assets of a marker, and goes to one from the list', async () => {
    render({});
    await findList();
    const frame = (await screen.findByTitle('Map')) as HTMLIFrameElement;
    const post = jest.spyOn(frame.contentWindow!, 'postMessage');
    const send = (data: object) =>
      act(async () => {
        window.dispatchEvent(
          new MessageEvent('message', { data, source: frame.contentWindow }),
        );
      });
    await send({ type: 'listening' });
    const last = () => post.mock.calls.at(-1)![0] as any;
    const ids = last().media.map(({ id }: { id: string }) => id);
    expect(ids).toHaveLength(2);

    await send({ type: 'selectMedia', ids: [ids[0]] });
    const region = screen.getByRole('region', { name: 'Chosen on the map' });
    expect(region).toHaveFocus();
    expect(
      (await within(region).findAllByRole('link')).map(link =>
        link.getAttribute('aria-label'),
      ),
    ).toEqual(['The beach', 'The cabin']);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('region', { name: /Chosen/ })).toBeNull();

    // Also the second time, after closing it.
    const show = screen.getByRole('button', {
      name: 'Show The pier on the map',
    });
    for (const _ of ['first', 'second']) {
      show.focus();
      await userEvent.keyboard('{Enter}');
      expect(last()).toMatchObject({ selectedMedia: [ids[1]], zoomTo: 1 });
      screen.getByRole('button', { name: 'Close' }).focus();
      await userEvent.keyboard('{Enter}');
      await waitFor(() => expect(show).toHaveFocus());
      // So that the next one is a change, which moves the map.
      expect(last().zoomTo).toBeUndefined();
    }

    await send({ type: 'failed' });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load');
    expect(screen.queryByTitle('Map')).toBeNull();
    expect(linksIn(await findList())).toHaveLength(3);
    expect(screen.queryByRole('button', { name: /^Show/ })).toBeNull();
  });

  it('loads no map without located assets', async () => {
    getMedia.mockResolvedValue([]);
    render({});
    expect(
      await screen.findByText('0 of 4 assets have a location'),
    ).toBeInTheDocument();
    expect(screen.queryByTitle('Map')).toBeNull();
    expect(getFrameUrl).not.toHaveBeenCalled();
  });

  it('has only the list until the map is set up', async () => {
    render({ maps: { media: { enabled: true } } });
    expect(linksIn(await findList())).toHaveLength(3);
    expect(screen.getByText("The map isn't set up")).toBeInTheDocument();
    expect(getFrameUrl).not.toHaveBeenCalled();
  });

  it('shows some of many, and more when asked', async () => {
    getMedia.mockResolvedValue(
      Array.from({ length: 60 }, (_, i) => at(`a${i}`, i)),
    );
    render({});
    const list = await findList();
    expect(within(list).getAllByRole('listitem')).toHaveLength(50);
    await userEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(60);
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('says what went wrong', async () => {
    getMedia.mockRejectedValue(new Error('Oh no'));
    render({});
    expect(await screen.findByRole('alert')).toHaveTextContent('Oh no');
  });

  it.each([
    ['by default', summer, {}],
    ['if that is off', summer, { media: { enabled: false } }],
    ['for an asset', assets(1)[0], { media: { enabled: true } }],
  ])('has no tab %s', async (_, entity, maps) => {
    render({ entity, maps });
    await new Promise(done => setTimeout(done, 100));
    expect(screen.queryByText(/have a location/)).toBeNull();
    expect(getMedia).not.toHaveBeenCalled();
  });
});
