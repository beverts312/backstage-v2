import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { createFrontendPlugin } from '@backstage/frontend-plugin-api';
import { renderTestApp } from '@backstage/frontend-test-utils';
import {
  AuthorizeResult,
  BasicPermission,
  createPermission,
} from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import {
  catalogApiMock,
  createTestEntityPage,
} from '@backstage/plugin-catalog-react/testUtils';
import { Button, Dialog, DialogHeader } from '@backstage/ui';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  getPlaceOptions,
  ItemControlsBlueprint,
  ItemControlsProps,
  PlanLayerBlueprint,
  PlanLayerItem,
  PlanLayerData,
  PlanLayerInput,
  placesApiRef,
  RoomSectionBlueprint,
  RoomSectionProps,
  UsePlanLayer,
} from '@beverts312/backstage-plugin-places-react';
import { useState, useSyncExternalStore } from 'react';
import {
  house,
  layoutsOf,
  place,
  relate,
  resource,
  split,
} from './__testUtils__/house';
import { isInPlace, isUnplacedDevice } from './api';
import { hasWebGL } from './components/Plan3D/webgl';
import type { Plan3DProps } from './components/Plan3D/Plan3D';
import {
  floorPlanPage,
  locatedInCard,
  overviewCard,
  planContent,
  planExtensionsApi,
  setPlaceCard,
} from './plugin';

// There is no WebGL here. The e2e tests have the real one.
jest.mock('./components/Plan3D/webgl', () => ({ hasWebGL: jest.fn() }));
jest.mock('./components/Plan3D/Plan3D', () => ({
  Plan3D: ({
    label,
    highlighted,
    hidden,
    rooms,
    layer,
    onSelectItem,
    onOpenItem,
    onFail,
  }: Plan3DProps) => (
    <div role="img" aria-label={`${label}, in 3D`}>
      <button onClick={onFail}>Break</button>
      <button
        onClick={({ detail, currentTarget }) =>
          detail === 2
            ? onOpenItem?.('resource:default/lamp')
            : onSelectItem?.('resource:default/lamp', currentTarget)
        }
      >
        Lamp in 3D
      </button>
      <span data-testid="hidden">{hidden?.join()}</span>
      {rooms.map(({ ref, href }) => (
        <span key={ref} data-testid={ref}>
          {href}
          {highlighted.includes(ref) && ' selected'}
          {layer?.rooms?.[ref] && ` ${layer.rooms[ref].value}`}
        </span>
      ))}
    </div>
  ),
}));

beforeEach(() => {
  jest.mocked(hasWebGL).mockReset().mockReturnValue(true);
  localStorage.clear();
});

function render(
  extension:
    | typeof overviewCard
    | typeof planContent
    | typeof locatedInCard
    | typeof setPlaceCard,
  entity: Entity,
  options: {
    entities?: Entity[];
    catalogApi?: any;
    route?: string;
    authorize?: (request: unknown) => Promise<{ result: AuthorizeResult }>;
    setPlaces?: jest.Mock;
    placesApi?: ReturnType<typeof layoutsOf>;
    layers?: ReturnType<typeof layer>[];
    sections?: ReturnType<typeof section>[];
    controls?: ReturnType<typeof controlsFor>[];
  } = {},
) {
  return renderTestApp({
    extensions: [
      createTestEntityPage({ entity }),
      extension,
      planExtensionsApi,
      ...(options.layers ?? []),
      ...(options.sections ?? []),
      ...(options.controls ?? []),
    ],
    apis: [
      [
        catalogApiRef,
        options.catalogApi ??
          catalogApiMock({ entities: options.entities ?? house() }),
      ],
      [
        placesApiRef,
        {
          ...(options.placesApi ?? layoutsOf()),
          ...(options.setPlaces && { setPlaces: options.setPlaces }),
        },
      ],
      ...(options.authorize
        ? [[permissionApiRef, { authorize: options.authorize }]]
        : []),
    ],
    mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
    initialRouteEntries: [options.route ?? '/'],
  } as Parameters<typeof renderTestApp>[0]);
}

const layer = (
  name: string,
  title: string,
  useLayer: UsePlanLayer,
  permission?: BasicPermission,
  filter?: (item: PlanLayerItem) => boolean,
) =>
  PlanLayerBlueprint.make({
    name,
    // The test app has every extension in a plugin with the ID `test`.
    attachTo: { id: 'api:test/plan-extensions', input: 'layers' },
    params: { title, permission, filter, loader: async () => useLayer },
  });

const section = (
  name: string,
  Section: (props: RoomSectionProps) => JSX.Element | null,
) =>
  RoomSectionBlueprint.make({
    name,
    attachTo: { id: 'api:test/plan-extensions', input: 'sections' },
    params: { loader: async () => Section },
  });

const controlsFor = (
  name: string,
  Controls: (props: ItemControlsProps) => JSX.Element | null,
  options: {
    filter?: (item: PlanLayerItem) => boolean;
    permission?: BasicPermission;
  } = {},
) =>
  ItemControlsBlueprint.make({
    name,
    attachTo: { id: 'api:test/plan-extensions', input: 'controls' },
    params: { filter: () => true, ...options, loader: async () => Controls },
  });

const failing = () =>
  catalogApiMock.mock({
    getEntities: async () => {
      throw new Error('No catalog');
    },
    getEntitiesByRefs: async () => {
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
      '/?room=office&floor=ground',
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

  it('is the same with heights', async () => {
    const plan = async (entities: Entity[]) => {
      const { unmount } = render(planContent, entities[0], {
        entities,
        route: '/?view=2d',
      });
      const drawn = await screen.findByRole('group', {
        name: 'My house, Ground floor',
      });
      await within(drawn).findByRole('link', { name: 'Lamp, in Office' });
      const html = drawn.outerHTML;
      unmount();
      return html.replace(/(id|labelledby|describedby)="[^"]*"/g, '');
    };
    const withHeights = house().map((entity): Entity => {
      const spec = entity.spec as any;
      return {
        ...entity,
        spec: {
          ...spec,
          ...(spec.type === 'room' && { height: 12 }),
          ...(spec.floors && {
            floors: spec.floors.map((floor: object, i: number) => ({
              ...floor,
              height: 9,
              elevation: i * 10,
            })),
          }),
          ...(spec.contents && {
            contents: spec.contents.map((item: any) => ({
              ...item,
              ...(item.position && { position: { ...item.position, z: 5 } }),
            })),
          }),
        },
      };
    });
    expect(JSON.stringify(withHeights)).toContain('"z":5');
    expect(await plan(withHeights)).toBe(await plan(house()));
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

describe('3D', () => {
  const tall = () =>
    house().map((entity): Entity => {
      const spec = entity.spec as any;
      return spec.floors
        ? {
            ...entity,
            spec: {
              ...spec,
              floors: spec.floors.map((floor: object) => ({
                ...floor,
                height: 9,
              })),
            },
          }
        : entity;
    });
  const open = (route = '/', more = {}) =>
    render(planContent, tall()[0], { entities: tall(), route, ...more });
  const in3d = (name: string) =>
    screen.findByRole('img', { name: `My house, ${name}, in 3D` });
  const in2d = (name: string) =>
    screen.findByRole('group', { name: `My house, ${name}` });
  const view = (name: string) => screen.getByRole('radio', { name });

  it('comes first, and has a switch that is remembered', async () => {
    const { unmount } = open();
    await in3d('Ground floor');
    await userEvent.click(view('2D'));
    await in2d('Ground floor');
    unmount();
    const again = open();
    await in2d('Ground floor');
    again.unmount();
    // The URL comes first.
    open('/?view=3d');
    expect(await in3d('Ground floor')).toBeVisible();
  });

  it('keeps the floor, room and layer on the way to 2D and back', async () => {
    const layers = [layer('heat', 'Heat', () => ({}))];
    open('/?room=bedroom&layer=test/heat&view=3d', { layers });
    await in3d('up');
    expect(screen.getByTestId('place:default/bedroom')).toHaveTextContent(
      'selected',
    );
    for (const [name, find] of [
      ['2D', in2d],
      ['3D', in3d],
    ] as const) {
      await userEvent.click(view(name));
      await find('up');
      expect(screen.getByRole('region', { name: 'Bedroom' })).toBeVisible();
      expect(view('Heat')).toBeChecked();
    }
  });

  it('has a layer, also on all floors', async () => {
    const mark = { value: '30 °C', description: '30 degrees' };
    const heat = layer('heat', 'Heat', ({ rooms }) => ({
      rooms: Object.fromEntries(rooms.map(({ ref }) => [ref, mark])),
    }));
    open('/?layer=test/heat', { layers: [heat] });
    await in3d('Ground floor');
    const shown = screen.getByTestId('place:default/office');
    await waitFor(() => expect(shown).toHaveTextContent('30 °C'));
    await userEvent.click(view('All floors'));
    await in3d('All floors');
    for (const name of ['office', 'bedroom']) {
      await waitFor(() =>
        expect(screen.getByTestId(`place:default/${name}`)).toHaveTextContent(
          '30 °C',
        ),
      );
    }
    expect(screen.getAllByText('30 degrees').length).toBeGreaterThan(2);
  });

  it('has all floors at once, only in 3D', async () => {
    localStorage.setItem('places.view', '2d');
    open();
    await in2d('Ground floor');
    await userEvent.click(view('All floors'));
    await in3d('All floors');
    expect(screen.queryByRole('radio', { name: '2D' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Bedroom' })).toBeVisible();
  });

  it('leaves out what is filtered', async () => {
    open('/?items=none');
    await in3d('Ground floor');
    expect(screen.getByTestId('hidden')).toHaveTextContent(
      'resource:default/lamp',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(screen.getByTestId('hidden')).toBeEmptyDOMElement();
  });

  it('is 2D if it stops working, and can be tried again', async () => {
    open('/?floor=all');
    await in3d('All floors');
    await userEvent.click(screen.getByRole('button', { name: 'Break' }));
    await in2d('Ground floor');
    expect(screen.getByRole('alert')).toHaveTextContent('stopped working');
    await userEvent.click(view('3D'));
    await screen.findByRole('img', { name: /, in 3D$/ });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('opens the overlay of an item, and its page on a double click', async () => {
    open();
    await in3d('Ground floor');
    await userEvent.click(screen.getByRole('button', { name: 'Full screen' }));
    const lamp = screen.getByRole('button', { name: 'Lamp in 3D' });
    await userEvent.click(lamp);
    expect(await screen.findByRole('dialog', { name: 'Lamp' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    // It closes only the overlay. There is no link in 3D that can get focus.
    expect(
      screen.getByRole('button', { name: 'Exit full screen' }),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: 'List' })).toHaveFocus();

    await userEvent.dblClick(lamp);
    await waitFor(() =>
      expect(screen.queryByRole('img', { name: /, in 3D$/ })).toBeNull(),
    );
  });

  it('is 2D without WebGL, and says so', async () => {
    jest.mocked(hasWebGL).mockReturnValue(false);
    open('/?view=3d');
    await in2d('Ground floor');
    expect(screen.getByText(/this browser can't show 3D/)).toBeVisible();
    expect(screen.queryByRole('radio', { name: '3D' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'All floors' })).toBeNull();
  });

  it('is not there without heights', async () => {
    render(planContent, building, { route: '/?view=3d' });
    await in2d('Ground floor');
    expect(screen.queryByRole('radio', { name: '3D' })).toBeNull();
    expect(hasWebGL).not.toHaveBeenCalled();
  });

  it('shows a room by itself, with the height of its floor', async () => {
    render(planContent, tall()[1], { entities: tall() });
    expect(
      await screen.findByRole('img', { name: 'Office, in 3D' }),
    ).toBeVisible();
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

describe('list beside the plan', () => {
  const button = () => screen.findByRole('button', { name: 'List' });
  const list = () => screen.queryByRole('group', { name: /^Everything in/ });

  it('can be hidden, which is remembered, also on another floor', async () => {
    const { unmount } = render(planContent, building);
    expect(await button()).toHaveAttribute('aria-expanded', 'true');
    expect(list()).toBeInTheDocument();
    await userEvent.click(await button());
    expect(await button()).toHaveAttribute('aria-expanded', 'false');
    expect(await button()).toHaveFocus();
    expect(list()).toBeNull();
    await userEvent.click(screen.getByRole('radio', { name: 'up' }));
    await screen.findByRole('group', { name: 'My house, up' });
    expect(list()).toBeNull();
    unmount();

    render(planContent, building);
    expect(await button()).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(await button());
    expect(list()).toBeInTheDocument();
  });

  it('stays hidden after a room is opened and closed', async () => {
    localStorage.setItem('places.list', 'hidden');
    render(planContent, building);
    const plan = await screen.findByRole('group', {
      name: 'My house, Ground floor',
    });
    const link = await within(plan).findByRole('link', { name: 'Office' });
    await userEvent.click(link);
    expect(await screen.findByRole('region', { name: 'Office' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'List' })).toBeNull();
    await userEvent.keyboard('{Escape}');
    expect(link).toHaveFocus();
    expect(list()).toBeNull();
  });

  it('has its button focused if a closed room has no link', async () => {
    localStorage.setItem('places.list', 'hidden');
    const entities = house().map((entity): Entity => {
      const spec = entity.spec as any;
      return spec.floors
        ? {
            ...entity,
            spec: {
              ...spec,
              floors: spec.floors.map((floor: object) => ({
                ...floor,
                height: 9,
              })),
            },
          }
        : entity;
    });
    render(planContent, entities[0], { entities, route: '/?room=office' });
    await screen.findByRole('img', { name: /, in 3D$/ });
    await userEvent.click(screen.getByRole('button', { name: 'Close Office' }));
    expect(await button()).toHaveFocus();
  });
});

describe('floor plan page', () => {
  const cabin = place(
    'cabin',
    { type: 'building', floors: [{ id: 'ground', title: 'Ground floor' }] },
    'Cabin',
  );
  const open = (entities: Entity[], route = '/floor-plan') =>
    renderTestApp({
      features: [
        // Without the card that needs a permission, which the test app can't wait for.
        createFrontendPlugin({
          pluginId: 'places',
          extensions: [floorPlanPage, planExtensionsApi],
        }),
        createFrontendPlugin({
          pluginId: 'heating',
          extensions: [
            // Where the blueprint attaches it, unlike in the other tests.
            PlanLayerBlueprint.make({
              params: { title: 'Heat', loader: async () => () => ({}) },
            }),
          ],
        }),
      ],
      apis: [
        [catalogApiRef, catalogApiMock({ entities })],
        [placesApiRef, layoutsOf()],
      ],
      mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
      initialRouteEntries: [route],
    } as Parameters<typeof renderTestApp>[0]);
  const plan = (name: string) => screen.findByRole('group', { name });

  it('shows the only building, with the layers of other plugins', async () => {
    open(house());
    await plan('My house, Ground floor');
    expect(screen.getByRole('radio', { name: 'Heat' })).toBeVisible();
    expect(screen.queryByRole('radiogroup', { name: 'Building' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Open My house' })).toHaveAttribute(
      'href',
      '/catalog/default/place/house',
    );
  });

  it('switches buildings, and leaves the floor and room behind', async () => {
    open([...house(), cabin], '/floor-plan?building=house&room=bedroom');
    await plan('My house, up');
    expect(screen.getByRole('region', { name: 'Bedroom' })).toBeVisible();
    await userEvent.click(screen.getByRole('radio', { name: 'Cabin' }));
    expect(
      await screen.findByRole('link', { name: 'Open Cabin' }),
    ).toBeVisible();
    await userEvent.click(screen.getByRole('radio', { name: 'My house' }));
    await plan('My house, Ground floor');
    expect(screen.queryByRole('region', { name: 'Bedroom' })).toBeNull();
  });

  it('says that there are no buildings', async () => {
    open([]);
    expect(
      await screen.findByText(/no buildings in the catalog/),
    ).toBeVisible();
  });
});

describe('filter', () => {
  const entities = house().map(
    (entity): Entity =>
      entity.metadata.name === 'printer'
        ? {
            ...entity,
            metadata: {
              ...entity.metadata,
              annotations: { 'places.beverts312.io/vendor': 'Brother' },
            },
            spec: { ...entity.spec, type: 'printer' },
          }
        : entity,
  );
  const open = (route = '/') =>
    render(planContent, building, { entities, route });
  const list = async () =>
    within(await screen.findByRole('group', { name: /^Everything in/ }));
  const button = (name: string) => screen.getByRole('button', { name });
  async function choose(facet: string, value: string) {
    await userEvent.click(
      screen.getByRole('button', { name: new RegExp(`${facet}$`) }),
    );
    await userEvent.click(await screen.findByRole('option', { name: value }));
    await userEvent.keyboard('{Escape}');
  }

  it('hides all, shows only a type, and shows all again', async () => {
    open();
    const inList = await list();
    const plan = within(
      screen.getByRole('group', { name: 'My house, Ground floor' }),
    );
    const lamp = () => plan.queryByRole('link', { name: 'Lamp, in Office' });
    expect(lamp()).toBeVisible();
    expect(button('Show all')).toBeDisabled();

    await userEvent.click(button('Hide all'));
    expect(lamp()).toBeNull();
    expect(inList.queryByText('Lamp')).toBeNull();
    expect(inList.queryByText('Meter')).toBeNull();
    // The rooms stay.
    expect(plan.getByRole('link', { name: 'Office' })).toBeVisible();
    expect(inList.getByRole('link', { name: 'Office' })).toBeVisible();

    await choose('Type', 'Printer');
    expect(inList.getByRole('link', { name: 'Printer' })).toBeVisible();
    expect(lamp()).toBeNull();

    await userEvent.click(button('Show all'));
    expect(lamp()).toBeVisible();
    expect(screen.queryByText(/^Showing/)).toBeNull();
  });

  it('is by vendor, and stays on another floor and in a room', async () => {
    open();
    const inList = await list();
    await choose('Vendor', 'Kasa');
    expect(inList.getByRole('link', { name: 'Lamp' })).toBeVisible();
    expect(inList.queryByText('Printer')).toBeNull();
    expect(inList.queryByText('gone')).toBeNull();

    await userEvent.click(screen.getByRole('radio', { name: 'up' }));
    await screen.findByRole('group', { name: 'My house, up' });
    await userEvent.click(screen.getByRole('radio', { name: 'Ground floor' }));
    await userEvent.click((await list()).getByRole('link', { name: 'Office' }));
    const panel = within(await screen.findByRole('region', { name: 'Office' }));
    expect(panel.getByRole('link', { name: 'Lamp' })).toBeVisible();
    expect(panel.queryByText('Printer')).toBeNull();
    expect(panel.getByText('2 hidden by the filter')).toBeVisible();
  });

  it('comes from the URL', async () => {
    open('/?type=Printer&type=Light&vendor=Brother');
    const inList = await list();
    expect(inList.getByRole('link', { name: 'Printer' })).toBeVisible();
    expect(inList.queryByText('Lamp')).toBeNull();
  });
});

describe('full screen', () => {
  const enter = async () =>
    userEvent.click(await screen.findByRole('button', { name: 'Full screen' }));
  const exit = () => screen.queryByRole('button', { name: 'Exit full screen' });

  afterEach(() => {
    delete (document.documentElement as any).requestFullscreen;
    delete (document as any).exitFullscreen;
    delete (document as any).fullscreenElement;
  });

  it('works without support in the browser, and closes a room first', async () => {
    render(planContent, building, { route: '/?room=office' });
    await enter();
    expect(exit()).toHaveFocus();
    await userEvent.click(screen.getByRole('radio', { name: 'up' }));
    await screen.findByRole('group', { name: 'My house, up' });
    expect(exit()).toBeVisible();

    await userEvent.click(screen.getAllByRole('link', { name: 'Bedroom' })[0]);
    expect(
      await screen.findByRole('region', { name: 'Bedroom' }),
    ).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Bedroom' })).toBeNull();
    expect(exit()).toBeVisible();
    await userEvent.keyboard('{Escape}');
    expect(exit()).toBeNull();
  });

  it('follows the browser, and leaves it with the page', async () => {
    let element: Element | null = null;
    const change = (next: Element | null) => {
      element = next;
      document.dispatchEvent(new Event('fullscreenchange'));
    };
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => element,
    });
    const root = document.documentElement;
    root.requestFullscreen = jest.fn(async () => change(root));
    document.exitFullscreen = jest.fn(async () => change(null));

    const { unmount } = render(planContent, building);
    await enter();
    expect(element).toBe(root);
    act(() => change(null));
    expect(exit()).toBeNull();
    await enter();
    expect(element).toBe(root);
    unmount();
    expect(element).toBeNull();
  });
});

describe('item overlay', () => {
  const plan = () =>
    screen.findByRole('group', { name: 'My house, Ground floor' });
  const lamp = async () =>
    within(await plan()).findByRole('link', { name: 'Lamp, in Office' });
  const overlay = () => screen.findByRole('dialog', { name: 'Lamp' });
  const wait = (ms: number) =>
    act(() => new Promise(resolve => setTimeout(resolve, ms)));
  const isLight = ({ type }: PlanLayerItem) => type === 'kasa-light';

  it('has the name, type, room and page, and gives focus back', async () => {
    render(planContent, building);
    await userEvent.click(await lamp());
    const lamp_ = within(await overlay());
    expect(await overlay()).toHaveFocus();
    expect(lamp_.getByText('Light in Office')).toBeInTheDocument();
    expect(lamp_.getByRole('link', { name: 'Open page' })).toHaveAttribute(
      'href',
      '/catalog/default/resource/lamp',
    );
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await lamp()).toHaveFocus();
  });

  it('has the controls for it, also if one is broken', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    render(planContent, building, {
      controls: [
        controlsFor('a', ({ item }) => <p>Switch {item.ref}</p>, {
          filter: isLight,
        }),
        controlsFor('b', () => <p>Reading</p>),
        controlsFor('c', () => <p>Other</p>, { filter: () => false }),
        controlsFor('d', () => {
          throw new Error('Oh no');
        }),
      ],
    });
    await userEvent.click(await lamp());
    const lamp_ = within(await overlay());
    expect(
      await lamp_.findByText('Switch resource:default/lamp'),
    ).toBeInTheDocument();
    expect(await lamp_.findByText('Reading')).toBeInTheDocument();
    expect(await lamp_.findAllByText(/Oh no/)).not.toHaveLength(0);
    expect(lamp_.queryByText('Other')).toBeNull();
    jest.restoreAllMocks();
  });

  it('stays open under a dialog that it opened', async () => {
    const Controls = () => {
      const [isOpen, setIsOpen] = useState(false);
      return (
        <>
          <Button onPress={() => setIsOpen(true)}>Watch</Button>
          {isOpen && (
            <Dialog isOpen onOpenChange={setIsOpen}>
              <DialogHeader>Live</DialogHeader>
            </Dialog>
          )}
        </>
      );
    };
    render(planContent, building, { controls: [controlsFor('a', Controls)] });
    await userEvent.click(await lamp());
    await userEvent.click(await screen.findByRole('button', { name: 'Watch' }));
    const live = await screen.findByRole('dialog', { name: 'Live' });
    await wait(50);
    expect(live).toBeVisible();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Live' })).toBeNull();
    expect(await overlay()).toBeVisible();
  });

  it('leaves out controls that the user may not have', async () => {
    const permission = createPermission({
      name: 'lamp.read',
      attributes: { action: 'read' },
    });
    render(planContent, building, {
      authorize: async () => ({ result: AuthorizeResult.DENY }),
      controls: [
        controlsFor('a', () => <p>Secret</p>, { permission }),
        controlsFor('b', () => <p>Reading</p>),
      ],
    });
    await userEvent.click(await lamp());
    expect(await screen.findByText('Reading')).toBeInTheDocument();
    expect(screen.queryByText('Secret')).toBeNull();
  });

  it('is skipped by a double click, which goes to the page', async () => {
    const Controls = jest.fn(() => null);
    render(planContent, building, { controls: [controlsFor('a', Controls)] });
    await userEvent.dblClick(await lamp());
    // The test app has no other page than the one of the building.
    await waitFor(() =>
      expect(
        screen.queryByRole('group', { name: 'My house, Ground floor' }),
      ).toBeNull(),
    );
    await wait(300);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(Controls).not.toHaveBeenCalled();
  });

  it('closes with its button, another click on it, and by the filter', async () => {
    render(planContent, building);
    await userEvent.click(await lamp());
    await overlay();
    await userEvent.click(screen.getByRole('button', { name: 'Close Lamp' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    await userEvent.click(await lamp());
    await overlay();
    // Not so fast that it is a double click.
    await wait(600);
    await userEvent.click(await lamp());
    await wait(300);
    expect(screen.queryByRole('dialog')).toBeNull();

    await userEvent.click(await lamp());
    await overlay();
    await userEvent.click(screen.getByRole('button', { name: 'Hide all' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('leaves a click for a new tab to the browser', async () => {
    render(planContent, building);
    const link = await lamp();
    // This also keeps jsdom from trying to follow it.
    const isPrevented = jest.fn((event: Event) => {
      const { defaultPrevented } = event;
      event.preventDefault();
      return defaultPrevented;
    });
    document.addEventListener('click', isPrevented);
    const user = userEvent.setup();
    await user.keyboard('{Meta>}');
    await user.click(link);
    await user.keyboard('{/Meta}');
    document.removeEventListener('click', isPrevented);
    expect(isPrevented).toHaveReturnedWith(false);
    await wait(300);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('room panel', () => {
  const panel = (name: string) => screen.findByRole('region', { name });
  const roomLink = async (name: string) =>
    within(
      await screen.findByRole('group', { name: 'My house, Ground floor' }),
    ).findByRole('link', { name });
  const list = () => screen.queryByRole('group', { name: /^Everything in/ });

  it('has everything in the room by type, without asking the catalog', async () => {
    const catalogApi = catalogApiMock({ entities: house() });
    const requests = [
      jest.spyOn(catalogApi, 'getEntities'),
      jest.spyOn(catalogApi, 'getEntitiesByRefs'),
      jest.spyOn(catalogApi, 'getEntityByRef'),
    ];
    const count = () =>
      requests.reduce((sum, { mock }) => sum + mock.calls.length, 0);
    render(planContent, building, { catalogApi });
    const link = await roomLink('Office');
    const before = count();
    await userEvent.click(link);

    const office_ = within(await panel('Office'));
    expect(list()).toBeNull();
    expect(link).toHaveAttribute('aria-current', 'true');
    expect(office_.getByRole('link', { name: 'Open room' })).toHaveAttribute(
      'href',
      '/catalog/default/place/office',
    );
    expect(office_.getByRole('link', { name: 'Lamp' })).toHaveAttribute(
      'href',
      '/catalog/default/resource/lamp',
    );
    // Only says itself that it is there.
    expect(office_.getByRole('link', { name: 'Printer' })).toBeInTheDocument();
    expect(
      within(office_.getByRole('list', { name: 'Unknown' })).getByText('gone'),
    ).toBeInTheDocument();
    expect(office_.queryByText('Meter')).toBeNull();
    expect(count()).toBe(before);
  });

  it('is skipped by a double click, which goes to the page', async () => {
    render(planContent, building);
    await userEvent.dblClick(await roomLink('Office'));
    // The test app has no other page than the one of the building.
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Office' })).toBeNull(),
    );
    expect(
      screen.queryByRole('group', { name: 'My house, Ground floor' }),
    ).toBeNull();
  });

  it('gets focus, and gives it back when closed', async () => {
    render(planContent, building);
    const link = await roomLink('Office');
    // The e2e tests open it with Enter, which doesn't follow an SVG link here.
    await userEvent.click(link);
    expect(await panel('Office')).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Office' })).toBeNull();
    expect(link).toHaveFocus();
    expect(list()).toBeInTheDocument();

    await userEvent.click(link);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Close Office' }),
    );
    expect(link).toHaveFocus();
  });

  it('opens from the list for a room that is not drawn', async () => {
    render(planContent, building);
    await roomLink('Office');
    const inList = within(list()!).getByRole('link', { name: 'Garage' });
    await userEvent.click(inList);
    const garage_ = within(await panel('Garage'));
    expect(garage_.getByText('Nothing is in this room yet.')).toBeVisible();
    expect(garage_.getByText('Not on the plan')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    // The first of its links, which is its tile.
    expect(screen.getAllByRole('link', { name: 'Garage' })[0]).toHaveFocus();
  });

  it('opens the room in the URL on its floor, and leaves focus', async () => {
    render(planContent, building, { route: '/?room=bedroom' });
    expect(await panel('Bedroom')).not.toHaveFocus();
    expect(screen.getByRole('radio', { name: 'up' })).toBeChecked();
    await userEvent.click(screen.getByRole('button', { name: /Close/ }));
    // Still on the floor of the room.
    expect(screen.getByRole('radio', { name: 'up' })).toBeChecked();
  });

  it('closes on another floor, and ignores an unknown room', async () => {
    render(planContent, building, { route: '/?room=office' });
    await panel('Office');
    await userEvent.click(screen.getByRole('radio', { name: 'up' }));
    expect(
      await screen.findByRole('group', { name: 'My house, up' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Office' })).toBeNull();
  });

  it('shows the list for a room that is not in the building', async () => {
    render(planContent, building, { route: '/?room=other/office' });
    await roomLink('Office');
    expect(screen.queryByRole('region', { name: 'Office' })).toBeNull();
    expect(list()).toBeInTheDocument();
  });

  it('shows users and components beside resources', async () => {
    const user = {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'User',
      metadata: { name: 'ada', namespace: 'default' },
      spec: { profile: { displayName: 'Ada' } },
    };
    const component = {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: { name: 'site', namespace: 'default', title: 'Site' },
      spec: { type: 'website' },
    };
    const entities = relate(
      [
        place('home', { type: 'building' }, 'Home'),
        place('study', { type: 'room', parent: 'home' }, 'Study'),
        resource('lamp', 'Lamp'),
        user,
        component,
      ],
      [
        ['user:default/ada', 'place:default/study'],
        ['component:default/site', 'place:default/study'],
        ['resource:default/lamp', 'place:default/study'],
      ],
    );
    render(planContent, entities[0], { entities, route: '/?room=study' });
    const study = within(await panel('Study'));
    expect(
      within(study.getByRole('list', { name: 'User' })).getByRole('link'),
    ).toHaveTextContent('Ada');
    expect(
      within(study.getByRole('list', { name: 'Website' })).getByRole('link'),
    ).toHaveTextContent('Site');
    expect(study.getByRole('link', { name: 'Lamp' })).toBeInTheDocument();
  });

  it('starts with the sections of other plugins, and survives a broken one', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    render(planContent, building, {
      route: '/?room=office',
      sections: [
        section('count', ({ room }) => (
          <p>
            {room.title} has {room.items?.length}
          </p>
        )),
        section('empty', () => null),
        section('broken', () => {
          throw new Error('Oh no');
        }),
      ],
    });
    const office_ = within(await panel('Office'));
    const text = await office_.findByText('Office has 3');
    expect(
      // eslint-disable-next-line no-bitwise
      text.compareDocumentPosition(office_.getByText('Lamp')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(await office_.findAllByText(/Oh no/)).not.toHaveLength(0);
    jest.restoreAllMocks();
  });

  it('shows the layer that is on', async () => {
    render(planContent, building, {
      route: '/?room=office&layer=test/windows',
      layers: [
        layer('windows', 'Windows', () => ({
          rooms: { 'place:default/office': { description: '2 open windows' } },
        })),
      ],
    });
    expect(
      await within(await panel('Office')).findByText('2 open windows'),
    ).toBeInTheDocument();
  });

  it('is not on the page of a room, which has no other to select', async () => {
    render(planContent, office, { route: '/?room=office' });
    await screen.findByRole('group', { name: 'Office' });
    expect(screen.queryByRole('region', { name: 'Office' })).toBeNull();
  });
});

describe('rooms without an outline', () => {
  const cabin = () =>
    relate(
      [
        place(
          'cabin',
          {
            type: 'building',
            floors: [{ id: 'down', title: 'Downstairs' }, { id: 'loft' }],
          },
          'Cabin',
        ),
        place(
          'den',
          {
            type: 'room',
            parent: 'cabin',
            floor: 'down',
            contents: [
              { ref: 'resource:default/lamp', position: { x: 1, y: 1 } },
              { ref: 'resource:default/gone' },
            ],
          },
          'Den',
        ),
        place('nook', { type: 'room', parent: 'cabin', floor: 'loft' }, 'Nook'),
        resource('lamp', 'Lamp'),
        resource('stove', 'Stove'),
      ],
      [['resource:default/stove', 'place:default/cabin']],
    );
  const layers = () => [
    layer('windows', 'Windows', () => ({
      rooms: {
        'place:default/den': {
          value: '2 open',
          description: '2 open windows',
          tone: 'warning',
        },
      },
      items: {
        'resource:default/lamp': { value: 'on', description: 'switched on' },
      },
      tones: { warning: 'Open' },
    })),
  ];

  it('has a tile for each room of each floor', async () => {
    const entities = cabin();
    render(planContent, entities[0], { entities });
    const down = within(
      await screen.findByRole('group', { name: 'Cabin, Downstairs' }),
    );
    expect(down.getByText(/^Not measured yet/)).toBeInTheDocument();
    expect(down.getByRole('link', { name: 'Den' })).toBeInTheDocument();
    expect(down.getByRole('link', { name: 'Lamp, in Den' })).toHaveAttribute(
      'href',
      '/catalog/default/resource/lamp',
    );
    expect(
      down.getByRole('img', { name: 'gone, in Den, not in the catalog' }),
    ).toBeInTheDocument();
    expect(down.getByRole('link', { name: 'Stove' })).toBeInTheDocument();
    expect(screen.queryByText('Nothing is drawn here yet.')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Zoom' })).toBeNull();

    await userEvent.click(screen.getByRole('radio', { name: 'loft' }));
    const loft = await screen.findByRole('group', { name: 'Cabin, loft' });
    expect(within(loft).getByRole('link', { name: 'Nook' })).toBeVisible();
  });

  it('shows a layer, with its legend', async () => {
    const entities = cabin();
    render(planContent, entities[0], {
      entities,
      route: '/?layer=test/windows',
      layers: layers(),
    });
    expect(
      await screen.findByRole('link', { name: 'Den, 2 open windows' }),
    ).toBeInTheDocument();
    expect(screen.getByText('2 open')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Lamp, in Den, switched on' }),
    ).toHaveTextContent('Lamp on');
    expect(screen.getByRole('group', { name: 'Legend' })).toHaveTextContent(
      'Open',
    );
  });

  it('opens the panel from a tile, and returns focus to it', async () => {
    const entities = cabin();
    render(planContent, entities[0], { entities });
    const tiles = await screen.findByRole('group', {
      name: 'Cabin, Downstairs',
    });
    const den = within(tiles).getByRole('link', { name: 'Den' });
    await userEvent.click(den);
    expect(await screen.findByRole('region', { name: 'Den' })).toHaveFocus();
    expect(den).toHaveAttribute('aria-current', 'true');
    await userEvent.keyboard('{Escape}');
    expect(den).toHaveFocus();
  });

  it('has them below the plan if others are drawn', async () => {
    render(planContent, building, {
      route: '/?layer=test/windows',
      layers: layers(),
    });
    const tiles = within(
      await screen.findByRole('group', {
        name: 'Not measured in My house, Ground floor',
      }),
    );
    expect(tiles.getByRole('link', { name: 'Garage' })).toBeInTheDocument();
    expect(tiles.queryByRole('link', { name: 'Office' })).toBeNull();
    // The one of the plan.
    expect(
      await screen.findAllByRole('group', { name: 'Legend' }),
    ).toHaveLength(1);
  });

  it('has none if all are drawn', async () => {
    render(planContent, office);
    await screen.findByRole('group', { name: 'Office' });
    expect(screen.queryByText(/^Not measured yet/)).toBeNull();
  });

  it('has one on the page of the room, without a link to itself', async () => {
    const entities = cabin();
    render(planContent, entities[1], { entities });
    const tiles = within(await screen.findByRole('group', { name: 'Den' }));
    expect(tiles.getByRole('img', { name: 'Den' })).toBeInTheDocument();
    expect(
      tiles.getByRole('link', { name: 'Lamp, in Den' }),
    ).toBeInTheDocument();
  });
});

describe('outdoor places', () => {
  const YARDS = [
    place(
      'back-yard',
      {
        type: 'outdoor',
        category: 'yard',
        parent: 'house',
        floor: 'ground',
        outline: { x: -10, y: 12, width: 40, depth: 30 },
        contents: [{ ref: 'grill', position: { x: 5, y: 3 } }],
      },
      'Back yard',
    ),
    place('front-yard', { type: 'outdoor', parent: 'house' }, 'Front yard'),
    place(
      'terrace',
      {
        type: 'outdoor',
        parent: 'house',
        floor: 'roof',
        outline: { x: 0, y: 0, width: 5, depth: 5 },
      },
      'Terrace',
    ),
    resource('grill', 'Grill'),
    resource('hose', 'Hose'),
  ];
  const withYards = (entities = house()) =>
    relate(
      [...entities, ...YARDS],
      [
        ['resource:default/printer', 'place:default/office'],
        ['resource:default/hose', 'place:default/back-yard'],
      ],
    );
  const outdoors = () =>
    screen.findByRole('group', { name: 'My house, Outdoors' });

  it('are beside the floors, around the shape of the building', async () => {
    const entities = withYards();
    render(planContent, entities[0], { entities });
    await userEvent.click(
      await screen.findByRole('radio', { name: 'Outdoors' }),
    );
    const plan = within(await outdoors());
    expect(plan.getByRole('link', { name: 'Back yard' })).toHaveAttribute(
      'href',
      '/?floor=outdoors&room=back-yard',
    );
    expect(
      plan.getByRole('link', { name: 'Grill, in Back yard' }),
    ).toBeInTheDocument();
    // Only the ground floor, which is the office.
    expect(plan.getByTestId('building').querySelectorAll('path')).toHaveLength(
      2,
    );
    expect(plan.getByText('My house')).toBeInTheDocument();
    expect(plan.queryByRole('link', { name: 'Office' })).toBeNull();

    // Not measured, and on a floor there isn't.
    const tiles = within(
      screen.getByRole('group', {
        name: 'Not measured in My house, Outdoors',
      }),
    );
    expect(tiles.getByRole('link', { name: 'Front yard' })).toBeVisible();
    expect(tiles.getByRole('link', { name: 'Terrace' })).toBeVisible();
    expect(tiles.getByText(/where places are/)).toBeVisible();
    expect(screen.getByText('Attic (roof), Terrace (roof)')).toBeVisible();
  });

  it('leave the floors as they were', async () => {
    const shapes = async (entities: Entity[]) => {
      const { unmount } = render(planContent, entities[0], { entities });
      const plan = await screen.findByRole('group', {
        name: 'My house, Ground floor',
      });
      const html = plan.innerHTML;
      expect(screen.queryByRole('link', { name: 'Back yard' })).toBeNull();
      const switches = screen.getAllByRole('radio').length;
      unmount();
      return { html, switches };
    };
    const before = await shapes(house());
    const after = await shapes(withYards());
    expect(after.html).toBe(before.html);
    expect([before.switches, after.switches]).toEqual([2, 3]);
  });

  it('open from the URL, with a panel and layers', async () => {
    const entities = withYards();
    render(planContent, entities[0], {
      entities,
      route: '/?room=back-yard&layer=test/count',
      layers: [
        layer('count', 'Count', ({ rooms }) => ({
          rooms: Object.fromEntries(
            rooms.map(({ ref, items = [] }) => [
              ref,
              { description: `${items.length} things` },
            ]),
          ),
        })),
      ],
    });
    await outdoors();
    const yard = within(
      await screen.findByRole('region', { name: 'Back yard' }),
    );
    expect(yard.getByRole('link', { name: 'Hose' })).toBeInTheDocument();
    expect(yard.getByRole('link', { name: 'Open place' })).toHaveAttribute(
      'href',
      '/catalog/default/place/back-yard',
    );
    expect(await yard.findByText('2 things')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Front yard, 0 things' }),
    ).toBeInTheDocument();
  });

  it('are at ?floor=outdoors, unless a floor has that ID', async () => {
    const entities = withYards();
    const { unmount } = render(planContent, entities[0], {
      entities,
      route: '/?floor=outdoors',
    });
    await outdoors();
    unmount();

    const other = relate([
      place(
        'house',
        {
          type: 'building',
          floors: [{ id: 'outdoors', title: 'Deck level' }, { id: 'top' }],
        },
        'My house',
      ),
      ...YARDS,
    ]);
    render(planContent, other[0], {
      entities: other,
      route: '/?floor=outdoors',
    });
    expect(
      await screen.findByRole('radio', { name: 'Deck level' }),
    ).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: 'Outdoors' }));
    await outdoors();
    expect(screen.getByRole('radio', { name: 'Outdoors' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Deck level' })).not.toBeChecked();
  });

  it('work for a building without floors', async () => {
    const shed = place('house', { type: 'building' }, 'Shed');
    const only = relate([shed, YARDS[1]]);
    const { unmount } = render(planContent, only[0], { entities: only });
    expect(
      await screen.findByRole('group', { name: 'Shed, Outdoors' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('radio')).toBeNull();
    unmount();

    const both = relate([
      shed,
      YARDS[1],
      place('nook', { type: 'room', parent: 'house' }, 'Nook'),
    ]);
    render(planContent, both[0], { entities: both });
    expect(
      await screen.findByRole('group', { name: 'Shed, Indoors' }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: 'Outdoors' }));
    expect(
      await screen.findByRole('group', { name: 'Shed, Outdoors' }),
    ).toBeInTheDocument();
  });

  it('have a page of their own', async () => {
    const entities = withYards();
    const yard = entities.find(
      ({ metadata }) => metadata.name === 'back-yard',
    )!;
    const { unmount } = render(planContent, yard, { entities });
    const plan = within(
      await screen.findByRole('group', { name: 'Back yard' }),
    );
    expect(plan.getByRole('img', { name: 'Back yard' })).toBeInTheDocument();
    expect(
      plan.getByRole('link', { name: 'Grill, in Back yard' }),
    ).toBeInTheDocument();
    unmount();

    render(overviewCard, yard, { entities });
    expect(await screen.findByText('Outdoor place')).toBeInTheDocument();
    expect(await screen.findByText('1,200 ft²')).toBeInTheDocument();
    expect(screen.getByText('Level with')).toBeInTheDocument();
  });

  it('are not counted as rooms of the building', async () => {
    const entities = withYards();
    render(overviewCard, entities[0], { entities });
    expect(
      await screen.findByText('245 ft² (1 of 4 rooms not measured)'),
    ).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(
      screen.getByText('Back yard, Front yard, Terrace'),
    ).toBeInTheDocument();
  });

  it('show where something in them is', async () => {
    const entities = withYards();
    const find = (name: string) =>
      entities.find(({ metadata }) => metadata.name === name)!;
    const { unmount } = render(locatedInCard, find('grill'), { entities });
    const plan = within(
      await screen.findByRole('group', {
        name: 'My house, Outdoors, Back yard',
      }),
    );
    expect(plan.getByTestId('building')).toBeInTheDocument();
    expect(
      plan.getByRole('img', { name: 'Grill, in Back yard' }),
    ).toBeInTheDocument();
    unmount();

    render(locatedInCard, find('hose'), { entities });
    expect(
      await screen.findByText('Only the outdoor place is known'),
    ).toBeInTheDocument();
  });
});

describe('layers', () => {
  const OFFICE = 'place:default/office';
  const LAMP = 'resource:default/lamp';

  /** Data that a test can change, and what the layer was asked for. */
  function source(initial: PlanLayerData) {
    let data = initial;
    let notify = () => {};
    const inputs: PlanLayerInput[] = [];
    const useLayer: UsePlanLayer = input => {
      inputs.push(input);
      const current = useSyncExternalStore(
        callback => {
          notify = callback;
          return () => {};
        },
        () => data,
      );
      // A new object each time, which must not make it render forever.
      return { ...current };
    };
    const set = (next: PlanLayerData) =>
      act(() => {
        data = next;
        notify();
      });
    return { useLayer, inputs, set };
  }
  const open = (count: number): PlanLayerData => ({
    rooms: {
      [OFFICE]: {
        value: `${count} open`,
        description: `${count} open windows`,
        tone: 'warning',
      },
    },
    items: { [LAMP]: { description: 'switched on', tone: 'info' } },
    tones: { warning: 'Open' },
  });
  const turnOn = async (name: string) =>
    userEvent.click(await screen.findByRole('radio', { name }));
  const groundFloor = () =>
    screen.findByRole('group', { name: 'My house, Ground floor' });

  it('has no switch without any', async () => {
    render(planContent, building, { route: '/?layer=test/windows' });
    await groundFloor();
    expect(screen.queryByRole('radiogroup', { name: 'Layer' })).toBeNull();
    expect(screen.queryByRole('radio', { name: 'None' })).toBeNull();
  });

  it('starts with none, and shows one on the plan and in the list', async () => {
    const windows = source(open(2));
    render(planContent, building, {
      layers: [layer('windows', 'Windows', windows.useLayer)],
    });
    const plan = await groundFloor();
    expect(screen.getByRole('radio', { name: 'None' })).toBeChecked();
    expect(windows.inputs).toHaveLength(0);

    await turnOn('Windows');
    expect(
      await within(plan).findByRole('link', {
        name: 'Office, 2 open windows',
      }),
    ).toBeInTheDocument();
    expect(
      within(plan).getByRole('link', { name: 'Lamp, in Office, switched on' }),
    ).toBeInTheDocument();
    expect(within(plan).getByText('2 open')).toBeInTheDocument();
    const list = within(
      screen.getByRole('group', {
        name: 'Everything in My house, Ground floor',
      }),
    );
    expect(list.getByText('2 open windows')).toBeInTheDocument();
    expect(list.getByText('switched on')).toBeInTheDocument();
    expect(
      within(screen.getByRole('group', { name: 'Legend' })).getByText('Open'),
    ).toBeInTheDocument();

    await turnOn('None');
    expect(
      within(plan).getByRole('link', { name: 'Office' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('2 open windows')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Legend' })).toBeNull();
  });

  it('opens the one in the URL, and keeps it on another floor', async () => {
    const windows = source(open(2));
    render(planContent, building, {
      route: '/?floor=up&layer=test/windows',
      layers: [layer('windows', 'Windows', windows.useLayer)],
    });
    expect(await screen.findByRole('radio', { name: 'Windows' })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: 'Ground floor' }));
    expect(await screen.findByText('2 open windows')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Windows' })).toBeChecked();
    const titles = windows.inputs.at(-1)!.rooms.map(({ title }) => title);
    expect(titles).toContain('Office');
    // Also what isn't drawn.
    expect(titles).toContain('Garage');
    expect(titles).not.toContain('Bedroom');
  });

  it('keeps the zoom and focus of the plan when it changes', async () => {
    const windows = source(open(2));
    render(planContent, building, {
      route: '/?layer=test/windows',
      layers: [layer('windows', 'Windows', windows.useLayer)],
    });
    const room = await screen.findByRole('link', {
      name: 'Office, 2 open windows',
    });
    await userEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    act(() => room.focus());
    const shape = room.querySelector('path')!.getAttribute('d');
    const [input] = windows.inputs;

    windows.set(open(3));
    expect(screen.getByRole('link', { name: 'Office, 3 open windows' })).toBe(
      room,
    );
    expect(room).toHaveFocus();
    expect(room.querySelector('path')!.getAttribute('d')).toBe(shape);
    // So that a layer doesn't ask for the same again.
    expect(windows.inputs.at(-1)!.rooms).toBe(input.rooms);
    expect(windows.inputs.length).toBeLessThan(5);
  });

  it('leaves out those that the user has no permission for', async () => {
    const permission = createPermission({ name: 'secret', attributes: {} });
    const layers = [
      layer('secret', 'Secret', () => ({}), permission),
      layer('other', 'Other secret', () => ({}), permission),
      layer('windows', 'Windows', () => ({})),
    ];
    const authorize = jest.fn(async (_request: unknown) => ({
      result: AuthorizeResult.DENY,
    }));
    const { unmount } = render(planContent, building, {
      route: '/?layer=test/secret',
      layers,
      authorize,
    });
    await screen.findByRole('radio', { name: 'Windows' });
    // Once for both layers. The page asks about permissions of its own too.
    await waitFor(() =>
      expect(
        authorize.mock.calls.filter(
          ([request]) => (request as any).permission === permission,
        ),
      ).toHaveLength(1),
    );
    expect(screen.queryByRole('radio', { name: 'Secret' })).toBeNull();
    expect(screen.getByRole('radio', { name: 'None' })).toBeChecked();
    unmount();

    const down = render(planContent, building, {
      layers,
      authorize: async () => {
        throw new Error('down');
      },
    });
    await screen.findByRole('radio', { name: 'Windows' });
    expect(screen.queryByRole('radio', { name: 'Secret' })).toBeNull();
    down.unmount();

    render(planContent, building, {
      route: '/?layer=test/secret',
      layers,
      authorize: async () => ({ result: AuthorizeResult.ALLOW }),
    });
    expect(await screen.findByRole('radio', { name: 'Secret' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Other secret' })).toBeVisible();
  });

  it('only has those about something in the place, on any floor', async () => {
    const measuring = (measure: string) => (item: PlanLayerItem) =>
      Boolean(item.measures?.includes(measure));
    const layers = ['leak', 'light'].map(measure =>
      layer(measure, measure, () => ({}), undefined, measuring(measure)),
    );
    const entities = house().map(entity =>
      stringifyEntityRef(entity) === LAMP
        ? { ...entity, spec: { ...entity.spec, measures: ['leak', 7] } }
        : entity,
    );
    // The lamp is on the ground floor.
    const { unmount } = render(planContent, building, {
      route: '/?floor=up&layer=test/leak',
      layers,
      entities,
    });
    expect(await screen.findByRole('radio', { name: 'leak' })).toBeChecked();
    expect(screen.queryByRole('radio', { name: 'light' })).toBeNull();
    unmount();

    const room = render(planContent, office, { layers, entities });
    expect(await screen.findByRole('radio', { name: 'leak' })).toBeVisible();
    expect(screen.queryByRole('radio', { name: 'light' })).toBeNull();
    room.unmount();

    render(planContent, building, { layers });
    await groundFloor();
    expect(screen.queryByRole('radiogroup', { name: 'Layer' })).toBeNull();
  });

  it('says what the middle of a scale is, if it does', async () => {
    render(planContent, building, {
      route: '/?layer=test/heat',
      layers: [
        layer('heat', 'Heat', () => ({
          scale: { colors: 'diverging', from: 'Cold', middle: 'OK', to: 'Hot' },
        })),
      ],
    });
    const legend = await screen.findByRole('group', { name: 'Legend' });
    expect(legend).toHaveTextContent('ColdOKHot');
  });

  it('works for a room', async () => {
    const windows = source(open(2));
    render(planContent, office, {
      layers: [layer('windows', 'Windows', windows.useLayer)],
    });
    await turnOn('Windows');
    expect(await screen.findByText('2 open windows')).toBeInTheDocument();
  });

  it('says that one is loading, or why it could not', async () => {
    const windows = source({ isLoading: true });
    render(planContent, building, {
      layers: [layer('windows', 'Windows', windows.useLayer)],
    });
    await turnOn('Windows');
    expect(await screen.findByText('Loading Windows')).toBeInTheDocument();
    windows.set({ ...open(2), error: new Error('No connection') });
    expect(screen.getByRole('alert')).toHaveTextContent('No connection');
    expect(screen.getByText('2 open windows')).toBeInTheDocument();
  });

  it('keeps the plan if one breaks, and can switch to another', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const windows = source(open(2));
    render(planContent, building, {
      layers: [
        layer('broken', 'Broken', () => {
          throw new Error('Oh no');
        }),
        layer('windows', 'Windows', windows.useLayer),
      ],
    });
    const plan = await groundFloor();
    await turnOn('Broken');
    expect(await screen.findAllByText(/Oh no/)).not.toHaveLength(0);
    expect(plan).toBeInTheDocument();
    expect(
      within(plan).getByRole('link', { name: 'Office' }),
    ).toBeInTheDocument();

    await turnOn('Windows');
    expect(await screen.findByText('2 open windows')).toBeInTheDocument();
    expect(screen.queryAllByText(/Oh no/)).toHaveLength(0);
    jest.restoreAllMocks();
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

describe('located in', () => {
  const find = (name: string, entities = house()) =>
    entities.find(entity => entity.metadata.name === name)!;
  const path = (text: string) =>
    screen.findByText(
      (_, element) => element?.tagName === 'P' && element.textContent === text,
    );

  it('has the path to a listed item, and points it out on the floor', async () => {
    render(locatedInCard, find('lamp'));
    expect(await path('My house › Ground floor › Office')).toBeVisible();
    expect(screen.getByRole('link', { name: 'My house' })).toHaveAttribute(
      'href',
      '/catalog/default/place/house',
    );
    const plan = screen.getByRole('group', {
      name: 'My house, Ground floor, Office',
    });
    expect(
      within(plan).getByRole('img', { name: 'Lamp, in Office' }),
    ).toBeInTheDocument();
    expect(within(plan).getByRole('link', { name: 'Office' })).toBeVisible();
    // Nothing else that is there.
    expect(within(plan).queryByRole('img', { name: /gone/ })).toBeNull();
  });

  it('shows the room of an item that only has the annotation', async () => {
    render(locatedInCard, find('printer'));
    expect(await path('My house › Ground floor › Office')).toBeVisible();
    expect(screen.getByText('Only the room is known')).toBeInTheDocument();
    // In the path and on the plan.
    expect(screen.getAllByRole('link', { name: 'Office' })).toHaveLength(2);
    expect(screen.queryByRole('img', { name: /Printer/ })).toBeNull();
  });

  it('works for an item in a building and in no room', async () => {
    render(locatedInCard, find('meter'));
    expect(await path('My house › Ground floor')).toBeVisible();
    expect(screen.getByRole('img', { name: 'Meter' })).toBeInTheDocument();
  });

  it('has no plan if the place is not drawn', async () => {
    render(locatedInCard, find('solar'));
    expect(await path('My house')).toBeVisible();
    expect(screen.queryByRole('group')).toBeNull();
  });

  it('shows both places of an item in two, also if one is missing', async () => {
    const entities = relate(
      [
        place('house', { type: 'building' }, 'My house'),
        place('garage', { type: 'room', parent: 'house' }, 'Garage'),
        place('shed', { type: 'building' }, 'Shed'),
        resource('ladder', 'Ladder'),
      ],
      [
        ['resource:default/ladder', 'place:default/garage'],
        ['resource:default/ladder', 'place:default/shed'],
        // Its room says more.
        ['resource:default/ladder', 'place:default/house'],
        ['resource:default/ladder', 'place:default/cabin'],
      ],
    );
    render(locatedInCard, find('ladder', entities), { entities });
    expect(await path('My house › Garage')).toBeVisible();
    expect(await path('Shed')).toBeVisible();
    expect(await path('cabin')).toBeVisible();
    expect(screen.getAllByText('Not in the catalog')).toHaveLength(1);
    expect(screen.getAllByRole('link', { name: 'My house' })).toHaveLength(1);
  });

  it('says why it could not load', async () => {
    render(locatedInCard, find('lamp'), { catalogApi: failing() });
    expect(await screen.findByRole('alert')).toHaveTextContent('No catalog');
  });

  it('is only for what is in a place, and not for rooms', () => {
    expect(isInPlace(find('lamp'))).toBe(true);
    expect(isInPlace(find('printer'))).toBe(true);
    expect(isInPlace(find('office'))).toBe(false);
    expect(isInPlace(resource('lost'))).toBe(false);
    expect(
      isInPlace({
        ...resource('part'),
        relations: [{ type: 'partOf', targetRef: 'system:default/home' }],
      }),
    ).toBe(false);
  });
});

describe('setting the place', () => {
  const find = (name: string) =>
    house().find(({ metadata }) => metadata.name === name)!;
  const allow = async () => ({ result: AuthorizeResult.ALLOW });
  const thermostat: Entity = {
    ...resource('thermostat', 'Hallway'),
    spec: { type: 'thermostat' },
  };

  it('puts a device in its first place, and waits for the catalog', async () => {
    const user = userEvent.setup();
    let entities: Entity[] = [...house(), thermostat];
    const setPlaces = jest.fn(async () => {
      entities = relate(entities, [
        ['resource:default/thermostat', 'place:default/bedroom'],
      ]);
      return { commitUrl: 'https://github.example/commit/1' };
    });
    // The test app can't wait for permissions. The e2e tests check them.
    const card = setPlaceCard.override({
      if: undefined,
    }) as typeof setPlaceCard;
    render(card, thermostat, {
      authorize: allow,
      setPlaces,
      catalogApi: catalogApiMock.mock({
        getEntities: async () => ({ items: entities }),
        getEntitiesByRefs: async ({ entityRefs }) => ({
          items: entityRefs.map(ref =>
            entities.find(entity => stringifyEntityRef(entity) === ref),
          ),
        }),
      }),
    });
    expect(await screen.findByText('Not in a place yet')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Set place' }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Where is Hallway?',
    });
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.click(
      await within(dialog).findByRole('button', { name: /Choose a place/ }),
    );
    expect(screen.queryByRole('option', { name: 'Not in a place' })).toBeNull();
    await user.click(
      await screen.findByRole('option', { name: 'My house › up › Bedroom' }),
    );
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(setPlaces).toHaveBeenCalledWith([
      {
        entityRef: 'resource:default/thermostat',
        placeRef: 'place:default/bedroom',
      },
    ]);
    expect(await screen.findByRole('status')).toHaveTextContent('Saved');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), {
      timeout: 4000,
    });
  });

  it('takes something out of its place, and says why it could not', async () => {
    const user = userEvent.setup();
    const setPlaces = jest.fn().mockRejectedValue(new Error('No repo'));
    render(locatedInCard, find('lamp'), { authorize: allow, setPlaces });
    await user.click(
      await screen.findByRole('button', { name: 'Change place' }),
    );
    // Where it is now is chosen.
    await user.click(await screen.findByRole('button', { name: /› Office/ }));
    await user.click(
      await screen.findByRole('option', { name: 'Not in a place' }),
    );
    expect(screen.getByText(/takes it out of where it is/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(setPlaces).toHaveBeenCalledWith([
      { entityRef: 'resource:default/lamp' },
    ]);
    expect(await screen.findByRole('alert')).toHaveTextContent('No repo');
  });

  it('offers it for devices that are in no place', () => {
    const ofType = (type: string) => ({ ...thermostat, spec: { type } });
    for (const type of [
      'thermostat',
      'kasa-light',
      'power-strip',
      'ubiquiti-router',
      'ubiquiti-switch',
      'ubiquiti-access-point',
      'ring-camera',
      'ring-doorbell',
    ]) {
      expect(isUnplacedDevice(ofType(type))).toBe(true);
    }
    for (const type of [
      'storage-bucket',
      'network',
      'light-room',
      'website',
      'ubiquiti-site',
    ]) {
      expect(isUnplacedDevice(ofType(type))).toBe(false);
    }
    expect(isUnplacedDevice(find('lamp'))).toBe(false);
    // All of its own kind are, also those of a type that nobody thought of.
    const device = { ...ofType('robot'), kind: 'Device' };
    expect(isUnplacedDevice(device)).toBe(true);
    expect(
      isUnplacedDevice({ ...device, relations: find('lamp').relations }),
    ).toBe(false);
  });

  it('names places with their building and floor', async () => {
    const options = await getPlaceOptions(
      catalogApiMock({ entities: house() }),
    );
    expect(options.map(({ title }) => title)).toEqual([
      'My house',
      'My house › Attic',
      'My house › Garage',
      'My house › Ground floor › Office',
      'My house › up › Bedroom',
    ]);
  });
});

describe('layouts in the backend', () => {
  const allow = async () => ({ result: AuthorizeResult.ALLOW });
  const PLAN = 'My house, Ground floor';

  it('are not offered for import if there is nothing', async () => {
    const { entities, layouts } = split(house());
    render(planContent, entities[0], {
      entities,
      authorize: allow,
      placesApi: layoutsOf(layouts),
    });
    await screen.findByRole('group', { name: PLAN });
    expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
  });

  it('are imported from the catalog by those who may', async () => {
    const placesApi = layoutsOf();
    placesApi.saveLayouts.mockRejectedValueOnce(new Error('Someone else did'));
    render(planContent, building, { authorize: allow, placesApi });
    const button = await screen.findByRole('button', { name: 'Import' });
    await userEvent.click(button);
    expect(await screen.findByText('Someone else did')).toBeInTheDocument();
    await userEvent.click(button);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Import' })).toBeNull(),
    );
    expect(
      await screen.findByRole('group', { name: PLAN }),
    ).toBeInTheDocument();
    const [saved] = placesApi.saveLayouts.mock.calls[1];
    expect(saved.map(({ placeRef, version }) => [placeRef, version])).toEqual([
      ['place:default/house', 0],
      ['place:default/attic', 0],
      ['place:default/bedroom', 0],
      ['place:default/office', 0],
    ]);
  });

  it('are used on every page', async () => {
    const { entities, layouts } = split(house());
    const [bareHouse, bareOffice] = entities;
    const options = { entities, placesApi: layoutsOf(layouts) };
    const first = render(overviewCard, bareHouse, options);
    expect(await screen.findByText(/^245 ft²/)).toBeInTheDocument();
    first.unmount();
    const second = render(overviewCard, bareOffice, options);
    expect(await screen.findByText(/^120 ft²/)).toBeInTheDocument();
    second.unmount();
    const third = render(planContent, bareOffice, options);
    const room = await screen.findByRole('group', { name: 'Office' });
    expect(within(room).getByRole('link', { name: /^Lamp/ })).toBeVisible();
    third.unmount();
    for (const [name, note] of [
      ['meter', 0],
      ['lamp', 0],
      ['printer', 1],
    ] as const) {
      const entity = entities.find(({ metadata }) => metadata.name === name)!;
      const card = render(locatedInCard, entity, options);
      expect(
        await screen.findByRole('group', { name: /^My house, Ground floor/ }),
      ).toBeInTheDocument();
      expect(screen.queryAllByText('Only the room is known')).toHaveLength(
        note,
      );
      card.unmount();
    }
  });

  it.each([
    ['a building', planContent, 0, 'Office'],
    ['a room', planContent, 1, 'Lamp'],
    ['the overview', overviewCard, 0, 'Open map'],
    ['the overview of a room', overviewCard, 1, 'house'],
    ['something in a room', locatedInCard, 7, 'Office'],
  ])('leave the rest if they fail, for %s', async (_, card, index, link) => {
    const { entities } = split(house());
    const placesApi = layoutsOf();
    placesApi.getLayouts.mockRejectedValue(new Error('No database'));
    render(card, entities[index], { entities, placesApi });
    expect(await screen.findByText(/No database/)).toBeInTheDocument();
    expect(
      (await screen.findAllByRole('link', { name: new RegExp(link, 'i') }))
        .length,
    ).toBeGreaterThan(0);
  });
});
