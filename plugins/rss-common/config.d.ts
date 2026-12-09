export interface Config {
  /** Configuration for the rss plugin. */
  rss?: {
    /**
     * How long a fetched feed is served from cache before it is fetched again.
     * @default 15
     */
    cacheTtlMinutes?: number;

    /**
     * Allow feeds to resolve to loopback, private and link-local addresses.
     * Only for local development and tests, never in production.
     * @default false
     */
    allowPrivateNetworks?: boolean;

    /** The feeds users can show. Only these URLs are ever fetched. */
    feeds?: Array<{
      /** Stable id used by the API and the home page widget. */
      id: string;
      /** Name shown in the UI. */
      title: string;
      /** RSS 2.0 or Atom feed URL (http or https). */
      url: string;
    }>;
  };
}
