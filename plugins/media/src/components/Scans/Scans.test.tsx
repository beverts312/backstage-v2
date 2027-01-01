import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { MediaScan } from '@beverts312/backstage-plugin-media-common';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mediaApiRef } from '../../api';
import { importsRouteRef, scansRouteRef } from '../../routes';
import { ScanFolderDialog } from './ScanFolderDialog';
import { ScansTab } from './ScansTab';

jest.mock('../ImportAsset/ImportAssetsDialog', () => ({
  ImportAssetsDialog: ({ objects, onDone }: any) => (
    <button onClick={() => onDone(objects)}>
      {`Import ${objects.map((o: any) => o.key).join(', ')}`}
    </button>
  ),
}));

const raw = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name: 'raw', namespace: 'default' },
  spec: { type: 'bucket', owner: 'group:default/studio' },
};
const scan: MediaScan = {
  ...{ id: 'one', bucket: 'resource:default/raw', folder: 'films/' },
  ...{ state: 'done', startedBy: 'user:default/jane', seen: 1234, found: 2 },
  startedAt: '2026-12-01T00:00:00.000Z',
};
const file = (path: string, type = 'video') => ({
  ...{ path, type, size: 2_000_000, updated: '2026-12-01T00:00:00.000Z' },
});

const api = {
  startScan: jest.fn(),
  getScans: jest.fn(),
  getScan: jest.fn(),
  getScanFiles: jest.fn(),
  stopScan: jest.fn(),
  getImportJobs: jest.fn(),
};

const render = (element: JSX.Element, path = '/scans') =>
  renderInTestApp(
    <TestApiProvider
      apis={[
        [mediaApiRef, api as any],
        [catalogApiRef, catalogApiMock({ entities: [raw] })],
      ]}
    >
      {element}
    </TestApiProvider>,
    {
      initialRouteEntries: [path],
      mountedRoutes: {
        '/catalog/:namespace/:kind/:name': entityRouteRef,
        '/scans': scansRouteRef,
        '/imports': importsRouteRef,
      },
    },
  );
const renderScan = () => render(<ScansTab />, '/scans?scan=one');
const button = (name: string | RegExp) => screen.findByRole('button', { name });

beforeEach(() => {
  jest.resetAllMocks();
  api.getScan.mockResolvedValue(scan);
  api.getImportJobs.mockResolvedValue({ jobs: [] });
  api.getScanFiles.mockResolvedValue({
    files: [file('films/a.mp4'), file('films/b/c.mp3', 'audio')],
  });
});

describe('ScansTab', () => {
  it('lists scans', async () => {
    api.getScans.mockResolvedValue({
      scans: [scan, { ...scan, id: 'two', folder: '', state: 'stopped' }],
    });
    await render(<ScansTab />);
    const table = await screen.findByRole('grid', { name: 'Scans' });
    const [, first, second] = within(table).getAllByRole('row');
    expect(first).toHaveTextContent(/raw.*films\/.*Done.*2 files.*jane/);
    expect(second).toHaveTextContent(/raw.*All of it.*Stopped/);
    expect(
      within(first).getByRole('link', { name: '2 files' }),
    ).toHaveAttribute('href', expect.stringMatching(/\?scan=one$/));
  });

  it('says that there are none', async () => {
    api.getScans.mockResolvedValue({ scans: [] });
    await render(<ScansTab />);
    expect(await screen.findByText(/^There are no scans/)).toBeInTheDocument();
  });

  it('imports the files that are chosen', async () => {
    await renderScan();
    expect(
      await screen.findByText(/^Looked at 1,234 files, and 2 of them are/),
    ).toBeInTheDocument();
    const row = await screen.findByRole('row', { name: /c\.mp3/ });
    expect(row).toHaveTextContent(/films\/b\/.*Audio.*2\.0 MB/);
    expect(await button('Import selected')).toBeDisabled();
    await userEvent.click(within(row).getByRole('checkbox'));
    expect(screen.getByText('1 selected')).toBeInTheDocument();
    await userEvent.click(await button('Import selected'));
    api.getScan.mockResolvedValue({ ...scan, found: 1 });
    api.getScanFiles.mockResolvedValue({ files: [file('films/a.mp4')] });
    await userEvent.click(await button('Import films/b/c.mp3'));
    expect(await screen.findByText('0 selected')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('row', { name: /c\.mp3/ })).toBeNull(),
    );
  });

  it('shows imports that run, and what they leave', async () => {
    const job = {
      ...{ id: 'job', bucket: scan.bucket, state: 'running', total: 2 },
      ...{ startedBy: scan.startedBy, startedAt: scan.startedAt },
      ...{ imported: 0, failed: 0 },
    };
    const elsewhere = { ...job, id: 'x', bucket: 'resource:default/other' };
    api.getImportJobs.mockResolvedValueOnce({ jobs: [job, elsewhere] });
    await renderScan();
    expect(
      await screen.findByText('Importing: 0 of 2 files done'),
    ).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'See the import' }),
    ).toHaveAttribute('href', '/imports?import=job');
    await screen.findByRole('row', { name: /c\.mp3/ });
    api.getScan.mockResolvedValue({ ...scan, found: 1 });
    api.getScanFiles.mockResolvedValue({ files: [file('films/a.mp4')] });
    api.getImportJobs.mockResolvedValue({
      jobs: [{ ...job, state: 'done', imported: 2 }],
    });
    await waitFor(
      () => expect(screen.queryByRole('row', { name: /c\.mp3/ })).toBeNull(),
      { timeout: 8000 },
    );
    expect(screen.queryByText(/^Importing/)).toBeNull();
  }, 15_000);

  it('finds files by their path, and gets more', async () => {
    api.getScanFiles.mockResolvedValueOnce({
      files: [file('films/a.mp4')],
      nextAfter: 'films/a.mp4',
    });
    api.getScanFiles.mockResolvedValueOnce({ files: [file('films/z.mp4')] });
    await renderScan();
    await userEvent.click(await button('Load more'));
    expect(await screen.findAllByRole('row')).toHaveLength(3);
    expect(api.getScanFiles).toHaveBeenLastCalledWith('one', {
      ...{ after: 'films/a.mp4', limit: 200 },
    });
    api.getScanFiles.mockResolvedValue({ files: [] });
    await userEvent.type(screen.getByLabelText('Search files'), 'x');
    expect(
      await screen.findByText('No files match these filters.'),
    ).toBeInTheDocument();
    expect(api.getScanFiles).toHaveBeenLastCalledWith(
      'one',
      expect.objectContaining({ search: 'x' }),
    );
  });

  it('can be stopped while it runs', async () => {
    api.getScan.mockResolvedValueOnce({ ...scan, state: 'running' });
    api.getScan.mockResolvedValue({ ...scan, state: 'stopped' });
    await renderScan();
    expect(await screen.findByText('Scanning…')).toBeInTheDocument();
    await userEvent.click(await button('Stop'));
    expect(api.stopScan).toHaveBeenCalledWith('one');
    expect(await screen.findByText(/^The scan was stopped/)).toBeVisible();
    api.startScan.mockResolvedValue({ ...scan, id: 'two' });
    await userEvent.click(await button('Scan again'));
    expect(api.startScan).toHaveBeenCalledWith(
      'resource:default/raw',
      'films/',
    );
    await waitFor(() => expect(api.getScan).toHaveBeenLastCalledWith('two'));
  });

  it.each([
    [{ found: 0 }, /^Nothing is missing/],
    [{ state: 'failed', reason: 'It is gone.' }, /^It is gone\. Looked at/],
  ])('says how it went for %j', async (more, text) => {
    api.getScan.mockResolvedValue({ ...scan, ...more });
    await renderScan();
    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});

describe('ScanFolderDialog', () => {
  it('starts a scan of the folder, or says why not', async () => {
    api.startScan.mockRejectedValueOnce(new Error('No entity bucket'));
    api.startScan.mockResolvedValue(scan);
    await render(
      <ScanFolderDialog entity={raw} folder="films/" onClose={() => {}} />,
    );
    expect(screen.getByRole('dialog')).toHaveTextContent(/films\/ and all/);
    await userEvent.click(await button('Scan'));
    expect(await screen.findByText('No entity bucket')).toBeInTheDocument();
    await userEvent.click(await button('Scan'));
    expect(api.startScan).toHaveBeenLastCalledWith(
      'resource:default/raw',
      'films/',
    );
  });
});
