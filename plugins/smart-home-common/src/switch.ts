import { InputError } from '@backstage/errors';

/** One outlet of a power strip, or of a plug with several. @public */
export interface SwitchOutlet {
  /** Which one it is, from 1. */
  outlet: number;
  name: string;
  on: boolean;
  /** Whether it must never be switched. */
  protected: boolean;
}

/** The state of something that is only on or off. @public */
export interface SwitchState {
  /** With several outlets: whether any of them is. */
  on: boolean;
  /** Whether it must never be switched. With outlets: also if one mustn't. */
  protected: boolean;
  /** Only if it has several. */
  outlets?: SwitchOutlet[];
}

/** @public */
export interface SwitchChange {
  on: boolean;
  /** Which outlet to switch, from 1. All of them if left out. */
  outlet?: number;
}

const FIELDS = ['on', 'outlet'];

/**
 * Checks a change, and leaves out what is undefined. Throws an `InputError` if
 * it isn't valid.
 *
 * @public
 */
export function normalizeSwitchChange(change: SwitchChange): SwitchChange {
  const unknown = Object.keys(change).filter(key => !FIELDS.includes(key));
  if (unknown.length) {
    throw new InputError(`Unknown switch state: ${unknown.join(', ')}`);
  }
  const { on, outlet } = change;
  if (on === undefined) {
    throw new InputError('Nothing to change: set on');
  }
  if (typeof on !== 'boolean') {
    throw new InputError('on must be true or false');
  }
  if (outlet !== undefined && !(Number.isInteger(outlet) && outlet >= 1)) {
    throw new InputError('outlet must be the number of one, from 1');
  }
  return { on, ...(outlet !== undefined && { outlet }) };
}

/** The state after a change, if it is allowed. @public */
export function applySwitchChange(
  state: SwitchState,
  { on, outlet }: SwitchChange,
): SwitchState {
  if (!state.outlets) {
    return { ...state, on };
  }
  const outlets = state.outlets.map(item =>
    outlet === undefined || item.outlet === outlet ? { ...item, on } : item,
  );
  return { ...state, outlets, on: outlets.some(item => item.on) };
}
