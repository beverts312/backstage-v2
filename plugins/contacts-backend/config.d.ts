export interface Config {
  /**
   * Contacts: people in the catalog who can't sign in.
   */
  contacts?: {
    /**
     * The GitHub repo that contacts are in. It is read and changed with the
     * credentials in `integrations.github`. Without it, contacts can't be changed
     * in Backstage.
     */
    catalogRepo?: {
      /**
       * The repo's URL, such as `https://github.com/me/catalog`.
       * @visibility backend
       */
      url: string;

      /**
       * The default is `main`. Contacts are committed to it, without a pull
       * request.
       * @visibility backend
       */
      branch?: string;

      /**
       * The folder of the contacts, which your catalog should have as a location.
       * The default is `contacts`.
       * @visibility backend
       */
      path?: string;
    };
  };
}
