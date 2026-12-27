---
'@beverts312/backstage-plugin-catalog-repo-node': minor
---

Add `catalog-repo-node`, a node library to change the entity YAML in a catalog repo by pull request. `readGithubRepoFiles` reads the files through the GitHub API, `publishPullRequest` puts changes in a new or already open pull request, and `closePullRequest` closes it. `setEntityAnnotations` sets or removes annotations on one entity and leaves the rest of the file as it is. `createGithubClient` uses the credentials of Backstage's GitHub integration.
