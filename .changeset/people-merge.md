---
'@beverts312/backstage-plugin-contacts': minor
'@beverts312/backstage-plugin-contacts-backend': minor
'@beverts312/backstage-plugin-contacts-common': minor
---

People who are there twice can be merged, with **Merge duplicates** on `/people` or **Merge** on the page of a person. It suggests who may be the same. `POST /api/people/people/{name}/merge` gives one the fields of both, deletes the other one, and moves the relationships that others have with them, in one commit. It needs `people.person.write`. Update the three packages together.
