import { BackstageCredentials } from '@backstage/backend-plugin-api';
import { ActionsRegistryService } from '@backstage/backend-plugin-api/alpha';
import { parseEntityRef, stringifyEntityRef } from '@backstage/catalog-model';
import {
  InputError,
  NotAllowedError,
  NotFoundError,
  ServiceUnavailableError,
} from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import {
  isKasaDevice,
  KASA_DEVICE_ANNOTATION,
  KasaDevice,
  KasaStateChange,
  normalizeKasaStateChange,
} from '@beverts312/backstage-plugin-kasa-common';
import { KasaController } from './KasaController';

const MAX_TARGETS = 50;

const HOW_TO_FIND = `To find them, look in the catalog for entities with the annotation ${KASA_DEVICE_ANNOTATION} set to 'true'.`;

function parseRef(ref: string): string {
  try {
    return stringifyEntityRef(parseEntityRef(ref, { defaultKind: 'Resource' }));
  } catch {
    throw new InputError(`'${ref}' is not an entity ref`);
  }
}

/** Finds every target, or throws before anything is changed. */
async function findTargets(
  catalog: CatalogService,
  refs: string[],
  credentials: BackstageCredentials,
): Promise<string[]> {
  const entityRefs = [...new Set(refs.map(parseRef))];
  const { items } = await catalog.getEntitiesByRefs(
    { entityRefs },
    { credentials },
  );
  const missing = entityRefs.filter((_, index) => !items[index]);
  if (missing.length) {
    throw new NotFoundError(`Not in the catalog: ${missing.join(', ')}`);
  }
  const others = entityRefs.filter((_, index) => !isKasaDevice(items[index]!));
  if (others.length) {
    throw new InputError(`Not a Kasa device: ${others.join(', ')}`);
  }
  return entityRefs;
}

/** One error for all that failed, which also says what did work. */
function failureOf(
  failed: Array<{ target: string; error: Error }>,
  worked: string[],
): Error {
  const message = [
    ...failed.map(({ target, error }) => `${target}: ${error.message}`),
    ...(worked.length ? [`These did work: ${worked.join(', ')}`] : []),
  ].join('; ');
  // MCP clients are only shown the message of errors with a common name.
  const type = [NotAllowedError, InputError, NotFoundError].find(({ name }) =>
    failed.every(({ error }) => error.name === name),
  );
  return new (type ?? ServiceUnavailableError)(message);
}

function toResult(target: string, device: KasaDevice) {
  const { brightness, lastSeenAt, name, on, outlets, reachable } = device;
  return {
    target,
    name,
    protected: device.protected,
    state: { on, brightness, outlets, reachable, lastSeenAt },
  };
}

/** Does something to every target, also if it fails for some. */
async function forEachTarget(
  targets: string[],
  action: (entityRef: string) => Promise<KasaDevice>,
) {
  const outcomes = await Promise.all(
    targets.map(async target => {
      try {
        return { target, result: toResult(target, await action(target)) };
      } catch (error) {
        return { target, error: error as Error };
      }
    }),
  );
  const failed = outcomes.flatMap(({ target, error }) =>
    error ? [{ target, error }] : [],
  );
  const results = outcomes.flatMap(({ result }) => (result ? [result] : []));
  if (failed.length) {
    throw failureOf(
      failed,
      results.map(({ target }) => target),
    );
  }
  return { output: { results } };
}

/**
 * Registers the actions that software templates and MCP clients can use. They
 * run as the user who started the template or signed in to the MCP client,
 * with the same permission checks, protection and audit events as the API.
 */
export function registerKasaActions(options: {
  actionsRegistry: ActionsRegistryService;
  catalog: CatalogService;
  controller: KasaController;
}) {
  const { actionsRegistry, catalog, controller } = options;

  actionsRegistry.register({
    name: 'get-state',
    title: 'Get the state of Kasa devices',
    description: `Gets whether TP-Link Kasa plugs, power strips, wall switches and dimmers are on, and whether they are reachable. The state of one that isn't reachable is what was last known. ${HOW_TO_FIND}`,
    attributes: { readOnly: true, destructive: false, idempotent: true },
    schema: {
      input: z => z.object({ targets: targetsSchema(z) }),
      output: z => z.object({ results: resultsSchema(z) }),
    },
    action: async ({ input, credentials }) => {
      const targets = await findTargets(catalog, input.targets, credentials);
      return forEachTarget(targets, target =>
        controller.get(credentials, target),
      );
    },
  });

  actionsRegistry.register({
    name: 'set-state',
    title: 'Switch Kasa devices',
    description: `Turns TP-Link Kasa plugs, power strips, wall switches and dimmers on or off, or dims dimmers. This cuts or gives power to whatever is plugged in, so be sure of what that is. Protected devices and outlets can't be switched, nor can a whole strip with a protected outlet: give the outlet. ${HOW_TO_FIND} Every target is tried, and this fails if any of them did.`,
    // Turning a device on again doesn't undo what losing power did.
    attributes: { readOnly: false, destructive: true, idempotent: true },
    schema: {
      input: z =>
        z.object({
          targets: targetsSchema(z),
          on: z.boolean().optional().describe('Whether to turn them on or off'),
          brightness: z
            .number()
            .min(1)
            .max(100)
            .optional()
            .describe(
              'Brightness in percent, which turns them on. For dimmers',
            ),
          outlet: z
            .number()
            .int()
            .min(1)
            .optional()
            .describe(
              'Which outlet of a power strip to switch, from 1. All of them if left out. Only with a single target',
            ),
        }),
      output: z => z.object({ results: resultsSchema(z) }),
    },
    action: async ({ input, credentials }) => {
      const { targets: refs, ...change } = input;
      normalizeKasaStateChange(change);
      const targets = await findTargets(catalog, refs, credentials);
      if (change.outlet !== undefined && targets.length > 1) {
        throw new InputError('Give an outlet only with a single target');
      }
      return forEachTarget(targets, target =>
        controller.change(credentials, target, change as KasaStateChange),
      );
    },
  });
}

type SchemaOptions = Parameters<ActionsRegistryService['register']>[0];
type Zod = Parameters<SchemaOptions['schema']['input']>[0];

function targetsSchema(z: Zod) {
  return z
    .array(z.string())
    .min(1)
    .max(MAX_TARGETS)
    .describe('Entity refs of devices, such as resource:default/desk-strip');
}

function resultsSchema(z: Zod) {
  return z
    .array(
      z.object({
        target: z.string().describe('The entity ref'),
        name: z.string().describe('The title of the entity, or its name'),
        protected: z
          .boolean()
          .describe('Whether it, or an outlet of it, can never be switched'),
        state: z.object({
          on: z
            .boolean()
            .optional()
            .describe(
              'For a strip, whether any outlet is. Missing if it never answered',
            ),
          brightness: z.number().optional().describe('In percent'),
          outlets: z
            .array(
              z.object({
                outlet: z.number().describe('Its number, from 1'),
                name: z.string().describe('The name in the Kasa app'),
                on: z.boolean(),
                protected: z.boolean(),
              }),
            )
            .optional()
            .describe('Only for power strips'),
          reachable: z
            .boolean()
            .describe('If false, the rest is what was last known'),
          lastSeenAt: z.string().optional().describe('When it last answered'),
        }),
      }),
    )
    .describe('The state of each target');
}
