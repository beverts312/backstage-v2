# storage-common

What the frontend and backend of the [storage](../storage/README.md) plugin share.

- **Permissions**: `storage.object.read`, `storage.object.write` and
  `storage.object.delete`, and `storage.usage.read`, all basic permissions, and `storagePermissions`. They are for
  every bucket in the catalog. They only do something with a permission policy; see
  [storage-backend](../storage-backend/README.md#security).
- `getBucketLocation(entity)` finds out which bucket an entity stands for, from its
  `vendor` and `externalId`.
- `getFilesystemMounts(entity)` and `getFilesystemServer(entity)` tell where a file system is
  mounted, and which machine has it.
- `getListPrices` and `estimateMonthlyCost` tell about what it costs to store something, for
  some regions in the US.
- `isUsableKey` and `isUsableFolder` tell which names of objects and folders can be used.
