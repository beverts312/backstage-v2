# @beverts312/backstage-plugin-contacts-backend

Adds, changes and deletes contacts, the people in the Backstage catalog who can't sign
in. Each change is a commit to the GitHub repo they are in. It can also search for their
social profiles. It is the backend of the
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

Changes need `contacts.contact.write`, and so does reading a contact through this API.
Searches for profiles need `contacts.profiles.search`, and that the user may see the
contact in the catalog. To add what one found takes both.
**Your permission policy decides who has them.** Backstage's default policy gives them to
everyone who is signed in.
[This repo's policy](../permission-backend-module-app-policy/README.md) gives both to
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
  `contact-create`, `contact-update`, `contact-delete` or `contact-add-profiles`.

A contact whose file has a mistake can't be changed here, as that could lose what
someone wrote. The error says which field it is.

Deleting a contact deletes it from the branch. **It stays in the history of the repo.**
[The guide](../../docs/contacts.md#removing-someone-completely) says how to remove the rest.

## Searching for profiles

The [Sherlock worker](../../temporal/README.md) looks for usernames on social sites. This
plugin starts its workflow in Temporal, and reads the results from there. It needs a
connection in [`temporal.connections`](../temporal-node/README.md#configuration), and the
worker to run. Without them, only the search is off.

```yaml
# app-config.yaml
contacts:
  search: # all of it is optional
    sites: [GitHub, YouTube] # names from the worker's sites.json. The default is all
    namespace: default # the default
    taskQueue: sherlock # the default
```

- Only `https` links that a search found can be added from it, and only to the contact it
  was for. Those that the contact has already are left out.
- **Temporal keeps the usernames, the results and which contact they are for** until its
  retention ends. Those who can see inputs in Temporal can see them. The ID of a workflow
  is random, so it doesn't say whom it is for.
- The audit events `profile-search-start` and `profile-search-cancel` say who and which
  contact, and not the usernames.

## API

[openapi.yaml](src/schema/openapi.yaml) has the details. `contacts-common` has a client
that is generated from it: run `yarn generate` after a change.

| Method and path                                        | Does                                                  |
| ------------------------------------------------------ | ----------------------------------------------------- |
| `POST /contacts`                                       | Add a contact                                         |
| `GET /contacts/{name}`                                 | The fields of a contact in the repo, and `version`    |
| `PUT /contacts/{name}`                                 | Change it, if it still has that `version`             |
| `DELETE /contacts/{name}?version=`                     | Delete it, if it still has that `version`             |
| `GET /profile-search`                                  | Whether profiles can be searched for, and if not, why |
| `POST /contacts/{name}/profile-searches`               | Search for usernames                                  |
| `GET /contacts/{name}/profile-searches/latest`         | The latest search that Temporal has                   |
| `GET /contacts/{name}/profile-searches/{id}`           | How a search is going, and its results                |
| `POST /contacts/{name}/profile-searches/{id}/cancel`   | Stop it                                               |
| `POST /contacts/{name}/profile-searches/{id}/profiles` | Add some that it found                                |
| `GET /health`                                          | Whether the plugin runs, without signing in           |

## Development

Run `yarn start` in [packages/dev-backend](../../packages/dev-backend/README.md), which has
a fake GitHub with made-up contacts, and in [plugins/contacts](../contacts/README.md).
