import {
  ApiBlueprint,
  PageBlueprint,
  SubPageBlueprint,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
} from '@backstage/frontend-plugin-api';
import {
  EntityCardBlueprint,
  EntityContentBlueprint,
} from '@backstage/plugin-catalog-react/alpha';
import {
  MEDIA_PLUGIN_ID,
  getMediaFormat,
  isMediaAsset,
  mediaAssetImportPermission,
} from '@beverts312/backstage-plugin-media-common';
import { storageObjectReadPermission } from '@beverts312/backstage-plugin-storage-common';
import {
  FolderActionBlueprint,
  ObjectActionBlueprint,
} from '@beverts312/backstage-plugin-storage-react';
import { RiFilmLine } from '@remixicon/react';
import { MediaClient, mediaApiRef } from './api';
import {
  collectionsRouteRef,
  importsRouteRef,
  rootRouteRef,
  scansRouteRef,
  temporalRunRouteRef,
  workflowRunsRouteRef,
} from './routes';

/** What it takes to import files, and so also to scan for them. */
const canImport = {
  $all: [
    { permissions: { $contains: mediaAssetImportPermission.name } },
    { permissions: { $contains: storageObjectReadPermission.name } },
  ],
};

/** Loads files from the media backend. */
export const mediaApi = ApiBlueprint.make({
  params: defineParams =>
    defineParams({
      api: mediaApiRef,
      deps: { discoveryApi: discoveryApiRef, fetchApi: fetchApiRef },
      factory: deps => new MediaClient(deps),
    }),
});

/** Has a tab for each of the sub-pages. */
export const mediaPage = PageBlueprint.make({
  params: {
    path: '/media',
    title: 'Media',
    icon: <RiFilmLine size={20} />,
    routeRef: rootRouteRef,
  },
});

/** Every media asset, as cards with thumbnails. The first tab, so `/media` leads here. */
export const assetsTab = SubPageBlueprint.make({
  name: 'assets',
  params: {
    path: 'assets',
    title: 'Assets',
    loader: () => import('./components/MediaPage').then(m => <m.MediaPage />),
  },
});

/** Every collection, as cards that link to their pages. */
export const collectionsTab = SubPageBlueprint.make({
  name: 'collections',
  params: {
    path: 'collections',
    title: 'Collections',
    routeRef: collectionsRouteRef,
    loader: () =>
      import('./components/Collections/CollectionsTab').then(m => (
        <m.CollectionsTab />
      )),
  },
});

/** The buckets for media. */
export const storageTab = SubPageBlueprint.make({
  name: 'storage',
  params: {
    path: 'storage',
    title: 'Storage locations',
    loader: () => import('./components/StorageTab').then(m => <m.StorageTab />),
  },
});

/** Scans for media files that no asset has, and what they found. */
export const scansTab = SubPageBlueprint.make({
  name: 'scans',
  if: canImport,
  params: {
    path: 'scans',
    title: 'Scans',
    routeRef: scansRouteRef,
    loader: () =>
      import('./components/Scans/ScansTab').then(m => <m.ScansTab />),
  },
});

/** The user's imports of many files, which run in the background. */
export const importsTab = SubPageBlueprint.make({
  name: 'imports',
  if: canImport,
  params: {
    path: 'imports',
    title: 'Imports',
    routeRef: importsRouteRef,
    loader: () =>
      import('./components/Imports/ImportsTab').then(m => <m.ImportsTab />),
  },
});

/** The latest runs of workflows for assets. */
export const workflowRunsTab = SubPageBlueprint.make({
  name: 'workflow-runs',
  params: {
    path: 'workflow-runs',
    title: 'Workflow runs',
    routeRef: workflowRunsRouteRef,
    loader: () =>
      import('./components/WorkflowRunsTab').then(m => <m.WorkflowRunsTab />),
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
    type: 'info',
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

/** What the original says about itself, such as its camera. */
export const metadataCard = EntityCardBlueprint.make({
  name: 'metadata',
  params: {
    type: 'info',
    filter: entity =>
      isMediaAsset(entity) &&
      Boolean(entity.spec.metadata || entity.spec.location),
    loader: () => import('./components').then(m => <m.MediaMetadataCard />),
  },
});

/** Runs Temporal workflows on the asset, for those who may. */
export const workflowsCard = EntityCardBlueprint.make({
  name: 'workflows',
  params: {
    type: 'content',
    filter: isMediaAsset,
    loader: () => import('./components').then(m => <m.MediaWorkflowsCard />),
  },
});

/** All runs of workflows for the asset, for those who may edit it. */
export const workflowHistoryContent = EntityContentBlueprint.make({
  name: 'workflow-history',
  params: {
    path: '/workflow-history',
    title: 'Workflow history',
    filter: isMediaAsset,
    loader: () =>
      import('./components/WorkflowHistoryContent').then(m => (
        <m.WorkflowHistoryContent />
      )),
  },
});

/**
 * The assets in a collection, or that a place or person is in, and a button to add some. Its `filter` in the
 * app config can have it on other kinds too.
 */
export const relatedCard = EntityCardBlueprint.make({
  name: 'related',
  params: {
    type: 'content',
    filter: { kind: { $in: ['mediacollection', 'place', 'user'] } },
    loader: () => import('./components').then(m => <m.RelatedMediaCard />),
  },
});

/** Makes assets of files in a bucket, one or many at a time, in the object browser of the storage plugin. */
export const importAction = ObjectActionBlueprint.make({
  name: 'import',
  if: { permissions: { $contains: mediaAssetImportPermission.name } },
  params: {
    title: 'Import',
    filter: ({ key }) => getMediaFormat(key) !== undefined,
    loader: () =>
      import('./components/ImportAsset/ImportAssetDialog').then(
        m => m.ImportAssetDialog,
      ),
    bulkLoader: () =>
      import('./components/ImportAsset/ImportAssetsDialog').then(
        m => m.ImportAssetsDialog,
      ),
  },
});

/** Scans the open folder in the object browser of the storage plugin. */
export const scanAction = FolderActionBlueprint.make({
  name: 'scan',
  if: canImport,
  params: {
    title: 'Scan for media',
    loader: () =>
      import('./components/Scans/ScanFolderDialog').then(
        m => m.ScanFolderDialog,
      ),
  },
});

/**
 * Frontend plugin with a page to browse media assets, which plays and shows them on
 * their own pages. With the storage plugin, files in buckets can be imported as assets.
 *
 * @public
 */
export const mediaPlugin = createFrontendPlugin({
  pluginId: MEDIA_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [
    mediaApi,
    mediaPage,
    assetsTab,
    collectionsTab,
    storageTab,
    scansTab,
    importsTab,
    workflowRunsTab,
    playerCard,
    detailsCard,
    metadataCard,
    filesCard,
    workflowsCard,
    relatedCard,
    workflowHistoryContent,
    importAction,
    scanAction,
  ],
  routes: {
    root: rootRouteRef,
    collections: collectionsRouteRef,
    scans: scansRouteRef,
    imports: importsRouteRef,
    workflowRuns: workflowRunsRouteRef,
  },
  externalRoutes: { temporalRun: temporalRunRouteRef },
});
