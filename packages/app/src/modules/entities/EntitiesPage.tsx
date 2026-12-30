import { useEffect } from 'react';
import { Container } from '@backstage/ui';
import { CatalogTable } from '@backstage/plugin-catalog';
import {
  CatalogFilterLayout,
  EntityKindFilter,
  EntityListProvider,
  EntityOwnerPicker,
  EntityTagPicker,
  EntityTypeFilter,
  EntityTypePicker,
  UserListPicker,
  useEntityList,
} from '@backstage/plugin-catalog-react';

type EntitiesPageProps = { kind: string; type?: string };

/** Sets the filters that can't be changed on the page. */
const FixedFilters = ({ kind, type }: EntitiesPageProps) => {
  const { updateFilters } = useEntityList();
  useEffect(() => {
    updateFilters({
      kind: new EntityKindFilter(kind.toLowerCase(), kind),
      ...(type && { type: new EntityTypeFilter(type) }),
    });
  }, [kind, type, updateFilters]);
  return null;
};

/** The catalog's table with one kind of entity, and only one type if that is set. */
export const EntitiesPage = ({ kind, type }: EntitiesPageProps) => (
  <EntityListProvider pagination>
    <FixedFilters kind={kind} type={type} />
    <Container>
      <CatalogFilterLayout>
        <CatalogFilterLayout.Filters>
          {!type && <EntityTypePicker />}
          <UserListPicker initialFilter="all" />
          <EntityOwnerPicker />
          <EntityTagPicker />
        </CatalogFilterLayout.Filters>
        <CatalogFilterLayout.Content>
          <CatalogTable />
        </CatalogFilterLayout.Content>
      </CatalogFilterLayout>
    </Container>
  </EntityListProvider>
);
