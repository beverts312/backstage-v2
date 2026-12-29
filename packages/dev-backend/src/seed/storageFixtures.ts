import { createServiceFactory } from '@backstage/backend-plugin-api';
import {
  createInMemoryStorageService,
  StorageBucketTarget,
  storageServiceRef,
} from '@beverts312/backstage-plugin-storage-node';

/** Files in the buckets of examples/cloud-resources.yaml. The others are empty. */
const FILES: Array<[StorageBucketTarget, Record<string, string>]> = [
  [
    {
      vendor: 'aws',
      bucket: 'example-prod-assets',
      accountId: '123456789012',
    },
    {
      'robots.txt': 'User-agent: *\n',
      'css/site.css': 'body { margin: 0; }\n',
      'js/app.js': "console.log('Hello');\n",
      'js/vendor/library.js': '// A library\n',
    },
  ],
  [
    { vendor: 'google', bucket: 'analytics-exports-4821' },
    {
      'README.md': '# Exports\n',
      '2026/11/visits.csv': 'day,visits\n2026-11-01,42\n',
      '2026/12/visits.csv': 'day,visits\n2026-12-01,57\n',
    },
  ],
];

/**
 * Keeps the buckets that the storage plugin browses in memory, so nothing here can
 * reach a real one. Changes stay until the backend starts again.
 */
export const storageFixturesServiceFactory = createServiceFactory({
  service: storageServiceRef,
  deps: {},
  async factory() {
    const storage = createInMemoryStorageService();
    for (const [target, files] of FILES) {
      const bucket = await storage.connect(target);
      for (const [key, text] of Object.entries(files)) {
        await bucket.put(key, Buffer.from(text), { contentType: 'text/plain' });
      }
    }
    return storage;
  },
});
