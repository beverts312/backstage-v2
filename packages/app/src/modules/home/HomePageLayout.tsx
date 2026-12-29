import { useEffect } from 'react';
import { Content, InfoCard, Link } from '@backstage/core-components';
import { CatalogTable } from '@backstage/plugin-catalog';
import {
  EntityKindFilter,
  EntityListProvider,
  useEntityList,
} from '@backstage/plugin-catalog-react';
import type { HomePageLayoutProps } from '@backstage/plugin-home-react/alpha';
import Grid from '@material-ui/core/Grid';

const PROJECT_URL = 'https://github.com/users/beverts312/projects/3/views/7';

const SystemsTable = () => {
  const { updateFilters } = useEntityList();

  useEffect(() => {
    updateFilters({ kind: new EntityKindFilter('system', 'System') });
  }, [updateFilters]);

  return <CatalogTable title="Systems" />;
};

/**
 * A fixed home page. It replaces the default layout, which lets each user add,
 * move and remove widgets. Widgets not named here are not shown.
 */
export const HomePageLayout = ({ widgets }: HomePageLayoutProps) => {
  const widget = (name: string) =>
    widgets.find(item => item.name === name)?.component;

  return (
    <Content>
      <Grid container spacing={3}>
        <Grid item xs={12}>
          {widget('HomePageSearchBar')}
        </Grid>
        <Grid item xs={12} md={4} lg={3}>
          <Grid container spacing={3}>
            <Grid item xs={12}>
              {widget('HomePageStarredEntities')}
            </Grid>
            <Grid item xs={12}>
              {widget('ContactsUpcomingBirthdays')}
            </Grid>
            <Grid item xs={12}>
              <InfoCard title="Links">
                <Link to={PROJECT_URL}>Backstage project</Link>
              </InfoCard>
            </Grid>
          </Grid>
        </Grid>
        <Grid item xs={12} md={8} lg={9}>
          <EntityListProvider>
            <SystemsTable />
          </EntityListProvider>
        </Grid>
      </Grid>
    </Content>
  );
};
