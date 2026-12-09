export interface Config {
  calendar?: {
    /**
     * The categories an event can have, e.g. `holiday`, `all-hands`,
     * `release` or `training`.
     *
     * @visibility frontend
     */
    categories?: Array<{
      /**
       * The category's id, stored on events.
       *
       * @visibility frontend
       */
      id: string;
      /**
       * The name shown for the category.
       *
       * @visibility frontend
       */
      label: string;
      /**
       * A CSS colour for the category's events, e.g. `#1d76db`.
       *
       * @visibility frontend
       */
      color?: string;
    }>;
  };
}
