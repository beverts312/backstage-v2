export interface Config {
  /**
   * Places: buildings, rooms and yards in the catalog.
   */
  places?: {
    /**
     * The GitHub repo that places are in. It is read and changed with the
     * credentials in `integrations.github`. Without it, what is in a place can't
     * be changed in Backstage.
     */
    catalogRepo?: {
      /**
       * The repo's URL, such as `https://github.com/me/catalog`.
       * @visibility backend
       */
      url: string;

      /**
       * The default is `main`. Changes are committed to it, without a pull
       * request.
       * @visibility backend
       */
      branch?: string;

      /**
       * The folder of the places, which your catalog should have as a location.
       * The default is `places`.
       * @visibility backend
       */
      path?: string;
    };
  };
}
