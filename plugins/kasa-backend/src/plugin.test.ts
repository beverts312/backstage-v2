import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { kasaPermissions } from '@beverts312/backstage-plugin-kasa-common';
import { kasaPlugin } from './plugin';

it('registers its permissions', async () => {
  const permissionsRegistry = mockServices.permissionsRegistry.mock();
  await startTestBackend({
    features: [kasaPlugin, permissionsRegistry.factory],
  });
  expect(permissionsRegistry.addPermissions).toHaveBeenCalledWith(
    kasaPermissions,
  );
});
