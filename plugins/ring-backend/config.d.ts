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
     * What the export of recordings starts with. People can choose something else.
     */
    export?: {
      /**
       * The entity ref of a bucket on S3 or Cloud Storage, or of a file system in
       * `storage.mounts`, such as `resource:default/recordings`.
       */
      bucket?: string;
      /**
       * The folder in it, such as `home/cameras`, or `/` for the top. For a file system,
       * that is without the path where it is mounted. Each device gets a folder in it. Defaults to `ring`.
       */
      folder?: string;
    };
  };
}
