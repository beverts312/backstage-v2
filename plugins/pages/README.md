# pages

Rich content pages for Backstage: a wiki-style page tree at `/pages` and a
Pages tab on catalog entities. Pages are written in a rich text editor, saved
as drafts, published when ready, versioned, shared with users and groups, and
searchable.

## Installation

The app discovers the plugin with `app.packages: all`. Otherwise add it to the
app's features:

```ts
import pagesPlugin from '@beverts312/backstage-plugin-pages';

createApp({ features: [pagesPlugin /* , ... */] });
```

It needs the pages backend, `@beverts312/backstage-plugin-pages-backend`, and
the catalog plugin, for owner and entity links. For search, install
`@beverts312/backstage-plugin-search-backend-module-pages` in the backend. For
the permissions below, install a permission policy that decides the pages
permissions, such as `plugins/permission-backend-module-app-policy`.

## Pages

- `/pages`: every page you may see, as a tree. **New page** asks for a title
  and an optional parent, then opens the editor.
- `/pages/:pageId`: a page. Readers see its published revision; editors see
  their latest draft, marked as unpublished. The sidebar shows the tree.
- `/pages/:pageId/edit`: the editor (Tiptap): headings, lists, task lists,
  quotes, code, tables, links, images and file uploads (paste, drop or use
  the toolbar). Changes are saved as a draft a moment after you stop typing;
  **Done** returns to the page. If someone else saved first, you choose
  between keeping your version and taking theirs.
- `/pages/:pageId/history`: the revisions, with a diff against any earlier one
  and **Restore**, which saves an old revision as the new draft.
- The **Pages** tab on a catalog entity lists the pages attached to it, and
  creates new ones attached to the entity. A page attached to an entity links
  back to it.

Search results for pages appear under the **Pages** type on the search page.

## Publishing

A new page is a draft: only its editors can see it. **Publish** makes the
latest revision what readers see. Editing afterwards saves a new draft that
readers do not see until it is published again. **Unpublish** (in the **⋮**
menu) hides the page from readers again.

## Sharing and permissions

A page is `public` (anyone signed in can read it once published) or
`restricted` (only its owner, owners of its entity and the people and groups
it is shared with). **Share**, in the **⋮** menu, switches this and grants a
user or group `viewer`, `editor` or `admin` on the page.

The controls follow what the permission policy allows, and the backend checks
every request again:

- **Edit** and **History** need `pages.page.update`: the page's owner, an
  owner of its entity, or an `editor` or `admin` grant;
- **Publish**, **Unpublish** and **Delete** need `publish` and `delete`: the
  owner, an owner of its entity or an `admin` grant;
- **Share** needs `manageAccess`, which `admin` also grants;
- **New page** needs `pages.page.create`, which any signed-in user has;
- attaching a page to an entity needs ownership of the entity.

Members of the groups under `pages.admins` in `app-config.yaml` may do
anything.

## Development

Run `yarn start` in `packages/dev-backend` for a backend with example pages,
users, the permission policy, catalog and search, then `yarn start` here for
the dev app, where you pick a user to sign in as. See the dev backend's
README for the users.

The Playwright tests in `e2e-tests/` run from the repository root:

```sh
yarn playwright test --project @beverts312/backstage-plugin-pages
```

They start their own dev backend and app, on ports 7012 and 3005, and cover
creating, editing, publishing, sharing and searching a page as two users.
