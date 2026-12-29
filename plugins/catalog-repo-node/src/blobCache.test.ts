import { createBlobCache } from './blobCache';
import { readGithubRepoFiles } from './github';
import { FakeGithub } from './testUtils';

it('reads each version of a file once, also with another client', async () => {
  const github = new FakeGithub({ 'a.yaml': 'kind: A', 'b.yaml': 'kind: B' });
  const request = jest.spyOn(github, 'request');
  const blobs = () =>
    request.mock.calls.filter(([route]) => route.includes('/git/blobs/'))
      .length;
  const cached = createBlobCache();
  const repo = { owner: 'o', name: 'r', branch: 'main', path: '' };
  const read = () =>
    readGithubRepoFiles({
      client: cached({ request: (...args) => github.request(...args) }),
      repo,
    });
  const { files } = await read();
  expect(files.map(({ content }) => content)).toEqual(['kind: A', 'kind: B']);
  expect(blobs()).toBe(2);
  expect((await read()).files).toEqual(files);
  expect(blobs()).toBe(2);
});
