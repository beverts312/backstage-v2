import { ComponentType } from 'react';
import { Entity } from '@backstage/catalog-model';
import {
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import {
  catalogApiRef,
  EntityProvider,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';
import { useCookieAuthRefresh } from '@backstage/plugin-auth-react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MediaApi, mediaApiRef } from '../api';
import { MediaDetailsCard } from './MediaDetailsCard';
import { MediaFilesCard } from './MediaFilesCard';
import { MediaPlayerCard } from './MediaPlayerCard';

jest.mock('@backstage/plugin-auth-react', () => ({
  useCookieAuthRefresh: jest.fn(),
}));
const cookie = useCookieAuthRefresh as jest.Mock;

const original = {
  role: 'original',
  store: 'archive',
  path: 'film.mov',
  mimeType: 'video/quicktime',
  size: 8_123_456_789,
};
const proxy = {
  role: 'proxy',
  store: 'nas',
  path: 'film.mp4',
  mimeType: 'video/mp4',
};
const thumbnail = {
  role: 'thumbnail',
  store: 'nas',
  path: 'thumb.jpg',
  mimeType: 'image/jpeg',
};
const captions = {
  role: 'captions',
  store: 'nas',
  path: 'en.vtt',
  mimeType: 'text/vtt',
  label: 'English',
};

const asset = (type: string, files: object[], spec: object = {}): Entity => ({
  apiVersion: 'media.beverts312.io/v1alpha1',
  kind: 'MediaAsset',
  metadata: { name: 'film', title: 'Beach at sunrise' },
  spec: { type, owner: 'group:default/studio', files, ...spec } as any,
});

const api: jest.Mocked<MediaApi> = {
  createCollection: jest.fn(),
  getFileUrls: jest.fn(),
  diagnose: jest.fn(),
  fetchFile: jest.fn(),
  getEditInfo: jest.fn(),
  updateAsset: jest.fn(),
  getImportInfo: jest.fn(),
  importAsset: jest.fn(),
  startImportJob: jest.fn(),
  getImportJobs: jest.fn(),
  getImportJob: jest.fn(),
  getImportJobFiles: jest.fn(),
  stopImportJob: jest.fn(),
  getWorkflows: jest.fn(),
  startWorkflow: jest.fn(),
  getWorkflowRuns: jest.fn(),
  getAssetWorkflowRuns: jest.fn(),
  getStorageInfo: jest.fn(),
  getStorageUsage: jest.fn(),
  startScan: jest.fn(),
  getScans: jest.fn(),
  getScan: jest.fn(),
  getScanFiles: jest.fn(),
  stopScan: jest.fn(),
};

const catalog = { queryEntities: jest.fn(), getEntities: jest.fn() };

const render = (Card: ComponentType, entity: Entity) =>
  renderInTestApp(
    <TestApiProvider
      apis={[
        [mediaApiRef, api],
        [catalogApiRef, catalog as any],
      ]}
    >
      <EntityProvider entity={entity}>
        <Card />
      </EntityProvider>
    </TestApiProvider>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );

/** Renders the player card, and waits for its video or audio. */
async function renderPlayer(entity: Entity) {
  await render(MediaPlayerCard, entity);
  return waitFor(() => {
    const player = document.querySelector<HTMLMediaElement>('video, audio');
    expect(player?.getAttribute('src')).toBeTruthy();
    return player!;
  });
}

/** What a browser does when a file has loaded, or has failed to. */
const loaded = (player: Element) => fireEvent.loadedMetadata(player);
const failed = (player: Element) => fireEvent.error(player);

describe('cards', () => {
  const media = window.HTMLMediaElement.prototype;
  const load = jest.spyOn(media, 'load').mockImplementation(() => {});
  const play = jest.spyOn(media, 'play').mockResolvedValue(undefined);
  let now = 0;

  beforeEach(() => {
    jest.clearAllMocks();
    now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    jest
      .spyOn(media, 'canPlayType')
      .mockImplementation(type =>
        ['video/mp4', 'audio/mpeg'].includes(type) ? 'maybe' : '',
      );
    cookie.mockReturnValue({ status: 'success', data: { expiresAt: '' } });
    catalog.getEntities.mockResolvedValue({ items: [] });
    api.getFileUrls.mockImplementation(async (_entity, count) =>
      Array.from({ length: count }, (_, i) => ({
        url: `/files/${i}`,
        downloadUrl: `/files/${i}?download`,
      })),
    );
  });
  afterEach(() => jest.mocked(Date.now).mockRestore());

  describe('MediaPlayerCard', () => {
    it('plays the best file, with captions, and only loads metadata', async () => {
      const player = await renderPlayer(
        asset('video', [original, proxy, thumbnail, captions]),
      );
      expect(player).toHaveAttribute('src', '/files/1');
      expect(player).toHaveAttribute('preload', 'metadata');
      expect(player).toHaveAttribute('poster', '/files/2');
      expect(player).toHaveAttribute('controls');
      expect(player).toHaveAccessibleName('Beach at sunrise');
      await waitFor(() =>
        expect(player.querySelector('track')).toHaveAttribute(
          'src',
          '/files/3',
        ),
      );
      expect(player.querySelector('track')).toHaveAttribute(
        'label',
        'Captions (English)',
      );
      expect(play).not.toHaveBeenCalled();
    });

    it('goes on at the same time when a URL has expired', async () => {
      const player = await renderPlayer(asset('video', [proxy]));
      loaded(player);
      player.currentTime = 42;
      player.playbackRate = 1.5;
      Object.defineProperty(player, 'paused', { value: false });
      load.mockClear();

      failed(player);
      expect(load).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      // As browsers do on load.
      player.currentTime = 0;
      player.playbackRate = 1;
      loaded(player);
      expect(player.currentTime).toBe(42);
      expect(player.playbackRate).toBe(1.5);
      expect(play).toHaveBeenCalledTimes(1);

      // And again when the next one has expired.
      now += 3_600_000;
      load.mockClear();
      failed(player);
      expect(load).toHaveBeenCalledTimes(1);
    });

    it('does not reload forever', async () => {
      api.diagnose.mockResolvedValue('unplayable');
      const player = await renderPlayer(asset('video', [proxy]));
      loaded(player);
      failed(player);
      loaded(player);
      now += 1000;
      failed(player);
      expect(await screen.findByRole('alert')).toHaveTextContent(
        "Your browser can't play this file",
      );
      expect(screen.getByRole('link', { name: 'Download' })).toHaveAttribute(
        'href',
        '/files/0?download',
      );
    });

    it('says that a file is missing, and tries again', async () => {
      api.diagnose.mockResolvedValue('missing');
      failed(await renderPlayer(asset('video', [proxy])));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'File not found',
      );
      expect(api.diagnose).toHaveBeenCalledWith('/files/0');
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(document.querySelector('video')).toHaveAttribute(
        'src',
        '/files/0',
      );
    });

    it('keeps the time when another file is chosen', async () => {
      const player = await renderPlayer(
        asset('video', [
          proxy,
          { ...proxy, path: '4k.mp4', label: '4K' },
          thumbnail,
        ]),
      );
      loaded(player);
      player.currentTime = 42;
      await userEvent.click(screen.getByRole('button', { name: /File/ }));
      const options = screen.getAllByRole('option');
      expect(options.map(option => option.textContent)).toEqual([
        'Proxy · video/mp4',
        'Proxy (4K) · video/mp4',
      ]);
      await userEvent.click(options[1]);
      await waitFor(() => expect(player).toHaveAttribute('src', '/files/1'));
      player.currentTime = 0;
      loaded(player);
      expect(player.currentTime).toBe(42);
    });

    it('lets people try a format that the browser may not play', async () => {
      await render(MediaPlayerCard, asset('video', [original]));
      expect(
        await screen.findByText("Your browser can't play this format"),
      ).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: /File/ }));
      await userEvent.click(screen.getByRole('option'));
      await waitFor(() =>
        expect(document.querySelector('video')).toHaveAttribute(
          'src',
          '/files/0',
        ),
      );
    });

    it('plays audio with its cover', async () => {
      const player = await renderPlayer(
        asset('audio', [{ ...proxy, mimeType: 'audio/mpeg' }, thumbnail]),
      );
      expect(player.tagName).toBe('AUDIO');
      const cover = document.querySelector('img')!;
      expect(cover).toHaveAttribute('src', '/files/1');
      expect(cover).toHaveAttribute('alt', '');
      fireEvent.error(cover);
      expect(document.querySelector('img')).not.toBeInTheDocument();
    });

    it('shows images', async () => {
      api.diagnose.mockResolvedValue('unavailable');
      await render(
        MediaPlayerCard,
        asset('image', [{ ...original, mimeType: 'image/png' }]),
      );
      const image = await screen.findByRole('img', {
        name: 'Beach at sunrise',
      });
      expect(image).toHaveAttribute('src', '/files/0');
      fireEvent.error(image);
      expect(await screen.findByRole('alert')).toHaveTextContent(
        "This file can't be loaded right now",
      );
    });

    it('fetches captions from another origin', async () => {
      const url = 'http://localhost:7007/api/media/files';
      api.getFileUrls.mockResolvedValue([
        { url: `${url}/0`, downloadUrl: '' },
        { url: `${url}/1`, downloadUrl: '' },
      ]);
      api.fetchFile.mockResolvedValue(new Blob(['WEBVTT']));
      URL.createObjectURL = jest.fn(() => 'blob:captions');
      URL.revokeObjectURL = jest.fn();
      const player = await renderPlayer(asset('video', [proxy, captions]));
      await waitFor(() =>
        expect(player.querySelector('track')).toHaveAttribute(
          'src',
          'blob:captions',
        ),
      );
      expect(api.fetchFile).toHaveBeenCalledWith(`${url}/1`);
    });

    it('waits for the cookie, and offers to try again without one', async () => {
      const retry = jest.fn();
      cookie.mockReturnValue({ status: 'error', error: new Error(), retry });
      await render(MediaPlayerCard, asset('video', [proxy]));
      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(document.querySelector('video')).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(retry).toHaveBeenCalled();
    });

    it('keeps playing if the cookie fails to refresh', async () => {
      jest.useFakeTimers({ doNotFake: ['Date'], advanceTimers: true });
      try {
        const entity = asset('video', [proxy]);
        api.diagnose.mockResolvedValue('missing');
        const player = await renderPlayer(entity);
        const retry = jest.fn();
        const error = { status: 'error', error: new Error(), retry };
        cookie.mockReturnValue(error);
        // Any new render gets it.
        failed(player);
        await screen.findByRole('alert');
        await act(async () => jest.advanceTimersByTime(60_000));
        expect(retry).toHaveBeenCalled();
        expect(
          screen.queryByText("The files can't be loaded right now"),
        ).not.toBeInTheDocument();
      } finally {
        jest.useRealTimers();
      }
    });

    it('shows nothing for an invalid spec', async () => {
      await render(MediaPlayerCard, asset('hologram', []));
      expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    });
  });

  it('lists every file to download', async () => {
    await render(MediaFilesCard, asset('video', [original, proxy]));
    expect(
      await screen.findByRole('link', { name: /^Download Original/ }),
    ).toHaveAttribute('href', '/files/0?download');
    expect(screen.getByText('video/quicktime · 8.1 GB')).toBeInTheDocument();
    expect(screen.getByText('archive: film.mov')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  describe('storage locations', () => {
    const bucket = (name: string, store: string) => ({
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Resource',
      metadata: { name, namespace: 'default' },
      spec: { type: 'bucket', media: { store } },
    });

    it('links to a bucket or file system by its entity ref', async () => {
      const store = 'resource:default/raw-footage';
      await render(MediaFilesCard, asset('video', [{ ...original, store }]));
      expect(
        await screen.findByRole('link', { name: /raw-footage/ }),
      ).toHaveAttribute('href', '/catalog/default/resource/raw-footage');
      expect(catalog.getEntities).not.toHaveBeenCalled();
    });

    it('links to the bucket that has the name of the store', async () => {
      catalog.getEntities.mockResolvedValue({
        items: [bucket('acme-archive', 'archive')],
      });
      await render(MediaFilesCard, asset('video', [original, proxy]));
      expect(
        await screen.findByRole('link', { name: 'archive' }),
      ).toHaveAttribute('href', '/catalog/default/resource/acme-archive');
      // This one is only in the app config.
      expect(screen.getByText('nas: film.mp4')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'nas' })).toBeNull();
      expect(catalog.getEntities).toHaveBeenCalledWith(
        expect.objectContaining({
          filter: expect.objectContaining({
            'spec.media.store': ['archive', 'nas'],
          }),
        }),
      );
    });

    it.each([
      [
        'two buckets have the name',
        async () => ({
          items: [bucket('one', 'archive'), bucket('two', 'archive')],
        }),
      ],
      ['the catalog is down', () => Promise.reject(new Error('Down'))],
    ])('only shows the name if %s', async (_, answer) => {
      catalog.getEntities.mockImplementation(answer);
      await render(MediaFilesCard, asset('video', [original]));
      await screen.findByRole('link', { name: /^Download/ });
      expect(screen.getByText('archive: film.mov')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'archive' })).toBeNull();
    });
  });

  describe('checksums', () => {
    const sha256 = 'a1'.repeat(32);
    const film = asset('video', [{ ...original, sha256 }, proxy]);
    const named = (name: string) => ({
      ...film,
      metadata: { name, namespace: 'default' },
    });

    it('copies one, and links to assets with the same file', async () => {
      const user = userEvent.setup();
      catalog.queryEntities.mockResolvedValue({
        items: [named('film'), named('film-copy')],
        totalItems: 2,
      });
      await render(MediaFilesCard, film);
      expect(
        await screen.findByRole('link', { name: /film-copy/ }),
      ).toBeInTheDocument();
      // Not to itself.
      expect(screen.queryByRole('link', { name: /film$/ })).toBeNull();
      expect(catalog.queryEntities).toHaveBeenCalledWith(
        expect.objectContaining({
          filter: { kind: 'MediaAsset', 'spec.files.sha256': sha256 },
        }),
      );
      expect(screen.getByTitle(sha256)).toHaveTextContent(
        'SHA-256: a1a1a1a1a1a1…',
      );
      // The proxy has none.
      await user.click(screen.getByRole('button', { name: /^Copy/ }));
      expect(await screen.findByText('Copied')).toBeInTheDocument();
    });

    it.each([
      ['there are none', () => Promise.resolve({ items: [], totalItems: 0 })],
      ['the catalog is down', () => Promise.reject(new Error('Down'))],
    ])('says nothing of others if %s', async (_, answer) => {
      catalog.queryEntities.mockImplementation(answer);
      await render(MediaFilesCard, film);
      expect(await screen.findByTitle(sha256)).toBeInTheDocument();
      await waitFor(() => expect(catalog.queryEntities).toHaveBeenCalled());
      expect(screen.queryByText('Same file as')).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('shows details and who may see it', async () => {
    await render(
      MediaDetailsCard,
      asset('video', [proxy], {
        capturedAt: '2026-07-04',
        duration: 93.5,
        access: {
          readers: ['group:default/family'],
          admins: ['user:default/alex', 'group:default/studio'],
        },
      }),
    );
    expect(screen.getByText('July 4, 2026')).toBeInTheDocument();
    expect(screen.getByText('1:34')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /family/ })).toBeInTheDocument();
    // The owner once, also if it is an admin too.
    expect(screen.getAllByRole('link', { name: /studio/ })).toHaveLength(1);
    expect(screen.queryByText('Can edit')).not.toBeInTheDocument();
  });

  it('says that everyone may see an asset without readers', async () => {
    await render(MediaDetailsCard, asset('video', [proxy]));
    expect(screen.getByText('Everyone who is signed in')).toBeInTheDocument();
  });
});
