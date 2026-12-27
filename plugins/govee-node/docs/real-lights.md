# Checking real Govee lights

The plugins were built against a fake Govee. These checks are for
[#230](https://github.com/beverts312/backstage-v2/issues/230): they show whether
real lights work, and whether local control
([#227](https://github.com/beverts312/backstage-v2/issues/227)) is possible from
Docker on a Mac. They take about 20 minutes, on the Mac that runs production.

[`check-real-lights.mjs`](../scripts/check-real-lights.mjs) does most of it. It
writes a report to a file, and shows names and addresses only on the screen. **The
reports have no API key, device IDs, names or addresses**, so they can be shared.
It changes nothing unless you give `--change`, which dims one light and puts it
back. Let that finish: stopping it leaves the light dimmed.

## Before you start

1. Connect your account as in
   [With Docker](../README.md#with-docker), and restart Backstage.
2. In the Govee Home app, open the settings of each light and turn on **LAN
   Control**, if it is there. Note which lights don't have it.
3. Go to the root of your checkout of this repository, and make a folder for the
   reports that git ignores:

   ```sh
   mkdir -p deploy/local/govee
   ```

## 1. The cloud, from the production container

This uses the key that the container already has:

```sh
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env \
  exec -T backstage node --input-type=module - cloud \
  < plugins/govee-node/scripts/check-real-lights.mjs > deploy/local/govee/cloud.json
```

It lists your lights. If one is missing, note its model.

Then choose a light that is on, and see how long Govee takes to know a change:

```sh
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env \
  exec -T backstage node --input-type=module - cloud --change 'TV backlight' \
  < plugins/govee-node/scripts/check-real-lights.mjs > deploy/local/govee/cloud-change.json
```

And how long it takes to notice what you do elsewhere. When it says so, change the
brightness in the Govee Home app. After that shows up, unplug the light:

```sh
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env \
  exec -T backstage node --input-type=module - cloud --watch 'TV backlight' \
  < plugins/govee-node/scripts/check-real-lights.mjs > deploy/local/govee/cloud-watch.json
```

## 2. Local control, from the Mac itself

This shows whether the lights answer at all, and their addresses. It needs Node.js
22 or later. macOS may ask whether the terminal may find devices on your network:
allow it.

```sh
node plugins/govee-node/scripts/check-real-lights.mjs local > deploy/local/govee/mac.json
```

If no light answers, look up the address of one in your router and add it after
`local`. If it still doesn't answer, skip step 3.

## 3. Local control, from Docker

The same from a container, with the addresses that step 2 showed. This container
is separate from production, and gets no key:

```sh
docker run --rm -i -p 4002:4002/udp node:24-trixie-slim \
  node --input-type=module - local 192.0.2.10 192.0.2.11 --change 192.0.2.10 \
  < plugins/govee-node/scripts/check-real-lights.mjs > deploy/local/govee/docker.json
```

`--change` needs a light that is on.

## 4. In Backstage

| Try                                                      | Expected                                   |
| -------------------------------------------------------- | ------------------------------------------ |
| Open `/govee`                                            | All your lights, with the right state      |
| Turn a light on and off, dim it, set a color and a white | The light does it within a few seconds     |
| Rename a light in the Govee Home app                     | The entity has the new name within an hour |
| Run a template that sets two lights                      | Both change                                |
| Open `/govee` as someone who is not in `govee.admins`    | The controls are disabled                  |

## What the reports decide

| In the report                                               | Then                                                                                          |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `docker.json` has lights that answer 9 or 10 of 10          | Local control can work from production                                                        |
| `senderIsLight` is false there                              | Docker hides which light answered, so lights have to be asked one at a time                   |
| Nothing answers in `docker.json`, but it does in `mac.json` | Local control doesn't work from Docker on a Mac, and is dropped unless it runs outside Docker |
| `sendsEvents` is true for a light in `cloud.json`           | Govee can tell about something on it, which may save requests                                 |
| `limits`                                                    | Govee's real request limits, if it sends them                                                 |

The outcome goes here as a decision record, in place of these steps.
