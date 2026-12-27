# Decision record: real Govee lights

- **Date:** 2026-12-27
- **Issue:** [#230](https://github.com/beverts312/backstage-v2/issues/230)
- **Setup:** the production deployment, in Docker on a Mac at home, with the
  lights of one Govee account

The plugins were built against a fake Govee. This is what was decided about real
lights.

## Decision: only use Govee's cloud

Some lights can also be controlled over the home network, with the **LAN Control**
setting. That is not used, because the cloud works well enough:

- It works for every light on Wi-Fi, without a setting for each one.
- It needs nothing from Docker's network. Whether local control would work from
  Docker on a Mac was not tried.

What that costs:

- A change made in the Govee Home app can take a minute or more to show. Changes
  made in Backstage show at once.
- Without internet, or when Govee has an outage, Backstage can't control the
  lights.
- [Govee's request limits](../README.md#request-limits) apply.

[#227](https://github.com/beverts312/backstage-v2/issues/227) has the design for
local control, if this changes.

## Checked

Used with real lights on the production deployment, by hand: it works. No details
were recorded, such as the models or how fast changes show.

Govee's documentation says that only devices with a `devices.capabilities.event`
capability send events. Whether these lights have it was not checked, so events
are not used.

## When a light is missing or behaves oddly

[`check-real-lights.mjs`](../scripts/check-real-lights.mjs) shows what Govee says
about each light. Run it in the production container, which has the key, from the
root of the repository:

```sh
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env \
  exec -T backstage node --input-type=module - \
  < plugins/govee-node/scripts/check-real-lights.mjs > govee-report.json
```

Names are only shown on the screen. The report has no API key, device IDs or
names, so it can go in an issue. Two options measure more, for one light:

- `--change 'TV backlight'` dims it and puts it back, to see how long Govee takes
  to know. Let it finish, or the light stays dimmed.
- `--watch 'TV backlight'` shows for 3 minutes when Govee notices what you do
  elsewhere.
