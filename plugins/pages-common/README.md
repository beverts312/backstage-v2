# @beverts312/backstage-plugin-pages-common

Shared contract for the Pages plugin, used by both `@beverts312/backstage-plugin-pages`
(frontend) and `@beverts312/backstage-plugin-pages-backend`.

[Zod](https://zod.dev) schemas are the single source of truth: TypeScript types are
inferred from them, the backend validates requests with them, and the frontend uses
the same types. There is no OpenAPI code generation.

## Exports

- **Permissions** (`permissions.ts`): `pages.page.create` (basic), and the
  `pages-page` resource permissions `pages.page.read`, `.update`, `.publish`,
  `.delete` and `.manageAccess`. `pagesPermissions` lists them all.
- **Content** (`content/`): `pageContentSchema` validates Tiptap/ProseMirror JSON
  against an allowlist of node types, mark types and attributes, rejects unsafe
  link and image URLs, and bounds depth and size. `contentToText` extracts plain
  text for search and diffs. `EMPTY_PAGE_CONTENT` is the content of a new page.
- **Domain types** (`types.ts`): `Page`, `PageRevision`, `PageRevisionSummary`,
  `PageGrant`, `PageAsset`, status/visibility/role enums, `isRoleAtLeast`, entity
  and principal reference schemas (normalised to `kind:namespace/name`),
  `slugSchema` and `slugify`.
- **API contract** (`api.ts`): request schemas (`createPageRequestSchema`,
  `updatePageRequestSchema`, `savePageContentRequestSchema`,
  `listPagesQuerySchema`, `putPageGrantsRequestSchema`) and response types.
- **Constants** (`constants.ts`): plugin ID, resource type and limits.

## Changing the content schema

The content schema is strict: a new Tiptap extension, or a new attribute on an
existing one, is rejected by the backend until it is added to
`src/content/schema.ts`. Add the node or mark there, with tests, when adding an
editor extension.
