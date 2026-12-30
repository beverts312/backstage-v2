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

const api = { getStorageInfo: jest.fn(), getWorkflowRuns: jest.fn() };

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

beforeEach(() => jest.resetAllMocks());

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
      expect.stringMatching(/^films.*nas.*SMB.*\/films.*Mounted$/),
      expect.stringMatching(/^music.*nas.*SMB.*\/music.*Not available$/),
    ]);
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
    [{ runs: [run], hasMore: true }, /^Older runs aren't shown/],
  ])('says what there is for %j', async (list, text) => {
    api.getWorkflowRuns.mockResolvedValue(list);
    await render(WorkflowRunsTab);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('says that they could not be loaded', async () => {
    api.getWorkflowRuns.mockRejectedValue(new Error('down'));
    await render(WorkflowRunsTab);
    expect(await screen.findByRole('alert')).toHaveTextContent(/down/);
  });
});
