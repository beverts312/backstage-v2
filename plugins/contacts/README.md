# @beverts312/backstage-plugin-contacts

Shows what you know about people on their page in the Backstage catalog: birthday,
job, phone numbers, social profiles and relationships. Has a list of your people, and
a form to add, change and delete them. They can be people who can't
sign in, or any other `User`.

[contacts-common](../contacts-common/README.md#fields) has the fields, and the
[catalog module](../catalog-backend-module-contacts/README.md) adds people to the
catalog. **Read its warning first**: without a permission policy, everyone can see
them. The form needs [the backend plugin](../contacts-backend/README.md).

## Installation

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-contacts
```

Apps with `app.packages: all` find it by themselves. Others add it to the `features`
of `createApp`.

Some of Backstage's own cards are empty for people, or would show the same again.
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
              - $not: { metadata.namespace: people }
    - entity-card:org/ownership:
        config:
          filter:
            $all:
              - kind: { $in: [group, user] }
              - $not: { metadata.namespace: people }
    - entity-card:catalog-graph/relations:
        config:
          filter:
            $not: { metadata.namespace: people }
    - entity-card:catalog/links:
        config:
          filter:
            $all:
              - metadata.links: { $exists: true }
              - $not:
                  kind: user
                  metadata.links: { $contains: { type: social } }
```

## Adding and changing people

`/people` has two tabs. **People** lists the people that the viewer may see, with a search and a
filter for what they are to the viewer, which the browser remembers. There, **Not set** is for people without a relationship
with the viewer, and **None** for those who aren't connected to them through others either. Those with the permission
`people.person.write` have a button there to add one, and one on the details card
of each person to change or delete it. Others see neither.

A new relationship in the form is with whoever is signed in, until someone else is chosen.

Each person has a card, with links to their GitHub and LinkedIn if those are among their social profiles. A double click opens
their page. For those who may change people, a click selects the person, also several. For others, a click on the name
opens the page too. With the keyboard, Space on the name selects and Enter opens the page.

To add the same relationship to several people, select them and press **Add relationships**. Say
what each of them is, and to whom, which is you at first. For service providers and clients, there is a field for what
the service provider does. They stay selected while you search for others. It is one change for
all of them, and isn't for the type `other`.

A change is saved to the repo or bucket that the people are in, and shows once the catalog has read it, which normally takes a
few seconds and up to half a minute after a delete. If someone else changed the person while the
form was open, it says so, and keeps what you typed until you load the person again.

The page is in the sidebar of apps that list every page. To show it only to those who
can add people, as this repo's app does, wrap its item in `RequirePermission`.

The form also has the companies where someone works or worked, and for each colleague where and how they worked together.
Both choose from the `Company` entities in the catalog, which [the catalog module](../catalog-backend-module-contacts/README.md#companies)
adds from files.

A plumber, tattoo artist and so on is a **Service provider**, whose other side is **Client**. Both can have what the service
provider does, which the graph then shows instead of the type.

A friend can have how they met: through a friend, who can be chosen too, at a school, in college, at work, or other.

## Merging duplicates

If the same person is there twice, select both on `/people` and press **Merge**. If you select more than two, it goes on with
the next two after each merge. **Merge** on the details card of either does the same, and suggests people with the same name,
email address, phone number or social profile. Both need `people.person.write`.

- One is kept, and the other one is deleted. You can swap them.
- Where both have something different, such as two birthdays, you choose one. The person gets all phone numbers,
  usernames, social profiles and relationships of both, and other links and labels.
- Relationships that others have with the deleted one move to the one who is kept.

In a repo, it is all one commit, so reverting that undoes it. Comments in the file of the deleted one go with it, and so does the
link to their page. Media and other entities with the deleted one in `spec.relatedTo` aren't changed. The dialog lists
those that the viewer may see.

It is only for people, and not for users who can sign in.

## Relationship graph

The tab **Relationships** of `/people` is a graph that starts at whoever is signed in. It has the people they have a
relationship with. Press **+** on someone to add whom they have one with, and so on, and **−** to hide those again. The
number is how many more there are. The label on an arrow is what the person it points to is to the
other one. Between spouses, it points both ways. Names link to the pages in the catalog.

Siblings have no line between them if the graph has a parent of both. Cousins have none if it has a parent of each, who are
siblings or have the same parent.

Friends who met through someone have no line between them either, if that one is in the graph and connected to one of
them. The line goes from that one to the other instead, as a friend, even if nobody wrote that those two know each other.

You are in the middle. Parents are above you, children below, and your spouse, siblings and cousins beside you, and so on for
their relatives. Friends and `other` are on the left, and colleagues, service providers and clients on the right. Whom those know is further out on
the same side. Someone who is several of these goes by family first, then friend, colleague, service provider and client.

It opens at a size to read, and **Show all** fits everyone in. Drag to pan, and zoom with the buttons, by pinching, or with the wheel while holding Ctrl or Cmd.

It only has what the catalog gives the viewer, and leaves out people without a connection to them. To be in the graph
yourself, add a relationship to your user, such as `user:default/alice`, to a person.

Above the graph are filters, where **Family** is spouses, parents, children, siblings and cousins. They and whom you expanded are also in the URL, and the browser remembers them for the next
time. What is in a URL goes first:

- **Relationship types** of anyone in the graph. People who are then no longer connected to you go too.
- **Relationship to you:** what those you know are to you. Whom those know stays. For colleagues and their family only,
  also choose those two as types.

Point at a label to see since when, until when, and how friends met, if that is known. A spouse with an end is a former spouse.

To hide the tab, disable the extension `sub-page:people/relationships`.

## Finding social profiles

Those with the permission `people.profiles.search` have a **Find profiles** button on
the details card of each person. It suggests usernames: the known ones, the start of
the email address, those in the social profiles that are there, and guesses from the
name such as `jane.example` and `jexample`. The search looks for
the chosen ones on about 40 sites, and goes on if the page is closed or loaded again.

**A match only means that the username is taken there, by anyone.** So nothing is ticked
in advance, and nothing is saved until someone ticks profiles, one by one or all at once, and adds them, which also
needs `people.person.write`. Each is then a link of the person, and its username is one
of the known ones. Sites that couldn't be checked are apart from those without a match.

It needs Temporal and a worker, as
[the backend's README](../contacts-backend/README.md#searching-for-profiles) says. Without
them the button is off and says why, and everything else works.

## Cards

| Extension                          | On                                   | Shows                                                                                                                                                 |
| ---------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `entity-card:people/details`       | People, users with details           | Birthday with their age and the days to the next, location, job and phone numbers. For people also email, and buttons to edit them and find profiles. |
| `entity-card:people/profiles`      | Users with a link of `type: social`  | Those links with the icon of the site, and then their other links.                                                                                    |
| `entity-card:people/company`       | Companies                            | Who works or worked there.                                                                                                                            |
| `entity-card:people/relationships` | People, and users with relationships | Whom they have a relationship with, by what those are to them. Has an **Edit** button on people, for those who may change them.                       |

The card on a company has who works or worked there, of those that the viewer may see.

A relationship shows on the pages of both people. The form
writes it to the files of both, except one of the type `other` or with someone who can sign in. Those, and older ones,
are only in the file of one of them, and are changed on that one's page: the form on the other page links there. On the page of someone who can sign
in, the card asks the catalog which people know them, and it only gives those that
the viewer may see. Everyone else sees no card.

## Home page widget

With `@backstage/plugin-home`, `home-page-widget:people/upcoming-birthdays` shows the next
birthdays of people, and of users in the namespace `default` that have one. It has the
day, how long until then, and the age they turn if the year is known.

Place it by its component name, `PeopleUpcomingBirthdays`:

```yaml
app:
  extensions:
    - home-page-widget:people/upcoming-birthdays:
        config:
          count: 5 # at most, the default
          days: 90 # ahead, the default
    - page:home:
        config:
          defaultConfig:
            - component: PeopleUpcomingBirthdays
              column: 0
              row: 0
              width: 4
              height: 4
```

It only asks the catalog for what the viewer may see. Without any birthday it says the
same to everyone, so it doesn't show that others are hidden.

## Development

Run `yarn start` here and in [packages/dev-backend](../../packages/dev-backend/README.md),
which has made-up people. For **Find profiles**, also run
`yarn workspace @beverts312/backstage-plugin-scaffolder-backend-module-temporal dev:temporal`, which starts a Temporal
server with a fake of the Sherlock worker. Its port, 7233, has to be free. Sign in as one of its users, and open
`/catalog/people/user/jane-example`. Add `?switch-user` to any URL to choose another.

The e2e tests have servers of their own, and ask no real site. They also run in CI. To run only them, from the root
directory:

```sh
E2E_ONLY=people yarn test:e2e --project=@beverts312/backstage-plugin-contacts
```
