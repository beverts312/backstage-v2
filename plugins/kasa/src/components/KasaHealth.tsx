import { Flex, Text } from '@backstage/ui';
import { KasaDevice } from '@beverts312/backstage-plugin-kasa-common';

/** Below -75 dBm, commands start to get lost. */
export const isWeakSignal = (dbm?: number) => dbm !== undefined && dbm < -75;

function describeSignal(dbm: number): string {
  if (isWeakSignal(dbm)) {
    return 'Weak';
  }
  return dbm < -60 ? 'Fair' : 'Strong';
}

/**
 * The Wi-Fi signal, model and firmware of a device, as far as known. `compact`
 * only has the signal.
 */
export function KasaHealth(props: {
  device: KasaDevice;
  variant?: 'full' | 'compact';
}) {
  const { firmware, hardware, model, reachable, signalDbm } = props.device;
  const isFull = props.variant !== 'compact';
  const rows = [
    { label: 'Status', value: isFull && (reachable ? 'Online' : 'Offline') },
    {
      label: 'Wi-Fi signal',
      value:
        signalDbm !== undefined &&
        `${describeSignal(signalDbm)} (${signalDbm} dBm)`,
    },
    {
      label: 'Model',
      value:
        isFull &&
        model &&
        (hardware ? `${model}, hardware ${hardware}` : model),
    },
    { label: 'Firmware', value: isFull && firmware },
  ].filter(({ value }) => value);
  if (!rows.length) {
    return null;
  }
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
