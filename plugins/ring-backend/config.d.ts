export interface Config {
  /**
   * Ring doorbells and cameras.
   */
  ring?: {
    /**
     * User or group entity refs whose members are told when something happens, like
     * `admins`. The permission policy lets them see it.
     */
    readers?: string[];
    /**
     * User or group entity refs whose members are told when something happens.
     */
    admins?: string[];
  };
}
