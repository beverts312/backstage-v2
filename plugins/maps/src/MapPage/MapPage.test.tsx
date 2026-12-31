import { renderInTestApp } from '@backstage/frontend-test-utils';
import { entityRouteRef } from '@backstage/plugin-catalog-react';
import { Location } from '@beverts312/backstage-plugin-maps-common';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mapsApiRef } from '../api';
import { MapPage } from './MapPage';

const denver = { latitude: 39.7, longitude: -105, precision: 'city' } as const;
const contact = (name: string, rest: Partial<Location>): Location => ({
  entityRef: `user:contacts/${name.toLowerCase()}`,
  type: 'contact',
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
  contact('Jane', { position: denver }),
  contact('John', { position: denver }),
  contact('Nobody', { address: 'Atlantis' }),
];

async function render(options: { path?: string; maps?: object } = {}) {
  const maps = options.maps ?? { javascript: { mapId: 'map-id' } };
  renderInTestApp(<MapPage />, {
    apis: [
      [
        mapsApiRef,
        {
          getLocations: async () => locations,
          getFrameUrl: async () => 'about:blank',
        },
      ],
    ],
    config: { maps } as any,
    mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef as any },
    initialRouteEntries: [options.path ?? '/'],
  });
  await screen.findByRole('list', { name: 'Places and contacts' });
}

const titles = () =>
  within(screen.getByRole('list', { name: 'Places and contacts' }))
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
      '/catalog/contacts/user/jane',
    );
    expect(screen.getByText('Building · Found: address')).toBeInTheDocument();
    expect(screen.getAllByText('Contact · Found: city')).toHaveLength(2);
    expect(screen.getByText('Contact · Not found')).toBeInTheDocument();
    expect(screen.getByText('3 of 4 found')).toBeInTheDocument();
  });

  it('keeps the filters in the URL', async () => {
    await render({ path: '/?type=contact&precision=none' });
    expect(titles()).toEqual(['Nobody']);
    await userEvent.click(screen.getByRole('radio', { name: 'Any' }));
    expect(titles()).toEqual(['Jane', 'John', 'Nobody']);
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
    expect(JSON.stringify(message)).not.toMatch(/Jane|House|contacts/);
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
    await render({ maps: {} });
    expect(screen.getByText("The map isn't set up")).toBeInTheDocument();
    expect(screen.queryByTitle('Map')).toBeNull();
  });
});
