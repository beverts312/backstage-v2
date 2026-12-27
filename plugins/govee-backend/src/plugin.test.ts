import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { goveePermissions } from '@beverts312/backstage-plugin-govee-common';
import { goveePlugin } from './plugin';

it('registers its permissions', async () => {
  const registry = mockServices.permissionsRegistry.mock();
  await startTestBackend({ features: [goveePlugin, registry.factory] });
  expect(registry.addPermissions).toHaveBeenCalledWith(goveePermissions);
});
