import { Entity } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import {
  EntityProvider,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { StorageObjectList } from '@beverts312/backstage-plugin-storage-common';
import {
  FolderAction,
  ObjectAction,
} from '@beverts312/backstage-plugin-storage-react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { StorageApi, storageApiRef } from '../api';
import { ObjectsContent } from './ObjectsContent';

jest.mock('@backstage/plugin-auth-react', () => ({
  useCookieAuthRefresh: () => ({ status: 'success', data: {} }),
}));

const bucket = { namespace: 'default', name: 'files' };
const entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: bucket,
  spec: { type: 'bucket', vendor: 'google', externalId: 'acme-files' },
};
const object = (key: string, size = 1500) => ({
  key,
  size,
  updated: '2026-12-01T00:00:00.000Z',
});
const page = (more: Partial<StorageObjectList> = {}): StorageObjectList => ({
  folders: [],
  objects: [],
  maxUploadBytes: 10,
  ...more,
});
const failure = async (status: number, message: string) => {
  throw await ResponseError.fromResponse(
    new Response(
      JSON.stringify({
        error: { name: 'E', message },
        response: { statusCode: status },
      }),
      {
        status,
        headers: { 'Content-Type': 'application/json' },
      },
    ),
  );
};

async function render(
  api: Partial<StorageApi> = {},
  allowed = ['read', 'write', 'delete'],
  actions?: ObjectAction[],
  shown: Entity = entity,
  folderActions?: FolderAction[],
) {
  const storageApi = {
    listObjects: jest.fn(async (_: unknown, folder: string) =>
      folder
        ? page({ objects: [object(`${folder}inner.txt`)] })
        : page({ folders: ['docs/', '//'], objects: [object('top.txt')] }),
    ),
    getDownloadUrl: jest.fn(async () => 'http://test/file'),
    uploadObject: jest.fn(async () => {}),
    deleteObject: jest.fn(async () => {}),
    ...api,
  };
  await renderInTestApp(
    <SWRConfig value={{ provider: () => new Map() }}>
      <TestApiProvider
        apis={[
          [storageApiRef, storageApi],
          [
            permissionApiRef,
            {
              authorize: async ({ permission }) => ({
                result: allowed.includes(permission.name.split('.').pop()!)
                  ? AuthorizeResult.ALLOW
                  : AuthorizeResult.DENY,
              }),
            },
          ],
          mockApis.config(),
        ]}
      >
        <EntityProvider entity={shown}>
          <ObjectsContent actions={actions} folderActions={folderActions} />
        </EntityProvider>
      </TestApiProvider>
    </SWRConfig>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );
  return storageApi;
}

const choose = async (file: File) => {
  await screen.findByRole('button', { name: 'Upload' });
  await userEvent.upload(screen.getByLabelText('File to upload'), file);
  return within(await screen.findByRole('dialog'));
};

describe('ObjectsContent', () => {
  it('only reads a mounted file system', async () => {
    await render({}, undefined, undefined, {
      ...entity,
      spec: {
        ...{ type: 'filesystem', server: 'nas' },
        mounts: [{ by: 'component:default/app', path: '/media' }],
      },
    });
    expect(await screen.findByText('top.txt')).toBeInTheDocument();
    expect(screen.getByText(/File system/)).toHaveTextContent(/on nas/);
    expect(
      screen.getByRole('button', { name: 'Download top.txt' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Upload' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull();
  });

  it('goes into folders and back', async () => {
    const { listObjects } = await render();
    const row = await screen.findByRole('row', { name: /top\.txt/ });
    expect(row).toHaveTextContent('1.5 kB');
    expect(screen.getByText(/can't be opened here/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'docs' }));
    expect(await screen.findByText('inner.txt')).toBeInTheDocument();
    expect(screen.queryByText('top.txt')).toBeNull();
    expect(listObjects).toHaveBeenLastCalledWith(bucket, 'docs/', undefined);

    const crumbs = within(screen.getByRole('navigation', { name: 'Folders' }));
    expect(crumbs.getByText('docs')).toHaveAttribute('aria-current', 'page');
    await userEvent.click(crumbs.getByRole('button', { name: 'acme-files' }));
    expect(await screen.findByText('top.txt')).toBeInTheDocument();
  });

  it('shows the actions of other plugins for the objects they are for', async () => {
    const listObjects = jest.fn(async () =>
      page({ objects: [object('a.mov'), object('b.txt'), object('/c.mov')] }),
    );
    await render(
      { listObjects },
      ['read'],
      [
        {
          id: 'media/import',
          title: 'Import',
          filter: ({ key }, { metadata }) =>
            key.endsWith('.mov') && metadata.name === 'files',
          Dialog: ({ entity: of, object: { key }, onClose }) => (
            <div role="dialog">
              {of.metadata.name}: {key}
              <button onClick={onClose}>Close</button>
            </div>
          ),
        },
      ],
    );
    // Not for one that can't be opened either.
    const buttons = await screen.findAllByRole('button', { name: /^Import/ });
    expect(buttons.map(b => b.getAttribute('aria-label'))).toEqual([
      'Import a.mov',
    ]);
    await userEvent.click(buttons[0]);
    expect(screen.getByRole('dialog')).toHaveTextContent('files: a.mov');
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows the actions of other plugins for the open folder', async () => {
    await render({}, ['read'], undefined, undefined, [
      {
        ...{ id: 'media/scan', title: 'Scan' },
        Dialog: ({ folder, onClose }) => (
          <button onClick={onClose}>Close {folder}</button>
        ),
      },
    ]);
    await userEvent.click(await screen.findByRole('button', { name: 'docs' }));
    await userEvent.click(screen.getByRole('button', { name: 'Scan' }));
    await userEvent.click(screen.getByRole('button', { name: 'Close docs/' }));
    expect(screen.queryByRole('button', { name: /^Close/ })).toBeNull();
  });

  it('lets people select files for actions that take many', async () => {
    const listObjects = jest.fn(async (_: unknown, folder: string) =>
      folder
        ? page({ objects: [object('docs/d.mov')] })
        : page({
            folders: ['docs/'],
            objects: [object('a.mov'), object('b.txt'), object('c.mov')],
          }),
    );
    await render(
      { listObjects },
      ['read'],
      [
        {
          id: 'media/import',
          title: 'Import',
          filter: ({ key }) => key.endsWith('.mov'),
          Dialog: () => <div />,
          BulkDialog: ({ objects, onDone, onClose }) => (
            <div role="dialog">
              {objects.map(({ key }) => key).join()}
              <button
                onClick={() => {
                  onDone(objects.slice(0, 1));
                  onClose();
                }}
              >
                Finish
              </button>
            </div>
          ),
        },
      ],
    );
    const start = await screen.findByRole('button', {
      name: 'Import selected',
    });
    expect(start).toBeDisabled();
    const box = (name: RegExp) =>
      within(screen.getByRole('row', { name })).getByRole('checkbox');
    expect(box(/b\.txt/)).toBeDisabled();
    expect(box(/docs/)).toBeDisabled();

    await userEvent.click(screen.getByRole('checkbox', { name: 'Select all' }));
    expect(screen.getByText('2 selected')).toBeInTheDocument();
    await userEvent.click(start);
    expect(screen.getByRole('dialog')).toHaveTextContent('a.mov,c.mov');
    await userEvent.click(screen.getByRole('button', { name: 'Finish' }));
    expect(screen.getByText('1 selected')).toBeInTheDocument();
    expect(box(/a\.mov/)).not.toBeChecked();
    expect(box(/c\.mov/)).toBeChecked();

    // Nothing stays selected in another folder, or after coming back.
    await userEvent.click(screen.getByRole('button', { name: 'docs' }));
    await screen.findByText('d.mov');
    expect(screen.getByText('0 selected')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'acme-files' }));
    await screen.findByText('c.mov');
    expect(screen.getByText('0 selected')).toBeInTheDocument();
  });

  it('loads more pages', async () => {
    const listObjects = jest.fn(async (_b: unknown, _f: string, token = '') =>
      token
        ? page({ objects: [object('b')] })
        : page({ objects: [object('a')], nextPageToken: 'next' }),
    );
    await render({ listObjects });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Load more' }),
    );
    expect(await screen.findByText('b')).toBeInTheDocument();
    expect(screen.getByText('a')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('uploads a file, and asks before it replaces one', async () => {
    const uploadObject = jest.fn(
      async (_b, _k, _f, options?: { overwrite?: boolean }) =>
        options?.overwrite ? undefined : failure(409, 'exists'),
    );
    const { listObjects } = await render({ uploadObject });
    const file = new File(['x'], 'a.txt');
    const dialog = await choose(file);
    await userEvent.click(dialog.getByRole('button', { name: 'Upload' }));
    expect(uploadObject).toHaveBeenLastCalledWith(bucket, 'a.txt', file, {
      overwrite: false,
    });
    await userEvent.click(
      await dialog.findByRole('button', { name: 'Replace' }),
    );
    expect(uploadObject).toHaveBeenLastCalledWith(bucket, 'a.txt', file, {
      overwrite: true,
    });
    expect(await screen.findByText('The file is uploaded')).toBeInTheDocument();
    expect(listObjects).toHaveBeenCalledTimes(2);
  });

  it('asks again when the name is changed to a new one', async () => {
    const uploadObject = jest.fn(async () => failure(409, 'exists'));
    await render({ uploadObject });
    const dialog = await choose(new File(['x'], 'a.txt'));
    await userEvent.click(dialog.getByRole('button', { name: 'Upload' }));
    await dialog.findByRole('button', { name: 'Replace' });
    await userEvent.type(dialog.getByLabelText('Name'), '2');
    await userEvent.click(dialog.getByRole('button', { name: 'Upload' }));
    expect(uploadObject).toHaveBeenLastCalledWith(
      bucket,
      'a.txt2',
      expect.anything(),
      { overwrite: false },
    );
  });

  it('refuses a file that is too large', async () => {
    await render();
    const dialog = await choose(new File(['x'.repeat(11)], 'a.txt'));
    expect(dialog.getByRole('alert')).toHaveTextContent('too large');
    expect(dialog.getByRole('button', { name: 'Upload' })).toBeDisabled();
  });

  it('asks before it deletes a file, and says when that fails', async () => {
    const deleteObject = jest
      .fn(async () => {})
      .mockImplementationOnce(() => failure(503, 'No access'));
    await render({ deleteObject });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Delete top.txt' }),
    );
    const dialog = within(await screen.findByRole('dialog'));
    expect(deleteObject).not.toHaveBeenCalled();
    const confirm = dialog.getByRole('button', { name: 'Delete' });
    await userEvent.click(confirm);
    expect(await dialog.findByText('No access')).toBeInTheDocument();
    await userEvent.click(confirm);
    expect(deleteObject).toHaveBeenLastCalledWith(bucket, 'top.txt');
    expect(await screen.findByText('The file is deleted')).toBeInTheDocument();
  });

  it('downloads a file', async () => {
    const click = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});
    const { getDownloadUrl } = await render();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Download top.txt' }),
    );
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(getDownloadUrl).toHaveBeenCalledWith(bucket, 'top.txt');
    expect(click.mock.contexts[0]).toHaveProperty('href', 'http://test/file');
    click.mockRestore();
  });

  it('has nothing to change things with for those who may only read', async () => {
    await render({}, ['read']);
    expect(await screen.findByText('top.txt')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Upload' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull();
  });

  it('asks for nothing without permission', async () => {
    const { listObjects } = await render({}, []);
    expect(await screen.findByText(/don't have access/)).toBeInTheDocument();
    expect(listObjects).not.toHaveBeenCalled();
  });

  it("says why a bucket can't be used", async () => {
    await render({
      listObjects: () => failure(503, 'Backstage has no access'),
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Backstage has no access',
    );
    expect(screen.queryByRole('button', { name: 'Upload' })).toBeNull();
  });
});
