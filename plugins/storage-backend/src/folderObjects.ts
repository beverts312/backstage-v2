import { MountedFolder } from '@beverts312/backstage-plugin-storage-node';
import { Readable } from 'stream';

/** What can be read of a bucket or file system. */
export interface ObjectSource {
  list(options: {
    prefix: string;
    pageToken?: string;
    maxResults: number;
  }): Promise<{
    objects: Array<{ key: string; size: number; updated: Date }>;
    prefixes: string[];
    nextPageToken?: string;
  }>;
  head(key: string): Promise<{ size: number; contentType: string } | undefined>;
  read(key: string): Promise<Readable>;
}

/** What a NAS or a Mac keeps for itself: thumbnails, deleted files and hidden files. */
const isHidden = (path: string) =>
  /^(\.|@eaDir$|#recycle$)/.test(path.slice(path.lastIndexOf('/') + 1));

/** A file system, as if it was a bucket that can only be read. */
export function toObjectSource(folder: MountedFolder): ObjectSource {
  return {
    async list({ prefix, ...options }) {
      const { files, folders, nextPageToken } = await folder.list({
        ...options,
        ...(prefix && { folder: prefix.slice(0, -1) }),
      });
      return {
        objects: files
          .filter(({ path }) => !isHidden(path))
          .map(({ path, size, updated }) => ({ key: path, size, updated })),
        prefixes: folders.filter(p => !isHidden(p)).map(p => `${p}/`),
        nextPageToken,
      };
    },
    async head(key) {
      const file = await folder.head(key);
      return (
        file && { size: file.size, contentType: 'application/octet-stream' }
      );
    },
    read: key => folder.read(key),
  };
}
