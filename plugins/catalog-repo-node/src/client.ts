import { InputError } from '@backstage/errors';
import {
  DefaultGithubCredentialsProvider,
  GithubCredentialsProvider,
  ScmIntegrationRegistry,
} from '@backstage/integration';
import { Octokit } from '@octokit/core';
import { GithubClient } from './types';

/**
 * A GitHub client for one repo, with the credentials of Backstage's GitHub
 * integration (`integrations.github`): a token or a GitHub App.
 *
 * An app's token lasts an hour, so make a client for each piece of work
 * instead of keeping one.
 *
 * @public
 */
export async function createGithubClient(options: {
  integrations: ScmIntegrationRegistry;
  /** The repo, e.g. `https://github.com/beverts312/catalog`. */
  repoUrl: string;
  /** Defaults to the credentials in `integrations`. */
  credentialsProvider?: GithubCredentialsProvider;
}): Promise<GithubClient> {
  const { integrations, repoUrl } = options;
  const integration = integrations.github.byUrl(repoUrl);
  if (!integration) {
    throw new InputError(
      `No GitHub integration is configured for ${repoUrl}; see integrations.github`,
    );
  }
  const provider =
    options.credentialsProvider ??
    DefaultGithubCredentialsProvider.fromIntegrations(integrations);
  const { token } = await provider.getCredentials({ url: repoUrl });
  if (!token) {
    throw new InputError(
      `The GitHub integration for ${repoUrl} has no credentials; set a token or a GitHub App in integrations.github`,
    );
  }
  return new Octokit({
    auth: token,
    baseUrl: integration.config.apiBaseUrl,
  }) as GithubClient;
}
