import { identityApiRef } from '@backstage/frontend-plugin-api';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mediaApiRef } from '../../api';
import { ImportAssetsDialog } from './ImportAssetsDialog';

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
  importAsset: jest.fn(),
  startWorkflow: jest.fn(),
};
const catalogApi = { getEntities: jest.fn(), getEntitiesByRefs: jest.fn() };
const onClose = jest.fn();
const onDone = jest.fn();
const paths = () => mediaApi.importAsset.mock.calls.map(([{ path }]) => path);

beforeEach(() => {
  jest.resetAllMocks();
  mediaApi.getImportInfo.mockResolvedValue({ isPublic: false, target: 'x' });
  mediaApi.importAsset.mockImplementation(async ({ details }) => ({
    entityRef: `mediaasset:default/${details.title.replace(' ', '-')}`,
    source: 'x',
  }));
  catalogApi.getEntities.mockResolvedValue({ items: [] });
  catalogApi.getEntitiesByRefs.mockImplementation(async ({ entityRefs }) => ({
    items: entityRefs.map(() => entity),
  }));
});

const render = () =>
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
        objects={objects}
        onDone={onDone}
        onClose={onClose}
      />
    </TestApiProvider>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );

const submit = async () =>
  userEvent.click(await screen.findByRole('button', { name: 'Import' }));

describe('ImportAssetsDialog', () => {
  it('imports each file with its own title and the same details', async () => {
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
    expect(mediaApi.importAsset.mock.calls.map(([request]) => request)).toEqual(
      ['a one', 'b two', 'c'].map((title, i) => ({
        bucket: 'resource:default/raw',
        path: objects[i].key,
        details: { title, tags: ['drone'] },
        sharing: { owner: 'user:default/jane' },
      })),
    );
    expect(onDone).toHaveBeenCalledWith(objects);
    expect(
      await screen.findByRole('link', { name: 'a-one' }, { timeout: 4000 }),
    ).toHaveAttribute('href', '/catalog/default/mediaasset/a-one');
  });

  it('goes on after a failure, and tries only the rest again', async () => {
    mediaApi.importAsset.mockRejectedValueOnce(new Error('No space'));
    await render();
    await userEvent.type(
      await screen.findByRole('textbox', { name: 'Tags' }),
      'drone',
    );
    await submit();
    expect(await screen.findByText('Imported 2 files')).toBeVisible();
    expect(screen.getByText('Could not import 1 file')).toBeVisible();
    expect(screen.getByText('a_one.mov: No space')).toBeVisible();
    expect(onDone).toHaveBeenCalledWith(objects.slice(1));

    await userEvent.click(
      screen.getByRole('button', { name: 'Try the rest again' }),
    );
    expect(screen.getByRole('textbox', { name: 'Tags' })).toHaveValue('drone');
    await submit();
    expect(await screen.findByText('Imported 3 files')).toBeVisible();
    expect(paths()).toEqual([...objects, objects[0]].map(({ key }) => key));
  });

  it('runs workflows on each new asset once, also when some are tried again', async () => {
    mediaApi.getImportInfo.mockResolvedValue({
      ...{ isPublic: false, target: 'x' },
      workflows: [
        {
          id: 'metadata',
          title: 'Extract metadata',
          types: ['image', 'video'],
        },
        { id: 'proxy', title: 'Generate proxy', types: ['video'] },
      ],
    });
    mediaApi.importAsset.mockRejectedValueOnce(new Error('No space'));
    mediaApi.startWorkflow.mockRejectedValueOnce(new Error('Not now'));
    await render();
    await userEvent.click(
      await screen.findByRole('checkbox', { name: /Extract metadata/ }),
    );
    await userEvent.click(
      screen.getByRole('checkbox', { name: /Proxy.*For 2 of 3 files/i }),
    );
    await submit();
    expect(
      await screen.findByText('Started 2 workflow runs', {}, { timeout: 5000 }),
    ).toBeVisible();
    expect(
      screen.getByText('Extract metadata on b-two: Not now'),
    ).toBeVisible();
    await userEvent.click(
      screen.getByRole('button', { name: 'Try the rest again' }),
    );
    await submit();
    expect(
      await screen.findByText('Started 4 workflow runs', {}, { timeout: 5000 }),
    ).toBeVisible();
    expect(
      mediaApi.startWorkflow.mock.calls.map(([{ name }, id]) => [name, id]),
    ).toEqual([
      ['b-two', 'metadata'],
      ['b-two', 'proxy'],
      ['c', 'metadata'],
      ['a-one', 'metadata'],
      ['a-one', 'proxy'],
    ]);
  }, 20_000);

  it('can be stopped', async () => {
    let finish = (_: object) => {};
    mediaApi.importAsset.mockReturnValueOnce(
      new Promise(resolve => {
        finish = resolve;
      }),
    );
    await render();
    await submit();
    expect(await screen.findByText('0 of 3 files done…')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Stop' }));
    finish({ entityRef: 'mediaasset:default/a-one', source: 'x' });
    expect(await screen.findByText('Imported 1 file')).toBeVisible();
    expect(screen.getByText('Stopped before 2 files')).toBeVisible();
    expect(paths()).toEqual([objects[0].key]);
  });

  it('says why nothing can be imported', async () => {
    mediaApi.getImportInfo.mockRejectedValue(new Error('Set the bucket'));
    await render();
    expect(await screen.findByText('Set the bucket')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
  });
});
