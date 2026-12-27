import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';

/**
 * What the names of the branches start with that this plugin opens pull
 * requests from.
 *
 * @public
 */
export const UBIQUITI_BRANCH_PREFIX = 'ubiquiti/';

/** The repo that pull requests go to, from `ubiquiti.catalogRepo`. @public */
export interface UbiquitiCatalogRepo {
  /** Such as `https://github.com/beverts312/catalog`. */
  url: string;
  owner: string;
  name: string;
  /** The base branch. */
  branch: string;
  /** The folder that imported clients go in, with a folder for each site. */
  path: string;
  /** The folder with an associations file for each site. */
  associationsPath: string;
}

/**
 * Reads and checks `ubiquiti.catalogRepo`. Undefined if it is not set.
 *
 * @public
 */
export function readUbiquitiCatalogRepo(
  config: Config,
): UbiquitiCatalogRepo | undefined {
  const key = 'ubiquiti.catalogRepo';
  const entry = config.getOptionalConfig(key);
  if (!entry) {
    return undefined;
  }
  const url = entry.getString('url').replace(/(\.git)?\/*$/, '');
  const [, owner, name] =
    url.match(/^https?:\/\/[^/?#@]+\/([\w.-]+)\/([\w.-]+)$/) ?? [];
  if (!name) {
    throw new InputError(
      `Invalid config at ${key}.url: must be a repo, such as https://github.com/me/catalog`,
    );
  }
  const readFolder = (field: string, defaultValue: string) => {
    const folder = (entry.getOptionalString(field) ?? defaultValue).replace(
      /^\/+|\/+$/g,
      '',
    );
    if (folder.split('/').some(part => ['', '.', '..'].includes(part))) {
      throw new InputError(
        `Invalid config at ${key}.${field}: must be a folder in the repo`,
      );
    }
    return folder;
  };
  const path = readFolder('path', 'ubiquiti');
  const associationsPath = readFolder(
    'associationsPath',
    'ubiquiti-associations',
  );
  if (
    `${path}/`.startsWith(`${associationsPath}/`) ||
    `${associationsPath}/`.startsWith(`${path}/`)
  ) {
    // The catalog reads one, and would give errors for the other.
    throw new InputError(
      `Invalid config at ${key}: path and associationsPath can't be in each other`,
    );
  }
  return {
    url,
    owner,
    name,
    branch: entry.getOptionalString('branch') ?? 'main',
    path,
    associationsPath,
  };
}
