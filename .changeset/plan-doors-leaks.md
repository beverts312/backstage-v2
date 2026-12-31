---
'@beverts312/backstage-plugin-smart-home': minor
'@beverts312/backstage-plugin-places': minor
'@beverts312/backstage-plugin-places-react': minor
---

Floor plans have two more layers: open doors and windows, and leaks. They are also in the panel of a room. A
sensor that can't be read is shown as unknown, and a room is only closed or dry if that is known of all its
sensors.

A layer can have a `filter`, and is then only offered in buildings and rooms with something it is about. The
layers for what sensors measure use that. Items on a plan have the `measures` of their entity.
