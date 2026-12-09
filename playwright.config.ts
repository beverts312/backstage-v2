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

import { defineConfig } from '@playwright/test';
import { generateProjects } from '@backstage/e2e-test-utils/playwright';

/**
 * The glossary's e2e tests run against its dev app and packages/dev-backend,
 * which sign in with mock users, on ports of their own.
 */
const GLOSSARY_PROJECT = '@beverts312/backstage-plugin-glossary';
const GLOSSARY_E2E_CONFIG = '../../plugins/glossary/e2e-tests/app-config.yaml';
const GLOSSARY_APP_URL = 'http://localhost:3001';

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  timeout: 60_000,

  expect: {
    timeout: 30_000,
  },

  // Run your local dev server before starting the tests
  webServer: process.env.CI
    ? []
    : [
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
      ],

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
    project.name === GLOSSARY_PROJECT
      ? {
          ...project,
          use: {
            ...project.use,
            baseURL: process.env.PLAYWRIGHT_GLOSSARY_URL ?? GLOSSARY_APP_URL,
          },
        }
      : project,
  ),
});
