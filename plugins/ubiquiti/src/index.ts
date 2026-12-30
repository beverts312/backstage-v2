/**
 * Shows Ubiquiti UniFi sites and devices in Backstage.
 *
 * @packageDocumentation
 */

export { ubiquitiPlugin as default } from './plugin';
export { ubiquitiApiRef, UbiquitiClient } from './api';
export type { UbiquitiApi } from './api';
export {
  UbiquitiClientsContent,
  UbiquitiDeviceCard,
  UbiquitiDevicesContent,
  UbiquitiSiteAssociatedCard,
  UbiquitiSiteDevicesCard,
  UbiquitiSiteOverviewCard,
} from './components';
