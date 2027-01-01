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
  RingBucketList,
  RingDevice,
  RingExport,
  RingExportRequest,
  RingExportResult,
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
import { mediaApiRef } from '@beverts312/backstage-plugin-media';
import { ringApiRef } from '../api';
import { rootRouteRef, smartHomeRouteRef } from '../routes';
import { HomePage } from './HomePage';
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
  apiVersion: 'smart-home.beverts312.io/v1alpha1',
  kind: 'Device',
  metadata: { name: 'ring-doorbell-1' },
  spec: {
    type: 'doorbell',
    owner: 'group:default/home',
    provider: 'ring',
    deviceId: 'door',
    vendor: 'Ring',
    capabilities: ['sensor', 'camera'],
    measures: ['motion'],
  },
};
const START = '2026-12-30T10:00:00.000Z';
const exported = (change: Partial<RingExport> = {}): RingExport => ({
  id: 'export-1',
  eventId: '1',
  deviceId: 'door',
  kind: 'motion',
  start: '2026-12-30T10:00:00.000Z',
  end: '2026-12-30T10:01:05.000Z',
  bucketRef: 'resource:default/recordings',
  status: 'done',
  files: [{ key: 'ring/door/1.mp4', size: 1, isPartial: false, start: START }],
  ...change,
});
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
    devices?: RingDevice[];
    denied?: string;
    hasMedia?: boolean;
    exports?: RingExport[];
    existing?: string[];
    listEvents?: (filter?: any) => Promise<RingHistoryPage>;
  } = {},
) {
  const { canSeeMedia = true, status = 'linked', path = '/x' } = options;
  const api = {
    getLink: jest.fn(async (): Promise<RingLinkInfo> => ({ status })),
    claimLink: jest.fn(),
    unlink: jest.fn(),
    listDevices: jest.fn(async () => options.devices ?? [DOOR, SHED]),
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
      async (_id: string, _at: string): Promise<RingSnapshotResult> => ({
        image: {
          contentType: 'image/jpeg',
          data: 'AAAA',
          takenAt: '2026-12-30T10:00:01.000Z',
        },
      }),
    ),
    listBuckets: jest.fn(
      async (): Promise<RingBucketList> => ({
        items: [
          {
            ref: 'resource:default/recordings',
            title: 'Recordings',
            isPublic: false,
          },
          {
            ref: 'resource:default/website',
            title: 'Website',
            isPublic: true,
          },
        ],
        defaultRef: 'resource:default/recordings',
        defaultFolder: 'cams',
      }),
    ),
    listExports: jest.fn(async () => options.exports ?? []),
    addExports: jest.fn(
      async (request: RingExportRequest): Promise<RingExportResult> => ({
        items: request.events.map(({ id }) =>
          exported({ id: `export-${id}`, eventId: id }),
        ),
        existing: options.existing ?? [],
      }),
    ),
    retryExport: jest.fn(async () => exported({ status: 'queued' })),
  };
  const job = {
    ...{ id: 'one', bucket: 'resource:default/recordings', state: 'done' },
    ...{ startedBy: 'user:default/jane', startedAt: '2026-12-30T10:20:00Z' },
    ...{ total: 1, imported: 1, failed: 0 },
  };
  const media = {
    getImportInfo: jest.fn(async () => ({ isPublic: false, target: 'x' })),
    startImportJob: jest.fn(async (_request: any) => job),
    getImportJob: jest.fn(async () => job),
    getImportJobFiles: jest.fn(async () => ({
      files: [{ path: 'b.mp4', state: 'imported' }],
    })),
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
        ...(options.hasMedia ? [[mediaApiRef, media] as any] : []),
        [signalApiRef, signals],
        [
          catalogApiRef,
          catalogApiMock({
            entities: options.entities ?? [entity],
          }),
        ],
        mockApis.permission({
          authorize: ({ permission }) =>
            permission.name !== options.denied &&
            (permission.name === 'smart-home.camera.read' || canSeeMedia)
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
        '/smart-home': smartHomeRouteRef,
        '/catalog/:namespace/:kind/:name': entityRouteRef,
      },
      initialRouteEntries: [path],
    },
  );
  return {
    ...view,
    api,
    media,
    signal: (signal: RingSignal) =>
      act(async () => listeners.forEach(listener => listener(signal))),
  };
}

const rows = async () => {
  await screen.findAllByRole('rowheader');
  return screen.getAllByRole('row').slice(1);
};
const button = (name: string | RegExp) => screen.findByRole('button', { name });

describe('exports', () => {
  it('exports what is selected to a bucket', async () => {
    const { api } = await render(<RingEventsContent />, { existing: ['2'] });
    const [first, second] = await rows();
    expect(await button('Export')).toBeDisabled();
    await userEvent.click(within(first).getByRole('checkbox'));
    await userEvent.click(within(second).getByRole('checkbox'));
    expect(screen.getByText('2 selected')).toBeInTheDocument();
    await userEvent.click(await button('Export'));

    const dialog = await screen.findByRole('dialog');
    const inDialog = within(dialog);
    expect(inDialog.getByText('Export 2 recordings')).toBeInTheDocument();
    const folder = await inDialog.findByRole('textbox', { name: 'Folder' });
    expect(folder).toHaveValue('cams');
    expect(inDialog.getAllByRole('checkbox')).toHaveLength(1);
    await userEvent.clear(folder);
    await userEvent.type(folder, '../x');
    expect(inDialog.getByRole('button', { name: 'Export' })).toBeDisabled();
    await userEvent.clear(folder);
    await userEvent.type(folder, '/home/');
    await userEvent.click(inDialog.getByRole('checkbox'));
    await userEvent.click(inDialog.getByRole('button', { name: 'Export' }));
    expect(
      await screen.findByText('1 recording will be exported'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/ring\/door\/1\.mp4 in recordings/),
    ).toBeInTheDocument();
    expect(api.addExports.mock.calls).toEqual([
      [
        {
          bucketRef: 'resource:default/recordings',
          folder: 'home',
          audio: true,
          events: [
            {
              id: '1',
              deviceId: 'door',
              kind: 'motion',
              start: '2026-12-30T10:00:00.000Z',
              end: '2026-12-30T10:01:05.000Z',
            },
            expect.objectContaining({ id: '2', kind: 'ding' }),
          ],
        },
      ],
    ]);
    await userEvent.click(
      (
        await screen.findAllByRole('button', { name: 'Close' })
      )[0],
    );
    expect(await screen.findByText('0 selected')).toBeInTheDocument();
  });

  it('warns of a public bucket, and shows why it did not work', async () => {
    const { api } = await render(<RingEventsContent />);
    api.listBuckets.mockResolvedValue({
      items: [{ ref: 'resource:default/w', title: 'Website', isPublic: true }],
      defaultRef: 'resource:default/w',
      defaultFolder: 'cams',
    });
    api.addExports.mockRejectedValue(
      await failure(400, 'InputError', 'it needs an account'),
    );
    await userEvent.click(within((await rows())[0]).getByRole('checkbox'));
    await userEvent.click(await button('Export'));
    expect(await screen.findByText('This bucket is public')).toBeVisible();
    const dialog = within(screen.getByRole('dialog'));
    await userEvent.click(dialog.getByRole('button', { name: 'Export' }));
    expect(await screen.findByText('it needs an account')).toBeVisible();
  });

  it('shows how far they are, and tries one again', async () => {
    const all = [
      exported(),
      exported({
        files: [
          { key: 'a.mp4', size: 1, isPartial: true, start: START },
          { key: 'b.mp4', size: 1, isPartial: false, start: START },
        ],
      }),
      exported({ status: 'running', files: [] }),
      exported({ status: 'queued', files: [], error: 'Not ready yet' }),
      exported({ status: 'failed', files: [], error: 'Too old' }),
    ];
    const { api, signal } = await render(<RingEventsContent />, {
      listEvents: async () => ({
        items: all.map((item, i) => event(String(i), { export: item })),
      }),
    });
    const texts = (await rows()).map(row => row.textContent);
    expect(texts[0]).toContain('Exportedrecordings');
    expect(texts[1]).toContain('Exported, but Ring only had a partrecordings');
    expect(texts[2]).toContain('Exporting');
    expect(texts[3]).toContain('Tried again soonNot ready yet');
    expect(texts[4]).toContain('Not exported. Too old');
    expect(screen.getByRole('link', { name: 'Exported' })).toHaveAttribute(
      'href',
      '/catalog/default/resource/recordings',
    );
    await userEvent.click(await button(/^Try to export the recording/));
    expect(api.retryExport).toHaveBeenCalledWith('export-1');
    await waitFor(() => expect(api.listEvents).toHaveBeenCalledTimes(2));
    await signal({ type: 'export' });
    await waitFor(() => expect(api.listEvents).toHaveBeenCalledTimes(3));
  });

  it.each(['ring.recording.export', 'storage.object.write'])(
    'is not there without %s',
    async denied => {
      const { api } = await render(<HomePage />, { denied });
      await screen.findByText('Motion: person');
      expect(screen.queryByRole('checkbox')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Export' })).toBeNull();
      expect(api.listExports).not.toHaveBeenCalled();
    },
  );

  it('lists the latest ones, and only gets those again for an export', async () => {
    const { api, signal } = await render(<HomePage />, {
      exports: [
        exported(),
        exported({
          id: 'export-2',
          files: [
            { key: 'a.mp4', size: 1, isPartial: false, start: START },
            { key: 'b.mp4', size: 1, isPartial: false, start: START },
          ],
        }),
      ],
    });
    expect(await screen.findByText('Latest exports')).toBeInTheDocument();
    expect(await screen.findByText('ring/door/1.mp4')).toBeInTheDocument();
    expect(screen.getByText('a.mp4 and 1 more')).toBeInTheDocument();
    await signal({ type: 'export' });
    await waitFor(() => expect(api.listExports).toHaveBeenCalledTimes(2));
    expect(api.listDevices).toHaveBeenCalledTimes(1);
  });
});

describe('import', () => {
  const bucket: Entity = {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Resource',
    metadata: { name: 'recordings' },
    spec: { type: 'bucket' },
  };
  const door: Entity = {
    ...entity,
    metadata: { ...entity.metadata, title: 'Front door' },
  };
  const asset = (path: string): Entity => ({
    apiVersion: 'media.beverts312.io/v1alpha1',
    kind: 'MediaAsset',
    metadata: { name: 'old' },
    spec: { files: [{ store: 'resource:default/recordings', path }] },
  });
  const two = exported({
    files: [
      { key: 'a.mp4', size: 1, isPartial: false, start: START },
      {
        key: 'b.mp4',
        size: 1,
        isPartial: false,
        start: '2026-12-30T10:15:00.000Z',
      },
    ],
  });
  const listOf = (item?: RingExport) => async () => ({
    items: [
      event('1', { detections: ['person'], ...(item && { export: item }) }),
    ],
  });
  const select = async () =>
    userEvent.click(within((await rows())[0]).getByRole('checkbox'));

  it('imports what was exported before, except what is an asset', async () => {
    const { media } = await render(<RingEventsContent />, {
      hasMedia: true,
      entities: [bucket, door, asset('a.mp4')],
      listEvents: listOf(two),
    });
    await select();
    await waitFor(async () =>
      expect(await button('Import')).not.toBeDisabled(),
    );
    await userEvent.click(await button('Import'));
    const dialog = within(await screen.findByRole('dialog'));
    expect(
      await dialog.findByText(/^Front door: person, .* \(2 of 2\)$/),
    ).toBeInTheDocument();
    await userEvent.click(
      await dialog.findByRole('button', { name: 'Import' }),
    );
    await screen.findByText('Imported 1 file');
    expect(media.startImportJob.mock.calls).toEqual([
      [
        expect.objectContaining({
          bucket: 'resource:default/recordings',
          files: [
            expect.objectContaining({
              path: 'b.mp4',
              capturedAt: '2026-12-30T10:15:00.000Z',
              relatedTo: ['device:default/ring-doorbell-1'],
            }),
          ],
          sharing: expect.objectContaining({
            access: { readers: [expect.stringMatching(/^user:/)] },
          }),
        }),
      ],
    ]);
  });

  it('links to the asset, and does not import it again', async () => {
    await render(<RingEventsContent />, {
      hasMedia: true,
      entities: [bucket, door, asset('ring/door/1.mp4')],
      listEvents: listOf(exported()),
    });
    expect(
      await screen.findByRole('link', { name: 'Media asset' }),
    ).toHaveAttribute('href', '/catalog/default/mediaasset/old');
    await select();
    expect(await button('Import')).toBeDisabled();
  });

  it('leaves it to the backend if that was chosen for the export', async () => {
    const { api } = await render(<RingEventsContent />, {
      hasMedia: true,
      entities: [bucket, door],
      listEvents: listOf(),
    });
    await select();
    await userEvent.click(await button('Export'));
    const checkbox = await screen.findByRole('checkbox', {
      name: 'Import as media assets',
    });
    expect(screen.queryByText(/^Only you can view/)).toBeNull();
    await userEvent.click(checkbox);
    expect(screen.getByText(/^Only you can view/)).toBeInTheDocument();
    await userEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Export',
      }),
    );
    expect(
      await screen.findByText('1 recording will be exported and imported'),
    ).toBeInTheDocument();
    expect(api.addExports.mock.calls[0][0]).toMatchObject({
      importAssets: true,
      events: [{ id: '1', title: expect.stringMatching(/^person, .*2026/) }],
    });
  });

  it('shows how far the import is', async () => {
    const states: RingExport['import'][] = [
      { status: 'waiting' },
      { status: 'failed', error: 'Not you' },
      { status: 'done', error: 'Thumbnail did not start: down' },
      { status: 'done' },
    ];
    await render(<RingEventsContent />, {
      hasMedia: true,
      entities: [bucket, door],
      listEvents: async () => ({
        items: states.map((state, i) =>
          event(String(i), { export: exported({ import: state }) }),
        ),
      }),
    });
    const all = await rows();
    const texts = all.map(row => row.textContent);
    expect(texts[0]).toContain('Importing it as a media asset');
    expect(texts[1]).toContain(
      'Not imported. Not you. Select it and choose Import',
    );
    expect(texts[2]).toContain('Thumbnail did not start: down');
    expect(texts[3]).toContain('Exportedrecordings');
    // Not twice at once.
    await userEvent.click(within(all[0]).getByRole('checkbox'));
    expect(await button('Import')).toBeDisabled();
    await userEvent.click(within(all[1]).getByRole('checkbox'));
    expect(await button('Import')).toBeEnabled();
  });

  it.each([{ hasMedia: false }, { denied: 'media.asset.import' }])(
    'is not there with %p',
    async options => {
      await render(<RingEventsContent />, {
        hasMedia: true,
        listEvents: listOf(exported()),
        ...options,
      });
      await select();
      expect(await button('Export')).toBeEnabled();
      expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
    },
  );
});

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
      ['door', '2026-12-30T10:00:01.000Z'],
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

describe('HomePage', () => {
  it('shows the events of the devices, and where the rest is', async () => {
    const { api } = await render(<HomePage />, { path: '/ring?device=shed' });
    expect(
      await screen.findByRole('link', { name: 'smart home page' }),
    ).toHaveAttribute('href', '/smart-home?vendor=Ring');
    expect(screen.getByText('A Ring account is linked')).toBeInTheDocument();
    await waitFor(() =>
      expect(api.listEvents).toHaveBeenCalledWith({ deviceId: 'shed' }),
    );
    expect(await screen.findByText('Motion: person')).toBeInTheDocument();
  });

  it('says so if there are no devices', async () => {
    const { api } = await render(<HomePage />, { devices: [] });
    expect(
      await screen.findByText(/There are no doorbells or cameras/),
    ).toBeInTheDocument();
    expect(api.listEvents).not.toHaveBeenCalled();
  });

  it.each([
    ['not-linked', 'No Ring account is linked'],
    ['expired', 'The link to Ring has expired'],
  ] as const)('only says what to do if it is %s', async (status, text) => {
    const { api } = await render(<HomePage />, { status });
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(api.listDevices).not.toHaveBeenCalled();
  });
});
