import { ResponseError } from '@backstage/errors';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  Alert,
  Flex,
  Skeleton,
  Switch,
  Text,
  ToggleButton,
  ToggleButtonGroup,
} from '@backstage/ui';
import { LightLoadError } from '@beverts312/backstage-plugin-lights-react';
import {
  NestMode,
  NestState,
  NestStateChange,
  nestStateControlPermission,
  NestThermostatWithState,
  toDisplayTemperature,
} from '@beverts312/backstage-plugin-nest-common';
import { useThermostat } from '../useThermostat';
import { formatTemperature, TargetControl } from './TargetControl';
import { NEST_TEXTS } from './texts';

const MODES: Record<NestMode, string> = {
  heat: 'Heat',
  cool: 'Cool',
  'heat-cool': 'Heat and cool',
  off: 'Off',
};

const ACTIVITY = {
  heating: 'Heating now',
  cooling: 'Cooling now',
  off: 'Idle',
};

/** Limits in °C can be a little off after rounding to °F. */
const TOLERANCE = 0.05;

/** Why no temperature can be set now, if so, and what to do if they can. */
function whyNoTarget(
  state: NestState,
  isDisabled: boolean,
): string | undefined {
  if (state.mode === 'off') {
    return isDisabled
      ? 'The thermostat is off.'
      : 'The thermostat is off. Choose another mode to set a temperature.';
  }
  if (state.eco) {
    return isDisabled
      ? 'Eco keeps its own temperatures.'
      : 'Eco keeps its own temperatures. Turn it off to set a temperature.';
  }
  return undefined;
}

function Readings({ thermostat }: { thermostat: NestThermostatWithState }) {
  const { scale, state } = thermostat;
  const details = [
    state.humidityPercent !== undefined &&
      `${Math.round(state.humidityPercent)}% humidity`,
    state.reachable && state.hvac && ACTIVITY[state.hvac],
  ].filter(Boolean);
  return (
    <Flex direction="column" gap="1">
      <Text variant="title-medium">
        {state.temperatureCelsius === undefined
          ? 'No temperature'
          : formatTemperature(state.temperatureCelsius, scale)}
      </Text>
      {details.length > 0 && (
        <Text color="secondary">{details.join(' · ')}</Text>
      )}
    </Flex>
  );
}

function Targets(props: {
  thermostat: NestThermostatWithState;
  isDisabled: boolean;
  onChange: (change: NestStateChange) => void;
}) {
  const { thermostat, isDisabled, onChange } = props;
  const { limits, scale, state } = thermostat;
  const { heatCelsius, coolCelsius, mode } = state;
  const reason = whyNoTarget(state, isDisabled);
  if (mode === 'off') {
    return <Text color="secondary">{reason}</Text>;
  }
  const isInLimits = (celsius: number) =>
    celsius >= limits.minCelsius - TOLERANCE &&
    celsius <= limits.maxCelsius + TOLERANCE;
  const shown = (celsius: number) => toDisplayTemperature(celsius, scale);
  const isUnknown = heatCelsius === undefined && coolCelsius === undefined;
  return (
    <Flex direction="column" gap="3">
      {heatCelsius !== undefined && (
        <TargetControl
          label="Heat to"
          celsius={heatCelsius}
          scale={scale}
          isDisabled={isDisabled || Boolean(reason)}
          isAllowed={next =>
            isInLimits(next) &&
            (coolCelsius === undefined || shown(next) < shown(coolCelsius))
          }
          onChange={next => onChange({ heatCelsius: next })}
        />
      )}
      {coolCelsius !== undefined && (
        <TargetControl
          label="Cool to"
          celsius={coolCelsius}
          scale={scale}
          isDisabled={isDisabled || Boolean(reason)}
          isAllowed={next =>
            isInLimits(next) &&
            (heatCelsius === undefined || shown(next) > shown(heatCelsius))
          }
          onChange={next => onChange({ coolCelsius: next })}
        />
      )}
      {isUnknown && !reason && (
        <Text color="secondary">
          Waiting for the temperature from the thermostat.
        </Text>
      )}
      {reason && <Text color="secondary">{reason}</Text>}
    </Flex>
  );
}

/**
 * The readings of a thermostat, and controls for its temperature, mode and eco.
 * They follow the state, and are disabled for users who may only see it.
 *
 * @public
 */
export function NestControls(props: {
  deviceId: string;
  /** Shown until the current state is loaded. */
  initial?: NestThermostatWithState;
  /** `compact` is for lists, which say once that they are read-only. */
  variant?: 'default' | 'compact';
}) {
  const { snapshot, change } = useThermostat(props.deviceId, props.initial);
  const permission = usePermission({ permission: nestStateControlPermission });
  const { thermostat, loadError, changeError } = snapshot;

  if (loadError) {
    return <LightLoadError error={loadError} texts={NEST_TEXTS} />;
  }
  if (!thermostat) {
    return (
      <div role="status" aria-label="Loading">
        <Skeleton height={36} />
      </div>
    );
  }
  const { state, modes } = thermostat;
  const isDisabled = !permission.allowed || !state.reachable;

  return (
    <Flex direction="column" gap="4">
      {!state.reachable && (
        <Alert
          status="warning"
          icon
          role="status"
          title="The thermostat is offline"
          description="What is shown here can be old. Check its power and Wi-Fi."
        />
      )}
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
      <Readings thermostat={thermostat} />
      <Targets
        thermostat={thermostat}
        isDisabled={isDisabled}
        onChange={change}
      />
      {modes.length > 0 && (
        <ToggleButtonGroup
          aria-label="Mode"
          selectionMode="single"
          disallowEmptySelection
          isDisabled={isDisabled}
          selectedKeys={state.mode ? [state.mode] : []}
          onSelectionChange={keys => {
            const [mode] = keys;
            if (mode && mode !== state.mode) {
              change({ mode: mode as NestMode });
            }
          }}
        >
          {modes.map(mode => (
            <ToggleButton key={mode} id={mode}>
              {MODES[mode]}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      )}
      {thermostat.eco && (
        <Switch
          label="Eco"
          isSelected={state.eco ?? false}
          isDisabled={isDisabled}
          onChange={eco => change({ eco })}
        />
      )}
      {props.variant !== 'compact' &&
        !permission.loading &&
        !permission.allowed && (
          <Text variant="body-small" color="secondary">
            You can see this, but not control it.
          </Text>
        )}
    </Flex>
  );
}
