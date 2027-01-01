import {
  DEFAULT_NAMESPACE,
  Entity,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { Combobox, Flex, Tag, TagGroup, Text } from '@backstage/ui';
import {
  MEDIA_ASSET_KIND,
  MEDIA_COLLECTION_KIND,
} from '@beverts312/backstage-plugin-media-common';
import { useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import useDebounce from 'react-use/esm/useDebounce';

const LIMIT = 20;
const FIELDS = [
  'kind',
  'metadata.name',
  'metadata.namespace',
  'metadata.title',
  'spec.profile.displayName',
];

/** Its name with its kind, as a person and a place can be called the same. */
function labelOf(entity: Entity): string {
  const { name, namespace = DEFAULT_NAMESPACE, title } = entity.metadata;
  const { displayName } = (entity.spec?.profile ?? {}) as any;
  const where = [
    entity.kind === MEDIA_COLLECTION_KIND
      ? 'collection'
      : entity.kind.toLowerCase(),
    namespace !== DEFAULT_NAMESPACE && namespace,
  ].filter(Boolean);
  return `${displayName ?? title ?? name} (${where.join(', ')})`;
}

/** Chooses any entities, by searching the catalog for them. */
export function RelatedPicker(props: {
  /** Entity refs. */
  value: string[];
  onChange: (refs: string[]) => void;
}) {
  const { value, onChange } = props;
  const catalogApi = useApi(catalogApiRef);
  const [text, setText] = useState('');
  const [term, setTerm] = useState('');
  useDebounce(() => setTerm(text.trim()), 250, [text]);
  // Counts how often something was picked, so that the field starts anew with each. It
  // would stay open otherwise, without results.
  const [picks, setPicks] = useState(0);
  const [picked, setPicked] = useState<Record<string, string>>({});

  const { value: found, error } = useAsync(async () => {
    if (!term) {
      return [];
    }
    const { items } = await catalogApi.queryEntities({
      limit: LIMIT,
      fields: FIELDS,
      orderFields: { field: 'metadata.name', order: 'asc' },
      query: {
        $not: { kind: { $in: [MEDIA_ASSET_KIND.toLowerCase(), 'location'] } },
      },
      fullTextFilter: {
        term,
        fields: ['metadata.name', 'metadata.title', 'spec.profile.displayName'],
      },
      totalItems: 'exclude',
    });
    return items.map(entity => ({
      id: stringifyEntityRef(entity),
      label: labelOf(entity),
    }));
  }, [catalogApi, term]);

  /** Those that weren't picked here. */
  const others = value.filter(ref => !picked[ref]).join('\n');
  const { value: labels = {} } = useAsync(async () => {
    const result: Record<string, string> = {};
    if (others) {
      const entityRefs = others.split('\n');
      const { items } = await catalogApi.getEntitiesByRefs({
        entityRefs,
        fields: FIELDS,
      });
      entityRefs.forEach((ref, index) => {
        const entity = items[index];
        if (entity) {
          result[ref] = labelOf(entity);
        }
      });
    }
    return result;
  }, [catalogApi, others]);

  const options = term
    ? (found ?? []).filter(({ id }) => !value.includes(id))
    : [];
  return (
    <Flex direction="column" gap="2">
      <Combobox
        key={picks}
        label="Related to"
        description="Collections, places, people or anything else in the catalog. Everyone who can view the asset can see which."
        placeholder="Search the catalog"
        options={options}
        search={{ mode: 'server', inputValue: text, onInputChange: setText }}
        selectedKey={null}
        onSelectionChange={key => {
          const option = options.find(({ id }) => id === key);
          if (option) {
            setPicked(now => ({ ...now, [option.id]: option.label }));
            onChange([...value, option.id]);
            setText('');
            setTerm('');
            setPicks(count => count + 1);
          }
        }}
      />
      {error && (
        <Text variant="body-small" color="danger" role="alert">
          The catalog can't be searched right now.
        </Text>
      )}
      {value.length > 0 && (
        <TagGroup
          aria-label="Chosen related entities"
          onRemove={keys => onChange(value.filter(ref => !keys.has(ref)))}
        >
          {value.map(ref => {
            // Without its label, it isn't in the catalog, or they may not see it.
            const label =
              picked[ref] ?? labels[ref] ?? parseEntityRef(ref).name;
            return (
              <Tag key={ref} id={ref} textValue={label}>
                {label}
              </Tag>
            );
          })}
        </TagGroup>
      )}
    </Flex>
  );
}
