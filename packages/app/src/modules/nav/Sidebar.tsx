import {
  Sidebar,
  SidebarDivider,
  SidebarGroup,
  SidebarItem,
  SidebarScrollWrapper,
  SidebarSpace,
} from '@backstage/core-components';
import { NavContentBlueprint } from '@backstage/plugin-app-react';
import { CollapsibleSidebarSection } from './CollapsibleSidebarSection';
import { SidebarLogo } from './SidebarLogo';
import AppsIcon from '@material-ui/icons/Apps';
import MenuIcon from '@material-ui/icons/Menu';
import SearchIcon from '@material-ui/icons/Search';
import { SidebarSearchModal } from '@backstage/plugin-search';
import { UserSettingsSignInAvatar } from '@backstage/plugin-user-settings';
import { NotificationsSidebarItem } from '@backstage/plugin-notifications';
import { RequirePermission } from '@backstage/plugin-permission-react';
import { contactsContactWritePermission } from '@beverts312/backstage-plugin-contacts-common';
import { ringEventReadPermission } from '@beverts312/backstage-plugin-ring-common';

export const SidebarContent = NavContentBlueprint.make({
  params: {
    component: ({ navItems }) => {
      const nav = navItems.withComponent(item => (
        <SidebarItem icon={() => item.icon} to={item.href} text={item.title} />
      ));

      // Skipped items
      nav.take('page:search'); // Using search modal instead
      nav.take('page:notifications'); // Using NotificationsSidebarItem manually instead
      nav.take('page:catalog-graph'); // Still reachable from entity pages
      nav.take('page:catalog-import'); // Still reachable at /catalog-import

      return (
        <Sidebar>
          <SidebarLogo />
          <SidebarGroup label="Search" icon={<SearchIcon />} to="/search">
            <SidebarSearchModal />
          </SidebarGroup>
          <SidebarDivider />
          <SidebarGroup label="Menu" icon={<MenuIcon />}>
            {nav.take('page:home')}
            {nav.take('page:catalog')}
            {nav.take('page:scaffolder')}
            <SidebarDivider />
            <SidebarScrollWrapper>
              <CollapsibleSidebarSection title="Workspace" icon={AppsIcon}>
                {nav.take('page:calendar')}
                {nav.take('page:glossary')}
                {nav.take('page:kasa')}
                {nav.take('page:nest')}
                {nav.take('page:rss')}
                {nav.take('page:pages')}
              </CollapsibleSidebarSection>
              {/* For others it could be empty, or say that there are contacts. */}
              <RequirePermission
                permission={contactsContactWritePermission}
                errorPage={<></>}
              >
                {nav.take('page:contacts')}
              </RequirePermission>
              <RequirePermission
                permission={ringEventReadPermission}
                errorPage={<></>}
              >
                {nav.take('page:ring')}
              </RequirePermission>
              {nav.rest({ sortBy: 'title' })}
            </SidebarScrollWrapper>
          </SidebarGroup>
          <SidebarSpace />
          <SidebarDivider />
          <NotificationsSidebarItem />
          <SidebarDivider />
          <SidebarGroup
            label="Settings"
            icon={<UserSettingsSignInAvatar />}
            to="/settings"
          >
            {nav.take('page:app-visualizer')}
            {nav.take('page:user-settings')}
          </SidebarGroup>
        </Sidebar>
      );
    },
  },
});
