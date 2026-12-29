# catalog-repo-node

A node library for backend plugins that change the entity YAML in a catalog
repo on GitHub, by pull request or with a commit to the base branch.

## Opening a pull request

```ts
import {
  createGithubClient,
  publishPullRequest,
  readGithubRepoFiles,
  setEntityAnnotations,
} from '@beverts312/backstage-plugin-catalog-repo-node';

const repo = {
  owner: 'beverts312',
  name: 'catalog',
  branch: 'main',
  path: 'entities', // the folder to read; '' for the whole repo
};
const client = await createGithubClient({
  integrations: ScmIntegrations.fromConfig(config),
  repoUrl: 'https://github.com/beverts312/catalog',
});

const { files, sha } = await readGithubRepoFiles({ client, repo });
const file = files.find(({ path }) => path === 'entities/tv.yaml')!;
const content = setEntityAnnotations(
  file.content,
  { kind: 'Resource', namespace: 'default', name: 'tv' },
  { 'example.com/room': 'living-room' }, // null removes an annotation
);

const { status, url } = await publishPullRequest({
  client,
  repo,
  branch: 'my-plugin/tv',
  changes: [{ path: file.path, content }], // null content deletes a file
  baseSha: sha,
  title: 'Say which room the TV is in',
  body: 'Asked for by user:default/jane.',
});
```

**The library does not check permissions.** Everything is done with the
backend's credentials, so a plugin has to check what a user may change, and
should say in the body who asked.

- **`branch` is reset each time**, so use one that nothing else writes to.
  Publishing to it again updates its open pull request, and does nothing if
  that already has the same changes.
- **Pass the `sha` the files were read at.** The commit goes on top of it. If
  someone changed the same file since then, GitHub merges both or shows a
  conflict, so their change is not lost.
- `listOpenPullRequests` gives the open pull requests from branches with a given
  prefix, and the YAML files they add or change.
- `readGithubRepoFile` reads one file as it is in a commit, and `readGithubRepoConfig` reads
  a repo with its folder from the app config.
- `commitToBaseBranch` puts changes on the base branch in one commit instead. It
  is never forced: if the branch has changed since `sha`, or only takes pull
  requests, it throws a `ConflictError`.
- `closePullRequest` closes a branch's pull request and deletes the branch.
- `createBlobCache` remembers files between reads, so that only changed ones are read
  again. Keep it, and wrap each new client in it.

## Credentials

`createGithubClient` uses `integrations.github`, with a token or a GitHub App.
It needs `contents: write` and `pull-requests: write` on the repo. An app's
token lasts an hour, so make a client for each piece of work.

Any other Octokit client works too, or anything with its `request` method.

## Editing annotations

`setEntityAnnotations` edits only the lines of the annotations. Comments, key
order, formatting and other entities in the file stay as they are. An entity
written in a less common layout, such as `metadata: { name: tv }`, still gets
the right content, but its file may be reformatted.

## Editing entities

`updateEntityInYaml` makes an entity in a file equal to an object, for any of its
fields. Comments, key order and quotes stay, and so do other entities, but spacing may
change. `getEntityFromYaml` reads it first, `removeEntityFromYaml` takes it out, and
`entityToYaml` writes a new one:

```ts
const tv = { kind: 'Resource', namespace: 'default', name: 'tv' };
const entity = getEntityFromYaml(file.content, tv)!;
const content = updateEntityInYaml(file.content, tv, {
  ...entity,
  spec: { ...entity.spec, owner: 'group:default/family' },
});
```

What it wrote is read again to check it, and it throws rather than give a file that
says anything else.

## Without GitHub

`FakeGithub` behaves like GitHub for one repo, for tests and local development.
It is a `client` itself, and also works over HTTP in the place of GitHub's API:

```ts
import { FakeGithub } from '@beverts312/backstage-plugin-catalog-repo-node/testUtils';

const github = new FakeGithub({ 'entities/tv.yaml': 'kind: Resource' });
await publishPullRequest({ client: github, ... });
github.merge(100); // the first pull request's number
github.filesOn('main');

const server = await github.listen(); // use server.url as `apiBaseUrl`
await server.close();
```

Over HTTP, the token is `fake-token`.
[`packages/dev-backend`](../../packages/dev-backend/README.md) runs one.
