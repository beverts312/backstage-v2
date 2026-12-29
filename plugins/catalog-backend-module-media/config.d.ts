import { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';

export interface Config {
  media?: {
    /**
     * Folders to scan for media files, which become assets in the catalog.
     */
    ingest?: Array<{
      /**
       * Names the scan, with only a-z, 0-9 and -. With another one, its assets are
       * removed and added again.
       */
      id: string;

      /**
       * The store to scan. It has to be in `media.stores`.
       */
      store: string;

      /**
       * The folder to scan, at any depth. The default is the whole store.
       */
      path?: string;

      /**
       * `folder` makes one asset of the files in each folder. `flat` makes one of the
       * files whose names start the same, such as beach.mov and beach.proxy.mp4.
       */
      layout: 'folder' | 'flat';

      /**
       * For what the YAML of an asset doesn't say.
       */
      defaults: {
        /** An entity ref of a group or user. */
        owner: string;
        /** An entity ref of a system. */
        system?: string;
        /** Without `readers`, everyone who is signed in can see new assets. */
        access?: {
          readers?: string[];
          editors?: string[];
          admins?: string[];
        };
      };

      /**
       * Where to write YAML for the assets that are found. Without it, nothing is
       * written.
       */
      writeTo?:
        | {
            /** Beside the files. */
            type: 'sidecar';
          }
        | {
            /** In a folder of a store in `media.stores`. */
            type: 'store';
            store: string;
            path: string;
          }
        | {
            /**
             * In a repo on GitHub, with `integrations.github`. It has to be in
             * `catalog.locations` too.
             */
            type: 'git';
            url: string;
            /** The folder in the repo. */
            path: string;
            /** The default is `main`. */
            branch?: string;
          };

      /**
       * What to have made of files that lack it, by the worker in
       * `temporal/media-worker`. Needs `temporal.connections`. The default is nothing.
       */
      derive?: {
        /** A JPEG, for video and images. */
        thumbnail?: boolean;
        /** An MP4 for video, or an M4A for audio. */
        proxy?: boolean;
      };

      /**
       * How often to scan. The default is every 30 minutes.
       */
      schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
    }>;
  };
}
