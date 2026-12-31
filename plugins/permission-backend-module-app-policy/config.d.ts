export interface Config {
  global?: {
    storage?: {
      /**
       * User or group entity refs whose members may list, download, upload and
       * delete the objects of every S3 and Cloud Storage bucket in the catalog.
       * Nobody may by default.
       */
      admin?: string[];
    };
  };
  pages?: {
    /**
     * Group entity refs whose members may do anything with any page.
     */
    admins?: string[];
  };
  glossary?: {
    /**
     * Group entity refs whose members may create, change, delete and review
     * any glossary term.
     */
    admins?: string[];
  };
  calendar?: {
    /**
     * User or group entity refs whose members may create, change and delete
     * company calendar events. Every signed-in user may see them.
     */
    admins?: string[];
  };
  contacts?: {
    /**
     * User or group entity refs whose members may see contacts: the entities in
     * the namespace `contacts`. Hidden from everyone else.
     */
    readers?: string[];
    /**
     * User or group entity refs whose members may also change contacts, and
     * search for their social profiles.
     */
    admins?: string[];
  };
  devTools?: {
    /**
     * User or group entity refs whose members may use DevTools, which shows the
     * backend's config. Nobody may by default.
     */
    admins?: string[];
  };
  hue?: {
    /**
     * User or group entity refs whose members may control Philips Hue lights.
     * Every signed-in user may see their state.
     */
    admins?: string[];
  };
  govee?: {
    /**
     * User or group entity refs whose members may control Govee lights.
     * Every signed-in user may see their state.
     */
    admins?: string[];
  };
  kasa?: {
    /**
     * User or group entity refs whose members may control Kasa devices, except
     * those with `kasa.beverts312.io/protected`. Every signed-in user may see
     * their state.
     */
    admins?: string[];
  };
  media?: {
    /**
     * User or group entity refs whose members may see, edit and manage every
     * media asset, whatever its own `access` says.
     */
    admins?: string[];
  };
  nest?: {
    /**
     * User or group entity refs whose members may control Nest thermostats.
     * Every signed-in user may see their state.
     */
    admins?: string[];
  };
  places?: {
    /**
     * User or group entity refs whose members may say in which place something
     * is. Who may see places is up to the catalog's permissions.
     */
    admins?: string[];
  };
  ring?: {
    /**
     * User or group entity refs whose members may see the events of Ring doorbells
     * and cameras, and whether those are online. Events show when someone is home.
     */
    readers?: string[];
    /**
     * User or group entity refs whose members may also see snapshots and live
     * video, export recordings, and link the Ring account.
     */
    admins?: string[];
  };
  security?: {
    /**
     * User or group entity refs whose members may see the findings, CVEs and
     * exemptions of every entity. Owners may always see their own entities'.
     */
    readers?: string[];
    /**
     * User or group entity refs whose members may also manage policies, and
     * request and approve exemptions for any entity.
     */
    admins?: string[];
  };
  sensors?: {
    /**
     * User or group entity refs whose members may see what sensors measure.
     */
    readers?: string[];
    /**
     * User or group entity refs whose members may too, and will be allowed what
     * is added later.
     */
    admins?: string[];
  };
  smartHome?: {
    /**
     * User or group entity refs whose members may see and control every smart home
     * device, with what sensors measure and the video of cameras.
     */
    admins?: string[];
    /**
     * Who else may do what, for the devices of every vendor. Anyone signed in may see
     * lights, switches and thermostats.
     */
    access?: {
      light?: {
        /** User or group entity refs whose members may control lights. */
        controllers?: string[];
      };
      switch?: {
        /**
         * User or group entity refs whose members may switch plugs, outlets and
         * switches, except the protected ones.
         */
        controllers?: string[];
      };
      thermostat?: {
        /** User or group entity refs whose members may control thermostats. */
        controllers?: string[];
      };
      sensor?: {
        /**
         * User or group entity refs whose members may see what sensors measure.
         * Motion shows when someone is home.
         */
        readers?: string[];
      };
      camera?: {
        /**
         * User or group entity refs whose members may see whether cameras are online,
         * and their events. Those show when someone is home.
         */
        readers?: string[];
        /**
         * User or group entity refs whose members may see snapshots and live video.
         * To see events too, they also have to be readers.
         */
        viewers?: string[];
      };
    };
  };
  temporal?: {
    /**
     * User or group entity refs whose members may see Temporal namespaces,
     * workflow runs and schedules.
     */
    readers?: string[];
    /**
     * User or group entity refs whose members may also see the inputs and
     * results of workflow runs, and pause, unpause and trigger schedules.
     */
    admins?: string[];
  };
  ubiquiti?: {
    /**
     * User or group entity refs whose members may see the live status of the
     * devices on a UniFi site, and the clients that are connected to it.
     */
    readers?: string[];
    /**
     * User or group entity refs whose members may see connected clients,
     * import them into the catalog and associate entities with a site.
     */
    admins?: string[];
  };
}
