export interface Config {
  /**
   * Ring doorbells and cameras.
   */
  ring?: {
    /**
     * The client ID of your private app in Ring's developer portal. Without any
     * of the first four settings, the plugin does nothing.
     * @visibility backend
     */
    clientId?: string;

    /**
     * The client secret of the app.
     * @visibility secret
     */
    clientSecret?: string;

    /**
     * The HMAC signing key of the app.
     * @visibility secret
     */
    hmacKey?: string;

    /**
     * Encrypts Ring's tokens in the database. Any text of at least 32 characters,
     * such as from `openssl rand -base64 32`. After changing it, the account has
     * to be linked again.
     * @visibility secret
     */
    tokenKey?: string;

    /**
     * Where Ring's APIs are, for a fake one. An `http://` URL is allowed only for
     * this machine.
     * @visibility backend
     */
    apiUrl?: string;
  };
}
