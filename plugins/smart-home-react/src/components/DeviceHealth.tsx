import { Alert, Flex, Text } from '@backstage/ui';
import {
  DeviceDiagnostics,
  DeviceState,
  isTamperedRecently,
} from '@beverts312/backstage-plugin-smart-home-common';
import { Time } from './Time';

const MOUNTS: Record<NonNullable<DeviceDiagnostics['mountedOn']>, string> = {
  door: 'Door',
  window: 'Window',
  'garage-door': 'Garage door',
};

function describeSignal(dbm: number): string {
  // Below this, commands start to get lost.
  if (dbm < -75) {
    return 'Weak';
  }
  return dbm < -60 ? 'Fair' : 'Strong';
}

/**
 * How a device itself is doing, as far as known. `compact` leaves out what rarely
 * matters, such as the firmware.
 *
 * @public
 */
export function DeviceHealth(props: {
  state: Pick<DeviceState, 'reachable' | 'diagnostics'>;
  variant?: 'full' | 'compact';
}) {
  const { diagnostics = {}, reachable } = props.state;
  const {
    batteryPercent,
    firmware,
    hardware,
    lastSeenAt,
    mountedOn,
    signalDbm,
    tamperedAt,
  } = diagnostics;
  const isFull = props.variant !== 'compact';
  const isWarning = isTamperedRecently(diagnostics);
  const rows = [
    { label: 'Status', value: isFull && (reachable ? 'Online' : 'Offline') },
    {
      label: 'Last seen',
      value: isFull && lastSeenAt && <Time at={lastSeenAt} />,
    },
    {
      label: 'Battery',
      value: batteryPercent !== undefined && `${Math.round(batteryPercent)}%`,
    },
    {
      label: 'Wi-Fi signal',
      value:
        signalDbm !== undefined &&
        `${describeSignal(signalDbm)} (${signalDbm} dBm)`,
    },
    { label: 'Mounted on', value: isFull && mountedOn && MOUNTS[mountedOn] },
    {
      label: 'Last opened or moved',
      value: isFull && !isWarning && tamperedAt && <Time at={tamperedAt} />,
    },
    { label: 'Hardware', value: isFull && hardware },
    { label: 'Firmware', value: isFull && firmware },
  ].filter(({ value }) => value);
  return (
    <>
      {isWarning && (
        <Alert
          status="warning"
          icon
          role="status"
          title="Someone opened or moved this device"
          description={tamperedAt && <Time at={tamperedAt} />}
        />
      )}
      {rows.length > 0 && (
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
      )}
    </>
  );
}
