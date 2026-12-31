import {
  Measure,
  NumericMeasure,
} from '@beverts312/backstage-plugin-smart-home-common';
import { MEASURE_LABELS } from '@beverts312/backstage-plugin-smart-home-react';

/** What floor plans call each measure. */
export const PLAN_TITLES: Record<Measure, string> = {
  ...MEASURE_LABELS,
  contact: 'Doors and windows',
  leak: 'Leaks',
};

export const isNumeric = (measure: Measure): measure is NumericMeasure =>
  !['motion', 'contact', 'leak'].includes(measure);
