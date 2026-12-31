import { ItemControlsProps } from '@beverts312/backstage-plugin-places-react';
import { KasaControls } from './KasaControls';

/** The controls of a device, in its overlay on a floor plan. */
export function KasaItemControls({ item }: ItemControlsProps) {
  return <KasaControls entityRef={item.ref} />;
}
