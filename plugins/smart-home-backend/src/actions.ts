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
  DEVICE_KIND,
  DeviceChange,
  DeviceItem,
  DeviceProblem,
  isDevice,
  normalizeDeviceChange,
} from '@beverts312/backstage-plugin-smart-home-common';
import { DeviceController } from './DeviceController';

const MAX_TARGETS = 50;

const HOW_TO_FIND =
  'To find them, look in the catalog for entities of the kind Device. Their spec.capabilities say what they can do.';

interface Target {
  ref: string;
  name: string;
}

function parseRef(ref: string): string {
  try {
    return stringifyEntityRef(
      parseEntityRef(ref, { defaultKind: DEVICE_KIND }),
    );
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
  const missing = entityRefs.filter((_, i) => !items[i]);
  if (missing.length) {
    throw new NotFoundError(`Not in the catalog: ${missing.join(', ')}`);
  }
  const others = entityRefs.filter((_, i) => !isDevice(items[i]!));
  if (others.length) {
    throw new InputError(`Not a smart home device: ${others.join(', ')}`);
  }
  return entityRefs.map((ref, i) => ({
    ref,
    name: items[i]!.metadata.title ?? items[i]!.metadata.name,
  }));
}

type Outcome = { target: Target } & (
  | { item: DeviceItem }
  | { errorName: string; message: string }
);

const ERROR_NAMES: Partial<Record<DeviceProblem['reason'], string>> = {
  invalid: 'InputError',
  'not-allowed': 'NotAllowedError',
  'not-found': 'NotFoundError',
  'unknown-device': 'NotFoundError',
};

/** The results, or one error for all that failed, which also says what did work. */
function toOutput(outcomes: Outcome[]) {
  const failed = outcomes.flatMap(each => ('item' in each ? [] : each));
  const worked = outcomes.flatMap(each => ('item' in each ? each : []));
  if (failed.length) {
    const message = [
      ...failed.map(({ target, message: why }) => `${target.ref}: ${why}`),
      ...(worked.length
        ? [
            `These did work: ${worked
              .map(({ target }) => target.ref)
              .join(', ')}`,
          ]
        : []),
    ].join('; ');
    // MCP clients are only shown the message of errors with a common name.
    const type = [NotAllowedError, InputError, NotFoundError].find(({ name }) =>
      failed.every(({ errorName }) => errorName === name),
    );
    throw new (type ?? ServiceUnavailableError)(message);
  }
  return {
    output: {
      results: worked.map(({ item, target }) => ({
        target: target.ref,
        name: target.name,
        state: item.state!,
      })),
    },
  };
}

/**
 * Registers the actions that software templates and MCP clients can use. They run as the
 * user who started the template or signed in to the MCP client, with the same permission
 * checks and audit events as the API.
 */
export function registerSmartHomeActions(options: {
  actionsRegistry: ActionsRegistryService;
  catalog: CatalogService;
  controller: DeviceController;
}) {
  const { actionsRegistry, catalog, controller } = options;

  actionsRegistry.register({
    name: 'get-state',
    title: 'Get the state of smart home devices',
    description: `Gets the state of lights, switches, plugs, thermostats, sensors and cameras, whoever makes them. It has a part for each capability, and leaves out what isn't known or you may not see. ${HOW_TO_FIND}`,
    attributes: { readOnly: true, destructive: false, idempotent: true },
    schema: {
      input: z => z.object({ targets: targetsSchema(z) }),
      output: z => z.object({ results: resultsSchema(z) }),
    },
    action: async ({ input, credentials }) => {
      const targets = await findTargets(catalog, input.targets, credentials);
      const { items } = await controller.getAll(
        credentials,
        targets.map(({ ref }) => ref),
      );
      return toOutput(
        targets.map((target, i): Outcome => {
          const { problem } = items[i];
          return problem
            ? {
                target,
                errorName:
                  ERROR_NAMES[problem.reason] ?? 'ServiceUnavailableError',
                message: problem.message,
              }
            : { target, item: items[i] };
        }),
      );
    },
  });

  actionsRegistry.register({
    name: 'set-state',
    title: 'Control smart home devices',
    description: `Changes lights, switches and plugs, or thermostats, whoever makes them. Give exactly one of light, switch and thermostat, and only targets with that capability. Switching a plug cuts or gives power to whatever is plugged in, so be sure of what that is. ${HOW_TO_FIND} Every target is tried, and this fails if any of them did.`,
    // Turning a plug on again doesn't undo what losing power did.
    attributes: { readOnly: false, destructive: true, idempotent: true },
    schema: {
      input: z =>
        z.object({
          targets: targetsSchema(z),
          light: z
            .object({
              on: z.boolean().optional(),
              brightness: z
                .number()
                .min(1)
                .max(100)
                .optional()
                .describe('In percent. Turns it on'),
              color: z
                .string()
                .optional()
                .describe('As #rrggbb. Turns it on. Not with a temperature'),
              temperature: z
                .number()
                .optional()
                .describe('White light in kelvin, such as 2700. Turns it on'),
            })
            .optional()
            .describe('For devices with the capability light'),
          switch: z
            .object({
              on: z.boolean(),
              outlet: z
                .number()
                .int()
                .min(1)
                .optional()
                .describe(
                  'Which outlet of a power strip, from 1. All of them if left out. Only with a single target',
                ),
            })
            .optional()
            .describe('For devices with the capability switch'),
          thermostat: z
            .object({
              mode: z.enum(['heat', 'cool', 'heat-cool', 'off']).optional(),
              eco: z.boolean().optional(),
              heatCelsius: z.number().optional().describe('Heats below this'),
              coolCelsius: z.number().optional().describe('Cools above this'),
            })
            .optional()
            .describe('For devices with the capability thermostat'),
        }),
      output: z => z.object({ results: resultsSchema(z) }),
    },
    action: async ({ input, credentials }) => {
      const { targets: refs, ...parts } = input;
      const change = normalizeDeviceChange(
        Object.fromEntries(
          Object.entries(parts).filter(([, value]) => value !== undefined),
        ) as DeviceChange,
      );
      const targets = await findTargets(catalog, refs, credentials);
      if (
        'switch' in change &&
        change.switch.outlet !== undefined &&
        targets.length > 1
      ) {
        throw new InputError('Give an outlet only with a single target');
      }
      return toOutput(
        await Promise.all(
          targets.map(async (target): Promise<Outcome> => {
            try {
              return {
                target,
                item: await controller.change(credentials, target.ref, change),
              };
            } catch (error) {
              const { name, message } = error as Error;
              return { target, errorName: name, message };
            }
          }),
        ),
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
    .describe('Entity refs of devices, such as device:default/desk-lamp');
}

function resultsSchema(z: Zod) {
  const observedAt = z.string().describe('When this was last right');
  const number = z.object({ value: z.number(), observedAt }).optional();
  const detection = z
    .object({
      detected: z.boolean(),
      lastDetectedAt: z.string().optional(),
      observedAt,
    })
    .optional();
  return z
    .array(
      z.object({
        target: z.string().describe('The entity ref'),
        name: z.string().describe('The title of the entity, or its name'),
        state: z.object({
          reachable: z
            .boolean()
            .describe('If false, the rest is what was last known'),
          light: z
            .object({
              on: z.boolean(),
              brightness: z.number().optional().describe('In percent'),
              color: z.string().optional().describe('As #rrggbb'),
              temperature: z.number().optional().describe('In kelvin'),
            })
            .optional(),
          switch: z
            .object({
              on: z
                .boolean()
                .describe('With several outlets, whether any of them is'),
              protected: z
                .boolean()
                .describe('Whether it, or an outlet of it, is never switched'),
              outlets: z
                .array(
                  z.object({
                    outlet: z.number().describe('Its number, from 1'),
                    name: z.string(),
                    on: z.boolean(),
                    protected: z.boolean(),
                  }),
                )
                .optional(),
            })
            .optional(),
          thermostat: z
            .object({
              temperatureCelsius: z.number().optional(),
              humidityPercent: z.number().optional(),
              mode: z.enum(['heat', 'cool', 'heat-cool', 'off']).optional(),
              eco: z.boolean().optional(),
              hvac: z.enum(['heating', 'cooling', 'off']).optional(),
              heatCelsius: z.number().optional(),
              coolCelsius: z.number().optional(),
            })
            .optional(),
          sensor: z
            .object({
              temperature: number.describe('In Celsius'),
              humidity: number.describe('In percent'),
              light: number.describe('In lux'),
              motion: detection,
              contact: z
                .object({
                  open: z.boolean(),
                  lastChangedAt: z.string().optional(),
                  observedAt,
                })
                .optional()
                .describe('A door, window or such'),
              leak: detection,
            })
            .optional(),
          camera: z
            .object({
              lastEvent: z
                .object({
                  kind: z
                    .enum(['motion', 'ding'])
                    .describe('A ding is someone who rang'),
                  at: z.string(),
                })
                .optional(),
            })
            .optional(),
          diagnostics: z
            .object({
              lastSeenAt: z.string().optional(),
              signalDbm: z.number().optional(),
              firmware: z.string().optional(),
              hardware: z.string().optional(),
              batteryPercent: z.number().optional(),
              isTampered: z.boolean().optional(),
            })
            .optional(),
        }),
      }),
    )
    .describe('The state of each target');
}
