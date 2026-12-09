import { createBackend } from '@backstage/backend-defaults';
import { mockServices } from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';

// Minimal development backend for the pages plugin.
//
// Run `yarn start` in this package, then:
//
//   curl http://localhost:7007/api/pages/health

const backend = createBackend();

// Mock auth so the plugin API can be called without signing in.
backend.add(mockServices.auth.factory());
backend.add(mockServices.httpAuth.factory());
backend.add(mockServices.userInfo.factory());
// An empty catalog, so pages cannot be attached to entities here.
backend.add(catalogServiceMock.factory());

backend.add(import('../src'));

backend.start();
