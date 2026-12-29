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
import {
  createMediaEntityLocation,
  getMediaEntityPath,
  readMediaDefaults,
} from '@beverts312/backstage-plugin-media-node';

/** Where the YAML of an asset is. */
export type Place = {
  /** For people. */
  source: string;
  url?: string;
} & (
  | { type: 'git'; repo: ConfiguredGithubRepo; path: string }
  /** In the default entity bucket, under the name of the asset. */
  | { type: 'bucket'; name: string }
  /** Backstage can't, or isn't configured to, write there. */
  | { type: 'other' }
);

/** Finds the YAML of assets. */
export class Places {
  private readonly repo?: ConfiguredGithubRepo;
  private readonly entityBucket?: string;

  /** Throws if `media.catalogRepo` or `media.defaults` is wrong. */
  constructor(config: Config) {
    const repo = config.getOptionalConfig('media.catalogRepo');
    this.repo =
      repo && readGithubRepoConfig(repo, 'media.catalogRepo', 'media');
    this.entityBucket = readMediaDefaults(config).entityBucket;
  }

  find(entity: Entity): Place {
    const { annotations = {}, name } = entity.metadata;
    // The catalog sets it, so YAML can't point to another file.
    const location = annotations[ANNOTATION_LOCATION] ?? '';
    const { entityBucket } = this;
    if (
      entityBucket &&
      location === createMediaEntityLocation(entityBucket, name)
    ) {
      return {
        type: 'bucket',
        name,
        source: `${entityBucket}: ${getMediaEntityPath(name)}`,
      };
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

  private findInRepo(target: string): Place | undefined {
    const { repo } = this;
    if (repo) {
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
