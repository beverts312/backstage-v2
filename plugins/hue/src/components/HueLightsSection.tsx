import { LightsSectionProps } from '@beverts312/backstage-plugin-lights-react';
import { HueLights } from './HueLights';

/** The lights as a section of the lights plugin's page. */
export function HueLightsSection({ filter }: LightsSectionProps) {
  return <HueLights filter={filter} headingLevel={3} />;
}
