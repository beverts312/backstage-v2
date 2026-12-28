import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { nestPermissions } from '@beverts312/backstage-plugin-nest-common';
import { nestPlugin } from './plugin';

it('registers its permissions', async () => {
  const registry = mockServices.permissionsRegistry.mock();
  await startTestBackend({ features: [nestPlugin, registry.factory] });
  expect(registry.addPermissions).toHaveBeenCalledWith(nestPermissions);
});
