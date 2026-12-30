import {
  RiBox3Line,
  RiCodeSSlashLine,
  RiLightbulbLine,
  RiPlugLine,
  RiRemoteControlLine,
  RiSensorLine,
  RiWebcamLine,
} from '@remixicon/react';
import { getItemIcon } from './itemIcon';

it.each([
  ['resource:default/x', 'hue-light', RiLightbulbLine],
  ['resource:default/x', 'hue-accessory', RiRemoteControlLine],
  ['resource:default/x', 'dimmer', RiRemoteControlLine],
  ['resource:default/x', 'outlet', RiPlugLine],
  ['resource:default/x', 'power-strip', RiPlugLine],
  ['resource:default/x', 'Water Meter', RiSensorLine],
  ['resource:default/x', 'ring-doorbell', RiWebcamLine],
  ['resource:default/x', 'database', RiBox3Line],
  ['resource:default/x', undefined, RiBox3Line],
  ['component:default/x', 'server', RiCodeSSlashLine],
])('chooses an icon for %s of type %s', (ref, type, icon) => {
  expect(getItemIcon(ref, type)).toBe(icon);
});
