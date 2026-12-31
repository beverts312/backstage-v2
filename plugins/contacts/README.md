# @beverts312/backstage-plugin-contacts

Shows what you know about people on their page in the Backstage catalog: birthday,
job, phone numbers, social profiles and relationships. Has a list of your contacts, and
a form to add, change and delete them. They can be contacts, who can't
sign in, or any other `User`.

[contacts-common](../contacts-common/README.md#fields) has the fields, and the
[catalog module](../catalog-backend-module-contacts/README.md) adds contacts to the
catalog. **Read its warning first**: without a permission policy, everyone can see
them. The form needs [the backend plugin](../contacts-backend/README.md).

## Installation

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-contacts
```

Apps with `app.packages: all` find it by themselves. Others add it to the `features`
of `createApp`.

Some of Backstage's own cards are empty for contacts, or would show the same again.
This hides them there:

```yaml
# app-config.yaml
app:
  extensions:
    - entity-card:org/user-profile:
        config:
          filter:
            $all:
              - kind: user
              - $not: { metadata.namespace: contacts }
    - entity-card:org/ownership:
        config:
          filter:
            $all:
              - kind: { $in: [group, user] }
              - $not: { metadata.namespace: contacts }
    - entity-card:catalog-graph/relations:
        config:
          filter:
            $not: { metadata.namespace: contacts }
    - entity-card:catalog/links:
        config:
          filter:
            $all:
              - metadata.links: { $exists: true }
              - $not:
                  kind: user
                  metadata.links: { $contains: { type: social } }
```

## Adding and changing contacts

`/contacts` lists the contacts that the viewer may see. Those with the permission
`contacts.contact.write` have a button there to add one, and one on the details card
of each contact to change or delete it. Others see neither.

A change is a commit, and shows once the catalog has read it, which normally takes a
few seconds and up to half a minute after a delete. If someone else changed the contact while the
form was open, it says so, and keeps what you typed until you load the contact again.

The page is in the sidebar of apps that list every page. To show it only to those who
can add contacts, as this repo's app does, wrap its item in `RequirePermission`.

## Finding social profiles

Those with the permission `contacts.profiles.search` have a **Find profiles** button on
the details card of each contact. It suggests usernames: the known ones, the start of
the email address, those in the social profiles that are there, and guesses from the
name such as `jane.example` and `jexample`. The search looks for
the chosen ones on about 40 sites, and goes on if the page is closed or loaded again.

**A match only means that the username is taken there, by anyone.** So nothing is ticked
in advance, and nothing is saved until someone ticks profiles, one by one or all at once, and adds them, which also
needs `contacts.contact.write`. Each is then a link of the contact, and its username is one
of the known ones. Sites that couldn't be checked are apart from those without a match.

It needs Temporal and a worker, as
[the backend's README](../contacts-backend/README.md#searching-for-profiles) says. Without
them the button is off and says why, and everything else works.

## Cards

| Extension                            | On                                  | Shows                                                                                                                                                   |
| ------------------------------------ | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entity-card:contacts/details`       | Contacts, users with details        | Birthday with their age and the days to the next, location, job and phone numbers. For contacts also email, and buttons to edit them and find profiles. |
| `entity-card:contacts/profiles`      | Users with a link of `type: social` | Those links with the icon of the site, and then their other links.                                                                                      |
| `entity-card:contacts/relationships` | Users with relationships            | Whom they have a relationship with, by what those are to them.                                                                                          |

A relationship shows on the pages of both people. On the page of someone who can sign
in, the card asks the catalog which contacts know them, and it only gives those that
the viewer may see. Everyone else sees no card.

## Home page widget

With `@backstage/plugin-home`, `home-page-widget:contacts/upcoming-birthdays` shows the next
birthdays of contacts, and of users in the namespace `default` that have one. It has the
day, how long until then, and the age they turn if the year is known.

Place it by its component name, `ContactsUpcomingBirthdays`:

```yaml
app:
  extensions:
    - home-page-widget:contacts/upcoming-birthdays:
        config:
          count: 5 # at most, the default
          days: 90 # ahead, the default
    - page:home:
        config:
          defaultConfig:
            - component: ContactsUpcomingBirthdays
              column: 0
              row: 0
              width: 4
              height: 4
```

It only asks the catalog for what the viewer may see. Without any birthday it says the
same to everyone, so it doesn't show that others are hidden.

## Development

Run `yarn start` here and in [packages/dev-backend](../../packages/dev-backend/README.md),
which has made-up contacts. For **Find profiles**, also run
`yarn workspace @beverts312/backstage-plugin-scaffolder-backend-module-temporal dev:temporal`, which starts a Temporal
server with a fake of the Sherlock worker. Its port, 7233, has to be free. Sign in as one of its users, and open
`/catalog/contacts/user/jane-example`. Add `?switch-user` to any URL to choose another.

The e2e tests have servers of their own, and ask no real site. They also run in CI. To run only them, from the root
directory:

```sh
E2E_ONLY=contacts yarn test:e2e --project=@beverts312/backstage-plugin-contacts
```
