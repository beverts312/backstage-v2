import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { GithubRepo } from './types';

/** A folder in a repo, from the app config. @public */
export interface ConfiguredGithubRepo extends GithubRepo {
  /** Of the repo, without a slash at the end. */
  url: string;
}

/**
 * Reads `url`, `branch` and `path` of a repo in the app config. Throws an `InputError`
 * that names the field if one is wrong.
 *
 * @param key - Where the config is, for errors.
 * @param defaultPath - Without it, `path` is required.
 * @public
 */
export function readGithubRepoConfig(
  config: Config,
  key: string,
  defaultPath?: string,
): ConfiguredGithubRepo {
  const url = config.getString('url').replace(/(\.git)?\/*$/, '');
  const [, owner, name] =
    url.match(/^https?:\/\/[^/?#@]+\/([\w.-]+)\/([\w.-]+)$/) ?? [];
  if (!name) {
    throw new InputError(
      `Invalid config at ${key}.url: must be a repo, such as https://github.com/me/catalog`,
    );
  }
  const path = (
    (defaultPath === undefined
      ? config.getString('path')
      : config.getOptionalString('path')) ?? defaultPath!
  ).replace(/^\/+|\/+$/g, '');
  if (path.split('/').some(part => ['', '.', '..'].includes(part))) {
    throw new InputError(
      `Invalid config at ${key}.path: must be a folder in the repo`,
    );
  }
  return {
    url,
    owner,
    name,
    branch: config.getOptionalString('branch') ?? 'main',
    path,
  };
}
