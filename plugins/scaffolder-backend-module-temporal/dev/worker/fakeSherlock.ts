import { defineQuery, setHandler, sleep } from '@temporalio/workflow';

/**
 * Stands in for temporal/sherlock-worker, which the contacts plugin searches for
 * social profiles with. It has the same name, input and result, and asks no site.
 */

const progress = defineQuery<{ done: number; total: number }>('progress');

const SITES = [
  { site: 'GitHub', status: 'found', url: 'https://www.github.com/' },
  { site: 'GitLab', status: 'found', url: 'https://gitlab.com/' },
  { site: 'Vimeo', status: 'not-found' },
  { site: 'YouTube', status: 'unknown', reason: 'blocked' },
];

/** Takes a few seconds, to see it run. */
export async function findProfilesWorkflow(input: {
  usernames: string[];
  sites?: string[];
}) {
  const sites = SITES.filter(({ site }) => input.sites?.includes(site) ?? true);
  const total = input.usernames.length * sites.length;
  let done = 0;
  setHandler(progress, () => ({ done, total }));
  const results = [];
  for (const { site, status, url, reason } of sites) {
    await sleep('1 second');
    for (const username of input.usernames) {
      results.push({
        username,
        site,
        status,
        url: url ? `${url}${username}` : null,
        reason: reason ?? null,
      });
      done += 1;
    }
  }
  return { results };
}
