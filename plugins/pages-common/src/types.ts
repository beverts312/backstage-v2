import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import { z } from 'zod';
import {
  MAX_LABEL_LENGTH,
  MAX_LABELS_PER_PAGE,
  MAX_REVISION_MESSAGE_LENGTH,
  MAX_SLUG_LENGTH,
  MAX_TITLE_LENGTH,
} from './constants';
import { pageContentSchema } from './content/schema';

/**
 * Publication status of a page.
 *
 * @public
 */
export const pageStatusSchema = z.enum(['draft', 'published']);
/** @public */
export type PageStatus = z.infer<typeof pageStatusSchema>;

/**
 * Who can read a published page by default. `public` pages are readable by
 * any signed-in user once published; `restricted` pages only by owners and
 * explicit grants.
 *
 * @public
 */
export const pageVisibilitySchema = z.enum(['public', 'restricted']);
/** @public */
export type PageVisibility = z.infer<typeof pageVisibilitySchema>;

/**
 * Role granted to a user or group on a page.
 *
 * @public
 */
export const pageGrantRoleSchema = z.enum(['viewer', 'editor', 'admin']);
/** @public */
export type PageGrantRole = z.infer<typeof pageGrantRoleSchema>;

/**
 * Rank of each grant role; a higher rank includes the lower ones.
 *
 * @public
 */
export const PAGE_GRANT_ROLE_RANK: Readonly<Record<PageGrantRole, number>> = {
  viewer: 1,
  editor: 2,
  admin: 3,
};

/**
 * Whether `role` is at least as strong as `minimum`.
 *
 * @public
 */
export function isRoleAtLeast(
  role: PageGrantRole,
  minimum: PageGrantRole,
): boolean {
  return PAGE_GRANT_ROLE_RANK[role] >= PAGE_GRANT_ROLE_RANK[minimum];
}

/**
 * A catalog entity reference, normalised to `kind:namespace/name` in lower
 * case. The kind is required; the namespace defaults to `default`.
 *
 * @public
 */
export const entityRefSchema = z.string().transform((value, ctx) => {
  try {
    return stringifyEntityRef(parseEntityRef(value));
  } catch (error) {
    ctx.addIssue({
      code: 'custom',
      message: `Invalid entity reference: ${(error as Error).message}`,
    });
    return z.NEVER;
  }
});

/**
 * A reference to a user or group entity, normalised like
 * {@link entityRefSchema}.
 *
 * @public
 */
export const principalRefSchema = entityRefSchema.refine(
  ref => ref.startsWith('user:') || ref.startsWith('group:'),
  { message: 'Must be a reference to a user or group entity' },
);

/**
 * A URL-friendly page slug: lower-case letters and digits separated by
 * single hyphens.
 *
 * @public
 */
export const slugSchema = z
  .string()
  .min(1)
  .max(MAX_SLUG_LENGTH)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message:
      'Slug must be lower-case letters and digits separated by single hyphens',
  });

/**
 * Derives a slug from a title. Returns `page` if the title has no usable
 * characters.
 *
 * @public
 */
export function slugify(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/, '');
  return slug || 'page';
}

/**
 * A page title.
 *
 * @public
 */
export const pageTitleSchema = z.string().trim().min(1).max(MAX_TITLE_LENGTH);

/**
 * A revision message.
 *
 * @public
 */
export const revisionMessageSchema = z
  .string()
  .trim()
  .max(MAX_REVISION_MESSAGE_LENGTH);

const idSchema = z.uuid();
const timestampSchema = z.iso.datetime({ offset: true });

/**
 * A page label: lowercase letters, digits and single hyphens.
 *
 * @public
 */
export const labelSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1)
  .max(MAX_LABEL_LENGTH)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'Labels use lowercase letters, digits and single hyphens',
  });

/**
 * A set of labels on a page. Duplicates are dropped.
 *
 * @public
 */
export const labelsSchema = z
  .array(labelSchema)
  .max(MAX_LABELS_PER_PAGE)
  .transform(labels => [...new Set(labels)]);

/**
 * A page's metadata, without its content.
 *
 * @public
 */
export const pageSchema = z.object({
  id: idSchema,
  slug: slugSchema,
  title: pageTitleSchema,
  parentId: idSchema.nullable(),
  entityRef: z.string().nullable(),
  ownerRef: z.string(),
  visibility: pageVisibilitySchema,
  status: pageStatusSchema,
  labels: z.array(z.string()),
  latestRevisionId: idSchema,
  publishedRevisionId: idSchema.nullable(),
  /** When the current revision was published, if the page is. */
  publishedAt: timestampSchema.nullable(),
  createdBy: z.string(),
  createdAt: timestampSchema,
  updatedAt: timestampSchema,
});
/** @public */
export type Page = z.infer<typeof pageSchema>;

/**
 * A revision of a page, without its content.
 *
 * @public
 */
export const pageRevisionSummarySchema = z.object({
  id: idSchema,
  pageId: idSchema,
  title: pageTitleSchema,
  authorRef: z.string(),
  message: z.string().nullable(),
  createdAt: timestampSchema,
});
/** @public */
export type PageRevisionSummary = z.infer<typeof pageRevisionSummarySchema>;

/**
 * A revision of a page, with its content.
 *
 * @public
 */
export const pageRevisionSchema = pageRevisionSummarySchema.extend({
  content: pageContentSchema,
});
/** @public */
export type PageRevision = z.infer<typeof pageRevisionSchema>;

/**
 * A role granted to a user or group on a page.
 *
 * @public
 */
export const pageGrantSchema = z.object({
  principalRef: principalRefSchema,
  role: pageGrantRoleSchema,
});
/** @public */
export type PageGrant = z.infer<typeof pageGrantSchema>;

/**
 * A file or image uploaded to a page.
 *
 * @public
 */
export const pageAssetSchema = z.object({
  id: idSchema,
  pageId: idSchema,
  filename: z.string(),
  mimeType: z.string(),
  size: z.number().int().nonnegative(),
  createdBy: z.string(),
  createdAt: timestampSchema,
});
/** @public */
export type PageAsset = z.infer<typeof pageAssetSchema>;
