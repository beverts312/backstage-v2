export interface Config {
  /**
   * Ring doorbells and cameras.
   */
  ring?: {
    /**
     * User or group entity refs whose members are told when the account is linked, or an
     * export is done. The permission policy lets them do both.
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

  /**
   * Who is told when something happens at a camera. The permission policy uses the same
   * lists to say who may see it.
   */
  smartHome?: {
    /** User or group entity refs. */
    admins?: string[];
    access?: {
      camera?: {
        /** User or group entity refs. */
        readers?: string[];
      };
    };
  };
}
