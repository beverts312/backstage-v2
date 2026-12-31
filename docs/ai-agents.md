# AI agents

An AI agent, such as Claude Code, can use Backstage through its MCP server, at
`/api/mcp-actions/v1`. It signs in as a user, who approves it in the browser. On production,
only clients of `claude.ai` that run on the user's own computer can do that. It is off in
development.

If an agent did something wrong, follow the [steps in Deployment](deployment.md#if-an-ai-agent-did-something-wrong).

## What an agent can do

It gets the actions of the plugins in `backend.actions.pluginSources`, with the permissions of the
user. An access token works for an hour, and then the user has to approve the client again.

**The token isn't limited to those actions.** It is a normal token of that user, so a client that
wants to can call every API of Backstage with it. Approve only clients that you trust as much as
yourself.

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
| What did it change?            | In the event of the plugin: `state-change` of Hue, Govee, Kasa and Nest has the user, the device and the change                                                   |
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
