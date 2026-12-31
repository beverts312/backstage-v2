import { ItemControlsProps } from '@beverts312/backstage-plugin-places-react';
import { getItemTarget } from '../planItem';
import { HueControls } from './HueControls';

/** The controls of a light, in its overlay on a floor plan. */
export function HueItemControls({ item }: ItemControlsProps) {
  const target = getItemTarget(item);
  return target ? <HueControls target={target} /> : null;
}
