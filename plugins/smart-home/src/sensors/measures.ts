import {
  Measure,
  MEASURES,
} from '@beverts312/backstage-plugin-smart-home-common';

/** What floor plans can show. */
export type PlanMeasure = Exclude<Measure, 'contact' | 'leak'>;

export const PLAN_MEASURES = MEASURES.filter(
  (measure): measure is PlanMeasure =>
    measure !== 'contact' && measure !== 'leak',
);
