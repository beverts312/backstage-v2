import {
  AuditorService,
  BackstageCredentials,
} from '@backstage/backend-plugin-api';
import { InputError, NotFoundError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  MEDIA_ASSET_TYPES,
  MediaAssetType,
  MediaScan,
  MediaScanList,
} from '@beverts312/backstage-plugin-media-common';
import { isUsableFolder } from '@beverts312/backstage-plugin-storage-common';
import express from 'express';
import Router from 'express-promise-router';
import { ImportAccess } from '../import/access';
import { MediaImporter } from '../import/MediaImporter';
import { MediaScanner } from './MediaScanner';
import { SavedScan, ScanStore } from './ScanStore';

const MAX_LISTED = 100;
const DEFAULT_LIMIT = 200;
const MAX_LIMIT = 1000;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Without what only the backend needs. */
const toPublic = ({ pageToken: _, ...scan }: SavedScan): MediaScan => scan;

function readText(req: express.Request, name: string): string | undefined {
  const value = req.query[name];
  if (value !== undefined && typeof value !== 'string') {
    throw new InputError(`${name}: Can only be there once`);
  }
  return value || undefined;
}

/**
 * Serves `/scans` to those who may import files: scans of buckets and file systems for
 * media files without an asset. They see the scans of others too, for each bucket that
 * they can see in the catalog.
 */
export function createScanRouter(options: {
  access: ImportAccess;
  auditor: AuditorService;
  catalog: CatalogService;
  importer: MediaImporter;
  scanner: MediaScanner;
  scans: ScanStore;
}): express.Router {
  const { access, auditor, catalog, importer, scanner, scans } = options;
  const router = Router();

  async function getVisible(
    all: SavedScan[],
    credentials: BackstageCredentials,
  ): Promise<SavedScan[]> {
    if (!all.length) {
      return [];
    }
    const refs = [...new Set(all.map(({ bucket }) => bucket))];
    const { items } = await catalog.getEntitiesByRefs(
      { entityRefs: refs, fields: ['kind', 'metadata'] },
      { credentials },
    );
    const visible = new Set(refs.filter((_, index) => items[index]));
    return all.filter(({ bucket }) => visible.has(bucket));
  }

  async function findScan(req: express.Request): Promise<SavedScan> {
    const credentials = await access.authorize(req);
    const { id } = req.params;
    const scan = UUID.test(id) ? await scans.get(id) : undefined;
    const [visible] = await getVisible(scan ? [scan] : [], credentials);
    if (!visible) {
      throw new NotFoundError('There is no such scan');
    }
    return visible;
  }

  router.post('/scans', express.json(), async (req, res) => {
    const { bucket: wanted, folder = '' } = req.body ?? {};
    const event = await auditor.createEvent({
      eventId: 'asset-scan',
      severityLevel: 'low',
      request: req,
      meta: { bucket: String(wanted), folder: String(folder) },
    });
    try {
      const credentials = await access.authorize(req);
      const bucket = await access.findBucket(wanted, credentials);
      if (typeof folder !== 'string' || !isUsableFolder(folder)) {
        throw new InputError('folder: Must be a folder, and end in /');
      }
      // Says why, if nothing that it finds could be imported.
      await importer.getInfo(bucket);
      const scan = await scanner.start({
        ...{ bucket, folder },
        startedBy: credentials.principal.userEntityRef,
      });
      await event.success({ meta: { scan: scan.id } });
      res.status(201).json(toPublic(scan));
    } catch (error) {
      await event.fail({ error: error as Error });
      throw error;
    }
  });

  router.get('/scans', async (req, res) => {
    const credentials = await access.authorize(req);
    const visible = await getVisible(await scans.list(MAX_LISTED), credentials);
    const body: MediaScanList = { scans: visible.map(toPublic) };
    res.set('Cache-Control', 'no-store').json(body);
  });

  router.get('/scans/:id', async (req, res) => {
    const scan = await findScan(req);
    res.set('Cache-Control', 'no-store').json(toPublic(scan));
  });

  router.get('/scans/:id/files', async (req, res) => {
    const scan = await findScan(req);
    const limit = Number(readText(req, 'limit') ?? DEFAULT_LIMIT);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      throw new InputError(
        `limit: Must be a whole number from 1 to ${MAX_LIMIT}`,
      );
    }
    const type = readText(req, 'type') as MediaAssetType | undefined;
    if (type && !MEDIA_ASSET_TYPES.includes(type)) {
      throw new InputError(`type: Must be ${MEDIA_ASSET_TYPES.join(', ')}`);
    }
    const body = await scanner.listFiles(scan, {
      ...{ limit, type },
      after: readText(req, 'after'),
      search: readText(req, 'search'),
    });
    res.set('Cache-Control', 'no-store').json(body);
  });

  router.post('/scans/:id/stop', async (req, res) => {
    const { id } = await findScan(req);
    await scans.end(id, 'stopped');
    const scan = await scans.get(id);
    if (!scan) {
      throw new NotFoundError('There is no such scan');
    }
    res.json(toPublic(scan));
  });

  return router;
}
