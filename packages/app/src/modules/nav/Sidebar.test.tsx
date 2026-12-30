import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createApp } from '@backstage/frontend-defaults';
import { mockApis } from '@backstage/frontend-test-utils';
import catalogGraphPlugin from '@backstage/plugin-catalog-graph/alpha';
import catalogImportPlugin from '@backstage/plugin-catalog-import/alpha';
import notificationsPlugin from '@backstage/plugin-notifications/alpha';
import searchPlugin from '@backstage/plugin-search/alpha';
import userSettingsPlugin from '@backstage/plugin-user-settings/alpha';
import calendarPlugin from '@beverts312/backstage-plugin-calendar';
import contactsPlugin from '@beverts312/backstage-plugin-contacts';
import glossaryPlugin from '@beverts312/backstage-plugin-glossary';
import kasaPlugin from '@beverts312/backstage-plugin-kasa';
import lightsPlugin from '@beverts312/backstage-plugin-lights';
import nestPlugin from '@beverts312/backstage-plugin-nest';
import pagesPlugin from '@beverts312/backstage-plugin-pages';
import rssPlugin from '@beverts312/backstage-plugin-rss';
import { navModule } from '.';

describe('SidebarContent', () => {
  it('collapses the workspace pages and leaves out the catalog tools', async () => {
    // renderTestApp leaves out the nav, so this uses the real app
    const app = createApp({
      features: [
        navModule,
        notificationsPlugin,
        searchPlugin,
        userSettingsPlugin,
        catalogGraphPlugin,
        catalogImportPlugin,
        calendarPlugin,
        contactsPlugin,
        glossaryPlugin,
        kasaPlugin,
        lightsPlugin,
        nestPlugin,
        pagesPlugin,
        rssPlugin,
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
    // Without an auth backend, guest sign-in asks to use the legacy guest token
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    render(app.createRoot());
    await userEvent.click(
      await screen.findByRole('button', { name: 'Enter' }, { timeout: 10000 }),
    );

    const toggle = await screen.findByRole(
      'button',
      { name: 'Workspace' },
      { timeout: 10000 },
    );
    const grouped = ['Calendar', 'Glossary', 'Kasa', 'Nest', 'News', 'Pages'];

    // Pages outside the section are still listed
    expect(screen.getByRole('link', { name: 'Devices' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /catalog graph/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /register/i })).toBeNull();

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    for (const name of grouped) {
      expect(screen.queryByRole('link', { name })).toBeNull();
    }

    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    for (const name of grouped) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument();
    }

    await userEvent.click(toggle);
    expect(screen.queryByRole('link', { name: 'News' })).toBeNull();

    // Allowed here, as permissions are off
    expect(
      await screen.findByRole('link', { name: 'Contacts' }),
    ).toBeInTheDocument();
  }, 30000);
});
