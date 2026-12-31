// Only this test reads a file, and it runs in Node.
/* eslint-disable no-restricted-imports */
import { readFileSync } from 'fs';
import { resolve } from 'path';
/* eslint-enable no-restricted-imports */
import {
  createFrontendPlugin,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { renderTestApp } from '@backstage/frontend-test-utils';
import { screen } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import { parse } from 'yaml';

const { app } = parse(
  readFileSync(resolve(__dirname, '../../../app-config.yaml'), 'utf8'),
);
const routes = app.extensions.find((each: any) => each['app/routes']);

/** Stands in for the smart home page, and shows what it would filter by. */
const Page = () => (
  <output>
    {JSON.stringify([...new URLSearchParams(useLocation().search)])}
  </output>
);
const plugin = createFrontendPlugin({
  pluginId: 'smart-home',
  extensions: [
    PageBlueprint.make({
      params: { path: '/smart-home', loader: async () => <Page /> },
    }),
  ],
});

it.each([
  ['/devices', []],
  [
    '/devices?groupBy=type&state=On',
    [
      ['groupBy', 'type'],
      ['state', 'On'],
    ],
  ],
  [
    '/lights',
    [
      ['type', 'Light'],
      ['type', 'Light group'],
      ['type', 'Dimmer'],
    ],
  ],
  ['/hue', [['vendor', 'Philips Hue']]],
  ['/govee', [['vendor', 'Govee']]],
  ['/nest', [['vendor', 'Nest']]],
  ['/kasa', [['vendor', 'Kasa']]],
])('the old page %s leads to its devices', async (from, filters) => {
  renderTestApp({
    features: [plugin],
    initialRouteEntries: [from],
    config: { app: { extensions: [routes] } },
  });
  expect(JSON.parse((await screen.findByRole('status')).textContent!)).toEqual(
    filters,
  );
});
