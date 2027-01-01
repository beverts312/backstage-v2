# @beverts312/backstage-plugin-contacts-backend

Adds, changes and deletes the people in the Backstage catalog who can't sign
in. They are in a GitHub repo, with a commit for each change, or in a Google Cloud Storage
bucket. It can also search for their social profiles. It is the backend of the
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

It needs [the catalog module](../catalog-backend-module-contacts/README.md) as well, and
people in a repo or [in a bucket](#people-in-a-bucket). For a repo, add a location for
their folder:

```yaml
# app-config.yaml
people:
  catalogRepo:
    url: https://github.com/my-org/catalog # private
    branch: main # the default
    path: people # the default
catalog:
  locations:
    - type: url
      target: https://github.com/my-org/catalog/blob/main/people/*.{yaml,yml}
      rules:
        - allow: [User]
```

The token or GitHub App in `integrations.github` for that host needs write access to the
contents of the repo, and the branch has to allow direct commits from it. Without
`catalogRepo` or `catalogBucket`, the plugin starts, and answers every change with a 501.

### People in a bucket

Instead of `catalogRepo`, people can be in a Google Cloud Storage bucket. The catalog reads
it with [catalog-backend-module-gcs](../catalog-backend-module-gcs/README.md), which has to be
installed:

```yaml
# app-config.yaml
gcs:
  buckets:
    - name: my-people # private
people:
  catalogBucket:
    name: my-people # has to be in gcs.buckets
    path: people # the default, relative to the `prefix` in gcs.buckets
catalog:
  providers:
    gcs:
      people:
        bucket: my-people
        pattern: 'people/*.{yaml,yml}'
        allow: [User]
```

The [credentials](../gcs-node/README.md#configuration) need `roles/storage.objectUser` on the
bucket. Keep `people` as the name of the last folder, and read only that folder:
[the catalog module](../catalog-backend-module-contacts/README.md#errors) then refuses users in
another namespace, who could sign in and whom everyone could see.

The backend doesn't start if the config has both `catalogRepo` and `catalogBucket`, or if the
bucket has `http` in `gcs.buckets`, as that would let others read the files. If another config
file sets `catalogRepo`, turn it off with `catalogRepo: null`.

What is different from a repo:

- There are no commits. The metadata `changed-by` of an object says who changed it last here.
  Only [object versioning](https://cloud.google.com/storage/docs/object-versioning) keeps older
  versions.
- A merge changes several objects, one after the other, and deletes the other person last. If one
  fails, those before it are undone. If Backstage stops halfway, both people are still there. A change to a
  relationship also changes two, in the same way.

## Permissions

Changes need `people.person.write`, and so does reading a person through this API.
Searches for profiles need `people.profiles.search`, and that the user may see the
person in the catalog. To add what one found takes both.
**Your permission policy decides who has them.** Backstage's default policy gives them to
everyone who is signed in.
[This repo's policy](../permission-backend-module-app-policy/README.md) gives both to
`people.admins`. Only users can make changes, and not other plugins or services.

## What a change does

- In a repo, it goes **straight to the branch**, without a pull request. The commit says who
  made it and which person it is, and not what changed. The diff has that.
- A new person gets the file `<name>.yaml`. Others stay in the file they are in,
  whatever its name, also with others in it. Files in folders in the folder are left
  alone.
- Comments, the order of fields, and fields that the form doesn't have all stay.
- If the person changed after the form was opened, the change is refused with a 409.
  A change to anything else in the repo or bucket doesn't matter.
- A relationship is written for both people at once: whoever is added as a child gets the parent. Changing its dates,
  removing it or deleting a person does the same for the other one. Not for the type `other`, as its label is only
  right in one direction, and never for users who can sign in, as everyone would see the person's name there.
- The catalog reads the folder again right away.
- An audit event says who tried what with which person, and never the details:
  `person-create`, `person-update`, `person-delete`, `person-merge`,
  `person-add-relationships` or `person-add-profiles`.

A merge gives one person the fields in the request, and the other one's labels, links and so on. It deletes the other
one, and changes the relationships that anyone has with them, all or nothing. If either changed since it was read, it
is refused with a 409.

A person whose file has a mistake can't be changed here, as that could lose what
someone wrote. The error says which field it is.

Deleting a person deletes it from the branch or bucket. **It stays in the history of the repo**, and
in a bucket for as long as that keeps deleted objects.
[The guide](../../docs/people.md#removing-someone-completely) says how to remove the rest.

## Searching for profiles

The [Sherlock worker](../../temporal/README.md) looks for usernames on social sites. This
plugin starts its workflow in Temporal, and reads the results from there. It needs a
connection in [`temporal.connections`](../temporal-node/README.md#configuration), and the
worker to run. Without them, only the search is off.

```yaml
# app-config.yaml
people:
  search: # all of it is optional
    sites: [GitHub, YouTube] # names from the worker's sites.json. The default is all
    namespace: default # the default
    taskQueue: sherlock # the default
```

- Only `https` links that a search found can be added from it, and only to the person it
  was for. Those that the person has already are left out.
- **Temporal keeps the usernames, the results and which person they are for** until its
  retention ends. Those who can see inputs in Temporal can see them. The ID of a workflow
  is random, so it doesn't say whom it is for.
- The audit events `profile-search-start` and `profile-search-cancel` say who and which
  person, and not the usernames.

## API

[openapi.yaml](src/schema/openapi.yaml) has the details. `contacts-common` has a client
that is generated from it: run `yarn generate` after a change.

| Method and path                                      | Does                                                  |
| ---------------------------------------------------- | ----------------------------------------------------- |
| `POST /people`                                       | Add a person                                          |
| `GET /people/{name}`                                 | The fields of a person in their file, and `version`   |
| `PUT /people/{name}`                                 | Change it, if it still has that `version`             |
| `DELETE /people/{name}?version=`                     | Delete it, if it still has that `version`             |
| `POST /relationships`                                | Give several people the same relationship             |
| `POST /people/{name}/merge`                          | Combine it with another person, who is deleted        |
| `GET /profile-search`                                | Whether profiles can be searched for, and if not, why |
| `POST /people/{name}/profile-searches`               | Search for usernames                                  |
| `GET /people/{name}/profile-searches/latest`         | The latest search that Temporal has                   |
| `GET /people/{name}/profile-searches/{id}`           | How a search is going, and its results                |
| `POST /people/{name}/profile-searches/{id}/cancel`   | Stop it                                               |
| `POST /people/{name}/profile-searches/{id}/profiles` | Add some that it found                                |
| `GET /health`                                        | Whether the plugin runs, without signing in           |

## Development

Run `yarn start` in [packages/dev-backend](../../packages/dev-backend/README.md), which has
a fake GitHub with made-up people, and in [plugins/contacts](../contacts/README.md).
