# pages

This plugin backend was templated using the Backstage CLI. You should replace this text with a description of your plugin backend.

## Installation

This plugin is installed via the `@beverts312/backstage-plugin-pages-backend` package. To install it to your backend package, run the following command:

```bash
# From your root directory
yarn --cwd packages/backend add @beverts312/backstage-plugin-pages-backend
```

Then add the plugin to your backend in `packages/backend/src/index.ts`:

```ts
const backend = createBackend();
// ...
backend.add(import('@beverts312/backstage-plugin-pages-backend'));
```

## Configuration

```yaml
pages:
  # Groups whose members may do anything with any page.
  admins: []
  assets:
    # The largest upload, in bytes. Defaults to 10 MiB.
    maxSize: 10485760
    # The MIME types that may be uploaded; `image/*` allows every image type.
    # Defaults to PNG, JPEG, GIF, WebP and AVIF images, PDF, plain text, CSV,
    # Markdown, JSON, ZIP and Office documents.
    allowedTypes: [image/png, image/jpeg, application/pdf]
```

### Assets

Editors of a page upload files with `POST /api/pages/pages/:pageId/assets`
(multipart, one `file` field). `GET /api/pages/assets/:assetId` serves a file
to anyone who can read its page; it also accepts the Backstage user cookie, so
`<img>` tags can load images. Only PNG, JPEG, GIF, WebP and AVIF are served for
display; other types are served as downloads, and every asset is sent with
`X-Content-Type-Options: nosniff` and a sandboxing Content-Security-Policy.

Bytes are kept in the plugin database. Storage goes through the exported
`AssetStorage` interface, so that object stores such as S3 can be added later;
there is no way to plug one in yet.

## Development

This plugin backend can be started in a standalone mode from directly in this
package with `yarn start`. It is a limited setup that is most convenient when
developing the plugin backend itself.

If you want to run the entire project, including the frontend, run `yarn start` from the root directory.
