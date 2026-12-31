import {
  coreServices,
  createBackendPlugin,
} from '@backstage/backend-plugin-api';

const at = (latitude: number, longitude: number, ...types: string[]) => ({
  location: { latitude, longitude },
  types,
});

/** What the fake geocoder finds. The positions are only roughly there. */
export const FAKE_PLACES: Record<string, ReturnType<typeof at>> = {
  '1 Example Street, Springfield, IL 00000, US': at(39.8, -89.65, 'premise'),
  Springfield: at(39.78, -89.65, 'locality', 'political'),
  // Both are the same state.
  'CO, US': at(39.55, -105.78, 'administrative_area_level_1', 'political'),
  'Colorado, US': at(39.55, -105.78, 'administrative_area_level_1'),
  France: at(46.23, 2.21, 'country', 'political'),
};

/**
 * Serves a fake of Google's Geocoding API from the backend itself, at `/fixtures/geocoding`, so
 * the maps plugin needs no key and sends nothing to Google.
 */
export const geocodingFixturesPlugin = createBackendPlugin({
  pluginId: 'geocoding-fixtures',
  register(env) {
    env.registerInit({
      deps: { rootHttpRouter: coreServices.rootHttpRouter },
      async init({ rootHttpRouter }) {
        rootHttpRouter.use('/fixtures/geocoding', (req, res) => {
          const { searchParams } = new URL(req.url, 'http://localhost');
          const place = FAKE_PLACES[searchParams.get('addressQuery') ?? ''];
          // Google also answers `{}` if it finds nothing.
          res.json(place ? { results: [place] } : {});
        });
      },
    });
  },
});
