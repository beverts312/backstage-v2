import {
  AuditorService,
  BackstageCredentials,
  HttpAuthService,
  LoggerService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { NotAllowedError, ServiceUnavailableError } from '@backstage/errors';
import {
  AuthorizeResult,
  BasicPermission,
} from '@backstage/plugin-permission-common';
import {
  isRandomizedMacAddress,
  ubiquitiClientImportDirectPermission,
  ubiquitiClientImportPermission,
  ubiquitiClientReadPermission,
  UbiquitiConnectedClient,
  UbiquitiDevice,
  ubiquitiDeviceReadPermission,
  UbiquitiDeviceStatus,
  ubiquitiEntityAssociatePermission,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { UbiquitiService } from '@beverts312/backstage-plugin-ubiquiti-node';
import express from 'express';
import { ClientImporter } from './ClientImporter';
import { ClientMatcher } from './ClientMatcher';
import { EntityAssociator } from './EntityAssociator';
import { createOpenApiRouter } from './schema/openapi';

const toStatus = (device: UbiquitiDevice): UbiquitiDeviceStatus => ({
  type: device.type,
  macAddress: device.macAddress,
  name: device.name,
  model: device.model,
  state: device.state,
  ipAddress: device.ipAddress,
  firmwareVersion: device.firmwareVersion,
});

export interface RouterOptions {
  associator: EntityAssociator;
  auditor: AuditorService;
  httpAuth: HttpAuthService;
  importer: ClientImporter;
  logger: LoggerService;
  matcher: ClientMatcher;
  permissions: PermissionsService;
  ubiquiti: UbiquitiService;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const {
    associator,
    auditor,
    httpAuth,
    importer,
    logger,
    matcher,
    permissions,
    ubiquiti,
  } = options;
  const router = await createOpenApiRouter({ middleware: [express.json()] });

  async function check(
    credentials: BackstageCredentials,
    permission: BasicPermission,
  ) {
    const [{ result }] = await permissions.authorize([{ permission }], {
      credentials,
    });
    if (result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError(`Needs the permission ${permission.name}`);
    }
  }

  async function authorize(req: express.Request, permission: BasicPermission) {
    const credentials = await httpAuth.credentials(req);
    await check(credentials, permission);
    return credentials;
  }

  /** Reads a console. The log says why that failed, and the caller only that. */
  async function read<T>(console: string, request: Promise<T>): Promise<T> {
    try {
      return await request;
    } catch (error) {
      if ((error as Error).name !== 'ServiceUnavailableError') {
        throw error;
      }
      logger.warn((error as Error).message);
      throw new ServiceUnavailableError(
        `The UniFi console '${console}' can't be reached`,
      );
    }
  }

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.get('/consoles/:console/sites/:site/devices', async (req, res) => {
    // Before anything else, so it doesn't tell which consoles there are.
    await authorize(req as express.Request, ubiquitiDeviceReadPermission);
    const { console, site } = req.params;
    const devices = await read(
      console,
      ubiquiti.listDevices({ console, site }),
    );
    res.json({ items: devices.map(toStatus) });
  });

  router.get('/consoles/:console/sites/:site/clients', async (req, res) => {
    const credentials = await authorize(
      req as express.Request,
      ubiquitiClientReadPermission,
    );
    const { console, site } = req.params;
    const [clients, devices] = await read(
      console,
      Promise.all([
        ubiquiti.listClients({ console, site }),
        ubiquiti.listDevices({ console, site }),
      ]),
    );
    const matches = await matcher.match({
      site: { console, site },
      clients,
      devices,
      credentials,
    });
    const items = clients.map(
      (client, i): UbiquitiConnectedClient => ({
        id: client.id,
        name: client.name,
        type: client.type,
        macAddress: client.macAddress,
        hasRandomizedMacAddress:
          client.macAddress !== undefined &&
          isRandomizedMacAddress(client.macAddress),
        ipAddress: client.ipAddress,
        connectedAt: client.connectedAt,
        ...matches[i],
      }),
    );
    res.json({ items });
  });

  router.post(
    '/consoles/:console/sites/:site/imports/preview',
    async (req, res) => {
      const credentials = await authorize(
        req as express.Request,
        ubiquitiClientImportPermission,
      );
      const { console, site } = req.params;
      const connected = await read(
        console,
        ubiquiti.listClients({ console, site }),
      );
      const { files, problems } = await importer.preview({
        site: { console, site },
        imports: req.body.clients,
        connected,
        credentials,
      });
      res.json({ files, problems });
    },
  );

  router.post('/consoles/:console/sites/:site/imports', async (req, res) => {
    const request = req as express.Request;
    // The pull request or commit says who asked for it, so it has to be a person.
    const credentials = await httpAuth.credentials(request, {
      allow: ['user'],
    });
    const { console, site } = req.params;
    const { clients: imports, direct = false } = req.body;
    const event = await auditor.createEvent({
      eventId: 'client-import',
      severityLevel: 'medium',
      request,
      meta: {
        console,
        site,
        direct,
        clients: imports.map(({ macAddress, name }) => ({ macAddress, name })),
      },
    });
    try {
      await check(credentials, ubiquitiClientImportPermission);
      if (direct) {
        await check(credentials, ubiquitiClientImportDirectPermission);
      }
      const connected = await read(
        console,
        ubiquiti.listClients({ console, site }),
      );
      const result = await importer.import({
        site: { console, site },
        imports,
        connected,
        credentials,
        direct,
        user: credentials.principal.userEntityRef,
      });
      await event.success({ meta: { ...result } });
      res.json(result);
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  });

  router.post(
    '/consoles/:console/sites/:site/associations/preview',
    async (req, res) => {
      const credentials = await authorize(
        req as express.Request,
        ubiquitiEntityAssociatePermission,
      );
      const { console, site } = req.params;
      const { files, entities, problems } = await associator.preview({
        site: { console, site },
        changes: req.body.changes,
        listClients: () =>
          read(console, ubiquiti.listClients({ console, site })),
        credentials,
      });
      res.json({
        files: files.map(({ path, diff }) => ({ path, diff })),
        entities,
        problems,
      });
    },
  );

  router.post(
    '/consoles/:console/sites/:site/associations',
    async (req, res) => {
      const request = req as express.Request;
      // The pull request says who asked for it, so it has to be a person.
      const credentials = await httpAuth.credentials(request, {
        allow: ['user'],
      });
      const { console, site } = req.params;
      const { changes } = req.body;
      const event = await auditor.createEvent({
        eventId: 'entity-associate',
        severityLevel: 'medium',
        request,
        meta: {
          console,
          site,
          changes: changes.map(({ entityRef, action, clientMac }) => ({
            entityRef,
            action,
            clientMac,
          })),
        },
      });
      try {
        await check(credentials, ubiquitiEntityAssociatePermission);
        const result = await associator.associate({
          site: { console, site },
          changes,
          listClients: () =>
            read(console, ubiquiti.listClients({ console, site })),
          credentials,
          user: credentials.principal.userEntityRef,
        });
        await event.success({ meta: { ...result } });
        res.json(result);
      } catch (error) {
        await event.fail({ error: error as Error });
        throw error;
      }
    },
  );

  return router;
}
