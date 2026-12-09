import { createDevApp } from '@backstage/frontend-dev-utils';
import {
  ApiBlueprint,
  createFrontendModule,
} from '@backstage/frontend-plugin-api';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import searchPlugin from '@backstage/plugin-search/alpha';

import plugin from '../src';

/**
 * The dev backend has no permission backend, so the dev app answers
 * permission checks itself: everything is allowed, except the permissions
 * named in `?deny=`, e.g. `?deny=glossary.term.update,glossary.term.delete`
 * to try suggesting changes. The list is kept for the session.
 */
const devPermissions = createFrontendModule({
  pluginId: 'app',
  extensions: [
    ApiBlueprint.make({
      name: 'permission',
      params: defineParams =>
        defineParams({
          api: permissionApiRef,
          deps: {},
          factory: () => {
            const param = new URLSearchParams(window.location.search).get(
              'deny',
            );
            if (param !== null) {
              sessionStorage.setItem('glossary-dev-deny', param);
            }
            const deny = (sessionStorage.getItem('glossary-dev-deny') ?? '')
              .split(',')
              .filter(Boolean);
            return {
              authorize: async request => ({
                result: deny.includes(request.permission.name)
                  ? AuthorizeResult.DENY
                  : AuthorizeResult.ALLOW,
              }),
            };
          },
        }),
    }),
  ],
});

// The catalog provides the owner filter's groups and the owner links. Run
// `yarn start` in plugins/glossary-backend alongside for terms, or in
// plugins/search-backend-module-glossary for terms and search, which the
// search page here uses.
createDevApp({
  features: [plugin, catalogPlugin, searchPlugin, devPermissions],
});
