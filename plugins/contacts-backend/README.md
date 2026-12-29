# @beverts312/backstage-plugin-contacts-backend

Adds, changes and deletes contacts, the people in the Backstage catalog who can't sign
in. Each change is a commit to the GitHub repo they are in. It is the backend of the
form in [the frontend plugin](../contacts/README.md).

## Installation

```bash
# From your root directory
yarn --cwd packages/backend add @beverts312/backstage-plugin-contacts-backend
```

```ts
// packages/backend/src/index.ts
backend.add(import('@beverts312/backstage-plugin-contacts-backend'));
```

It needs [the catalog module](../catalog-backend-module-contacts/README.md) as well,
with a location for the folder of the contacts:

```yaml
# app-config.yaml
contacts:
  catalogRepo:
    url: https://github.com/my-org/catalog # private
    branch: main # the default
    path: contacts # the default
catalog:
  locations:
    - type: url
      target: https://github.com/my-org/catalog/blob/main/contacts/*.{yaml,yml}
      rules:
        - allow: [User]
```

The token or GitHub App in `integrations.github` for that host needs write access to the
contents of the repo, and the branch has to allow direct commits from it. Without
`catalogRepo`, the plugin starts, and answers every change with a 501.

## Permissions

Everything needs `contacts.contact.write`, also reading a contact through this API.
**Your permission policy decides who has it.** Backstage's default policy gives it to
everyone who is signed in.
[This repo's policy](../permission-backend-module-app-policy/README.md) gives it to
`contacts.admins`. Only users can make changes, and not other plugins or services.

## What a change does

- It goes **straight to the branch**, without a pull request. The commit says who
  made it and which contact it is, and not what changed. The diff has that.
- A new contact gets the file `<name>.yaml`. Others stay in the file they are in,
  whatever its name, also with others in it. Files in folders in the folder are left
  alone.
- Comments, the order of fields, and fields that the form doesn't have all stay.
- If the contact changed after the form was opened, the change is refused with a 409.
  A commit to anything else in the repo doesn't matter.
- The catalog reads the folder again right away.
- An audit event says who tried what with which contact, and never the details:
  `contact-create`, `contact-update` or `contact-delete`.

A contact whose file has a mistake can't be changed here, as that could lose what
someone wrote. The error says which field it is.

Deleting a contact deletes it from the branch. **It stays in the history of the repo.**

## API

[openapi.yaml](src/schema/openapi.yaml) has the details. `contacts-common` has a client
that is generated from it: run `yarn generate` after a change.

| Method and path                    | Does                                               |
| ---------------------------------- | -------------------------------------------------- |
| `POST /contacts`                   | Add a contact                                      |
| `GET /contacts/{name}`             | The fields of a contact in the repo, and `version` |
| `PUT /contacts/{name}`             | Change it, if it still has that `version`          |
| `DELETE /contacts/{name}?version=` | Delete it, if it still has that `version`          |
| `GET /health`                      | Whether the plugin runs, without signing in        |

## Development

Run `yarn start` in [packages/dev-backend](../../packages/dev-backend/README.md), which has
a fake GitHub with made-up contacts, and in [plugins/contacts](../contacts/README.md).
