import {
  ANNOTATION_EDIT_URL,
  ANNOTATION_LOCATION,
  Entity,
} from '@backstage/catalog-model';
import { Config } from '@backstage/config';
import {
  ConfiguredGithubRepo,
  readGithubRepoConfig,
} from '@beverts312/backstage-plugin-catalog-repo-node';
import { Defaults } from './fields';

/** Where the YAML of an asset is. */
export type Place = {
  /** For people. */
  source: string;
  url?: string;
} & (
  | {
      type: 'store';
      scanId: string;
      store: string;
      path: string;
      defaults: Defaults;
    }
  | { type: 'git'; repo: ConfiguredGithubRepo; path: string }
  /** Backstage can't, or isn't configured to, write there. */
  | { type: 'other'; problem?: string }
);

interface Scan {
  store: string;
  layout: string;
  /** Where its YAML is. */
  yamlStore: string;
  canWrite: boolean;
  defaults: Defaults;
}

/** Finds the YAML of assets. The catalog module checks `media.ingest`. */
export class Places {
  private readonly scans = new Map<string, Scan>();
  private readonly repos: ConfiguredGithubRepo[] = [];

  /** Throws if `media.catalogRepo` is wrong. */
  constructor(config: Config) {
    const repo = config.getOptionalConfig('media.catalogRepo');
    if (repo) {
      this.repos.push(readGithubRepoConfig(repo, 'media.catalogRepo', 'media'));
    }
    (config.getOptionalConfigArray('media.ingest') ?? []).forEach((scan, i) => {
      const writeTo = scan.getOptionalConfig('writeTo');
      const type = writeTo?.getString('type');
      if (type === 'git') {
        this.repos.push(
          readGithubRepoConfig(writeTo!, `media.ingest[${i}].writeTo`),
        );
      }
      const store = scan.getString('store');
      this.scans.set(scan.getString('id'), {
        store,
        layout: scan.getString('layout'),
        yamlStore: type === 'store' ? writeTo!.getString('store') : store,
        canWrite: type === 'sidecar' || type === 'store',
        defaults: scan.getOptional<Defaults>('defaults') ?? {},
      });
    });
  }

  find(entity: Entity): Place {
    const { annotations = {} } = entity.metadata;
    // The catalog and our scans set it, so YAML can't point to another file.
    const location = annotations[ANNOTATION_LOCATION] ?? '';
    const [, scanId, path] =
      location.match(/^media-ingest:([a-z0-9-]+)\/(.+)$/) ?? [];
    const scan = this.scans.get(scanId);
    if (scan) {
      return this.findInStore(scan, scanId, path);
    }
    const target = location.replace(/^url:/, '');
    return (
      this.findInRepo(target) ?? {
        type: 'other',
        source: target || 'the catalog',
        url: [annotations[ANNOTATION_EDIT_URL], target].find(url =>
          /^https?:\/\//.test(url ?? ''),
        ),
      }
    );
  }

  private findInStore(scan: Scan, scanId: string, path: string): Place {
    if (!/(^|[/.])asset\.ya?ml$/i.test(path)) {
      // It has none, so the path is that of its files.
      const wanted = `${path}${scan.layout === 'flat' ? '.' : '/'}asset.yaml`;
      return {
        type: 'other',
        source: `${scan.store}: ${wanted}`,
        problem:
          "This file isn't there yet. The asset only has its media files.",
      };
    }
    const source = `${scan.canWrite ? scan.yamlStore : scan.store}: ${path}`;
    return scan.canWrite
      ? {
          type: 'store',
          source,
          scanId,
          store: scan.yamlStore,
          path,
          defaults: scan.defaults,
        }
      : { type: 'other', source };
  }

  private findInRepo(target: string): Place | undefined {
    for (const repo of this.repos) {
      for (const view of ['blob', 'tree']) {
        const root = `${repo.url}/${view}/${repo.branch}/`;
        if (target.toLowerCase().startsWith(root.toLowerCase())) {
          let path: string;
          try {
            path = decodeURIComponent(
              target.slice(root.length).replace(/[?#].*$/, ''),
            );
          } catch {
            return undefined;
          }
          const isInFolder =
            path.startsWith(`${repo.path}/`) &&
            path.split('/').every(part => !['', '.', '..'].includes(part));
          if (isInFolder) {
            const encoded = path.split('/').map(encodeURIComponent).join('/');
            return {
              type: 'git',
              repo,
              path,
              source: `${repo.owner}/${repo.name}: ${path}`,
              url: `${repo.url}/blob/${encodeURI(repo.branch)}/${encoded}`,
            };
          }
        }
      }
    }
    return undefined;
  }
}
