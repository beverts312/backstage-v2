import {
  EntityAutocompletePicker,
  useEntityList,
} from '@backstage/plugin-catalog-react';
import { SearchField } from '@backstage/ui';
import { useEffect, useState } from 'react';
import useDebounce from 'react-use/esm/useDebounce';
import {
  FIELD_FILTERS,
  FieldFilterName,
  MediaFilters,
  MediaTextFilter,
} from '../filters';

/** As the catalog's own, but it also looks in the description, camera and so on. */
export function MediaSearch() {
  const { updateFilters, queryParameters } = useEntityList<MediaFilters>();
  const inUrl = [queryParameters.text].flat()[0];
  const [search, setSearch] = useState(inUrl ?? '');
  useEffect(() => {
    if (inUrl) {
      setSearch(inUrl);
    }
  }, [inUrl]);
  useDebounce(
    () => {
      const term = search.trim();
      updateFilters({ text: term ? new MediaTextFilter(term) : undefined });
    },
    250,
    [search, updateFilters],
  );
  return (
    <SearchField
      aria-label="Search media"
      placeholder="Title, tag, camera…"
      value={search}
      onChange={setSearch}
    />
  );
}

/** Each shows only if there is an asset that has something to choose. */
export function MetadataPickers() {
  return (
    <>
      {(Object.keys(FIELD_FILTERS) as FieldFilterName[]).map(name => (
        <EntityAutocompletePicker<MediaFilters, FieldFilterName>
          key={name}
          name={name}
          {...FIELD_FILTERS[name]}
        />
      ))}
    </>
  );
}
