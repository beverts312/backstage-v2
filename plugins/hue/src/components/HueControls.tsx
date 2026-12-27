import { ResponseError } from '@backstage/errors';
import { usePermission } from '@backstage/plugin-permission-react';
import { Alert, Flex, Skeleton, Slider, Switch, Text } from '@backstage/ui';
import {
  hueStateControlPermission,
  HueStateChange,
  HueTargetRef,
} from '@beverts312/backstage-plugin-hue-common';
import { useId, useState } from 'react';
import { useHueTarget } from '../useHueTarget';

const TEMPERATURE_STEP = 50;

/** The backend's own message, rather than that a request failed. */
const messageOf = (error: Error) =>
  ResponseError.is(error) ? error.cause.message : error.message;

function LoadError({ error }: { error: Error }) {
  const status = ResponseError.is(error) ? error.statusCode : undefined;
  if (status === 503) {
    return (
      <Alert
        status="warning"
        icon
        role="status"
        title="The Hue bridge is offline"
        description="The controls come back when it does."
      />
    );
  }
  if (status === 403) {
    return <Alert status="info" icon title="You are not allowed to see this" />;
  }
  if (status === 404) {
    return (
      <Alert
        status="warning"
        icon
        title="Not found on the Hue bridge"
        description="It may have been removed in the Hue app."
      />
    );
  }
  return (
    <Alert
      status="danger"
      icon
      role="alert"
      title="Could not get the state"
      description={messageOf(error)}
    />
  );
}

function ColorField(props: {
  value: string | undefined;
  isDisabled: boolean;
  onChange: (color: string) => void;
}) {
  const id = useId();
  return (
    <Flex justify="between" align="center">
      <label htmlFor={id}>
        <Text color={props.isDisabled ? 'secondary' : 'primary'}>Color</Text>
      </label>
      <input
        id={id}
        type="color"
        value={props.value ?? '#ffffff'}
        disabled={props.isDisabled}
        onChange={event => props.onChange(event.target.value)}
        style={{ width: 64, height: 36, cursor: 'pointer' }}
      />
    </Flex>
  );
}

/**
 * Controls for a light, room or zone: what it supports of on and off,
 * brightness, color and temperature. They follow the live state, and are
 * disabled for users who may only see it.
 *
 * @public
 */
export function HueControls({ target }: { target: HueTargetRef }) {
  const { snapshot, change } = useHueTarget(target);
  const permission = usePermission({ permission: hueStateControlPermission });
  // A group's state has no color or temperature, so show what was last set.
  const [groupWhite, setGroupWhite] = useState<
    Pick<HueStateChange, 'color' | 'temperature'>
  >({});
  const { resource, loadError, changeError } = snapshot;

  if (loadError) {
    return <LoadError error={loadError} />;
  }
  if (!resource) {
    return (
      <div role="status" aria-label="Loading">
        <Skeleton height={36} />
      </div>
    );
  }
  const { state, capabilities } = resource;
  if (!state || !capabilities) {
    return <Text color="secondary">There is nothing to control here.</Text>;
  }

  const isGroup = resource.type === 'room' || resource.type === 'zone';
  const isDisabled = !permission.allowed || !state.reachable;
  const white = isGroup && !changeError ? groupWhite : state;
  const setWhite = (next: { color: string } | { temperature: number }) => {
    setGroupWhite(next);
    change(next);
  };
  let temperatureHint: string | undefined;
  if (white.color) {
    temperatureHint = 'Showing a color. Moving this makes it white.';
  } else if (isGroup && !white.temperature) {
    temperatureHint = 'Lights may differ. Moving this sets them all.';
  }
  const { temperature } = capabilities;
  const minTemperature =
    temperature &&
    Math.ceil(temperature.min / TEMPERATURE_STEP) * TEMPERATURE_STEP;
  const maxTemperature =
    temperature &&
    Math.floor(temperature.max / TEMPERATURE_STEP) * TEMPERATURE_STEP;

  return (
    <Flex direction="column" gap="4">
      {!state.reachable && (
        <Alert
          status="warning"
          icon
          role="status"
          title="Not reachable"
          description="The Hue bridge can't reach it. Check that it has power."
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
      <Switch
        label="On"
        isSelected={state.on}
        isDisabled={isDisabled}
        onChange={on => change({ on })}
      />
      {capabilities.brightness && (
        <Slider
          label="Brightness"
          description={state.on ? undefined : 'Off. Moving this turns it on.'}
          minValue={1}
          maxValue={100}
          value={Math.round(state.brightness ?? 1)}
          formatOptions={{ style: 'unit', unit: 'percent' }}
          isDisabled={isDisabled}
          onChange={brightness => change({ brightness: brightness as number })}
        />
      )}
      {temperature && (
        <Slider
          label="White temperature"
          secondaryLabel="kelvin"
          description={temperatureHint}
          minValue={minTemperature}
          maxValue={maxTemperature}
          step={TEMPERATURE_STEP}
          value={white.temperature ?? minTemperature}
          isDisabled={isDisabled}
          onChange={value => setWhite({ temperature: value as number })}
        />
      )}
      {capabilities.color && (
        <ColorField
          value={white.color}
          isDisabled={isDisabled}
          onChange={color => setWhite({ color })}
        />
      )}
      {isGroup && (capabilities.color || temperature) && (
        <Text variant="body-small" color="secondary">
          Color and temperature apply to every light that supports them.
        </Text>
      )}
      {!permission.loading && !permission.allowed && (
        <Text variant="body-small" color="secondary">
          You can see this, but not control it.
        </Text>
      )}
    </Flex>
  );
}
