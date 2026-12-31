import {
  CloudProvider,
  DiscoveredResource,
} from '@beverts312/backstage-plugin-cloud-resources-import';

const PROJECT = 'example-sandbox';

const inProject = (
  resource: Omit<DiscoveredResource, 'vendor' | 'account' | 'accountAlias'>,
): DiscoveredResource => ({
  vendor: 'google',
  account: { externalId: PROJECT },
  accountAlias: PROJECT,
  region: 'us-central1',
  ...resource,
});

/** A made-up Google Cloud project, for examples/cloud-import. */
export const cloudImportFixtures: CloudProvider = {
  vendor: 'google',
  mappings: [
    { vendor: 'google', type: 'account', managedFields: ['accountId'] },
    {
      vendor: 'google',
      type: 'bucket',
      managedFields: ['versioning', 'encryptionKey'],
    },
    { vendor: 'google', type: 'key', managedFields: ['purpose'] },
    { vendor: 'google', type: 'topic', managedFields: ['subscribers'] },
    { vendor: 'google', type: 'container-service', managedFields: ['image'] },
  ],
  scopes: async () => [{ id: PROJECT }],
  async *discover() {
    const key = `cloudkms.googleapis.com/projects/${PROJECT}/locations/us-central1/keyRings/main/cryptoKeys/uploads-key`;
    const service = `run.googleapis.com/projects/${PROJECT}/locations/us-central1/services/resizer`;
    yield {
      vendor: 'google',
      type: 'account',
      externalId: PROJECT,
      name: PROJECT,
      spec: { accountId: PROJECT },
    };
    yield inProject({
      type: 'key',
      externalId: key,
      name: 'uploads-key',
      spec: { purpose: 'encrypt' },
    });
    yield inProject({
      type: 'bucket',
      externalId: 'example-sandbox-uploads-bucket',
      name: 'uploads',
      spec: { versioning: true },
      references: { encryptionKey: { externalId: key } },
      tags: { env: 'staging' },
    });
    yield inProject({
      type: 'container-service',
      externalId: service,
      name: 'resizer',
      spec: { image: 'us-docker.pkg.dev/example-sandbox/apps/resizer' },
    });
    yield inProject({
      type: 'topic',
      externalId: `pubsub.googleapis.com/projects/${PROJECT}/topics/uploaded`,
      name: 'uploaded',
      references: { subscribers: [{ externalId: service }] },
    });
  },
};
