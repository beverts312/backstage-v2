export interface Config {
  maps?: {
    people?: {
      /**
       * Whether to show people on maps, which sends their locations to Google. The default is
       * `false`.
       * @visibility frontend
       */
      enabled?: boolean;
    };
  };
}
