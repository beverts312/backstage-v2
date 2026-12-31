import { parseEntityRef } from '@backstage/catalog-model';
import {
  RemixiconComponentType,
  RiApps2Line,
  RiBox3Line,
  RiCodeSSlashLine,
  RiDropLine,
  RiFridgeLine,
  RiGroupLine,
  RiHotelBedLine,
  RiLightbulbLine,
  RiLockLine,
  RiPlugLine,
  RiPrinterLine,
  RiRemoteControlLine,
  RiRouterLine,
  RiSensorLine,
  RiServerLine,
  RiSofaLine,
  RiSpeaker3Line,
  RiSunLine,
  RiTempColdLine,
  RiTvLine,
  RiUserLine,
  RiWebcamLine,
} from '@remixicon/react';

const KINDS: Record<string, RemixiconComponentType> = {
  component: RiCodeSSlashLine,
  system: RiApps2Line,
  user: RiUserLine,
  group: RiGroupLine,
};

/** The first with a word that is in the entity's type is used. */
const TYPES: [RegExp, RemixiconComponentType][] = [
  [/light|lamp/, RiLightbulbLine],
  [/accessory|remote|switch|dimmer/, RiRemoteControlLine],
  [/printer/, RiPrinterLine],
  [/router|access-point|network|bridge/, RiRouterLine],
  [/server|nas|storage|recorder/, RiServerLine],
  [/camera|doorbell/, RiWebcamLine],
  [/thermostat|heat|climate/, RiTempColdLine],
  [/lock/, RiLockLine],
  [/sensor|meter|alarm/, RiSensorLine],
  [/speaker/, RiSpeaker3Line],
  [/tv|display|screen/, RiTvLine],
  [/solar/, RiSunLine],
  [/water|plumbing/, RiDropLine],
  [/bed/, RiHotelBedLine],
  [/furniture|sofa|chair/, RiSofaLine],
  [/appliance|fridge/, RiFridgeLine],
  [/plug|power|outlet/, RiPlugLine],
];

/** The icon for an entity, by its `spec.type` or else its kind. */
export function getItemIcon(ref: string, type = ''): RemixiconComponentType {
  const { kind } = parseEntityRef(ref);
  const byType = TYPES.find(([words]) => words.test(type.toLowerCase()));
  return KINDS[kind.toLowerCase()] ?? byType?.[1] ?? RiBox3Line;
}
