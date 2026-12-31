# CLAUDE.md

## Commits

This repo uses [Conventional Commits](https://www.conventionalcommits.org/):
`<type>(<optional scope>): <description>`, e.g. `feat(catalog): add GitHub discovery`.

Common types: `feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `build`, `ci`, `perf`, `style`.
Mark breaking changes with `!` after the type/scope or a `BREAKING CHANGE:` footer.

## Releases

The plugins (glossary, pages, cloud-resources, cloud-resources-import, calendar, contacts, rss, gcs, hue, govee, nest, kasa, maps, media, places, protect, ring, security, smart-home, storage, temporal, ubiquiti, catalog-repo-node and live-reload-react) are published to npm as `@beverts312/*`
with [Changesets](https://changesets.dev). A PR that changes a published plugin
needs a changeset: run `yarn changeset`, or `yarn changeset --empty` for no
release. CI checks this. See "Releasing plugins" in the README.

## Project

Backstage app using the new frontend system (`@backstage/frontend-defaults`
`createApp`, in `packages/app`) and the new backend system
(`@backstage/backend-defaults` `createBackend`, in `packages/backend`).
Requires Node 24.15+ or 26.13+; Yarn 4 is vendored in `.yarn/releases`.
