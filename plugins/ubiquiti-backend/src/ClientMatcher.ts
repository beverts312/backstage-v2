import {
  AuthService,
  BackstageCredentials,
} from '@backstage/backend-plugin-api';
import { CATALOG_FILTER_EXISTS } from '@backstage/catalog-client';
import { stringifyEntityRef } from '@backstage/catalog-model';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  getUbiquitiDeviceEntityName,
  normalizeMacAddress,
  UBIQUITI_CLIENT_MAC_ANNOTATION,
  UbiquitiClient,
  UbiquitiClientCatalogStatus,
  UbiquitiDevice,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { UbiquitiAssociation } from '@beverts312/backstage-plugin-ubiquiti-node';
import { CatalogRepoReader, CatalogRepoState } from './CatalogRepoReader';

const REF_FIELDS = ['kind', 'metadata.name', 'metadata.namespace'];

/** The entities that say in an annotation which client they are. */
export async function findAnnotatedEntities(
  catalog: CatalogService,
  credentials: BackstageCredentials,
): Promise<Array<{ macAddress: string; ref: string }>> {
  const { items } = await catalog.getEntities(
    {
      filter: {
        [`metadata.annotations.${UBIQUITI_CLIENT_MAC_ANNOTATION}`]:
          CATALOG_FILTER_EXISTS,
      },
      fields: [...REF_FIELDS, 'metadata.annotations'],
    },
    { credentials },
  );
  return items.flatMap(entity => {
    const macAddress = normalizeMacAddress(
      entity.metadata.annotations?.[UBIQUITI_CLIENT_MAC_ANNOTATION] ?? '',
    );
    return macAddress ? { macAddress, ref: stringifyEntityRef(entity) } : [];
  });
}

export interface ClientMatch {
  /** The entity of the device the client is connected to. */
  deviceRef?: string;
  catalog: UbiquitiClientCatalogStatus;
}

/** Finds what the catalog and the catalog repo have for connected clients. */
export class ClientMatcher {
  constructor(
    private readonly options: {
      auth: AuthService;
      catalog: CatalogService;
      catalogRepo: CatalogRepoReader;
    },
  ) {}

  /**
   * One match for each client, in the same order. Refs are only of entities
   * that `credentials` may read.
   */
  async match(options: {
    site: UbiquitiSiteRef;
    clients: UbiquitiClient[];
    devices: UbiquitiDevice[];
    credentials: BackstageCredentials;
  }): Promise<ClientMatch[]> {
    const { site, clients, devices, credentials } = options;
    const repoState = await this.options.catalogRepo.read();
    const associations = associationsOf(repoState, site);
    const entityRefs = await this.findEntities(associations ?? []);
    const deviceRefs = new Map(
      devices.map(device => [
        device.id,
        stringifyEntityRef({
          kind: 'Resource',
          name: getUbiquitiDeviceEntityName(device),
        }),
      ]),
    );

    const refsOf = (client: UbiquitiClient) =>
      entityRefs.get(client.macAddress ?? '') ?? [];
    const deviceRefOf = (client: UbiquitiClient) =>
      deviceRefs.get(client.uplinkDeviceId ?? '');
    const readable = await this.existing(
      clients.flatMap(client =>
        [refsOf(client), deviceRefOf(client) ?? []].flat(),
      ),
      credentials,
    );

    const catalogStatus = (
      client: UbiquitiClient,
    ): UbiquitiClientCatalogStatus => {
      const refs = refsOf(client);
      if (refs.length) {
        return {
          status: 'in-catalog',
          entityRef: refs.find(ref => readable.has(ref)),
        };
      }
      const { macAddress } = client;
      const pullRequestUrl =
        macAddress && repoState.pullRequests?.get(macAddress);
      if (pullRequestUrl) {
        return { status: 'in-pull-request', pullRequestUrl };
      }
      // One without a MAC address can't be in either.
      const isSure =
        !macAddress || (associations !== undefined && repoState.pullRequests);
      return { status: isSure ? 'not-in-catalog' : 'unknown' };
    };

    return clients.map(client => {
      const deviceRef = deviceRefOf(client);
      return {
        deviceRef: deviceRef && readable.has(deviceRef) ? deviceRef : undefined,
        catalog: catalogStatus(client),
      };
    });
  }

  /**
   * The refs of the entities for each MAC address. With the plugin's own
   * credentials: a client is in the catalog also when the user can't see it.
   */
  private async findEntities(
    associations: UbiquitiAssociation[],
  ): Promise<Map<string, string[]>> {
    const { auth, catalog } = this.options;
    const credentials = await auth.getOwnServiceCredentials();
    const linked = associations.filter(({ clientMac }) => clientMac);
    const [annotated, existing] = await Promise.all([
      findAnnotatedEntities(catalog, credentials),
      this.existing(
        linked.map(({ ref }) => ref),
        credentials,
      ),
    ]);

    const refs = new Map<string, string[]>();
    const add = (macAddress: string, ref: string) => {
      refs.set(macAddress, [...(refs.get(macAddress) ?? []), ref].sort());
    };
    for (const { macAddress, ref } of annotated) {
      add(macAddress, ref);
    }
    for (const { ref, clientMac } of linked) {
      if (clientMac && existing.has(ref)) {
        add(clientMac, ref);
      }
    }
    return refs;
  }

  /** Those of the refs that are in the catalog, as far as one may see. */
  private async existing(
    refs: string[],
    credentials: BackstageCredentials,
  ): Promise<Set<string>> {
    const entityRefs = [...new Set(refs)];
    if (!entityRefs.length) {
      return new Set();
    }
    const { items } = await this.options.catalog.getEntitiesByRefs(
      { entityRefs, fields: REF_FIELDS },
      { credentials },
    );
    return new Set(
      items.flatMap(item => (item ? stringifyEntityRef(item) : [])),
    );
  }
}

/** Undefined if it is not known, as the site's file isn't valid or readable. */
function associationsOf(
  { associations }: CatalogRepoState,
  site: UbiquitiSiteRef,
): UbiquitiAssociation[] | undefined {
  try {
    return associations?.forSite(site);
  } catch {
    // The catalog module logs why.
    return undefined;
  }
}
