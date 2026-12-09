import { startTestBackend } from '@backstage/backend-test-utils';
import { catalogProcessingExtensionPoint } from '@backstage/plugin-catalog-node';
import { catalogModuleCloudResources } from './module';
import { CloudResourcesProcessor } from './processor/CloudResourcesProcessor';

describe('catalogModuleCloudResources', () => {
  it('registers the cloud resources processor', async () => {
    const addProcessor = jest.fn();
    await startTestBackend({
      extensionPoints: [
        [
          catalogProcessingExtensionPoint,
          {
            addProcessor,
            addEntityProvider: jest.fn(),
            addPlaceholderResolver: jest.fn(),
            setOnProcessingErrorHandler: jest.fn(),
          },
        ],
      ],
      features: [catalogModuleCloudResources],
    });

    expect(addProcessor).toHaveBeenCalledWith(
      expect.any(CloudResourcesProcessor),
    );
  });
});
