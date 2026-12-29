import {
  readSchedulerServiceTaskScheduleDefinitionFromConfig,
  SchedulerServiceTaskScheduleDefinition,
} from '@backstage/backend-plugin-api';
import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import {
  MEDIA_ASSET_API_VERSION,
  MEDIA_ASSET_KIND,
  MediaAssetSpec,
  getMediaAssetSpec,
} from '@beverts312/backstage-plugin-media-common';
import { GithubRepo } from '@beverts312/backstage-plugin-catalog-repo-node';

/** How files make up assets: one folder for each, or by the start of their names. */
export type IngestLayout = 'folder' | 'flat';

/** Where to write the YAML of assets. */
export type WriteTo =
  | { type: 'sidecar' }
  | { type: 'store'; store: string; path: string }
  | { type: 'git'; url: string; repo: GithubRepo };

/** One entry of `media.ingest`. */
export interface IngestConfig {
  id: string;
  store: string;
  /** The folder to scan, without a slash at either end. Empty for the whole store. */
  path: string;
  layout: IngestLayout;
  /** For what an asset's own YAML doesn't say. */
  defaults: Pick<MediaAssetSpec, 'owner' | 'system' | 'access'>;
  schedule: SchedulerServiceTaskScheduleDefinition;
  /** Without it, nothing is written. */
  writeTo?: WriteTo;
}

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DEFAULT_SCHEDULE: SchedulerServiceTaskScheduleDefinition = {
  frequency: { minutes: 30 },
  timeout: { minutes: 10 },
};

const isPath = (path: string) =>
  path.split('/').every(part => !['', '.', '..'].includes(part));

function readWriteTo(
  config: Config | undefined,
  at: string,
  scan: { store: string; path: string },
  stores: string[],
): WriteTo | undefined {
  if (!config) {
    return undefined;
  }
  const invalid = (key: string, problem: string) =>
    new InputError(`Invalid config at ${at}.writeTo.${key}: ${problem}`);
  const type = config.getString('type');
  if (type === 'sidecar') {
    return { type };
  }
  if (type !== 'store' && type !== 'git') {
    throw invalid('type', `'${type}' is not one of sidecar, store, git`);
  }
  const path = config.getString('path').replace(/^\/|\/$/g, '');
  if (!isPath(path)) {
    throw invalid('path', `'${path}' must be a folder`);
  }
  if (type === 'store') {
    const store = config.getString('store');
    if (!stores.includes(store)) {
      throw invalid('store', `'${store}' is not in media.stores`);
    }
    if (
      store === scan.store &&
      (!scan.path || `${path}/`.startsWith(`${scan.path}/`))
    ) {
      throw invalid(
        'path',
        `'${path}' is in the folder that is scanned. For YAML beside the files, use type sidecar`,
      );
    }
    return { type, store, path };
  }
  const url = config.getString('url').replace(/(\.git)?\/*$/, '');
  const [, owner, name] =
    url.match(/^https?:\/\/[^/?#@]+\/([\w.-]+)\/([\w.-]+)$/) ?? [];
  if (!name) {
    throw invalid(
      'url',
      'must be a repo, such as https://github.com/me/catalog',
    );
  }
  const branch = config.getOptionalString('branch') ?? 'main';
  return { type, url, repo: { owner, name, branch, path } };
}

function readDefaults(config: Config, at: string): IngestConfig['defaults'] {
  const defaults = config.getConfig('defaults').get() as object;
  const unknown = Object.keys(defaults).find(
    key => !['owner', 'system', 'access'].includes(key),
  );
  if (unknown) {
    throw new InputError(
      `Invalid config at ${at}.defaults: '${unknown}' is not one of owner, system, access`,
    );
  }
  const parsed = getMediaAssetSpec({
    apiVersion: MEDIA_ASSET_API_VERSION,
    kind: MEDIA_ASSET_KIND,
    metadata: { name: 'defaults' },
    spec: {
      ...defaults,
      type: 'image',
      files: [
        { role: 'original', store: 'x', path: 'x', mimeType: 'image/png' },
      ],
    },
  })!;
  if (!parsed.success) {
    throw new InputError(
      `Invalid config at ${at}.defaults: ${parsed.errors
        .map(error => error.replace(/^spec\./, ''))
        .join('; ')}`,
    );
  }
  const { owner, system, access } = parsed.data;
  return { owner, ...(system && { system }), ...(access && { access }) };
}

/**
 * Reads and checks `media.ingest`; a bad config stops the backend from starting.
 * `stores` are the names of the ones in `media.stores`.
 */
export function readIngestConfigs(
  config: Config,
  stores: string[],
): IngestConfig[] {
  const seen = new Set<string>();
  const targets = new Set<string>();
  return (config.getOptionalConfigArray('media.ingest') ?? []).map(
    (entry, index) => {
      const at = `media.ingest[${index}]`;
      const invalid = (key: string, problem: string) =>
        new InputError(`Invalid config at ${at}.${key}: ${problem}`);
      const id = entry.getString('id');
      if (!ID.test(id)) {
        throw invalid('id', `'${id}' must have only a-z, 0-9 and -`);
      }
      if (seen.has(id)) {
        throw invalid('id', `'${id}' is there twice`);
      }
      seen.add(id);
      const store = entry.getString('store');
      if (!stores.includes(store)) {
        throw invalid('store', `'${store}' is not in media.stores`);
      }
      const path = (entry.getOptionalString('path') ?? '').replace(
        /^\/|\/$/g,
        '',
      );
      if (path && !isPath(path)) {
        throw invalid('path', `'${path}' has an empty, '.' or '..' part`);
      }
      const layout = entry.getString('layout');
      if (layout !== 'folder' && layout !== 'flat') {
        throw invalid('layout', `'${layout}' is not one of folder, flat`);
      }
      const writeTo = readWriteTo(
        entry.getOptionalConfig('writeTo'),
        at,
        { store, path },
        stores,
      );
      if (writeTo && writeTo.type !== 'sidecar') {
        const target = JSON.stringify(writeTo);
        if (targets.has(target)) {
          throw invalid('writeTo', 'another scan writes to the same folder');
        }
        targets.add(target);
      }
      return {
        id,
        store,
        path,
        layout,
        defaults: readDefaults(entry, at),
        schedule: entry.has('schedule')
          ? readSchedulerServiceTaskScheduleDefinitionFromConfig(
              entry.getConfig('schedule'),
            )
          : DEFAULT_SCHEDULE,
        ...(writeTo && { writeTo }),
      };
    },
  );
}
