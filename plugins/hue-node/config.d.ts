export interface Config {
  /**
   * Philips Hue.
   */
  hue?: {
    /**
     * The Hue bridges to connect to. With none, the plugin does nothing.
     * @visibility backend
     */
    bridges?: Array<{
      /**
       * A name for the bridge, used in entity names, such as `home`.
       * @visibility backend
       */
      name: string;

      /**
       * The bridge's IP address or host name, with an optional port. A full
       * `http://` URL is allowed only for this machine, for the fake bridge.
       * @visibility backend
       */
      host: string;

      /**
       * The bridge's ID, 16 hexadecimal characters. The bridge's certificate
       * must be for this ID.
       * @visibility backend
       */
      bridgeId: string;

      /**
       * The certificate to trust, as PEM: the bridge's own, or the CA that
       * issued it. Needed for every bridge except a fake one over `http://`.
       * @visibility backend
       */
      certificate?: string;

      /**
       * The application key made when pairing with the bridge.
       * @visibility secret
       */
      applicationKey: string;
    }>;
  };
}
