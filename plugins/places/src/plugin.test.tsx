import { Entity } from '@backstage/catalog-model';
import { renderTestApp } from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import {
  catalogApiMock,
  createTestEntityPage,
} from '@backstage/plugin-catalog-react/testUtils';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { house, place } from './__testUtils__/house';
import { overviewCard, planContent } from './plugin';

function render(
  extension: typeof overviewCard | typeof planContent,
  entity: Entity,
  options: { entities?: Entity[]; catalogApi?: any; route?: string } = {},
) {
  return renderTestApp({
    extensions: [createTestEntityPage({ entity }), extension],
    apis: [
      [
        catalogApiRef,
        options.catalogApi ??
          catalogApiMock({ entities: options.entities ?? house() }),
      ],
    ],
    mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
    initialRouteEntries: [options.route ?? '/'],
  } as Parameters<typeof renderTestApp>[0]);
}

const failing = () =>
  catalogApiMock.mock({
    getEntities: async () => {
      throw new Error('No catalog');
    },
    getEntityByRef: async () => {
      throw new Error('No catalog');
    },
  });

const [building, office, , garage, attic] = house();

describe('floor plan of a building', () => {
  it('shows a floor, and what is on none', async () => {
    render(planContent, building);
    const plan = await screen.findByRole('group', {
      name: 'My house, Ground floor',
    });
    expect(within(plan).getByRole('link', { name: 'Office' })).toHaveAttribute(
      'href',
      '/catalog/default/place/office',
    );
    expect(
      within(plan).getByRole('link', { name: 'Lamp, in Office' }),
    ).toHaveAttribute('href', '/catalog/default/resource/lamp');
    expect(
      within(plan).getByRole('img', {
        name: 'gone, in Office, not in the catalog',
      }),
    ).toBeInTheDocument();

    const list = screen.getByRole('group', {
      name: 'Everything in My house, Ground floor',
    });
    const inList = within(list);
    for (const name of ['Office', 'Printer', 'Meter', 'Garage', 'Attic']) {
      expect(inList.getByRole('link', { name })).toBeInTheDocument();
    }
    expect(inList.getByText('gone')).toBeInTheDocument();
    expect(inList.getAllByText('Not in the catalog')).toHaveLength(1);
    expect(inList.queryByRole('link', { name: 'Bedroom' })).toBeNull();
    expect(screen.getByText('Attic (roof)')).toBeInTheDocument();
  });

  it('switches floors', async () => {
    render(planContent, building);
    await userEvent.click(await screen.findByRole('radio', { name: 'up' }));
    expect(
      await screen.findByRole('group', { name: 'My house, up' }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Bedroom' })).toHaveLength(2);
    expect(screen.queryByRole('link', { name: 'Office' })).toBeNull();
  });

  it('opens on the floor in the URL', async () => {
    render(planContent, building, { route: '/?floor=up' });
    expect(
      await screen.findByRole('group', { name: 'My house, up' }),
    ).toBeInTheDocument();
  });

  it('works without floors or rooms', async () => {
    const shed = place('shed', { type: 'building' }, 'Shed');
    render(planContent, shed, { entities: [shed] });
    expect(
      await screen.findByText('Nothing is drawn here yet.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('says why it could not load', async () => {
    render(planContent, building, { catalogApi: failing() });
    expect(await screen.findByRole('alert')).toHaveTextContent('No catalog');
  });
});

describe('floor plan of a room', () => {
  it('shows only the room', async () => {
    render(planContent, office);
    const plan = await screen.findByRole('group', { name: 'Office' });
    expect(
      within(plan).getByRole('link', { name: 'Lamp, in Office' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Printer' })).toBeInTheDocument();
    expect(screen.queryByText('Meter')).toBeNull();
  });
});

describe('overview', () => {
  it('has the address, floors, rooms and area of a building', async () => {
    render(overviewCard, building);
    expect(await screen.findByText('Springfield, IL 00000')).toBeVisible();
    expect(screen.getByRole('link', { name: /Open map/ })).toHaveAttribute(
      'href',
      'https://www.google.com/maps/search/?api=1&query=1+Example+Street%2C+Springfield%2C+IL+00000',
    );
    expect(screen.getByText('Ground floor, up')).toBeInTheDocument();
    // 10 by 12, 10 by 10 and 5 by 5.
    expect(
      await screen.findByText('245 ft² (1 of 4 rooms not measured)'),
    ).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
  });

  it('has the building, floor and area of a room', async () => {
    render(overviewCard, office);
    expect(await screen.findByText('120 ft²')).toBeInTheDocument();
    expect(screen.getByText('Ground floor')).toBeInTheDocument();
    expect(screen.getByText('study')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /house/i })).toHaveAttribute(
      'href',
      '/catalog/default/place/house',
    );
  });

  it('says that a floor is not in the building', async () => {
    render(overviewCard, attic);
    expect(
      await screen.findByText('roof (not in the building)'),
    ).toBeInTheDocument();
  });

  it('says that the building is not in the catalog', async () => {
    render(overviewCard, garage, { entities: [garage] });
    expect(await screen.findByText(/not in the catalog/)).toBeInTheDocument();
  });

  it('keeps the address if the rooms cannot be loaded', async () => {
    render(overviewCard, building, { catalogApi: failing() });
    expect(await screen.findByRole('alert')).toHaveTextContent('No catalog');
    expect(screen.getByText('1 Example Street')).toBeInTheDocument();
  });
});
