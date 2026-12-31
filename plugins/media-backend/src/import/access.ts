import {
  HttpAuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import {
  KubernetesValidatorFunctions,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { InputError, NotAllowedError, NotFoundError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { mediaAssetImportPermission } from '@beverts312/backstage-plugin-media-common';
import { storageObjectReadPermission } from '@beverts312/backstage-plugin-storage-common';
import express from 'express';

/** Checks who may import files, and from where. */
export type ImportAccess = ReturnType<typeof createImportAccess>;

export function createImportAccess(options: {
  catalog: CatalogService;
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
}) {
  const { catalog, httpAuth, permissions } = options;

  async function authorize(req: express.Request) {
    const credentials = await httpAuth.credentials(req, { allow: ['user'] });
    const decisions = await permissions.authorize(
      [
        { permission: mediaAssetImportPermission },
        // Who can see the asset can see the file, so they have to be able to already.
        { permission: storageObjectReadPermission },
      ],
      { credentials },
    );
    if (decisions.some(({ result }) => result !== AuthorizeResult.ALLOW)) {
      throw new NotAllowedError(
        `Needs the permissions ${mediaAssetImportPermission.name} and ${storageObjectReadPermission.name}`,
      );
    }
    return credentials;
  }

  /** Finds a bucket or file system as the user who asks for it, and gives its full entity ref. */
  async function findBucket(
    value: unknown,
    credentials: Awaited<ReturnType<typeof authorize>>,
  ): Promise<string> {
    let ref;
    try {
      ref = parseEntityRef(value as string);
    } catch {
      throw new InputError(
        'bucket: Must be the entity ref of a bucket or file system',
      );
    }
    const isBucket =
      ref.kind.toLowerCase() === 'resource' &&
      KubernetesValidatorFunctions.isValidObjectName(ref.name) &&
      KubernetesValidatorFunctions.isValidNamespace(
        ref.namespace.toLowerCase(),
      );
    const bucket = stringifyEntityRef(ref);
    if (!isBucket || !(await catalog.getEntityByRef(bucket, { credentials }))) {
      throw new NotFoundError(
        'There is no such bucket or file system in the catalog',
      );
    }
    return bucket;
  }

  return { authorize, findBucket };
}
