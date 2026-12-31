export interface Config {
  /**
   * Who is told of changes to sensors and cameras. The permission policy uses the same
   * lists to say who may see them.
   */
  smartHome?: {
    /**
     * User or group entity refs whose members are told when a sensor measures something
     * else, or something happens at a camera.
     */
    admins?: string[];
    access?: {
      sensor?: {
        /**
         * User or group entity refs whose members are told when a sensor measures
         * something else.
         */
        readers?: string[];
      };
      camera?: {
        /**
         * User or group entity refs whose members are told when something happens at a
         * camera.
         */
        readers?: string[];
      };
    };
  };
}
