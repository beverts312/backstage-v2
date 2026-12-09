# @beverts312/backstage-plugin-cloud-resources

Pages and cards for cloud resources in the Backstage catalog: `Resource`
entities with a cloud resource `spec.type` (`account`, `network`, `bucket`,
`database`, …) and an optional `spec.vendor` (`aws`, `google`, `azure`,
`cloudflare`, `github`, …).

Built on the new frontend system. Pair it with
`@beverts312/backstage-plugin-catalog-backend-module-cloud-resources`, which
validates these entities and emits their relations.

## Installation

```bash
yarn --cwd packages/app add @beverts312/backstage-plugin-cloud-resources
```

Apps that use package discovery (`app.packages: all`) pick it up
automatically.

## Development

Run `yarn start` in this package to serve the plugin on its own.
