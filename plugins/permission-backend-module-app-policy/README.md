# permission-backend-module-app-policy

The app's permission policy, installed in the permission backend in place of
the allow-all policy.

Each plugin with rules has a handler in `AppPermissionPolicy`, chosen by the
first part of the permission name. Permissions of any other plugin are
allowed.

## Admins

Members of the groups listed under `<plugin>.admins` bypass that plugin's
rules:

```yaml
pages:
  admins:
    - group:default/admins
glossary:
  admins:
    - group:default/glossary-editors
calendar:
  admins:
    - group:default/people-ops
people:
  admins:
    - group:default/admins
devTools:
  admins:
    - group:default/admins
media:
  admins:
    - group:default/admins
places:
  admins:
    - group:default/home
ring:
  admins:
    - group:default/home
security:
  admins:
    - group:default/security
smartHome:
  admins:
    - group:default/home
temporal:
  admins:
    - group:default/platform
ubiquiti:
  admins:
    - group:default/home
```

Those of the storage plugin are in `global.storage.admin` instead:

```yaml
global:
  storage:
    admin:
      - group:default/admins
```

## Rules

- `pages.*`: everyone is allowed until the Pages rules exist (#6).
- `glossary.*`:

  | permission                                                                      | admin | signed-in user       | no user |
  | ------------------------------------------------------------------------------- | ----- | -------------------- | ------- |
  | `glossary.term.read`                                                            | allow | allow                | allow   |
  | `glossary.term.create`                                                          | allow | deny                 | deny    |
  | `glossary.term.update`, `glossary.term.delete`, `glossary.changeRequest.review` | allow | if they own the term | deny    |
  | `glossary.changeRequest.create`                                                 | allow | allow                | deny    |

  Approving or rejecting a request for a new term needs `glossary.term.create`.

- `calendar.*`:

  | permission                                                                | admin | signed-in user | no user |
  | ------------------------------------------------------------------------- | ----- | -------------- | ------- |
  | `calendar.event.read`                                                     | allow | allow          | deny    |
  | `calendar.event.create`, `calendar.event.update`, `calendar.event.delete` | allow | deny           | deny    |

  With no `calendar.admins`, nobody can create, change or delete events.

- `catalog.*`, `people.*`, `media.*` and `scaffolder.*`, which hide people and
  restricted media assets and collections. Everything else in the catalog and the scaffolder is
  allowed.

  People here are the entities in the namespace `people`, who can't sign in. Admins and readers are the
  users and groups listed under `people.admins` and `people.readers`. With
  neither setting, nobody sees them. The same goes for the
  namespace `contacts`, which they were in before:

  | on one of them                                    | admin | reader | anyone else |
  | ------------------------------------------------- | ----- | ------ | ----------- |
  | `catalog.entity.read`                             | allow | allow  | deny        |
  | `catalog.entity.refresh`, `catalog.entity.delete` | allow | deny   | deny        |
  | `people.*`                                        | allow | deny   | deny        |

  A `MediaAsset` says itself who may do what, in
  [`spec.access`](../media-common/README.md#access). `media.admins` may do anything
  with any asset:

  | on a media asset                                     | admin or owner of the asset, or in `media.admins` | editor | reader | anyone else                      |
  | ---------------------------------------------------- | ------------------------------------------------- | ------ | ------ | -------------------------------- |
  | `catalog.entity.read`, `catalog.entity.refresh`      | allow                                             | allow  | allow  | only if the asset has no readers |
  | `media.asset.update`                                 | allow                                             | allow  | deny   | deny                             |
  | `media.asset.access.update`, `catalog.entity.delete` | allow                                             | deny   | deny   | deny                             |

  The `catalog.*` rows are the same for a `MediaCollection`. A collection gives no access to its assets.
  `media.collection.create` is for `global.storage.admin` and `media.admins`.

  `media.asset.import`, to make assets of files in buckets, is for `global.storage.admin` and
  `media.admins`. It also takes `storage.object.read`, so in effect it is only for the former.

  The two are separate: access to all people gives none to media, and the other way
  around.

  **To import or validate entities, or to dry-run templates, takes both** access to
  people, as an admin or reader, and `media.admins`. These are
  `catalog.location.create`, `catalog.location.analyze`, `catalog.entity.validate`
  and `scaffolder.template.dry-run`. Each of those makes the backend read a URL that
  the caller chooses. It has access to the catalog repo, so it would read the file of
  a person or asset for them.

  **To unregister a location takes both too**, with `catalog.location.delete`. It removes all
  entities that came from the location, also people and assets that the user can't see or
  delete one by one. `catalog.location.read` is for everyone.

  New permissions of the catalog need both too, until
  they are added to `catalogPolicy`. So do `catalog.entities.unprocessed.read` and
  `catalog.entities.unprocessed.delete`, for the Unprocessed Entities tab of DevTools: it
  shows entities as they are in their files, hidden ones too.

  What this doesn't do:

  - Tokens of services skip this policy, so those with `catalog.entity.read` can
    read people and restricted assets.
  - It hides entities, not fields or refs. An entity that everyone can see, but names
    a hidden one, such as a component with a person as its owner, shows its name. The
    catalog modules for [people](../catalog-backend-module-contacts/README.md#privacy)
    and [media](../catalog-backend-module-media/README.md#relations) never put a
    relation to a hidden entity on another one.
  - A template that fetches a URL from its input can be used by anyone to read a
    person's or asset's file. Don't add one.

  The catalog needs
  [catalog-backend-module-media](../catalog-backend-module-media/README.md), which has
  the rule for assets. Without it, every request to the catalog fails.

- `devtools.*`: everything is only for the users and groups listed under
  `devTools.admins`, as DevTools shows the backend's config. Without them, nobody can use
  it. Its Unprocessed Entities tab also needs the access to the catalog above.

  `devtools.scheduler.*` only hides the Scheduled Tasks tab and its buttons. Backstage's
  routes for them, `/api/<plugin>/.backstage/scheduler/v1/tasks`, don't check permissions,
  so any signed-in user can list, trigger and cancel tasks there.

- `places.placement.write`, to say in which place something is, and `places.layout.write`,
  to change where places and things are and how big they are: only for the users and groups
  listed under `places.admins`. Without them, nobody can. Who sees places is up to
  `catalog.entity.read`.

- `ring.recording.export` and `ring.account.manage`: only for the users and groups listed under
  `ring.admins`. Without them, nobody can. To export also takes `smart-home.camera.read` and
  `storage.object.write`. Who may see events, snapshots and live video is up to `smart-home.camera.*`.

- `security.*`:

  | permission                                             | admin | reader                 | other signed-in user   | no user |
  | ------------------------------------------------------ | ----- | ---------------------- | ---------------------- | ------- |
  | `security.policy.read`                                 | allow | allow                  | allow                  | deny    |
  | `security.finding.read`                                | allow | allow                  | if they own the entity | deny    |
  | `security.exemption.request`                           | allow | if they own the entity | if they own the entity | deny    |
  | `security.exemption.approve`, `security.policy.manage` | allow | deny                   | deny                   | deny    |
  | `security.report.create`                               | deny  | deny                   | deny                   | deny    |

  Readers are the users and groups listed under `security.readers`. Reports only
  come from access tokens, which Backstage checks without asking this policy;
  see [security-backend](../security-backend/README.md#permissions).

- `smart-home.*`, for the devices of every vendor: `camera.viewers` see the snapshots of Ring's
  cameras, and also those of UniFi Protect. Each role is a list of users and groups
  in `smartHome.access`:

  | permission                                                                               | admin | also allowed                                         | anyone else |
  | ---------------------------------------------------------------------------------------- | ----- | ---------------------------------------------------- | ----------- |
  | `smart-home.light.read`, `smart-home.switch.read`, `smart-home.thermostat.read`          | allow | any signed-in user                                   | deny        |
  | `smart-home.light.control`, `smart-home.switch.control`, `smart-home.thermostat.control` | allow | `light`, `switch` or `thermostat`, in `.controllers` | deny        |
  | `smart-home.sensor.read`                                                                 | allow | `sensor.readers`                                     | deny        |
  | `smart-home.camera.read`                                                                 | allow | `camera.readers`                                     | deny        |
  | `smart-home.camera.view`                                                                 | allow | `camera.viewers`                                     | deny        |
  | any other                                                                                | deny  |                                                      | deny        |

  No role includes another: `camera.readers` see events but no video, and
  `camera.viewers` the other way around. Without any of these settings, nobody can control
  anything, or see sensors and cameras: motion shows whether someone is home. Live updates of
  those only go to the same users and groups.

- `storage.*`:

  | permission                                                             | in `global.storage.admin` | anyone else |
  | ---------------------------------------------------------------------- | ------------------------- | ----------- |
  | `storage.object.read`, `storage.object.write`, `storage.object.delete` | allow                     | deny        |

  Without that setting, everything is denied, even to signed-in users. It is for every
  bucket in the catalog, so it goes around the rules for people and media assets whose
  files are in one.

- `temporal.*`:

  | permission                                                                    | admin | reader | anyone else |
  | ----------------------------------------------------------------------------- | ----- | ------ | ----------- |
  | `temporal.namespace.read`, `temporal.workflow.read`, `temporal.schedule.read` | allow | allow  | deny        |
  | `temporal.workflow.payload.read`, `temporal.schedule.control`                 | allow | deny   | deny        |

  Readers are the users and groups listed under `temporal.readers`. With
  neither setting, everything is denied, even to signed-in users. This doesn't
  affect templates, which `temporal.scaffolder.allow` limits.

- `ubiquiti.*`:

  | permission                                            | admin | reader | anyone else |
  | ----------------------------------------------------- | ----- | ------ | ----------- |
  | `ubiquiti.device.read`, `ubiquiti.client.read`        | allow | allow  | deny        |
  | `ubiquiti.client.import`, `ubiquiti.entity.associate` | allow | deny   | deny        |
  | `ubiquiti.client.import-direct`                       | allow | deny   | deny        |

  Readers are the users and groups listed under `ubiquiti.readers`. With
  neither setting, everything is denied, even to signed-in users: the list of
  clients shows who is home and what they own.
