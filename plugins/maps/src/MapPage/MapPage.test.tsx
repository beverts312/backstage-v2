import { renderInTestApp } from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { Location } from '@beverts312/backstage-plugin-maps-common';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mapsApiRef } from '../api';
import { MapPage } from './MapPage';

jest.mock('@backstage/plugin-auth-react', () => ({
  useCookieAuthRefresh: () => ({ status: 'success', data: { expiresAt: '' } }),
}));

const denver = { latitude: 39.7, longitude: -105, precision: 'city' } as const;
const person = (name: string, rest: Partial<Location>): Location => ({
  entityRef: `user:people/${name.toLowerCase()}`,
  type: 'person',
  title: name,
  address: 'Denver, CO',
  ...rest,
});
const locations: Location[] = [
  {
    entityRef: 'place:default/house',
    type: 'building',
    title: 'House',
    address: '1 Main St, Denver',
    position: { ...denver, precision: 'address' },
  },
  person('Jane', { position: denver }),
  person('John', { position: denver }),
  person('Nobody', { address: 'Atlantis' }),
];

const media = [
  ['beach', 1],
  ['cabin', 1],
  ['pier', 5],
].map(([name, latitude]) => ({
  entityRef: `mediaasset:default/${name}`,
  title: `The ${name}`,
  latitude: latitude as number,
  longitude: 2,
}));
const WITH_MEDIA = {
  javascript: { mapId: 'map-id' },
  media: { enabled: true },
};
const getLocations = jest.fn();
const getMedia = jest.fn();
const getFrameUrl = jest.fn();
beforeEach(() => {
  getLocations.mockReset().mockResolvedValue(locations);
  getMedia.mockReset().mockResolvedValue(media);
  getFrameUrl.mockReset().mockResolvedValue('about:blank');
});

async function render(
  options: { path?: string; maps?: object; waitFor?: string | null } = {},
) {
  const maps = options.maps ?? { javascript: { mapId: 'map-id' } };
  renderInTestApp(<MapPage />, {
    apis: [
      [mapsApiRef, { getLocations, getMedia, getFrameUrl }],
      [catalogApiRef, catalogApiMock({ entities: [] })],
    ],
    config: { maps } as any,
    mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef as any },
    initialRouteEntries: [options.path ?? '/?list=shown'],
  });
  if (options.waitFor !== null) {
    await screen.findByRole('list', {
      name: options.waitFor ?? 'Places and people',
    });
  }
}

const titles = () =>
  within(screen.getByRole('list', { name: 'Places and people' }))
    .getAllByRole('link')
    .map(link => link.textContent);

async function getFrame() {
  const frame = (await screen.findByTitle('Map')) as HTMLIFrameElement;
  const post = jest.spyOn(frame.contentWindow!, 'postMessage');
  const send = (data: object, source: Window | null = frame.contentWindow) =>
    act(async () => {
      window.dispatchEvent(new MessageEvent('message', { data, source }));
    });
  return { frame, post, send };
}

describe('MapPage', () => {
  it('lists everything with how exactly it was found, and links to it', async () => {
    await render();
    expect(titles()).toEqual(['House', 'Jane', 'John', 'Nobody']);
    expect(screen.getByRole('link', { name: 'Jane' })).toHaveAttribute(
      'href',
      '/catalog/people/user/jane',
    );
    expect(screen.getByText('Building · Found: address')).toBeInTheDocument();
    expect(screen.getAllByText('Person · Found: city')).toHaveLength(2);
    expect(screen.getByText('Person · Not found')).toBeInTheDocument();
    expect(screen.getByText('3 of 4 found')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps the filters in the URL', async () => {
    await render({ path: '/?list=shown&type=person&precision=none' });
    expect(titles()).toEqual(['Nobody']);
    await userEvent.click(screen.getByRole('radio', { name: 'Any' }));
    expect(titles()).toEqual(['Jane', 'John', 'Nobody']);
  });

  it('tells failed lookups from addresses that are not found', async () => {
    getLocations.mockResolvedValue([
      ...locations,
      person('Unasked', { lookupFailed: true }),
    ]);
    await render({ maps: WITH_MEDIA });
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not look up 1 of 5 addresses',
    );
    expect(screen.getByText('Person · Not found')).toBeInTheDocument();
    expect(screen.getByText("Person · Couldn't look up")).toBeInTheDocument();

    await userEvent.click(screen.getByRole('radio', { name: 'Not found' }));
    expect(titles()).toEqual(['Nobody']);
    await userEvent.click(
      screen.getByRole('radio', { name: "Couldn't look up" }),
    );
    expect(titles()).toEqual(['Unasked']);

    // Media isn't looked up.
    await userEvent.click(screen.getByRole('radio', { name: 'Media' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('has the list collapsed at first, but still what is at a marker', async () => {
    await render({ path: '/', waitFor: null });
    const toggle = await screen.findByRole('button', { name: 'List' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('3 of 4 found')).toBeInTheDocument();
    expect(screen.queryByRole('list')).toBeNull();

    const { post, send } = await getFrame();
    await send({ type: 'listening' });
    const { id } = post.mock.calls.at(-1)![0].markers[1];
    await send({ type: 'select', id });
    expect(
      within(
        screen.getByRole('region', { name: 'Chosen on the map' }),
      ).getAllByRole('link'),
    ).toHaveLength(2);

    await userEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(screen.getByRole('button', { name: 'List' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    expect(titles()).toHaveLength(4);
    await userEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(
      screen.queryByRole('list', { name: 'Places and people' }),
    ).toBeNull();
  });

  it('gives the frame positions, but neither names nor access to the app', async () => {
    await render();
    const { frame, post, send } = await getFrame();
    expect(frame.getAttribute('sandbox')).not.toContain('allow-same-origin');

    await send({ type: 'listening' });
    const [message] = post.mock.calls.at(-1)!;
    expect(message.markers).toEqual([
      expect.objectContaining({ label: '1 Main St, Denver', count: 1 }),
      expect.objectContaining({ label: 'In Denver, CO (2)', count: 2 }),
    ]);
    expect(JSON.stringify(message)).not.toMatch(/Jane|House|people/);
  });

  it('lists what is at a marker, and goes back to where it was opened', async () => {
    await render();
    const { post, send } = await getFrame();
    await send({ type: 'listening' });
    const { id } = post.mock.calls.at(-1)![0].markers[1];

    // Only the frame may choose, and only what it was given.
    await send({ type: 'select', id }, window);
    await send({ type: 'select', id: 'other' });
    expect(
      screen.queryByRole('region', { name: 'Chosen on the map' }),
    ).toBeNull();

    await send({ type: 'select', id });
    const region = screen.getByRole('region', { name: 'Chosen on the map' });
    expect(region).toHaveFocus();
    expect(
      within(region)
        .getAllByRole('link')
        .map(link => link.textContent),
    ).toEqual(['Jane', 'John']);

    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    const show = screen.getByRole('button', { name: 'Show House on the map' });
    show.focus();
    await userEvent.keyboard('{Enter}');
    expect(post.mock.calls.at(-1)![0]).toMatchObject({ zoomTo: 1 });
    screen.getByRole('button', { name: 'Close' }).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(show).toHaveFocus());
  });

  it('still has the list if Google fails', async () => {
    await render();
    const { send } = await getFrame();
    await send({ type: 'failed' });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load');
    expect(screen.queryByTitle('Map')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Show/ })).toBeNull();
    expect(titles()).toHaveLength(4);
    expect(screen.getByText('Google Maps')).toBeInTheDocument();
  });

  it('has no frame until it is set up', async () => {
    await render({ maps: {}, path: '/' });
    expect(screen.getByText("The map isn't set up")).toBeInTheDocument();
    expect(screen.queryByTitle('Map')).toBeNull();
    expect(titles()).toHaveLength(4);
    expect(screen.queryByRole('button', { name: 'List' })).toBeNull();
  });

  describe('media', () => {
    const MEDIA = 'Media assets';
    const choose = (name: string) =>
      userEvent.click(screen.getByRole('radio', { name }));
    const mediaTitles = () =>
      within(screen.getByRole('list', { name: MEDIA }))
        .getAllByRole('link')
        .map(link => link.textContent);

    it('is only loaded once it is chosen, on the same map', async () => {
      await render({ maps: WITH_MEDIA });
      expect(
        screen.getByRole('radio', { name: 'Places and people' }),
      ).toBeChecked();
      expect(titles()).toHaveLength(4);
      expect(getMedia).not.toHaveBeenCalled();
      const { frame, post, send } = await getFrame();
      await send({ type: 'listening' });
      const last = () => post.mock.calls.at(-1)![0] as any;
      expect(last().media).toEqual([]);

      await choose('Media');
      await screen.findByText('3 with a location');
      expect(getMedia).toHaveBeenCalledWith();
      expect(mediaTitles()).toEqual(['The beach', 'The cabin', 'The pier']);
      expect(last()).toMatchObject({
        markers: [],
        media: [{ count: 2 }, { count: 1 }],
      });
      expect(JSON.stringify(last())).not.toMatch(/beach|mediaasset/);

      const ids = last().media.map(({ id }: { id: string }) => id);
      await send({ type: 'selectMedia', ids });
      const region = screen.getByRole('region', { name: 'Chosen on the map' });
      expect(region).toHaveFocus();
      expect(region).toHaveTextContent('3 chosen assets');
      await userEvent.click(
        screen.getByRole('button', { name: 'Show The pier on the map' }),
      );
      expect(last()).toMatchObject({ selectedMedia: [ids[1]], zoomTo: 1 });

      await choose('People');
      expect(titles()).toEqual(['Jane', 'John', 'Nobody']);
      expect(screen.queryByRole('region', { name: /Chosen/ })).toBeNull();
      expect(last().media).toEqual([]);
      await choose('Media');
      expect(mediaTitles()).toHaveLength(3);
      expect(getMedia).toHaveBeenCalledTimes(1);
      // Each load of a map can cost money.
      expect(screen.getByTitle('Map')).toBe(frame);
      expect(getFrameUrl).toHaveBeenCalledTimes(1);
    });

    it('can be chosen in the URL, and ignores how exactly things were found', async () => {
      await render({
        maps: WITH_MEDIA,
        path: '/?list=shown&type=media&precision=none',
        waitFor: MEDIA,
      });
      expect(mediaTitles()).toHaveLength(3);
      expect(screen.queryByRole('radio', { name: 'Not found' })).toBeNull();
      // It is still there for the others.
      await choose('Places and people');
      expect(titles()).toEqual(['Nobody']);
    });

    it('is not there if that is off', async () => {
      await render({ path: '/?list=shown&type=media' });
      expect(screen.queryByRole('radio', { name: 'Media' })).toBeNull();
      expect(titles()).toHaveLength(4);
      expect(getMedia).not.toHaveBeenCalled();
    });

    it('still has places and people if it fails', async () => {
      getMedia.mockRejectedValue(new Error('No media today'));
      await render({ maps: WITH_MEDIA });
      await choose('Media');
      expect(await screen.findByRole('alert')).toHaveTextContent(
        /Could not load the media assets.*No media today/,
      );
      await choose('Places and people');
      expect(titles()).toHaveLength(4);
      expect(screen.queryByRole('alert')).toBeNull();
    });

    it('works if places and people fail', async () => {
      getLocations.mockRejectedValue(new Error('No places today'));
      await render({
        maps: WITH_MEDIA,
        path: '/?list=shown&type=media',
        waitFor: MEDIA,
      });
      expect(mediaTitles()).toHaveLength(3);
      await choose('Places and people');
      expect(screen.getByRole('alert')).toHaveTextContent('No places today');
    });

    it('lists some of thousands, and more when asked', async () => {
      getMedia.mockResolvedValue(
        Array.from({ length: 5000 }, (_, i) => ({
          entityRef: `mediaasset:default/a${i}`,
          title: `a${i}`,
          latitude: (i % 100) / 10,
          longitude: Math.floor(i / 100) / 10,
        })),
      );
      await render({
        maps: WITH_MEDIA,
        path: '/?list=shown&type=media',
        waitFor: MEDIA,
      });
      expect(mediaTitles()).toHaveLength(50);
      expect(screen.getByText('5000 with a location')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Show more' }));
      expect(mediaTitles()).toHaveLength(100);
    });
  });
});
