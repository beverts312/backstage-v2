import { LightsSectionProps } from '@beverts312/backstage-plugin-lights-react';
import { GoveeLights } from './GoveeLights';

/** The lights as a section of the lights plugin's page. */
export function GoveeLightsSection({ filter }: LightsSectionProps) {
  return <GoveeLights filter={filter} headingLevel={3} />;
}
