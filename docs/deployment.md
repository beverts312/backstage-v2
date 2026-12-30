# Deployment

Production is a Docker Compose stack on a Mac at home: Backstage, Postgres, and an
ngrok tunnel that makes it reachable without opening ports. The stack is
[docker-compose.prod.yml](../deploy/docker-compose.prod.yml). To set up a new
machine, follow the
[guide in the catalog repo](https://github.com/beverts312/catalog/blob/main/docs/backstage-v2-deploy.md).

## Updating

[deploy-local.sh](../deploy/deploy-local.sh) builds the checkout as it is,
including uncommitted changes, and restarts the stack with it. Get the code you want
first:

```sh
git switch main
git pull
./deploy/deploy-local.sh
```

If the new version doesn't become ready, the script goes back to the previous image.

After changing only `deploy/.env` or a file in `deploy/local`, skip the build:

```sh
./deploy/deploy-local.sh --recreate
```

The root `app-config*.yaml` files are part of the image, so changes to them need a
build.

## Backups

Most of what Backstage shows comes from git and other systems, and is read again. What is
only in Postgres are things that are made in Backstage, such as the
[layouts of places](../plugins/places-backend/README.md#layouts), pages and the glossary.

[backup.sh](../deploy/backup.sh) saves all databases of the stack to one file, while it runs:

```sh
./deploy/backup.sh ~/backups
```

It prints the name of the file. Copy it to another machine, or it is lost with this one. It
has everything in it, including sessions and personal data, so keep it private. It doesn't
have `deploy/.env`, `deploy/local` or the media files, which need a backup of their own.

### Restoring

This **replaces all databases** with those in the file, so make a new backup first. Backstage
is stopped while it runs:

```sh
./deploy/restore.sh ~/backups/backstage-20261231-080000.sql.gz
```

It works on a new machine too, once the stack has run there. Use the same version of
Backstage as at the time of the backup, or a newer one.

If only the layout of a building is wrong, use its
[history](../plugins/places/README.md#history-and-files) instead.

## Configuration

Later files win over earlier ones:

1. `app-config.yaml`
2. `app-config.production.yaml`
3. The files in `BACKSTAGE_EXTRA_ARGS`, in `deploy/.env`

These are optional, and go in `BACKSTAGE_EXTRA_ARGS`:

| File                          | What it does                                                                                      |
| ----------------------------- | ------------------------------------------------------------------------------------------------- |
| `app-config.techdocs.yaml`    | Reads documentation from Google Cloud Storage; see [TechDocs](techdocs.md)                        |
| `app-config.gcs-catalog.yaml` | Adds entities from a Google Cloud Storage bucket; see [Entities from a bucket](bucket-catalog.md) |
| `app-config.temporal.yaml`    | Connects to the Temporal stack on the same machine                                                |
| `local/app-config.local.yaml` | Settings of this machine only, such as a Hue bridge or [media stores](media/storage-locations.md) |

## Media

`MEDIA_FOLDER` in `deploy/.env` gives Backstage a folder of the machine, as `/media`, for
the files of media assets. Buckets don't need it. [Storage locations](media/storage-locations.md) has the rest.

## Secrets

Secrets are in `deploy/.env` and `deploy/local/`. Git ignores both. The variables are
explained in [.env.example](../deploy/.env.example).
