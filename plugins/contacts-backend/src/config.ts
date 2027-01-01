import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import {
  ConfiguredGithubRepo,
  readGithubRepoConfig,
} from '@beverts312/backstage-plugin-catalog-repo-node';

/** The repo in `people.catalogRepo`, with the folder of the people. */
export type PeopleRepo = ConfiguredGithubRepo;

/** Reads `people.catalogRepo`; a bad config stops the backend. */
export function readPeopleRepo(config: Config): PeopleRepo | undefined {
  const key = 'people.catalogRepo';
  const entry = config.getOptionalConfig(key);
  return entry && readGithubRepoConfig(entry, key, 'people');
}

/** The `people.search`. */
export interface SearchConfig {
  /** All that the worker has, if undefined. */
  sites?: string[];
  namespace: string;
  taskQueue: string;
}

/** Reads `people.search`; a bad config stops the backend. */
export function readSearchConfig(config: Config): SearchConfig {
  const search = config.getOptionalConfig('people.search');
  const sites = search?.getOptionalStringArray('sites');
  if (sites?.length === 0) {
    throw new InputError(
      'people.search.sites must list at least one site. Leave it out for all',
    );
  }
  return {
    sites,
    namespace: search?.getOptionalString('namespace') ?? 'default',
    taskQueue: search?.getOptionalString('taskQueue') ?? 'sherlock',
  };
}
