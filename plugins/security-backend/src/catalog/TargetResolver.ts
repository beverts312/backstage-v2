import {
  AuthService,
  BackstageCredentials,
  LoggerService,
} from '@backstage/backend-plugin-api';
import { Entity, parseEntityRef } from '@backstage/catalog-model';
import {
  ConflictError,
  InputError,
  NotAllowedError,
  NotFoundError,
} from '@backstage/errors';
import { CatalogService } from '@backstage/plugin-catalog-node';
import { SECURITY_ENTITY_KINDS } from '@beverts312/backstage-plugin-security-common';
import { EntityStore } from '../database/EntityStore';
import {
  ENTITY_FIELDS,
  isSecurityEntityKind,
  ownersOf,
  refOf,
} from './entities';

const PROJECT_SLUG_ANNOTATION = 'github.com/project-slug';

/** What a report says it is about. */
export type ReportTarget =
  | { entityRef: string }
  /** The vendor's own ID of a resource, such as an ARN: `spec.externalId`. */
  | { externalId: string }
  /** `owner/name` of a repository on GitHub. */
  | { githubRepo: string };

/** A target that matches several entities. */
export class AmbiguousTargetError extends ConflictError {
  /** The refs of those that the caller may see. */
  readonly candidates: string[];

  constructor(description: string, count: number, candidates: string[]) {
    super(
      `${description} matches ${count} entities. Use entityRef to say which one` +
        `${candidates.length ? `: ${candidates.join(', ')}` : ''}`,
    );
    this.name = 'ConflictError';
    this.candidates = candidates;
  }
}

/** Finds the one entity that a report is about. */
export class TargetResolver {
  constructor(
    private readonly options: {
      auth: AuthService;
      catalog: CatalogService;
      entities: EntityStore;
      logger: LoggerService;
    },
  ) {}

  /**
   * The ref of the entity, which is in the database after this.
   *
   * It is found with the plugin's own access to the catalog, as the token of a
   * scanner has none. `credentials` are the caller's, and decide which
   * candidates an error may name.
   */
  async resolve(
    target: ReportTarget,
    options: { credentials: BackstageCredentials },
  ): Promise<string> {
    const { description, entities } = await this.find(target);
    if (entities.length === 0) {
      throw new NotFoundError(`${description} matches no entity`);
    }
    if (entities.length > 1) {
      const refs = entities.map(refOf).sort();
      this.options.logger.warn(
        `The target of a report is ambiguous: ${description} matches ${refs.join(
          ', ',
        )}`,
      );
      throw new AmbiguousTargetError(
        description,
        refs.length,
        await this.readableRefs(refs, options.credentials),
      );
    }

    const entityRef = refOf(entities[0]);
    await this.options.entities.saveEntity({
      entityRef,
      ownerRefs: ownersOf(entities[0]),
    });
    return entityRef;
  }

  private async find(
    target: ReportTarget,
  ): Promise<{ description: string; entities: Entity[] }> {
    if ('entityRef' in target) {
      return this.findByRef(target.entityRef);
    }
    if ('externalId' in target) {
      const { externalId } = target;
      if (!externalId) {
        throw new InputError('externalId must not be empty');
      }
      const found = await this.query(
        { kind: 'Resource', 'spec.externalId': externalId },
        ['spec.externalId'],
      );
      return {
        description: `externalId '${externalId}'`,
        // The catalog ignores case, but IDs can differ in only that.
        entities: found.filter(
          entity => entity.spec?.externalId === externalId,
        ),
      };
    }

    const { githubRepo } = target;
    if (!/^[\w.-]+\/[\w.-]+$/.test(githubRepo)) {
      throw new InputError(
        `githubRepo must be like 'owner/name', not '${githubRepo}'`,
      );
    }
    const found = await this.query({
      [`metadata.annotations.${PROJECT_SLUG_ANNOTATION}`]: githubRepo,
      // Last, as Backstage's mock catalog ignores filters after a list.
      kind: [...SECURITY_ENTITY_KINDS],
    });
    // The repo itself can be in the catalog too, as a resource beside the
    // component that is built from it.
    const components = found.filter(
      entity => entity.kind.toLowerCase() === 'component',
    );
    return {
      description: `githubRepo '${githubRepo}'`,
      entities: components.length ? components : found,
    };
  }

  private async findByRef(entityRef: string) {
    let kind: string;
    try {
      kind = parseEntityRef(entityRef).kind;
    } catch (error) {
      throw new InputError(`Invalid entityRef '${entityRef}'`, error);
    }
    if (!isSecurityEntityKind(kind)) {
      throw new InputError(
        `entityRef must be a ${SECURITY_ENTITY_KINDS.join(
          ', ',
        )}, not '${entityRef}'`,
      );
    }
    const entity = await this.options.catalog.getEntityByRef(entityRef, {
      credentials: await this.options.auth.getOwnServiceCredentials(),
    });
    return {
      description: `entityRef '${entityRef}'`,
      entities: entity ? [entity] : [],
    };
  }

  private async query(
    filter: Record<string, string | string[]>,
    extraFields: string[] = [],
  ): Promise<Entity[]> {
    const { items } = await this.options.catalog.getEntities(
      { filter, fields: [...ENTITY_FIELDS, ...extraFields] },
      { credentials: await this.options.auth.getOwnServiceCredentials() },
    );
    return items;
  }

  /** Those of the refs that the caller may see in the catalog. */
  private async readableRefs(
    entityRefs: string[],
    credentials: BackstageCredentials,
  ): Promise<string[]> {
    try {
      const { items } = await this.options.catalog.getEntitiesByRefs(
        { entityRefs, fields: ENTITY_FIELDS },
        { credentials },
      );
      return entityRefs.filter((_, i) => items[i]);
    } catch (error) {
      // An access token that is limited to this plugin can't use the catalog.
      if (error instanceof NotAllowedError) {
        return [];
      }
      throw error;
    }
  }
}
