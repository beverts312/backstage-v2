import {
  UbiquitiClient,
  UbiquitiDevice,
  UbiquitiSite,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';

/** A configured console. @public */
export interface UbiquitiConsole {
  name: string;
}

/**
 * The configured UniFi consoles. It only ever reads from them.
 *
 * Answers are shared by every plugin in the backend for a few seconds, so
 * asking often is cheap. Lists are always complete: if part of one can't be
 * read, the method throws.
 *
 * A console that can't be reached or refuses the API key gives a
 * `ServiceUnavailableError`. A console or site that does not exist is a
 * `NotFoundError`.
 *
 * @public
 */
export interface UbiquitiService {
  /** The configured consoles, or an empty list. */
  listConsoles(): UbiquitiConsole[];

  listSites(console: string): Promise<UbiquitiSite[]>;

  /**
   * The routers, switches and access points that a site has adopted. A device
   * that is none of these is left out.
   */
  listDevices(site: UbiquitiSiteRef): Promise<UbiquitiDevice[]>;

  /** The clients that are connected to a site now. */
  listClients(site: UbiquitiSiteRef): Promise<UbiquitiClient[]>;
}
