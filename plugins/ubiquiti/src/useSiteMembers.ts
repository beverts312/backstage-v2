import {
  Entity,
  parseEntityRef,
  RELATION_DEPENDENCY_OF,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  getUbiquitiSiteEntityRef,
  getUbiquitiSiteOf,
  isUbiquitiDevice,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import useAsync from 'react-use/lib/useAsync';

/** An entity associated with a site. */
export interface AssociatedEntity {
  ref: string;
  /** Undefined if it is not in the catalog. */
  entity?: Entity;
}

export interface SiteMembers {
  devices: Entity[];
  associated: AssociatedEntity[];
}

const titleOf = (entity: Entity) =>
  entity.metadata.title ?? entity.metadata.name;

/** Everything in the catalog that depends on a site, from its relations. */
export function useSiteMembers(siteEntity: Entity) {
  const catalogApi = useApi(catalogApiRef);
  const refs = [
    ...new Set(
      (siteEntity.relations ?? [])
        .filter(({ type }) => type === RELATION_DEPENDENCY_OF)
        .map(({ targetRef }) => targetRef),
    ),
  ];
  const siteRef = stringifyEntityRef(siteEntity);

  return useAsync(async (): Promise<SiteMembers> => {
    const { items } = refs.length
      ? await catalogApi.getEntitiesByRefs({
          entityRefs: refs,
          fields: ['kind', 'metadata', 'spec.type'],
        })
      : { items: [] };
    const devices: Entity[] = [];
    const associated: AssociatedEntity[] = [];
    refs.forEach((ref, i) => {
      const entity = items[i];
      const site = entity && getUbiquitiSiteOf(entity);
      if (
        entity &&
        site &&
        isUbiquitiDevice(entity) &&
        getUbiquitiSiteEntityRef(site) === siteRef
      ) {
        devices.push(entity);
      } else {
        associated.push({ ref, entity });
      }
    });
    devices.sort((a, b) => titleOf(a).localeCompare(titleOf(b)));
    const nameOf = ({ ref, entity }: AssociatedEntity) =>
      entity ? titleOf(entity) : parseEntityRef(ref).name;
    associated.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
    return { devices, associated };
    // The list is made anew on each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogApi, siteRef, refs.join()]);
}
