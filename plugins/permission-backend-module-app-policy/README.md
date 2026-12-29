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
hue:
  admins:
    - group:default/home
govee:
  admins:
    - group:default/home
nest:
  admins:
    - group:default/home
security:
  admins:
    - group:default/security
sensors:
  admins:
    - group:default/home
temporal:
  admins:
    - group:default/platform
ubiquiti:
  admins:
    - group:default/home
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

- `hue.*`, `govee.*` and `nest.*`:

  | permission                                                       | admin | signed-in user | no user |
  | ---------------------------------------------------------------- | ----- | -------------- | ------- |
  | `hue.state.read`, `govee.state.read`, `nest.state.read`          | allow | allow          | deny    |
  | `hue.state.control`, `govee.state.control`, `nest.state.control` | allow | deny           | deny    |

  Each has its own admins. Without them, nobody can control those
  lights or thermostats. Their state can hint at whether someone is home, so think
  about who can sign in.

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

- `sensors.*`:

  | permission             | admin | reader | anyone else |
  | ---------------------- | ----- | ------ | ----------- |
  | `sensors.reading.read` | allow | allow  | deny        |

  Readers are the users and groups listed under `sensors.readers`. With neither
  setting, everything is denied, even to signed-in users: motion shows whether
  someone is home. Live updates only go to the same users and groups.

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
