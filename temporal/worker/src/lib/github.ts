import { GithubClient } from '@beverts312/backstage-plugin-cloud-resources-import';
import { RepoRef } from '../types';

type RepoName = Pick<RepoRef, 'owner' | 'name'>;

export async function getRepo(client: GithubClient, repo: RepoName) {
  const { data } = await client.request('GET /repos/{owner}/{repo}', {
    owner: repo.owner,
    repo: repo.name,
  });
  return {
    archived: Boolean(data.archived),
    defaultBranch: data.default_branch as string,
  };
}

/** Update the open pull request from `head`, or open one. */
export async function upsertPullRequest(
  client: GithubClient,
  options: { repo: RepoRef; head: string; title: string; body: string },
): Promise<{ number: number; url: string }> {
  const { repo, head, title, body } = options;
  const coords = { owner: repo.owner, repo: repo.name };
  const { data: open } = await client.request(
    'GET /repos/{owner}/{repo}/pulls',
    {
      ...coords,
      state: 'open',
      head: `${repo.owner}:${head}`,
      base: repo.baseBranch,
      per_page: 1,
    },
  );
  const { data: pull } = open.length
    ? await client.request('PATCH /repos/{owner}/{repo}/pulls/{pull_number}', {
        ...coords,
        pull_number: open[0].number,
        title,
        body,
      })
    : await client.request('POST /repos/{owner}/{repo}/pulls', {
        ...coords,
        head,
        base: repo.baseBranch,
        title,
        body,
      });
  return { number: pull.number, url: pull.html_url };
}
