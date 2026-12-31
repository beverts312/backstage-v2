export interface Config {
  smartHome?: {
    /**
     * The unit to show what sensors measure in. By default that of the thermostat, if the
     * device is also one, or else `celsius`.
     *
     * @visibility frontend
     */
    temperatureUnit?: 'celsius' | 'fahrenheit';
    /**
     * Live video of cameras.
     */
    live?: {
      /**
       * STUN servers, which tell the browser its public address, so that the camera's vendor
       * finds it. They learn the address of who watches. Defaults to
       * `stun:stun.l.google.com:19302`. With an empty list, none is asked.
       * @deepVisibility frontend
       */
      stunServers?: string[];
    };
  };
}
