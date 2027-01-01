import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import {
  ConfiguredGithubRepo,
  readGithubRepoConfig,
} from '@beverts312/backstage-plugin-catalog-repo-node';
import { readGcsConfig } from '@beverts312/backstage-plugin-gcs-node';

/** The repo in `people.catalogRepo`, with the folder of the people. */
export type PeopleRepo = ConfiguredGithubRepo;

/** Reads `people.catalogRepo`; a bad config stops the backend. */
export function readPeopleRepo(config: Config): PeopleRepo | undefined {
  const key = 'people.catalogRepo';
  const entry = config.getOptionalConfig(key);
  return entry && readGithubRepoConfig(entry, key, 'people');
}

/** The bucket in `people.catalogBucket`, with the folder of the people. */
export interface PeopleBucket {
  /** One of `gcs.buckets`. */
  name: string;
  /** Relative to the bucket's `prefix` there, without a slash at the end. */
  path: string;
}

/** Reads `people.catalogBucket`; a bad config stops the backend. */
export function readPeopleBucket(config: Config): PeopleBucket | undefined {
  const key = 'people.catalogBucket';
  const entry = config.getOptionalConfig(key);
  if (!entry) {
    return undefined;
  }
  if (config.has('people.catalogRepo')) {
    throw new InputError(
      `Invalid config at ${key}: people are either there or in people.catalogRepo. Set the other one to null`,
    );
  }
  const name = entry.getString('name');
  const bucket = readGcsConfig(config).buckets.find(b => b.name === name);
  if (!bucket) {
    throw new InputError(
      `Invalid config at ${key}.name: '${name}' is not in gcs.buckets`,
    );
  }
  if (bucket.http !== 'none') {
    // That doesn't ask whether someone may see people.
    throw new InputError(
      `Invalid config at ${key}.name: '${name}' must not have \`http: ${bucket.http}\` in gcs.buckets, as others could read the files of people`,
    );
  }
  const path = (entry.getOptionalString('path') ?? 'people').replace(
    /^\/+|\/+$/g,
    '',
  );
  if (
    path.includes('\\') ||
    path.split('/').some(part => ['', '.', '..'].includes(part))
  ) {
    throw new InputError(
      `Invalid config at ${key}.path: must be a folder in the bucket`,
    );
  }
  return { name, path };
}

/** Whether a provider in `catalog.providers.gcs` can add people from the bucket. */
export function hasPeopleProvider(config: Config, bucket: PeopleBucket) {
  const providers = config.getOptionalConfig('catalog.providers.gcs');
  return (providers?.keys() ?? []).some(id => {
    const provider = providers!.getConfig(id);
    const allow = provider.getOptional('allow');
    return (
      provider.getOptionalString('bucket') === bucket.name &&
      Array.isArray(allow) &&
      allow.some(
        item =>
          String((item as any)?.kind ?? item).toLocaleLowerCase('en-US') ===
          'user',
      )
    );
  });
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
