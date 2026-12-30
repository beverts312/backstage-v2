import { createApiRef } from '@backstage/frontend-plugin-api';
import {
  PlanLayer,
  RoomSection,
} from '@beverts312/backstage-plugin-places-react';

/** What other plugins add to the floor plans, on their page and on entity pages. */
export interface PlanExtensions {
  layers: PlanLayer[];
  sections: RoomSection[];
}

export const planExtensionsApiRef = createApiRef<PlanExtensions>({
  id: 'plugin.places.plan-extensions',
});
