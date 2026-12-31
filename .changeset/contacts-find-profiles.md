---
'@beverts312/backstage-plugin-contacts': minor
'@beverts312/backstage-plugin-contacts-backend': minor
'@beverts312/backstage-plugin-contacts-common': minor
---

Find the social profiles of a contact from their page. **Find profiles** searches social sites for the usernames
you choose, and you pick which results to add. It needs the permission `contacts.profiles.search`, a connection in
`temporal.connections` and the Sherlock worker. Without those, the button says why it is off.

`ContactsApi` has new methods for this, so other implementations of it need them too.
