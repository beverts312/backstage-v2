# ring-backend

The backend of the Ring plugin. It links a Ring account, keeps its tokens, and hears from Ring when
someone moves or presses the doorbell. [ring](../ring/README.md) has how to set all of it up.

## Installation

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-ring-backend'));
```

For live updates, also install `@backstage/plugin-signals-backend`.

## Permissions

`ring.event.read` is to see whether an account is linked, and `ring.account.manage` to link and
unlink it. **Your permission policy decides who has them.** Backstage's default policy allows
everything to everyone who is signed in. In this repository, that is up to `ring.readers` and
`ring.admins`, and nobody else may see anything.

Linking and unlinking are audit events, `ring.account-link` and `ring.account-unlink`, also when
they are refused. One with `by: ring` is for an app that was removed at Ring.

## API

| Method and path | Permission            | Does                                           |
| --------------- | --------------------- | ---------------------------------------------- |
| `GET /link`     | `ring.event.read`     | `off`, `not-linked`, `expired` or `linked`     |
| `POST /link`    | `ring.account.manage` | Links the account that Ring sent the user for  |
| `DELETE /link`  | `ring.account.manage` | Forgets the account, its tokens and detections |

Only users can link and unlink, not other services. The spec is in `src/schema/openapi.yaml`. After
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
of `ring.readers` and `ring.admins` get a `RingSignal`, which has the type and the device only.

## The database

It has the tokens, encrypted with `ring.tokenKey`, the IDs of Ring's webhooks, and what was seen. It
has no recordings, images or email addresses. Events themselves are only at Ring.

Several backends can share it: only one refreshes the tokens at a time. But after unlinking, the
others can use the last access token until it expires, which is up to 4 hours.

## Development

`yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md#fake-ring) runs this
plugin with a fake Ring, mock users and the permission policy.
