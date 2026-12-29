---
'@beverts312/backstage-plugin-media': minor
'@beverts312/backstage-plugin-media-backend': minor
'@beverts312/backstage-plugin-media-common': minor
'@beverts312/backstage-plugin-media-node': minor
'@beverts312/backstage-plugin-catalog-backend-module-media': minor
'@beverts312/backstage-plugin-catalog-repo-node': minor
'@beverts312/backstage-plugin-contacts-backend': patch
---

Edit media assets on their pages.

- Editors can change the title, description, tags and system of an asset with **Edit** in its details card, and its admins and owner also the owner and access. The change goes to the asset's YAML, beside its files, in another store, or in a repo on GitHub. For YAML that Backstage can't write to, it says where that is.
- `media.catalogRepo` is the repo with assets that don't come from a scan.
- `media-backend` serves `GET` and `PUT /details/<namespace>/<name>`, with an audit event `asset-update` for each change.
- A scan reads YAML that was changed in Backstage at once, through the events service.
- `catalog-repo-node` has `readGithubRepoFile` and `readGithubRepoConfig`, and `getEntityFromYaml` and `updateEntityInYaml` work without a ref for a file with one entity.
