import { createBackend } from '@backstage/backend-defaults';
import { mockServices } from '@backstage/backend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';

// Minimal development backend for the calendar plugin.
//
// Run `yarn start` in this package, then:
//
//   curl http://localhost:7007/api/calendar/health
//   curl -X POST http://localhost:7007/api/calendar/events \
//     -H 'Content-Type: application/json' \
//     -d '{"title":"Standup","start":"2026-10-26T09:00:00-06:00",
//          "end":"2026-10-26T09:15:00-06:00","timeZone":"America/Denver",
//          "rrule":"FREQ=WEEKLY;BYDAY=MO"}'
//   curl 'http://localhost:7007/api/calendar/occurrences?from=2026-10-25T00:00:00Z&to=2026-11-10T00:00:00Z'

const backend = createBackend();

// Mock auth so the plugin API can be called without signing in.
backend.add(mockServices.auth.factory());
backend.add(mockServices.httpAuth.factory());
// Allow every permission, as there is no permission backend here.
backend.add(
  mockServices.permissions.factory({ result: AuthorizeResult.ALLOW }),
);

backend.add(import('../src'));

backend.start();
