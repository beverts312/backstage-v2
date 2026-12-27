import {
  RiBox3Line,
  RiCodeSSlashLine,
  RiLightbulbLine,
  RiRemoteControlLine,
  RiSensorLine,
} from '@remixicon/react';
import { getItemIcon } from './itemIcon';

it.each([
  ['resource:default/x', 'hue-light', RiLightbulbLine],
  ['resource:default/x', 'hue-accessory', RiRemoteControlLine],
  ['resource:default/x', 'Water Meter', RiSensorLine],
  ['resource:default/x', 'database', RiBox3Line],
  ['resource:default/x', undefined, RiBox3Line],
  ['component:default/x', 'server', RiCodeSSlashLine],
])('chooses an icon for %s of type %s', (ref, type, icon) => {
  expect(getItemIcon(ref, type)).toBe(icon);
});
