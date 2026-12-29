# Decision record: real Kasa devices

- **Issue:** [#385](https://github.com/beverts312/backstage-v2/issues/385)
- **Status:** waiting for results. The script below has only been run against
  simulated devices, so nothing here is decided yet.
- **Setup:** the production deployment, in Docker on a Mac at home

The plan for the Kasa plugins comes from the source of
[python-kasa](https://github.com/python-kasa/python-kasa), as TP-Link doesn't
document its local API. This is where what real devices do is written down, and
what is decided from it.

## Checking the devices

[`check-real-devices.mjs`](../scripts/check-real-devices.mjs) shows what each
device is, whether it needs a login, and what it measures. Run it in the
production container, from the root of the repository. Give it the range of your
home network:

```sh
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env \
  exec -T backstage node --input-type=module - --scan 192.0.2.0/24 \
  < plugins/kasa-node/scripts/check-real-devices.mjs > kasa-report.json
```

To skip the scan, give the addresses of devices instead. If some are on another
network, such as one for smart home devices, scan that too.

Names and addresses are only shown on the screen. The report has no names,
addresses, IDs or location, so it can go in an issue.

These need the address of one device, in place of `--scan`:

| Option                      | What it does                                                                                          |
| --------------------------- | ----------------------------------------------------------------------------------------------------- |
| `--hold 192.0.2.31`         | Tries several connections at once, then keeps one open for 10 minutes. `--minutes` changes that       |
| `--watch 192.0.2.31`        | Shows for 3 minutes what changes when you press it, rename it, or unplug it and plug it back in       |
| `--switch 192.0.2.31 --yes` | **Switches it** for 3 seconds and puts it back. For a strip, say which outlet, such as `192.0.2.32/3` |
| `--dim 192.0.2.33 --yes`    | **Turns a dimmer off**, sets its brightness to see whether that turns it on, and puts it back         |

`--switch` and `--dim` cut the power of what is connected. Use a lamp, and never
the outlet of the router, the Mac that runs Backstage, a freezer or a medical
device.

## To find out

| Question                                                        | How                                                           | Result |
| --------------------------------------------------------------- | ------------------------------------------------------------- | ------ |
| Which models, hardware and firmware are there?                  | `--scan`                                                      |        |
| Do any need a login?                                            | `--scan`: `needsLogin`                                        |        |
| Does the container reach all of them, also on other networks?   | `--scan` finds as many as the Kasa app has                    |        |
| Which units do they measure in, and how long does a strip take? | `--scan`: `power.now` and `power.readAllMs`                   |        |
| Which clock decides when today starts?                          | `--scan`: `power.clockAheadOfUtcSeconds`                      |        |
| Does a connection stay open, and how many can there be?         | `--hold`                                                      |        |
| Does the Kasa app keep working meanwhile?                       | `--hold`, by hand                                             |        |
| Do IDs stay the same after a rename and a restart?              | `--watch`: no change of `deviceId` or `outletIds`             |        |
| Do IDs stay the same after a factory reset?                     | Compare `ids` before and after. Only if you want to reset one |        |
| How soon does a press at the wall show?                         | `--watch`                                                     |        |
| What do two switches for one light (HS210) say?                 | `--watch` on one, while you press the other                   |        |
| Does switching one outlet leave the others alone?               | `--switch`: `othersUnchanged`                                 |        |
| Does setting the brightness turn a dimmer on?                   | `--dim`: `afterBrightness.on`                                 |        |

## To decide

1. **Devices that need a login:** leave them out, or add their protocol to
   [#384](https://github.com/beverts312/backstage-v2/issues/384). This comes
   first, as it changes
   [#387](https://github.com/beverts312/backstage-v2/issues/387) the most.
2. **One connection kept open, or a new one for each poll.**
3. **The poll interval.** The plan is 10 seconds.
4. **What a dimmer needs to be turned on** at a given brightness.
