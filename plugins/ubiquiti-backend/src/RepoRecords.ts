import {
  ANNOTATION_LOCATION,
  Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { setEntityAnnotations } from '@beverts312/backstage-plugin-catalog-repo-node';
import {
  getAnnotatedUbiquitiSite,
  UBIQUITI_SITE_ANNOTATION,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import {
  getUbiquitiAssociationsPath,
  parseUbiquitiAssociations,
  UbiquitiCatalogRepo,
} from '@beverts312/backstage-plugin-ubiquiti-node';
import { associationsIn, entitiesIn, FileEntity } from './repoFiles';

export const locationOf = (entity: Entity) =>
  entity.metadata.annotations?.[ANNOTATION_LOCATION] ?? '';

/** Where a location is on the base branch, if it is there. */
function pathInRepo(
  repo: UbiquitiCatalogRepo,
  location: string,
): string | undefined {
  const url = location.replace(/^url:/, '').split(/[?#]/)[0];
  const prefix = ['blob', 'tree', 'edit']
    .map(view => `${repo.url}/${view}/`)
    // GitHub does not mind the case, up to the branch.
    .find(start => url.toLowerCase().startsWith(start.toLowerCase()));
  if (!prefix) {
    return undefined;
  }
  try {
    const rest = decodeURIComponent(url.slice(prefix.length));
    return rest.startsWith(`${repo.branch}/`)
      ? rest.slice(repo.branch.length + 1)
      : undefined;
  } catch {
    return undefined;
  }
}

/** In full, or as it is if it isn't the ref of a site. */
export function toSiteRef(value: string | undefined): string | undefined {
  try {
    return getAnnotatedUbiquitiSite({
      apiVersion: '',
      kind: '',
      metadata: {
        name: '',
        annotations: value ? { [UBIQUITI_SITE_ANNOTATION]: value } : {},
      },
    });
  } catch {
    return value;
  }
}

/** What files in the catalog repo say about sites and clients. */
export class RepoRecords {
  readonly associationsPath: string;
  /** What the site's associations file lists. Empty if that is not valid. */
  readonly entries: Array<{ ref: string; clientMac?: string }> = [];
  /** What is wrong with the site's associations file. */
  readonly error?: string;
  /** Every entity that is linked to a client. */
  readonly links: Array<{ ref: string; macAddress: string }>;
  /** Every entity that has a file. */
  readonly refs: Set<string>;

  private readonly entities: Array<FileEntity & { path: string }>;
  private readonly listed: Array<{
    site?: string;
    ref: string;
    clientMac?: string;
  }>;

  constructor(
    private readonly repo: UbiquitiCatalogRepo,
    site: UbiquitiSiteRef,
    private readonly files: Array<{ path: string; content: string }>,
  ) {
    this.associationsPath = getUbiquitiAssociationsPath(repo, site);
    this.entities = files.flatMap(({ path, content }) =>
      entitiesIn(content).map(entity => ({ ...entity, path })),
    );
    this.listed = files
      .filter(({ path }) => path.startsWith(`${repo.associationsPath}/`))
      .flatMap(({ content }) => associationsIn(content));
    this.refs = new Set(this.entities.map(({ ref }) => ref));
    this.links = [...this.entities, ...this.listed].flatMap(
      ({ ref, clientMac }) => (clientMac ? { ref, macAddress: clientMac } : []),
    );
    const own = files.find(({ path }) => path === this.associationsPath);
    if (own) {
      try {
        this.entries = parseUbiquitiAssociations(own.content, site);
      } catch (error) {
        this.error = `${this.associationsPath} is not valid: ${
          (error as Error).message
        }`;
      }
    }
  }

  /** The file that the catalog reads an entity from, if it can be edited. */
  fileOf(entity: Entity): { path: string; entity: FileEntity } | undefined {
    const ref = stringifyEntityRef(entity);
    const path = pathInRepo(this.repo, locationOf(entity));
    const found = this.entities.find(e => e.path === path && e.ref === ref);
    if (!found) {
      return undefined;
    }
    try {
      const { content } = this.files.find(f => f.path === path)!;
      setEntityAnnotations(content, parseEntityRef(ref), {
        [UBIQUITI_SITE_ANNOTATION]: 'x',
      });
      return { path: found.path, entity: found };
    } catch {
      return undefined; // such as one that is in the file twice
    }
  }

  otherSitesOf(ref: string): Array<string | undefined> {
    return this.listed.filter(e => e.ref === ref).map(({ site }) => site);
  }

  /** Whether these files put an entity in a site, and those of `base` don't. */
  adds(ref: string, base: RepoRecords): boolean {
    const sitesIn = (records: RepoRecords) =>
      [...records.entities, ...records.listed]
        .filter(e => e.ref === ref && e.site)
        .map(({ site, clientMac }) => `${toSiteRef(site)} ${clientMac}`);
    const known = sitesIn(base);
    return sitesIn(this).some(site => !known.includes(site));
  }
}
