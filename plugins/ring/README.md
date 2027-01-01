# @beverts312/backstage-plugin-ring

Ring doorbells and cameras in Backstage, through
[Ring's official API](https://developer.amazon.com/docs/ring/api-documentation.html):

- a page `/ring` with what doorbells and cameras recorded, their exports, and the account;
- on the page of a doorbell or camera, a tab **Events**.

The devices themselves are in the [smart home plugin](../smart-home/README.md): whether they are online, their last
event and snapshot, [live video](#live-video) and motion, on its page, entity pages and floor plans.

Recordings can be [exported to a bucket](#export-recordings). Other backend plugins can use the account with
[ring-node](../ring-node/README.md).

## What to know first

- **This isn't an alarm.** Events can come late or not at all, if Ring, your internet connection or Backstage
  has a problem. Nobody is notified, and nothing here replaces the Ring app.
- **It starts when you link the account.** Ring doesn't give events, snapshots or recordings from before.
- **Devices with end-to-end encryption are missing.** Ring leaves them out, and doesn't say so. To see one
  here, turn that off for it in the Ring app.
- **Exported recordings stay until you delete them**, also after Ring deletes its own or you unlink the account.
  See [how to delete them](#delete-exported-recordings).
- You need a Ring plan or trial that records, and a Backstage that Ring can reach from the internet.

## Getting started

### 1. Install the plugins

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-ring
yarn --cwd packages/backend add @beverts312/backstage-plugin-ring-backend @beverts312/backstage-plugin-catalog-backend-module-ring @beverts312/backstage-plugin-smart-home-backend-module-ring
```

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-ring-backend'));
backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-ring'));
backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-ring'),
);
```

The last one is for the smart home plugin; set up its [backend](../smart-home-backend/README.md#install) and
[page](../smart-home/README.md#installation) first. Apps that use package discovery (`app.packages: all`) pick up the frontend plugin automatically. The
app in this repository has all of this.

### 2. Create a private app

**Ring has to reach your Backstage from the internet**, with HTTPS. In Ring's developer portal, create
a private app with these URLs, where `https://backstage.example.com` is yours:

| Setting            | URL                                                  |
| ------------------ | ---------------------------------------------------- |
| Token exchange URL | `https://backstage.example.com/api/ring/oauth/token` |
| Account link URL   | `https://backstage.example.com/ring/link`            |
| Webhook URL        | `https://backstage.example.com/api/ring/webhook`     |

Set what the portal gives you, and a key of your own, in the environment of the backend, and add this
to the config:

```yaml
ring:
  clientId: ${RING_CLIENT_ID}
  clientSecret: ${RING_CLIENT_SECRET}
  hmacKey: ${RING_HMAC_KEY}
  # Encrypts Ring's tokens in the database: openssl rand -base64 32
  tokenKey: ${RING_TOKEN_KEY}
  # Who may link the account, and export recordings.
  admins:
    - group:default/home
  # Who owns the entities.
  catalog:
    owner: group:default/home
smartHome:
  # Who may see and control every device.
  admins:
    - group:default/home
  access:
    camera:
      # Who else may see events, which show when someone is home.
      readers: []
      # Who else may see snapshots and live video.
      viewers: []
```

These lists are read by this repository's permission policy. With another
policy, [decide there](../ring-backend/README.md#permissions) who gets which permission.

With this repository's Docker setup, the variables go in `deploy/.env`, and the config in
`deploy/local/app-config.local.yaml`; see [Deployment](../../docs/deployment.md#configuration). Then
restart the backend.

### 3. Link your account

1. Sign in to Backstage in the browser that you will use, as one of `ring.admins`.
2. In the Ring App Store, add your private app, and choose the devices. **Connect** in the developer
   portal only allows the account, and doesn't link it.
3. Ring opens `/ring/link`. Choose **Link account** within 10 minutes.

`/ring` then says that an account is linked, and the doorbells and cameras are in
[the catalog](../catalog-backend-module-ring/README.md). Nothing from before that can be seen, as Ring doesn't
give it. Backstage renews the link every day. **If it is off for about 30 days, the link expires**, and
`/ring` says so. Then remove the app at Ring, and add it again.

If something is wrong:

| You see                              | Because                                                                                                                                 |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Ring says that linking failed        | the token exchange URL is wrong, or the backend can't be reached or refused the code. Its log says "Ring sent a code that did not work" |
| "This link is older than 10 minutes" | it was opened too late, or the clock of the backend is wrong. Add the app again                                                         |
| "Ring sent no account for this link" | it was used already, or `ring.hmacKey` is not that of the app                                                                           |
| nothing happens on a motion          | the webhook URL is wrong, or `ring.hmacKey` is. Requests with a 401 in the backend log are the latter                                   |

### Unlink it

**Unlink account** on `/ring` makes Backstage forget the account, its tokens and what was seen. Ring
doesn't let Backstage remove the app from the account, so also remove it in the Ring App Store. If you
only do it there, Ring tells Backstage, which then forgets the account too.

## Events and snapshots

- **Ring lists an event once it is over**, so a new one is first shown as something that just happened.
  Open pages look for new events when Ring says that something happened, and every 30 seconds.
- **What was seen**, such as a person, only comes with Ring's webhook. Motion from while the backend was
  off, or that Ring didn't say more about, is just "Motion".
- Nothing is from before the account was linked.
- With a filter, a page can be empty while older ones aren't, as Ring can't filter. **Older** looks
  further back.
- **A snapshot is an image that Ring has already.** Backstage doesn't make the camera take one, so it can
  be hours old, or there can be none. It takes `smart-home.camera.view`, each time is in the audit log,
  and they are not stored in Backstage.

## Export recordings

Ring deletes recordings after a while. To keep some, select their events on `/ring` or the **Events** tab
and choose **Export**. Then choose a bucket, a folder, and whether to include sound. Nothing is ever
copied unless someone chooses it.

- **Who can:** `ring.admins` who may also see the events of cameras, and write to buckets. The latter is up to
  `storage.object.write`. In this repository, those are the admins of the [storage browser](../../docs/storage-browser.md).
- **Where to:** any S3 or Cloud Storage bucket [in the catalog](../../docs/storage-browser.md) that the user can
  see, or a [file system](../../docs/media/storage-locations.md) that Backstage mounts, such as a share of a NAS. The config below says what is filled in at first. **Anyone who can read the bucket can watch the
  recordings**, and the dialog warns if its entity has `publicAccess: true`.
- **Names:** `ring/front-door/2026/12/30/170801Z-motion-3f9a1c22.mp4`. The time is in UTC.
- **Long recordings** become several files, of at most 15 minutes, or shorter to fit in `storage.maxUploadBytes`.
  That limit is not for file systems. A minute can be 25 MB, so with its default of 100 MB, a file has about 4 minutes.
- **It takes a while.** The backend copies two at a time, also when the page is closed, and goes on after
  a restart. If Ring or the bucket can't be used for a moment, it tries again, up to 10 times.
- **Each recording is exported once.** If you do so again, you see where it is. If its file was deleted, it
  is copied again. A file of someone else is never replaced.
- **Unlinking the account keeps the copies.** [Delete them](#delete-exported-recordings) yourself.

```yaml
ring:
  export:
    # A bucket, or a file system in storage.mounts.
    bucket: resource:default/recordings
    # In the bucket or file system; / is the top. The default is ring. Each device gets a folder in it.
    folder: home/cameras
```

### As media assets

With the [media](../media/README.md) plugin, those who may import files can tick **Import as media assets** when
they export. Once a recording is exported, the backend makes an asset of it, with the title, the date and the
camera, and starts the workflows `metadata` and `thumbnail`, if the user may run them. Those that
[run automatically](../media-backend/README.md#automatic-workflows) are left to the media plugin. The page can be closed.

- **Only you can view the assets** until you change that on their pages. Those in a public bucket have to be
  for everyone.
- The backend does it with your permissions. It only keeps those in memory, so **if it restarts first, or the
  export takes about an hour**, the event says that it was not imported.
- To import later, or to choose viewers and more yourself, select exported events and choose **Import**.
- An event that was imported links to its asset, for those who can view it. The page of the camera shows it in
  the card **Media**.

### Delete exported recordings

Backstage never deletes a recording that it copied. To do so:

1. If it is a media asset, delete the asset's folder, such as `assets/front-door-motion`, in the
   [default media buckets](../../docs/media/index.md). It has the `asset.yaml`, and the thumbnail and smaller
   copies, which show the recording too. This leaves the recording itself where it is.
2. Delete the files. **Latest exports** on `/ring` says which bucket has each. All of a camera are in one folder,
   such as `ring/front-door`. For a bucket, use the tab [**Objects**](../../docs/storage-browser.md) on its
   page, or the tools of its cloud. For a file system, delete them there.
3. If the bucket keeps old versions of objects, also delete those.

Ring's own recordings aren't changed. While it has one, you can export it again.

## Live video

Choose **Watch live** on the page of a doorbell or camera, on `/smart-home` or on a floor plan. It takes
`smart-home.camera.view`, and each time is in the audit log, once for as long as you watch.

- **Watching uses the battery** of a device that has one, more than anything else it does.
- **It stops when you close it or leave the tab**, and after 5 minutes unless you choose **Watch on**.
- Ring ends a session after about 30 seconds on battery, and 60 on mains power. Backstage starts the next one
  before that, so there is no gap, or a short one if Ring refuses it until then.
- **Video goes straight from Ring to your browser**, over WebRTC. The backend only starts it, so that Ring's token
  and the address of the session stay there. If the video can't connect, a firewall, a VPN or your network
  can be the reason.
- To find the way to Ring, the browser asks a STUN server for its public address. By default that is Google's, as
  Ring recommends, so **Google learns the IP address of who watches**. Set `smartHome.live.stunServers` to use
  others, or to `[]` for none, which only works on some networks.
- There is sound if you turn it on. You can't talk back.

## On the floor plan

With the [places](../places/README.md) plugin, clicking a device on a floor plan opens an overlay with its last
event, and buttons for its last snapshot and live video. Motion
also shows in its room, for those who may see [sensors](../smart-home/README.md#sensors).

## Development

Run `yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md#fake-ring), which has
a fake Ring, and `yarn start` here. Then open `/ring`, or `http://localhost:7007/fixtures/ring/link` to
link the account as from Ring.

The e2e tests also run in CI. They need no account or cameras, and ask nothing of Ring. To run only them,
from the root directory:

```sh
E2E_ONLY=ring yarn test:e2e --project=@beverts312/backstage-plugin-ring
```
