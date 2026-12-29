import { Entity, UserEntity } from '@backstage/catalog-model';

/** What a user is called. */
export const nameOf = (entity: Entity): string =>
  (entity as UserEntity).spec?.profile?.displayName ?? entity.metadata.name;
