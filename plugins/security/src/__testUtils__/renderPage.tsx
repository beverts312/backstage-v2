import { createFrontendModule } from '@backstage/frontend-plugin-api';
import { renderTestApp } from '@backstage/frontend-test-utils';
import { AppRootWrapperBlueprint } from '@backstage/plugin-app-react';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { Policy } from '@beverts312/backstage-plugin-security-common';
import { SWRConfig } from 'swr';
import { SecurityApi, securityApiRef } from '../api';
import securityPlugin from '..';
import { mockApi } from '.';

/** An enabled policy for databases on AWS. */
export const policy = (id: string, more: Partial<Policy> = {}): Policy => ({
  id,
  name: `Name of ${id}`,
  category: 'Storage',
  severity: 'high',
  description: 'It **must**.',
  remediation: 'Fix it.',
  targets: [{ kind: 'Resource', type: 'database', vendor: 'aws' }],
  aliases: [],
  state: 'enabled',
  revision: 1,
  createdBy: 'user:default/ada',
  createdAt: '2027-01-10T10:00:00Z',
  updatedBy: 'user:default/ada',
  updatedAt: '2027-01-10T10:00:00Z',
  ...more,
});

/** Opens a page of the plugin, as an admin unless said otherwise. */
export function renderPage(
  overrides: Partial<SecurityApi> = {},
  options: { isAdmin?: boolean; path?: string } = {},
) {
  const { isAdmin = true, path = '/security' } = options;
  const api = mockApi(overrides);
  renderTestApp({
    features: [
      securityPlugin,
      // Permission answers are cached by SWR, for all tests.
      createFrontendModule({
        pluginId: 'app',
        extensions: [
          AppRootWrapperBlueprint.make({
            params: {
              component: ({ children }) => (
                <SWRConfig value={{ provider: () => new Map() }}>
                  {children}
                </SWRConfig>
              ),
            },
          }),
        ],
      }),
    ],
    apis: [
      [securityApiRef, api],
      [catalogApiRef, catalogApiMock()],
      [
        permissionApiRef,
        {
          authorize: async () => ({
            result: isAdmin ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
          }),
        },
      ],
    ],
    mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
    initialRouteEntries: [path],
  } as Parameters<typeof renderTestApp>[0]);
  return api;
}
