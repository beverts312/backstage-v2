import {
  Sidebar,
  SidebarDivider,
  SidebarGroup,
  SidebarItem,
  SidebarScrollWrapper,
  SidebarSpace,
} from '@backstage/core-components';
import {
  NavContentBlueprint,
  NavContentNavItem,
} from '@backstage/plugin-app-react';
import { CollapsibleSidebarSection } from './CollapsibleSidebarSection';
import { CompactSidebarTheme } from './CompactSidebarTheme';
import { SidebarLogo } from './SidebarLogo';
import AppsIcon from '@material-ui/icons/Apps';
import AccountTreeIcon from '@material-ui/icons/AccountTree';
import BuildIcon from '@material-ui/icons/Build';
import MenuIcon from '@material-ui/icons/Menu';
import MovieIcon from '@material-ui/icons/Movie';
import PhotoLibraryIcon from '@material-ui/icons/PhotoLibrary';
import PlayCircleIcon from '@material-ui/icons/PlayCircleOutline';
import SearchIcon from '@material-ui/icons/Search';
import StorageIcon from '@material-ui/icons/Storage';
import { SidebarSearchModal } from '@backstage/plugin-search';
import { UserSettingsSignInAvatar } from '@backstage/plugin-user-settings';
import { NotificationsSidebarItem } from '@backstage/plugin-notifications';
import { devToolsAdministerPermission } from '@backstage/plugin-devtools-common';
import { RequirePermission } from '@backstage/plugin-permission-react';
import { contactsContactWritePermission } from '@beverts312/backstage-plugin-contacts-common';
import { cameraReadPermission } from '@beverts312/backstage-plugin-smart-home-common';

/** Pages that are only listed for those with a permission. */
const PERMISSIONS = {
  // For others it could be empty, or say that there are contacts.
  'page:contacts': contactsContactWritePermission,
  'page:devtools': devToolsAdministerPermission,
  // It is about when someone was home.
  'page:ring': cameraReadPermission,
};

const NavItem = ({ node, icon, href, title }: NavContentNavItem) => {
  const item = <SidebarItem icon={() => icon} to={href} text={title} />;
  const permission = PERMISSIONS[node.spec.id as keyof typeof PERMISSIONS];
  return permission ? (
    <RequirePermission permission={permission} errorPage={<></>}>
      {item}
    </RequirePermission>
  ) : (
    item
  );
};

export const SidebarContent = NavContentBlueprint.make({
  params: {
    component: ({ navItems }) => {
      const nav = navItems.withComponent(NavItem);

      // Skipped items
      nav.take('page:search'); // Using search modal instead
      nav.take('page:notifications'); // Using NotificationsSidebarItem manually instead
      nav.take('page:catalog-graph'); // Still reachable from entity pages
      nav.take('page:catalog-import'); // Still reachable at /catalog-import

      // Its tabs are listed instead
      const media = navItems.take('page:media');

      return (
        <CompactSidebarTheme>
          <Sidebar>
            <SidebarLogo />
            <SidebarGroup label="Search" icon={<SearchIcon />} to="/search">
              <SidebarSearchModal />
            </SidebarGroup>
            <SidebarDivider />
            <SidebarGroup label="Menu" icon={<MenuIcon />}>
              <SidebarScrollWrapper>
                <CollapsibleSidebarSection
                  id="workspace"
                  title="Workspace"
                  icon={AppsIcon}
                >
                  {nav.take('page:home')}
                  {nav.take('page:catalog')}
                  {nav.take('page:scaffolder')}
                  {nav.take('page:techdocs')}
                  {nav.take('page:contacts')}
                  {nav.take('page:maps')}
                  {nav.take('page:places')}
                  {nav.take('page:security')}
                  {nav.take('page:smart-home')}
                  {nav.take('page:temporal')}
                </CollapsibleSidebarSection>
                <SidebarDivider />
                <CollapsibleSidebarSection
                  id="entities"
                  title="Entities"
                  icon={AccountTreeIcon}
                >
                  {nav.take('page:api-docs')}
                  {nav.take('page:entities/locations')}
                  {nav.take('page:entities/accounts')}
                  {nav.take('page:entities/buckets')}
                  {nav.take('page:entities/dns')}
                  {nav.take('page:entities/networks')}
                  {nav.take('page:entities/repos')}
                </CollapsibleSidebarSection>
                {media && (
                  <>
                    <SidebarDivider />
                    <CollapsibleSidebarSection
                      id="media"
                      title="Media"
                      icon={MovieIcon}
                    >
                      <SidebarItem
                        icon={PhotoLibraryIcon}
                        to={`${media.href}/assets`}
                        text="Assets"
                      />
                      <SidebarItem
                        icon={StorageIcon}
                        to={`${media.href}/storage`}
                        text="Storage"
                      />
                      <SidebarItem
                        icon={PlayCircleIcon}
                        to={`${media.href}/workflow-runs`}
                        text="Workflows"
                      />
                    </CollapsibleSidebarSection>
                  </>
                )}
              </SidebarScrollWrapper>
            </SidebarGroup>
            <SidebarSpace />
            <SidebarDivider />
            <SidebarGroup label="Plugin Dev" icon={<BuildIcon />}>
              <CollapsibleSidebarSection
                id="plugin-dev"
                title="Plugin Dev"
                icon={BuildIcon}
                defaultExpanded={false}
              >
                {/* Scrolls too, so that what is below stays on the screen */}
                <SidebarScrollWrapper>
                  {/* Every page that isn't listed or skipped elsewhere here */}
                  {nav.rest({ sortBy: 'title' })}
                </SidebarScrollWrapper>
              </CollapsibleSidebarSection>
            </SidebarGroup>
            <SidebarDivider />
            <NotificationsSidebarItem />
            <SidebarDivider />
            <SidebarGroup
              label="Settings"
              icon={<UserSettingsSignInAvatar />}
              to="/settings"
            >
              {nav.take('page:app-visualizer')}
              {nav.take('page:devtools')}
              {nav.take('page:user-settings')}
            </SidebarGroup>
          </Sidebar>
        </CompactSidebarTheme>
      );
    },
  },
});
