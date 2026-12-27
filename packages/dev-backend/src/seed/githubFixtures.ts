import {
  coreServices,
  createBackendPlugin,
  resolvePackagePath,
} from '@backstage/backend-plugin-api';
import { FakeGithub } from '@beverts312/backstage-plugin-catalog-repo-node/testUtils';
import { readFile } from 'fs/promises';

/**
 * Serves a fake GitHub from the backend itself, at `/fixtures/github`, so
 * plugins can open pull requests without a token or a real repo. It is the
 * only GitHub in the dev app config, under `integrations.github`, and has a
 * catalog repo with examples/catalog-repo.yaml in it.
 */
export const githubFixturesPlugin = createBackendPlugin({
  pluginId: 'github-fixtures',
  register(env) {
    env.registerInit({
      deps: {
        config: coreServices.rootConfig,
        rootHttpRouter: coreServices.rootHttpRouter,
      },
      async init({ config, rootHttpRouter }) {
        const home = await readFile(
          resolvePackagePath('dev-backend', 'examples/catalog-repo.yaml'),
          'utf8',
        );
        const github = new FakeGithub(
          { 'entities/home.yaml': home },
          { url: `${config.getString('backend.baseUrl')}/fixtures/github` },
        );
        rootHttpRouter.use('/fixtures/github', github.handler);
      },
    });
  },
});
