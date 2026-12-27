export interface Config {
  /**
   * Ubiquiti UniFi.
   */
  ubiquiti?: {
    /**
     * The UniFi consoles to read. With none, the plugin does nothing.
     * @visibility backend
     */
    consoles?: Array<{
      /**
       * A name for the console, used in entity names, such as `home`.
       * @visibility backend
       */
      name: string;

      /**
       * The console's IP address or host name, with an optional port. A full
       * `http://` URL is allowed only for this machine, for a fake console.
       * @visibility backend
       */
      host: string;

      /**
       * The certificate to trust, as PEM: the console's own, or the CA that
       * issued it. Without it, the certificate must be one that Node.js
       * already trusts, and be for `host`.
       * @visibility backend
       */
      certificate?: string;

      /**
       * An API key of the UniFi Network application. Make it as an admin who
       * can only view.
       * @visibility secret
       */
      apiKey: string;
    }>;

    /**
     * The GitHub repo with your catalog's entities. It is read and changed
     * with the credentials in `integrations.github`.
     */
    catalogRepo?: {
      /**
       * The repo's URL, such as `https://github.com/me/catalog`.
       * @visibility backend
       */
      url: string;

      /**
       * The default is `main`.
       * @visibility backend
       */
      branch?: string;

      /**
       * The folder that imported clients go in, which your catalog should
       * have as a location. The default is `ubiquiti`.
       * @visibility backend
       */
      path?: string;

      /**
       * The folder with a file for each site, which lists the entities that
       * are associated with it but can't be annotated. The default is
       * `ubiquiti-associations`.
       * @visibility backend
       */
      associationsPath?: string;
    };
  };
}
