import { resolve } from 'node:path';
import { loadConfigSchema } from '@backstage/config-loader';

const maps = {
  embed: { apiKey: 'embed-key' },
  javascript: { apiKey: 'javascript-key', mapId: 'map-id' },
  contacts: { enabled: true },
};

describe('config schema', () => {
  it('keeps the geocoding key from the browser', async () => {
    const schema = await loadConfigSchema({
      dependencies: [],
      packagePaths: ['maps', 'maps-backend', 'maps-common'].map(name =>
        resolve(__dirname, `../../${name}/package.json`),
      ),
    });
    const config = {
      maps: { ...maps, geocoding: { apiKey: 'geocoding-key' } },
    };

    const [shown] = schema.process([{ context: 'test', data: config }], {
      visibility: ['frontend'],
      // Backstage's own schemas want settings that this leaves out.
      ignoreSchemaErrors: true,
    });

    // Exactly these, so that a new setting is only shown on purpose.
    expect(shown.data).toEqual({ maps });
  });
});
