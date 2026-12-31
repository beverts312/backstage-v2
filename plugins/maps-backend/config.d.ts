export interface Config {
  maps?: {
    /**
     * Finds the coordinates of addresses. Without it, nothing has any.
     */
    geocoding?: {
      /**
       * A key for the Geocoding API. It can't be limited to the URL of the app, so it must never
       * reach the browser.
       * @visibility secret
       */
      apiKey: string;
    };
  };
}
