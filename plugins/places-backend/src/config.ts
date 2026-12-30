import { Config } from '@backstage/config';
import {
  ConfiguredGithubRepo,
  readGithubRepoConfig,
} from '@beverts312/backstage-plugin-catalog-repo-node';

/** The repo in `places.catalogRepo`, with the folder of the places. */
export type PlacesRepo = ConfiguredGithubRepo;

/** Reads `places.catalogRepo`; a bad config stops the backend. */
export function readPlacesRepo(config: Config): PlacesRepo | undefined {
  const key = 'places.catalogRepo';
  const entry = config.getOptionalConfig(key);
  return entry && readGithubRepoConfig(entry, key, 'places');
}
