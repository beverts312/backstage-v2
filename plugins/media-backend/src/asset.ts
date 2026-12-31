import {
  BackstageCredentials,
  HttpAuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import {
  KubernetesValidatorFunctions,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { NotFoundError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  AuthorizeResult,
  ResourcePermission,
} from '@backstage/plugin-permission-common';
import { MEDIA_ASSET_KIND } from '@beverts312/backstage-plugin-media-common';
import express from 'express';

/**
 * Finds an asset as the user who asks, and whether they have each of some permissions
 * for it. An asset that they can't see looks the same as none.
 */
export async function findAsset(
  options: { catalog: CatalogService; permissions: PermissionsService },
  credentials: BackstageCredentials,
  asset: { namespace: string; name: string },
  wanted: ResourcePermission<'catalog-entity'>[],
) {
  const { catalog, permissions } = options;
  const { namespace, name } = asset;
  const ref = stringifyEntityRef({ kind: MEDIA_ASSET_KIND, namespace, name });
  const entity =
    KubernetesValidatorFunctions.isValidNamespace(namespace.toLowerCase()) &&
    KubernetesValidatorFunctions.isValidObjectName(name)
      ? await catalog.getEntityByRef(ref, { credentials })
      : undefined;
  if (!entity) {
    throw new NotFoundError('Media asset not found');
  }
  const decisions = await permissions.authorize(
    wanted.map(permission => ({ permission, resourceRef: ref })),
    { credentials },
  );
  return {
    entity,
    ref,
    can: decisions.map(({ result }) => result === AuthorizeResult.ALLOW),
  };
}

/** Finds the asset in a URL, as {@link findAsset} does. */
export function createAssetFinder(options: {
  catalog: CatalogService;
  httpAuth: HttpAuthService;
  permissions: PermissionsService;
}) {
  return async (
    req: express.Request,
    wanted: ResourcePermission<'catalog-entity'>[],
  ) => {
    const credentials = await options.httpAuth.credentials(req, {
      allow: ['user'],
    });
    const { namespace, name } = req.params;
    return {
      credentials,
      ...(await findAsset(options, credentials, { namespace, name }, wanted)),
    };
  };
}
