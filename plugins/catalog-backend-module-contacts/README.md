# @beverts312/backstage-plugin-catalog-backend-module-contacts

Adds contacts to the Backstage catalog: people who can't sign in, with a birthday,
phone numbers, relationships and more, which
[the frontend plugin](../contacts/README.md) shows. They are `User` entities in the namespace
`contacts`.

## Installation

> [!WARNING]
>
> **This module doesn't hide contacts.** Without a permission policy that does,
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
contacts are, in a private repo:

```yaml
# app-config.yaml
catalog:
  locations:
    - type: url
      target: https://github.com/my-org/catalog/blob/main/contacts/*.yaml
      rules:
        - allow: [User]
```

## Adding contacts

Add files as below, or use the form of [the backend plugin](../contacts-backend/README.md),
which writes them for you.

```yaml
# contacts/jane-example.yaml
apiVersion: backstage.io/v1alpha1
kind: User
metadata:
  namespace: contacts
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

## Signing in

Backstage's `emailLocalPartMatchingUserEntityName` sign-in resolver only looks for
users in the namespace `default`, so it never finds a contact. **Other resolvers
might**, such as those that compare email addresses. In this repo,
`packages/backend/src/signIn.test.ts` checks the resolver in `app-config.yaml`.

## Relations

A contact has one of these to each person in their `relationships`, by its type:
`contactSpouse`, `contactPartner`, `contactParent`, `contactChild`,
`contactSibling`, `contactFriend`, `contactColleague` or `contactOther`. Jane has
`contactParent` to her mother.

If the other person is a contact as well, they get the matching one back, so write a
relationship on one side only. Writing it on both is fine.

## Privacy

Relations show the name of the entity they go to. So this module never puts one to a
contact on anything but another contact:

- A friend who can sign in has no relation back. It is only on the contact.
- A contact can't be a member of a group, or have the
  `places.beverts312.io/located-in` annotation.
- Only contacts have `relationships`.

It can't stop another entity from naming a contact itself, such as in its `owner`, a
group's `members` or a place's `contents`.

## Errors

A user with a mistake is reported as a processing error that names each field, without
its value. They aren't added to the catalog, or if they are already there, stay as they
were. That includes a user in a folder called `contacts` with another namespace, whom
everyone could see.

Relationships with people who don't exist are allowed.

## Development

Run `yarn start` in this package to start a catalog backend with only this module
added. The [dev backend](../../packages/dev-backend/README.md) has example contacts.
