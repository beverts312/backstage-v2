import {
  UbiquitiClientType,
  UbiquitiConnectedClient,
} from '@beverts312/backstage-plugin-ubiquiti-common';

export const CLIENT_TYPES: Record<UbiquitiClientType, string> = {
  wired: 'Wired',
  wireless: 'Wireless',
  vpn: 'VPN',
  teleport: 'Teleport',
  other: 'Other',
};

/** A client that can be imported, which always has a MAC address. */
export type ImportableClient = UbiquitiConnectedClient & { macAddress: string };

const canHaveEntity = (
  client: UbiquitiConnectedClient,
): client is ImportableClient =>
  client.macAddress !== undefined &&
  (client.type === 'wired' || client.type === 'wireless');

/** Whether a client can be imported, as far as is known here. */
export const isImportable = (
  client: UbiquitiConnectedClient,
): client is ImportableClient =>
  canHaveEntity(client) && client.catalog.status === 'not-in-catalog';

/** Why a client that is not in the catalog can never be. */
export const whyNever = (client: UbiquitiConnectedClient) =>
  canHaveEntity(client)
    ? undefined
    : `${CLIENT_TYPES[client.type]} clients can't be imported`;

export interface ClientFilter {
  search: string;
  /** A client type, or empty for all. */
  type: string;
  /** The ref of a device, or empty for all. */
  device: string;
  /** A catalog status, or empty for all. */
  catalog: string;
}

export const NO_FILTER: ClientFilter = {
  search: '',
  type: '',
  device: '',
  catalog: '',
};

export function filterClients(
  clients: UbiquitiConnectedClient[],
  filter: ClientFilter,
): UbiquitiConnectedClient[] {
  const search = filter.search.trim().toLocaleLowerCase('en-US');
  return clients.filter(
    client =>
      (!filter.type || client.type === filter.type) &&
      (!filter.device || client.deviceRef === filter.device) &&
      (!filter.catalog || client.catalog.status === filter.catalog) &&
      [
        client.name,
        client.ipAddress,
        client.macAddress,
        client.catalog.entityRef,
      ].some(text => text?.toLocaleLowerCase('en-US').includes(search)),
  );
}
