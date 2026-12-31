# Backstage

This is the documentation of our Backstage portal: the app itself, and the
plugins it is built from. The code is in
[beverts312/backstage-v2](https://github.com/beverts312/backstage-v2).

- [Architecture](architecture.md): the parts of the repo, and how they fit
  together.
- [Deployment](deployment.md): how production runs, and how to update it.
- [AI agents](ai-agents.md): how to connect one, what it may do, what the audit log shows of it,
  and how to limit it.
- [TechDocs](techdocs.md): how these docs are published, and how to add the docs
  of another project.
- [Entities from a bucket](bucket-catalog.md): how the catalog reads YAML files in
  Google Cloud Storage.
- [Browsing buckets](storage-browser.md): who may browse and change the files of S3
  and Cloud Storage buckets, and how to set it up.
- [Contacts](contacts.md): people you know who can't sign in. How to give access, add them, search for
  their social profiles, and remove someone completely.
- [Media assets](media/index.md): how to show audio, video and images whose files are in a bucket,
  on a NAS or in a folder. With pages for [storage locations](media/storage-locations.md),
  [workflows](media/workflows.md), [permissions](media/permissions.md) and
  [troubleshooting](media/troubleshooting.md).

The sections after those are the READMEs of the repo, one for each plugin and
package. They are added when the docs are published, so they aren't there when
you run Backstage locally.

## Changing these docs

The guides are in `docs/`, and each README is next to its code. Change them in a
pull request; merging it publishes them.
