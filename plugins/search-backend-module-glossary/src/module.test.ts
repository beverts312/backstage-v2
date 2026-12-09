import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { searchIndexRegistryExtensionPoint } from '@backstage/plugin-search-backend-node/alpha';
import { GlossaryCollatorFactory } from './collators/GlossaryCollatorFactory';
import { DEFAULT_SCHEDULE } from './config';
import { searchModuleGlossaryCollator } from './module';

describe('searchModuleGlossaryCollator', () => {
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
        searchModuleGlossaryCollator,
        mockServices.rootConfig.factory({ data: config }),
        mockServices.scheduler.mock({ createScheduledTaskRunner }).factory,
      ],
    });
    return { addCollator, createScheduledTaskRunner };
  }

  it('registers the glossary collator on the default schedule', async () => {
    const { addCollator, createScheduledTaskRunner } = await start();

    expect(addCollator).toHaveBeenCalledWith({
      schedule: expect.anything(),
      factory: expect.any(GlossaryCollatorFactory),
    });
    expect(createScheduledTaskRunner).toHaveBeenCalledWith(DEFAULT_SCHEDULE);
  });

  it('reads the schedule from config', async () => {
    const { createScheduledTaskRunner } = await start({
      search: {
        collators: {
          glossary: {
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
