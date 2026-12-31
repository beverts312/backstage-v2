import { ResponseError } from '@backstage/errors';
import { Entity } from '@backstage/catalog-model';
import { renderTestApp } from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import {
  catalogApiMock,
  createTestEntityPage,
} from '@backstage/plugin-catalog-react/testUtils';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { house, layoutsOf, split } from '../../__testUtils__/house';
import {
  VersionedLayout,
  placesApiRef,
} from '@beverts312/backstage-plugin-places-react';
import { planContent, planExtensionsApi } from '../../plugin';
import { LEAVE_MESSAGE } from './useUnsavedChangesGuard';

const HOUSE = 'place:default/house';
const OFFICE = 'place:default/office';
const LAMP = 'resource:default/lamp';

beforeEach(() => localStorage.clear());

/** The API answers with what was saved last, and refuses old versions. */
function setup(options: { entity?: string; layouts?: VersionedLayout[] } = {}) {
  const { entities, layouts } = split(house());
  const stored = new Map(
    (options.layouts ?? layouts).map(saved => [saved.placeRef, saved]),
  );
  const placesApi = layoutsOf();
  placesApi.getLayouts.mockImplementation(async refs =>
    refs.flatMap(ref => stored.get(ref) ?? []),
  );
  placesApi.saveLayouts.mockImplementation(async saved => {
    if (
      saved.some(
        ({ placeRef, version }) =>
          (stored.get(placeRef)?.version ?? 0) !== version,
      )
    ) {
      throw await ResponseError.fromResponse({
        status: 409,
        statusText: 'Conflict',
        headers: new Headers({ 'content-type': 'application/json' }),
        text: async () =>
          JSON.stringify({
            error: { name: 'ConflictError', message: 'Changed' },
            response: { statusCode: 409 },
          }),
      } as Response);
    }
    for (const { version, ...rest } of saved) {
      stored.set(rest.placeRef, { ...rest, version: version + 1 });
    }
  });
  const entity = entities.find(
    ({ metadata }) => metadata.name === (options.entity ?? 'house'),
  ) as Entity;
  renderTestApp({
    extensions: [
      createTestEntityPage({ entity }),
      planContent,
      planExtensionsApi,
    ],
    apis: [
      [catalogApiRef, catalogApiMock({ entities })],
      [placesApiRef, placesApi],
    ],
    mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
  } as Parameters<typeof renderTestApp>[0]);
  return { placesApi, stored };
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = async (name: string | RegExp) =>
  userEvent.click(await screen.findByRole('button', { name }));
const startEditing = async (title = 'My house') => {
  await press('Edit');
  return screen.findByRole('region', { name: `Editing ${title}` });
};
const enter = async (label: string | RegExp, value: string) => {
  const field = screen.getByRole('textbox', { name: label });
  await userEvent.clear(field);
  if (value) {
    await userEvent.type(field, value);
  }
  await userEvent.tab();
};
const itemIn = (layouts: Map<string, VersionedLayout>, ref: string) =>
  layouts.get(OFFICE)?.layout.items?.find(item => item.ref === ref);

/** jsdom has no pointer events with positions, which mouse events have. */
const pointer = (
  target: Element | Window,
  type: string,
  clientX: number,
  clientY: number,
) =>
  fireEvent(
    target,
    new MouseEvent(type, { bubbles: true, button: 0, clientX, clientY }),
  );
const drag = (
  target: Element,
  [x, y]: [number, number],
  [dx, dy]: [number, number],
) => {
  pointer(target, 'pointerdown', x, y);
  pointer(window, 'pointermove', x + dx / 2, y + dy / 2);
  pointer(window, 'pointermove', x + dx, y + dy);
  pointer(window, 'pointerup', x + dx, y + dy);
};
const middleOf = (element: Element): [number, number] => {
  const circle = element.querySelector('circle')!;
  return [Number(circle.getAttribute('cx')), Number(circle.getAttribute('cy'))];
};

it('puts something on the plan that only its annotation puts in the room', async () => {
  const { placesApi, stored } = setup();
  const editor = await startEditing();
  expect(button('Save')).toBeDisabled();
  const list = within(editor).getByRole('list', { name: 'In Office' });
  await userEvent.click(within(list).getByRole('button', { name: 'Printer' }));
  await press('Put on the plan');
  expect(button('Printer, in Office')).toHaveAttribute('aria-pressed', 'true');

  await enter(/^Width/, '4');
  await enter(/^Depth/, '2');
  await enter('Turned (degrees)', '-90');
  await enter('Above the floor (ft)', '3');
  await press('Save');
  await screen.findByRole('button', { name: 'Edit' });
  expect(placesApi.saveLayouts).toHaveBeenCalledTimes(1);
  // Only the office, and all that it had.
  expect(placesApi.saveLayouts.mock.calls[0][0]).toMatchObject([
    { placeRef: OFFICE, version: 1 },
  ]);
  expect(stored.get(OFFICE)?.layout.outline).toHaveLength(4);
  expect(itemIn(stored, LAMP)).toBeDefined();
  expect(itemIn(stored, 'resource:default/printer')).toEqual({
    ref: 'resource:default/printer',
    position: { x: 5, y: 6, z: 3 },
    size: { width: 4, depth: 2 },
    rotation: 270,
  });
  expect(
    screen.getByRole('link', { name: 'Printer, in Office' }),
  ).toBeVisible();
});

it('moves by dragging, undoes and redoes', async () => {
  const { stored } = setup();
  await startEditing();
  const lamp = button('Lamp, in Office');
  const from = middleOf(lamp);
  drag(lamp, from, [30, 40]);
  const [x, y] = middleOf(button('Lamp, in Office'));
  // To the nearest hundredth of a foot.
  expect(x).toBeCloseTo(from[0] + 30, 0);
  expect(y).toBeCloseTo(from[1] + 40, 0);

  await press('Undo');
  expect(middleOf(button('Lamp, in Office'))).toEqual(from);
  expect(button('Save')).toBeDisabled();
  fireEvent.keyDown(button('Lamp, in Office'), {
    key: 'Z',
    ctrlKey: true,
    shiftKey: true,
  });
  expect(middleOf(button('Lamp, in Office'))[0]).toBeCloseTo(x);
  expect(button('Redo')).toBeDisabled();
  await press('Save');
  await screen.findByRole('button', { name: 'Edit' });
  expect(itemIn(stored, LAMP)?.position?.x).toBeGreaterThan(1);
});

it('drags something from the list, and by its handles', async () => {
  const { stored } = setup();
  const editor = await startEditing();
  const list = within(editor).getByRole('list', { name: 'In Office' });
  // Things in the list are at no position here, so it is that on the plan.
  const to = middleOf(button('Lamp, in Office'));
  const printer = within(list).getByRole('button', { name: 'Printer' });
  drag(printer, [0, 0], [to[0] + 50, to[1] + 50]);
  expect(button('Printer, in Office')).toHaveAttribute('aria-pressed', 'true');

  const center = middleOf(button('Printer, in Office'));
  drag(screen.getByTestId('size-handle'), center, [40, 20]);
  const width = screen.getByTestId('footprint').getAttribute('width');
  expect(Number(width)).toBeCloseTo(80, -1);
  // From above it to the right of it.
  drag(screen.getByTestId('rotation-handle'), center, [60, 0]);
  await press('Save');
  await screen.findByRole('button', { name: 'Edit' });
  const saved = itemIn(stored, 'resource:default/printer');
  expect(saved?.rotation).toBe(90);
  expect(saved?.size!.width).toBeCloseTo(saved!.size!.depth * 2, 1);
});

it('refuses another room, and says why', async () => {
  const { placesApi } = setup();
  await startEditing();
  const lamp = button('Lamp, in Office');
  const from = middleOf(lamp);
  drag(lamp, from, [-60, 0]);
  expect(await screen.findByText("Lamp can't go there")).toBeVisible();
  expect(screen.getByText(/It is in Office/)).toBeVisible();
  expect(middleOf(button('Lamp, in Office'))).toEqual(from);
  await enter('From the left (ft)', '99');
  expect(await screen.findByText("Lamp can't go there")).toBeVisible();
  expect(button('Save')).toBeDisabled();
  expect(placesApi.saveLayouts).not.toHaveBeenCalled();
});

it('takes something off, and cancels without saving', async () => {
  const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
  const { placesApi } = setup();
  await startEditing();
  await userEvent.click(button('Lamp, in Office'));
  await press('Take off the plan');
  expect(screen.queryByRole('button', { name: 'Lamp, in Office' })).toBeNull();

  // Links ask first.
  const link = document.createElement('a');
  link.href = '/elsewhere';
  document.body.append(link);
  link.click();
  expect(confirm).toHaveBeenCalledWith(LEAVE_MESSAGE);
  link.remove();
  confirm.mockRestore();

  await press('Cancel');
  expect(await screen.findByRole('button', { name: 'Edit' })).toHaveFocus();
  expect(screen.getByRole('link', { name: 'Lamp, in Office' })).toBeVisible();
  expect(placesApi.saveLayouts).not.toHaveBeenCalled();
});

it('keeps changes on all floors, and undoes on the one they were on', async () => {
  const { stored } = setup();
  await startEditing();
  await userEvent.click(screen.getByRole('radio', { name: 'up' }));
  const list = screen.getByRole('list', { name: 'Not in a room' });
  await userEvent.click(
    within(list).getByRole('button', { name: 'Solar panels' }),
  );
  await press('Put on the plan');
  await userEvent.click(screen.getByRole('radio', { name: 'Ground floor' }));
  expect(screen.queryByRole('button', { name: /^Solar/ })).toBeNull();
  await press('Undo');
  expect(screen.getByRole('radio', { name: 'up' })).toBeChecked();
  await press('Redo');
  await press('Save');
  // On the floor that was edited.
  await screen.findByRole('button', { name: 'Edit' });
  expect(screen.getByRole('radio', { name: 'up' })).toBeChecked();
  expect(stored.get(HOUSE)?.layout).toMatchObject({
    units: 'ft',
    items: [
      { ref: 'resource:default/meter', floor: 'ground' },
      { ref: 'resource:default/solar', floor: 'up' },
    ],
  });
});

it('loses nothing to a conflict or an error', async () => {
  const { placesApi, stored } = setup();
  await startEditing();
  await userEvent.click(button('Lamp, in Office'));
  await enter('Above the floor (ft)', '5');

  placesApi.saveLayouts.mockRejectedValueOnce(new Error('No connection'));
  await press('Save');
  expect(await screen.findByText(/No connection/)).toBeVisible();

  // Someone else moves the lamp's neighbor.
  const { layout } = stored.get(OFFICE)!;
  const gone = 'resource:default/gone';
  stored.set(OFFICE, {
    placeRef: OFFICE,
    version: 2,
    layout: {
      ...layout,
      items: layout.items!.map(item =>
        item.ref === gone ? { ...item, position: { x: 2, y: 9 } } : item,
      ),
    },
  });
  await press('Save');
  await screen.findByText('Someone else saved this in the meantime');

  placesApi.getLayouts.mockRejectedValueOnce(new Error('Still no connection'));
  await press('Get the new layout');
  expect(await screen.findByText('Still no connection')).toBeVisible();
  await press('Get the new layout');
  await screen.findByText(/with your changes on top/);
  await press('Save');
  await screen.findByRole('button', { name: 'Edit' });
  expect(stored.get(OFFICE)?.version).toBe(3);
  expect(itemIn(stored, gone)?.position).toEqual({ x: 2, y: 9 });
  expect(itemIn(stored, LAMP)?.position).toEqual({ x: 1, y: 1, z: 5 });
});

it('edits a room on its own page', async () => {
  const { stored } = setup({ entity: 'office' });
  await startEditing('Office');
  await userEvent.click(button('Lamp, in Office'));
  await enter('From the left (ft)', '7.5');
  await press('Save');
  await screen.findByRole('button', { name: 'Edit' });
  expect(itemIn(stored, LAMP)?.position).toEqual({ x: 7.5, y: 1 });
});

/** On the overlay for drawing. */
const canvas = () => screen.getByTestId('canvas');
const outlineOf = (stored: Map<string, VersionedLayout>, name: string) =>
  stored.get(`place:default/${name}`)?.layout.outline;
const inGroup = (name: string) => within(screen.getByRole('group', { name }));
const enterIn = async (group: string, label: string, value: string) => {
  const field = inGroup(group).getByRole('textbox', { name: label });
  await userEvent.clear(field);
  await userEvent.type(field, value);
  await userEvent.tab();
};

it('draws a rectangle, with exact numbers after', async () => {
  const { stored } = setup({ layouts: [] });
  await startEditing();
  // Nothing is measured, so it starts with rooms.
  expect(screen.getByRole('radio', { name: 'Rooms' })).toBeChecked();
  await press('Office');
  await press('Draw a rectangle');
  expect(button('Save')).toBeDisabled();
  drag(canvas(), [200, 100], [120, 80]);
  expect(screen.queryByTestId('canvas')).toBeNull();
  await enterIn('Office', 'From the left (m)', '1');
  await enterIn('Office', 'From the top (m)', '2');
  await enterIn('Office', 'Width (m)', '4.25');
  await enterIn('Office', 'Depth (m)', '3');
  expect(inGroup('Office').getByText('Area: 12.75 m²')).toBeVisible();
  await press('Save');
  await screen.findByRole('button', { name: 'Edit' });
  expect(outlineOf(stored, 'office')).toEqual([
    { x: 1, y: 2 },
    { x: 5.25, y: 2 },
    { x: 5.25, y: 5 },
    { x: 1, y: 5 },
  ]);
});

it('draws by corners, and says why two are not enough', async () => {
  const { stored } = setup({ layouts: [] });
  await startEditing();
  await press('Office');
  await press('Draw by corners');
  const click = (x: number, y: number) =>
    fireEvent.click(canvas(), { clientX: x, clientY: y });
  click(200, 100);
  click(300, 100);
  await press('Finish');
  expect(await screen.findByText(/at least three corners/)).toBeVisible();
  click(300, 200);
  // The first one again.
  click(201, 101);
  await press('Save');
  await screen.findByRole('button', { name: 'Edit' });
  expect(outlineOf(stored, 'office')).toHaveLength(3);
});

it('stops drawing with Escape', async () => {
  setup({ layouts: [] });
  await startEditing();
  await press('Office');
  await press('Draw by corners');
  fireEvent.click(canvas(), { clientX: 200, clientY: 100 });
  fireEvent.keyDown(document.body, { key: 'Escape' });
  expect(screen.queryByTestId('canvas')).toBeNull();
  expect(button('Undo')).toBeDisabled();
});

it('reshapes a room from its left, and nothing in it moves', async () => {
  const { stored } = setup();
  await startEditing();
  await userEvent.click(screen.getByRole('radio', { name: 'Rooms' }));
  await userEvent.click(button('Office, on the plan'));
  drag(button('Wall 4 of Office'), [200, 200], [-60, 0]);
  await press('Save');
  await screen.findByRole('button', { name: 'Edit' });
  const [{ x }] = outlineOf(stored, 'office')!;
  expect(x).toBeLessThan(0);
  expect(outlineOf(stored, 'office')![1]).toEqual({ x: 10, y: 0 });
  expect(itemIn(stored, LAMP)?.position).toEqual({ x: 1 - x, y: 1 });
});

it('moves a room with all that is in it, and undoes', async () => {
  const { stored } = setup();
  await startEditing();
  await userEvent.click(screen.getByRole('radio', { name: 'Rooms' }));
  drag(button('Office, on the plan'), [200, 200], [60, 0]);
  await press('Undo');
  expect(button('Save')).toBeDisabled();
  await press('Redo');
  await press('Save');
  await screen.findByRole('button', { name: 'Edit' });
  expect(outlineOf(stored, 'office')![0].x).toBeGreaterThan(0);
  expect(itemIn(stored, LAMP)?.position).toEqual({ x: 1, y: 1 });
});

it('changes corners and walls, but saves nothing that crosses', async () => {
  const { placesApi } = setup();
  await startEditing();
  await userEvent.click(screen.getByRole('radio', { name: 'Rooms' }));
  await userEvent.click(button('Office, on the plan'));
  await userEvent.click(button('Wall 1 of Office'));
  await enterIn('Wall 1 of Office', 'Length (ft)', '14');
  await press('Add a corner in the middle');
  await enterIn('Corner 2 of Office', 'Down (ft)', '20');
  expect(await screen.findByText("This can't be saved yet")).toBeVisible();
  expect(screen.getByText(/Office: Its walls cross/)).toBeVisible();
  expect(button('Save')).toBeDisabled();
  await press('Remove corner');
  expect(screen.queryByText("This can't be saved yet")).toBeNull();
  await press('Save');
  await screen.findByRole('button', { name: 'Edit' });
  expect(placesApi.saveLayouts.mock.calls[0][0][0].layout.outline).toEqual([
    { x: 0, y: 0 },
    { x: 14, y: 0 },
    { x: 14, y: 12 },
    { x: 0, y: 12 },
  ]);
});

it('takes a room off the plan, and says which can not be drawn', async () => {
  const { stored } = setup();
  await startEditing();
  await userEvent.click(screen.getByRole('radio', { name: 'Rooms' }));
  await press('Garage');
  expect(screen.getByText(/Garage can't be drawn/)).toBeVisible();
  await userEvent.click(button('Office, on the plan'));
  await press('Take off the plan');
  await press('Save');
  await waitFor(() => expect(outlineOf(stored, 'office')).toBeUndefined());
  expect(itemIn(stored, LAMP)?.position).toEqual({ x: 1, y: 1 });
});

const showRooms = async () => {
  await startEditing();
  await userEvent.click(screen.getByRole('radio', { name: 'Rooms' }));
  await userEvent.click(button('Office, on the plan'));
};
const openingsOf = (stored: Map<string, VersionedLayout>) =>
  stored.get(OFFICE)?.layout.openings;

it('puts a door on a wall, moves it and sets its width', async () => {
  const { stored } = setup();
  await showRooms();
  await userEvent.click(button('Wall 1 of Office'));
  await press('Add a door');
  await enterIn('Door 1 of Office', 'Door width (ft)', '3');
  await enterIn('Door 1 of Office', 'From corner 1 (ft)', '1');
  // Along the wall only.
  drag(button('Door 1 of Office'), [200, 200], [60, 50]);
  await userEvent.click(button('Wall 2 of Office'));
  await press('Add a window');
  await press('Remove window');
  await press('Save');
  await screen.findByRole('button', { name: 'Edit' });
  expect(openingsOf(stored)).toHaveLength(1);
  const [{ type, from, to }] = openingsOf(stored)!;
  expect(type).toBe('door');
  expect(from.x).toBeGreaterThan(1);
  expect(to.x - from.x).toBeCloseTo(3);
  expect([from.y, to.y]).toEqual([0, 0]);
});

it('says which doors go when their wall gets too short', async () => {
  const { stored } = setup();
  await showRooms();
  await userEvent.click(button('Wall 1 of Office'));
  await press('Add a door');
  await enterIn('Office', 'Width (ft)', '2');
  expect(await screen.findByText(/A door of 2.5 ft in Office/)).toBeVisible();
  await press('Undo');
  expect(screen.queryByText(/A door of 2.5 ft/)).toBeNull();
  await press('Save');
  await screen.findByRole('button', { name: 'Edit' });
  expect(openingsOf(stored)).toHaveLength(1);
});

it('sets heights, but none of zero', async () => {
  const { stored } = setup();
  await startEditing();
  await userEvent.click(
    screen.getByRole('radio', { name: 'Heights and units' }),
  );
  await enterIn('Ground floor', 'Height (ft)', '0');
  expect(
    await screen.findByText('Ground floor: Its height has to be more than 0.'),
  ).toBeVisible();
  expect(button('Save')).toBeDisabled();
  await enterIn('Ground floor', 'Height (ft)', '9');
  expect(inGroup('up').getByText(/Its elevation is 9 ft/)).toBeVisible();
  await press('Save');
  // Now there is a 3D view, but not without WebGL.
  expect(await screen.findByText(/this browser can't show 3D/)).toBeVisible();
  expect(stored.get(HOUSE)?.layout.floors).toEqual([
    { id: 'ground', height: 9 },
  ]);
});

it('converts units after asking, and only leaving a field changes nothing', async () => {
  const { stored } = setup();
  await startEditing();
  await userEvent.click(
    screen.getByRole('radio', { name: 'Heights and units' }),
  );
  await userEvent.click(screen.getByRole('radio', { name: 'Meters' }));
  expect(screen.getByText(/10 ft becomes 3.05 m/)).toBeVisible();
  expect(button('Save')).toBeDisabled();
  await press("Don't change");
  expect(screen.getByRole('radio', { name: 'Feet' })).toBeChecked();
  await userEvent.click(screen.getByRole('radio', { name: 'Meters' }));
  await press('Convert the numbers');

  await userEvent.click(screen.getByRole('radio', { name: 'Rooms' }));
  await press('Office');
  const depth = inGroup('Office').getByRole('textbox', { name: 'Depth (m)' });
  // It is 3.6576, of which only a part is shown.
  expect(depth).toHaveValue('3.66');
  await userEvent.click(depth);
  await userEvent.tab();
  await press('Save');
  await screen.findByRole('button', { name: 'Edit' });
  expect(stored.get(HOUSE)?.layout.units).toBe('m');
  expect(outlineOf(stored, 'office')![2]).toEqual({ x: 3.048, y: 3.6576 });
  expect(itemIn(stored, LAMP)?.position).toEqual({ x: 0.3048, y: 0.3048 });
});

const key = (target: Element, name: string, options = {}) =>
  fireEvent.keyDown(target, { key: name, ...options });

it('moves a thing by keys as one step, and says where it is', async () => {
  const { stored } = setup();
  await startEditing();
  const lamp = () => button('Lamp, in Office');
  // Nothing happens before it is selected.
  key(lamp(), 'ArrowRight');
  expect(button('Undo')).toBeDisabled();
  key(lamp(), 'Enter');
  key(lamp(), 'ArrowRight');
  key(lamp(), 'ArrowRight');
  key(lamp(), 'ArrowDown', { shiftKey: true });
  expect(
    screen.getByText('Lamp: 2 ft from the left, 6 ft from the top'),
  ).toBeInTheDocument();
  key(lamp(), 'z', { ctrlKey: true });
  expect(screen.getByText(/^Undone. Lamp: 1 ft/)).toBeInTheDocument();
  expect(button('Undo')).toBeDisabled();
  key(lamp(), 'y', { ctrlKey: true });

  key(lamp(), 'ArrowLeft', { shiftKey: true });
  expect(await screen.findByText("Lamp can't go there")).toBeVisible();
  await press('Save');
  await screen.findByRole('button', { name: 'Edit' });
  expect(itemIn(stored, LAMP)?.position).toEqual({ x: 2, y: 6 });
});

it('takes a thing off with Delete, and keeps the focus in the editor', async () => {
  setup();
  const editor = await startEditing();
  await userEvent.click(button('Lamp, in Office'));
  key(button('Lamp, in Office'), 'Delete');
  expect(screen.queryByRole('button', { name: 'Lamp, in Office' })).toBeNull();
  expect(screen.getByRole('group', { name: 'Lamp' })).toHaveFocus();
  expect(screen.getByText('Lamp: not on the plan')).toBeInTheDocument();
  await press('Put on the plan');
  expect(editor).toContainElement(document.activeElement as HTMLElement);
  key(button('Lamp, in Office'), 'Escape');
  expect(screen.queryByRole('group', { name: 'Lamp' })).toBeNull();
});

it('draws a room and changes it with keys only', async () => {
  const { stored } = setup({ layouts: [] });
  await startEditing();
  await press('Office');
  await press('Draw a rectangle');
  expect(screen.getByRole('group', { name: 'Drawing Office' })).toHaveFocus();
  await enterIn('Drawing Office', 'Width (m)', '4');
  await press('Draw it');
  expect(screen.getByRole('group', { name: 'Office' })).toHaveFocus();
  // Out by a tenth, and then a door along it.
  key(button('Wall 2 of Office'), 'Enter');
  key(button('Wall 2 of Office'), 'ArrowRight');
  key(button('Wall 2 of Office'), 'ArrowUp');
  await press('Add a door');
  key(button('Door 1 of Office'), 'ArrowDown');
  expect(
    screen.getByText('Door 1: 1.2 m from corner 2, 0.8 m wide'),
  ).toBeInTheDocument();
  key(button('Corner 4 of Office'), 'Enter');
  key(button('Corner 4 of Office'), 'ArrowDown', { shiftKey: true });
  await press('Save');
  await screen.findByRole('button', { name: 'Edit' });
  expect(outlineOf(stored, 'office')).toEqual([
    { x: 0, y: 0 },
    { x: 4.1, y: 0 },
    { x: 4.1, y: 3 },
    { x: 0, y: 4 },
  ]);
  expect(openingsOf(stored)).toEqual([
    { type: 'door', from: { x: 4.1, y: 1.2 }, to: { x: 4.1, y: 2 } },
  ]);
});

it('draws by typed corners, and removes parts with Delete', async () => {
  setup({ layouts: [] });
  await startEditing();
  await press('Office');
  await press('Draw by corners');
  await press('Add corner');
  for (const [across, down] of [
    ['3', '0'],
    ['3', '3'],
    ['0', '3'],
  ]) {
    await enterIn('Drawing Office', 'Across (m)', across);
    await enterIn('Drawing Office', 'Down (m)', down);
    await press('Add corner');
  }
  await press('Finish');
  expect(inGroup('Office').getByText('Area: 9 m²')).toBeVisible();
  key(button('Corner 1 of Office'), 'Enter');
  key(button('Corner 1 of Office'), 'Delete');
  expect(inGroup('Office').getByText('Area: 4.5 m²')).toBeVisible();
  key(button('Office, on the plan'), 'Delete');
  expect(screen.getByText('Office is not on the plan')).toBeInTheDocument();
  await press('Undo');
  expect(button('Office, on the plan')).toBeVisible();
});

it('keeps half a wall selected when it gets a step', async () => {
  setup();
  await showRooms();
  await userEvent.click(button('Wall 1 of Office'));
  await press('Add a corner in the middle');
  key(button('Wall 2 of Office'), 'Enter');
  key(button('Wall 2 of Office'), 'ArrowUp');
  // There is a new wall before it.
  expect(button('Wall 3 of Office')).toHaveFocus();
  key(button('Wall 3 of Office'), 'ArrowUp');
  expect(
    screen.getByText('Wall 3: from 5 ft across, -1 ft down, 5 ft long'),
  ).toBeInTheDocument();
});

it('cancels a drag with Escape', async () => {
  setup();
  await startEditing();
  const lamp = button('Lamp, in Office');
  const from = middleOf(lamp);
  pointer(lamp, 'pointerdown', ...from);
  pointer(window, 'pointermove', from[0] + 30, from[1]);
  expect(middleOf(button('Lamp, in Office'))).not.toEqual(from);
  key(button('Lamp, in Office'), 'Escape');
  pointer(window, 'pointerup', from[0] + 30, from[1]);
  expect(middleOf(button('Lamp, in Office'))).toEqual(from);
  expect(button('Undo')).toBeDisabled();
});

it('is not there for a room without an outline', async () => {
  setup({ entity: 'garage' });
  await screen.findByRole('button', { name: 'List' });
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull(),
  );
});
