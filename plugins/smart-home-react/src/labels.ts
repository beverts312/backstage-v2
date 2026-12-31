import { Measure } from '@beverts312/backstage-plugin-smart-home-common';

/** What each measure is called. @public */
export const MEASURE_LABELS: Record<Measure, string> = {
  temperature: 'Temperature',
  humidity: 'Humidity',
  light: 'Light',
  motion: 'Motion',
  contact: 'Contact',
  leak: 'Leak',
};
