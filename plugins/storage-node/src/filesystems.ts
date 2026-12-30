import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { FilesystemMount } from '@beverts312/backstage-plugin-storage-common';
import { isAbsolute, resolve } from 'path';
import { MountedFolder } from './MountedFolder';
import { StorageService } from './types';

/**
 * The file systems that `storage.mounts` allows. The catalog can say which file system is
 * at a path, but never make the backend open another folder than those in the config.
 */
export function createFilesystems(
  config?: Config,
): Pick<StorageService, 'hasFilesystems' | 'openFilesystem'> {
  const mounts = config?.getOptionalConfig('storage.mounts');
  if (!mounts) {
    return { hasFilesystems: false, openFilesystem: () => undefined };
  }
  const invalid = (key: string, problem: string) =>
    new InputError(`Invalid config at storage.mounts.${key}: ${problem}`);

  let self: string;
  try {
    self = stringifyEntityRef(parseEntityRef(mounts.getString('entity')));
  } catch (error) {
    throw invalid('entity', (error as Error).message);
  }
  const folders = new Map<string, MountedFolder>();
  mounts.getConfigArray('paths').forEach((entry, i) => {
    const read = (key: 'path' | 'folder', value: string) => {
      if (!isAbsolute(value) || resolve(value) === resolve('/')) {
        throw invalid(
          `paths[${i}].${key}`,
          'it must be the absolute path of a folder, other than /',
        );
      }
      return resolve(value);
    };
    const path = read('path', entry.getString('path'));
    const folder = read('folder', entry.getOptionalString('folder') ?? path);
    if (folders.has(path)) {
      throw invalid(`paths[${i}].path`, `'${path}' is there twice`);
    }
    // One for each, as it has the lock for writes.
    folders.set(path, new MountedFolder(path, folder));
  });

  return {
    hasFilesystems: folders.size > 0,
    openFilesystem: (all: FilesystemMount[]) =>
      all
        .filter(({ by }) => by === self)
        .map(({ path }) => folders.get(path))
        .find(Boolean),
  };
}
