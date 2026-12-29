import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { GithubRepo } from '@beverts312/backstage-plugin-catalog-repo-node';

/** The repo in `contacts.catalogRepo`, with the folder of the contacts. */
export interface ContactsRepo extends GithubRepo {
  /** Without a slash at the end. */
  url: string;
}

/** Reads `contacts.catalogRepo`; a bad config stops the backend. */
export function readContactsRepo(config: Config): ContactsRepo | undefined {
  const key = 'contacts.catalogRepo';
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
  const path = (entry.getOptionalString('path') ?? 'contacts').replace(
    /^\/+|\/+$/g,
    '',
  );
  if (path.split('/').some(part => ['', '.', '..'].includes(part))) {
    throw new InputError(
      `Invalid config at ${key}.path: must be a folder in the repo`,
    );
  }
  return {
    url,
    owner,
    name,
    branch: entry.getOptionalString('branch') ?? 'main',
    path,
  };
}
