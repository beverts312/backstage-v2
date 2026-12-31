import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import {
  ConfiguredGithubRepo,
  readGithubRepoConfig,
} from '@beverts312/backstage-plugin-catalog-repo-node';

/** The repo in `contacts.catalogRepo`, with the folder of the contacts. */
export type ContactsRepo = ConfiguredGithubRepo;

/** Reads `contacts.catalogRepo`; a bad config stops the backend. */
export function readContactsRepo(config: Config): ContactsRepo | undefined {
  const key = 'contacts.catalogRepo';
  const entry = config.getOptionalConfig(key);
  return entry && readGithubRepoConfig(entry, key, 'contacts');
}

/** The `contacts.search`. */
export interface SearchConfig {
  /** All that the worker has, if undefined. */
  sites?: string[];
  namespace: string;
  taskQueue: string;
}

/** Reads `contacts.search`; a bad config stops the backend. */
export function readSearchConfig(config: Config): SearchConfig {
  const search = config.getOptionalConfig('contacts.search');
  const sites = search?.getOptionalStringArray('sites');
  if (sites?.length === 0) {
    throw new InputError(
      'contacts.search.sites must list at least one site. Leave it out for all',
    );
  }
  return {
    sites,
    namespace: search?.getOptionalString('namespace') ?? 'default',
    taskQueue: search?.getOptionalString('taskQueue') ?? 'sherlock',
  };
}
