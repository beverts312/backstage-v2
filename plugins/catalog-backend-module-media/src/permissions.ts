import { Entity } from '@backstage/catalog-model';
import { catalogEntityPermissionResourceRef } from '@backstage/plugin-catalog-node/alpha';
import {
  createConditionExports,
  createPermissionRule,
} from '@backstage/plugin-permission-node';
import {
  MEDIA_ACCESS_ROLES,
  MediaAssetSpec,
} from '@beverts312/backstage-plugin-media-common';
import { z } from 'zod';

/** The lists in `spec.access` that give each role, besides being the owner. */
const LISTS = {
  reader: ['readers', 'editors', 'admins'],
  editor: ['editors', 'admins'],
  admin: ['admins'],
} as const;

/**
 * Allows media assets and collections for which someone has a role, or a higher one. Everyone
 * is a reader of one that lists none.
 *
 * It relies on `MediaProcessor` to store entity refs in full. It says nothing
 * sensible about other kinds, so combine it with `isEntityKind`.
 *
 * @public
 */
export const hasMediaRole = createPermissionRule({
  name: 'HAS_MEDIA_ROLE',
  description:
    'Allow media assets and collections for which one of the claims has a role',
  resourceRef: catalogEntityPermissionResourceRef,
  paramsSchema: z.object({
    role: z
      .enum(MEDIA_ACCESS_ROLES)
      .describe('The role, which a higher one includes'),
    claims: z
      .array(z.string())
      .describe('Entity refs of the user and their groups'),
  }),
  apply: (entity: Entity, { role, claims }) => {
    const { owner, access } = (entity.spec ?? {}) as Partial<MediaAssetSpec>;
    if (role === 'reader' && access?.readers === undefined) {
      return true;
    }
    const allowed = new Set(claims.map(claim => claim.toLowerCase()));
    return [owner, ...LISTS[role].flatMap(list => access?.[list] ?? [])].some(
      ref => ref !== undefined && allowed.has(ref.toLowerCase()),
    );
  },
  toQuery: ({ role, claims }) => ({
    anyOf: [
      { key: 'spec.owner', values: claims },
      ...LISTS[role].map(list => ({
        key: `spec.access.${list}`,
        values: claims,
      })),
      ...(role === 'reader' ? [{ not: { key: 'spec.access.readers' } }] : []),
    ],
  }),
});

const { conditions } = createConditionExports({
  resourceRef: catalogEntityPermissionResourceRef,
  rules: { hasMediaRole },
});

/**
 * Conditions on media assets for permission policies. Use them with the
 * catalog's own `catalogConditions` and `createCatalogConditionalDecision`.
 *
 * @public
 */
export const mediaConditions = conditions;
