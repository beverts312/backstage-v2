import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import {
  catalogApiRef,
  EntityProvider,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ReactElement } from 'react';
import { mediaApiRef } from '../../api';
import { RelateAssetsDialog, RelatedMediaCard } from '.';

jest.mock('@backstage/plugin-auth-react', () => ({
  useCookieAuthRefresh: () => ({
    status: 'success',
    data: { expiresAt: '2030-01-01T00:00:00Z' },
  }),
}));

const HOUSE = 'place:default/house';
const house: Entity = {
  apiVersion: 'places.beverts312.io/v1alpha1',
  kind: 'Place',
  metadata: { name: 'house', namespace: 'default', title: 'Our house' },
};
const summer: Entity = {
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaCollection',
  metadata: { name: 'summer', namespace: 'default', title: 'Summer' },
  spec: { owner: 'group:default/studio' },
};
const asset = (name: string, title: string, spec: object = {}): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: { name, namespace: 'default', title },
  spec: {
    type: 'image',
    owner: 'group:default/studio',
    files: [
      { role: 'original', store: 'nas', path: 'a', mimeType: 'image/jpeg' },
    ],
    ...spec,
  } as any,
});
const garden = asset('garden', 'Garden', {
  relatedTo: [HOUSE],
  capturedAt: '2026-07-04',
});
const roof = asset('roof', 'Roof', {
  relatedTo: ['user:default/jane', HOUSE],
  capturedAt: '2026-08-01',
});
const beach = asset('beach', 'Beach');
const locked = asset('locked', 'Locked');

const mediaApi = {
  getFileUrls: async () => [{ url: '/x', downloadUrl: '' }],
  getEditInfo: jest.fn(),
  updateAsset: jest.fn(),
};
const authorize = async ({ resourceRef }: any) =>
  ({
    result:
      resourceRef === stringifyEntityRef(locked)
        ? AuthorizeResult.DENY
        : AuthorizeResult.ALLOW,
  } as any);

beforeEach(() => {
  jest.resetAllMocks();
  mediaApi.getEditInfo.mockResolvedValue({
    isEditable: true,
    version: 'v1',
    relatedTo: ['user:default/jane'],
  });
  mediaApi.updateAsset.mockResolvedValue({ changed: ['relatedTo'] });
});

const render = (
  element: ReactElement,
  entities: Entity[],
  entity: Entity = house,
) => {
  const catalogApi = catalogApiMock({ entities });
  return renderInTestApp(
    <TestApiProvider
      apis={[
        [catalogApiRef, catalogApi],
        [mediaApiRef, mediaApi as any],
        [permissionApiRef, { authorize }],
      ]}
    >
      <EntityProvider entity={entity}>{element}</EntityProvider>
    </TestApiProvider>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );
};
const click = async (role: string, name: string | RegExp) =>
  userEvent.click(await screen.findByRole(role, { name }));
const titles = () =>
  within(screen.getByRole('list', { name: 'Related media' }))
    .getAllByRole('link')
    .map(link => link.getAttribute('aria-label'));

describe('RelatedMediaCard', () => {
  it('shows the assets that name the entity, the newest first', async () => {
    await render(<RelatedMediaCard />, [garden, beach, roof, house]);
    await screen.findByRole('link', { name: 'Roof' });
    expect(titles()).toEqual(['Roof', 'Garden']);
  });

  it('shows more on request', async () => {
    const many = Array.from({ length: 10 }, (_, i) =>
      asset(`a${i}`, `Clip ${i}`, { relatedTo: [HOUSE] }),
    );
    await render(<RelatedMediaCard />, many);
    await click('button', 'Show more (2)');
    await waitFor(() => expect(titles()).toHaveLength(10));
    expect(screen.queryByRole('button', { name: /Show more/ })).toBeNull();
  });

  it('adds assets that the user may edit, and shows them once they are there', async () => {
    const added = asset('beach', 'Beach');
    mediaApi.updateAsset.mockImplementation(async () => {
      added.spec!.relatedTo = [HOUSE];
      return { changed: ['relatedTo'] };
    });
    await render(<RelatedMediaCard />, [added, locked, garden]);
    await screen.findByRole('link', { name: 'Garden' });
    await click('button', 'Add media');
    expect(
      await screen.findByRole('checkbox', { name: /Locked/ }),
    ).toBeDisabled();
    // It is there already.
    expect(screen.queryByRole('checkbox', { name: /Garden/ })).toBeNull();
    await click('checkbox', 'Beach');
    await click('button', 'Add 1 asset');
    expect(await screen.findByText('Saved 1 asset')).toBeInTheDocument();
    expect(mediaApi.updateAsset).toHaveBeenCalledWith(added.metadata, 'v1', {
      relatedTo: ['user:default/jane', HOUSE],
    });
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Close' }).at(-1)!,
    );
    await waitFor(() => expect(titles()).toContain('Beach'), { timeout: 4000 });
  }, 15_000);

  it('says that there is nothing yet', async () => {
    await render(<RelatedMediaCard />, [beach]);
    expect(await screen.findByText('No media yet')).toBeInTheDocument();
  });
});

describe('RelatedMediaCard of a collection', () => {
  it('shows its assets', async () => {
    const mine = asset('mine', 'Mine', {
      relatedTo: ['mediacollection:default/summer'],
    });
    await render(<RelatedMediaCard />, [mine, garden], summer);
    await screen.findByRole('link', { name: 'Mine' });
    expect(titles()).toEqual(['Mine']);
  });

  it('adds several assets at once, and says so while it is empty', async () => {
    await render(<RelatedMediaCard />, [beach, roof], summer);
    expect(
      await screen.findByText(/no assets in this collection/),
    ).toBeInTheDocument();
    await click('button', 'Add media');
    await click('checkbox', 'Beach');
    await click('checkbox', 'Roof');
    await click('button', 'Add 2 assets');
    expect(await screen.findByText('Saved 2 assets')).toBeInTheDocument();
    expect(mediaApi.updateAsset.mock.calls.map(call => call[2])).toEqual(
      Array(2).fill({
        relatedTo: ['user:default/jane', 'mediacollection:default/summer'],
      }),
    );
  });
});

describe('RelateAssetsDialog', () => {
  it('finds collections, and calls them that', async () => {
    await render(
      <RelateAssetsDialog
        assets={[beach]}
        onLinked={() => {}}
        onClose={() => {}}
      />,
      [summer, beach],
    );
    await userEvent.type(
      await screen.findByRole('combobox', { name: /Related to/ }),
      'summ',
    );
    expect(
      await screen.findByRole('option', { name: 'Summer (collection)' }),
    ).toBeInTheDocument();
  });

  it('relates each asset, and says which could not be saved', async () => {
    const onLinked = jest.fn();
    mediaApi.getEditInfo.mockImplementation(async ({ name }) => {
      if (name === 'locked') {
        throw new Error('Only editors of the asset can do this');
      }
      // This one has it already.
      const relatedTo = name === 'roof' ? [HOUSE] : [];
      return { isEditable: true, version: name, relatedTo };
    });
    await render(
      <RelateAssetsDialog
        assets={[beach, locked, roof]}
        onLinked={onLinked}
        onClose={() => {}}
      />,
      [house, beach],
    );
    expect(await screen.findByRole('button', { name: 'Save' })).toBeDisabled();
    await userEvent.type(
      screen.getByRole('combobox', { name: /Related to/ }),
      'hou',
    );
    await click('option', 'Our house (place)');
    await click('button', 'Save');
    expect(await screen.findByText('Saved 2 assets')).toBeInTheDocument();
    expect(
      screen.getByText('Locked: Only editors of the asset can do this'),
    ).toBeInTheDocument();
    expect(mediaApi.updateAsset.mock.calls).toEqual([
      [beach.metadata, 'beach', { relatedTo: [HOUSE] }],
    ]);
    expect(onLinked).toHaveBeenCalledWith([beach, roof]);
  });
});
