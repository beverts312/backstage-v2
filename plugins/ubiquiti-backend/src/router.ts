import {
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
  ubiquitiClientReadPermission,
  UbiquitiConnectedClient,
  UbiquitiDevice,
  ubiquitiDeviceReadPermission,
  UbiquitiDeviceStatus,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { UbiquitiService } from '@beverts312/backstage-plugin-ubiquiti-node';
import express from 'express';
import { ClientMatcher } from './ClientMatcher';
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
  httpAuth: HttpAuthService;
  logger: LoggerService;
  matcher: ClientMatcher;
  permissions: PermissionsService;
  ubiquiti: UbiquitiService;
}

export async function createRouter(
  options: RouterOptions,
): Promise<express.Router> {
  const { httpAuth, logger, matcher, permissions, ubiquiti } = options;
  const router = await createOpenApiRouter({ middleware: [express.json()] });

  async function authorize(req: express.Request, permission: BasicPermission) {
    const credentials = await httpAuth.credentials(req);
    const [{ result }] = await permissions.authorize([{ permission }], {
      credentials,
    });
    if (result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError(`Needs the permission ${permission.name}`);
    }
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

  return router;
}
