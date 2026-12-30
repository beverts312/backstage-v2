import { Text } from '@backstage/ui';
import { KASA_DEVICE_ANNOTATION } from '@beverts312/backstage-plugin-kasa-common';

export const NoKasaDevices = () => (
  <Text color="secondary" role="status">
    There are no Kasa devices in the catalog. An entity is one if it has its MAC
    address, and the annotation <code>{KASA_DEVICE_ANNOTATION}: 'true'</code>. A
    new one shows within a minute.
  </Text>
);
