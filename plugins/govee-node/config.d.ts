export interface Config {
  /**
   * Govee lights.
   */
  govee?: {
    /**
     * An API key for your Govee account, from the Govee Home app. Without it,
     * the plugin does nothing.
     * @visibility secret
     */
    apiKey?: string;

    /**
     * Where Govee's API is, for a fake one. An `http://` URL is allowed only
     * for this machine. The default is `https://openapi.api.govee.com`.
     * @visibility backend
     */
    apiUrl?: string;
  };
}
