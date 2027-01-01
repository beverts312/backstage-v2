import { Entity } from '@backstage/catalog-model';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ComponentType } from 'react';
import { mediaApiRef } from '../api';
import { StorageTab } from './StorageTab';
import { WorkflowRunsTab } from './WorkflowRunsTab';

const bucket = (
  name: string,
  { annotations = {}, ...spec }: Record<string, any> = {},
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name, namespace: 'default', annotations },
  spec: {
    ...{ type: 'bucket', owner: 'group:default/studio', vendor: 'google' },
    ...{ externalId: `acme-${name}`, region: 'us-central1', ...spec },
  },
});
const related = { annotations: { 'media.beverts312.io/related': 'true' } };

const api = {
  getStorageInfo: jest.fn(),
  getStorageUsage: jest.fn(),
  getWorkflowRuns: jest.fn(),
  startScan: jest.fn(),
};

const render = (Tab: ComponentType, entities: Entity[] = []) =>
  renderInTestApp(
    <TestApiProvider
      apis={[
        [mediaApiRef, api as any],
        [catalogApiRef, catalogApiMock({ entities })],
      ]}
    >
      <Tab />
    </TestApiProvider>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );

/** The text of each row of a table, without its header. */
const rowsOf = async (name: string) =>
  within(await screen.findByRole('grid', { name }))
    .getAllByRole('row')
    .slice(1)
    .map(row => row.textContent);

beforeEach(() => {
  jest.resetAllMocks();
  api.getStorageUsage.mockResolvedValue({ locations: [], hasCosts: true });
});

describe('StorageTab', () => {
  it('shows the default buckets, and others for media', async () => {
    api.getStorageInfo.mockResolvedValue({
      entityBucket: 'resource:default/library',
      thumbnailBucket: 'resource:default/library',
      proxyBucket: 'resource:default/gone',
    });
    await render(StorageTab, [
      bucket('library', { ...related, media: { store: 'lib' } }),
      bucket('raw', { media: { store: 'raw', path: 'films' } }),
      bucket('archive', related),
      bucket('private', {
        media: { workflows: { metadata: { automatic: false } } },
      }),
      bucket('previewed', { media: { proxies: { bucket: 'library' } } }),
      bucket('refused', {
        annotations: { 'media.beverts312.io/related': 'false' },
      }),
      bucket('logs'),
      { ...bucket('host', related), spec: { type: 'server', owner: 'x' } },
    ]);
    expect(await rowsOf('Default buckets')).toEqual([
      expect.stringMatching(
        /^library.*Imported assets, Thumbnails, Store lib.*Google Cloud Storage.*us-central1/,
      ),
      expect.stringMatching(/^resource:default\/gone.*Not in the.*Proxies/),
    ]);
    expect(await rowsOf('Other media buckets')).toEqual([
      expect.stringMatching(/^archive/),
      expect.stringMatching(/^previewed.*Own settings/),
      expect.stringMatching(/^private.*Own settings/),
      expect.stringMatching(/^raw.*Store raw, in films/),
    ]);
    expect(screen.getByRole('link', { name: 'raw' })).toHaveAttribute(
      'href',
      '/catalog/default/resource/raw',
    );
  });

  it('shows the file systems, and whether they are there', async () => {
    api.getStorageInfo.mockResolvedValue({
      fileSystems: [
        { ref: 'resource:default/gone', isAvailable: true },
        { ref: 'resource:default/films', isAvailable: true },
        { ref: 'resource:default/music', isAvailable: false },
      ],
    });
    const filesystem = (name: string): Entity => ({
      ...bucket(name),
      spec: {
        ...{ type: 'filesystem', protocol: 'smb', server: 'nas' },
        mounts: [{ by: 'component:default/app', path: `/${name}` }],
      },
    });
    await render(StorageTab, [filesystem('films'), filesystem('music')]);
    expect(await rowsOf('File systems')).toEqual([
      expect.stringMatching(/^films.*nas.*SMB.*\/films.*MountedScan$/),
      expect.stringMatching(/^music.*nas.*SMB.*\/music.*Not availableScan$/),
    ]);
  });

  describe('media files', () => {
    const location = (name: string, bytes: number, more: object = {}) => ({
      ...{ id: name, name, type: 'file', files: 1, unsizedFiles: 0, bytes },
      ...more,
    });
    const show = async (locations: object[], hasCosts = true) => {
      api.getStorageInfo.mockResolvedValue({});
      api.getStorageUsage.mockResolvedValue({ locations, hasCosts });
      await render(StorageTab);
      return rowsOf('Media files');
    };
    const pie = () => screen.getByRole('img', { name: /^Share of each/ });

    it('shows the size, share and cost of each location', async () => {
      const raw = { type: 'gcs', ref: 'resource:default/raw' };
      expect(
        await show([
          location('raw', 6e12, { ...raw, files: 1200, monthlyCost: 145.3 }),
          location('far', 3e12, { type: 's3', files: 3, unsizedFiles: 2 }),
          location('nas', 1e12),
          location('new', 0, { type: 's3', unsizedFiles: 1 }),
        ]),
      ).toEqual([
        'rawGoogle Cloud Storage1,2006.0 TB60%$145.30',
        'farS333.0 TB30%No known price',
        'nasFile system11.0 TB10%—',
        'newS31Unknown—Unknown',
      ]);
      expect(pie()).toHaveAccessibleName(/raw 60%, far 30%, nas 10%$/);
      expect(pie().querySelectorAll('path')).toHaveLength(3);
      expect(screen.getByText('$145.30 a month')).toBeInTheDocument();
      expect(
        screen.getByText(/^Without 3 files whose.*leaves out 1 bucket /),
      ).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'raw' })).toHaveAttribute(
        'href',
        '/catalog/default/resource/raw',
      );
    });

    it('puts the smallest of many together in the pie', async () => {
      const rows = await show(
        [30, 20, 15, 12, 10, 8, 5].map((size, i) => location(`n${i}`, size)),
      );
      expect(rows).toHaveLength(7);
      expect(pie()).toHaveAccessibleName(/n4 10%, Other locations 13%$/);
    });

    it('is a full circle for one location, and has no costs without access', async () => {
      expect(await show([location('nas', 5)], false)).toEqual([
        'nasFile system15 B100%',
      ]);
      expect(pie().querySelector('circle')).toBeInTheDocument();
      expect(screen.queryByText(/cost/i)).not.toBeInTheDocument();
    });

    it('has no pie if no size is known', async () => {
      expect(await show([location('nas', 0, { unsizedFiles: 1 })])).toEqual([
        'nasFile system1Unknown——',
      ]);
      expect(screen.queryByRole('img', { name: /^Share/ })).toBeNull();
    });

    it('leaves the rest of the page if it fails', async () => {
      api.getStorageInfo.mockResolvedValue({});
      api.getStorageUsage.mockRejectedValue(new Error('down'));
      await render(StorageTab);
      expect(await screen.findByRole('alert')).toHaveTextContent(/sizes.*down/);
      expect(
        screen.getByText(/^No default buckets are set/),
      ).toBeInTheDocument();
    });
  });

  it('says that there are none', async () => {
    api.getStorageInfo.mockResolvedValue({});
    await render(StorageTab, [bucket('logs')]);
    expect(
      await screen.findByText(/^No default buckets are set/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/^There are no other media buckets/),
    ).toBeInTheDocument();
  });

  it('scans a bucket, or says why not', async () => {
    api.getStorageInfo.mockResolvedValue({});
    api.startScan.mockRejectedValue(new Error('No entity bucket'));
    await render(StorageTab, [bucket('raw', { media: { store: 'raw' } })]);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Scan raw' }),
    );
    expect(api.startScan).toHaveBeenCalledWith('resource:default/raw', '');
    expect(await screen.findByText('No entity bucket')).toBeInTheDocument();
  });

  it('offers to try again', async () => {
    api.getStorageInfo.mockRejectedValueOnce(new Error('down'));
    api.getStorageInfo.mockResolvedValue({});
    await render(StorageTab);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Try again' }),
    );
    expect(
      await screen.findByText(/^No default buckets are set/),
    ).toBeInTheDocument();
  });
});

describe('WorkflowRunsTab', () => {
  const run = {
    id: 'one',
    asset: 'mediaasset:default/beach',
    assetTitle: 'Beach',
    workflowTitle: 'Generate proxy',
    startedBy: 'user:default/jane',
    state: 'running',
    startedAt: '2026-07-04T06:12:00Z',
  };

  it('shows the runs, and looks again while one is running', async () => {
    api.getWorkflowRuns.mockResolvedValueOnce({ runs: [run] });
    api.getWorkflowRuns.mockResolvedValue({
      runs: [
        {
          ...{ ...run, state: 'failed', reason: 'No picture' },
          finishedAt: '2026-07-04T06:13:33Z',
        },
      ],
    });
    await render(WorkflowRunsTab);
    expect(await rowsOf('Workflow runs')).toEqual([
      expect.stringMatching(/^BeachGenerate proxyRunning.*jane$/),
    ]);
    expect(screen.getByRole('link', { name: 'Beach' })).toHaveAttribute(
      'href',
      '/catalog/default/mediaasset/beach',
    );
    await screen.findByText('No picture', {}, { timeout: 8000 });
    expect(await rowsOf('Workflow runs')).toEqual([
      expect.stringMatching(/Failed.*1:33.*jane$/),
    ]);
  }, 15_000);

  it.each([
    [{ runs: [] }, /^There are no runs/],
    [{ runs: [], isUnavailable: true }, /^Temporal can't be reached/],
    [{ runs: [], isOff: true }, /^Workflows aren't set up/],
  ])('says what there is for %j', async (list, text) => {
    api.getWorkflowRuns.mockResolvedValue(list);
    await render(WorkflowRunsTab);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('gets older runs when asked to', async () => {
    const done = { ...run, state: 'done' };
    api.getWorkflowRuns.mockResolvedValueOnce({ runs: [done], hasMore: true });
    api.getWorkflowRuns.mockResolvedValue({
      runs: [done, { ...done, id: 'two', assetTitle: 'Forest' }],
    });
    await render(WorkflowRunsTab);
    const more = await screen.findByRole('button', { name: 'Show more' });
    expect(api.getWorkflowRuns).toHaveBeenLastCalledWith(50);
    await userEvent.click(more);
    expect(await screen.findByText('Forest')).toBeInTheDocument();
    expect(api.getWorkflowRuns).toHaveBeenLastCalledWith(100);
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull();
  });

  it('says that they could not be loaded', async () => {
    api.getWorkflowRuns.mockRejectedValue(new Error('down'));
    await render(WorkflowRunsTab);
    expect(await screen.findByRole('alert')).toHaveTextContent(/down/);
  });
});
