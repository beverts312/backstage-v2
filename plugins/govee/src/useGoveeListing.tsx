import { stringifyEntityRef } from '@backstage/catalog-model';
import { usePermission } from '@backstage/plugin-permission-react';
import { goveeStateControlPermission } from '@beverts312/backstage-plugin-govee-common';
import {
  stateOfLight,
  UseDevices,
} from '@beverts312/backstage-plugin-lights-react';
import { ReactNode, useMemo } from 'react';
import { GoveeControls } from './components/GoveeControls';
import {
  DELAY_NOTE,
  GoveeLoadError,
  GoveeNotConfigured,
} from './components/GoveeProblems';
import { useGoveeLights } from './useGoveeLights';

/** All lights for the devices page. */
export const useGoveeListing: UseDevices = () => {
  const { list, error, entities } = useGoveeLights({ withStates: true });
  const { loading, allowed } = usePermission({
    permission: goveeStateControlPermission,
  });
  return useMemo(() => {
    let notice: ReactNode;
    if (error) {
      notice = <GoveeLoadError error={error} />;
    } else if (list && !list.configured) {
      notice = <GoveeNotConfigured />;
    }
    return {
      devices: list?.items.map(light => {
        const entityRef = entities.get(light.deviceId);
        return {
          id: light.deviceId,
          name: light.name,
          type: 'light',
          state: stateOfLight(light.state),
          entityRef: entityRef && stringifyEntityRef(entityRef),
          controls: (
            <GoveeControls
              deviceId={light.deviceId}
              // Without a state, wait for the reason.
              initial={light.state && light}
              variant="compact"
            />
          ),
        };
      }),
      notice,
      isReadOnly: !loading && !allowed,
      footnote: DELAY_NOTE,
    };
  }, [list, error, entities, loading, allowed]);
};
