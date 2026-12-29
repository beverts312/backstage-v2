---
'@beverts312/backstage-plugin-catalog-repo-node': patch
---

`updateEntityInYaml` no longer puts quotes around keys and values that are already in the file,
such as the `y` of a position. `FakeGithub` can have large files.
