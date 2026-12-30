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

    /**
     * How recordings are copied to buckets.
     */
    export?: {
      /**
       * The entity ref of the bucket that is chosen at first, such as
       * `resource:default/recordings`. People can choose any other that is in the
       * catalog.
       */
      bucket?: string;
      /**
       * The folder in the bucket that is filled in at first, such as `home/cameras`, or `/`
       * for the top of the bucket. Each device gets a folder in it. Defaults to `ring`.
       */
      folder?: string;
    };
  };
}
