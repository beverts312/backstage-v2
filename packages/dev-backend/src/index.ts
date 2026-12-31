/*
 * A backend for working on the app's plugins locally and for e2e tests. It
 * runs the real catalog, permission policy, search, scaffolder, signals,
 * glossary, calendar, pages and rss plugins, and a fake Hue bridge, Govee and
 * Nest accounts, Ring, Kasa devices, UniFi console, GitHub, sensors,
 * smart home devices and buckets, but signs in with mock tokens, so any user in
 * examples/org.yaml can be used without an identity provider. See the README. Never deploy it.
 */

import { createBackend } from '@backstage/backend-defaults';
import { resolvePackagePath } from '@backstage/backend-plugin-api';
import { mockServices } from '@backstage/backend-test-utils';
import { devHttpAuthServiceFactory } from './httpAuth';
import {
  bucketFixturesServiceFactory,
  s3FixturesServiceFactory,
} from './seed/bucketFixtures';
import { calendarSeedModule } from './seed/seedCalendar';
import { geocodingFixturesPlugin } from './seed/geocodingFixtures';
import { githubFixturesPlugin } from './seed/githubFixtures';
import { goveeFixturesPlugin } from './seed/goveeFixtures';
import { hueFixturesPlugin } from './seed/hueFixtures';
import { kasaFixturesPlugin } from './seed/kasaFixtures';
import { nestFixturesPlugin } from './seed/nestFixtures';
import { ringFixturesPlugin } from './seed/ringFixtures';
import { rssFixturesPlugin } from './seed/rssFixtures';
import { sensorsFixturesModule } from './seed/sensorsFixtures';
import { smartHomeFixturesModule } from './seed/smartHomeFixtures';
import { glossarySeedModule } from './seed/seedGlossary';
import { pagesSeedModule } from './seed/seedPages';
import { placesSeedModule } from './seed/seedPlaces';
import { securitySeedModule } from './seed/seedSecurity';
import { storageFixturesServiceFactory } from './seed/storageFixtures';
import { unifiFixturesPlugin } from './seed/unifiFixtures';
import { catalogUserInfoServiceFactory } from './userInfo';

// For app-config.yaml, which is read when the backend starts.
process.env.DEV_BACKEND_MEDIA_ROOT = resolvePackagePath(
  'dev-backend',
  'examples/media/nas',
);

const backend = createBackend();

// Mock sign-in: a request is made as the user named in its mock token.
backend.add(mockServices.auth.factory());
backend.add(devHttpAuthServiceFactory);
backend.add(catalogUserInfoServiceFactory);

backend.add(import('@backstage/plugin-catalog-backend'));
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-cloud-resources'),
);
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-places'),
);
backend.add(import('@beverts312/backstage-plugin-places-backend'));
backend.add(placesSeedModule);
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-smart-home'),
);
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-contacts'),
);
backend.add(import('@beverts312/backstage-plugin-contacts-backend'));
backend.add(import('@beverts312/backstage-plugin-maps-backend'));
backend.add(geocodingFixturesPlugin);
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-media'),
);
backend.add(import('@beverts312/backstage-plugin-media-backend'));

backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-gcs'));
backend.add(bucketFixturesServiceFactory);
backend.add(s3FixturesServiceFactory);
backend.add(import('@beverts312/backstage-plugin-storage-backend'));
backend.add(storageFixturesServiceFactory);

backend.add(
  import('@backstage/plugin-catalog-backend-module-scaffolder-entity-model'),
);

backend.add(import('@backstage/plugin-scaffolder-backend'));
backend.add(
  import('@beverts312/backstage-plugin-scaffolder-backend-module-temporal'),
);
backend.add(import('@backstage/plugin-signals-backend'));
backend.add(import('@backstage/plugin-mcp-actions-backend'));

backend.add(import('@backstage/plugin-permission-backend'));
backend.add(
  import('@internal/backstage-plugin-permission-backend-module-app-policy'),
);

backend.add(import('@backstage/plugin-search-backend'));
backend.add(import('@backstage/plugin-search-backend-module-catalog'));
backend.add(
  import('@beverts312/backstage-plugin-search-backend-module-glossary'),
);
backend.add(import('@beverts312/backstage-plugin-search-backend-module-pages'));
backend.add(
  import('@beverts312/backstage-plugin-search-backend-module-security'),
);

backend.add(import('@beverts312/backstage-plugin-glossary-backend'));
backend.add(glossarySeedModule);

backend.add(import('@beverts312/backstage-plugin-pages-backend'));
backend.add(pagesSeedModule);

backend.add(import('@beverts312/backstage-plugin-calendar-backend'));
backend.add(calendarSeedModule);

backend.add(import('@beverts312/backstage-plugin-rss-backend'));
backend.add(rssFixturesPlugin);

backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-hue'),
);
backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-hue'));
backend.add(hueFixturesPlugin);

backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-govee'),
);
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-govee'),
);
backend.add(goveeFixturesPlugin);

backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-kasa'),
);
backend.add(kasaFixturesPlugin);

backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-nest'),
);
backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-nest'));
backend.add(nestFixturesPlugin);

backend.add(import('@beverts312/backstage-plugin-ring-backend'));
backend.add(import('@beverts312/backstage-plugin-catalog-backend-module-ring'));
backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-ring'),
);
backend.add(ringFixturesPlugin);

backend.add(import('@beverts312/backstage-plugin-security-backend'));
backend.add(securitySeedModule);

backend.add(import('@beverts312/backstage-plugin-temporal-backend'));

backend.add(import('@beverts312/backstage-plugin-ubiquiti-backend'));
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-ubiquiti'),
);
backend.add(
  import('@beverts312/backstage-plugin-smart-home-backend-module-protect'),
);
backend.add(
  import('@beverts312/backstage-plugin-catalog-backend-module-protect'),
);
backend.add(unifiFixturesPlugin);
backend.add(githubFixturesPlugin);

backend.add(import('@beverts312/backstage-plugin-smart-home-backend'));
backend.add(smartHomeFixturesModule);
backend.add(sensorsFixturesModule);

backend.start();
