import {
  createFrontendPlugin,
  FrontendPlugin,
} from '@backstage/frontend-plugin-api';
import { renderTestApp } from '@backstage/frontend-test-utils';
import { LightsSectionBlueprint } from '@beverts312/backstage-plugin-lights-react';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { lightsPlugin } from './plugin';

const withSection = (
  pluginId: string,
  title: string,
  Component: (props: { filter: string }) => JSX.Element,
) =>
  createFrontendPlugin({
    pluginId,
    extensions: [
      LightsSectionBlueprint.make({
        params: { title, loader: async () => Component },
      }),
    ],
  });

const render = (...plugins: FrontendPlugin[]) =>
  renderTestApp({
    features: [lightsPlugin, ...plugins],
    initialRouteEntries: ['/devices'],
  });

describe('lightsPlugin', () => {
  it('has the sections of other plugins, with one filter', async () => {
    render(
      withSection('a', 'Brand A', ({ filter }) => <p>A shows [{filter}]</p>),
      withSection('b', 'Brand B', ({ filter }) => <p>B shows [{filter}]</p>),
    );
    const a = await screen.findByRole('region', { name: 'Brand A' });
    const b = await screen.findByRole('region', { name: 'Brand B' });
    expect(await within(a).findByText('A shows []')).toBeInTheDocument();
    await userEvent.type(
      screen.getByRole('searchbox', { name: 'Filter by name' }),
      'desk',
    );
    expect(within(a).getByText('A shows [desk]')).toBeInTheDocument();
    expect(within(b).getByText('B shows [desk]')).toBeInTheDocument();
  });

  it('keeps the other sections when one fails', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    render(
      withSection('a', 'Brand A', () => {
        throw new Error('broken');
      }),
      withSection('b', 'Brand B', () => <p>Lamp</p>),
    );
    expect(await screen.findByText('Lamp')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Brand A' })).toBeInTheDocument();
    log.mockRestore();
  });

  it('says that there are no sections', async () => {
    render();
    expect(
      await screen.findByText('No installed plugin adds devices to this page.'),
    ).toBeInTheDocument();
  });
});
