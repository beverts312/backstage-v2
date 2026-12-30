import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';
import { InputError } from '@backstage/errors';
import { ringServiceRef } from '@beverts312/backstage-plugin-ring-node';
import {
  FakeRing,
  FakeRingEvent,
} from '@beverts312/backstage-plugin-ring-node/testUtils';
import express from 'express';

/**
 * Serves a fake Ring from the backend itself, at `/fixtures/ring`, so the Ring plugins need
 * no account or cameras. It is the one in the dev app config, under `ring`, and its account
 * is linked from the start.
 */
export const ringFixturesPlugin = createBackendPlugin({
  pluginId: 'ring-fixtures',
  register(env) {
    env.registerInit({
      deps: {
        config: coreServices.rootConfig,
        ring: ringServiceRef,
        rootHttpRouter: coreServices.rootHttpRouter,
      },
      async init({ config, ring, rootHttpRouter }) {
        const fake = new FakeRing();
        const router = express.Router();
        router.post('/trigger/:deviceId', express.json(), (req, res, next) => {
          const { type, detection, seconds } = req.body as FakeRingEvent;
          if (type !== 'motion' && type !== 'ding') {
            throw new InputError('type must be motion or ding');
          }
          fake
            .trigger(req.params.deviceId, { type, detection, seconds })
            .then(() => res.status(204).end())
            .catch(error => next(new InputError(error.message)));
        });
        router.use(fake.handler);
        rootHttpRouter.use('/fixtures/ring', router);
        ring.useLinkStore(
          fake.createLinkStore(config.getString('ring.tokenKey')),
        );
      },
    });
  },
});
