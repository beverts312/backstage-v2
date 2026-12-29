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
  getNestDeviceId,
  isNestThermostat,
  NestMode,
  NestTemperatureScale,
  NestThermostatWithState,
  toCelsius,
} from '@beverts312/backstage-plugin-nest-common';
import { NestChangeRequest, NestController } from './NestController';

const MAX_TARGETS = 50;

interface Target {
  entityRef: string;
  deviceId: string;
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
  const others = entityRefs.filter((_, i) => !isNestThermostat(items[i]!));
  if (others.length) {
    throw new InputError(`Not a Nest thermostat: ${others.join(', ')}`);
  }
  return entityRefs.map((entityRef, index) => ({
    entityRef,
    deviceId: getNestDeviceId(items[index]!)!,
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
  action: (deviceId: string) => Promise<NestThermostatWithState>,
) {
  const outcomes = await Promise.all(
    targets.map(async ({ entityRef, deviceId }) => {
      try {
        const { name, scale, modes, state } = await action(deviceId);
        return {
          entityRef,
          result: { target: entityRef, name, displayUnit: scale, modes, state },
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

const MODES = ['heat', 'cool', 'heat-cool', 'off'] as const;
const UNITS = ['celsius', 'fahrenheit'] as const;

/** What `set-state` should do, or an `InputError` if that makes no sense. */
function toChangeRequest(input: {
  mode?: NestMode;
  eco?: boolean;
  temperature?: number;
  heat?: number;
  cool?: number;
  unit?: NestTemperatureScale;
}): NestChangeRequest {
  const { mode, eco, temperature, heat, cool, unit } = input;
  const hasRange = heat !== undefined || cool !== undefined;
  if (temperature !== undefined && hasRange) {
    throw new InputError('Set temperature, or heat and cool, but not both');
  }
  if ((temperature !== undefined || hasRange) && !unit) {
    // 20 °C is a warm room, and 20 °F is a frozen one.
    throw new InputError('Set unit to celsius or fahrenheit');
  }
  if (heat !== undefined && cool !== undefined && heat >= cool) {
    throw new InputError('cool must be higher than heat');
  }
  const inCelsius = (value: number | undefined) =>
    value === undefined ? undefined : toCelsius(value, unit!);
  const change = Object.fromEntries(
    Object.entries({
      mode,
      eco,
      temperatureCelsius: inCelsius(temperature),
      heatCelsius: inCelsius(heat),
      coolCelsius: inCelsius(cool),
    }).filter(([, value]) => value !== undefined),
  );
  if (!Object.keys(change).length) {
    throw new InputError(
      'Nothing to change: set mode, eco, temperature, or heat and cool',
    );
  }
  return change;
}

/**
 * Registers the actions that software templates and MCP clients can use. They
 * run as the user who started the template or signed in to the MCP client,
 * with the same permission checks, limits and audit events as the API.
 */
export function registerNestActions(options: {
  actionsRegistry: ActionsRegistryService;
  catalog: CatalogService;
  controller: NestController;
}) {
  const { actionsRegistry, catalog, controller } = options;

  actionsRegistry.register({
    name: 'get-state',
    title: 'Get the state of Nest thermostats',
    description:
      'Gets the temperature, humidity, mode, eco and target temperatures of Nest thermostats, and whether they are online. To find them, look in the catalog for entities of kind Resource with the type nest-thermostat.',
    attributes: { readOnly: true, destructive: false, idempotent: true },
    schema: {
      input: z => z.object({ targets: targetsSchema(z) }),
      output: z => z.object({ results: resultsSchema(z) }),
    },
    action: async ({ input, credentials }) => {
      const targets = await findTargets(catalog, input.targets, credentials);
      return forEachTarget(targets, deviceId =>
        controller.get(credentials, deviceId),
      );
    },
  });

  actionsRegistry.register({
    name: 'set-state',
    title: 'Set the state of Nest thermostats',
    description:
      'Sets the temperature, mode or eco of Nest thermostats, which heats or cools a real home. What is left out stays as it is. A temperature can only be set in a mode that uses it and not in eco, but the mode can be set, or eco turned off, together with it. To find thermostats, look in the catalog for entities of kind Resource with the type nest-thermostat. Every target is tried, and this fails if any of them did.',
    // It replaces what someone set, in a home, so MCP clients should ask first.
    attributes: { readOnly: false, destructive: true, idempotent: true },
    schema: {
      input: z =>
        z.object({
          targets: targetsSchema(z),
          mode: z
            .enum(MODES)
            .optional()
            .describe('heat-cool keeps it between two temperatures'),
          eco: z
            .boolean()
            .optional()
            .describe(
              'Whether to save energy, with temperatures that are set in the app',
            ),
          temperature: z
            .number()
            .optional()
            .describe(
              'What to heat to in the mode heat, or cool to in the mode cool. Needs unit',
            ),
          heat: z
            .number()
            .optional()
            .describe(
              'What to heat to, for the mode heat-cool. Needs unit. Not together with temperature',
            ),
          cool: z
            .number()
            .optional()
            .describe(
              'What to cool to, for the mode heat-cool. Needs unit, and must be higher than heat. Not together with temperature',
            ),
          unit: z
            .enum(UNITS)
            .optional()
            .describe(
              'The unit of temperature, heat and cool. Required with any of them',
            ),
        }),
      output: z => z.object({ results: resultsSchema(z) }),
    },
    action: async ({ input, credentials }) => {
      const { targets: refs, ...asked } = input;
      const change = toChangeRequest(asked);
      const targets = await findTargets(catalog, refs, credentials);
      return forEachTarget(targets, deviceId =>
        controller.change(credentials, deviceId, change),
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
      'Entity refs of thermostats, such as resource:default/nest-thermostat-0123456789ab',
    );
}

function resultsSchema(z: Zod) {
  return z
    .array(
      z.object({
        target: z.string().describe('The entity ref'),
        name: z.string().describe('The name in the app, or the room'),
        displayUnit: z
          .enum(UNITS)
          .describe('What the thermostat shows. The state is in Celsius'),
        modes: z.array(z.enum(MODES)).describe('The modes it can be set to'),
        state: z.object({
          reachable: z
            .boolean()
            .describe('False if it is offline, so the rest can be old'),
          temperatureCelsius: z.number().optional().describe('Measured'),
          humidityPercent: z.number().optional(),
          mode: z.enum(MODES).optional(),
          eco: z.boolean().optional(),
          hvac: z
            .enum(['heating', 'cooling', 'off'])
            .optional()
            .describe('What the system does now'),
          heatCelsius: z
            .number()
            .optional()
            .describe(
              'It heats below this. Not known for some seconds after a new mode or eco',
            ),
          coolCelsius: z
            .number()
            .optional()
            .describe(
              'It cools above this. Not known for some seconds after a new mode or eco',
            ),
        }),
      }),
    )
    .describe('The state of each target');
}
