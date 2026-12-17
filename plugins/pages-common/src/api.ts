import { z } from 'zod';
import { MAX_GRANTS_PER_PAGE } from './constants';
import { pageContentSchema } from './content/schema';
import {
  Page,
  PageGrant,
  PageRevision,
  PageRevisionSummary,
  entityRefSchema,
  labelsSchema,
  pageGrantSchema,
  pageStatusSchema,
  pageTitleSchema,
  pageVisibilitySchema,
  principalRefSchema,
  revisionMessageSchema,
  slugSchema,
} from './types';

/**
 * Body of a request to create a page.
 *
 * @public
 */
export const createPageRequestSchema = z.object({
  title: pageTitleSchema,
  /** Defaults to a slug derived from the title. */
  slug: slugSchema.optional(),
  parentId: z.uuid().optional(),
  /** Attach the page to a catalog entity. */
  entityRef: entityRefSchema.optional(),
  /** Defaults to the creating user. */
  ownerRef: principalRefSchema.optional(),
  visibility: pageVisibilitySchema.default('public'),
  /** Labels to put on the page. Protected labels need their owner. */
  labels: labelsSchema.optional(),
  /** Defaults to an empty document. */
  content: pageContentSchema.optional(),
});
/** @public */
export type CreatePageRequest = z.input<typeof createPageRequestSchema>;

/**
 * Body of a request to update a page's metadata. At least one field must be
 * set. Setting `parentId` to `null` moves the page to the top level.
 *
 * @public
 */
export const updatePageRequestSchema = z
  .object({
    title: pageTitleSchema.optional(),
    slug: slugSchema.optional(),
    parentId: z.uuid().nullable().optional(),
    ownerRef: principalRefSchema.optional(),
    visibility: pageVisibilitySchema.optional(),
    /** Replaces the page's labels. */
    labels: labelsSchema.optional(),
  })
  .refine(body => Object.values(body).some(value => value !== undefined), {
    message: 'At least one field must be updated',
  });
/** @public */
export type UpdatePageRequest = z.input<typeof updatePageRequestSchema>;

/**
 * Body of a request to save new page content, creating a revision.
 * `baseRevisionId` must be the page's latest revision, or the save is
 * rejected as a conflict.
 *
 * @public
 */
export const savePageContentRequestSchema = z.object({
  baseRevisionId: z.uuid(),
  title: pageTitleSchema.optional(),
  content: pageContentSchema,
  message: revisionMessageSchema.optional(),
});
/** @public */
export type SavePageContentRequest = z.input<
  typeof savePageContentRequestSchema
>;

/**
 * Query parameters for listing pages. `parentId: 'root'` lists top-level
 * pages.
 *
 * @public
 */
export const listPagesQuerySchema = z.object({
  parentId: z.union([z.uuid(), z.literal('root')]).optional(),
  entityRef: entityRefSchema.optional(),
  status: pageStatusSchema.optional(),
  /** Only pages with these labels, as a comma-separated list. */
  labels: z
    .string()
    .optional()
    .transform(value =>
      value
        ?.split(',')
        .map(label => label.trim().toLowerCase())
        .filter(label => label !== ''),
    ),
  /** Whether pages need any or all of `labels`. Defaults to `any`. */
  match: z.enum(['any', 'all']).default('any'),
  /** `title` (the default) or `published`, newest published first. */
  sort: z.enum(['title', 'published']).default('title'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().min(1).optional(),
});
/** @public */
export type ListPagesQuery = Omit<
  z.input<typeof listPagesQuerySchema>,
  'labels'
> & {
  /** Only pages with these labels. */
  labels?: string[];
};

/**
 * Body of a request to replace a page's access grants.
 *
 * @public
 */
export const putPageGrantsRequestSchema = z.object({
  grants: z
    .array(pageGrantSchema)
    .max(MAX_GRANTS_PER_PAGE)
    .refine(
      grants =>
        new Set(grants.map(grant => grant.principalRef)).size === grants.length,
      { message: 'Each user or group may only appear once' },
    ),
});
/** @public */
export type PutPageGrantsRequest = z.input<typeof putPageGrantsRequestSchema>;

/**
 * A page with the revision shown to the caller: the latest draft for users
 * who can edit the page, otherwise the published revision.
 *
 * @public
 */
export type PageWithContent = {
  page: Page;
  revision: PageRevision;
  /** Whether `revision` is newer than the published revision. */
  isDraft: boolean;
};

/**
 * Response of listing pages.
 *
 * @public
 */
export type ListPagesResponse = {
  items: Page[];
  nextCursor?: string;
};

/**
 * Response of listing a page's revisions, newest first.
 *
 * @public
 */
export type ListRevisionsResponse = {
  items: PageRevisionSummary[];
};

/**
 * Response of reading a page's access grants.
 *
 * @public
 */
export type GetGrantsResponse = {
  grants: PageGrant[];
};

/**
 * A label pages can carry. Protected labels can only be set by their owner.
 *
 * @public
 */
export type PageLabel = {
  name: string;
  protected: boolean;
  /** The user or group that owns a protected label. */
  ownerRef?: string;
  description?: string;
  /** Whether the caller may add or remove the label. */
  canSet: boolean;
};

/**
 * Response of listing the labels: the protected labels from config, and the
 * standard labels in use on pages the caller can see.
 *
 * @public
 */
export type ListLabelsResponse = {
  items: PageLabel[];
};
