import { Entity } from '@backstage/catalog-model';
import { getCloudResourceSpec } from '@beverts312/backstage-plugin-cloud-resources-common';

/** Where something mounts a file system. @public */
export interface FilesystemMount {
  /** The full entity ref of what mounts it. */
  by: string;
  /** The absolute path there. */
  path: string;
}

/**
 * Where the file system that an entity stands for is mounted: a cloud resource of the
 * type `filesystem` with `mounts`. Empty for any other entity.
 *
 * @public
 */
export function getFilesystemMounts(entity: Entity): FilesystemMount[] {
  const spec = getCloudResourceSpec(entity);
  return spec?.success && spec.data.type === 'filesystem'
    ? spec.data.mounts ?? []
    : [];
}

/**
 * The full entity ref of the machine that has the file system, such as a NAS. Undefined
 * if the entity doesn't say, or isn't a file system.
 *
 * @public
 */
export function getFilesystemServer(entity: Entity): string | undefined {
  const spec = getCloudResourceSpec(entity);
  return spec?.success && spec.data.type === 'filesystem'
    ? spec.data.server
    : undefined;
}
