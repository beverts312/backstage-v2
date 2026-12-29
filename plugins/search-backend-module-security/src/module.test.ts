import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { searchIndexRegistryExtensionPoint } from '@backstage/plugin-search-backend-node/alpha';
import { SecurityPolicyCollatorFactory } from './collators/SecurityPolicyCollatorFactory';
import { DEFAULT_SCHEDULE } from './config';
import { searchModuleSecurityCollator } from './module';

describe('searchModuleSecurityCollator', () => {
  async function start(config: object = {}) {
    const addCollator = jest.fn();
    const createScheduledTaskRunner = jest.fn(() => ({ run: jest.fn() }));
    await startTestBackend({
      extensionPoints: [
        [
          searchIndexRegistryExtensionPoint,
          { addCollator, addDecorator: jest.fn() },
        ],
      ],
      features: [
        searchModuleSecurityCollator,
        mockServices.rootConfig.factory({ data: config }),
        mockServices.scheduler.mock({ createScheduledTaskRunner }).factory,
      ],
    });
    return { addCollator, createScheduledTaskRunner };
  }

  it('registers the policy collator on the default schedule', async () => {
    const { addCollator, createScheduledTaskRunner } = await start();

    expect(addCollator).toHaveBeenCalledWith({
      schedule: expect.anything(),
      factory: expect.any(SecurityPolicyCollatorFactory),
    });
    expect(createScheduledTaskRunner).toHaveBeenCalledWith(DEFAULT_SCHEDULE);
  });

  it('reads the schedule from config', async () => {
    const { createScheduledTaskRunner } = await start({
      search: {
        collators: {
          security: {
            schedule: {
              frequency: { minutes: 30 },
              timeout: { minutes: 5 },
            },
          },
        },
      },
    });

    expect(createScheduledTaskRunner).toHaveBeenCalledWith({
      frequency: { minutes: 30 },
      timeout: { minutes: 5 },
    });
  });
});
