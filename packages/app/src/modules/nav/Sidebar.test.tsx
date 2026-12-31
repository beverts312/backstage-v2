import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createApp } from '@backstage/frontend-defaults';
import { mockApis } from '@backstage/frontend-test-utils';
import apiDocsPlugin from '@backstage/plugin-api-docs/alpha';
import catalogGraphPlugin from '@backstage/plugin-catalog-graph/alpha';
import catalogImportPlugin from '@backstage/plugin-catalog-import/alpha';
import devToolsPlugin from '@backstage/plugin-devtools/alpha';
import notificationsPlugin from '@backstage/plugin-notifications/alpha';
import searchPlugin from '@backstage/plugin-search/alpha';
import techdocsPlugin from '@backstage/plugin-techdocs/alpha';
import userSettingsPlugin from '@backstage/plugin-user-settings/alpha';
import calendarPlugin from '@beverts312/backstage-plugin-calendar';
import contactsPlugin from '@beverts312/backstage-plugin-contacts';
import glossaryPlugin from '@beverts312/backstage-plugin-glossary';
import kasaPlugin from '@beverts312/backstage-plugin-kasa';
import lightsPlugin from '@beverts312/backstage-plugin-lights';
import mediaPlugin from '@beverts312/backstage-plugin-media';
import nestPlugin from '@beverts312/backstage-plugin-nest';
import pagesPlugin from '@beverts312/backstage-plugin-pages';
import rssPlugin from '@beverts312/backstage-plugin-rss';
import smartHomePlugin from '@beverts312/backstage-plugin-smart-home';
import { entitiesPlugin } from '../entities';
import { navModule } from '.';

const SECTIONS = {
  Workspace: ['Docs', 'Contacts', 'Devices', 'Smart home'],
  Entities: [
    'APIs',
    'Locations',
    'Accounts',
    'Buckets',
    'DNS',
    'Networks',
    'Repos',
  ],
  Media: ['Assets', 'Storage', 'Workflows'],
  'Plugin Dev': ['Calendar', 'Glossary', 'Kasa', 'Nest', 'News', 'Pages'],
};

const findToggle = (name: string) =>
  screen.findByRole('button', { name }, { timeout: 10000 });

async function renderSidebar({ signIn = true } = {}) {
  // renderTestApp leaves out the nav, so this uses the real app
  const app = createApp({
    features: [
      navModule,
      entitiesPlugin,
      apiDocsPlugin,
      notificationsPlugin,
      searchPlugin,
      techdocsPlugin,
      userSettingsPlugin,
      catalogGraphPlugin,
      catalogImportPlugin,
      calendarPlugin,
      contactsPlugin,
      devToolsPlugin,
      glossaryPlugin,
      kasaPlugin,
      lightsPlugin,
      mediaPlugin,
      nestPlugin,
      pagesPlugin,
      rssPlugin,
      smartHomePlugin,
    ],
    advanced: {
      configLoader: async () => ({
        config: mockApis.config({
          data: {
            app: { title: 'Test', baseUrl: 'http://localhost' },
            backend: { baseUrl: 'http://localhost:7007' },
          },
        }),
      }),
    },
  });
  const rendered = render(app.createRoot());
  if (signIn) {
    await userEvent.click(
      await screen.findByRole('button', { name: 'Enter' }, { timeout: 10000 }),
    );
  }
  await findToggle('Workspace');
  return rendered;
}

describe('SidebarContent', () => {
  beforeEach(() => {
    localStorage.clear();
    // Without an auth backend, guest sign-in asks to use the legacy guest token
    jest.spyOn(window, 'confirm').mockReturnValue(true);
  });

  it('lists the pages in their sections and leaves out the catalog tools', async () => {
    await renderSidebar();

    expect(await findToggle('Plugin Dev')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByRole('link', { name: 'News' })).toBeNull();
    // In the settings, so it is there while Plugin Dev is collapsed
    await screen.findByRole('link', { name: 'DevTools' });
    await userEvent.click(await findToggle('Plugin Dev'));

    // Contacts are allowed here, as permissions are off
    await screen.findByRole('link', { name: 'Contacts' });
    const links = screen
      .getAllByRole('link')
      .map(link => link.getAttribute('aria-label'));
    const inSections = Object.values(SECTIONS).flat();
    expect(links.filter(name => inSections.includes(name!))).toEqual(
      inSections,
    );
    expect(screen.getByRole('link', { name: 'Assets' })).toHaveAttribute(
      'href',
      '/media/assets',
    );

    expect(screen.queryByRole('link', { name: 'Media' })).toBeNull();
    expect(screen.queryByRole('link', { name: /catalog graph/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /register/i })).toBeNull();
  }, 30000);

  it('remembers which sections are collapsed', async () => {
    const { unmount } = await renderSidebar();
    const toggle = await findToggle('Entities');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await userEvent.click(toggle);
    await userEvent.click(await findToggle('Plugin Dev'));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: 'Buckets' })).toBeNull();

    unmount();
    // The sign-in is remembered too
    await renderSidebar({ signIn: false });
    await waitFor(() =>
      expect(screen.getByRole('link', { name: 'News' })).toBeInTheDocument(),
    );
    expect(await findToggle('Entities')).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(screen.queryByRole('link', { name: 'Buckets' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Assets' })).toBeInTheDocument();
  }, 30000);
});
