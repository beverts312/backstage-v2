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

Add it to the `extensions` of your plugin. Without the storage plugin in the app, it does
nothing. **`if` only hides the button**, so check the permission in your backend too.

[media](../media/README.md) uses it to import files as media assets.
