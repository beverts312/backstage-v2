export interface Config {
  /**
   * UniFi Protect.
   */
  protect?: {
    /**
     * The consoles whose Protect to read. With none, the plugin does nothing.
     * @visibility backend
     */
    consoles?: Array<{
      /**
       * The name of a console in `ubiquiti.consoles`, whose settings are used. With a
       * `host`, it is a name for that one instead. It is used in entity names.
       * @visibility backend
       */
      name: string;

      /**
       * For a console that isn't in `ubiquiti.consoles`: its IP address or host name,
       * with an optional port. A full `http://` URL is allowed only for this machine,
       * for a fake console.
       * @visibility backend
       */
      host?: string;

      /**
       * With `host`: the certificate to trust, as PEM. It is the console's own, or the
       * CA that issued it. Without it, the certificate must be one that Node.js already
       * trusts, and be for `host`.
       * @visibility backend
       */
      certificate?: string;

      /**
       * An API key for Protect. Required with `host`. Without it, the key in
       * `ubiquiti.consoles` is used. Make it as an admin who can only view.
       * @visibility secret
       */
      apiKey?: string;
    }>;
  };
}
