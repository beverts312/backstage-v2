import { Entity } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import {
  catalogApiRef,
  EntityProvider,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { signalApiRef } from '@backstage/plugin-signals-react';
import {
  RingDevice,
  RingHistoryEvent,
  RingHistoryPage,
  RingLinkInfo,
  RingSignal,
  RingSnapshotResult,
} from '@beverts312/backstage-plugin-ring-common';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactNode } from 'react';
import { SWRConfig } from 'swr';
import { ringApiRef } from '../api';
import { rootRouteRef } from '../routes';
import { HomePage } from './HomePage';
import { RingDeviceCard } from './RingDeviceCard';
import { RingEventsContent } from './RingEventsContent';

const DOOR: RingDevice = {
  type: 'doorbell',
  deviceId: 'door',
  name: 'Front door',
  online: true,
  hasBattery: false,
};
const SHED: RingDevice = {
  type: 'camera',
  deviceId: 'shed',
  name: 'Shed',
  online: false,
  hasBattery: true,
};
const event = (
  id: string,
  change: Partial<RingHistoryEvent> = {},
): RingHistoryEvent => ({
  id,
  deviceId: 'door',
  kind: 'motion',
  start: '2026-12-30T10:00:00.000Z',
  end: '2026-12-30T10:01:05.000Z',
  detections: [],
  ...change,
});
const entity: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name: 'ring-doorbell-1',
    annotations: { 'ring.beverts312.io/device-id': 'door' },
  },
  spec: { type: 'ring-doorbell' },
  relations: [{ type: 'partOf', targetRef: 'place:default/hall' }],
};
const shed: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    name: 'ring-camera-2',
    annotations: { 'ring.beverts312.io/device-id': 'shed' },
  },
  spec: { type: 'ring-camera' },
};
const hall: Entity = {
  apiVersion: 'places.beverts312.io/v1alpha1',
  kind: 'Place',
  metadata: { name: 'hall', title: 'Hall' },
};
const failure = (status: number, name: string, message: string) =>
  ResponseError.fromResponse(
    new Response(
      JSON.stringify({
        error: { name, message },
        response: { statusCode: status },
      }),
      { status, headers: { 'Content-Type': 'application/json' } },
    ),
  );

async function render(
  children: ReactNode,
  options: {
    canSeeMedia?: boolean;
    status?: RingLinkInfo['status'];
    path?: string;
    entities?: Entity[];
    listEvents?: (filter?: any) => Promise<RingHistoryPage>;
  } = {},
) {
  const { canSeeMedia = true, status = 'linked', path = '/x' } = options;
  const api = {
    getLink: jest.fn(async (): Promise<RingLinkInfo> => ({ status })),
    claimLink: jest.fn(),
    unlink: jest.fn(),
    listDevices: jest.fn(async () => [DOOR, SHED]),
    listEvents: jest.fn(
      options.listEvents ??
        (async (_filter?: object): Promise<RingHistoryPage> => ({
          items: [
            event('1', { detections: ['person', 'other'] }),
            event('2', { kind: 'ding' }),
            event('3', { deviceId: 'shed', detections: ['other'] }),
          ],
        })),
    ),
    getSnapshot: jest.fn(
      async (_id: string, _options?: object): Promise<RingSnapshotResult> => ({
        image: {
          contentType: 'image/jpeg',
          data: 'AAAA',
          takenAt: '2026-12-30T10:00:01.000Z',
        },
      }),
    ),
  };
  const listeners = new Set<(signal: RingSignal) => void>();
  const signals = {
    subscribe: (_channel: string, onMessage: any) => {
      listeners.add(onMessage);
      return { unsubscribe: () => listeners.delete(onMessage) };
    },
  };
  const view = await renderInTestApp(
    <TestApiProvider
      apis={[
        [ringApiRef, api],
        [signalApiRef, signals],
        [
          catalogApiRef,
          catalogApiMock({
            entities: options.entities ?? [entity, shed, hall],
          }),
        ],
        mockApis.permission({
          authorize: ({ permission }) =>
            permission.name === 'ring.event.read' || canSeeMedia
              ? AuthorizeResult.ALLOW
              : AuthorizeResult.DENY,
        }),
      ]}
    >
      <SWRConfig value={{ provider: () => new Map() }}>
        <EntityProvider entity={entity}>{children}</EntityProvider>
      </SWRConfig>
    </TestApiProvider>,
    {
      mountedRoutes: {
        '/ring': rootRouteRef,
        '/catalog/:namespace/:kind/:name': entityRouteRef,
      },
      initialRouteEntries: [path],
    },
  );
  return {
    ...view,
    api,
    signal: (signal: RingSignal) =>
      act(async () => listeners.forEach(listener => listener(signal))),
  };
}

const rows = async () => {
  await screen.findAllByRole('rowheader');
  return screen.getAllByRole('row').slice(1);
};
const button = (name: string | RegExp) => screen.findByRole('button', { name });

describe('RingEventsContent', () => {
  it('shows what happened, and a snapshot only on request', async () => {
    const { api } = await render(<RingEventsContent />);
    const [first, second, third] = await rows();
    expect(within(first).getByText('Motion: person')).toBeInTheDocument();
    expect(within(first).getByText('1 min 5 s')).toBeInTheDocument();
    expect(within(second).getByText('Doorbell press')).toBeInTheDocument();
    expect(within(third).getByText('Motion')).toBeInTheDocument();
    expect(
      screen.getByText(/none from before the account was linked/),
    ).toBeInTheDocument();
    expect(api.listEvents).toHaveBeenCalledWith({ deviceId: 'door' });
    expect(api.getSnapshot).not.toHaveBeenCalled();

    await userEvent.click(within(first).getByRole('button'));
    const image = await screen.findByRole('img', { name: /^Snapshot from/ });
    expect(image).toHaveAttribute('src', 'data:image/jpeg;base64,AAAA');
    expect(api.getSnapshot.mock.calls).toEqual([
      ['door', { at: '2026-12-30T10:00:01.000Z' }],
    ]);
  });

  it('has no button for a snapshot for readers', async () => {
    await render(<RingEventsContent />, { canSeeMedia: false });
    await rows();
    expect(screen.queryByText('Snapshot')).toBeNull();
    expect(screen.queryByRole('button', { name: /snapshot/ })).toBeNull();
  });

  it('goes to older events and back, also from an empty page', async () => {
    const { api } = await render(<RingEventsContent />, {
      path: '/x?kind=ding',
      listEvents: async ({ cursor }) =>
        cursor ? { items: [event('9')] } : { items: [], nextCursor: 'c' },
    });
    expect(await screen.findByText(/nothing in this part/)).toBeInTheDocument();
    expect(await button('Newer')).toBeDisabled();
    await userEvent.click(await button('Older'));
    expect(await rows()).toHaveLength(1);
    const filter = { deviceId: 'door', kind: 'ding' };
    expect(api.listEvents).toHaveBeenLastCalledWith({ ...filter, cursor: 'c' });
    expect(await button('Older')).toBeDisabled();
    await userEvent.click(await button('Newer'));
    await waitFor(() =>
      expect(api.listEvents).toHaveBeenLastCalledWith(filter),
    );
  });

  it('says that a device recorded nothing', async () => {
    await render(<RingEventsContent />, {
      listEvents: async () => ({ items: [] }),
    });
    expect(
      await screen.findByText(/This device recorded nothing/),
    ).toBeInTheDocument();
  });

  it('shows what happens at once, and gets the events again', async () => {
    const { api, signal } = await render(<RingEventsContent />);
    await rows();
    const before = api.listEvents.mock.calls.length;
    await signal({ type: 'ding', deviceId: 'shed' });
    expect(screen.queryByText(/Doorbell press,/)).toBeNull();
    await signal({ type: 'ding', deviceId: 'door' });
    expect(screen.getByText(/Doorbell press,/)).toBeInTheDocument();
    await waitFor(() =>
      expect(api.listEvents.mock.calls.length).toBeGreaterThan(before),
    );
  });

  it.each([
    'No Ring account is linked',
    'Ring does not accept the link any more. Link the account again.',
  ])('says: %s', async message => {
    const error = await failure(409, 'RingLinkError', message);
    await render(<RingEventsContent />, {
      listEvents: async () => {
        throw error;
      },
    });
    expect(await screen.findByText(message)).toBeInTheDocument();
  });
});

describe('RingDeviceCard', () => {
  it('shows the status, the last event, and a snapshot on request', async () => {
    const { api } = await render(<RingDeviceCard />);
    expect(await screen.findByText('Online')).toBeInTheDocument();
    expect(screen.getByText(/^Motion: person, /)).toBeInTheDocument();
    expect(api.getSnapshot).not.toHaveBeenCalled();
    await userEvent.click(await button('Show last snapshot'));
    expect(await screen.findByRole('img')).toBeInTheDocument();
    api.getSnapshot.mockResolvedValueOnce({});
    await userEvent.click(await button('Look for a newer snapshot'));
    expect(
      await screen.findByText(/no snapshot of the past day/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(api.getSnapshot.mock.calls).toEqual([
      ['door', {}],
      ['door', {}],
    ]);
  });

  it('keeps what it shows if an update fails', async () => {
    const { api, signal } = await render(<RingDeviceCard />);
    await screen.findByText('Online');
    api.listDevices.mockRejectedValue(
      await failure(429, 'RingRateLimitError', 'Too many requests for Ring'),
    );
    await signal({ type: 'status', deviceId: 'door' });
    expect(
      await screen.findByText('Too many requests for Ring'),
    ).toBeInTheDocument();
    expect(screen.getByText('Online')).toBeInTheDocument();
  });

  it('has no button for readers', async () => {
    await render(<RingDeviceCard />, { canSeeMedia: false });
    expect(await screen.findByText('Online')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('HomePage', () => {
  it('shows all devices and their events', async () => {
    const { api } = await render(<HomePage />, { path: '/ring?device=shed' });
    expect(
      await screen.findByRole('link', { name: 'Front door' }),
    ).toHaveAttribute('href', expect.stringContaining('ring-doorbell-1'));
    expect(screen.getByText('Offline')).toBeInTheDocument();
    expect(screen.getByText('A Ring account is linked')).toBeInTheDocument();
    await waitFor(() =>
      expect(api.listEvents).toHaveBeenCalledWith({ deviceId: 'shed' }),
    );
    expect(await screen.findByText('Motion: person')).toBeInTheDocument();
  });

  it.each([
    ['not-linked', 'No Ring account is linked'],
    ['expired', 'The link to Ring has expired'],
  ] as const)('only says what to do if it is %s', async (status, text) => {
    const { api } = await render(<HomePage />, { status });
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(api.listDevices).not.toHaveBeenCalled();
  });

  it('says where devices are, and links to where to set it', async () => {
    await render(<HomePage />);
    expect(await screen.findByRole('link', { name: 'Hall' })).toHaveAttribute(
      'href',
      '/catalog/default/place/hall',
    );
    expect(screen.getByRole('link', { name: 'Set location' })).toHaveAttribute(
      'href',
      '/catalog/default/resource/ring-camera-2',
    );
  });

  it('has no locations without places', async () => {
    await render(<HomePage />, { entities: [entity, shed] });
    await screen.findByRole('link', { name: 'Shed' });
    expect(screen.queryByText('Location')).toBeNull();
  });
});
