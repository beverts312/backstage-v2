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
 * is linked from the start. `GET link` links it again, as from Ring.
 */
export const ringFixturesPlugin = createBackendPlugin({
  pluginId: 'ring-fixtures',
  register(env) {
    env.registerInit({
      deps: {
        config: coreServices.rootConfig,
        ring: ringServiceRef,
        rootLifecycle: coreServices.rootLifecycle,
        rootHttpRouter: coreServices.rootHttpRouter,
      },
      async init({ config, ring, rootHttpRouter, rootLifecycle }) {
        const api = `${config.getString('backend.baseUrl')}/api/ring`;
        const fake = new FakeRing({ webhookUrl: `${api}/webhook` });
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
        // As if the app was added at Ring.
        router.get('/link', (_req, res, next) => {
          fake
            .startLink({
              tokenUrl: `${api}/oauth/token`,
              linkUrl: `${config.getString('app.baseUrl')}/ring/link`,
            })
            .then(url => res.redirect(url))
            .catch(next);
        });
        // As if it was removed there.
        router.post('/unlink', (_req, res, next) => {
          fake
            .unlink()
            .then(() => res.status(204).end())
            .catch(next);
        });
        router.use(fake.handler);
        rootHttpRouter.use('/fixtures/ring', router);
        // After the Ring plugin set its own, which has no link. This one is of days ago,
        // so there are events to see.
        rootLifecycle.addStartupHook(() =>
          ring.useLinkStore(
            fake.createLinkStore(config.getString('ring.tokenKey')),
          ),
        );
      },
    });
  },
});
