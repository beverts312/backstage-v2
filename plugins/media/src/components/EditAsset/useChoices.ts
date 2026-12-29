import {
  Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import useAsync from 'react-use/esm/useAsync';

export interface Choice {
  id: string;
  label: string;
}

const FIELDS = [
  'kind',
  'metadata.name',
  'metadata.namespace',
  'metadata.title',
  'spec.profile.displayName',
];

function toChoice(entity: Entity): Choice {
  const { name, title } = entity.metadata;
  const { displayName } = (entity.spec?.profile ?? {}) as any;
  const label = displayName ?? title ?? name;
  return {
    id: stringifyEntityRef(entity),
    label: entity.kind === 'Group' ? `${label} (group)` : label,
  };
}

/** Those with the same name also get their ref, so that nobody gives access to another. */
function tellApart(choices: Choice[]): Choice[] {
  const counts = new Map<string, number>();
  for (const { label } of choices) {
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return choices.map(({ id, label }) => ({
    id,
    label: counts.get(label)! > 1 ? `${label}, ${id}` : label,
  }));
}

/** The users, groups and systems in the catalog, sorted by name. */
export function useChoices(): { people: Choice[]; systems: Choice[] } {
  const catalogApi = useApi(catalogApiRef);
  const { value } = useAsync(async () => {
    const get = async (kind: string[]) =>
      tellApart(
        (
          await catalogApi.getEntities({ filter: { kind }, fields: FIELDS })
        ).items.map(toChoice),
      ).sort((a, b) => a.label.localeCompare(b.label));
    const [people, systems] = await Promise.all([
      get(['User', 'Group']),
      get(['System']),
    ]);
    return { people, systems };
  }, [catalogApi]);
  return value ?? { people: [], systems: [] };
}

/** Also has those that are chosen already, but aren't in the catalog. */
export function withChosen(choices: Choice[], chosen: string[]): Choice[] {
  return [
    ...choices,
    ...chosen
      .filter(ref => ref && !choices.some(({ id }) => id === ref))
      .map(ref => ({ id: ref, label: `${parseEntityRef(ref).name}, ${ref}` })),
  ];
}
