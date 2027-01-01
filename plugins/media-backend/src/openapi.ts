import {
  MEDIA_ASSET_TYPES,
  MEDIA_FILE_ROLES,
} from '@beverts312/backstage-plugin-media-common';

const text = { type: 'string' };
const flag = { type: 'boolean' };
const count = { type: 'integer' };
const time = { type: 'string', format: 'date-time' };
const list = (items: object) => ({ type: 'array', items });
const object = (properties: object, required: string[] = []) => ({
  type: 'object',
  properties,
  ...(required.length && { required }),
});
const coordinates = object(
  {
    latitude: { type: 'number', minimum: -90, maximum: 90 },
    longitude: { type: 'number', minimum: -180, maximum: 180 },
  },
  ['latitude', 'longitude'],
);
const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

const path = (name: string, description?: string) => ({
  name,
  in: 'path',
  required: true,
  description,
  schema: text,
});
const query = (name: string, description: string, schema: object = text) => ({
  name,
  in: 'query',
  description,
  schema,
});
const asset = [
  path('namespace', 'The namespace of the MediaAsset entity.'),
  path('name', 'The name of the MediaAsset entity.'),
];
const run = path('run', 'The `run` in the input of the workflow.');
const scan = path('scan', 'The `id` of the scan.');
const job = path('job', 'The `id` of the import.');
const index = path('index', 'The place of the file in `spec.files`, from 0.');

const json = (schema: object) => ({ 'application/json': { schema } });
const binary = { '*/*': { schema: { type: 'string', format: 'binary' } } };
const errors = {
  '400': { description: 'Something in the request is invalid.' },
  '403': { description: 'The caller may not do this.' },
  '404': { description: 'It is not there, or the caller may not see it.' },
};
const answer = (schema: string, description: string) => ({
  '200': { description, content: json(ref(schema)) },
  ...errors,
});
const fileAnswers = {
  '200': { description: 'The file.', content: binary },
  '206': { description: 'The range that was asked for.', content: binary },
  '304': { description: 'It has not changed.' },
  ...errors,
  '416': { description: 'The range is outside the file.' },
};

/**
 * What the plugin serves at `/openapi.json`, for the catalog. Nothing checks requests against
 * it, so change it along with the routers.
 */
export const spec = {
  openapi: '3.0.3',
  info: {
    title: 'media',
    version: '1',
    description:
      'The files of media assets, changes to assets, imports of files in buckets, scans for them, and workflows.',
  },
  paths: {
    '/api/media/assets/{namespace}/{name}/files/{index}': {
      get: {
        operationId: 'GetAssetFile',
        summary: 'Read a file of an asset. HEAD works too.',
        description: 'Takes the cookie of a user as well as a token.',
        parameters: [
          ...asset,
          index,
          {
            ...query('download', 'If present, browsers save the file.'),
            allowEmptyValue: true,
          },
        ],
        responses: {
          ...fileAnswers,
          '302': { description: 'To a signed URL, for a file in a bucket.' },
        },
      },
    },
    '/api/media/details/{namespace}/{name}': {
      get: {
        operationId: 'GetAssetDetails',
        summary: 'Get what the YAML of an asset says, to edit it.',
        parameters: asset,
        responses: answer(
          'MediaAssetEditInfo',
          'The details, or why they can not be changed.',
        ),
      },
      put: {
        operationId: 'UpdateAssetDetails',
        summary: 'Change the details, relations or access of an asset.',
        parameters: asset,
        requestBody: {
          required: true,
          content: json(
            object(
              {
                version: {
                  type: 'string',
                  description: 'The one that was read before.',
                },
                change: ref('MediaAssetChange'),
              },
              ['version', 'change'],
            ),
          ),
        },
        responses: {
          '200': {
            description: 'Which fields were changed.',
            content: json(
              object({ changed: list(text), commitUrl: text }, ['changed']),
            ),
          },
          ...errors,
          '409': { description: 'Someone else changed it in the meantime.' },
        },
      },
    },
    '/api/media/collections': {
      post: {
        operationId: 'CreateCollection',
        summary: 'Create a collection, without assets.',
        requestBody: {
          required: true,
          content: json(ref('MediaCollectionRequest')),
        },
        responses: {
          '201': {
            description: 'The new collection, and where its YAML is.',
            content: json(
              object({ entityRef: text, source: text }, [
                'entityRef',
                'source',
              ]),
            ),
          },
          ...errors,
        },
      },
    },
    '/api/media/imports': {
      get: {
        operationId: 'GetImportInfo',
        summary: 'Get what to know before importing a file of a bucket.',
        parameters: [
          {
            ...query('bucket', 'Entity ref of a bucket or file system.'),
            required: true,
          },
        ],
        responses: answer('MediaImportInfo', 'About the bucket.'),
      },
      post: {
        operationId: 'ImportFile',
        summary: 'Make an asset of a file in a bucket.',
        requestBody: {
          required: true,
          content: json(ref('MediaImportRequest')),
        },
        responses: {
          '201': {
            description: 'The new asset, and where its YAML is.',
            content: json(
              object({ entityRef: text, source: text }, [
                'entityRef',
                'source',
              ]),
            ),
          },
          ...errors,
        },
      },
    },
    '/api/media/import-jobs': {
      get: {
        operationId: 'ListImportJobs',
        summary: "List the user's latest imports of many files.",
        responses: answer('MediaImportJobList', 'The newest first.'),
      },
      post: {
        operationId: 'StartImportJob',
        summary: 'Make assets of many files in a bucket, in the background.',
        requestBody: {
          required: true,
          content: json(ref('MediaImportJobRequest')),
        },
        responses: {
          '201': {
            description:
              'The import, without files that another one has to import yet.',
            content: json(ref('MediaImportJob')),
          },
          ...errors,
          '409': { description: 'Other imports have all of the files.' },
        },
      },
    },
    '/api/media/import-jobs/{job}': {
      get: {
        operationId: 'GetImportJob',
        summary: 'Get how far an import of many files is.',
        parameters: [job],
        responses: answer('MediaImportJob', 'The import.'),
      },
    },
    '/api/media/import-jobs/{job}/files': {
      get: {
        operationId: 'ListImportJobFiles',
        summary: 'List the files of an import, and what became of them.',
        parameters: [
          job,
          query('after', 'The `nextAfter` of the page before.'),
          query('limit', 'From 1 to 1000. Defaults to 200.'),
          query('state', 'Only pending, imported, failed or skipped.'),
        ],
        responses: answer('MediaImportJobFileList', 'In their order.'),
      },
    },
    '/api/media/import-jobs/{job}/stop': {
      post: {
        operationId: 'StopImportJob',
        summary: 'Stop an import after the file that it is at.',
        parameters: [job],
        responses: answer('MediaImportJob', 'The import.'),
      },
    },
    '/api/media/scans': {
      get: {
        operationId: 'ListScans',
        summary: 'List the latest scans for media files without an asset.',
        responses: answer('MediaScanList', 'The newest first.'),
      },
      post: {
        operationId: 'StartScan',
        summary: 'Scan a bucket or file system, or a folder in it.',
        requestBody: {
          required: true,
          content: json(object({ bucket: text, folder: text }, ['bucket'])),
        },
        responses: {
          '201': {
            description:
              'The scan. If one is running for the same folder, that one.',
            content: json(ref('MediaScan')),
          },
          ...errors,
        },
      },
    },
    '/api/media/scans/{scan}': {
      get: {
        operationId: 'GetScan',
        summary: 'Get how far a scan is.',
        parameters: [scan],
        responses: answer('MediaScan', 'The scan.'),
      },
    },
    '/api/media/scans/{scan}/files': {
      get: {
        operationId: 'ListScanFiles',
        summary: 'List the media files without an asset that a scan found.',
        parameters: [
          scan,
          query('after', 'The `nextAfter` of the page before.'),
          query('limit', 'From 1 to 1000. Defaults to 200.'),
          query('type', 'Only audio, video or image.'),
          query('search', 'Only files with this in their path.'),
        ],
        responses: answer('MediaScanFileList', 'By path.'),
      },
    },
    '/api/media/scans/{scan}/stop': {
      post: {
        operationId: 'StopScan',
        summary: 'Stop a scan, and keep what it found.',
        parameters: [scan],
        responses: answer('MediaScan', 'The scan.'),
      },
    },
    '/api/media/storage': {
      get: {
        operationId: 'GetStorage',
        summary: 'Get the default buckets and the mounted file systems.',
        responses: answer('MediaStorageInfo', 'Their entity refs.'),
      },
    },
    '/api/media/storage/usage': {
      get: {
        operationId: 'GetStorageUsage',
        summary: 'Get how much the assets that the user may see take up.',
        responses: answer('MediaStorageUsage', 'For each storage location.'),
      },
    },
    '/api/media/workflows/{namespace}/{name}': {
      get: {
        operationId: 'ListAssetWorkflows',
        summary: 'List the workflows that the user may run on an asset.',
        parameters: asset,
        responses: answer('MediaWorkflowList', 'Each with its last run.'),
      },
    },
    '/api/media/workflows/{namespace}/{name}/{workflow}': {
      post: {
        operationId: 'StartAssetWorkflow',
        summary: 'Start a workflow for an asset.',
        parameters: [...asset, path('workflow', 'The ID of the workflow.')],
        responses: {
          '202': {
            description: 'It will run.',
            content: json(ref('MediaWorkflowInfo')),
          },
          ...errors,
          '409': { description: 'It is already running.' },
        },
      },
    },
    '/api/media/workflow-runs': {
      get: {
        operationId: 'ListWorkflowRuns',
        summary: 'List the latest runs for all assets that the user may edit.',
        parameters: [
          query('limit', 'The most runs to return.', {
            type: 'integer',
            minimum: 1,
            maximum: 1000,
            default: 50,
          }),
        ],
        responses: answer('MediaWorkflowRunList', 'The newest first.'),
      },
    },
    '/api/media/workflow-runs/{namespace}/{name}': {
      get: {
        operationId: 'ListAssetWorkflowRuns',
        summary: 'List the runs for one asset.',
        parameters: [
          ...asset,
          query('limit', 'The most runs to return.', {
            type: 'integer',
            minimum: 1,
            maximum: 1000,
            default: 50,
          }),
        ],
        responses: answer('MediaWorkflowRunList', 'The newest first.'),
      },
    },
    '/api/media/runs/{run}': {
      get: {
        operationId: 'GetRun',
        summary: 'For workers: get the asset of a run.',
        description:
          'The paths under `/runs` are only for services, only work while the workflow is running, and are only there if `temporal.connections` has a cluster.',
        parameters: [run],
        responses: answer('MediaRunInfo', 'The type and files of the asset.'),
      },
    },
    '/api/media/runs/{run}/files/{index}': {
      get: {
        operationId: 'GetRunFile',
        summary: 'For workers: read a file of the asset.',
        parameters: [run, index],
        responses: fileAnswers,
      },
    },
    '/api/media/runs/{run}/outputs/{role}': {
      put: {
        operationId: 'AddRunOutput',
        summary: 'For workers: add a file to the asset.',
        parameters: [
          run,
          {
            ...path('role', 'What the file is for.'),
            schema: {
              type: 'string',
              enum: MEDIA_FILE_ROLES.filter(role => role !== 'original'),
            },
          },
          query('label', 'Tells files with the same role apart.'),
          query('codec', 'Such as `h264`.'),
          query('width', 'In pixels.', { type: 'integer', minimum: 1 }),
          query('height', 'In pixels.', { type: 'integer', minimum: 1 }),
        ],
        requestBody: { required: true, content: binary },
        responses: answer('MediaFile', 'The file, as the asset has it.'),
      },
    },
    '/api/media/runs/{run}/metadata': {
      put: {
        operationId: 'SetRunMetadata',
        summary: 'For workers: set what was found out about a file.',
        parameters: [run],
        requestBody: {
          required: true,
          content: json(
            object(
              {
                file: object(
                  {
                    store: text,
                    path: text,
                    size: count,
                    width: count,
                    height: count,
                    codec: text,
                    sha256: text,
                  },
                  ['store', 'path'],
                ),
                duration: { type: 'number', description: 'In seconds.' },
                capturedAt: text,
                metadata: { type: 'object' },
              },
              ['file'],
            ),
          ),
        },
        responses: { '204': { description: 'It is written.' }, ...errors },
      },
    },
  },
  components: {
    schemas: {
      MediaFile: object(
        {
          role: { type: 'string', enum: MEDIA_FILE_ROLES },
          label: text,
          store: text,
          path: text,
          mimeType: text,
          size: count,
          width: count,
          height: count,
          codec: text,
          sha256: text,
        },
        ['role', 'store', 'path', 'mimeType'],
      ),
      MediaAssetDetails: object(
        { title: text, description: text, tags: list(text), system: text },
        ['tags'],
      ),
      MediaAssetSharing: object(
        {
          owner: text,
          access: object({
            readers: list(text),
            editors: list(text),
            admins: list(text),
          }),
        },
        ['owner'],
      ),
      MediaAssetChange: object({
        details: ref('MediaAssetDetails'),
        relatedTo: list(text),
        location: {
          ...coordinates,
          nullable: true,
          description: 'Null takes out the one that was set by hand.',
        },
        sharing: ref('MediaAssetSharing'),
      }),
      MediaCollectionRequest: object(
        { title: text, description: text, sharing: ref('MediaAssetSharing') },
        ['title', 'sharing'],
      ),
      MediaAssetEditInfo: object(
        {
          isEditable: flag,
          version: text,
          details: ref('MediaAssetDetails'),
          relatedTo: list(text),
          location: coordinates,
          sharing: ref('MediaAssetSharing'),
          canShare: flag,
          source: text,
          url: text,
          problem: text,
        },
        ['isEditable', 'source'],
      ),
      MediaImportRequest: object(
        {
          bucket: text,
          path: text,
          details: ref('MediaAssetDetails'),
          relatedTo: list(text),
          capturedAt: text,
          sharing: ref('MediaAssetSharing'),
        },
        ['bucket', 'path', 'details', 'sharing'],
      ),
      MediaImportInfo: object(
        {
          isPublic: flag,
          target: text,
          workflows: list(
            object(
              {
                id: text,
                title: text,
                description: text,
                types: list({ type: 'string', enum: MEDIA_ASSET_TYPES }),
                isAutomatic: flag,
              },
              ['id', 'title', 'types'],
            ),
          ),
        },
        ['isPublic', 'target'],
      ),
      MediaImportJobRequest: object(
        {
          bucket: text,
          files: list(
            object(
              {
                path: text,
                title: text,
                capturedAt: text,
                relatedTo: list(text),
              },
              ['path'],
            ),
          ),
          details: ref('MediaAssetDetails'),
          relatedTo: list(text),
          sharing: ref('MediaAssetSharing'),
          workflows: list(text),
        },
        ['bucket', 'files', 'details', 'sharing'],
      ),
      MediaImportJob: object(
        {
          id: text,
          bucket: text,
          state: { type: 'string', enum: ['running', 'done', 'stopped'] },
          isStopping: flag,
          startedBy: text,
          startedAt: time,
          finishedAt: time,
          total: count,
          imported: count,
          failed: count,
        },
        [
          ...['id', 'bucket', 'state', 'startedBy', 'startedAt'],
          ...['total', 'imported', 'failed'],
        ],
      ),
      MediaImportJobList: object({ jobs: list(ref('MediaImportJob')) }, [
        'jobs',
      ]),
      MediaImportJobFileList: object(
        {
          files: list(
            object(
              {
                path: text,
                state: {
                  type: 'string',
                  enum: ['pending', 'imported', 'failed', 'skipped'],
                },
                entityRef: text,
                message: text,
              },
              ['path', 'state'],
            ),
          ),
          nextAfter: count,
        },
        ['files'],
      ),
      MediaScan: object(
        {
          id: text,
          bucket: text,
          folder: text,
          state: {
            type: 'string',
            enum: ['running', 'done', 'failed', 'stopped'],
          },
          startedBy: text,
          startedAt: time,
          finishedAt: time,
          seen: count,
          found: count,
          reason: text,
        },
        [
          ...['id', 'bucket', 'folder', 'state', 'startedBy', 'startedAt'],
          ...['seen', 'found'],
        ],
      ),
      MediaScanList: object({ scans: list(ref('MediaScan')) }, ['scans']),
      MediaScanFileList: object(
        {
          files: list(
            object(
              {
                path: text,
                type: { type: 'string', enum: MEDIA_ASSET_TYPES },
                size: count,
                updated: time,
              },
              ['path', 'type', 'size', 'updated'],
            ),
          ),
          nextAfter: text,
        },
        ['files'],
      ),
      MediaStorageInfo: object({
        entityBucket: text,
        thumbnailBucket: text,
        proxyBucket: text,
        fileSystems: list(
          object({ ref: text, isAvailable: flag }, ['ref', 'isAvailable']),
        ),
      }),
      MediaStorageUsage: object(
        {
          locations: list(
            object(
              {
                id: text,
                name: text,
                ref: text,
                type: { type: 'string', enum: ['s3', 'gcs', 'file'] },
                files: count,
                bytes: count,
                unsizedFiles: count,
                monthlyCost: { type: 'number', description: 'In USD.' },
              },
              ['id', 'name', 'files', 'bytes', 'unsizedFiles'],
            ),
          ),
          hasCosts: flag,
        },
        ['locations', 'hasCosts'],
      ),
      MediaWorkflowRun: object(
        {
          state: {
            type: 'string',
            enum: ['waiting', 'running', 'done', 'failed'],
          },
          startedAt: time,
          finishedAt: time,
          reason: text,
        },
        ['state', 'startedAt'],
      ),
      MediaWorkflowInfo: object(
        {
          id: text,
          title: text,
          description: text,
          run: ref('MediaWorkflowRun'),
        },
        ['id', 'title'],
      ),
      MediaWorkflowList: object(
        { workflows: list(ref('MediaWorkflowInfo')), isUnavailable: flag },
        ['workflows'],
      ),
      MediaWorkflowRunList: object(
        {
          runs: list({
            allOf: [
              ref('MediaWorkflowRun'),
              object(
                {
                  id: text,
                  asset: text,
                  assetTitle: text,
                  workflowTitle: text,
                  startedBy: text,
                  temporal: object({
                    namespace: text,
                    workflowId: text,
                    runId: text,
                  }),
                },
                ['id', 'asset', 'workflowTitle', 'startedBy'],
              ),
            ],
          }),
          hasMore: flag,
          isUnavailable: flag,
          isOff: flag,
        },
        ['runs'],
      ),
      MediaRunInfo: object(
        {
          asset: text,
          workflow: text,
          type: { type: 'string', enum: MEDIA_ASSET_TYPES },
          duration: { type: 'number', description: 'In seconds.' },
          files: list(ref('MediaFile')),
          source: {
            type: 'integer',
            description: 'The place of the best file to make others from.',
          },
        },
        ['asset', 'workflow', 'type', 'files'],
      ),
    },
  },
};
