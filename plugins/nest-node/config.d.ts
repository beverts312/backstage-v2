export interface Config {
  /**
   * Nest thermostats.
   */
  nest?: {
    /**
     * The ID of your project in Google's Device Access Console. Without any of
     * the first four settings, the plugin does nothing.
     * @visibility backend
     */
    projectId?: string;

    /**
     * The OAuth client ID that the Device Access project uses.
     * @visibility backend
     */
    clientId?: string;

    /**
     * The secret of the OAuth client.
     * @visibility secret
     */
    clientSecret?: string;

    /**
     * The refresh token from linking your home.
     * @visibility secret
     */
    refreshToken?: string;

    /**
     * Google tells about changes through Pub/Sub. Without this, a state can be
     * 30 seconds old.
     */
    events?: {
      /**
       * A pull subscription, as `projects/<project>/subscriptions/<name>`.
       * Nothing else may use it.
       * @visibility backend
       */
      subscription: string;

      /**
       * The key file of a service account that may read the subscription. The
       * default is Google's application default credentials.
       * @visibility backend
       */
      keyFile?: string;
    };

    /**
     * What temperatures can be set to, through this plugin.
     */
    limits?: {
      /**
       * The default is 10, which is 50 °F.
       * @visibility backend
       */
      minCelsius?: number;

      /**
       * The default is 30, which is 86 °F.
       * @visibility backend
       */
      maxCelsius?: number;
    };

    /**
     * Where Google's APIs are, for a fake one. An `http://` URL is allowed only
     * for this machine.
     * @visibility backend
     */
    apiUrl?: string;
  };
}
