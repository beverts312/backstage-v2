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

## Audit events

Who changed what is in the log of the Backstage container. Docker deletes that log with the
container, so `deploy-local.sh` first saves the audit events in it to `deploy/logs/audit-<time>.jsonl`.
Git ignores that folder. The files have personal data in them, and nothing removes old ones.
If you recreate the container in another way, such as with `docker compose down`, they are lost.

## If an AI agent did something wrong

An agent has the access of the user who approved it; see [AI agents](ai-agents.md). Run these
from the root of the checkout. To stop it at once, start with steps 1 and 2.

**1. Turn signing in off**, so that it can't be approved again. In
`deploy/local/app-config.local.yaml`:

```yaml
auth:
  clientIdMetadataDocuments:
    enabled: false
```

**2. End the access that it has.** Step 1 alone doesn't: an access token works for up to an hour,
and can't be revoked. This makes **all** tokens of users invalid, so everyone has to reload
Backstage in their browser. They stay signed in with Google.

```sh
compose() { docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env "$@"; }
compose stop backstage
compose exec -T postgres psql -U backstage -d backstage_plugin_auth -c 'DELETE FROM signing_keys'
./deploy/deploy-local.sh --recreate
```

Backstage has to be stopped for it, as it keeps the keys in memory. The last command also saves
the audit events and applies step 1.

**3. Find out what it did.** This lists the tools that agents used, for whom, and how it went:

```sh
{ cat deploy/logs/audit-*.jsonl; docker logs deploy-backstage-1 2>&1 | grep '"isAuditEvent":true'; } |
  jq -r 'select(.eventId == "tool-execution" and .status != "initiated")
    | [.timestamp, .actor.actorId, .actor.userAgent, .meta.toolName, .status] | @tsv'
```

For what a call changed, look for the event of the plugin at the same time and of the same user,
such as `state-change` of `smart-home`. [AI agents](ai-agents.md#what-the-audit-log-shows) has what is and isn't in there.

This lists the clients that asked for access, and who answered:

```sh
compose exec -T postgres psql -U backstage -d backstage_plugin_auth -c \
  'SELECT client_id, user_entity_ref, status, expires_at FROM oauth_authorization_sessions ORDER BY expires_at DESC'
```

`expires_at` is an hour after it asked.

**4. Undo it**, by hand. Nothing does that for you.

**5. Turn signing in on again**, by removing what step 1 added. If one action was the problem,
[switch it off](ai-agents.md#switching-an-action-off) first. Apply it with
`./deploy/deploy-local.sh --recreate`.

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

| Settings                                   | What they do                                                                                                              |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `techdocs`                                 | Read documentation from Google Cloud Storage; see [TechDocs](techdocs.md#setting-up-google-cloud)                         |
| `gcs`, `catalog.providers.gcs`             | Add entities from a bucket; see [Entities from a bucket](bucket-catalog.md#turning-it-on)                                 |
| `storage`                                  | Browse buckets; see [Storage browser](storage-browser.md#turning-it-on)                                                   |
| `backend.auth.externalAccess`, `temporal`  | Connect to the Temporal stack on the same machine; see [Temporal](../temporal/README.md#entity-refs)                      |
| `media`                                    | [Storage locations](media/storage-locations.md) of media assets                                                           |
| `maps`                                     | Show buildings and people on [Google Maps](../plugins/maps/README.md)                                                     |
| `hue`, `govee`, `nest`, `ring`, `ubiquiti` | Connect to devices; see the READMEs of those plugins                                                                      |
| `smartHome`                                | Who may see and control smart home devices; see [smart-home-backend](../plugins/smart-home-backend/README.md#permissions) |

## Media

`MEDIA_FOLDER` in `deploy/.env` gives Backstage a folder of the machine, as `/media`, for
the files of media assets. Buckets don't need it. [Storage locations](media/storage-locations.md) has the rest.

## Secrets

Secrets are in `deploy/.env` and `deploy/local/`. Git ignores both. The variables are
explained in [.env.example](../deploy/.env.example).
