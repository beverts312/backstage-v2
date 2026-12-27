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
  getHueTarget,
  HueResourceWithState,
  HueStateChange,
  HueTargetRef,
  isHueControllable,
  normalizeHueStateChange,
} from '@beverts312/backstage-plugin-hue-common';
import { HueController } from './HueController';

const MAX_TARGETS = 50;

interface Target {
  entityRef: string;
  hue: HueTargetRef;
}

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
): Promise<Target[]> {
  const entityRefs = [...new Set(refs.map(parseRef))];
  const { items } = await catalog.getEntitiesByRefs(
    { entityRefs },
    { credentials },
  );
  const missing = entityRefs.filter((_, index) => !items[index]);
  if (missing.length) {
    throw new NotFoundError(`Not in the catalog: ${missing.join(', ')}`);
  }
  const others = entityRefs.filter((_, i) => !isHueControllable(items[i]!));
  if (others.length) {
    throw new InputError(`Not a Hue light, room or zone: ${others.join(', ')}`);
  }
  return entityRefs.map((entityRef, index) => ({
    entityRef,
    hue: getHueTarget(items[index]!)!,
  }));
}

/** One error for all that failed, which also says what did work. */
function failureOf(
  failed: Array<{ entityRef: string; error: Error }>,
  worked: string[],
): Error {
  const message = [
    ...failed.map(({ entityRef, error }) => `${entityRef}: ${error.message}`),
    ...(worked.length ? [`These did work: ${worked.join(', ')}`] : []),
  ].join('; ');
  // MCP clients are only shown the message of errors with a common name.
  const type = [NotAllowedError, InputError].find(({ name }) =>
    failed.every(({ error }) => error.name === name),
  );
  return new (type ?? ServiceUnavailableError)(message);
}

/** Does something to every target, also if it fails for some. */
async function forEachTarget(
  targets: Target[],
  action: (target: HueTargetRef) => Promise<HueResourceWithState>,
) {
  const outcomes = await Promise.all(
    targets.map(async ({ entityRef, hue }) => {
      try {
        const { name, state } = await action(hue);
        return {
          entityRef,
          result: { target: entityRef, name, state: state! },
        };
      } catch (error) {
        return { entityRef, error: error as Error };
      }
    }),
  );
  const failed = outcomes.flatMap(({ entityRef, error }) =>
    error ? [{ entityRef, error }] : [],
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
 * with the same permission checks and audit events as the API.
 */
export function registerHueActions(options: {
  actionsRegistry: ActionsRegistryService;
  catalog: CatalogService;
  controller: HueController;
}) {
  const { actionsRegistry, catalog, controller } = options;

  actionsRegistry.register({
    name: 'get-state',
    title: 'Get the state of Hue lights',
    description:
      'Gets whether Philips Hue lights, rooms or zones are on, with their brightness, color or temperature, and whether they are reachable. To find them, look in the catalog for entities of kind Resource with the type hue-light, hue-room or hue-zone.',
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
    title: 'Set the state of Hue lights',
    description:
      'Turns Philips Hue lights, rooms or zones on or off, or sets their brightness, color or white temperature. What is left out stays as it is, but setting anything other than on also turns the lights on. To find them, look in the catalog for entities of kind Resource with the type hue-light, hue-room or hue-zone. Every target is tried, and this fails if any of them did.',
    // Nothing is lost by it: any state can be set again.
    attributes: { readOnly: false, destructive: false, idempotent: true },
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
            .describe('Brightness in percent'),
          color: z
            .string()
            .regex(/^#[0-9a-fA-F]{6}$/)
            .optional()
            .describe('Color as #rrggbb. Not together with temperature'),
          temperature: z
            .number()
            .min(1000)
            .max(20000)
            .optional()
            .describe(
              'White temperature in kelvin: 2200 is warm and 6500 is cool. Lights use the closest they support. Not together with color',
            ),
        }),
      output: z => z.object({ results: resultsSchema(z) }),
    },
    action: async ({ input, credentials }) => {
      const { targets: refs, on, brightness, color, temperature } = input;
      const change: HueStateChange = { on, brightness, color, temperature };
      normalizeHueStateChange(change);
      const targets = await findTargets(catalog, refs, credentials);
      return forEachTarget(targets, target =>
        controller.change(credentials, target, change),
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
    .describe(
      'Entity refs of lights, rooms or zones, such as resource:default/hue-light-5ea7e373f281',
    );
}

function resultsSchema(z: Zod) {
  return z
    .array(
      z.object({
        target: z.string().describe('The entity ref'),
        name: z.string().describe('The name in the Hue app'),
        state: z.object({
          on: z.boolean(),
          brightness: z.number().optional().describe('In percent'),
          color: z.string().optional().describe('As #rrggbb'),
          temperature: z.number().optional().describe('In kelvin'),
          reachable: z
            .boolean()
            .describe('False if the bridge cannot reach it, e.g. no power'),
        }),
      }),
    )
    .describe('The state of each target');
}
