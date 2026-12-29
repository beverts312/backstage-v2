import {
  ApiBlueprint,
  PageBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import { EntityCardBlueprint } from '@backstage/plugin-catalog-react/alpha';
import {
  MEDIA_PLUGIN_ID,
  isMediaAsset,
} from '@beverts312/backstage-plugin-media-common';
import { RiFilmLine } from '@remixicon/react';
import { MediaClient, mediaApiRef } from './api';
import { rootRouteRef } from './routes';

/** Loads files from the media backend. */
export const mediaApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: mediaApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: deps => new MediaClient(deps),
    }),
});

/** Every media asset, as cards with thumbnails. */
export const mediaPage = PageBlueprint.make({
  params: {
    path: '/media',
    title: 'Media',
    icon: <RiFilmLine size={20} />,
    routeRef: rootRouteRef,
    loader: () => import('./components/MediaPage').then(m => <m.MediaPage />),
  },
});

/** Plays the audio or video, or shows the image. */
export const playerCard = EntityCardBlueprint.make({
  name: 'player',
  params: {
    type: 'content',
    filter: isMediaAsset,
    loader: () => import('./components').then(m => <m.MediaPlayerCard />),
  },
});

/** Every file, to download. */
export const filesCard = EntityCardBlueprint.make({
  name: 'files',
  params: {
    type: 'content',
    filter: isMediaAsset,
    loader: () => import('./components').then(m => <m.MediaFilesCard />),
  },
});

/** When it was made, how long it is, and who may do what with it. */
export const detailsCard = EntityCardBlueprint.make({
  name: 'details',
  params: {
    type: 'info',
    filter: isMediaAsset,
    loader: () => import('./components').then(m => <m.MediaDetailsCard />),
  },
});

/**
 * Frontend plugin with a page to browse media assets, which plays and shows them on
 * their own pages.
 *
 * @public
 */
export const mediaPlugin = createFrontendPlugin({
  pluginId: MEDIA_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [mediaApi, mediaPage, playerCard, filesCard, detailsCard],
  routes: { root: rootRouteRef },
});
