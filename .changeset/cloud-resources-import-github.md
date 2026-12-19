---
'@beverts312/backstage-plugin-cloud-resources-import': minor
---

Add publishing to GitHub. `readGithubRepoFiles` reads the entity repo through the GitHub API, without a checkout. `publishPlan` puts a plan in the config's import pull request: the `cloud-import/<name>` branch is reset each run to one commit on the base branch, made with the Git Data API. The open PR is updated or a new one is opened, the branch is left alone when nothing changed, and empty plans close the PR. `formatPlanMarkdown` and `planTitle` describe a plan for the PR. Any Octokit client works.
