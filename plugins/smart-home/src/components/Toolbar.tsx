import {
  Button,
  Flex,
  SearchField,
  Select,
  Text,
  ToggleButton,
  ToggleButtonGroup,
} from '@backstage/ui';
import {
  Facet,
  FACET_NAMES,
  Filters,
  Grouping,
  isFiltered,
  isGrouping,
  ListedDevice,
  NO_FILTERS,
  optionsOf,
} from '../listing';

const GROUPINGS: { id: Grouping; label: string }[] = [
  { id: 'room', label: 'Room' },
  { id: 'type', label: 'Type' },
  { id: 'vendor', label: 'Vendor' },
  { id: 'state', label: 'State' },
  { id: 'none', label: 'None' },
];

const LABELS: Record<Facet, string> = {
  room: 'Room',
  vendor: 'Vendor',
  type: 'Type',
  state: 'State',
};

/** What to group and filter by. */
export function Toolbar(props: {
  devices: ListedDevice[];
  grouping: Grouping;
  filters: Filters;
  onChange: (change: {
    grouping?: Grouping;
    filters?: Partial<Filters>;
  }) => void;
}) {
  const { devices, grouping, filters, onChange } = props;
  const count = devices.filter(each => each.needsAttention).length;
  return (
    <Flex direction="column" gap="4">
      <Flex gap="3" align="end" style={{ flexWrap: 'wrap' }}>
        <SearchField
          aria-label="Filter by name"
          placeholder="Filter by name"
          value={filters.name}
          onChange={name => onChange({ filters: { name } })}
          style={{ flex: '1 1 220px', maxWidth: 400 }}
        />
        {FACET_NAMES.map(facet => (
          <Select
            key={facet}
            label={LABELS[facet]}
            placeholder="Any"
            selectionMode="multiple"
            options={optionsOf(devices, facet, filters[facet]).map(value => ({
              id: value,
              label: value,
            }))}
            value={filters[facet]}
            onChange={values =>
              onChange({ filters: { [facet]: values.map(String) } })
            }
            style={{ flex: '0 1 160px', minWidth: 120 }}
          />
        ))}
      </Flex>
      <Flex gap="3" align="center" style={{ flexWrap: 'wrap' }}>
        <Text color="secondary">Group by</Text>
        <ToggleButtonGroup
          aria-label="Group by"
          selectionMode="single"
          disallowEmptySelection
          selectedKeys={[grouping]}
          onSelectionChange={keys => {
            const [id] = keys;
            if (isGrouping(id)) {
              onChange({ grouping: id });
            }
          }}
        >
          {GROUPINGS.map(({ id, label }) => (
            <ToggleButton key={id} id={id}>
              {label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <ToggleButton
          isSelected={filters.needsAttention}
          onChange={needsAttention => onChange({ filters: { needsAttention } })}
        >
          {count ? `Needs attention (${count})` : 'Needs attention'}
        </ToggleButton>
        {isFiltered(filters) && (
          <Button
            variant="tertiary"
            onPress={() => onChange({ filters: NO_FILTERS })}
          >
            Clear filters
          </Button>
        )}
      </Flex>
    </Flex>
  );
}
