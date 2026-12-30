export interface Config {
  /**
   * Sensors that measure temperature, humidity, light, motion, open doors
   * and windows, and water leaks.
   */
  sensors?: {
    /**
     * User or group entity refs whose members are told when a reading changes,
     * like `admins`. The permission policy lets them see readings.
     */
    readers?: string[];
    /**
     * User or group entity refs whose members are told when a reading changes.
     */
    admins?: string[];
    /**
     * How old a reading may be before it is stale, so no longer says how a room
     * is now. Longer than vendors take to confirm readings. 2 hours by default.
     */
    staleAfter?: import('@backstage/types').HumanDuration | string;
  };
}
