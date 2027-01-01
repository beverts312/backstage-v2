import { Entity } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { identityApiRef } from '@backstage/frontend-plugin-api';
import {
  AsyncEntityProvider,
  catalogApiRef,
} from '@backstage/plugin-catalog-react';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { mediaApiRef } from '../../api';
import { EditAssetButton } from './EditAssetButton';

const entity = (etag: string, spec: object = {}): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: { name: 'film', namespace: 'default', title: 'Shown title', etag },
  spec: spec as Entity['spec'],
});
const other = (kind: string, name: string, title: string): Entity => ({
  apiVersion: 'x/v1',
  kind,
  metadata: { name, namespace: 'default', title },
});
const OTHERS = [
  other('User', 'jane', 'Jane'),
  other('User', 'sam', 'Sam'),
  other('Group', 'studio', 'Studio'),
  other('System', 'summer', 'Summer film'),
];
const INFO = {
  isEditable: true as const,
  version: 'v1',
  canShare: true,
  source: 'acme/catalog: media/film.yaml',
  details: { title: 'Film', tags: ['drone'], system: 'system:default/summer' },
  relatedTo: [] as string[],
  sharing: {
    owner: 'group:default/studio',
    access: { editors: ['user:default/sam'], admins: ['user:default/gone'] },
  },
};

const mediaApi = { getEditInfo: jest.fn(), updateAsset: jest.fn() };
const catalogApi = {
  getEntities: jest.fn(),
  getEntityByRef: jest.fn(),
  getEntitiesByRefs: jest.fn(),
  queryEntities: jest.fn(),
};
const refresh = jest.fn();

beforeEach(() => {
  jest.resetAllMocks();
  mediaApi.getEditInfo.mockResolvedValue(INFO);
  mediaApi.updateAsset.mockResolvedValue({ changed: ['title'] });
  catalogApi.getEntities.mockImplementation(async ({ filter }) => ({
    items: OTHERS.filter(({ kind }) => filter.kind.includes(kind)),
  }));
  catalogApi.getEntityByRef
    .mockResolvedValueOnce(entity('1'))
    .mockResolvedValue(entity('2'));
});

const render = (
  result: AuthorizeResult = AuthorizeResult.ALLOW,
  spec: object = {},
) =>
  renderInTestApp(
    <SWRConfig value={{ provider: () => new Map() }}>
      <TestApiProvider
        apis={[
          [mediaApiRef, mediaApi as any],
          [catalogApiRef, catalogApi as any],
          [permissionApiRef, { authorize: async () => ({ result } as any) }],
          [
            identityApiRef,
            {
              getBackstageIdentity: async () => ({
                ownershipEntityRefs: [
                  'user:default/jane',
                  'group:default/studio',
                ],
              }),
            } as any,
          ],
        ]}
      >
        <AsyncEntityProvider
          entity={entity('1', spec)}
          loading={false}
          refresh={refresh}
        >
          <EditAssetButton />
        </AsyncEntityProvider>
      </TestApiProvider>
    </SWRConfig>,
  );

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const click = (name: string | RegExp) => userEvent.click(button(name));
const textbox = (name: string) => screen.getByRole('textbox', { name });

async function open() {
  await userEvent.click(
    await screen.findByRole('button', { name: 'Edit asset' }),
  );
}
async function openForm() {
  await open();
  await screen.findByRole('textbox', { name: 'Title' });
}
async function type(name: string, value: string) {
  await userEvent.clear(textbox(name));
  await userEvent.type(textbox(name), value);
}
/** Chooses, or takes out, someone in a list. */
async function choose(list: RegExp, name: string) {
  await click(list);
  await userEvent.click(await screen.findByRole('option', { name }));
  // One where only one can be chosen is closed by now.
  if (screen.queryByRole('listbox')) {
    await userEvent.keyboard('{Escape}');
  }
}

const failure = (status: number, message: string) =>
  ResponseError.fromResponse({
    status,
    statusText: 'x',
    headers: new Headers({ 'content-type': 'application/json' }),
    text: async () =>
      JSON.stringify({
        error: { name: 'Error', message },
        response: { statusCode: status },
      }),
  } as any);

describe('EditAssetButton', () => {
  it('is not there for others', async () => {
    await render(AuthorizeResult.DENY);
    await waitFor(() => expect(screen.queryByRole('button')).toBeNull());
  });

  it('saves everything as it is in the form, and waits for the catalog', async () => {
    await render();
    await openForm();
    expect(screen.getByText('acme/catalog: media/film.yaml')).toBeVisible();
    await type('Title', 'New title');
    await type('Tags', 'drone, , sea');
    await choose(/System/, 'None');
    await choose(/Editors/, 'Jane');
    await click('Save');
    expect(mediaApi.updateAsset).toHaveBeenCalledWith(
      { namespace: 'default', name: 'film' },
      'v1',
      {
        details: { title: 'New title', tags: ['drone', 'sea'] },
        relatedTo: [],
        location: null,
        sharing: {
          owner: 'group:default/studio',
          access: {
            editors: ['user:default/sam', 'user:default/jane'],
            admins: ['user:default/gone'],
          },
        },
      },
    );
    expect(await screen.findByText('Saved')).toBeVisible();
    await waitFor(() => expect(refresh).toHaveBeenCalled(), { timeout: 4000 });
    expect(screen.queryByRole('dialog')).toBeNull();
    // The wait alone can take 4 of the default 5 seconds.
  }, 20_000);

  it('relates it to entities that it finds in the catalog', async () => {
    mediaApi.getEditInfo.mockResolvedValue({
      ...INFO,
      relatedTo: ['place:default/house', 'user:people/hidden'],
    });
    catalogApi.getEntitiesByRefs.mockResolvedValue({
      items: [other('Place', 'house', 'Our house'), undefined],
    });
    catalogApi.queryEntities.mockResolvedValue({
      items: [other('Place', 'cabin', 'Cabin')],
    });
    await render();
    await openForm();
    const chosen = screen.getByRole('grid', {
      name: 'Chosen related entities',
    });
    const house = await within(chosen).findByRole('row', {
      name: 'Our house (place)',
    });
    expect(within(chosen).getByRole('row', { name: 'hidden' })).toBeVisible();

    await userEvent.type(
      screen.getByRole('combobox', { name: /Related to/ }),
      'cab',
    );
    await userEvent.click(
      await screen.findByRole('option', { name: 'Cabin (place)' }),
    );
    expect(
      await within(chosen).findByRole('row', { name: 'Cabin (place)' }),
    ).toBeVisible();
    await userEvent.click(within(house).getByRole('button'));
    await click('Save');
    expect(mediaApi.updateAsset.mock.calls[0][2].relatedTo).toEqual([
      'user:people/hidden',
      'place:default/cabin',
    ]);
  });

  it('sets a location, and refuses what is none', async () => {
    await render();
    await openForm();
    for (const wrong of ['Denver', '39.7', '91, 0', '0, 181', '1, 2, 3']) {
      await type('Location', wrong);
      await click('Save');
      expect(textbox('Location')).toHaveFocus();
      expect(textbox('Location')).toHaveAccessibleDescription(/Must be a lat/);
    }
    expect(mediaApi.updateAsset).not.toHaveBeenCalled();
    await type('Location', ' 0, -104.9903 ');
    await click('Save');
    expect(mediaApi.updateAsset.mock.calls[0][2].location).toEqual({
      latitude: 0,
      longitude: -104.9903,
    });
  }, 20_000);

  it('keeps a location that was set by hand, and says what the file has', async () => {
    mediaApi.getEditInfo.mockResolvedValue({
      ...INFO,
      location: { latitude: 1e-7, longitude: 2 },
    });
    await render(AuthorizeResult.ALLOW, {
      type: 'image',
      owner: 'group:default/studio',
      files: [
        { role: 'original', store: 'nas', path: 'a', mimeType: 'image/png' },
      ],
      metadata: { location: { latitude: 3, longitude: -4, altitude: 5 } },
    });
    await openForm();
    expect(textbox('Location')).toHaveValue('1e-7, 2');
    expect(screen.getByText(/The file says 3° N, 4° W/)).toHaveTextContent(
      /doesn't hide/,
    );
    await click('Save');
    expect(mediaApi.updateAsset.mock.calls[0][2].location).toEqual({
      latitude: 1e-7,
      longitude: 2,
    });
  });

  it('can take out the location that was set by hand', async () => {
    mediaApi.getEditInfo.mockResolvedValue({
      ...INFO,
      location: { latitude: 1, longitude: 2 },
    });
    await render(AuthorizeResult.ALLOW, {
      type: 'image',
      owner: 'group:default/studio',
      files: [
        { role: 'original', store: 'nas', path: 'a', mimeType: 'image/png' },
      ],
      metadata: { location: { latitude: 3, longitude: -4 } },
    });
    await openForm();
    await click('Use the location from the file');
    expect(textbox('Location')).toHaveValue('');
    expect(textbox('Location')).toHaveAttribute('placeholder', '3, -4');
    await click('Save');
    expect(mediaApi.updateAsset.mock.calls[0][2].location).toBeNull();
  });

  it('closes at once if nothing is different', async () => {
    mediaApi.updateAsset.mockResolvedValue({ changed: [] });
    await render();
    await openForm();
    await click('Save');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('shows what the asset is called if its YAML has no title', async () => {
    mediaApi.getEditInfo.mockResolvedValue({
      ...INFO,
      details: { tags: [] },
    });
    await render();
    await openForm();
    expect(textbox('Title')).toHaveValue('');
    expect(textbox('Title')).toHaveAttribute('placeholder', 'Shown title');
  });

  it('restricts who can view it only once someone is chosen', async () => {
    await render();
    await openForm();
    expect(screen.queryByRole('button', { name: /Viewers/ })).toBeNull();
    await userEvent.click(screen.getByRole('radio', { name: /Only those/ }));
    await click('Save');
    expect(
      await screen.findByText('Choose someone, or let everyone view it'),
    ).toBeVisible();
    expect(mediaApi.updateAsset).not.toHaveBeenCalled();
    await choose(/Viewers/, 'Sam');
    await click('Save');
    expect(
      mediaApi.updateAsset.mock.calls[0][2].sharing.access.readers,
    ).toEqual(['user:default/sam']);
  });

  it('says what is wrong, and goes there', async () => {
    await render();
    await openForm();
    await type('Tags', 'No Way');
    await click('Save');
    expect(textbox('Tags')).toHaveFocus();
    expect(textbox('Tags')).toHaveAccessibleDescription(/Must have only a-z/);
    expect(mediaApi.updateAsset).not.toHaveBeenCalled();
  });

  it('warns those who would shut themselves out', async () => {
    await render();
    await openForm();
    const warning = () => screen.queryByText("You won't be able to undo this");
    expect(warning()).toBeNull();
    await choose(/Owner/, 'Sam');
    expect(await screen.findByText(/be able to undo this/)).toBeVisible();
    await choose(/Admins/, 'Jane');
    await waitFor(() => expect(warning()).toBeNull());
  });

  it('tells people with the same name apart', async () => {
    catalogApi.getEntities.mockResolvedValue({
      items: [...OTHERS, other('User', 'jane2', 'Jane')],
    });
    await render();
    await openForm();
    await click(/Admins/);
    const options = await screen.findAllByRole('option');
    expect(options.map(option => option.textContent)).toEqual(
      expect.arrayContaining([
        'Jane, user:default/jane',
        'Jane, user:default/jane2',
        'Sam',
        // Not in the catalog.
        'gone, user:default/gone',
      ]),
    );
  });

  it('gives editors only the details', async () => {
    mediaApi.getEditInfo.mockResolvedValue({ ...INFO, canShare: false });
    await render();
    await openForm();
    expect(screen.queryByRole('button', { name: /Owner/ })).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();
    await click('Save');
    expect(mediaApi.updateAsset.mock.calls[0][2]).not.toHaveProperty('sharing');
  });

  it('keeps what was typed after a conflict, until it is discarded', async () => {
    mediaApi.updateAsset.mockRejectedValue(
      await failure(409, 'Someone else changed this asset in the meantime'),
    );
    await render();
    await openForm();
    await type('Title', 'Mine');
    await click('Save');
    expect(await screen.findByText(/Someone else changed/)).toBeVisible();
    expect(textbox('Title')).toHaveValue('Mine');
    mediaApi.getEditInfo.mockResolvedValue({
      ...INFO,
      version: 'v2',
      details: { title: 'Theirs', tags: [] },
    });
    await click('Discard mine and load again');
    await waitFor(() => expect(textbox('Title')).toHaveValue('Theirs'));
    expect(screen.queryByText(/Someone else changed/)).toBeNull();
  });

  it('shows why it could not save, and lets them try again', async () => {
    mediaApi.updateAsset.mockRejectedValueOnce(
      await failure(400, 'Nobody could manage this asset then'),
    );
    await render();
    await openForm();
    await click('Save');
    expect(await screen.findByText(/Nobody could manage/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /Discard/ })).toBeNull();
    await click('Save');
    expect(mediaApi.updateAsset).toHaveBeenCalledTimes(2);
  });

  it('says where to change YAML that Backstage cannot write to', async () => {
    mediaApi.getEditInfo.mockResolvedValue({
      isEditable: false,
      source: 'https://git.example/film.yaml',
      url: 'https://git.example/film.yaml',
      problem: 'It has a mistake.',
    });
    await render();
    await open();
    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByRole('link', { name: /film\.yaml/ }),
    ).toHaveAttribute('href', 'https://git.example/film.yaml');
    expect(within(dialog).getByText('It has a mistake.')).toBeVisible();
    expect(within(dialog).queryByRole('button', { name: 'Save' })).toBeNull();
  });
});
