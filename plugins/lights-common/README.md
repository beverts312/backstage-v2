# lights-common

Light state, changes and validation, shared by plugins that control lights.

- **Types**: `LightState`, `LightStateChange`, `LightCapabilities` and
  `LightWithState`.
- **`normalizeLightStateChange`**: checks a change. Setting a brightness, color
  or temperature turns a light on, and turning it off ignores the rest.
- **`mergeLightStateChanges`**: makes one change of two, e.g. of those waiting to
  be sent.
- **`applyLightStateChange`**: the state that a change leads to.

A light shows either a color or white of some temperature, so a change can't set
both. Brightness is separate from the color: `#800000` and `#ff0000` ask for the
same red.

The controls are in [lights-react](../lights-react/README.md).
