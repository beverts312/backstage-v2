import { HttpAuthService } from '@backstage/backend-plugin-api';
import { MediaStorageInfo } from '@beverts312/backstage-plugin-media-common';
import { MediaDefaults } from '@beverts312/backstage-plugin-media-node';
import express from 'express';
import Router from 'express-promise-router';

/**
 * Serves `GET /storage`: the default buckets, by their entity refs. Assets name them too,
 * so everyone who is signed in may know them. What is in the catalog about them isn't here.
 */
export function createStorageRouter(options: {
  defaults: MediaDefaults;
  httpAuth: HttpAuthService;
}): express.Router {
  const { entityBucket, proxyBucket, thumbnailBucket } = options.defaults;
  const router = Router();
  router.get('/storage', async (req, res) => {
    await options.httpAuth.credentials(req, { allow: ['user'] });
    const body: MediaStorageInfo = {
      entityBucket,
      proxyBucket,
      thumbnailBucket,
    };
    res.json(body);
  });
  return router;
}
