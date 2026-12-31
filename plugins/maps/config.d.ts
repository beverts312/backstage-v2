export interface Config {
  /**
   * Google Maps. Without keys, no map shows and nothing is sent to Google.
   */
  maps?: {
    /**
     * Maps on entity pages.
     */
    embed?: {
      /**
       * A key for the Maps Embed API. Everyone who opens the app can read it, so limit it to
       * that API and to the URL of the app.
       * @visibility frontend
       */
      apiKey: string;
    };

    /**
     * The page with everything on one map.
     */
    javascript?: {
      /**
       * A key for the Maps JavaScript API. Everyone who opens the app can read it, so limit it
       * to that API and to the URL of the app.
       * @visibility frontend
       */
      apiKey: string;

      /**
       * The ID of a map in Google Cloud, which its markers need.
       * @visibility frontend
       */
      mapId: string;
    };

    /**
     * Finds the coordinates of addresses, in the backend.
     */
    geocoding?: {
      /**
       * A key for the Geocoding API. It can't be limited to the URL of the app, so it must never
       * reach the browser.
       * @visibility secret
       */
      apiKey: string;
    };

    contacts?: {
      /**
       * Whether to show contacts on maps, which sends their locations to Google. The default is
       * `false`.
       * @visibility frontend
       */
      enabled?: boolean;
    };
  };
}
