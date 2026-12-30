import {
  DefaultEntityFilters,
  EntityFilter,
  EntityTextFilter,
} from '@backstage/plugin-catalog-react';

/** What the search at `/media` looks in. */
export const TEXT_FIELDS = [
  'metadata.name',
  'metadata.title',
  'metadata.description',
  'metadata.tags',
  'spec.metadata.camera',
  'spec.metadata.lens',
  'spec.metadata.audioCodec',
  'spec.metadata.tags.title',
  'spec.metadata.tags.artist',
  'spec.metadata.tags.album',
  'spec.metadata.credits.creator',
  'spec.metadata.credits.keywords',
  'spec.files.codec',
  'spec.files.sha256',
];

/** Finds assets by more than their title. */
export class MediaTextFilter extends EntityTextFilter {
  // The catalog has done this already, in more fields than the default looks at.
  filterEntity(): boolean {
    return true;
  }

  getFullTextFilters() {
    return { term: this.value, fields: TEXT_FIELDS };
  }
}

/** Has the catalog find assets that have one of some values in a field. */
function createFieldFilter(field: string) {
  return class FieldFilter implements EntityFilter {
    constructor(readonly values: string[]) {}

    getCatalogFilters(): Record<string, string[]> {
      return { [field]: this.values };
    }

    toQueryValue(): string[] {
      return this.values;
    }
  };
}

type FieldFilter = InstanceType<ReturnType<typeof createFieldFilter>>;

const create = (label: string, path: string) => ({
  label,
  path,
  Filter: createFieldFilter(path),
});

/** The filters of media assets, by their name in the URL. */
export const FIELD_FILTERS = {
  camera: create('Camera', 'spec.metadata.camera'),
  resolution: create('Resolution', 'spec.metadata.resolution'),
  orientation: create('Orientation', 'spec.metadata.orientation'),
  codec: create('Codec', 'spec.files.codec'),
};

export type FieldFilterName = keyof typeof FIELD_FILTERS;

export type MediaFilters = DefaultEntityFilters &
  Partial<Record<FieldFilterName, FieldFilter>>;
