/*
 * Copyright 2023 The Backstage Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { resolve } from 'node:path';
import { defineConfig } from '@playwright/test';
import { generateProjects } from '@backstage/e2e-test-utils/playwright';

/**
 * The glossary's e2e tests run against its dev app and packages/dev-backend,
 * which sign in with mock users, on ports of their own.
 */
const GLOSSARY_PROJECT = '@beverts312/backstage-plugin-glossary';
const GLOSSARY_E2E_CONFIG = '../../plugins/glossary/e2e-tests/app-config.yaml';
const GLOSSARY_APP_URL = 'http://localhost:3001';

/** The calendar's, likewise, with its own dev backend. */
const CALENDAR_PROJECT = '@beverts312/backstage-plugin-calendar';
const CALENDAR_E2E_CONFIG = '../../plugins/calendar/e2e-tests/app-config.yaml';
const CALENDAR_APP_URL = 'http://localhost:3002';

/** The rss plugin's, likewise, with its own dev backend. */
const RSS_PROJECT = '@beverts312/backstage-plugin-rss';
const RSS_E2E_CONFIG = '../../plugins/rss/e2e-tests/app-config.yaml';
const RSS_APP_URL = 'http://localhost:3003';

/** The cloud resources plugin's, likewise, with its own dev backend. */
const CLOUD_RESOURCES_PROJECT = '@beverts312/backstage-plugin-cloud-resources';
const CLOUD_RESOURCES_E2E_CONFIG =
  '../../plugins/cloud-resources/e2e-tests/app-config.yaml';
const CLOUD_RESOURCES_APP_URL = 'http://localhost:3004';

/** Needs no credentials or other servers, so CI starts it too. */
const CLOUD_RESOURCES_SERVERS = [
  {
    command: `yarn workspace dev-backend start --config ${CLOUD_RESOURCES_E2E_CONFIG}`,
    port: 7011,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  {
    command: `yarn workspace ${CLOUD_RESOURCES_PROJECT} start --config e2e-tests/app-config.yaml`,
    url: CLOUD_RESOURCES_APP_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
];

/** The pages plugin's, likewise, with its own dev backend. */
const PAGES_PROJECT = '@beverts312/backstage-plugin-pages';
const PAGES_E2E_CONFIG = '../../plugins/pages/e2e-tests/app-config.yaml';
const PAGES_APP_URL = 'http://localhost:3005';

/** The hue plugin's, likewise, with its own dev backend and fake bridge. */
const HUE_PROJECT = '@beverts312/backstage-plugin-hue';
const HUE_E2E_CONFIG = '../../plugins/hue/e2e-tests/app-config.yaml';
const HUE_APP_URL = 'http://localhost:3006';

/** Needs no credentials or other servers, so CI starts it too. */
const HUE_SERVERS = [
  {
    command: `yarn workspace dev-backend start --config ${HUE_E2E_CONFIG}`,
    port: 7013,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  {
    command: `yarn workspace ${HUE_PROJECT} start --config e2e-tests/app-config.yaml`,
    url: HUE_APP_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
];

/** The places plugin's, likewise, with its own dev backend. */
const PLACES_PROJECT = '@beverts312/backstage-plugin-places';
const PLACES_E2E_CONFIG = '../../plugins/places/e2e-tests/app-config.yaml';
const PLACES_APP_URL = 'http://localhost:3007';
const PLACES_SERVERS = [
  {
    command: `yarn workspace dev-backend start --config ${PLACES_E2E_CONFIG}`,
    port: 7014,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  {
    command: `yarn workspace ${PLACES_PROJECT} start --config e2e-tests/app-config.yaml`,
    url: PLACES_APP_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
];

/** The ubiquiti plugin's, likewise, with its own fake console and GitHub. */
const UBIQUITI_PROJECT = '@beverts312/backstage-plugin-ubiquiti';
const UBIQUITI_E2E_CONFIG = '../../plugins/ubiquiti/e2e-tests/app-config.yaml';
const UBIQUITI_APP_URL = 'http://localhost:3008';

/** Needs no credentials or other servers, so CI starts it too. */
const UBIQUITI_SERVERS = [
  {
    command: `yarn workspace dev-backend start --config ${UBIQUITI_E2E_CONFIG}`,
    port: 7015,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  {
    command: `yarn workspace ${UBIQUITI_PROJECT} start --config e2e-tests/app-config.yaml`,
    url: UBIQUITI_APP_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
];

/** The govee plugin's, likewise, with its own fake account. */
const GOVEE_PROJECT = '@beverts312/backstage-plugin-govee';
const GOVEE_E2E_CONFIG = '../../plugins/govee/e2e-tests/app-config.yaml';
const GOVEE_APP_URL = 'http://localhost:3009';

/** Needs no credentials or other servers, so CI starts it too. */
const GOVEE_SERVERS = [
  {
    command: `yarn workspace dev-backend start --config ${GOVEE_E2E_CONFIG}`,
    port: 7016,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  {
    command: `yarn workspace ${GOVEE_PROJECT} start --config e2e-tests/app-config.yaml`,
    url: GOVEE_APP_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
];

/** The kasa plugin's, likewise, with its own fake devices. */
const KASA_PROJECT = '@beverts312/backstage-plugin-kasa';
const KASA_E2E_CONFIG = '../../plugins/kasa/e2e-tests/app-config.yaml';
const KASA_APP_URL = 'http://localhost:3015';

/** Needs no credentials or other servers, so CI starts it too. */
const KASA_SERVERS = [
  {
    command: `yarn workspace dev-backend start --config ${KASA_E2E_CONFIG}`,
    port: 7022,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  {
    command: `yarn workspace ${KASA_PROJECT} start --config e2e-tests/app-config.yaml`,
    url: KASA_APP_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
];

/** The nest plugin's, likewise, with its own fake account. */
const NEST_PROJECT = '@beverts312/backstage-plugin-nest';
const NEST_E2E_CONFIG = '../../plugins/nest/e2e-tests/app-config.yaml';
const NEST_APP_URL = 'http://localhost:3011';

/** Needs no credentials or other servers, so CI starts it too. */
const NEST_SERVERS = [
  {
    command: `yarn workspace dev-backend start --config ${NEST_E2E_CONFIG}`,
    port: 7018,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  {
    command: `yarn workspace ${NEST_PROJECT} start --config e2e-tests/app-config.yaml`,
    url: NEST_APP_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
];

/** The ring plugin's, likewise, with its own fake account. */
const RING_PROJECT = '@beverts312/backstage-plugin-ring';
const RING_E2E_CONFIG = '../../plugins/ring/e2e-tests/app-config.yaml';
const RING_APP_URL = 'http://localhost:3016';

/** Needs no credentials or other servers, so CI starts it too. */
const RING_SERVERS = [
  {
    command: `yarn workspace dev-backend start --config ${RING_E2E_CONFIG}`,
    port: 7023,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  {
    command: `yarn workspace ${RING_PROJECT} start --config e2e-tests/app-config.yaml`,
    url: RING_APP_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
];

/** The security plugin's, likewise. The tests report results themselves. */
const SECURITY_PROJECT = '@beverts312/backstage-plugin-security';
const SECURITY_E2E_CONFIG = '../../plugins/security/e2e-tests/app-config.yaml';
const SECURITY_APP_URL = 'http://localhost:3012';

/** Needs no credentials or other servers, so CI starts it too. */
const SECURITY_SERVERS = [
  {
    command: `yarn workspace dev-backend start --config ${SECURITY_E2E_CONFIG}`,
    port: 7019,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  {
    command: `yarn workspace ${SECURITY_PROJECT} start --config e2e-tests/app-config.yaml`,
    url: SECURITY_APP_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
];

/** The sensors plugin's, likewise, with fake sensors. */
const SENSORS_PROJECT = '@beverts312/backstage-plugin-sensors';
const SENSORS_E2E_CONFIG = '../../plugins/sensors/e2e-tests/app-config.yaml';
const SENSORS_APP_URL = 'http://localhost:3013';

/** Needs no credentials or other servers, so CI starts it too. */
const SENSORS_SERVERS = [
  {
    command: `yarn workspace dev-backend start --config ${SENSORS_E2E_CONFIG}`,
    port: 7020,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  {
    command: `yarn workspace ${SENSORS_PROJECT} start --config e2e-tests/app-config.yaml`,
    url: SENSORS_APP_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
];

/** The media plugin's, likewise. */
const MEDIA_PROJECT = '@beverts312/backstage-plugin-media';
const MEDIA_E2E_CONFIG = '../../plugins/media/e2e-tests/app-config.yaml';
const MEDIA_APP_URL = 'http://localhost:3014';

/** Needs no credentials or other servers, so CI starts it too. */
const MEDIA_SERVERS = [
  {
    command: `yarn workspace dev-backend start --config ${MEDIA_E2E_CONFIG}`,
    port: 7021,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  {
    command: `yarn workspace ${MEDIA_PROJECT} start --config e2e-tests/app-config.yaml`,
    url: MEDIA_APP_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
];

/** The smart home plugin's, likewise, with fake devices. */
const SMART_HOME_PROJECT = '@beverts312/backstage-plugin-smart-home';
const SMART_HOME_E2E_CONFIG =
  '../../plugins/smart-home/e2e-tests/app-config.yaml';
const SMART_HOME_APP_URL = 'http://localhost:3017';

/** Needs no credentials or other servers, so CI starts it too. */
const SMART_HOME_SERVERS = [
  {
    command: `yarn workspace dev-backend start --config ${SMART_HOME_E2E_CONFIG}`,
    port: 7024,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  {
    command: `yarn workspace ${SMART_HOME_PROJECT} start --config e2e-tests/app-config.yaml`,
    url: SMART_HOME_APP_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
];

/** The temporal plugin's, likewise, with its own Temporal server and worker. */
const TEMPORAL_PROJECT = '@beverts312/backstage-plugin-temporal';
const TEMPORAL_E2E_CONFIG = '../../plugins/temporal/e2e-tests/app-config.yaml';
const TEMPORAL_APP_URL = 'http://localhost:3010';

/** Needs no credentials. The first one downloads the Temporal CLI. */
const TEMPORAL_SERVERS = [
  {
    command:
      'yarn workspace @beverts312/backstage-plugin-scaffolder-backend-module-temporal dev:temporal',
    env: { TEMPORAL_ADDRESS: 'localhost:7250' },
    port: 7250,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  {
    command: `yarn workspace dev-backend start --config ${TEMPORAL_E2E_CONFIG}`,
    port: 7017,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  {
    command: `yarn workspace ${TEMPORAL_PROJECT} start --config e2e-tests/app-config.yaml`,
    url: TEMPORAL_APP_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
];

/**
 * `E2E_ONLY=cloud-resources`, `hue`, `govee`, `kasa`, `media`, `nest`, `places`, `ring`, `security`,
 * `sensors`, `smart-home`, `temporal` or `ubiquiti` starts only what that plugin's tests need, e.g. in CI. Run them
 * with `--project` and the plugin's package name.
 */
function webServers<T>(all: T[]) {
  switch (process.env.E2E_ONLY) {
    case 'cloud-resources':
      return CLOUD_RESOURCES_SERVERS;
    case 'hue':
      return HUE_SERVERS;
    case 'govee':
      return GOVEE_SERVERS;
    case 'kasa':
      return KASA_SERVERS;
    case 'media':
      return MEDIA_SERVERS;
    case 'nest':
      return NEST_SERVERS;
    case 'places':
      return PLACES_SERVERS;
    case 'ring':
      return RING_SERVERS;
    case 'security':
      return SECURITY_SERVERS;
    case 'sensors':
      return SENSORS_SERVERS;
    case 'smart-home':
      return SMART_HOME_SERVERS;
    case 'temporal':
      return TEMPORAL_SERVERS;
    case 'ubiquiti':
      return UBIQUITI_SERVERS;
    default:
      return process.env.CI ? [] : all;
  }
}

/** The base URL of each plugin project with its own dev app. */
const DEV_APP_URLS: Record<string, string> = {
  [GLOSSARY_PROJECT]: process.env.PLAYWRIGHT_GLOSSARY_URL ?? GLOSSARY_APP_URL,
  [CALENDAR_PROJECT]: process.env.PLAYWRIGHT_CALENDAR_URL ?? CALENDAR_APP_URL,
  [RSS_PROJECT]: process.env.PLAYWRIGHT_RSS_URL ?? RSS_APP_URL,
  [CLOUD_RESOURCES_PROJECT]:
    process.env.PLAYWRIGHT_CLOUD_RESOURCES_URL ?? CLOUD_RESOURCES_APP_URL,
  [PAGES_PROJECT]: process.env.PLAYWRIGHT_PAGES_URL ?? PAGES_APP_URL,
  [HUE_PROJECT]: process.env.PLAYWRIGHT_HUE_URL ?? HUE_APP_URL,
  [GOVEE_PROJECT]: process.env.PLAYWRIGHT_GOVEE_URL ?? GOVEE_APP_URL,
  [KASA_PROJECT]: process.env.PLAYWRIGHT_KASA_URL ?? KASA_APP_URL,
  [MEDIA_PROJECT]: process.env.PLAYWRIGHT_MEDIA_URL ?? MEDIA_APP_URL,
  [NEST_PROJECT]: process.env.PLAYWRIGHT_NEST_URL ?? NEST_APP_URL,
  [PLACES_PROJECT]: process.env.PLAYWRIGHT_PLACES_URL ?? PLACES_APP_URL,
  [RING_PROJECT]: process.env.PLAYWRIGHT_RING_URL ?? RING_APP_URL,
  [SECURITY_PROJECT]: process.env.PLAYWRIGHT_SECURITY_URL ?? SECURITY_APP_URL,
  [SENSORS_PROJECT]: process.env.PLAYWRIGHT_SENSORS_URL ?? SENSORS_APP_URL,
  [SMART_HOME_PROJECT]:
    process.env.PLAYWRIGHT_SMART_HOME_URL ?? SMART_HOME_APP_URL,
  [TEMPORAL_PROJECT]: process.env.PLAYWRIGHT_TEMPORAL_URL ?? TEMPORAL_APP_URL,
  [UBIQUITI_PROJECT]: process.env.PLAYWRIGHT_UBIQUITI_URL ?? UBIQUITI_APP_URL,
};

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  timeout: 60_000,

  expect: {
    timeout: 30_000,
  },

  // Run your local dev server before starting the tests
  webServer: webServers([
    {
      command: 'yarn start app',
      url: 'http://localhost:3000',
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: 'yarn start backend',
      port: 7007,
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: `yarn workspace dev-backend start --config ${GLOSSARY_E2E_CONFIG}`,
      port: 7008,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: `yarn workspace ${GLOSSARY_PROJECT} start --config ../../app-config.yaml --config e2e-tests/app-config.yaml`,
      url: GLOSSARY_APP_URL,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: `yarn workspace dev-backend start --config ${CALENDAR_E2E_CONFIG}`,
      port: 7009,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: `yarn workspace ${CALENDAR_PROJECT} start --config e2e-tests/app-config.yaml`,
      url: CALENDAR_APP_URL,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: `yarn workspace dev-backend start --config ${RSS_E2E_CONFIG}`,
      port: 7010,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: `yarn workspace ${RSS_PROJECT} start --config e2e-tests/app-config.yaml`,
      url: RSS_APP_URL,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: `yarn workspace dev-backend start --config ${PAGES_E2E_CONFIG}`,
      port: 7012,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: `yarn workspace ${PAGES_PROJECT} start --config ../../app-config.yaml --config e2e-tests/app-config.yaml`,
      url: PAGES_APP_URL,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    ...CLOUD_RESOURCES_SERVERS,
    ...HUE_SERVERS,
    ...GOVEE_SERVERS,
    ...KASA_SERVERS,
    ...MEDIA_SERVERS,
    ...NEST_SERVERS,
    ...PLACES_SERVERS,
    ...RING_SERVERS,
    ...SECURITY_SERVERS,
    ...SENSORS_SERVERS,
    ...SMART_HOME_SERVERS,
    ...TEMPORAL_SERVERS,
    ...UBIQUITI_SERVERS,
  ]),

  forbidOnly: !!process.env.CI,

  retries: process.env.CI ? 2 : 0,

  reporter: [['html', { open: 'never', outputFolder: 'e2e-test-report' }]],

  use: {
    actionTimeout: 0,
    baseURL:
      process.env.PLAYWRIGHT_URL ??
      (process.env.CI ? 'http://localhost:7007' : 'http://localhost:3000'),
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
  },

  outputDir: 'node_modules/.cache/e2e-test-results',

  // Find all packages with e2e-test folders
  projects: generateProjects().map(project =>
    DEV_APP_URLS[project.name]
      ? {
          ...project,
          use: { ...project.use, baseURL: DEV_APP_URLS[project.name] },
        }
      : project,
  ),
});
