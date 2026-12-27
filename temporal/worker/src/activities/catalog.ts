import type { CatalogApi } from '@backstage/catalog-client';
import {
  Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import type { GithubClient } from '@beverts312/backstage-plugin-cloud-resources-import';
import { ApplicationFailure } from '@temporalio/common';
import { getRepo } from '../lib/github';
import { getEntityRepo } from '../lib/repoRef';
import type { ResolvedRepo } from '../types';

export interface CatalogActivityDeps {
  github: GithubClient;
  /** Not set when no Backstage URL is configured. */
  catalog?: { client: Pick<CatalogApi, 'getEntityByRef'>; token?: string };
}

const invalid = (message: string) =>
  ApplicationFailure.nonRetryable(message, 'InvalidEntityRepo');

export function createCatalogActivities({
  github,
  catalog,
}: CatalogActivityDeps) {
  async function loadEntity(input: string | Entity): Promise<Entity> {
    if (typeof input !== 'string') return input;
    if (!catalog) {
      throw invalid(
        'Set BACKSTAGE_URL to look up entities by ref, or pass the whole entity.',
      );
    }
    let ref;
    try {
      ref = stringifyEntityRef(parseEntityRef(input));
    } catch (e) {
      throw invalid((e as Error).message);
    }
    const entity = await catalog.client.getEntityByRef(ref, {
      token: catalog.token,
    });
    if (!entity) throw invalid(`${ref} is not in the catalog`);
    return entity;
  }

  return {
    /** Find an entity's repo, and check that it can be changed. */
    async resolveEntityRepo(input: {
      entity: string | Entity;
      baseBranch?: string;
    }): Promise<ResolvedRepo> {
      const entity = await loadEntity(input.entity);
      let entityRef;
      let name;
      try {
        entityRef = stringifyEntityRef(entity);
        name = getEntityRepo(entity);
      } catch (e) {
        throw invalid((e as Error).message);
      }
      let info;
      try {
        info = await getRepo(github, name);
      } catch (e) {
        if ((e as { status?: number }).status === 404) {
          throw invalid(
            `${name.owner}/${name.name} doesn't exist, or the token can't see it`,
          );
        }
        throw e;
      }
      if (info.archived) {
        throw invalid(`${name.owner}/${name.name} is archived`);
      }
      return {
        entity,
        entityRef,
        repo: { ...name, baseBranch: input.baseBranch ?? info.defaultBranch },
      };
    },
  };
}
