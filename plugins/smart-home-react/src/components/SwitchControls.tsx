import { Flex, Switch, Text } from '@backstage/ui';
import {
  SwitchChange,
  SwitchState,
} from '@beverts312/backstage-plugin-smart-home-common';

const onOrOff = (on: boolean) => (on ? 'on' : 'off');

function OneSwitch(props: {
  label: string;
  on: boolean;
  isProtected: boolean;
  isDisabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  const { label, on, isProtected, isDisabled, onChange } = props;
  return (
    <Flex direction="column" gap="1">
      <Switch
        label={label}
        isSelected={on}
        isDisabled={isDisabled || isProtected}
        onChange={onChange}
      />
      {isProtected && (
        <Text variant="body-small" color="secondary">
          Protected, so it can't be switched from Backstage.
        </Text>
      )}
    </Flex>
  );
}

/**
 * A switch, or one for each outlet. What is protected can't be switched. While it can't
 * be reached there is no switch, as that would look like it is on or off now.
 *
 * @public
 */
export function SwitchControls(props: {
  state: SwitchState;
  onChange: (change: SwitchChange) => void;
  isDisabled?: boolean;
  /** `true` by default. */
  isReachable?: boolean;
}) {
  const { state, onChange, isDisabled, isReachable = true } = props;
  const { on, outlets } = state;
  if (!isReachable) {
    const last = outlets
      ? outlets.map(outlet => `${outlet.name} ${onOrOff(outlet.on)}`).join(', ')
      : onOrOff(on);
    return <Text color="secondary">It was last known to be: {last}.</Text>;
  }
  if (!outlets) {
    return (
      <OneSwitch
        label="On"
        on={on}
        isProtected={state.protected}
        isDisabled={isDisabled}
        onChange={next => onChange({ on: next })}
      />
    );
  }
  return (
    <Flex
      direction="column"
      gap="3"
      role="group"
      aria-label="Outlets"
      style={{ alignItems: 'flex-start' }}
    >
      {outlets.map(({ name, on: isOn, outlet, protected: isProtected }) => (
        <OneSwitch
          key={outlet}
          label={name}
          on={isOn}
          isProtected={isProtected}
          isDisabled={isDisabled}
          onChange={next => onChange({ on: next, outlet })}
        />
      ))}
    </Flex>
  );
}
