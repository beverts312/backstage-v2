import { createBackend } from '@backstage/backend-defaults';
import { mockServices } from '@backstage/backend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';

// Minimal development backend for the glossary plugin.
//
// Run `yarn start` in this package, then:
//
//   curl http://localhost:7007/api/glossary/health

const backend = createBackend();

// Mock auth so the plugin API can be called without signing in.
backend.add(mockServices.auth.factory());
backend.add(mockServices.httpAuth.factory());
backend.add(mockServices.userInfo.factory());
// Allow every permission, as there is no permission backend here.
backend.add(
  mockServices.permissions.factory({ result: AuthorizeResult.ALLOW }),
);

backend.add(import('../src'));

backend.start();
