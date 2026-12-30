# storage-backend

The API behind the [storage](../storage/README.md) plugin: list, download, upload and
delete the objects of the S3 and Cloud Storage buckets in the catalog, and get the size of
those buckets. It also lists and downloads the files of
[mounted file systems](../storage-node/README.md#configuration).

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-storage-backend'));
```

The credentials for the buckets are set up in [storage-node](../storage-node/README.md).

## API

All under `/api/storage`. `<bucket>` is the namespace and name of the bucket's entity,
such as `default/prod-assets`.

| Request                                             | Permission              |                                                                      |
| --------------------------------------------------- | ----------------------- | -------------------------------------------------------------------- |
| `GET /buckets/<bucket>/objects?prefix=&pageToken=`  | `storage.object.read`   | What is directly in a folder                                         |
| `GET /buckets/<bucket>/usage`                       | `storage.usage.read`    | Its size, and about what that costs. Kept for an hour                |
| `GET /download/<bucket>?key=`                       | `storage.object.read`   | The file, as an attachment                                           |
| `PUT /buckets/<bucket>/objects?key=&overwrite=true` | `storage.object.write`  | Stores the body. Without `overwrite`, 409 if there is such an object |
| `DELETE /buckets/<bucket>/objects?key=`             | `storage.object.delete` | Deletes an object                                                    |

The two `GET` requests for objects and downloads also take the namespace and name of a mounted
file system. The others give 404 for one.

## Security

- **These permissions need a policy.** Backstage's default one allows everyone everything.
- Every request is checked before anything is looked up, and only users are accepted, no
  service tokens.
- A request names an entity, and never a bucket. The entity is read as the user, so they
  have to be able to see it. Whoever can add entities decides which buckets there are, but
  gets no access to them by that.
- Only downloads accept the user cookie, so another site can't make a browser change
  anything.
- Each download, upload and delete is an audit event: `object-download`, `object-upload`
  and `object-delete`.
- Errors of AWS, Google and file systems are only in the log, as they can name accounts, roles
  and folders.
