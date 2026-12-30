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
That fails if the new version has already changed the database in a way that the previous one
can't use. Then deploy a fix.

The script needs 10 GB of free space in Docker, and stops before the build if there is less, as
a full disk also stops the databases. After a deploy, it keeps the three newest images and the
previous one, and removes older ones that it built. To free more space, remove the build cache with
`docker builder prune`.

After changing only `deploy/.env` or a file in `deploy/local`, skip the build:

```sh
./deploy/deploy-local.sh --recreate
```

`app-config.yaml` and `app-config.production.yaml` are part of the image, so changes to them
need a build.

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
3. `deploy/local/app-config.local.yaml`, with what needs the keys of this machine or is only
   for it

The last one isn't in git. It is loaded by this line in `deploy/.env`:

```sh
BACKSTAGE_EXTRA_ARGS=--config local/app-config.local.yaml
```

A path in it, such as that of a key, starts at `deploy/local`. **A list there replaces the same
list in the other files.** Without a key that it names, Backstage doesn't start.

All of this is optional:

| Settings                                   | What they do                                                                                         |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `techdocs`                                 | Read documentation from Google Cloud Storage; see [TechDocs](techdocs.md#setting-up-google-cloud)    |
| `gcs`, `catalog.providers.gcs`             | Add entities from a bucket; see [Entities from a bucket](bucket-catalog.md#turning-it-on)            |
| `storage`                                  | Browse buckets; see [Storage browser](storage-browser.md#turning-it-on)                              |
| `backend.auth.externalAccess`, `temporal`  | Connect to the Temporal stack on the same machine; see [Temporal](../temporal/README.md#entity-refs) |
| `media`                                    | [Storage locations](media/storage-locations.md) of media assets                                      |
| `hue`, `govee`, `nest`, `ring`, `ubiquiti` | Connect to devices; see the READMEs of those plugins                                                 |

## Media

`MEDIA_FOLDER` in `deploy/.env` gives Backstage a folder of the machine, as `/media`, for
the files of media assets. Buckets don't need it. [Storage locations](media/storage-locations.md) has the rest.

## Secrets

Secrets are in `deploy/.env` and `deploy/local/`. Git ignores both. The variables are
explained in [.env.example](../deploy/.env.example).
