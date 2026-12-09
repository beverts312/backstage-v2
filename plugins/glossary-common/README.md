# @beverts312/backstage-plugin-glossary-common

Shared contract for the Glossary plugin, used by both `@beverts312/backstage-plugin-glossary`
(frontend) and `@beverts312/backstage-plugin-glossary-backend`.

## API types and client

The OpenAPI spec at `plugins/glossary-backend/src/schema/openapi.yaml` is the source
of truth for the REST API. The domain types (`GlossaryTerm`, `TermAlias`,
`TermRevision`, `ChangeRequest`, ...) and `DefaultApiClient` in
`src/schema/openapi/generated` are generated from it, together with the backend's
typed router. Do not edit the generated files: change the spec, then run
`yarn generate` in `plugins/glossary-backend`. A backend test fails if the generated
code is out of date.

## Exports

- **Validation** (`validation.ts`): `termInputSchema` (zod) validates and
  normalises term content: the name, the Markdown definition, aliases, related
  term IDs and the owner. It also enforces the rules the spec cannot express:
  names and aliases must be unique after normalisation, related term IDs must be
  unique, and the owner must be a user or group entity reference.
- **CSV import** (`csvImport.ts`): `parseGlossaryCsv` reads and validates an
  import CSV (columns `name`, `definition`, `owner`, `acronyms`, `synonyms`,
  `related`), checking each row with `termInputSchema` and the rows against
  each other. It runs in the browser and the backend. `GLOSSARY_CSV_TEMPLATE`
  is a starter file.
- **Normalisation** (`normalize.ts`): `normalizeTermName` folds case, whitespace
  and punctuation so that `Single Sign-On` and `single sign on`, or `U.S.A.` and
  `USA`, compare equal, while `C`, `C++` and `C#` stay distinct.
- **Permissions** (`permissions.ts`): `glossary.term.read`, `.update` and
  `.delete` are resource permissions on `glossary-term`. `glossary.term.create`,
  `glossary.changeRequest.create` and `glossary.changeRequest.review` are basic
  permissions. `glossaryPermissions` lists them all.
- **Plain text** (`plainText.ts`): `markdownToPlainText` and
  `definitionPreview` turn a Markdown definition into plain text, for the
  index page and the search index.
- **Constants** (`constants.ts`): the plugin ID, the resource type and the
  length and count limits, which a backend test checks against the spec.
