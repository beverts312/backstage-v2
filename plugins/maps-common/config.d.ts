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
    media?: {
      /**
       * Whether to show media assets on maps, which sends the coordinates of where they were
       * recorded to Google. The default is `false`.
       * @visibility frontend
       */
      enabled?: boolean;
    };
  };
}
