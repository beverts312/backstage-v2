# @beverts312/backstage-plugin-catalog-backend-module-contacts

Adds people who can't sign in to the Backstage catalog, with a birthday,
phone numbers, relationships and more, which
[the frontend plugin](../contacts/README.md) shows. They are `User` entities in the namespace
`people`.

## Installation

> [!WARNING]
>
> **This module doesn't hide people who can't sign in.** Without a permission policy that does,
> everyone who can sign in can see them. This repo's
> [policy](../permission-backend-module-app-policy/README.md) does, and also keeps
> others from reading their files through the backend.

```bash
# From your root directory
yarn --cwd packages/backend add @beverts312/backstage-plugin-catalog-backend-module-contacts
```

```ts
// packages/backend/src/index.ts
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-contacts'),
);
```

The catalog only accepts kinds that its rules allow, so allow `User` where your
people are, in a private repo:

```yaml
# app-config.yaml
catalog:
  locations:
    - type: url
      target: https://github.com/my-org/catalog/blob/main/people/*.yaml
      rules:
        - allow: [User]
```

## Adding people

Add files as below, or use the form of [the backend plugin](../contacts-backend/README.md),
which writes them for you.

```yaml
# people/jane-example.yaml
apiVersion: backstage.io/v1alpha1
kind: User
metadata:
  namespace: people
  name: jane-example
  links:
    - title: GitHub
      url: https://github.com/janeexample
      type: social
spec:
  profile:
    displayName: Jane Example
    email: jane@example.com
  memberOf: []
  details:
    birthday: '1990-06-14'
    location: Springfield
    company: Example Corp
    title: Staff Engineer
    phones:
      - label: mobile
        number: '+1 303 555 0123'
  relationships:
    - type: spouse
      target: john-example
```

[contacts-common](../contacts-common/README.md#fields) lists every field. Users who
can sign in may have `details` too, which everyone can see.

## Companies

This module also adds the kind `Company`, for where people work. Allow it where your companies are:

```yaml
# companies/example.yaml
apiVersion: people.beverts312.io/v1alpha1
kind: Company
metadata:
  name: example
  title: Example Corp
  links:
    - title: Website
      url: https://example.com
spec: # optional
  type: customer # any text
```

A person, or any other user, then has it in `spec.companies`:

```yaml
spec:
  companies:
    - company: example
      start: '2019-03'
```

## Signing in

Backstage's `emailLocalPartMatchingUserEntityName` sign-in resolver only looks for
users in the namespace `default`, so it never finds someone in `people`. **Other resolvers
might**, such as those that compare email addresses. In this repo,
`packages/backend/src/signIn.test.ts` checks the resolver in `app-config.yaml`.

## Relations

A person has one of these to each person in their `relationships`, by its type:
`personSpouse`, `personParent`, `personChild`,
`personSibling`, `personCousin`, `personFriend`, `personColleague`, `personServiceProvider`, `personClient` or `personOther`. Jane has
`personParent` to her mother.

If the other person can't sign in either, they get the matching one back, so write a
relationship on one side only, or on both, as [the backend plugin](../contacts-backend/README.md) does.

Users have `personCompany` to each of their companies. Companies have no relation back.

## Privacy

Relations show the name of the entity they go to. So this module never puts one to
someone who can't sign in on anyone who can:

- A friend who can sign in has no relation back. It is only on the one who can't.
- A company doesn't say who is there, as everyone can see companies. Only the people have that.
- Someone who can't sign in can't be a member of a group, or have the
  `places.beverts312.io/located-in` annotation.
- Only people who can't sign in have `relationships`.

It can't stop another entity from naming them itself, such as in its `owner`, a
group's `members` or a place's `contents`.

## Errors

A user with a mistake is reported as a processing error that names each field, without
its value. They aren't added to the catalog, or if they are already there, stay as they
were. That includes a user in a folder called `people` with another namespace, whom
everyone could see.

Relationships with people who don't exist are allowed.

## Development

Run `yarn start` in this package to start a catalog backend with only this module
added. The [dev backend](../../packages/dev-backend/README.md) has example people.
