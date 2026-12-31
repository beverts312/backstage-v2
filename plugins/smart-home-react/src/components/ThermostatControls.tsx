import {
  Flex,
  Switch,
  Text,
  ToggleButton,
  ToggleButtonGroup,
} from '@backstage/ui';
import {
  TemperatureUnit,
  ThermostatCapabilities,
  ThermostatChange,
  ThermostatMode,
  ThermostatState,
} from '@beverts312/backstage-plugin-smart-home-common';
import { formatTemperature, toDisplayTemperature } from '../units';
import { TargetControl } from './TargetControl';

const MODES: Record<ThermostatMode, string> = {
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
  state: ThermostatState,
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

function Readings(props: {
  scale: TemperatureUnit;
  state: ThermostatState;
  isReachable: boolean;
}) {
  const { scale, state, isReachable } = props;
  const details = [
    state.humidityPercent !== undefined &&
      `${Math.round(state.humidityPercent)}% humidity`,
    isReachable && state.hvac && ACTIVITY[state.hvac],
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
  capabilities: ThermostatCapabilities;
  state: ThermostatState;
  isDisabled: boolean;
  onChange: (change: ThermostatChange) => void;
}) {
  const { capabilities, state, isDisabled, onChange } = props;
  const { limits, scale } = capabilities;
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
 * What a thermostat reports, and controls for its temperature, mode and eco.
 *
 * @public
 */
export function ThermostatControls(props: {
  capabilities: ThermostatCapabilities;
  state: ThermostatState;
  onChange: (change: ThermostatChange) => void;
  isDisabled?: boolean;
  /** `true` by default. If not, it isn't known what it is doing now. */
  isReachable?: boolean;
}) {
  const {
    capabilities,
    state,
    onChange,
    isDisabled = false,
    isReachable = true,
  } = props;
  const { modes, scale } = capabilities;
  return (
    <Flex direction="column" gap="4">
      <Readings scale={scale} state={state} isReachable={isReachable} />
      <Targets
        capabilities={capabilities}
        state={state}
        isDisabled={isDisabled}
        onChange={onChange}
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
              onChange({ mode: mode as ThermostatMode });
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
      {capabilities.eco && (
        <Switch
          label="Eco"
          isSelected={state.eco ?? false}
          isDisabled={isDisabled}
          onChange={eco => onChange({ eco })}
        />
      )}
    </Flex>
  );
}
