# TechDocs

The documentation of a project is Markdown in its own repo. GitHub Actions turns it
into a site and uploads that to a private Google Cloud Storage bucket. Backstage
only reads the bucket.

```text
push to main ──> GitHub Actions ──> gs://ee-main-f6604-techdocs ──> Backstage
                 builds the site     default/component/<name>/       shows it
```

Everyone who can sign in to Backstage can read all published docs, also those of
private repos. Don't publish anything that they shouldn't see.

## Adding a project

1. In the project, add an `mkdocs.yml` next to its `catalog-info.yaml`:

   ```yaml
   site_name: My project
   plugins:
     - techdocs-core
   nav:
     - Home: index.md
   ```

2. Write `docs/index.md`.

3. In `catalog-info.yaml`, add an annotation to the entity that gets the docs:

   ```yaml
   metadata:
     annotations:
       backstage.io/techdocs-ref: dir:.
   ```

4. Add `.github/workflows/techdocs.yml`. The entity is
   `<namespace>/<kind>/<name>`:

   ```yaml
   name: TechDocs
   on:
     pull_request:
       paths: [docs/**, mkdocs.yml]
     push:
       branches: [main]
       paths: [docs/**, mkdocs.yml]
     workflow_dispatch:
   permissions:
     contents: read
     id-token: write
   jobs:
     docs:
       uses: beverts312/backstage-v2/.github/workflows/techdocs-publish.yml@main
       with:
         entity: default/component/my-project
   ```

5. Let the repo publish. In a checkout of backstage-v2, run:

   ```sh
   ./scripts/setup-techdocs-gcp.sh --add-repo beverts312/my-project
   ```

Pull requests only build the docs, to check them. Merging to `main` publishes them.

A repo that may publish can overwrite the docs of any project, so only add repos
that you trust.

## The docs of Backstage

These docs also have the READMEs of the repo.
[build-techdocs.mjs](../scripts/build-techdocs.mjs) gathers them in `.techdocs/`, and
turns links to code into links to GitHub. It fails on a link to a file that doesn't
exist. To check your changes, run:

```sh
yarn docs:build
```

To see the result at <http://localhost:8000>, with Docker running:

```sh
docker run --rm -it -p 8000:8000 -w /content -v "$PWD/.techdocs:/content:ro" \
  spotify/techdocs:v1.3.0 serve --dev-addr 0.0.0.0:8000
```

In a local Backstage, docs are built from GitHub when you open them, without the
READMEs.

## Setting up Google Cloud

This is done once, by [setup-techdocs-gcp.sh](../scripts/setup-techdocs-gcp.sh). It
creates:

- The bucket, which can't be made public.
- `techdocs-publisher`, the account that GitHub Actions writes with. There is no key:
  GitHub proves which repo a job runs for, and only the `main` branch of repos added
  with `--add-repo` gets access.
- `techdocs-reader`, which can only read. Production isn't in Google Cloud, so it
  needs a key for this account.

To let production read the docs:

1. Create the key with the command that the script prints. It goes in
   `deploy/local/techdocs-reader.json`.
2. Add this to `deploy/local/app-config.local.yaml`; see
   [Deployment](deployment.md#configuration):

   ```yaml
   techdocs:
     builder: external
     publisher:
       type: googleGcs
       googleGcs:
         bucketName: ee-main-f6604-techdocs
         projectId: ee-main-f6604
         # Only for TechDocs. GOOGLE_APPLICATION_CREDENTIALS would also apply to
         # other plugins that use Google Cloud.
         credentials:
           $file: ./techdocs-reader.json
   ```

3. Restart it with `./deploy/deploy-local.sh --recreate`.

To replace the key, create a new one in the same place, run
`./deploy/deploy-local.sh --recreate`, and then delete the old one in Google Cloud.

## Troubleshooting

- **No Docs tab:** the entity needs the `backstage.io/techdocs-ref` annotation.
  Changes to a repo's `catalog-info.yaml` can take a few hours to show up.
- **"Documentation not found":** check the project's TechDocs workflow, and that its
  `entity` is the namespace, kind and name of the entity.
- **The workflow can't sign in to Google Cloud:** the repo wasn't added with
  `--add-repo`, or the job didn't run on `main`.
- **Backstage doesn't start, or logs `Could not retrieve metadata about the GCS
bucket`:** check that `deploy/local/techdocs-reader.json` is there and that the key
  wasn't deleted.
