import { usePermission } from '@backstage/plugin-permission-react';
import { Alert, Flex, Skeleton, Text } from '@backstage/ui';
import {
  ControllableCapability,
  DEVICE_CAPABILITIES,
  DEVICE_CONTROL_PERMISSIONS,
  DeviceCapability,
  DeviceItem,
  DeviceSpec,
} from '@beverts312/backstage-plugin-smart-home-common';
import { ReactNode, useId } from 'react';
import { ChangePaces } from '../DeviceStore';
import { useDevice } from '../useDevice';
import { CameraView } from './CameraView';
import { DeviceError, messageOf } from './DeviceError';
import { DeviceHealth } from './DeviceHealth';
import { LightControls } from './LightControls';
import { SensorReadings } from './SensorReadings';
import { SwitchControls } from './SwitchControls';
import { ThermostatControls } from './ThermostatControls';

const TITLES: Record<DeviceCapability, string> = {
  light: 'Light',
  switch: 'Switch',
  thermostat: 'Thermostat',
  sensor: 'Readings',
  camera: 'Camera',
};

/** @public */
export interface DeviceControlsProps {
  entityRef: string;
  /** What to call it, such as the title of its entity. */
  name: string;
  /** Of the entity, from `getDeviceSpec`. */
  spec: Pick<DeviceSpec, 'provider' | 'deviceId' | 'type' | 'protected'>;
  /** Shown until the current state is loaded. */
  initial?: DeviceItem;
  /**
   * `compact` is for lists, which say once that they are read-only. It leaves out what
   * rarely matters.
   */
  variant?: 'full' | 'compact';
  /** See `useDevice`. Has to be stable. */
  paces?: ChangePaces;
}

/** One of several parts of a device, with its name. */
function Section(props: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <Flex direction="column" gap="2" role="group" aria-labelledby={id}>
      <Text id={id} weight="bold">
        {props.title}
      </Text>
      {props.children}
    </Flex>
  );
}

/** Controls that are off, and say why, for those who may only see the state. */
function Controllable(props: {
  capability: ControllableCapability;
  /** Whether nobody can control it, so that a permission makes no difference. */
  isLocked: boolean;
  isCompact: boolean;
  children: (isDisabled: boolean) => ReactNode;
}) {
  const { capability, children, isCompact, isLocked } = props;
  const { allowed, loading } = usePermission({
    permission: DEVICE_CONTROL_PERMISSIONS[capability],
  });
  return (
    <>
      {children(!allowed || isLocked)}
      {!isCompact && !isLocked && !loading && !allowed && (
        <Text variant="body-small" color="secondary">
          You can see this, but not control it.
        </Text>
      )}
    </>
  );
}

function Controls(props: DeviceControlsProps) {
  const { entityRef, name, spec, variant = 'full' } = props;
  const { snapshot, change } = useDevice({
    entityRef,
    provider: spec.provider,
    deviceId: spec.deviceId,
    initial: props.initial,
    paces: props.paces,
  });
  const { changeError, device, loadError } = snapshot;
  const { capabilities = {}, problem, state } = device ?? {};

  if (!device && !loadError) {
    return (
      <div role="status" aria-label="Loading">
        <Skeleton height={36} />
      </div>
    );
  }
  if (!state) {
    return (
      <DeviceError
        error={loadError ?? new Error(problem?.message ?? 'It has no state')}
      />
    );
  }

  const isCompact = variant === 'compact';
  const isReachable = state.reachable;
  const { light, switch: switchState, thermostat } = state;
  const unknown = <Text color="secondary">Its state isn't known.</Text>;

  const parts: Record<DeviceCapability, () => ReactNode> = {
    light: () => {
      const isProtected = spec.protected === true;
      return (
        <Controllable
          capability="light"
          isLocked={!isReachable || isProtected || !light}
          isCompact={isCompact}
        >
          {isDisabled =>
            light ? (
              <>
                <LightControls
                  capabilities={capabilities.light!}
                  state={light}
                  isDisabled={isDisabled}
                  isGroup={spec.type === 'light-group'}
                  hasFailed={changeError !== undefined}
                  variant={variant}
                  onChange={next => change({ light: next })}
                />
                {isProtected && (
                  <Text variant="body-small" color="secondary">
                    Protected, so it can't be changed from Backstage.
                  </Text>
                )}
              </>
            ) : (
              unknown
            )
          }
        </Controllable>
      );
    },
    switch: () => (
      <Controllable
        capability="switch"
        isLocked={
          !isReachable ||
          !switchState ||
          (switchState.outlets?.every(outlet => outlet.protected) ??
            switchState.protected)
        }
        isCompact={isCompact}
      >
        {isDisabled =>
          switchState ? (
            <SwitchControls
              state={switchState}
              isDisabled={isDisabled}
              isReachable={isReachable}
              onChange={next => change({ switch: next })}
            />
          ) : (
            unknown
          )
        }
      </Controllable>
    ),
    thermostat: () => (
      <Controllable
        capability="thermostat"
        isLocked={!isReachable || !thermostat}
        isCompact={isCompact}
      >
        {isDisabled =>
          thermostat ? (
            <ThermostatControls
              capabilities={capabilities.thermostat!}
              state={thermostat}
              isDisabled={isDisabled}
              isReachable={isReachable}
              onChange={next => change({ thermostat: next })}
            />
          ) : (
            unknown
          )
        }
      </Controllable>
    ),
    sensor: () => (
      <SensorReadings
        measures={capabilities.sensor!.measures}
        readings={state.sensor ?? {}}
        staleAfterMs={device?.staleAfterMs}
        defaultTemperatureUnit={capabilities.thermostat?.scale}
      />
    ),
    camera: () => (
      <CameraView
        entityRef={entityRef}
        name={name}
        capabilities={capabilities.camera!}
        state={state.camera}
      />
    ),
  };
  const shown = DEVICE_CAPABILITIES.filter(
    // Only readings are still right when the rest can't be loaded.
    each => capabilities[each] && (!loadError || each === 'sensor'),
  );

  return (
    <Flex direction="column" gap="4">
      {loadError && <DeviceError error={loadError} />}
      {!loadError && problem && (
        <Alert
          status="warning"
          icon
          role="status"
          title={problem.message}
          description="What is shown here is from before."
        />
      )}
      {!loadError && !problem && !isReachable && (
        <Alert
          status="warning"
          icon
          role="status"
          title="Offline"
          description="What is shown here can be old. Check its power and connection."
        />
      )}
      {changeError && (
        <Alert
          status="danger"
          icon
          role="alert"
          title="That change didn't work"
          description={messageOf(changeError)}
        />
      )}
      {shown.map(each => {
        const part = parts[each]();
        return shown.length > 1 ? (
          <Section key={each} title={TITLES[each]}>
            {part}
          </Section>
        ) : (
          <Flex key={each} direction="column" gap="4">
            {part}
          </Flex>
        );
      })}
      {!loadError && (
        // One without anything to show, such as a bridge, still has a status.
        <DeviceHealth state={state} variant={shown.length ? variant : 'full'} />
      )}
    </Flex>
  );
}

/**
 * Everything that a device can do and the user may see, whoever makes it: its state,
 * which it follows, and controls. They are disabled for users who may only see it, for
 * what is protected, and while it is offline.
 *
 * @public
 */
export function DeviceControls(props: DeviceControlsProps) {
  return <Controls key={props.entityRef} {...props} />;
}
