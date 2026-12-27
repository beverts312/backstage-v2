import {
  Checkbox,
  Flex,
  Radio,
  RadioGroup,
  SearchField,
  Text,
} from '@backstage/ui';
import { useState } from 'react';
import { CatalogError, LIST, loading } from '../parts';
import { FoundEntity, useEntitySearch } from './useEntitySearch';

function Label(props: { entity: FoundEntity; note?: string }) {
  const { entity, note } = props;
  return (
    <span style={{ overflowWrap: 'anywhere' }}>
      <Text>{entity.title}</Text>
      <br />
      <Text variant="body-small" color="secondary">
        {[entity.type, entity.ref, note].filter(Boolean).join(' · ')}
      </Text>
    </span>
  );
}

/** Searches the catalog, to pick one entity or many. */
export function EntityPicker(props: {
  picked: FoundEntity[];
  onPick: (picked: FoundEntity[]) => void;
  /** The refs of the entities that are in the site. */
  associated: Set<string>;
  /** Only one, which may be in the site already. */
  single?: boolean;
}) {
  const { picked, onPick, associated, single } = props;
  const [text, setText] = useState('');
  const { entities, hasMore, error, isLoading } = useEntitySearch(text);
  const isPicked = ({ ref }: FoundEntity) => picked.some(p => p.ref === ref);
  const noteOf = ({ ref }: FoundEntity) =>
    associated.has(ref) ? 'already in this site' : undefined;

  let results = loading;
  if (error) {
    results = <CatalogError error={error} />;
  } else if (entities?.length === 0) {
    results = (
      <Text color="secondary">No entity that can be associated was found.</Text>
    );
  } else if (entities && single) {
    results = (
      <RadioGroup
        aria-label="Found entities"
        value={picked[0]?.ref ?? null}
        onChange={value => onPick(entities.filter(({ ref }) => ref === value))}
      >
        {entities.map(entity => (
          <Radio key={entity.ref} value={entity.ref}>
            <Label entity={entity} note={noteOf(entity)} />
          </Radio>
        ))}
      </RadioGroup>
    );
  } else if (entities) {
    results = (
      <ul aria-label="Found entities" style={LIST}>
        {entities.map(entity => (
          <li key={entity.ref} style={{ padding: 'var(--bui-space-1) 0' }}>
            <Checkbox
              isSelected={isPicked(entity) || associated.has(entity.ref)}
              isDisabled={associated.has(entity.ref)}
              onChange={isSelected =>
                onPick(
                  isSelected
                    ? [...picked, entity]
                    : picked.filter(({ ref }) => ref !== entity.ref),
                )
              }
            >
              <Label entity={entity} note={noteOf(entity)} />
            </Checkbox>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Flex direction="column" gap="3">
      <SearchField
        label="Search the catalog"
        placeholder="Name, title or type"
        value={text}
        onChange={setText}
      />
      <div
        aria-busy={isLoading}
        style={{
          maxHeight: 280,
          overflowY: 'auto',
          // Room for the focus ring.
          padding: 'var(--bui-space-1)',
        }}
      >
        {results}
      </div>
      {hasMore && !error && (
        <Text variant="body-small" color="secondary">
          There are more. Search to find them.
        </Text>
      )}
    </Flex>
  );
}
