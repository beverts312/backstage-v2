import { LightsSectionProps } from '@beverts312/backstage-plugin-lights-react';
import { KasaDevices } from './KasaDevices';

/** The devices as a section of the devices page. */
export function KasaDevicesSection({ filter }: LightsSectionProps) {
  return <KasaDevices filter={filter} headingLevel={3} />;
}
