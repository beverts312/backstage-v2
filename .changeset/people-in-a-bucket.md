---
'@beverts312/backstage-plugin-contacts': minor
'@beverts312/backstage-plugin-contacts-backend': minor
'@beverts312/backstage-plugin-contacts-common': minor
---

People can be in a Google Cloud Storage bucket instead of a GitHub repo. Set `people.catalogBucket` instead of `people.catalogRepo`, and add a provider for the bucket in `catalog.providers.gcs`. Answers to changes have `isChanged`, as those in a bucket have no `commitUrl`. Update the three packages together.
