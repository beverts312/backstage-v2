export interface Config {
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
