# @beverts312/backstage-plugin-ring

Ring doorbells and cameras in Backstage, through
[Ring's official API](https://developer.amazon.com/docs/ring/api-documentation.html). So far, it links
an account, and other backend plugins can use it with [ring-node](../ring-node/README.md). There are
no pages for events and video yet.

## Getting started

### 1. Install the plugins

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-ring
yarn --cwd packages/backend add @beverts312/backstage-plugin-ring-backend @beverts312/backstage-plugin-catalog-backend-module-ring
```

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-ring-backend'));
backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-ring'));
```

Apps that use package discovery (`app.packages: all`) pick up the frontend plugin automatically. The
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
  # Who may see events, which show when someone is home.
  readers: []
  # Who may do everything, also link the account.
  admins:
    - group:default/home
  # Who owns the entities.
  catalog:
    owner: group:default/home
```

`ring.readers` and `ring.admins` are read by this repository's permission policy. With another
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

## Development

Run `yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md#fake-ring), which has
a fake Ring, and `yarn start` here. Then open `/ring`, or `http://localhost:7007/fixtures/ring/link` to
link the account as from Ring.
