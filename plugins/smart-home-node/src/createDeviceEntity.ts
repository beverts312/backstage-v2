import {
  ANNOTATION_LOCATION,
  ANNOTATION_ORIGIN_LOCATION,
  Entity,
} from '@backstage/catalog-model';
import {
  DEVICE_API_VERSION,
  DEVICE_CAPABILITIES,
  DEVICE_KIND,
  DeviceDescription,
  getDeviceSpec,
} from '@beverts312/backstage-plugin-smart-home-common';
import { createHash } from 'crypto';

/** @public */
export interface DeviceEntityOptions {
  /** The `metadata.name`. It has to stay the same when the device is renamed. */
  entityName: string;
  /** The ID of the provider that connects to it, such as `ring`. */
  provider: string;
  /** Who makes it, such as `Ring`. Leave it out if that isn't known. */
  vendor?: string;
  /** The same as the provider says in `listDevices`. */
  device: DeviceDescription;
  /** Entity ref. */
  owner: string;
  /** Where it is from, for the location annotations, such as `ring:account`. */
  location: string;
  description?: string;
  /** Refs of devices, or of other entities with their kind. */
  dependsOn?: string[];
  /** More annotations, such as the vendor's own. */
  annotations?: Record<string, string>;
}

/**
 * An entity name for a device whose ID can't be in one, such as as it is long or
 * differs by upper and lower case. It has a hash of the ID instead.
 *
 * @public
 */
export function toDeviceEntityName(prefix: string, deviceId: string): string {
  const hash = createHash('sha256').update(deviceId).digest('hex');
  return `${prefix}-${hash.slice(0, 12)}`;
}

/**
 * The `Device` entity for what a vendor says of a device. Everyone who can read the
 * catalog sees it, so it says what there is, and not its state.
 *
 * @throws If it would not be valid. The error names the fields.
 * @public
 */
export function createDeviceEntity(options: DeviceEntityOptions): Entity {
  const { device, entityName, location, description } = options;
  const { capabilities, deviceId, model, name, type } = device;
  const measures = capabilities.sensor?.measures;
  const dependsOn = [...new Set(options.dependsOn)].sort();
  const entity: Entity = {
    apiVersion: DEVICE_API_VERSION,
    kind: DEVICE_KIND,
    metadata: {
      name: entityName,
      title: name.trim() || entityName,
      ...(description && { description }),
      annotations: {
        ...options.annotations,
        [ANNOTATION_LOCATION]: location,
        [ANNOTATION_ORIGIN_LOCATION]: location,
      },
    },
    spec: {
      type,
      owner: options.owner,
      provider: options.provider,
      deviceId,
      ...(options.vendor && { vendor: options.vendor }),
      ...(model && { model }),
      capabilities: DEVICE_CAPABILITIES.filter(key => capabilities[key]),
      ...(measures && { measures }),
      ...(dependsOn.length && { dependsOn }),
    },
  };
  const result = getDeviceSpec(entity);
  if (!result?.success) {
    throw new TypeError(
      `Invalid device '${entityName}': ${result?.errors.join('; ')}`,
    );
  }
  return entity;
}
