import { usePermission } from '@backstage/plugin-permission-react';
import { Text } from '@backstage/ui';
import {
  ControllableCapability,
  lightControlPermission,
  switchControlPermission,
  thermostatControlPermission,
} from '@beverts312/backstage-plugin-smart-home-common';
import { ListedDevice } from '../listing';

const NAMES: Record<ControllableCapability, string> = {
  light: 'lights',
  switch: 'switches',
  thermostat: 'thermostats',
};

/** Says once what the user can see but not control, as the controls in lists don't. */
export function ReadOnlyNote({ devices }: { devices: ListedDevice[] }) {
  const permissions = {
    light: usePermission({ permission: lightControlPermission }),
    switch: usePermission({ permission: switchControlPermission }),
    thermostat: usePermission({ permission: thermostatControlPermission }),
  };
  const names = (Object.keys(NAMES) as ControllableCapability[])
    .filter(
      each =>
        !permissions[each].loading &&
        !permissions[each].allowed &&
        devices.some(({ spec }) => spec.capabilities.includes(each)),
    )
    .map(each => NAMES[each]);
  return names.length ? (
    <Text color="secondary">
      You can see these, but not control them: {names.join(', ')}.
    </Text>
  ) : null;
}
