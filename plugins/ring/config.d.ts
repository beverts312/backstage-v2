export interface Config {
  /**
   * Ring doorbells and cameras.
   */
  ring?: {
    /**
     * Live video.
     */
    live?: {
      /**
       * STUN servers, which tell the browser its public address, so that Ring finds it. They
       * learn the address of who watches. Defaults to `stun:stun.l.google.com:19302`, which
       * Ring recommends. With an empty list, none is asked.
       * @deepVisibility frontend
       */
      stunServers?: string[];
    };
  };
}
