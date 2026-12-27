/**
 * Identifies a site: the name of its console in config, and the site's
 * internal reference, such as `default`. Renaming a site does not change it.
 *
 * @public
 */
export interface UbiquitiSiteRef {
  console: string;
  site: string;
}

/** A UniFi site. @public */
export interface UbiquitiSite extends UbiquitiSiteRef {
  /** The name given in UniFi. */
  name: string;
}

/**
 * What a device mainly is. Each device is only one of these, even if it is,
 * for example, a router with a built-in switch.
 *
 * @public
 */
export type UbiquitiDeviceType = 'router' | 'switch' | 'access-point';

/** A router, switch or access point. @public */
export interface UbiquitiDevice extends UbiquitiSiteRef {
  /** UniFi's ID, which clients refer to in `uplinkDeviceId`. */
  id: string;
  type: UbiquitiDeviceType;
  macAddress: string;
  /** The name given in UniFi. */
  name: string;
  model: string;
  ipAddress?: string;
  /** As UniFi gives it, such as `ONLINE`, `OFFLINE` or `UPDATING`. */
  state: string;
  firmwareVersion?: string;
}

/** How a client is connected. `other` is one this plugin does not know. @public */
export type UbiquitiClientType =
  | 'wired'
  | 'wireless'
  | 'vpn'
  | 'teleport'
  | 'other';

/** A client that is connected now. @public */
export interface UbiquitiClient extends UbiquitiSiteRef {
  /** UniFi's ID. */
  id: string;
  name: string;
  type: UbiquitiClientType;
  /** Missing for VPN and Teleport clients. */
  macAddress?: string;
  ipAddress?: string;
  /** ISO 8601. */
  connectedAt?: string;
  /** The device it is connected to. Missing for VPN and Teleport clients. */
  uplinkDeviceId?: string;
}
