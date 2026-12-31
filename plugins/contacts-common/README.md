# @beverts312/backstage-plugin-contacts-common

Contacts are people in the catalog who can't sign in: `User` entities in the
namespace `contacts`. This package has their fields, validation and permissions.
[The catalog module](../catalog-backend-module-contacts/README.md) adds them to a
catalog.

## Exports

- **Constants** (`constants.ts`): `CONTACTS_PLUGIN_ID`, `CONTACTS_NAMESPACE`,
  `SOCIAL_LINK_TYPE`, `RELATIONSHIP_INVERSES` and `RELATIONSHIP_RELATIONS`.
- **Types** (`types.ts`): `Person`, `PersonDetails`, `PhoneNumber`, `Relationship`
  and `RelationshipType`.
- **Entity helpers** (`entity.ts`): `isContact`, `isContactRef`, and `getPerson`,
  which validates and reads a user's details and relationships.
- **Birthdays** (`birthday.ts`): `getBirthday`, with the age and the days until the next
  one. 29 February is on 1 March in other years.
- **Forms** (`contactInput.ts`): `parseContactInput`, which checks the fields of a form
  by the same rules, and `isContactName`, `toContactName` and `getContactRef` for names.
- **API client** (`schema/openapi`): `DefaultApiClient`, generated from the
  [backend plugin](../contacts-backend/README.md)'s OpenAPI spec.
- **Profile searches** (`profileSearch.ts`): `isSearchableUsername`, `isSameProfile` and
  `MAX_SEARCH_USERNAMES`.
- **Permissions** (`permissions.ts`): `contactsContactWritePermission`,
  `contactsProfilesSearchPermission` and `contactsPermissions`.

## Fields

These are for any `User`, besides Backstage's own. All are optional, and any other
field in them is an error.

| Field in `spec.details` |                                                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------------ |
| `birthday`              | `'1990-06-14'`, or `'06-14'` if the year isn't known.                                                  |
| `location`              | Free text, such as a city.                                                                             |
| `company`               | Free text.                                                                                             |
| `title`                 | Free text, of their job.                                                                               |
| `phones`                | A list of `number`, in quotes, and optionally a `label`, such as `mobile`.                             |
| `usernames`             | Usernames on other sites, without `@`. They are for finding social profiles, and don't have to be all. |

The name and email address go in `spec.profile`, as for other users. Social profiles
are `metadata.links` with `type: social`.

Only contacts have `spec.relationships`. Each has:

| Field    |                                                                                                                               |
| -------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `type`   | What the other person is to the contact: `spouse`, `partner`, `parent`, `child`, `sibling`, `friend`, `colleague` or `other`. |
| `target` | The other person, a `User`. Without a namespace, it is the contact's own.                                                     |
| `label`  | What `other` means. Required for it, and not allowed for the rest.                                                            |

A contact's `spec.memberOf` has to be there, as Backstage requires it, and has to be
empty.
