const text = { type: 'string' };
const bytes = { type: 'integer', description: 'In bytes.' };
const usd = { type: 'number', description: 'In USD, if the price is known.' };
const file = { schema: { type: 'string', format: 'binary' } };

const entity = ['namespace', 'name'].map(name => ({
  name,
  in: 'path',
  required: true,
  description: `The ${name} of the Resource entity of the bucket or file system.`,
  schema: text,
}));
const key = {
  name: 'key',
  in: 'query',
  required: true,
  description: 'The full name of the object, with its folders.',
  schema: text,
};
const errors = {
  '400': { description: 'Something in the request is invalid.' },
  '403': { description: 'The user does not have the permission.' },
  '404': { description: 'There is no such bucket, file system or object.' },
};

/**
 * What the plugin serves at `/openapi.json`, for the catalog. Nothing checks requests against
 * it, so change it along with the router.
 */
export const spec = {
  openapi: '3.0.3',
  info: {
    title: 'storage',
    version: '1',
    description:
      'Browse the buckets and mounted file systems in the catalog, and change the objects of buckets.',
  },
  paths: {
    '/api/storage/buckets/{namespace}/{name}/objects': {
      get: {
        operationId: 'ListObjects',
        summary: 'List what is directly in a folder.',
        parameters: [
          ...entity,
          {
            name: 'prefix',
            in: 'query',
            description:
              'The folder, ending in a slash. The default is the root.',
            schema: text,
          },
          {
            name: 'pageToken',
            in: 'query',
            description: 'The `nextPageToken` of the page before.',
            schema: text,
          },
        ],
        responses: {
          '200': {
            description: 'A page of folders and objects.',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/StorageObjectList' },
              },
            },
          },
          ...errors,
        },
      },
      put: {
        operationId: 'UploadObject',
        summary: 'Upload an object to a bucket.',
        parameters: [
          ...entity,
          key,
          {
            name: 'overwrite',
            in: 'query',
            description: 'Whether to replace an object that is already there.',
            schema: { type: 'string', enum: ['true', 'false'] },
          },
        ],
        requestBody: { required: true, content: { '*/*': file } },
        responses: {
          '204': { description: 'It is stored.' },
          ...errors,
          '409': { description: 'There already is an object with this name.' },
          '413': { description: 'The file is over the limit.' },
        },
      },
      delete: {
        operationId: 'DeleteObject',
        summary: 'Delete an object from a bucket.',
        parameters: [...entity, key],
        responses: { '204': { description: 'It is gone.' }, ...errors },
      },
    },
    '/api/storage/buckets/{namespace}/{name}/usage': {
      get: {
        operationId: 'GetBucketUsage',
        summary: 'Get how large a bucket is, and about what that costs.',
        parameters: entity,
        responses: {
          '200': {
            description: 'What the provider last reported.',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/BucketUsage' },
              },
            },
          },
          ...errors,
        },
      },
    },
    '/api/storage/download/{namespace}/{name}': {
      get: {
        operationId: 'DownloadObject',
        summary: 'Download an object or file. HEAD works too.',
        description: 'Takes the cookie of a user as well as a token.',
        parameters: [...entity, key],
        responses: {
          '200': {
            description: 'The object, as an attachment.',
            content: { '*/*': file },
          },
          ...errors,
        },
      },
    },
  },
  components: {
    schemas: {
      StorageObjectList: {
        type: 'object',
        required: ['folders', 'objects', 'maxUploadBytes'],
        properties: {
          folders: { type: 'array', items: text },
          objects: {
            type: 'array',
            items: {
              type: 'object',
              required: ['key', 'size', 'updated'],
              properties: {
                key: text,
                size: bytes,
                updated: { type: 'string', format: 'date-time' },
              },
            },
          },
          nextPageToken: text,
          maxUploadBytes: bytes,
        },
      },
      BucketUsage: {
        type: 'object',
        required: ['bytes', 'classes'],
        properties: {
          reportedAt: { type: 'string', format: 'date-time' },
          bytes,
          classes: {
            type: 'array',
            items: {
              type: 'object',
              required: ['storageClass', 'bytes'],
              properties: { storageClass: text, bytes, monthlyCost: usd },
            },
          },
          monthlyCost: usd,
        },
      },
    },
  },
};
