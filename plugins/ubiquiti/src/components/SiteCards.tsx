import { Entity } from '@backstage/catalog-model';
import { EntityRefLink, useEntity } from '@backstage/plugin-catalog-react';
import { Text } from '@backstage/ui';
import {
  getUbiquitiSiteOf,
  isUbiquitiSite,
  UBIQUITI_DEVICE_MAC_ANNOTATION,
  UbiquitiDeviceType,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { ReactNode } from 'react';
import { DeviceStatuses, useDeviceStatuses } from '../useDeviceStatuses';
import { useSiteMembers } from '../useSiteMembers';
import {
  CatalogError,
  DEVICE_TYPES,
  DeviceState,
  InfoCard,
  LIST,
  LIST_ITEM,
  loading,
  Rows,
  StatusError,
} from './parts';

const typeOf = (entity: Entity) =>
  String(entity.spec?.type).replace('ubiquiti-', '') as UbiquitiDeviceType;

function consoleStatus({ devices, error }: DeviceStatuses): ReactNode {
  if (devices) {
    return <Text color="success">Connected</Text>;
  }
  return error ? undefined : loading;
}

function Overview(props: { entity: Entity; site: UbiquitiSiteRef }) {
  const statuses = useDeviceStatuses(props.site);
  const { value: members, error } = useSiteMembers(props.entity);

  const count = (type: UbiquitiDeviceType) => {
    if (!members) {
      return error ? undefined : loading;
    }
    const devices = members.devices.filter(device => typeOf(device) === type);
    const down = devices.filter(({ metadata }) => {
      const mac = metadata.annotations![UBIQUITI_DEVICE_MAC_ANNOTATION];
      return statuses.devices?.get(mac)?.state === 'OFFLINE';
    });
    return down.length
      ? `${devices.length} (${down.length} offline)`
      : devices.length;
  };

  return (
    <InfoCard title="UniFi site">
      {statuses.error && <StatusError error={statuses.error} />}
      {error && <CatalogError error={error} />}
      <Rows
        rows={[
          ['Console', props.site.console],
          ['Console status', consoleStatus(statuses)],
          ...Object.entries(DEVICE_TYPES).map(
            ([type, [, plural]]): [string, ReactNode] => [
              plural,
              count(type as UbiquitiDeviceType),
            ],
          ),
          [
            'Associated entities',
            members?.associated.length ?? (error ? undefined : loading),
          ],
        ]}
      />
    </InfoCard>
  );
}

/**
 * Entity page card with how many devices a UniFi site has, and whether its
 * console can be reached. Renders nothing for other entities.
 *
 * @public
 */
export function UbiquitiSiteOverviewCard() {
  const { entity } = useEntity();
  const site = getUbiquitiSiteOf(entity);
  return site && isUbiquitiSite(entity) ? (
    <Overview entity={entity} site={site} />
  ) : null;
}

function Devices(props: { entity: Entity; site: UbiquitiSiteRef }) {
  const statuses = useDeviceStatuses(props.site);
  const { value: members, error } = useSiteMembers(props.entity);
  let body: ReactNode = loading;
  if (error) {
    body = <CatalogError error={error} />;
  } else if (members?.devices.length === 0) {
    body = (
      <Text color="secondary">
        This site has no routers, switches or access points.
      </Text>
    );
  } else if (members) {
    body = (
      <ul style={LIST}>
        {members.devices.map(device => (
          <li key={device.metadata.name} style={LIST_ITEM}>
            <span>
              <EntityRefLink entityRef={device} hideIcon />
              <Text as="p" variant="body-small" color="secondary">
                {[
                  DEVICE_TYPES[typeOf(device)]?.[0],
                  device.metadata.description,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </Text>
            </span>
            <DeviceState
              statuses={statuses}
              macAddress={
                device.metadata.annotations![UBIQUITI_DEVICE_MAC_ANNOTATION]
              }
            />
          </li>
        ))}
      </ul>
    );
  }
  return <InfoCard title="Devices">{body}</InfoCard>;
}

/**
 * Entity page card with the routers, switches and access points of a UniFi
 * site, and their live status. Renders nothing for other entities.
 *
 * @public
 */
export function UbiquitiSiteDevicesCard() {
  const { entity } = useEntity();
  const site = getUbiquitiSiteOf(entity);
  return site && isUbiquitiSite(entity) ? (
    <Devices entity={entity} site={site} />
  ) : null;
}

function Associated(props: { entity: Entity }) {
  const { value: members, error } = useSiteMembers(props.entity);
  let body: ReactNode = loading;
  if (error) {
    body = <CatalogError error={error} />;
  } else if (members?.associated.length === 0) {
    body = (
      <Text color="secondary">
        No other entities are associated with this site.
      </Text>
    );
  } else if (members) {
    body = (
      <ul style={LIST}>
        {members.associated.map(({ ref, entity }) => (
          <li key={ref} style={LIST_ITEM}>
            {entity ? (
              <>
                <EntityRefLink entityRef={entity} />
                <Text color="secondary">
                  {String(entity.spec?.type ?? entity.kind)}
                </Text>
              </>
            ) : (
              <>
                <Text>{ref}</Text>
                <Text color="warning">Not in the catalog</Text>
              </>
            )}
          </li>
        ))}
      </ul>
    );
  }
  return <InfoCard title="Associated entities">{body}</InfoCard>;
}

/**
 * Entity page card with the other entities that belong to a UniFi site. One
 * that is no longer in the catalog is shown as missing. Renders nothing for
 * other entities.
 *
 * @public
 */
export function UbiquitiSiteAssociatedCard() {
  const { entity } = useEntity();
  return isUbiquitiSite(entity) ? <Associated entity={entity} /> : null;
}
