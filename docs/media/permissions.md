# Permissions

There are two kinds of access. This page is about **what people can do** in Backstage. What Backstage
itself can read is under [Authentication](storage-locations.md#authentication).

The rules here are those of
[permission-backend-module-app-policy](../../plugins/permission-backend-module-app-policy/README.md#rules).
**Without a permission policy, `spec.access` does nothing**, and everyone who is signed in can see every
asset.

## Who can do what with an asset

Each row can also do what is in the rows above it:

| Who                                                | Can                                                           |
| -------------------------------------------------- | ------------------------------------------------------------- |
| Everyone who can sign in                           | View it, unless it has `spec.access.readers`                  |
| `spec.access.readers`                              | View it                                                       |
| `spec.access.editors`                              | Change its title, tags, location and so on, and run workflows |
| The owner, `spec.access.admins` and `media.admins` | Change its owner and who has access                           |

**Whoever can view an asset can also download all of its files**, also the original. They also see where it was
taken, if the file says so and [metadata](workflows.md) was extracted, which happens by itself for imported files. Setting another [location](maps.md#who-sees-it) doesn't hide that one.

Set it when you import or edit an asset, or in its YAML:

```yaml
spec:
  owner: group:default/studio
  access:
    readers: [group:default/family]
    editors: [user:default/jane]
```

- Without `readers`, everyone can view it. An empty list is an error, so leave out what you don't need.
- An asset of a file in a public bucket can't have `readers`, as people can read the file anyway.

[media-common](../../plugins/media-common/README.md#access) has the details.

## Who can see a collection

A [collection](index.md#collections) has an owner and `spec.access` of its own, with the same rules for who can
view it. Its owner, `spec.access.admins` and `media.admins` can also delete it from the catalog.
`spec.access.editors` can only view it, as a collection is changed in its YAML.

- **A collection gives no access to its assets.** Each asset keeps its own rules, so some people see fewer
  assets in a collection than others, and the number on its card is of those that they can view.
- **Everyone who can view an asset sees the names of its collections**, also of restricted ones. They can't open
  those, but don't put a secret in the name. It is made from the title, such as `summer-2026`.

## Who can create collections

Those with the permission `media.collection.create`: everyone in `global.storage.admin` and in `media.admins`.

## Who can import

Importing, and [scanning](index.md#find-files-to-import) for files to import, takes the permissions `media.asset.import` and `storage.object.read`. In effect, that is
everyone in `global.storage.admin`:

```yaml
global:
  storage:
    admin: [group:default/admins]
```

Nobody is by default. **Storage admins can read, change and delete the files of every bucket in the
catalog**, so keep the list short; see [Who may](../storage-browser.md#who-may).

Being in `media.admins` isn't enough to import.

## Admins of all media

Users and groups in `media.admins` can view and manage every asset, whatever its `spec.access` says:

```yaml
media:
  admins: [group:default/admins]
```

## Who can run workflows

Editors of the asset. [`allow`](workflows.md#limit-them-or-turn-one-off) can limit a workflow to some of
them, but not [automatic runs](workflows.md#run-them-automatically). Those are in the name of who imported the file. Links from a run to Temporal are for those in `temporal.readers` and `temporal.admins`.

## Permission names

For your own policy:

| Permission                  | For                                              |
| --------------------------- | ------------------------------------------------ |
| `catalog.entity.read`       | Viewing an asset and its files, or a collection  |
| `media.asset.update`        | Changing its details, and running workflows      |
| `media.asset.access.update` | Changing its owner and access                    |
| `catalog.entity.delete`     | Removing an asset or collection from the catalog |
| `media.asset.import`        | Importing, together with the next one            |
| `storage.object.read`       | Browsing the files of buckets and file systems   |
| `media.collection.create`   | Creating collections                             |

[catalog-backend-module-media](../../plugins/catalog-backend-module-media/README.md#permissions) has an
example policy, and what else it has to deny.

## What this doesn't protect

- **Links to files:** the link to a file in a bucket works for an hour, for anyone who has it, also after
  they lose access to the asset. [`media.signedUrls.ttl`](../../plugins/media-backend/README.md#configuration)
  changes how long.
- **The YAML:** whoever can read the catalog repo or the default entity bucket sees restricted assets
  there.
- **Related entities:** everyone who can view an asset sees the refs of what it is related to, such as
  `user:people/jane-example`, also if they can't see that person. That includes its collections.
- **The default entity bucket:** whoever can write to it can add assets with any file, and decide who sees
  them.
- **The entities of buckets:** whoever can change `aws/` and `google/` in the catalog repo decides which
  buckets are media stores, and Backstage can often open all of them. They also decide
  [where thumbnails and proxies go](storage-locations.md#settings-for-workflows).
