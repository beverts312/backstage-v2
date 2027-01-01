import { Entity } from '@backstage/catalog-model';
import { identityApiRef } from '@backstage/frontend-plugin-api';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation } from 'react-router-dom';
import { SWRConfig } from 'swr';
import { mediaApiRef } from '../../api';
import { CollectionsTab } from './CollectionsTab';

const entity = (
  kind: string,
  name: string,
  title: string,
  spec: object = {},
): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind,
  metadata: { name, namespace: 'default', title },
  spec: { owner: 'group:default/studio', ...spec },
});
const collection = (name: string, title: string, spec?: object) =>
  entity('MediaCollection', name, title, spec);
const asset = (name: string, ...collections: string[]) =>
  entity('MediaAsset', name, name, {
    relatedTo: collections.map(c => `mediacollection:default/${c}`),
  });
const ENTITIES = [
  collection('work', 'Work', { access: { readers: ['user:default/jane'] } }),
  collection('empty', 'Empty'),
  collection('beach', 'Beach'),
  asset('a', 'beach', 'work'),
  asset('b', 'beach'),
];

const mediaApi = { createCollection: jest.fn() };
beforeEach(() => jest.resetAllMocks());

const Path = () => <p data-testid="path">{useLocation().pathname}</p>;

function render(
  options: {
    catalogApi?: object;
    entities?: Entity[];
    result?: AuthorizeResult;
  } = {},
) {
  const { entities = ENTITIES, result = AuthorizeResult.ALLOW } = options;
  return renderInTestApp(
    <SWRConfig value={{ provider: () => new Map() }}>
      <TestApiProvider
        apis={[
          [mediaApiRef, mediaApi as any],
          [
            catalogApiRef,
            (options.catalogApi ?? catalogApiMock({ entities })) as any,
          ],
          [permissionApiRef, { authorize: async () => ({ result } as any) }],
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
        <CollectionsTab />
        <Path />
      </TestApiProvider>
    </SWRConfig>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );
}
const cards = async () =>
  within(await screen.findByRole('list', { name: 'Collections' }))
    .getAllByRole('listitem')
    .map(item => item.textContent);

describe('CollectionsTab', () => {
  it('shows each collection with its number of assets, and links to it', async () => {
    await render();
    await screen.findByText('2 assets');
    expect(await cards()).toEqual([
      'Beach2 assets',
      'Empty0 assets',
      'Work1 asset · Restricted',
    ]);
    expect(screen.getByRole('link', { name: 'Beach' })).toHaveAttribute(
      'href',
      '/catalog/default/mediacollection/beach',
    );
  });

  it('shows more on request', async () => {
    const entities = Array.from({ length: 25 }, (_, i) =>
      collection(`c${i}`, `Trip ${i}`),
    );
    await render({ entities });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Show more (1)' }),
    );
    await waitFor(async () => expect(await cards()).toHaveLength(25));
  });

  it('says that there are none', async () => {
    await render({ entities: [] });
    expect(
      await screen.findByText('There are no collections that you can see yet.'),
    ).toBeInTheDocument();
  });

  it('says that the catalog fails, and tries again', async () => {
    const catalogApi = catalogApiMock({ entities: ENTITIES });
    const getEntities = jest
      .spyOn(catalogApi, 'getEntities')
      .mockRejectedValueOnce(new Error('down'));
    await render({ catalogApi });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "The collections can't be loaded right now",
    );
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await cards()).toHaveLength(3);
    expect(getEntities).toHaveBeenCalledTimes(2);
  });

  it('shows them without numbers if only those fail', async () => {
    const catalogApi = catalogApiMock({ entities: ENTITIES });
    jest
      .spyOn(catalogApi, 'getEntityFacets')
      .mockRejectedValue(new Error('down'));
    await render({ catalogApi });
    expect(await cards()).toEqual(['Beach', 'Empty', 'WorkRestricted']);
  });

  it('lets only those who may create one', async () => {
    await render({ result: AuthorizeResult.DENY });
    await cards();
    expect(screen.queryByRole('button', { name: 'New collection' })).toBeNull();
  });
});

describe('NewCollectionDialog', () => {
  it('creates one with only the keyboard, and opens its page', async () => {
    const entities = [collection('beach', 'Beach')];
    const catalogApi = catalogApiMock({ entities });
    jest
      .spyOn(catalogApi, 'getEntityByRef')
      .mockResolvedValue(collection('trip', 'Trip'));
    mediaApi.createCollection.mockResolvedValue({
      entityRef: 'mediacollection:default/trip',
      source: 'x',
    });
    await render({ catalogApi });
    (await screen.findByRole('button', { name: 'New collection' })).focus();
    await userEvent.keyboard('{Enter}');
    const title = await screen.findByRole('textbox', { name: /Title/ });
    title.focus();

    // Nothing is sent without a title, and the focus goes back to it.
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByText('Must have a title')).toBeInTheDocument();
    expect(title).toHaveFocus();
    expect(mediaApi.createCollection).not.toHaveBeenCalled();

    await userEvent.keyboard('Trip{Tab}By the sea');
    title.focus();
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByText('Created')).toBeInTheDocument();
    expect(mediaApi.createCollection).toHaveBeenCalledWith({
      title: 'Trip',
      description: 'By the sea',
      sharing: { owner: 'user:default/jane' },
    });
    await waitFor(
      () =>
        expect(screen.getByTestId('path')).toHaveTextContent(
          '/catalog/default/mediacollection/trip',
        ),
      { timeout: 4000 },
    );
  }, 15_000);

  it('needs viewers if it is not for everyone, and says what failed', async () => {
    mediaApi.createCollection.mockRejectedValue(
      new Error('Set media.defaults.entityBucket in the app config'),
    );
    await render();
    await userEvent.click(
      await screen.findByRole('button', { name: 'New collection' }),
    );
    await userEvent.type(
      await screen.findByRole('textbox', { name: /Title/ }),
      'Trip',
    );
    await userEvent.click(screen.getByRole('radio', { name: /Only those/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(
      await screen.findByText('Choose someone, or let everyone view it'),
    ).toBeInTheDocument();
    expect(mediaApi.createCollection).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('radio', { name: /Everyone/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Create' }));
    expect(
      await screen.findByText(
        'Set media.defaults.entityBucket in the app config',
      ),
    ).toBeInTheDocument();
  }, 15_000);
});
