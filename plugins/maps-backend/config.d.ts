export interface Config {
  maps?: {
    /**
     * The page with everything on one map.
     */
    javascript?: {
      /**
       * A key for the Maps JavaScript API. It is in the frame with the map, which everyone can
       * open, so limit it to that API and to the URL of the backend.
       */
      apiKey: string;
    };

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

      /**
       * Where Google's Geocoding API is, for a fake one. An `http://` URL is allowed only
       * for this machine.
       * @visibility backend
       */
      apiUrl?: string;
    };
  };
}
