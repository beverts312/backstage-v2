---
'@beverts312/backstage-plugin-catalog-backend-module-contacts': minor
'@beverts312/backstage-plugin-contacts': minor
'@beverts312/backstage-plugin-contacts-backend': minor
'@beverts312/backstage-plugin-contacts-common': minor
'@beverts312/backstage-plugin-maps': minor
'@beverts312/backstage-plugin-maps-backend': minor
'@beverts312/backstage-plugin-maps-common': minor
---

**BREAKING**: Contacts are called people now. The npm packages keep their names, and everything else has the new one. To update, change these together:

- **Permission policy, first:** hide the namespace `people` like `contacts`, and keep hiding `contacts` until nothing is left in it. Otherwise everyone who can sign in can see them.
- **Files of the catalog:** move them from the folder `contacts` to `people`, and change `metadata.namespace` from `contacts` to `people`, also in refs such as `user:contacts/jane-example`.
- **Config:** `contacts` is `people`, and `maps.contacts` is `maps.people`. Also change the folder in `catalog.locations`.
- **Permissions:** `contacts.contact.write` is `people.person.write`, and `contacts.profiles.search` is `people.profiles.search`.
- **Extensions:** the plugin ID is `people`, as in `page:people` and `entity-card:people/details`. The page is at `/people`, and the home page widget is `PeopleUpcomingBirthdays`.
- **API:** `/api/contacts/contacts` is `/api/people/people`. The maps API has the type `person` instead of `contact`.
- **Relations:** `contactParent` is `personParent`, and likewise for the others.
- **Audit events:** `contact-create` is `person-create`, and likewise for the others.
- **Exports:** `Contact` is `Person` in their names, and `contacts` is `people`, such as `isPerson` and `peopleApiRef`. What were `getPerson`, `Person` and `PersonResult` are `getPersonSpec`, `PersonSpec` and `PersonSpecResult`.

Earlier searches for profiles don't show on the pages of people any more.
