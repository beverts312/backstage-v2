import { GithubClient } from './types';

const BLOB_ROUTE = 'GET /repos/{owner}/{repo}/git/blobs/{file_sha}';

/**
 * Remembers the contents of files by their SHA, which never change. GitHub gives them
 * one at a time, so without this, `readGithubRepoFiles` sends a request for every file
 * each time. Keep it, and wrap each new client in it.
 *
 * @public
 */
export function createBlobCache(options?: {
  /** The most files to remember. Past that, it starts again. Defaults to 5000. */
  maxFiles?: number;
}): (client: GithubClient) => GithubClient {
  const { maxFiles = 5000 } = options ?? {};
  const blobs = new Map<string, Promise<{ data: any }>>();
  return client => ({
    request: (route, params) => {
      if (route !== BLOB_ROUTE) {
        return client.request(route, params);
      }
      const key = String(params?.file_sha);
      let blob = blobs.get(key);
      if (!blob) {
        if (blobs.size >= maxFiles) {
          blobs.clear();
        }
        blob = client.request(route, params);
        blobs.set(key, blob);
        blob.catch(() => blobs.delete(key));
      }
      return blob;
    },
  });
}
