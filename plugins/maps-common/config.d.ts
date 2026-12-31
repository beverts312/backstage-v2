export interface Config {
  maps?: {
    contacts?: {
      /**
       * Whether to show contacts on maps, which sends their locations to Google. The default is
       * `false`.
       * @visibility frontend
       */
      enabled?: boolean;
    };
  };
}
