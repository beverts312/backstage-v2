# @beverts312/backstage-plugin-lights

One page with the lights of all light plugins in Backstage. Built on the new
frontend system.

The page is at `/lights`. It has a section for each plugin that adds one, and one
filter for all of them. The [hue](../hue/README.md) and
[govee](../govee/README.md) plugins add theirs when they are installed. There is
no backend: each plugin keeps its own, with its own permissions.

## Installation

```bash
# From your root directory
yarn --cwd packages/app add @beverts312/backstage-plugin-lights
```

Apps that use package discovery (`app.packages: all`) pick up the plugin
automatically.

The light plugins also have pages of their own. To have only this one:

```yaml
app:
  extensions:
    - page:hue: false
    - page:govee: false
```

To leave out a section, turn off its extension, such as
`lights-section:govee: false`. Sections that are listed under `app.extensions`
come first, in that order.

## Adding a section

Use the blueprint from [lights-react](../lights-react/README.md) in your plugin:

```tsx
import { LightsSectionBlueprint } from '@beverts312/backstage-plugin-lights-react';

const lightsSection = LightsSectionBlueprint.make({
  params: {
    title: 'My lights',
    loader: () => import('./MyLights').then(m => m.MyLights),
  },
});
```

The component gets the `filter` text, and shows its own loading state and
errors. The page has the title as an `h2`, so start headings at `h3`. In apps
without the lights plugin, the section is not used.

## Development

Run `yarn start` in [`packages/dev-backend`](../../packages/dev-backend/README.md),
which has a fake Hue bridge and Govee account, and `yarn start` here. Sign in as
Ada to control lights, and open `/lights`.
