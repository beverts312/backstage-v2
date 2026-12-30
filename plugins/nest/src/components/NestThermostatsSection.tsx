import { LightsSectionProps } from '@beverts312/backstage-plugin-lights-react';
import { NestThermostats } from './NestThermostats';

/** The thermostats as a section of the devices page. */
export function NestThermostatsSection({ filter }: LightsSectionProps) {
  return <NestThermostats filter={filter} headingLevel={3} />;
}
