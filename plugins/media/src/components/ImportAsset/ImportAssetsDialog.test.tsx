import { identityApiRef } from '@backstage/frontend-plugin-api';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mediaApiRef } from '../../api';
import { importsRouteRef } from '../../routes';
import { ImportAssetsDialog, MediaImportFile } from './ImportAssetsDialog';
import { titleOf } from './ImportForm';

const entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name: 'raw' },
  spec: { type: 'bucket' },
};
const objects = ['day 1/a_one.mov', 'day 1/b_two.mov', 'day 1/c.jpg'].map(
  key => ({ key, size: 5, updated: '2026-12-01T00:00:00Z' }),
);
const mediaApi = {
  getImportInfo: jest.fn(),
  startImportJob: jest.fn(),
  getImportJob: jest.fn(),
  getImportJobFiles: jest.fn(),
  stopImportJob: jest.fn(),
};
const catalogApi = { getEntities: jest.fn(), getEntitiesByRefs: jest.fn() };
const onClose = jest.fn();
const onDone = jest.fn();
const requests = () =>
  mediaApi.startImportJob.mock.calls.map(([request]) => request);

const job = (more: object) => ({
  ...{ id: 'one', bucket: 'resource:default/raw', state: 'done', failed: 0 },
  ...{ startedBy: 'user:default/jane', startedAt: '2026-12-01T00:00:00Z' },
  ...more,
});
/** Has the next import end with these states of its files. */
function endWith(id: string, states: Record<string, string>) {
  const files = Object.entries(states).map(([path, state]) => ({
    ...{ path, state },
    ...(state === 'imported' && {
      entityRef: `mediaasset:default/${titleOf(path).replace(' ', '-')}`,
    }),
    ...(state === 'failed' && { message: 'No space' }),
  }));
  const withState = (wanted: string) =>
    files.filter(({ state }) => state === wanted);
  const total = files.length;
  mediaApi.startImportJob.mockResolvedValueOnce(
    job({ id, state: 'running', total, imported: 0 }),
  );
  mediaApi.getImportJob.mockResolvedValue(
    job({
      ...{ id, total, imported: withState('imported').length },
      failed: withState('failed').length,
    }),
  );
  mediaApi.getImportJobFiles.mockImplementation(async (_, { state }) => ({
    files: state ? withState(state) : files,
  }));
}
const [A, B, C] = objects.map(({ key }) => key);

beforeEach(() => {
  jest.resetAllMocks();
  mediaApi.getImportInfo.mockResolvedValue({ isPublic: false, target: 'x' });
  endWith('one', { [A]: 'imported', [B]: 'imported', [C]: 'imported' });
  catalogApi.getEntities.mockResolvedValue({ items: [] });
  catalogApi.getEntitiesByRefs.mockImplementation(async ({ entityRefs }) => ({
    items: entityRefs.map(() => entity),
  }));
});

const render = (
  files: MediaImportFile[] = objects,
  isRestricted?: boolean,
  workflowIds?: string[],
) =>
  renderInTestApp(
    <TestApiProvider
      apis={[
        [mediaApiRef, mediaApi as any],
        [catalogApiRef, catalogApi as any],
        [
          identityApiRef,
          {
            getBackstageIdentity: async () => ({
              userEntityRef: 'user:default/jane',
              ownershipEntityRefs: ['user:default/jane'],
            }),
          } as any,
        ],
      ]}
    >
      <ImportAssetsDialog
        entity={entity}
        objects={files}
        isRestricted={isRestricted}
        workflowIds={workflowIds}
        onDone={onDone}
        onClose={onClose}
      />
    </TestApiProvider>,
    {
      mountedRoutes: {
        '/catalog/:namespace/:kind/:name': entityRouteRef,
        '/media/imports': importsRouteRef,
      },
    },
  );

const submit = async () =>
  userEvent.click(await screen.findByRole('button', { name: 'Import' }));

describe('ImportAssetsDialog', () => {
  it.each([
    [undefined, false, undefined],
    [true, false, { readers: ['user:default/jane'] }],
    // Those have to be for everyone.
    [true, true, undefined],
  ])(
    'with isRestricted %p and a public bucket %p starts with access %p',
    async (isRestricted, isPublic, access) => {
      mediaApi.getImportInfo.mockResolvedValue({ isPublic, target: 'x' });
      await render(objects.slice(0, 1), isRestricted);
      await submit();
      await waitFor(() => expect(requests()).toHaveLength(1));
      expect(requests()[0].sharing.access).toEqual(access);
    },
  );

  it('asks for the workflows that are ticked, and never for automatic ones', async () => {
    const types = ['image', 'video'];
    mediaApi.getImportInfo.mockResolvedValue({
      ...{ isPublic: false, target: 'x' },
      workflows: [
        { id: 'thumbnail', title: 'Thumbnail', types, isAutomatic: true },
        { id: 'metadata', title: 'Metadata', types },
        { id: 'proxy', title: 'Proxy', types: ['video'] },
      ],
    });
    await render(objects, false, ['thumbnail', 'metadata']);
    expect(
      await screen.findByRole('checkbox', { name: /Proxy.*For 2 of 3 files/ }),
    ).not.toBeChecked();
    await submit();
    await waitFor(() => expect(requests()).toHaveLength(1));
    expect(requests()[0].workflows).toEqual(['metadata']);
  });

  it('imports all files with one request', async () => {
    await render();
    await userEvent.type(
      await screen.findByRole('textbox', { name: 'Tags' }),
      'drone',
    );
    expect(screen.queryByRole('textbox', { name: 'Title' })).toBeNull();
    expect(
      within(screen.getByRole('list', { name: 'Files' })).getAllByRole(
        'listitem',
      ),
    ).toHaveLength(3);
    await submit();
    expect(await screen.findByText('Imported 3 files')).toBeVisible();
    expect(requests()).toEqual([
      {
        bucket: 'resource:default/raw',
        files: [
          { path: A, title: 'a one' },
          { path: B, title: 'b two' },
          { path: C, title: 'c' },
        ],
        details: { tags: ['drone'] },
        sharing: { owner: 'user:default/jane' },
      },
    ]);
    // When it starts, and when it is done.
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(2));
    expect(onDone).toHaveBeenLastCalledWith(objects);
    expect(await screen.findByRole('link', { name: 'a-one' })).toHaveAttribute(
      'href',
      '/catalog/default/mediaasset/a-one',
    );
    expect(
      screen.queryByRole('button', { name: 'Try the rest again' }),
    ).toBeNull();
  });

  it('takes the title, time and relations that a file comes with', async () => {
    const camera = 'resource:default/front-door';
    await render([
      {
        key: 'ring/1.mp4',
        title: 'Front door: person',
        capturedAt: '2026-12-29T14:05:00Z',
        relatedTo: [camera],
      },
      { key: 'ring/b_two.mp4' },
    ]);
    const list = within(await screen.findByRole('list', { name: 'Files' }));
    expect(list.getByText('Front door: person')).toBeVisible();
    expect(list.getByText(/1\.mp4.*2026/)).toBeVisible();
    expect(await list.findByText('front-door')).toBeVisible();
    await submit();
    await waitFor(() => expect(requests()).toHaveLength(1));
    expect(requests()[0].files).toEqual([
      {
        path: 'ring/1.mp4',
        title: 'Front door: person',
        capturedAt: '2026-12-29T14:05:00Z',
        relatedTo: [camera],
      },
      { path: 'ring/b_two.mp4', title: 'b two' },
    ]);
  });

  it('tries only the rest again, with the same values', async () => {
    mediaApi.startImportJob.mockReset();
    endWith('one', { [A]: 'failed', [B]: 'imported', [C]: 'skipped' });
    await render();
    await userEvent.type(
      await screen.findByRole('textbox', { name: 'Tags' }),
      'drone',
    );
    await submit();
    expect(await screen.findByText('Imported 1 file')).toBeVisible();
    expect(screen.getByText('Could not import 1 file')).toBeVisible();
    expect(await screen.findByText('a_one.mov: No space')).toBeVisible();
    expect(screen.getByText('Stopped before 1 file')).toBeVisible();

    await userEvent.click(
      await screen.findByRole('button', { name: 'Try the rest again' }),
    );
    expect(onDone).toHaveBeenLastCalledWith([objects[1]]);
    expect(screen.getByRole('textbox', { name: 'Tags' })).toHaveValue('drone');
    endWith('two', { [A]: 'imported', [C]: 'imported' });
    await submit();
    expect(await screen.findByText('Imported 2 files')).toBeVisible();
    expect(requests()[1].files.map(({ path }: any) => path)).toEqual([A, C]);
  });

  it('can be closed while the import goes on, or stop it', async () => {
    const running = job({ state: 'running', total: 2, imported: 1 });
    mediaApi.startImportJob.mockReset();
    mediaApi.startImportJob.mockResolvedValue(running);
    mediaApi.getImportJob.mockResolvedValue(running);
    await render();
    await submit();
    expect(await screen.findByText('1 of 2 files done…')).toBeVisible();
    expect(screen.getByText(/Another import has 1 file/)).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'See all your imports' }),
    ).toHaveAttribute('href', '/media/imports');
    expect(onDone).toHaveBeenCalledWith(objects);
    mediaApi.getImportJob.mockResolvedValue({ ...running, isStopping: true });
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(mediaApi.stopImportJob).toHaveBeenCalledWith('one');
    expect(await screen.findByText('Stopping after this file…')).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });

  it('keeps the form if the import can not start', async () => {
    mediaApi.startImportJob.mockReset();
    mediaApi.startImportJob.mockRejectedValue(new Error('Not now'));
    await render();
    await submit();
    expect(await screen.findByText('Not now')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Import' })).toBeVisible();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('says why nothing can be imported', async () => {
    mediaApi.getImportInfo.mockRejectedValue(new Error('Set the bucket'));
    await render();
    expect(await screen.findByText('Set the bucket')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
  });
});
