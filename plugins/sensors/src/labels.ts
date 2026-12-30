import { Measure, MEASURES } from '@beverts312/backstage-plugin-sensors-common';

/** What each measure is called. */
export const LABELS: Record<Measure, string> = {
  temperature: 'Temperature',
  humidity: 'Humidity',
  light: 'Light',
  motion: 'Motion',
  contact: 'Contact',
  leak: 'Leak',
};

/** What floor plans can show. */
export type PlanMeasure = Exclude<Measure, 'contact' | 'leak'>;

export const PLAN_MEASURES = MEASURES.filter(
  (measure): measure is PlanMeasure =>
    measure !== 'contact' && measure !== 'leak',
);
