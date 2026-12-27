import {
  ANNOTATION_LOCATION,
  ANNOTATION_ORIGIN_LOCATION,
  Entity,
} from '@backstage/catalog-model';
import {
  getUbiquitiDeviceEntityName,
  getUbiquitiSiteEntityName,
  getUbiquitiSiteEntityRef,
  UBIQUITI_CONSOLE_ANNOTATION,
  UBIQUITI_DEVICE_MAC_ANNOTATION,
  UBIQUITI_SITE_REFERENCE_ANNOTATION,
  UbiquitiDevice,
  UbiquitiSite,
} from '@beverts312/backstage-plugin-ubiquiti-common';

/** A site and its devices. */
export interface SiteInventory {
  site: UbiquitiSite;
  devices: UbiquitiDevice[];
}

/**
 * The entities for a site and its devices. They say what there is, not its
 * state or address, so everyday changes on the network don't change them.
 */
export function toEntities(
  { site, devices }: SiteInventory,
  options: {
    owner: string;
    /** The refs of other entities that belong to the site. */
    associated: string[];
  },
): Entity[] {
  const { owner, associated } = options;
  const location = `ubiquiti:${site.console}`;
  const resource = (entity: {
    name: string;
    title: string;
    description?: string;
    annotations?: Record<string, string>;
    spec: { type: string; dependsOn?: string[]; dependencyOf?: string[] };
  }): Entity => ({
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Resource',
    metadata: {
      name: entity.name,
      title: entity.title.trim() || entity.name,
      ...(entity.description && { description: entity.description }),
      annotations: {
        [ANNOTATION_LOCATION]: location,
        [ANNOTATION_ORIGIN_LOCATION]: location,
        [UBIQUITI_CONSOLE_ANNOTATION]: site.console,
        [UBIQUITI_SITE_REFERENCE_ANNOTATION]: site.site,
        ...entity.annotations,
      },
    },
    spec: { ...entity.spec, owner },
  });
  return [
    resource({
      name: getUbiquitiSiteEntityName(site),
      title: site.name,
      spec: {
        type: 'ubiquiti-site',
        ...(associated.length && { dependencyOf: associated }),
      },
    }),
    ...devices.map(device =>
      resource({
        name: getUbiquitiDeviceEntityName(device),
        title: device.name,
        description: device.model,
        annotations: { [UBIQUITI_DEVICE_MAC_ANNOTATION]: device.macAddress },
        spec: {
          type: `ubiquiti-${device.type}`,
          dependsOn: [getUbiquitiSiteEntityRef(site)],
        },
      }),
    ),
  ];
}
