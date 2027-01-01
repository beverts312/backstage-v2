import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { MediaImportJob } from '@beverts312/backstage-plugin-media-common';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mediaApiRef } from '../../api';
import { importsRouteRef } from '../../routes';
import { ImportsTab } from './ImportsTab';

const job: MediaImportJob = {
  ...{ id: 'one', bucket: 'resource:default/raw', state: 'done' },
  ...{ startedBy: 'user:default/jane', startedAt: '2026-12-01T00:00:00.000Z' },
  ...{ total: 1200, imported: 1199, failed: 1 },
};
const asset = (name: string) => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: { name, namespace: 'default' },
});
const api = {
  getImportJobs: jest.fn(),
  getImportJob: jest.fn(),
  getImportJobFiles: jest.fn(),
  stopImportJob: jest.fn(),
};
const render = (path = '/imports') =>
  renderInTestApp(
    <TestApiProvider
      apis={[
        [mediaApiRef, api as any],
        [catalogApiRef, catalogApiMock({ entities: ['a', 'b'].map(asset) })],
      ]}
    >
      <ImportsTab />
    </TestApiProvider>,
    {
      initialRouteEntries: [path],
      mountedRoutes: {
        '/catalog/:namespace/:kind/:name': entityRouteRef,
        '/imports': importsRouteRef,
      },
    },
  );

beforeEach(() => jest.resetAllMocks());

describe('ImportsTab', () => {
  it('lists imports', async () => {
    api.getImportJobs.mockResolvedValue({
      jobs: [job, { ...job, id: 'two', state: 'stopped', imported: 3 }],
    });
    await render();
    const table = await screen.findByRole('grid', { name: 'Imports' });
    const [, first, second] = within(table).getAllByRole('row');
    expect(first).toHaveTextContent(/raw.*Done.*1,200 of 1,200 files done.*1/);
    expect(second).toHaveTextContent(/Stopped.*4 of 1,200/);
    expect(within(second).getByRole('link', { name: /^4 of/ })).toHaveAttribute(
      'href',
      expect.stringMatching(/\?import=two$/),
    );
  });

  it('says that there are none, or what went wrong', async () => {
    api.getImportJobs.mockResolvedValue({ jobs: [] });
    const { unmount } = await render();
    expect(await screen.findByText(/^You have no imports/)).toBeVisible();
    unmount();
    api.getImportJobs.mockRejectedValue(new Error('Down'));
    await render();
    expect(await screen.findByText('Down')).toBeVisible();
  });

  it('shows the files of one, a page at a time', async () => {
    api.getImportJob.mockResolvedValue(job);
    const imported = (name: string) => ({
      ...{ path: `${name}.mp4`, state: 'imported' },
      entityRef: `mediaasset:default/${name}`,
    });
    api.getImportJobFiles.mockImplementation(async (_, { state, after }) => {
      if (state === 'failed') {
        return { files: [{ path: 'x/c.mp4', state, message: 'No space' }] };
      }
      return after === undefined
        ? { files: [imported('a'), imported('new')], nextAfter: 7 }
        : { files: [imported('b')] };
    });
    await render('/imports?import=one');
    expect(await screen.findByText('Imported 1,199 files')).toBeVisible();
    expect(await screen.findByText('c.mp4: No space')).toBeVisible();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Load more' }),
    );
    expect(await screen.findByRole('link', { name: 'b' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'a' })).toBeVisible();
    // The catalog doesn't have it yet.
    expect(screen.getByText('new')).toBeVisible();
    expect(screen.queryByRole('link', { name: 'new' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
  });

  it('can stop one', async () => {
    const running = { ...job, state: 'running', imported: 5 };
    api.getImportJob.mockResolvedValue(running);
    await render('/imports?import=one');
    expect(await screen.findByText('6 of 1,200 files done…')).toBeVisible();
    api.getImportJob.mockResolvedValue({ ...running, isStopping: true });
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(api.stopImportJob).toHaveBeenCalledWith('one');
    expect(await screen.findByText('Stopping after this file…')).toBeVisible();
  });
});
