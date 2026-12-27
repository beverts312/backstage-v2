import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { InputError } from '@backstage/errors';
import { ScmIntegrationRegistry } from '@backstage/integration';
import {
  createGithubClient,
  readGithubRepoFiles,
} from '@beverts312/backstage-plugin-catalog-repo-node';
import {
  getUbiquitiSiteEntityRef,
  normalizeMacAddress,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { parse } from 'yaml';
import { UbiquitiCatalogRepo } from './catalogRepo';

/** An entity that a site's associations file lists. @public */
export interface UbiquitiAssociation {
  /** The full ref of the entity. */
  ref: string;
  /** The MAC address of the client that the entity stands for. */
  clientMac?: string;
}

/** The associations files of all sites, at one commit. @public */
export interface UbiquitiAssociations {
  /**
   * What a site's file lists, or an empty list if it has no file. Throws an
   * `InputError` if the file is not valid.
   */
  forSite(site: UbiquitiSiteRef): UbiquitiAssociation[];
}

/** The path of a site's associations file in the catalog repo. @public */
export function getUbiquitiAssociationsPath(
  repo: UbiquitiCatalogRepo,
  { console: name, site }: UbiquitiSiteRef,
): string {
  return `${repo.associationsPath}/${name}-${site}.yaml`;
}

/**
 * Reads the associations files in the catalog repo. Throws if the repo can't
 * be read, which is not the same as a site that has no file.
 *
 * @public
 */
export async function readUbiquitiAssociations(options: {
  integrations: ScmIntegrationRegistry;
  repo: UbiquitiCatalogRepo;
}): Promise<UbiquitiAssociations> {
  const { integrations, repo } = options;
  const client = await createGithubClient({ integrations, repoUrl: repo.url });
  // Not one file at a time: for one file, GitHub answers the same if it does
  // not exist as if the credentials can't read the repo any more.
  const { files } = await readGithubRepoFiles({
    client,
    repo: { ...repo, path: repo.associationsPath },
  });
  return {
    forSite(site) {
      const path = getUbiquitiAssociationsPath(repo, site);
      const file = files.find(candidate => candidate.path === path);
      if (!file) {
        return [];
      }
      try {
        return parseUbiquitiAssociations(file.content, site);
      } catch (error) {
        throw new InputError(
          `${path} is not valid: ${(error as Error).message}`,
        );
      }
    },
  };
}

/**
 * What the associations file of a site lists. Throws if it is not valid.
 *
 * @public
 */
export function parseUbiquitiAssociations(
  content: string,
  site: UbiquitiSiteRef,
): UbiquitiAssociation[] {
  const siteRef = getUbiquitiSiteEntityRef(site);
  const file = parse(content);
  if (toRef(file?.site, 'site') !== siteRef) {
    throw new InputError(`site: must be ${siteRef}`);
  }
  if (!Array.isArray(file.entities)) {
    throw new InputError('entities: must be a list');
  }
  const associations = file.entities.map((entry: any, index: number) => {
    const field = `entities.${index}`;
    const ref = toRef(entry?.ref, `${field}.ref`);
    if (ref === siteRef) {
      throw new InputError(`${field}.ref: is the site itself`);
    }
    if (entry.clientMac === undefined) {
      return { ref };
    }
    const clientMac = normalizeMacAddress(String(entry.clientMac));
    if (!clientMac) {
      throw new InputError(`${field}.clientMac: must be a MAC address`);
    }
    return { ref, clientMac };
  });
  const refs = associations.map(({ ref }: UbiquitiAssociation) => ref);
  const duplicate = refs.find(
    (ref: string, i: number) => refs.indexOf(ref) < i,
  );
  if (duplicate) {
    throw new InputError(`entities: ${duplicate} is listed twice`);
  }
  return associations;
}

function toRef(value: unknown, field: string): string {
  try {
    if (typeof value === 'string') {
      return stringifyEntityRef(parseEntityRef(value));
    }
  } catch {
    // reported below
  }
  throw new InputError(
    `${field}: must be an entity ref with its kind, such as resource:default/tv`,
  );
}
