---
'@beverts312/backstage-plugin-lights-react': minor
---

`useLight` has a `changeIntervalMs`, to send fewer changes to lights with a request limit. Dragging a slider no longer sends every step when the light answers fast. `LightControls` and `LightLoadError` explain a 429.
