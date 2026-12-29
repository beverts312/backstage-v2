import {
  BackstageCredentials,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import {
  Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { NotAllowedError, NotFoundError } from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  SensorItem,
  SensorProblem,
  SensorResponse,
  SensorState,
  SensorsByRefsResponse,
  getMeasures,
  getSensorId,
  sensorsReadingReadPermission,
} from '@beverts312/backstage-plugin-sensors-common';
import { SensorReader } from './SensorReader';

const problem = (reason: SensorProblem['reason'], message: string) => ({
  problem: { reason, message },
});

/** Finds the state of the sensors of entities, for callers who may see them. */
export class SensorController {
  constructor(
    private readonly options: {
      catalog: CatalogService;
      permissions: PermissionsService;
      reader: SensorReader;
      staleAfterMs: number;
    },
  ) {}

  async get(
    credentials: BackstageCredentials,
    entityRef: string,
  ): Promise<SensorResponse> {
    const { staleAfterMs, items } = await this.getAll(credentials, [entityRef]);
    const [{ state, problem: found }] = items;
    if (!state) {
      throw new NotFoundError(found?.message);
    }
    return { staleAfterMs, state };
  }

  async getAll(
    credentials: BackstageCredentials,
    entityRefs: string[],
  ): Promise<SensorsByRefsResponse> {
    const { catalog, permissions, staleAfterMs } = this.options;
    const [decision] = await permissions.authorize(
      [{ permission: sensorsReadingReadPermission }],
      { credentials },
    );
    if (decision.result !== AuthorizeResult.ALLOW) {
      throw new NotAllowedError('You may not see the readings of sensors');
    }

    const parsed = entityRefs.map(ref => {
      try {
        return stringifyEntityRef(parseEntityRef(ref));
      } catch {
        return undefined;
      }
    });
    const valid = [...new Set(parsed.flatMap(ref => ref ?? []))];
    // As the caller, so that nobody learns of entities they may not see.
    const { items } = valid.length
      ? await catalog.getEntitiesByRefs(
          {
            entityRefs: valid,
            fields: ['kind', 'metadata', 'spec.measures'],
          },
          { credentials },
        )
      : { items: [] };
    const entities = new Map(valid.map((ref, i) => [ref, items[i]]));
    return {
      staleAfterMs,
      items: entityRefs.map((entityRef, i) => {
        const ref = parsed[i];
        return {
          entityRef,
          ...(ref
            ? this.find(ref, entities.get(ref))
            : problem('invalid', `'${entityRef}' is not a full entity ref`)),
        };
      }),
    };
  }

  private find(ref: string, entity?: Entity): Omit<SensorItem, 'entityRef'> {
    if (!entity) {
      return problem('not-found', `There is no entity '${ref}'`);
    }
    try {
      const id = getSensorId(entity);
      if (!id) {
        return problem('not-a-sensor', `'${ref}' is not a sensor`);
      }
      const measures = getMeasures(entity);
      if (!this.options.reader.hasProvider(id.provider)) {
        return problem(
          'no-provider',
          `The sensor provider '${id.provider}' of '${ref}' is not installed`,
        );
      }
      const state = this.options.reader.get(id);
      if (!state) {
        return problem(
          'unknown-sensor',
          `The sensor provider '${id.provider}' has no sensor '${id.id}', which '${ref}' stands for`,
        );
      }
      const readings: SensorState['readings'] = Object.fromEntries(
        measures.flatMap(measure =>
          state.readings[measure] ? [[measure, state.readings[measure]]] : [],
        ),
      );
      return { state: { reachable: state.reachable, readings } };
    } catch (error) {
      return problem('invalid', `'${ref}': ${(error as Error).message}`);
    }
  }
}
