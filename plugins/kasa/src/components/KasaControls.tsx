import { ResponseError } from '@backstage/errors';
import { usePermission } from '@backstage/plugin-permission-react';
import { Alert, Flex, Skeleton, Switch, Text } from '@backstage/ui';
import {
  KasaDevice,
  KasaStateChange,
  kasaStateControlPermission,
} from '@beverts312/backstage-plugin-kasa-common';
import {
  LightControls,
  LightLoadError,
} from '@beverts312/backstage-plugin-lights-react';
import { useKasaDevice } from '../useKasaDevice';
import { KasaHealth } from './KasaHealth';
import { KASA_TEXTS } from './texts';

const NO_CHANGE = () => {};

const onOrOff = (on?: boolean) => (on ? 'on' : 'off');

function describeState({ brightness, on, outlets }: KasaDevice): string {
  if (outlets) {
    return outlets
      .map(outlet => `${outlet.name} ${outlet.on ? 'on' : 'off'}`)
      .join(', ');
  }
  return on && brightness !== undefined ? `on, at ${brightness}%` : onOrOff(on);
}

/** Has no switch, as that would look like the device is on or off now. */
function Offline({ device }: { device: KasaDevice }) {
  const { lastSeenAt } = device;
  return (
    <Alert
      status="warning"
      icon
      role="status"
      title="Offline"
      description={
        lastSeenAt
          ? `Last seen ${new Date(
              lastSeenAt,
            ).toLocaleString()}. It was then: ${describeState(device)}. ${
              KASA_TEXTS.unreachable
            }`
          : `It has not answered since Backstage started, so it is not known whether it is on. ${KASA_TEXTS.unreachable} It may also need a TP-Link login, which is not supported.`
      }
    />
  );
}

function Outlets(props: {
  outlets: NonNullable<KasaDevice['outlets']>;
  isAllowed: boolean;
  onChange: (change: KasaStateChange) => void;
}) {
  return (
    <Flex
      direction="column"
      gap="3"
      role="group"
      aria-label="Outlets"
      style={{ alignItems: 'flex-start' }}
    >
      {props.outlets.map(({ name, on, outlet, protected: isProtected }) => (
        <Flex key={outlet} direction="column" gap="1">
          <Switch
            label={name}
            isSelected={on}
            isDisabled={!props.isAllowed || isProtected}
            onChange={next => props.onChange({ on: next, outlet })}
          />
          {isProtected && (
            <Text variant="body-small" color="secondary">
              Protected, so it can't be switched from Backstage.
            </Text>
          )}
        </Flex>
      ))}
    </Flex>
  );
}

function Controls(props: {
  device: KasaDevice;
  isAllowed: boolean;
  onChange: (change: KasaStateChange) => void;
}) {
  const { device, isAllowed, onChange } = props;
  const { brightness, on = false, outlets } = device;
  if (!device.reachable) {
    return <Offline device={device} />;
  }
  if (outlets) {
    return (
      <Outlets outlets={outlets} isAllowed={isAllowed} onChange={onChange} />
    );
  }
  if (device.protected) {
    return (
      <Flex direction="column" gap="1">
        <Switch label="On" isSelected={on} isDisabled onChange={NO_CHANGE} />
        {brightness !== undefined && <Text>Brightness {brightness}%</Text>}
        <Text variant="body-small" color="secondary">
          Protected, so it can't be switched from Backstage.
        </Text>
      </Flex>
    );
  }
  return (
    <LightControls
      snapshot={{
        light: {
          capabilities: { brightness: brightness !== undefined, color: false },
          state: { on, brightness, reachable: true },
        },
      }}
      onChange={onChange}
      permission={kasaStateControlPermission}
      texts={KASA_TEXTS}
      variant="compact"
    />
  );
}

/**
 * Controls for a Kasa device: a switch, one for each outlet of a strip, and the
 * brightness of a dimmer. Also whether it is online, its Wi-Fi signal and its
 * firmware. They follow the state, and are disabled for users who may only see
 * it, and for what is protected.
 *
 * @public
 */
export function KasaControls(props: {
  entityRef: string;
  /** Shown until the current state is loaded. */
  initial?: KasaDevice;
  /**
   * `compact` is for lists, which say once that they are read-only. It leaves
   * out the model and firmware.
   */
  variant?: 'full' | 'compact';
}) {
  const { entityRef, initial, variant = 'full' } = props;
  const { snapshot, change } = useKasaDevice(entityRef, initial);
  const permission = usePermission({ permission: kasaStateControlPermission });
  const { device, loadError, changeError } = snapshot;

  if (loadError) {
    return <LightLoadError error={loadError} texts={KASA_TEXTS} />;
  }
  if (!device) {
    return (
      <div role="status" aria-label="Loading">
        <Skeleton height={36} />
      </div>
    );
  }
  // Says nothing about what nobody can control.
  const isReadOnly =
    variant === 'full' &&
    device.reachable &&
    !permission.loading &&
    !permission.allowed &&
    (device.outlets?.some(outlet => !outlet.protected) ?? !device.protected);
  return (
    <Flex direction="column" gap="4">
      {changeError && (
        <Alert
          status="danger"
          icon
          role="alert"
          title="That change didn't work"
          description={
            ResponseError.is(changeError)
              ? changeError.cause.message
              : changeError.message
          }
        />
      )}
      <Controls
        device={device}
        isAllowed={permission.allowed}
        onChange={change}
      />
      {isReadOnly && (
        <Text variant="body-small" color="secondary">
          You can see this, but not control it.
        </Text>
      )}
      <KasaHealth device={device} variant={variant} />
    </Flex>
  );
}
