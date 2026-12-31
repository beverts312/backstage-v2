# AI agents

An AI agent, such as Claude Code, can use Backstage through its MCP server, at
`/api/mcp-actions/v1`. It signs in as a user, who approves it in the browser. On production,
only clients of `claude.ai` that run on the user's own computer can do that. It is off in
development.

If an agent did something wrong, follow the [steps in Deployment](deployment.md#if-an-ai-agent-did-something-wrong).

## Connect a client

In [Claude Code](https://code.claude.com/docs/en/mcp), with the public address of Backstage:

1. Add the server. `--scope user` makes it available in all your projects:

   ```sh
   claude mcp add --transport http --scope user backstage https://<backstage>/api/mcp-actions/v1
   ```

2. Run `/mcp` in Claude Code, choose **backstage**, and then **Authenticate**.
3. Sign in to Backstage in the browser that opens, and approve the client.
4. Ask "who am I in Backstage?" to check it.

After an hour, do steps 2 and 3 again. If new tools are missing after a deploy, reconnect in `/mcp`.

Claude on the web can't connect, as it doesn't run on your computer. Neither can clients
other than Claude's, until `auth.clientIdMetadataDocuments` in `app-config.production.yaml` allows them.

## What an agent can do

It gets the actions of the plugins in `backend.actions.pluginSources`, with the permissions of the
user. An access token works for an hour, and then the user has to approve the client again.

Every tool is listed for everyone, except `scaffolder.dry-run-template`. Those that a user may not use
fail when they are called.

**The token isn't limited to those actions.** It is a normal token of that user, so a client that
wants to can call every API of Backstage with it. Approve only clients that you trust as much as
yourself.

### Tools

A tool has the name of its action, with a dot instead of the colon.

| Tool                                                                                                   | Does                                                           | Who can use it                                                                 |
| ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `auth.who-am-i`                                                                                        | Says who is signed in                                          | Everyone                                                                       |
| `catalog.query-catalog-entities`, `get-catalog-entity`                                                 | Finds and reads entities                                       | Everyone, for what they may see                                                |
| `catalog.get-catalog-model-description`                                                                | Describes the kinds of entities                                | Everyone                                                                       |
| `catalog.refresh-catalog-entity`                                                                       | Reads an entity from its source again                          | Everyone, for what they may see. For contacts, only admins                     |
| `catalog.register-entity`, `validate-entity`                                                           | Adds entities by URL, or checks some                           | Those with access to contacts who are also in `media.admins`                   |
| `catalog.unregister-entity` ⚠️                                                                         | Removes a registered location, with all its entities           | Everyone, for any location, also one with contacts or media assets             |
| `scaffolder.execute-template` ⚠️                                                                       | Runs a software template                                       | Everyone                                                                       |
| `scaffolder.dry-run-template`                                                                          | Tries a template                                               | Those with access to contacts who are also in `media.admins`                   |
| `scaffolder.list-scaffolder-actions`, `-tasks`, `get-scaffolder-task-logs`                             | Shows what templates can do, and what they did                 | Everyone                                                                       |
| `hue.get-state`, and the same of `govee`, `kasa`, `nest`                                               | Reads the state of up to 50 devices                            | Everyone                                                                       |
| `hue.set-state`, `govee.set-state`                                                                     | Changes up to 50 lights                                        | `hue.admins`, `govee.admins`                                                   |
| `kasa.set-state` ⚠️, `nest.set-state` ⚠️                                                               | Changes up to 50 plugs and switches, or thermostats            | `kasa.admins`, `nest.admins`                                                   |
| `smart-home.get-state`                                                                                 | Reads the state of up to 50 devices of any vendor              | Everyone. What sensors and cameras do is left out for those who may not see it |
| `smart-home.set-state` ⚠️                                                                              | Changes up to 50 lights, switches or thermostats of any vendor | `smartHome.admins`, and the `controllers` in `smartHome.access`                |
| `temporal.list-namespaces`, `list-workflow-runs`, `get-workflow-run`, `list-schedules`, `get-schedule` | Shows how runs and schedules went                              | `temporal.readers`, `temporal.admins`                                          |
| `temporal.get-workflow-run-payloads`                                                                   | Reads the input and result of a run, which can have secrets    | `temporal.admins`                                                              |
| `media.list-asset-workflows`                                                                           | Shows the workflows of an asset, and how the last run went     | Editors of the asset. For others, it is empty                                  |
| `media.run-asset-workflow`                                                                             | Runs a workflow on up to 50 assets                             | Editors of the asset, unless `allow` of the workflow says otherwise            |

- **⚠️ is marked as destructive**, so that clients ask first. Whether they do is up to them.
- The [permission policy](../plugins/permission-backend-module-app-policy/README.md) decides who may do
  what. Lists such as `hue.admins` are in the config.
- The backends have the inputs and limits:
  [hue](../plugins/hue-backend/README.md#templates-and-ai-agents),
  [govee](../plugins/govee-backend/README.md#templates-and-ai-agents),
  [kasa](../plugins/kasa-backend/README.md#templates-and-ai-agents),
  [nest](../plugins/nest-backend/README.md#templates-and-ai-agents),
  [smart-home](../plugins/smart-home-backend/README.md#templates-and-ai-agents),
  [temporal](../plugins/temporal-backend/README.md#templates-and-ai-agents) and
  [media](../plugins/media-backend/README.md#templates-and-ai-agents).
- Agents can't trigger schedules or start other Temporal workflows. A template can start those that
  `temporal.scaffolder.allow` has, and an agent can run that template.

`mcpActions.instructions` in `app-config.yaml` tells every client how the tools fit together, such as
to find devices in the catalog first. Update the table when an action is added.

## Switching an action off

`backend.actions.filter` takes actions away. An ID is the plugin and the action, with a colon, and
can have wildcards. In `deploy/local/app-config.local.yaml`:

```yaml
backend:
  actions:
    filter:
      exclude:
        - id: 'hue:set-state'
        - id: 'scaffolder:*'
```

Apply it with `./deploy/deploy-local.sh --recreate`. The action is then neither listed nor usable,
also not by calling the plugin directly. Three things to know:

- **Software templates lose it too**, as they use the same actions.
- **The API that is behind an action stays.** Without `hue:set-state`, someone who may control lights
  still can in the UI, and so can a client that calls that API with their token. To
  prevent that, take the permission away from the user.
- `mcpActions.servers` is no off switch, as the server at `/v1` still offers everything.

## What the audit log shows

Decided on 2026-12-30, for [#496](https://github.com/beverts312/backstage-v2/issues/496), from the
code of the installed versions and the log of the first agent on production.

| Question                       | Answer                                                                                                                                                            |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Which tool was used, and when? | Yes: `tool-execution` of `mcp-actions`, once when it starts and once when it `succeeded` or `failed`                                                              |
| For which user?                | Yes: `actor.actorId` in that event                                                                                                                                |
| By which client?               | Only what it says itself, in `actor.userAgent`, such as `claude-code/2.1.358 (cli)`. The token doesn't say who it is for                                          |
| What did it change?            | In the event of the plugin: `state-change` of Hue, Govee, Kasa, Nest and the smart home plugin has the user, the device and the change                            |
| Was it denied?                 | Yes: both events are `failed`, with the error                                                                                                                     |
| What did it read?              | Only the tool, not what it asked for or got. Inputs and results of Temporal runs are an exception: `workflow-payload-read` of `temporal` has the user and the run |
| Which clients were approved?   | Not in the log, but in the table `oauth_authorization_sessions` of the auth plugin                                                                                |

The two events of one call have no ID in common. **Match them by user, tool and time**: the event of the
plugin is between the start and the end of that of the MCP server. In the event of a device plugin, the
user is in `meta.user`, as its `actor` is the plugin itself. One without a `tool-execution` around
it is from a software template or the UI.

### Decision

- **Nothing is added to the events.** User, tool and time are enough to match them with so few
  users. An ID would need a change in Backstage itself.
- **Deploys save the audit events**, as they were deleted with the container until now. See
  [Audit events](deployment.md#audit-events).
- **Access is ended by deleting the signing keys**, for everyone at once. `/v1/revoke` only takes refresh
  tokens, which are off, and turning signing in off leaves tokens working until they expire.
  Backstage can't end the access of one client.
- **Refresh tokens stay off**, so that access ends by itself within an hour.

`packages/backend/src/mcpSignIn.test.ts` checks the off switch and how access ends, so a new version
of Backstage that changes them is noticed.
