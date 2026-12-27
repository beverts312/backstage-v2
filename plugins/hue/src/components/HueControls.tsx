import {
  HueResourceWithState,
  hueStateControlPermission,
  HueTargetRef,
} from '@beverts312/backstage-plugin-hue-common';
import { LightControls } from '@beverts312/backstage-plugin-lights-react';
import { useHueTarget } from '../useHueTarget';
import { HUE_TEXTS } from './texts';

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
  const { snapshot, change } = useHueTarget(props.target, props.initial);
  const type = snapshot.light?.type;
  return (
    <LightControls
      snapshot={snapshot}
      onChange={change}
      permission={hueStateControlPermission}
      texts={HUE_TEXTS}
      isGroup={type === 'room' || type === 'zone'}
      variant={props.variant}
    />
  );
}
