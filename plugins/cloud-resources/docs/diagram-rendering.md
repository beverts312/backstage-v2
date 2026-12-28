# Decision: how diagrams are laid out and drawn

- Status: proposed, December 2026
- Issue: [#112](https://github.com/beverts312/backstage-v2/issues/112), part of
  [#126](https://github.com/beverts312/backstage-v2/issues/126)

## Decision

Lay diagrams out with [ELK](https://github.com/kieler/elkjs) (`elkjs`), and draw
them as plain SVG with our own React components. Don't use React Flow.

Load ELK and the diagram components with a dynamic `import()`, so pages without a
diagram don't pay for them.

## Options

|                                    | React Flow + ELK                      | `DependencyGraph` (dagre)             | SVG + ELK                                |
| ---------------------------------- | ------------------------------------- | ------------------------------------- | ---------------------------------------- |
| Nested containers                  | Yes                                   | No                                    | Yes                                      |
| Edges that end on a container      | Yes                                   | No, dagre throws an error             | Yes                                      |
| Pan and zoom                       | Built in                              | Built in                              | Ours to write                            |
| Keyboard and screen readers        | Focusable nodes; links are ours       | Ours to write                         | Ours to write; nodes can be plain links  |
| Theming with `@backstage/ui`       | Its own style sheet, to be overridden | Material UI theme                     | `var(--bui-*)` directly                  |
| SVG and PNG export                 | Needs a library, as nodes are HTML    | Ours to write                         | Serialize the `<svg>`; draw it for a PNG |
| React                              | 18 and up                             | 16 to 18                              | Any                                      |
| Extra size, minified (and gzipped) | 1,748 kB (539 kB)                     | None if the app has `core-components` | 1,496 kB (451 kB)                        |

Sizes are of `@xyflow/react` 13.1.0 (251 kB, 87 kB gzipped) and `elkjs` 0.12.2
(1,496 kB, 451 kB gzipped), bundled with esbuild without React. An export library
for React Flow, such as `html-to-image` (323 kB, 107 kB gzipped), comes on top.

## Why

- **Edges to containers rule out dagre.** Peering joins two networks, an internet
  gateway attaches to one, and a firewall can protect one. With the seed data's
  production network as a container, `@dagrejs/dagre` 3.1.5 fails with
  `Cannot set properties of undefined (setting 'rank')`. It works only when those
  edges are left out. ELK lays them out, and routes edges around and into nested
  containers.
- **React Flow needs React 18.** This plugin supports React 16 to 18. Moving to
  React Flow would drop 16 and 17 for everyone who installs it.
- **Most of React Flow would go unused.** It is made for editing graphs: dragging
  nodes and connecting them. Diagrams here are read-only, and ELK gives the
  position of every node and the route of every edge.
- **Export is simple with SVG.** Export to SVG and PNG is in scope, and nodes made
  of HTML would need a library to turn them into an image.

What this costs is our own pan and zoom. The places plugin already has this for
floor plans, in plain SVG with keyboard, wheel and pinch support
(`usePanZoom`), so the approach is known to work.

## Performance

ELK's `layered` algorithm with nested containers and orthogonal edges, on Node 24:

| Graph                           | First layout | Next layout |
| ------------------------------- | ------------ | ----------- |
| Seed data: 23 nodes, 11 edges   | 154 ms       | 41 ms       |
| Generated: 200 nodes, 186 edges | 239 ms       | 158 ms      |

These are single runs, so read them as an order of magnitude. That is fast enough
for the main thread at the cap of 200 nodes. `elkjs` can also run in a web worker,
if larger graphs need it.

## Consequences

- `elkjs` becomes a dependency of the frontend plugin. It is licensed under
  `EPL-2.0 OR GPL-3.0-or-later`; the plugin is Apache-2.0 and would use it
  unmodified, under EPL-2.0.
- With rspack, `import('elkjs/lib/elk.bundled.js')` becomes a chunk of its own
  (1.42 MiB). The neighborhood card has to load it only once it is shown.
- A layout of 200 nodes can be very tall: the generated graph is about
  4,500 × 13,500 pixels. Subnets need a grid for unconnected workloads, or to be
  collapsed.
