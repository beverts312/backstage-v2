import { createBackend } from '@backstage/backend-defaults';
import { mockServices } from '@backstage/backend-test-utils';

// Standalone backend for the gcs plugin, with mock auth. Configure buckets in
// the app config, then, for example,
//   curl -H 'Authorization: Bearer mock-user-token' \
//     http://localhost:7007/api/gcs/buckets/<bucket>/objects/<key>
const backend = createBackend();
backend.add(mockServices.auth.factory());
backend.add(mockServices.httpAuth.factory());
backend.add(import('../src'));
backend.start();
