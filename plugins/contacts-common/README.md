# @beverts312/backstage-plugin-contacts-common

People here are those in the catalog who can't sign in: `User` entities in the
namespace `people`. This package has their fields, validation and permissions.
[The catalog module](../catalog-backend-module-contacts/README.md) adds them to a
catalog.

## Exports

- **Constants** (`constants.ts`): `PEOPLE_PLUGIN_ID`, `PEOPLE_NAMESPACE`,
  `SOCIAL_LINK_TYPE`, `RELATIONSHIP_INVERSES`, `RELATIONSHIP_RELATIONS` and `RELATIONSHIP_TYPES_WITH_END`.
- **Types** (`types.ts`): `PersonSpec`, `PersonDetails`, `PhoneNumber`, `Relationship`
  and `RelationshipType`.
- **Entity helpers** (`entity.ts`): `isPerson`, `isPersonRef`, `isCompany`, and `getPersonSpec`,
  which validates and reads a user's details and relationships.
- **Relationships** (`relationship.ts`): `hasEnded`, `joinLabels` and `combineRelationships`, for one that is written twice.
- **Birthdays** (`birthday.ts`): `getBirthday`, with the age and the days until the next
  one. 29 February is on 1 March in other years.
- **Forms** (`personInput.ts`): `parsePersonInput`, which checks the fields of a form
  by the same rules, and `isPersonName`, `toPersonName` and `getPersonRef` for names.
- **API client** (`schema/openapi`): `DefaultApiClient`, generated from the
  [backend plugin](../contacts-backend/README.md)'s OpenAPI spec.
- **Profile searches** (`profileSearch.ts`): `isSearchableUsername`, `isSameProfile` and
  `MAX_SEARCH_USERNAMES`.
- **Permissions** (`permissions.ts`): `peoplePersonWritePermission`,
  `peopleProfilesSearchPermission` and `peoplePermissions`.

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

`spec.companies` is a list of where they work or worked. Someone can have the same company more than once, with
other dates:

| Field     |                                                                         |
| --------- | ----------------------------------------------------------------------- |
| `company` | A `Company` in the catalog. Without a namespace, it is in `default`.    |
| `start`   | Optional, as `'2015'`, `'2015-06'` or `'2015-06-20'`. Put it in quotes. |
| `end`     | Likewise. Without one, they are still there.                            |

The name and email address go in `spec.profile`, as for other users. Social profiles
are `metadata.links` with `type: social`.

Only people who can't sign in have `spec.relationships`. Each has:

| Field        |                                                                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`       | What the other person is to them: `spouse`, `parent`, `child`, `sibling`, `cousin`, `friend`, `colleague`, `service-provider`, `client` or `other`. |
| `target`     | The other person, a `User`. Without a namespace, it is their own.                                                                                   |
| `label`      | What `other` means. Required for it, and not allowed for the rest.                                                                                  |
| `start`      | When it started, as `'2015'`, `'2015-06'` or `'2015-06-20'`. Put it in quotes.                                                                      |
| `end`        | When it ended, likewise. Only for `spouse`.                                                                                                         |
| `details`    | Only for `colleague`; see below.                                                                                                                    |
| `met`        | Optional, and only for `friend`: how they met. See below.                                                                                           |
| `service`    | Optional, and only for `service-provider` and `client`: what the service provider does, such as `Plumber` or `Tattoo artist`.                       |
| `metThrough` | Optional, and only if `met` is `friend`: the `User` they met through. Without a namespace, it is their own.                                         |

`details` of a `colleague` is a list of where and how they are colleagues. Each has a `company`, `start` and `end` as in
`spec.companies`, and a `type`, which is `coworker`, `partner`, `sales` or `other`. The type is required.

`met` of a `friend` is `friend`, `elementary-school`, `middle-school`, `high-school`, `college`, `work` or `other`.

A person's `spec.memberOf` has to be there, as Backstage requires it, and has to be
empty.
