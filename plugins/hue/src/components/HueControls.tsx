import { usePermission } from '@backstage/plugin-permission-react';
import {
  Alert,
  Button,
  Flex,
  Skeleton,
  Slider,
  Switch,
  Text,
} from '@backstage/ui';
import {
  HueResourceWithState,
  hueStateControlPermission,
  HueStateChange,
  HueTargetRef,
} from '@beverts312/backstage-plugin-hue-common';
import { RiArrowDownSLine, RiArrowUpSLine } from '@remixicon/react';
import { useId, useState } from 'react';
import { useHueTarget } from '../useHueTarget';
import { LoadError, messageOf } from './LoadError';

const TEMPERATURE_STEP = 50;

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
export function HueControls(props: {
  target: HueTargetRef;
  /** Shown until the current state is loaded. */
  initial?: HueResourceWithState;
  /** `compact` puts color and temperature behind a button. */
  variant?: 'full' | 'compact';
}) {
  const { target, initial, variant = 'full' } = props;
  const isCompact = variant === 'compact';
  const { snapshot, change } = useHueTarget(target, initial);
  const [isExpanded, setExpanded] = useState(false);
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
  const hasWhiteOrColor = capabilities.color || Boolean(temperature);
  const showWhiteAndColor = !isCompact || isExpanded;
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
      {isCompact && hasWhiteOrColor && (
        <Button
          size="small"
          variant="secondary"
          iconEnd={isExpanded ? <RiArrowUpSLine /> : <RiArrowDownSLine />}
          aria-expanded={isExpanded}
          onPress={() => setExpanded(!isExpanded)}
          style={{ alignSelf: 'flex-start' }}
        >
          {capabilities.color ? 'Color and white' : 'White'}
        </Button>
      )}
      {showWhiteAndColor && temperature && (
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
      {showWhiteAndColor && capabilities.color && (
        <ColorField
          value={white.color}
          isDisabled={isDisabled}
          onChange={color => setWhite({ color })}
        />
      )}
      {showWhiteAndColor && isGroup && hasWhiteOrColor && (
        <Text variant="body-small" color="secondary">
          Color and temperature apply to every light that supports them.
        </Text>
      )}
      {!isCompact && !permission.loading && !permission.allowed && (
        <Text variant="body-small" color="secondary">
          You can see this, but not control it.
        </Text>
      )}
    </Flex>
  );
}
