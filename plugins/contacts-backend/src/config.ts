import { Config } from '@backstage/config';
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
