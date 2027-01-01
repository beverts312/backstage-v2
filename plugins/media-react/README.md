# media-react

Shows media assets in other plugins, as the [media plugin](../media/README.md) does. The
[maps plugin](../maps/README.md) uses it for the assets at a marker.

```sh
yarn --cwd plugins/my-plugin add @beverts312/backstage-plugin-media-react
```

```tsx
import {
  AssetGrid,
  MediaAssetCard,
  useMediaCookie,
} from '@beverts312/backstage-plugin-media-react';

export function Assets({ assets }: { assets: Entity[] }) {
  const cookie = useMediaCookie();
  return (
    <AssetGrid label="Assets">
      {assets.map(asset => (
        <li key={stringifyEntityRef(asset)}>
          <MediaAssetCard entity={asset} canLoad={cookie.status === 'ready'} />
        </li>
      ))}
    </AssetGrid>
  );
}
```

|                              |                                                                                               |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| `MediaAssetCard`             | A card with the thumbnail, title, type and length of an asset, which links to its page.       |
| `AssetPicture`               | Only the thumbnail, or an icon for the type if there is none.                                 |
| `AssetGrid`                  | A list with as many columns as fit. `columnWidth` is the least that each can have, in pixels. |
| `useMediaCookie`             | Gets the cookie with which the browser loads files, and keeps it fresh.                       |
| `useFileUrls`                | The URLs of the files of an asset.                                                            |
| `mediaApiRef`, `MediaClient` | The API of the media backend. The media plugin registers it. Its index exports these too.     |
| `canPlay`, `formatDuration`  | Whether the browser can show a file, and a length such as `1:33`.                             |

Without the media plugin in the app, cards have icons instead of thumbnails. If you ask the catalog for only some
`fields`, include `apiVersion`, `kind`, `metadata.name`, `metadata.namespace`, `metadata.title`, `spec.type`,
`spec.owner`, `spec.duration` and `spec.files`.
