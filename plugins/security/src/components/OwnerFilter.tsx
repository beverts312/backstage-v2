import { stringifyEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { Combobox } from '@backstage/ui';
import { useCallback } from 'react';
import { useLoad } from '../useLoad';
import { FILTER_STYLE } from './filters';

interface Profile {
  profile?: { displayName?: string };
}

/** Chooses a user or group of the catalog. The value is a ref, or empty. */
export function OwnerFilter(props: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { value, onChange } = props;
  const catalogApi = useApi(catalogApiRef);
  // Without them there are still the other filters, so an error isn't shown.
  const { value: owners = [] } = useLoad(
    useCallback(async () => {
      const { items } = await catalogApi.getEntities({
        filter: { kind: ['User', 'Group'] },
        fields: [
          'kind',
          'metadata.namespace',
          'metadata.name',
          'metadata.title',
          'spec.profile.displayName',
        ],
      });
      return items
        .map(entity => {
          const { title, name } = entity.metadata;
          const { profile } = (entity.spec ?? {}) as Profile;
          return {
            id: stringifyEntityRef(entity),
            label: profile?.displayName ?? title ?? name,
            description: entity.kind,
          };
        })
        .sort((a, b) => a.label.localeCompare(b.label));
    }, [catalogApi]),
  );
  const isKnown = !value || owners.some(({ id }) => id === value);
  return (
    <Combobox
      // Starts over once the name of the owner in the URL is known.
      key={String(isKnown)}
      label="Owner"
      placeholder="All"
      style={FILTER_STYLE}
      options={isKnown ? owners : [{ id: value, label: value }, ...owners]}
      search
      selectedKey={value || null}
      onSelectionChange={key => onChange(key ? String(key) : '')}
    />
  );
}
