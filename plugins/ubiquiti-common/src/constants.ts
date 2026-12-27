/** The ID of the Ubiquiti plugin. @public */
export const UBIQUITI_PLUGIN_ID = 'ubiquiti';

/** The ref of the site entity that an entity belongs to. @public */
export const UBIQUITI_SITE_ANNOTATION = 'ubiquiti.beverts312.io/site';

/**
 * The MAC address of the client that an entity stands for, as
 * `normalizeMacAddress` writes it.
 *
 * @public
 */
export const UBIQUITI_CLIENT_MAC_ANNOTATION =
  'ubiquiti.beverts312.io/client-mac';

/**
 * On a site or device: the name of its console in config.
 *
 * @public
 */
export const UBIQUITI_CONSOLE_ANNOTATION = 'ubiquiti.beverts312.io/console';

/**
 * On a site or device: UniFi's internal reference for the site, such as
 * `default`.
 *
 * @public
 */
export const UBIQUITI_SITE_REFERENCE_ANNOTATION =
  'ubiquiti.beverts312.io/site-reference';

/** On a router, switch or access point: its MAC address. @public */
export const UBIQUITI_DEVICE_MAC_ANNOTATION =
  'ubiquiti.beverts312.io/device-mac';
