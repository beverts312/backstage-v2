import { createBackend } from '@backstage/backend-defaults';
import { mockServices } from '@backstage/backend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';

// Development backend for searching security policies: the security backend, the
// search backend (with the in-memory Lunr engine) and this collator.
//
// Run `yarn start` in this package, add policies with the security API, then:
//
//   curl 'http://localhost:7007/api/search/query?term=backups'

const backend = createBackend();

// Mock auth so the APIs can be called without signing in.
backend.add(mockServices.auth.factory());
backend.add(mockServices.httpAuth.factory());
// Allow every permission, as there is no permission backend here.
backend.add(
  mockServices.permissions.factory({ result: AuthorizeResult.ALLOW }),
);

backend.add(import('@beverts312/backstage-plugin-security-backend'));
backend.add(import('@backstage/plugin-search-backend'));
backend.add(import('../src'));

backend.start();
