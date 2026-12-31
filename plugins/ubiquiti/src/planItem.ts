import { PlanLayerItem } from '@beverts312/backstage-plugin-places-react';
import {
  UBIQUITI_CONSOLE_ANNOTATION,
  UBIQUITI_DEVICE_MAC_ANNOTATION,
  UBIQUITI_SITE_REFERENCE_ANNOTATION,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';

/** The device that something on a floor plan is, if it is a router, switch or access point. */
export function getItemDevice(
  item: PlanLayerItem,
): { site: UbiquitiSiteRef; macAddress: string } | undefined {
  const {
    [UBIQUITI_CONSOLE_ANNOTATION]: console,
    [UBIQUITI_SITE_REFERENCE_ANNOTATION]: site,
    [UBIQUITI_DEVICE_MAC_ANNOTATION]: macAddress,
  } = item.annotations ?? {};
  return console && site && macAddress
    ? { site: { console, site }, macAddress }
    : undefined;
}
