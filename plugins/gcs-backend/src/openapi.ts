/**
 * What the plugin serves at `/openapi.json`, for the catalog. Nothing checks requests against
 * it, so change it along with the router.
 */
export const spec = {
  openapi: '3.0.3',
  info: {
    title: 'gcs',
    version: '1',
    description:
      'Serves the objects of the Google Cloud Storage buckets in `gcs.buckets` whose `http` setting is `authenticated` or `public`.',
  },
  paths: {
    '/api/gcs/buckets/{bucket}/objects/{key}': {
      get: {
        operationId: 'GetObject',
        summary: 'Read an object. HEAD works too.',
        description:
          'Public buckets need no sign-in. The others take a token or the cookie of a user.',
        parameters: [
          {
            name: 'bucket',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
          {
            name: 'key',
            in: 'path',
            required: true,
            description:
              'The name of the object, which may have slashes. If it is empty or ends in one, the index document of the bucket is served.',
            schema: { type: 'string' },
          },
          {
            name: 'download',
            in: 'query',
            description: 'If present, browsers save the object.',
            allowEmptyValue: true,
            schema: { type: 'string' },
          },
          {
            name: 'Range',
            in: 'header',
            description: 'A single range of bytes.',
            schema: { type: 'string' },
          },
        ],
        responses: {
          '200': {
            description: 'The object, with its own content type.',
            content: {
              '*/*': { schema: { type: 'string', format: 'binary' } },
            },
          },
          '206': {
            description: 'The range that was asked for.',
            content: {
              '*/*': { schema: { type: 'string', format: 'binary' } },
            },
          },
          '304': { description: 'It has not changed.' },
          '404': {
            description:
              'There is no such object, or its bucket is not served.',
          },
          '416': { description: 'The range is outside the object.' },
        },
      },
    },
  },
};
