import {
  DeviceChange,
  DeviceSpec,
  SwitchState,
} from '@beverts312/backstage-plugin-smart-home-common';

type Protected = DeviceSpec['protected'];

/** Whether a change would switch what the entity says must never be. */
export function isProtectedFrom(
  what: Protected,
  change: DeviceChange,
): boolean {
  if (what === false || 'thermostat' in change) {
    return false;
  }
  if (what === true) {
    return true;
  }
  // Only outlets, so not a light that the device also has.
  return (
    'switch' in change &&
    (change.switch.outlet === undefined || what.includes(change.switch.outlet))
  );
}

/** The state, with what the entity says is protected, on top of what the vendor says. */
export function withProtection(
  state: SwitchState,
  what: Protected,
): SwitchState {
  if (what === false) {
    return state;
  }
  return {
    ...state,
    protected: true,
    ...(state.outlets && {
      outlets: state.outlets.map(outlet => ({
        ...outlet,
        protected:
          outlet.protected || what === true || what.includes(outlet.outlet),
      })),
    }),
  };
}
