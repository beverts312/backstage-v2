# ring-backend

The backend of the Ring plugin. It links a Ring account, keeps its tokens, and hears from Ring when
someone moves or presses the doorbell. It also copies recordings to buckets. [ring](../ring/README.md) has how to set all of it up.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-ring-backend'));
```

For live updates, also install `@backstage/plugin-signals-backend`. Exports use the credentials in
`storage`, which are those of the [storage browser](../../docs/storage-browser.md).

## Permissions

| Permission               | For                                                                                                |
| ------------------------ | -------------------------------------------------------------------------------------------------- |
| `smart-home.camera.read` | The devices, whether they are online, their events, and whether an account is linked               |
| `smart-home.camera.view` | The snapshots of events                                                                            |
| `ring.recording.export`  | To copy recordings to buckets. This also takes `smart-home.camera.read` and `storage.object.write` |
| `ring.account.manage`    | To link and unlink the account, and see whether one is linked                                      |

The first two are those of the [smart home plugin](../smart-home-backend/README.md#permissions), for the cameras of every
vendor. **Your permission policy decides who has them.** Backstage's default policy allows everything to everyone who is
signed in. In this repository, that is up to `smartHome` and `ring.admins`, and nobody else may see anything.

Linking, unlinking, each snapshot of an event and each request to export are audit events, `ring.account-link`,
`ring.account-unlink`, `ring.snapshot-view` and `ring.recording-export`, also when they are refused. One with `by: ring` is
for an app that was removed at Ring.

## API

| Method and path                    | Permission               | Does                                               |
| ---------------------------------- | ------------------------ | -------------------------------------------------- |
| `GET /link`                        | `smart-home.camera.read` | `off`, `not-linked`, `expired` or `linked`         |
| `POST /link`                       | `ring.account.manage`    | Links the account that Ring sent the user for      |
| `DELETE /link`                     | `ring.account.manage`    | Forgets the account, its tokens and detections     |
| `GET /devices`                     | `smart-home.camera.read` | Doorbells and cameras, and whether they are online |
| `GET /events`                      | `smart-home.camera.read` | What was recorded, the latest first                |
| `GET /devices/{deviceId}/snapshot` | `smart-home.camera.view` | The image of an event, `at` a time                 |
| `GET /buckets`                     | `ring.recording.export`  | The buckets in the catalog to export to            |
| `GET /exports`                     | `ring.recording.export`  | The last 20 exports                                |
| `POST /exports`                    | `ring.recording.export`  | Exports up to 100 recordings, each only once       |
| `POST /exports/{id}/retry`         | `ring.recording.export`  | Tries one again that failed                        |

`GET /buckets`, `GET /exports`, `POST /exports` and `POST /exports/{id}/retry` need `ring.recording.export` and `smart-home.camera.read`, and all
but `GET /exports` also need `storage.object.write`.

Only users can link, unlink, see snapshots and export, not other services. If no account is linked, or the link
has expired, `GET /devices`, `/events` and the snapshot fail with a 409 and the name `RingLinkError`.

`GET /events` takes `deviceId`, `kind` (`motion`, `ding` or `live`) and `cursor`. Ring only has a list for
each device, so this merges them, which takes at least one request for each. With `kind`, a page can be
empty and still have a `nextCursor`. What Ring answers is used again for 10 seconds.

The last snapshot of a device and live video are in the [smart home API](../smart-home-backend/README.md), through
[smart-home-backend-module-ring](../smart-home-backend-module-ring/README.md).

A snapshot is JSON with the image in base64, or `{}` if Ring has none. Ring's signed URL for it stays in
the backend. The spec is in `src/schema/openapi.yaml`. After
changing it, run `yarn generate` to update the server types here and the client in
[ring-common](../ring-common/README.md).

## What Ring calls

**These two work without signing in**, as Ring calls them. All others need a user or service.

`POST /oauth/token` takes the code that Ring sends when someone adds the app. Ring doesn't sign it:

- A code for another client ID is refused without a request to Ring. Of the others, at most 10 a
  minute are tried.
- The tokens do nothing until an admin links them on the page that Ring opens, whose URL Ring
  signs. After 10 minutes they are deleted.

`POST /webhook` takes what happens at the devices:

- A webhook whose `X-Signature` is wrong gets a 401, and changes nothing.
- Ring can send one again, so their IDs are kept for a week. Those of an account that isn't linked
  are ignored.
- **Only a webhook says what was seen**, such as a person or a vehicle, so that is kept for as long
  as Ring can keep recordings, which is 180 days.
- If the app was removed at Ring, the tokens are deleted.

Other backend plugins hear of it with `subscribe` in [ring-node](../ring-node/README.md). Open pages
of those who may see the events of cameras, by `smartHome`, get a `RingSignal`, which has the type and the device only.
`ring.admins` only get those of the account and of exports.

## Exports

They go to buckets, or to file systems in [`storage.mounts`](../storage-node/README.md#configuration).

`POST /exports` only stores what to copy, in the table `ring_exports`, and the backend does it then:

- **A file is only in the bucket once all of it is there**, and only if there is none with its name.
  Its metadata says which event it is of, so after a crash, a file that was finished is used. A file system
  has no metadata, so there the database says which file is being written.
- After each file, how far it is is stored. A restart goes on with the next one.
- Several backends can share the work. One that is gone for a minute loses what it was copying to another.
- A recording that isn't ready, or a bucket that can't be reached, is tried again, 10 seconds later at first and
  10 minutes at last. One that Ring doesn't have fails, but not within 3 minutes of the event.

## The database

It has the tokens, encrypted with `ring.tokenKey`, the IDs of Ring's webhooks, what was seen, and which
recordings were exported, where to and by whom. Unlinking keeps the latter. It
has no recordings, images or email addresses. Events themselves are only at Ring.

Several backends can share it: only one refreshes the tokens at a time. But after unlinking, the
others can use the last access token until it expires, which is up to 4 hours.

## Development

`yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md#fake-ring) runs this
plugin with a fake Ring, mock users and the permission policy.
