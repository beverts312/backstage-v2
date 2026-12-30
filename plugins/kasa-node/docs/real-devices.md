# Decision record: real Kasa devices

- **Issue:** [#385](https://github.com/beverts312/backstage-v2/issues/385)
- **Status:** decided. All seven devices work in production.
- **Setup:** the production deployment, in Docker on a Mac at home

The plan for the Kasa plugins comes from the source of
[python-kasa](https://github.com/python-kasa/python-kasa), as TP-Link doesn't
document its local API. This is where what real devices do is written down, and
what is decided from it.

## Found so far

A scan from the Mac, outside Docker, found seven Kasa devices. **None of them
needs a login.**

| Model | Devices | What it is                |
| ----- | ------- | ------------------------- |
| HS200 | 2       | Wall switch               |
| HS210 | 2       | Switch for a shared light |
| HS220 | 1       | Dimmer                    |
| KP200 | 1       | Wall socket, two outlets  |
| KP400 | 1       | Outdoor plug, two outlets |

**A scan from the container isn't reliable.** It missed all seven, twice. The
KP200 answered the container when it was asked directly, but not right after a
scan. The likely reason is that Docker on a Mac can't handle that many attempts
to connect to addresses that nothing uses. That is not confirmed. The plugins
don't scan, as addresses come from UniFi.

## In production

The owner checked these on 2026-12-30, with the plugins deployed. They are what was
seen in Backstage, and not measured with the script below.

| Check                                                             | Result                                           |
| ----------------------------------------------------------------- | ------------------------------------------------ |
| All seven devices are online, so the container reaches them       | Yes                                              |
| An admin switches a plug or one outlet, and dims the HS220        | Works                                            |
| A press at the wall shows in an open page within about 10 seconds | Yes                                              |
| A device that is unplugged shows as offline, and not as off       | Yes                                              |
| Someone who isn't an admin can't switch anything                  | Yes                                              |
| A protected device can't be switched                              | Relies on the automated tests; optional to check |

## Decided

**One connection per device is kept open**, and opened again when the device drops
it. Everything is sent over it one by one.

**Devices are polled every 10 seconds**, which is soon enough for a press at the wall.
`kasa.pollInterval` changes that.

**Brightness and power are sent separately.** Setting the brightness isn't relied on to
turn a dimmer on.

**No power use for now.** In python-kasa's recorded responses, none of these
models measures it. It is a follow-up in
[#384](https://github.com/beverts312/backstage-v2/issues/384), for when there is
a device that does.

## Checking the devices

[`check-real-devices.mjs`](../scripts/check-real-devices.mjs) shows what each
device is, whether it needs a login, and what it measures.

First find the devices, from the Mac itself and not from the container. Give it
the range of your home network, and that of any other network with such devices:

```sh
node plugins/kasa-node/scripts/check-real-devices.mjs --scan 192.0.2.0/24 \
  > kasa-report.json
```

Then check from the production container that it reaches them, by their addresses:

```sh
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env \
  exec -T backstage node --input-type=module - 192.0.2.31 192.0.2.32 \
  < plugins/kasa-node/scripts/check-real-devices.mjs > kasa-report-container.json
```

Names and addresses are only shown on the screen. The report has no names,
addresses, IDs or location, so it can go in an issue.

These need the address of one device. Run them in the container too:

| Option                      | What it does                                                                                          |
| --------------------------- | ----------------------------------------------------------------------------------------------------- |
| `--hold 192.0.2.31`         | Tries several connections at once, then keeps one open for 10 minutes. `--minutes` changes that       |
| `--watch 192.0.2.31`        | Shows for 3 minutes what changes when you press it, rename it, or unplug it and plug it back in       |
| `--switch 192.0.2.31 --yes` | **Switches it** for 3 seconds and puts it back. For a strip, say which outlet, such as `192.0.2.32/3` |
| `--dim 192.0.2.33 --yes`    | **Turns a dimmer off**, sets its brightness to see whether that turns it on, and puts it back         |

`--switch` and `--dim` cut the power of what is connected. Use a lamp, and never
the outlet of the router, the Mac that runs Backstage, a freezer or a medical
device.

## Not checked

Nothing depends on these so far. Look here first if a device misbehaves.

| Question                                                 | How                                                           |
| -------------------------------------------------------- | ------------------------------------------------------------- |
| How many connections does a device accept?               | `--hold`                                                      |
| Does the Kasa app keep working meanwhile?                | `--hold`, by hand                                             |
| Do IDs stay the same after a rename and a restart?       | `--watch`: no change of `deviceId` or `outletIds`             |
| Do IDs stay the same after a factory reset?              | Compare `ids` before and after. Only if you want to reset one |
| What do two switches for one light (HS210) say?          | `--watch` on one, while you press the other                   |
| Does setting the brightness turn a dimmer on?            | `--dim`: `afterBrightness.on`                                 |
| Which units and clock do devices use that measure power? | `--scan`: `power`. We have none                               |
