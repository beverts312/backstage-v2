import { createBackend } from '@backstage/backend-defaults';
import { mockServices } from '@backstage/backend-test-utils';

// Standalone backend for the ubiquiti plugin, with mock auth and every
// permission allowed. It needs a console in `ubiquiti.consoles`.
// packages/dev-backend has a fake one, and the app's permission policy, so it
// is usually the better choice.
const backend = createBackend();
backend.add(mockServices.auth.factory());
backend.add(mockServices.httpAuth.factory());
backend.add(import('../src'));
backend.start();
