# storage-react

Extension points for the [storage](../storage/README.md) plugin.

`ObjectActionBlueprint` adds a button to the files in the tab **Objects** of a bucket. It
opens a dialog of your plugin, which gets the bucket's entity and the object:

```tsx
import { ObjectActionBlueprint } from '@beverts312/backstage-plugin-storage-react';

const importAction = ObjectActionBlueprint.make({
  name: 'import',
  if: { permissions: { $contains: 'my-plugin.thing.create' } },
  params: {
    title: 'Import',
    filter: object => object.key.endsWith('.csv'),
    loader: () => import('./ImportDialog').then(m => m.ImportDialog),
  },
});
```

With `bulkLoader`, people can also select files and choose the action for all of them. Its
dialog gets `objects`, only those that pass `filter`, and `onDone`, to call with the ones that
are finished, so that they aren't selected any more.

`FolderActionBlueprint` adds a button beside **Refresh**, for the open folder. Its dialog gets the bucket's `entity`
and the `folder`, which is empty for the whole bucket and else ends in `/`:

```tsx
import { FolderActionBlueprint } from '@beverts312/backstage-plugin-storage-react';

const scanAction = FolderActionBlueprint.make({
  name: 'scan',
  params: {
    title: 'Scan',
    loader: () => import('./ScanDialog').then(m => m.ScanDialog),
  },
});
```

Add them to the `extensions` of your plugin. Without the storage plugin in the app, they do
nothing. **`if` only hides the button**, so check the permission in your backend too.

[media](../media/README.md) uses them to import files as media assets, and to scan for such files.
