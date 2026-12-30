---
'@beverts312/backstage-plugin-media': minor
'@beverts312/backstage-plugin-media-backend': minor
'@beverts312/backstage-plugin-media-common': minor
---

The page of a media asset has a tab **Workflow history** with every run of a workflow on it, for
those who may edit it. The backend now saves how each run ended, so that runs stay in the history
after Temporal has forgotten them. The extension is `entity-content:media/workflow-history`.
