import { usePermission } from '@backstage/plugin-permission-react';
import {
  KasaDevice,
  kasaStateControlPermission,
} from '@beverts312/backstage-plugin-kasa-common';
import {
  DeviceState,
  LightLoadError,
  UseDevices,
} from '@beverts312/backstage-plugin-lights-react';
import { ReactNode, useMemo } from 'react';
import { KasaControls } from './components/KasaControls';
import { NoKasaDevices } from './components/NoKasaDevices';
import { KASA_TEXTS } from './components/texts';
import { useKasaDevices } from './useKasaDevices';

function stateOf({ reachable, on }: KasaDevice): DeviceState | undefined {
  if (!reachable) {
    return 'offline';
  }
  if (on === undefined) {
    return undefined;
  }
  return on ? 'on' : 'off';
}

/** All devices for the devices page. */
export const useKasaListing: UseDevices = () => {
  const { devices, error } = useKasaDevices();
  const { loading, allowed } = usePermission({
    permission: kasaStateControlPermission,
  });
  return useMemo(() => {
    let notice: ReactNode;
    if (error) {
      notice = <LightLoadError error={error} texts={KASA_TEXTS} />;
    } else if (devices && !devices.length) {
      notice = <NoKasaDevices />;
    }
    return {
      devices: devices?.map(device => ({
        id: device.entityRef,
        name: device.name,
        otherNames: device.outlets?.map(({ name }) => name),
        type: device.type,
        state: stateOf(device),
        entityRef: device.entityRef,
        controls: (
          <KasaControls
            entityRef={device.entityRef}
            initial={device}
            variant="compact"
          />
        ),
      })),
      notice,
      isReadOnly: !loading && !allowed,
    };
  }, [devices, error, loading, allowed]);
};
