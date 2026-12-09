import { createBackend } from '@backstage/backend-defaults';
import { mockServices } from '@backstage/backend-test-utils';

// Standalone backend for the rss plugin, with mock auth. Configure feeds with
//   yarn start --config ../../app-config.yaml
// then, for example,
//   curl http://localhost:7007/api/rss/health
//   curl http://localhost:7007/api/rss/feeds
const backend = createBackend();
backend.add(mockServices.auth.factory());
backend.add(mockServices.httpAuth.factory());
backend.add(import('../src'));
backend.start();
