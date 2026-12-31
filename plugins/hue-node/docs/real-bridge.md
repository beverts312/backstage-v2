# Decision record: connecting to a real bridge

- **Date:** 2026-12-27
- **Issue:** [#174](https://github.com/beverts312/backstage-v2/issues/174)
- **Setup:** the production deployment, in Docker on a Mac at home, with one
  Philips Hue bridge on the same network

Since then, Hue has moved to the [smart home plugin](../../smart-home/README.md), so `hue.admins` and the
actions `hue:…` below are now `smartHome.admins` and `smart-home:…`. The connection to the bridge is the
same.

The plugins were built against a fake bridge. This is what was decided about
real ones, and what was checked with one.

## Decisions

### Reach the bridge directly, at an address from the config

The container can reach the bridge over the home network, with no special Docker
network settings. Discovery (mDNS) is not used, as it does not cross Docker's
network.

So the address in `hue.bridges` has to stay right. Give the bridge a reserved
address in the router. If its address changes, the bridge shows as offline until
the config is updated.

### Trust one certificate, and check the bridge ID in it

The bridge's own certificate is saved once, by hand, and is the only one that is
trusted. The bridge ID in it has to match the config too. This does not depend on
who issued the certificate, which can differ between bridges, so it was not
looked into whether this one can be verified with Signify's root CA.

Verification can't be turned off. If a bridge gets a new certificate, it is
offline until the config has it.

### Offer actions through the actions registry

`hue:get-state` and `hue:set-state` are registered once, for both software
templates and MCP clients:

- They run as the user, with the permission checks and audit events of the API.
- A dry run of a template skips `hue:set-state`.
- A template only shows the HTTP status of an action that failed. The reason is
  in the backend log. MCP clients do get the reason.

## Checked with the real bridge

| What                                             | Result                                                     |
| ------------------------------------------------ | ---------------------------------------------------------- |
| Connecting from the container, with verification | Works                                                      |
| A light is changed in the Hue app                | An open page follows                                       |
| A light is renamed in the Hue app                | The entity's title follows, without a restart              |
| The bridge is without power for a minute         | Shows as offline and recovers by itself; the entities stay |
| A user outside `hue.admins`                      | Sees the lights, and can't change them                     |
| A template sets a light                          | Works                                                      |

These were checked by hand.

## Not checked

- **Long idle periods.** The connection for events uses TCP keep-alive, so that
  one that is lost gets noticed.
- **AI agents.** They were only tried with the fake bridge, as they can't sign in
  as a user on production yet. That is
  [#217](https://github.com/beverts312/backstage-v2/issues/217).
