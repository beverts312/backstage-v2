import { identityApiRef } from '@backstage/frontend-plugin-api';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mediaApiRef } from '../../api';
import { ImportAssetDialog } from './ImportAssetDialog';

const entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { name: 'raw' },
  spec: { type: 'bucket' },
};
const jane = {
  apiVersion: 'v1',
  kind: 'User',
  metadata: { name: 'jane', title: 'Jane' },
};
const RESULT = {
  entityRef: 'mediaasset:default/beach-at-dawn',
  source: 'resource:default/library: assets/beach-at-dawn/asset.yaml',
};
const WORKFLOWS = [
  { id: 'proxy', title: 'Generate proxy', types: ['image', 'video'] },
  {
    id: 'metadata',
    title: 'Extract metadata',
    types: ['image', 'video', 'audio'],
  },
];
const mediaApi = {
  getImportInfo: jest.fn(),
  importAsset: jest.fn(),
  startWorkflow: jest.fn(),
};
const catalogApi = {
  getEntities: jest.fn(),
  getEntityByRef: jest.fn(),
  getEntitiesByRefs: jest.fn(),
};
const onClose = jest.fn();

beforeEach(() => {
  jest.resetAllMocks();
  mediaApi.getImportInfo.mockResolvedValue({
    isPublic: false,
    target: 'resource:default/library: assets/<name>/asset.yaml',
  });
  mediaApi.importAsset.mockResolvedValue(RESULT);
  catalogApi.getEntities.mockImplementation(async ({ filter }) => ({
    items: filter.kind.includes('User') ? [jane] : [],
  }));
  catalogApi.getEntityByRef.mockResolvedValue(jane);
});

const render = (key = 'day 1/beach_at-dawn.mov') =>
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
      <ImportAssetDialog
        entity={entity}
        object={{
          key,
          size: 5,
          updated: '2026-12-01T00:00:00Z',
        }}
        onClose={onClose}
      />
    </TestApiProvider>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );

describe('ImportAssetDialog', () => {
  it('imports a file with a title from its name, owned by the user', async () => {
    await render();
    const title = await screen.findByRole('textbox', { name: 'Title' });
    expect(title).toHaveValue('beach at dawn');
    expect(
      screen.getByText(/YAML goes to resource:default\/library/),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Import' }));
    expect(mediaApi.importAsset).toHaveBeenCalledWith({
      bucket: 'resource:default/raw',
      path: 'day 1/beach_at-dawn.mov',
      details: { title: 'beach at dawn', tags: [] },
      sharing: { owner: 'user:default/jane' },
    });
    expect(await screen.findByText('Imported')).toBeVisible();
    expect(
      await screen.findByRole(
        'link',
        { name: 'Open beach-at-dawn' },
        { timeout: 4000 },
      ),
    ).toHaveAttribute('href', '/catalog/default/mediaasset/beach-at-dawn');
  });

  it('runs only the chosen workflows, once the catalog has the asset', async () => {
    mediaApi.getImportInfo.mockResolvedValue({
      ...{ isPublic: false, target: 'x', workflows: WORKFLOWS },
    });
    catalogApi.getEntitiesByRefs.mockResolvedValueOnce({ items: [undefined] });
    catalogApi.getEntitiesByRefs.mockResolvedValue({ items: [jane] });
    await render();
    const proxy = await screen.findByRole('checkbox', {
      name: /Generate proxy/,
    });
    expect(proxy).not.toBeChecked();
    await userEvent.click(proxy);
    await userEvent.click(screen.getByRole('button', { name: 'Import' }));
    expect(
      await screen.findByText(/^1 workflow run will start once/),
    ).toBeVisible();
    expect(mediaApi.startWorkflow).not.toHaveBeenCalled();
    expect(
      await screen.findByText('Started 1 workflow run', {}, { timeout: 6000 }),
    ).toBeVisible();
    expect(mediaApi.startWorkflow.mock.calls).toEqual([
      [expect.objectContaining({ name: 'beach-at-dawn' }), 'proxy'],
    ]);
  }, 15_000);

  it('starts them too if the dialog is closed before', async () => {
    mediaApi.getImportInfo.mockResolvedValue({
      ...{ isPublic: false, target: 'x', workflows: WORKFLOWS },
    });
    catalogApi.getEntitiesByRefs.mockResolvedValue({ items: [jane] });
    const { unmount } = await render();
    await userEvent.click(
      await screen.findByRole('checkbox', { name: /Extract metadata/ }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Import' }));
    await screen.findByText(/^1 workflow run will start once/);
    unmount();
    await waitFor(() => expect(mediaApi.startWorkflow).toHaveBeenCalled(), {
      timeout: 4000,
    });
  });

  it('leaves automatic ones to the backend', async () => {
    mediaApi.getImportInfo.mockResolvedValue({
      ...{ isPublic: false, target: 'x' },
      workflows: [{ ...WORKFLOWS[0], isAutomatic: true }, WORKFLOWS[1]],
    });
    await render();
    const list = await screen.findByRole('list', {
      name: 'Runs automatically',
    });
    expect(list).toHaveTextContent('Generate proxy');
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByText('Imported')).toBeVisible();
    expect(screen.queryByText(/don't close or reload/)).toBeNull();
    await screen.findByRole('link', { name: /^Open/ }, { timeout: 4000 });
    expect(mediaApi.startWorkflow).not.toHaveBeenCalled();
  });

  it.each([
    ['song.mp3', ['Extract metadata']],
    ['logo.svg', []],
  ])('only offers what can work with %s', async (key, titles) => {
    mediaApi.getImportInfo.mockResolvedValue({
      ...{ isPublic: false, target: 'x', workflows: WORKFLOWS },
    });
    await render(key);
    await screen.findByRole('textbox', { name: 'Title' });
    expect(
      WORKFLOWS.map(({ title }) => title).filter(title =>
        screen.queryByRole('checkbox', { name: new RegExp(title) }),
      ),
    ).toEqual(titles);
  });

  it('warns about a public bucket, and keeps the form if it fails', async () => {
    mediaApi.getImportInfo.mockResolvedValue({ isPublic: true, target: 'x' });
    mediaApi.importAsset.mockRejectedValue(new Error('No space'));
    await render();
    expect(await screen.findByText('This bucket is public')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Import' }));
    expect(await screen.findByText('No space')).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Title' })).toBeVisible();
  });

  it('says why nothing can be imported', async () => {
    mediaApi.getImportInfo.mockRejectedValue(new Error('Set the bucket'));
    await render();
    expect(await screen.findByText('Set the bucket')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Close' }).at(-1)!,
    );
    expect(onClose).toHaveBeenCalled();
  });
});
