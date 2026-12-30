import { Entity } from '@backstage/catalog-model';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import {
  MockStarredEntitiesApi,
  catalogApiRef,
  entityRouteRef,
  starredEntitiesApiRef,
} from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mediaApiRef } from '../api';
import { MediaPage } from './MediaPage';

jest.mock('@backstage/plugin-auth-react', () => ({
  useCookieAuthRefresh: () => ({
    status: 'success',
    data: { expiresAt: '2030-01-01T00:00:00Z' },
  }),
}));

const original = { role: 'original', store: 'nas', path: 'a' };
const thumbnail = {
  role: 'thumbnail',
  store: 'nas',
  path: 'thumb.jpg',
  mimeType: 'image/jpeg',
};

const asset = (name: string, title: string, spec: object = {}): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: { name, namespace: 'default', title },
  spec: {
    type: 'video',
    owner: 'group:default/studio',
    files: [{ ...original, mimeType: 'video/mp4' }, thumbnail],
    ...spec,
  } as any,
});

const beach = asset('beach', 'Beach', {
  duration: 93.5,
  capturedAt: '2026-07-04',
});
const song = asset('song', 'Song', {
  type: 'audio',
  files: [{ ...original, mimeType: 'audio/mpeg' }],
  capturedAt: '2026-08-01',
});
const component: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: { name: 'website', namespace: 'default', title: 'Website' },
  spec: { type: 'video', owner: 'group:default/studio' },
};

const mediaApi = {
  getWorkflows: jest.fn(),
  startWorkflow: jest.fn(),
  getFileUrls: async (entity: Entity, count: number) =>
    Array.from({ length: count }, (_, i) => ({
      url: `/${entity.metadata.name}/${i}`,
      downloadUrl: '',
    })),
};

const render = (
  entities: Entity[],
  search = '',
  catalog = catalogApiMock({ entities }),
) =>
  renderInTestApp(
    <TestApiProvider
      apis={[
        [catalogApiRef, catalog],
        [starredEntitiesApiRef, new MockStarredEntitiesApi()],
        [mediaApiRef, mediaApi as any],
      ]}
    >
      <MediaPage />
    </TestApiProvider>,
    {
      mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
      initialRouteEntries: [`/${search}`],
    },
  );

const grid = () => screen.getByRole('list', { name: 'Media assets' });

/** The titles on the cards. */
const titles = () =>
  within(grid())
    .queryAllByRole('link')
    .map(link => link.getAttribute('aria-label'));

describe('MediaPage', () => {
  it('has a card for each media asset', async () => {
    await render([song, component, beach]);
    await waitFor(() => expect(titles()).toEqual(['Beach', 'Song']));
    expect(await screen.findByText('2 assets')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Beach' })).toHaveAttribute(
      'href',
      '/catalog/default/mediaasset/beach',
    );
    expect(screen.getByText('Video · 1:34')).toBeInTheDocument();
    expect(screen.getByText('Audio')).toBeInTheDocument();
  });

  it('loads thumbnails when in view, and has an icon without one', async () => {
    await render([song, beach]);
    const image = await waitFor(() => {
      const found = grid().querySelector('img');
      expect(found).toBeInTheDocument();
      return found!;
    });
    expect(grid().querySelectorAll('img')).toHaveLength(1);
    expect(image).toHaveAttribute('src', '/beach/1');
    expect(image).toHaveAttribute('loading', 'lazy');
    // Those of the cards, and not the ones in checkboxes.
    const icons = () => grid().querySelectorAll('svg[width="48"]').length;
    expect(icons()).toBe(1);
    fireEvent.error(image);
    expect(grid().querySelector('img')).not.toBeInTheDocument();
    expect(icons()).toBe(2);
  });

  it('takes the order from the URL, but not another kind', async () => {
    await render(
      [beach, song, component],
      '?filters[kind]=component&filters[order]=spec.capturedAt&filters[order]=desc',
    );
    await waitFor(() => expect(titles()).toEqual(['Song', 'Beach']));
    expect(
      screen.getByRole('button', { name: /Newest first/ }),
    ).toBeInTheDocument();
  });

  it('says that nothing matches', async () => {
    await render([beach], '?filters[text]=mountain');
    expect(
      await screen.findByText('No media assets match these filters.'),
    ).toBeInTheDocument();
  });

  it('searches and filters by metadata', async () => {
    const pixel = asset('pixel', 'Harbour', {
      metadata: { camera: 'Google Pixel', resolution: '7 MP' },
    });
    const canon = asset('canon', 'Hills', {
      metadata: { camera: 'Canon EOS R5' },
    });
    await render([beach, pixel, canon], '?filters[text]=pixel');
    await waitFor(() => expect(titles()).toEqual(['Harbour']));
    const search = screen.getByRole('searchbox', { name: 'Search media' });
    expect(search).toHaveValue('pixel');
    await userEvent.clear(search);
    await waitFor(() => expect(titles()).toHaveLength(3));

    const camera = (await screen.findByText('Camera')).parentElement!;
    await userEvent.click(within(camera).getByRole('textbox'));
    await userEvent.click(await screen.findByText('Canon EOS R5'));
    await waitFor(() => expect(titles()).toEqual(['Hills']));
    expect(screen.getByText('Resolution')).toBeInTheDocument();
    // No asset has one.
    expect(screen.queryByText('Orientation')).not.toBeInTheDocument();
  });

  it('says that there is nothing yet', async () => {
    await render([component]);
    expect(
      await screen.findByText(
        'There are no media assets that you can see yet.',
      ),
    ).toBeInTheDocument();
  });

  it('has pages, and stays on them when the filters load late', async () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      asset(`a${i}`, `Clip ${String(i).padStart(2, '0')}`),
    );
    const catalog = catalogApiMock({ entities: many });
    const queryEntities = catalog.queryEntities.bind(catalog);
    const counted = jest.fn();
    catalog.queryEntities = async (...args) => {
      if (args[0]?.limit === 0) {
        await new Promise(resolve => setTimeout(resolve, 600));
        counted();
      }
      return queryEntities(...args);
    };
    await render([], '', catalog);
    const next = await screen.findByRole('button', { name: 'Next' });
    expect(titles()).toHaveLength(24);
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(next).toBeDisabled();
    await waitFor(() => expect(next).toBeEnabled(), { timeout: 3000 });
    expect(counted).toHaveBeenCalled();

    await userEvent.click(next);
    await waitFor(() => expect(titles()).toHaveLength(6));
    expect(titles()[0]).toBe('Clip 24');
    expect(next).toBeDisabled();
    await new Promise(resolve => setTimeout(resolve, 800));
    expect(titles()[0]).toBe('Clip 24');
  }, 15_000);

  describe('running a workflow on several assets', () => {
    const proxy = { id: 'proxy', title: 'Generate proxy' };
    const metadata = { id: 'metadata', title: 'Extract metadata' };
    const active = {
      ...metadata,
      run: { state: 'running', startedAt: '2026-07-04T06:12:00Z' },
    };
    const started = () =>
      mediaApi.startWorkflow.mock.calls.map(([{ name }, id]) => [name, id]);
    const click = async (role: string, name: string | RegExp) =>
      userEvent.click(await screen.findByRole(role, { name }));

    beforeEach(() => {
      jest.resetAllMocks();
      mediaApi.startWorkflow.mockResolvedValue(proxy);
    });

    it('starts one for each that it can run on', async () => {
      mediaApi.getWorkflows.mockImplementation(async ({ name }) => ({
        workflows: {
          beach: [proxy, metadata],
          hills: [proxy, active],
          song: [metadata],
        }[name as string],
      }));
      await render([beach, song, asset('hills', 'Hills')]);
      expect(
        await screen.findByRole('button', { name: 'Run workflow' }),
      ).toBeDisabled();
      await click('checkbox', 'Select all on this page');
      expect(screen.getByText('3 selected')).toBeInTheDocument();
      await click('button', 'Run workflow');
      expect(await screen.findByText('For 2 of 3 assets.')).toBeInTheDocument();
      expect(
        screen.getByText('For 2 of 3 assets. Already running for 1.'),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Run' })).toBeDisabled();
      await click('radio', /Generate proxy/);
      await click('button', 'Run on 2 assets');
      expect(
        await screen.findByText('Started Generate proxy for 2 assets'),
      ).toBeInTheDocument();
      expect(started()).toEqual([
        ['beach', 'proxy'],
        ['hills', 'proxy'],
      ]);
      // There is one in the header too.
      await userEvent.click(
        screen.getAllByRole('button', { name: 'Close' }).at(-1)!,
      );
      // The one that it wasn't for stays.
      expect(await screen.findByText('1 selected')).toBeInTheDocument();
      expect(
        screen.getByRole('checkbox', { name: 'Select Song' }),
      ).toBeChecked();
    });

    it('says which failed, and tries only those again', async () => {
      mediaApi.getWorkflows.mockResolvedValue({ workflows: [proxy] });
      mediaApi.startWorkflow.mockImplementationOnce(async () => {
        throw new Error('Not now');
      });
      await render([beach, song]);
      await click('checkbox', 'Select Beach');
      await click('checkbox', 'Select Song');
      await click('button', 'Run workflow');
      await click('radio', /Generate proxy/);
      await click('button', 'Run on 2 assets');
      expect(await screen.findByText('Beach: Not now')).toBeInTheDocument();
      await click('button', 'Try the rest again');
      expect(
        await screen.findByText('Started Generate proxy for 2 assets'),
      ).toBeInTheDocument();
      expect(started().map(([name]) => name)).toEqual([
        'beach',
        'song',
        'beach',
      ]);
    });

    it('stops after the asset that it is starting it for', async () => {
      mediaApi.getWorkflows.mockResolvedValue({ workflows: [proxy] });
      let finish = () => {};
      mediaApi.startWorkflow.mockImplementationOnce(
        () =>
          new Promise<void>(resolve => {
            finish = resolve;
          }),
      );
      await render([beach, song]);
      await click('checkbox', 'Select all on this page');
      await click('button', 'Run workflow');
      await click('radio', /Generate proxy/);
      await click('button', 'Run on 2 assets');
      await click('button', 'Stop');
      finish();
      expect(
        await screen.findByText('Stopped before 1 asset'),
      ).toBeInTheDocument();
      expect(started()).toHaveLength(1);
    });

    it.each([
      [{ workflows: [] }, /^There are no workflows that you can run/],
      [
        { workflows: [proxy], isUnavailable: true },
        /^Temporal can't be reached/,
      ],
    ])('cannot run any with %j', async (list, text) => {
      mediaApi.getWorkflows.mockResolvedValue(list);
      await render([beach]);
      await click('checkbox', 'Select Beach');
      await click('button', 'Run workflow');
      expect(await screen.findByText(text)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Run' })).toBeDisabled();
    });

    it('leaves out assets that it could not ask about', async () => {
      mediaApi.getWorkflows.mockResolvedValue({ workflows: [proxy] });
      mediaApi.getWorkflows.mockRejectedValueOnce(new Error('down'));
      await render([beach, song]);
      await click('checkbox', 'Select all on this page');
      await click('button', 'Run workflow');
      expect(
        await screen.findByText('Could not find out what can run on 1 asset'),
      ).toBeInTheDocument();
      expect(screen.getByText('For 1 of 2 assets.')).toBeInTheDocument();
    });
  });

  it('keeps what is selected on other pages', async () => {
    const many = Array.from({ length: 26 }, (_, i) =>
      asset(`a${i}`, `Clip ${String(i).padStart(2, '0')}`),
    );
    await render(many);
    const next = await screen.findByRole('button', { name: 'Next' });
    await userEvent.click(
      screen.getByRole('checkbox', { name: 'Select Clip 03' }),
    );
    await waitFor(() => expect(next).toBeEnabled(), { timeout: 3000 });
    await userEvent.click(next);
    await userEvent.click(
      await screen.findByRole('checkbox', { name: 'Select Clip 25' }),
    );
    expect(screen.getByText('2 selected')).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: 'Clear selection' }),
    );
    expect(screen.queryByText('2 selected')).not.toBeInTheDocument();
  }, 15_000);

  it('offers to try again if the catalog fails', async () => {
    const catalog = catalogApiMock({ entities: [beach] });
    const queryEntities = catalog.queryEntities.bind(catalog);
    let down = true;
    catalog.queryEntities = async (...args) => {
      if (down) {
        throw new Error('down');
      }
      return queryEntities(...args);
    };
    await render([], '', catalog);
    const alert = await screen.findByText(
      "The media assets can't be loaded right now",
    );
    expect(alert).toBeInTheDocument();
    down = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('list', { name: 'Media assets' });
    await waitFor(() => expect(titles()).toEqual(['Beach']));
  });
});
