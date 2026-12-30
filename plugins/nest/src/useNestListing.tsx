import { stringifyEntityRef } from '@backstage/catalog-model';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  DeviceState,
  LightLoadError,
  UseDevices,
} from '@beverts312/backstage-plugin-lights-react';
import {
  nestStateControlPermission,
  NestThermostatWithState,
} from '@beverts312/backstage-plugin-nest-common';
import { ReactNode, useMemo } from 'react';
import { NestControls } from './components/NestControls';
import { NestNotConfigured } from './components/NestNotConfigured';
import { NEST_TEXTS } from './components/texts';
import { useNestThermostats } from './useNestThermostats';

/** On in any mode but off, also while it neither heats nor cools. */
function stateOf({ state }: NestThermostatWithState): DeviceState | undefined {
  if (state && !state.reachable) {
    return 'offline';
  }
  // Eco heats and cools too, so only the mode counts.
  if (!state?.mode) {
    return undefined;
  }
  return state.mode === 'off' ? 'off' : 'on';
}

/** All thermostats for the devices page. */
export const useNestListing: UseDevices = () => {
  const { list, error, entities } = useNestThermostats({ withStates: true });
  const { loading, allowed } = usePermission({
    permission: nestStateControlPermission,
  });
  return useMemo(() => {
    let notice: ReactNode;
    if (error) {
      notice = <LightLoadError error={error} texts={NEST_TEXTS} />;
    } else if (list && !list.configured) {
      notice = <NestNotConfigured />;
    }
    return {
      devices: list?.items.map(thermostat => {
        const { deviceId, name, room, type } = thermostat;
        const entityRef = entities.get(deviceId);
        return {
          id: deviceId,
          name,
          type,
          room,
          state: stateOf(thermostat),
          entityRef: entityRef && stringifyEntityRef(entityRef),
          controls: (
            <NestControls
              deviceId={deviceId}
              initial={thermostat}
              variant="compact"
            />
          ),
        };
      }),
      notice,
      isReadOnly: !loading && !allowed,
    };
  }, [list, error, entities, loading, allowed]);
};
