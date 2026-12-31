import { ActionsRegistryService } from '@backstage/backend-plugin-api/alpha';
import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import {
  ConflictError,
  InputError,
  NotAllowedError,
  NotFoundError,
  ServiceUnavailableError,
} from '@backstage/errors';
import { MEDIA_ASSET_KIND } from '@beverts312/backstage-plugin-media-common';
import { AssetName, AssetWorkflows } from './AssetWorkflows';

const MAX_ASSETS = 50;

/** So that many assets are no burden for the backend, but don't take a minute either. */
const AT_ONCE = 5;

type SchemaOptions = Parameters<ActionsRegistryService['register']>[0];
type Zod = Parameters<SchemaOptions['schema']['input']>[0];

const HOW_TO_FIND = `To find assets, look in the catalog for entities of the kind ${MEDIA_ASSET_KIND}.`;

function parseAsset(ref: string): AssetName {
  let parsed;
  try {
    parsed = parseEntityRef(ref, {
      defaultKind: MEDIA_ASSET_KIND,
      defaultNamespace: 'default',
    });
  } catch {
    throw new InputError(`'${ref}' is not an entity ref`);
  }
  if (parsed.kind.toLowerCase() !== MEDIA_ASSET_KIND.toLowerCase()) {
    throw new InputError(`'${ref}' is not a media asset`);
  }
  const { namespace, name } = parsed;
  return { namespace, name };
}

const toRef = (asset: AssetName) =>
  stringifyEntityRef({ kind: MEDIA_ASSET_KIND, ...asset });

/** One error for when nothing worked. */
function failureOf(failed: { asset: string; error: Error }[]): Error {
  // MCP clients are only shown the message of errors with a common name.
  const type = [ConflictError, InputError, NotAllowedError, NotFoundError].find(
    ({ name }) => failed.every(({ error }) => error.name === name),
  );
  return new (type ?? ServiceUnavailableError)(
    failed.map(({ asset, error }) => `${asset}: ${error.message}`).join('; '),
  );
}

/**
 * Registers the actions that software templates and MCP clients can use. They run as the
 * user who started the template or signed in to the MCP client, with the same checks and
 * audit events as the API.
 */
export function registerWorkflowActions(options: {
  actionsRegistry: ActionsRegistryService;
  assetWorkflows: AssetWorkflows;
}) {
  const { actionsRegistry, assetWorkflows } = options;

  actionsRegistry.register({
    name: 'list-asset-workflows',
    title: 'List the workflows of a media asset',
    description: `Lists the workflows that the user may run on a media asset, such as to make a thumbnail or a proxy or to extract metadata, with how the last run of each went. Also use it to follow a run after media:run-asset-workflow. It is empty for an asset that the user may not edit. ${HOW_TO_FIND}`,
    attributes: { readOnly: true, destructive: false, idempotent: true },
    schema: {
      input: z =>
        z.object({
          asset: z
            .string()
            .describe(
              'Entity ref of an asset, such as mediaasset:default/beach',
            ),
        }),
      output: z =>
        z.object({
          workflows: z.array(
            z.object({
              id: z.string().describe('For media:run-asset-workflow'),
              title: z.string(),
              description: z.string().optional(),
              run: runSchema(z)
                .optional()
                .describe(
                  'The last run. Missing if there was none, or if it was too long ago',
                ),
            }),
          ),
          isUnavailable: z
            .boolean()
            .optional()
            .describe(
              "Whether Temporal can't be reached, so runs are missing and none can start",
            ),
        }),
    },
    action: async ({ input, credentials }) => ({
      output: await assetWorkflows.list(credentials, parseAsset(input.asset)),
    }),
  });

  actionsRegistry.register({
    name: 'run-asset-workflow',
    title: 'Run a workflow on media assets',
    description: `Starts one workflow on up to ${MAX_ASSETS} media assets, such as to make thumbnails or to extract metadata. The original files are never changed. media:list-asset-workflows has the workflows of an asset. This doesn't wait for the runs: use media:list-asset-workflows to see how they went. Every asset is tried, and the result says which failed and why. ${HOW_TO_FIND}`,
    attributes: { readOnly: false, destructive: false, idempotent: false },
    schema: {
      input: z =>
        z.object({
          workflow: z
            .string()
            .min(1)
            .describe('The ID of the workflow, such as thumbnail or metadata'),
          assets: z
            .array(z.string())
            .min(1)
            .max(MAX_ASSETS)
            .describe(
              'Entity refs of assets, such as mediaasset:default/beach',
            ),
        }),
      output: z =>
        z.object({
          started: z
            .array(z.string())
            .describe('Entity refs of the assets that it was started on'),
          failed: z
            .array(z.object({ asset: z.string(), reason: z.string() }))
            .describe('Those that it was not started on'),
        }),
    },
    action: async ({ input, credentials }) => {
      // All of them, before anything is started.
      const assets = [
        ...new Map(
          input.assets.map(parseAsset).map(asset => [toRef(asset), asset]),
        ),
      ];
      if (!assetWorkflows.isAvailable) {
        throw new ServiceUnavailableError(
          'Workflows are not set up: Backstage has no Temporal cluster',
        );
      }
      const started: string[] = [];
      const failed: { asset: string; error: Error }[] = [];
      for (let i = 0; i < assets.length; i += AT_ONCE) {
        await Promise.all(
          assets.slice(i, i + AT_ONCE).map(async ([ref, asset]) => {
            try {
              await assetWorkflows.start(credentials, asset, input.workflow);
              started.push(ref);
            } catch (error) {
              failed.push({ asset: ref, error: error as Error });
            }
          }),
        );
      }
      if (!started.length) {
        throw failureOf(failed);
      }
      return {
        output: {
          started,
          failed: failed.map(({ asset, error }) => ({
            asset,
            reason: error.message,
          })),
        },
      };
    },
  });
}

function runSchema(z: Zod) {
  return z.object({
    state: z
      .enum(['waiting', 'running', 'done', 'failed'])
      .describe('It is waiting until a worker takes it'),
    startedAt: z.string(),
    finishedAt: z.string().optional(),
    reason: z.string().optional().describe('Why it failed'),
  });
}
