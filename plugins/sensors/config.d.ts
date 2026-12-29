export interface Config {
  sensors?: {
    /**
     * The unit to show temperatures in. `celsius` by default.
     *
     * @visibility frontend
     */
    temperatureUnit?: 'celsius' | 'fahrenheit';
  };
}
