import { createBackend } from '@backstage/backend-defaults';
import { mockServices } from '@backstage/backend-test-utils';

// Minimal development backend: the catalog with the cloud resources module.
//
// Run `yarn start` in this package, then:
//
//   curl http://localhost:7007/api/catalog/entities?filter=kind=resource

const backend = createBackend();

// Mock auth so the catalog API can be called without signing in.
backend.add(mockServices.auth.factory());
backend.add(mockServices.httpAuth.factory());

backend.add(import('@backstage/plugin-catalog-backend'));
backend.add(import('../src'));

backend.start();
