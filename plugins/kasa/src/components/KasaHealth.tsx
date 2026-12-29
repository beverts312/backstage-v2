import { Flex, Text } from '@backstage/ui';
import { KasaDevice } from '@beverts312/backstage-plugin-kasa-common';

/** Below -75 dBm, commands start to get lost. */
function describeSignal(dbm: number): string {
  if (dbm < -75) {
    return 'Weak';
  }
  return dbm < -60 ? 'Fair' : 'Strong';
}

/** The Wi-Fi signal, model and firmware of a device, as far as known. */
export function KasaHealth({ device }: { device: KasaDevice }) {
  const { firmware, hardware, model, reachable, signalDbm } = device;
  const rows = [
    { label: 'Status', value: reachable ? 'Online' : 'Offline' },
    {
      label: 'Wi-Fi signal',
      value:
        signalDbm !== undefined &&
        `${describeSignal(signalDbm)} (${signalDbm} dBm)`,
    },
    {
      label: 'Model',
      value: model && (hardware ? `${model}, hardware ${hardware}` : model),
    },
    { label: 'Firmware', value: firmware },
  ].filter(({ value }) => value);
  return (
    <dl style={{ margin: 0 }}>
      {rows.map(({ label, value }) => (
        <Flex key={label} justify="between" gap="4">
          <dt>
            <Text variant="body-small" color="secondary">
              {label}
            </Text>
          </dt>
          <dd style={{ margin: 0, textAlign: 'right' }}>
            <Text variant="body-small">{value}</Text>
          </dd>
        </Flex>
      ))}
    </dl>
  );
}
