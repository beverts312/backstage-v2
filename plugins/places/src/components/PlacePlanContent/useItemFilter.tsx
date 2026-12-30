import { Button, Flex, Select, Text } from '@backstage/ui';
import { FloorPlanProps } from '../FloorPlan';
import {
  getItemType,
  getItemVendor,
  getOptions,
  isShown,
  ItemFilter,
} from './itemFilter';
import { useSameList } from './useSameList';
import { useUrlState } from './useUrlState';

const NONE = 'none';

/** The refs of the items that the filter in the URL hides, and its controls. */
export function useItemFilter(plan: Pick<FloorPlanProps, 'rooms' | 'items'>) {
  const url = useUrlState();
  const filter: ItemFilter = {
    types: url.getAll('type'),
    vendors: url.getAll('vendor'),
    isNone: url.get('items') === NONE,
  };
  // Something can be in two rooms.
  const items = [
    ...new Map(
      [
        ...plan.rooms.flatMap(room => room.items ?? []),
        ...(plan.items ?? []),
      ].map(item => [item.ref, item]),
    ).values(),
  ];
  const hidden = useSameList(
    items.filter(item => !isShown(item, filter)).map(({ ref }) => ref),
  );
  const isFiltered =
    filter.isNone || filter.types.length > 0 || filter.vendors.length > 0;
  if (!items.length && !isFiltered) {
    return { hidden };
  }

  const select = (
    label: string,
    param: string,
    chosen: string[],
    valueOf: typeof getItemType,
  ) => (
    <Select
      aria-label={label}
      size="small"
      placeholder={`${filter.isNone ? 'No' : 'Any'} ${label.toLowerCase()}`}
      selectionMode="multiple"
      options={getOptions(items.map(valueOf), chosen).map(value => ({
        id: value,
        label: value,
      }))}
      value={chosen}
      // Choosing something after all was hidden shows only that.
      onChange={values =>
        url.replace({ [param]: values.map(String), items: undefined })
      }
      style={{ flex: '0 1 180px', minWidth: 130 }}
    />
  );
  const controls = (
    <Flex
      role="group"
      aria-label="Filter"
      gap="3"
      align="center"
      mb="4"
      style={{ flexWrap: 'wrap' }}
    >
      {select('Type', 'type', filter.types, getItemType)}
      {select('Vendor', 'vendor', filter.vendors, getItemVendor)}
      <Button
        size="small"
        variant="secondary"
        isDisabled={!isFiltered}
        onPress={() =>
          url.replace({ type: undefined, vendor: undefined, items: undefined })
        }
      >
        Show all
      </Button>
      <Button
        size="small"
        variant="secondary"
        isDisabled={filter.isNone}
        onPress={() =>
          url.replace({ type: undefined, vendor: undefined, items: NONE })
        }
      >
        Hide all
      </Button>
      <Text variant="body-small" color="secondary" role="status">
        {isFiltered &&
          `Showing ${items.length - hidden.length} of ${items.length}`}
      </Text>
    </Flex>
  );
  return { hidden, controls };
}
