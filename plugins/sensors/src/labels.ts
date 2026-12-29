import { Measure } from '@beverts312/backstage-plugin-sensors-common';

/** What each measure is called. */
export const LABELS: Record<Measure, string> = {
  temperature: 'Temperature',
  humidity: 'Humidity',
  light: 'Light',
  motion: 'Motion',
};
