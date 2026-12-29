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
 * catalog repo with examples/catalog-repo.yaml,
 * examples/ubiquiti-associations.yaml, examples/places.yaml and a file for each of
 * examples/contacts.yaml and examples/media.yaml in it.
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
        const example = (name: string) =>
          readFile(resolvePackagePath('dev-backend', 'examples', name), 'utf8');
        /** With a file for each entity. */
        const folder = async (name: string) =>
          (await example(`${name}.yaml`))
            .split(/^---$/m)
            .slice(1)
            .map(content => [
              `${name}/${content.match(/^ {2}name: (.+)$/m)![1]}.yaml`,
              content.trimStart(),
            ]);
        const github = new FakeGithub(
          {
            ...Object.fromEntries(await folder('contacts')),
            ...Object.fromEntries(await folder('media')),
            'places/example-house.yaml': await example('places.yaml'),
            'entities/home.yaml': await example('catalog-repo.yaml'),
            'ubiquiti-associations/home-default.yaml': await example(
              'ubiquiti-associations.yaml',
            ),
          },
          { url: `${config.getString('backend.baseUrl')}/fixtures/github` },
        );
        rootHttpRouter.use('/fixtures/github', github.handler);
      },
    });
  },
});
