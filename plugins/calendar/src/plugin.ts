import { createFrontendPlugin } from '@backstage/frontend-plugin-api';
import { CALENDAR_PLUGIN_ID } from '@beverts312/backstage-plugin-calendar-common';

/**
 * Frontend plugin with the company calendar page and event components.
 *
 * @public
 */
export const calendarPlugin = createFrontendPlugin({
  pluginId: CALENDAR_PLUGIN_ID,
  info: { packageJson: () => import('../package.json') },
  extensions: [],
});
