import {
  Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { InputError } from '@backstage/errors';
import { UBIQUITI_SITE_ANNOTATION } from './constants';
import { UbiquitiDevice, UbiquitiSiteRef } from './types';

/**
 * The name of a site's entity. It stays the same when the site is renamed.
 *
 * @public
 */
export function getUbiquitiSiteEntityName(site: UbiquitiSiteRef): string {
  return `ubiquiti-site-${site.console}-${site.site}`;
}

/** The ref of a site's entity. @public */
export function getUbiquitiSiteEntityRef(site: UbiquitiSiteRef): string {
  return stringifyEntityRef({
    kind: 'Resource',
    name: getUbiquitiSiteEntityName(site),
  });
}

/**
 * The name of a device's entity. It stays the same when the device is renamed.
 *
 * @public
 */
export function getUbiquitiDeviceEntityName(
  device: Pick<UbiquitiDevice, 'type' | 'macAddress'>,
): string {
  return `ubiquiti-${device.type}-${device.macAddress.replace(/:/g, '')}`;
}

/**
 * The full ref of the site that an entity says it belongs to, in its
 * `ubiquiti.beverts312.io/site` annotation. Throws an `InputError` if it is
 * not the ref of a `Resource`.
 *
 * @public
 */
export function getAnnotatedUbiquitiSite(entity: Entity): string | undefined {
  const value = entity.metadata.annotations?.[UBIQUITI_SITE_ANNOTATION];
  if (value === undefined) {
    return undefined;
  }
  let ref;
  try {
    ref = parseEntityRef(value, { defaultKind: 'Resource' });
  } catch {
    throw new InputError(`'${value}' is not an entity ref`);
  }
  if (ref.kind.toLocaleLowerCase('en-US') !== 'resource') {
    throw new InputError(`'${value}' is not the ref of a site`);
  }
  return stringifyEntityRef(ref);
}
