import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { FloorPlan } from './FloorPlan';
import { FloorPlanList } from './FloorPlanList';
import { FloorPlanProps } from './types';

const plan: FloorPlanProps = {
  label: 'Ground floor',
  rooms: [
    {
      ref: 'place:default/office',
      title: 'Office',
      href: '/office',
      outline: [
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 10 },
        { x: 0, y: 10 },
      ],
      openings: [
        { type: 'door', from: { x: 10, y: 2 }, to: { x: 10, y: 4 } },
        { type: 'window', from: { x: 2, y: 0 }, to: { x: 5, y: 0 } },
      ],
      items: [
        {
          ref: 'resource:default/desk',
          title: 'Desk',
          href: '/desk',
          type: 'furniture',
          position: { x: 5, y: 5 },
          size: { width: 4, depth: 2 },
          rotation: 90,
        },
        { ref: 'resource:default/nas', title: 'NAS', href: '/nas' },
      ],
    },
    {
      // An L.
      ref: 'place:default/kitchen',
      title: 'Kitchen',
      href: '/kitchen',
      outline: [
        { x: 10, y: 0 },
        { x: 20, y: 0 },
        { x: 20, y: 20 },
        { x: 0, y: 20 },
        { x: 0, y: 10 },
        { x: 10, y: 10 },
      ],
    },
    {
      ref: 'place:default/garage',
      title: 'Garage',
      items: [
        {
          ref: 'resource:default/car',
          title: 'Car',
          position: { x: 1, y: 1 },
        },
      ],
    },
  ],
  items: [
    {
      ref: 'resource:default/meter',
      title: 'Water meter',
      href: '/meter',
      position: { x: 21, y: 5 },
    },
    { ref: 'resource:default/solar', title: 'Solar panels' },
  ],
};

const Path = () => <output>{useLocation().pathname}</output>;
const show = (props: Partial<FloorPlanProps> = {}, Component = FloorPlan) =>
  render(
    <MemoryRouter>
      <Component {...plan} {...props} />
      <Path />
    </MemoryRouter>,
  );
const link = (name: string) => screen.getByRole('link', { name });
const pathIn = (element: HTMLElement) =>
  element.querySelector('path')!.getAttribute('d')!;

describe('FloorPlan', () => {
  it('labels and links each room and item that can be drawn', () => {
    show();
    const drawing = screen.getByRole('group', { name: 'Ground floor' });
    expect(
      within(drawing)
        .getAllByRole('link')
        .map(a => [a.getAttribute('aria-label'), a.getAttribute('href')]),
    ).toEqual([
      ['Office', '/office'],
      ['Kitchen', '/kitchen'],
      ['Desk, in Office', '/desk'],
      ['Water meter', '/meter'],
    ]);
    // Neither is something in a room that isn't drawn.
    expect(screen.queryByText('Garage')).not.toBeInTheDocument();
    expect(screen.queryByText('Car')).not.toBeInTheDocument();
  });

  it('draws rectangles and other shapes, doors, windows and sizes', () => {
    show();
    expect(pathIn(link('Office')).match(/ L /g)).toHaveLength(3);
    expect(pathIn(link('Kitchen')).match(/ L /g)).toHaveLength(5);
    expect(screen.getAllByTestId('door')).toHaveLength(1);
    expect(screen.getAllByTestId('window')).toHaveLength(1);

    const footprint = screen.getByTestId('footprint');
    const width = Number(footprint.getAttribute('width'));
    expect(width).toBeCloseTo(Number(footprint.getAttribute('height')) * 2);
    expect(footprint.getAttribute('transform')).toMatch(/^rotate\(90 /);
  });

  it('draws outdoor places without walls, a small one above a large one', () => {
    const square = (at: number, side: number) => [
      { x: at, y: at },
      { x: at + side, y: at },
      { x: at + side, y: at + side },
      { x: at, y: at + side },
    ];
    show({
      label: 'Outdoors',
      rooms: [
        {
          ref: 'place:default/patio',
          title: 'Patio',
          href: '/patio',
          isOutdoor: true,
          outline: square(-8, 5),
        },
        {
          ref: 'place:default/yard',
          title: 'Yard',
          href: '/yard',
          isOutdoor: true,
          outline: square(-10, 40),
        },
      ],
      items: [],
      building: { title: 'House', outlines: [square(0, 10), square(10, 10)] },
    });
    expect(
      screen.getAllByRole('link').map(a => a.getAttribute('href')),
    ).toEqual(['/yard', '/patio']);
    expect(screen.getByText('House')).toBeInTheDocument();
    expect(
      screen
        .getByRole('group', { name: 'Outdoors' })
        .querySelectorAll('[stroke-dasharray]'),
    ).toHaveLength(2);
  });

  it('says so when there is nothing to draw', () => {
    show({ rooms: [plan.rooms[2]], items: [] });
    expect(screen.getByText('Nothing is drawn here yet.')).toBeVisible();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('has no link without a page', () => {
    show({ rooms: [{ ...plan.rooms[1], href: undefined }], items: [] });
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Kitchen' })).toBeInTheDocument();
  });

  it('writes the value of a room above the markers, and of an item', () => {
    show({
      layer: {
        rooms: {
          'place:default/office': { value: '42', description: 'Forty-two' },
        },
        items: {
          'resource:default/meter': { value: '7 l', description: '7 litres' },
        },
      },
    });
    const desk = link('Desk, in Office');
    expect(
      // eslint-disable-next-line no-bitwise
      desk.compareDocumentPosition(screen.getByText('42')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(link('Office, Forty-two')).toBeInTheDocument();
    expect(link('Water meter, 7 litres')).toBeInTheDocument();
    expect(screen.getByText(/7 l$/)).toBeInTheDocument();
  });

  it('opens a page by click', async () => {
    show();
    await userEvent.click(link('Desk, in Office'));
    expect(screen.getByRole('status')).toHaveTextContent('/desk');
  });

  it('zooms with buttons and keys, and pans with arrows when zoomed', async () => {
    show();
    const button = (name: string) => screen.getByRole('button', { name });
    const initial = pathIn(link('Office'));
    expect(button('Zoom out')).toBeDisabled();
    act(() => link('Office').focus());
    await userEvent.keyboard('{ArrowRight}');
    expect(pathIn(link('Office'))).toBe(initial);

    await userEvent.click(button('Zoom in'));
    const zoomed = pathIn(link('Office'));
    expect(zoomed).not.toBe(initial);
    act(() => link('Office').focus());
    await userEvent.keyboard('{ArrowRight}');
    expect(pathIn(link('Office'))).not.toBe(zoomed);

    await userEvent.click(button('Fit to view'));
    expect(pathIn(link('Office'))).toBe(initial);
    act(() => link('Office').focus());
    await userEvent.keyboard('+');
    expect(pathIn(link('Office'))).toBe(zoomed);
    await userEvent.keyboard('0');
    expect(pathIn(link('Office'))).toBe(initial);
  });

  it('only zooms with the wheel while Ctrl is held', () => {
    show();
    const drawing = screen.getByRole('group', { name: 'Ground floor' });
    const initial = pathIn(link('Office'));
    expect(fireEvent.wheel(drawing, { deltaY: -50 })).toBe(true);
    expect(pathIn(link('Office'))).toBe(initial);
    // Prevented, so the page doesn't zoom too.
    expect(fireEvent.wheel(drawing, { deltaY: -50, ctrlKey: true })).toBe(
      false,
    );
    expect(pathIn(link('Office'))).not.toBe(initial);
  });

  it('shows which item a marker that had to move belongs to', () => {
    const position = { x: 5, y: 5 };
    show({
      rooms: [
        {
          ...plan.rooms[0],
          items: ['a', 'b', 'c'].map(name => ({
            ref: `resource:default/${name}`,
            title: name,
            position,
          })),
        },
      ],
    });
    expect(screen.getAllByTestId('leader')).toHaveLength(2);
  });
});

describe('FloorPlanList', () => {
  it('has everything, and says what is not on the plan', () => {
    show({}, FloorPlanList);
    const office = screen.getByRole('list', { name: 'In Office' });
    expect(
      within(office)
        .getAllByRole('listitem')
        .map(item => item.textContent),
    ).toEqual(['Desk', 'NASNot on the plan']);
    expect(link('NAS')).toHaveAttribute('href', '/nas');
    expect(link('Kitchen')).toHaveAttribute('href', '/kitchen');

    // Said once for a room, not again for each thing in it.
    const garage = screen.getByRole('list', { name: 'In Garage' });
    expect(garage).toHaveTextContent(/^Car$/);
    expect(garage.previousSibling).toHaveTextContent('GarageNot on the plan');

    expect(
      screen.getByRole('list', { name: 'Not in a room' }),
    ).toHaveTextContent('Water meterSolar panelsNot on the plan');
  });
});

it('counts items in a room that is too small for them, until zoomed in', async () => {
  const [office, kitchen] = plan.rooms;
  const items = Array.from({ length: 80 }, (_, i) => ({
    ref: `resource:default/item-${i}`,
    title: `Item ${i}`,
    position: { x: 1 + (i % 9), y: 1 + Math.floor(i / 9) },
  }));
  const full = { ...office, items };
  const { rerender } = render(
    <MemoryRouter>
      <FloorPlan label="Floor" rooms={[full, kitchen]} />
    </MemoryRouter>,
  );
  expect(
    screen.getByRole('link', { name: 'Office, 80 items' }),
  ).toBeInTheDocument();
  expect(screen.queryByRole('img', { name: /^Item 0,/ })).toBeNull();

  const zoomIn = screen.getByRole('button', { name: 'Zoom in' });
  await userEvent.click(zoomIn);
  await userEvent.click(zoomIn);
  expect(screen.getByRole('img', { name: /^Item 0,/ })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Office' })).toBeInTheDocument();

  // A room on its own always has them.
  rerender(
    <MemoryRouter>
      <FloorPlan key="alone" label="Office" rooms={[full]} />
    </MemoryRouter>,
  );
  expect(screen.getByRole('img', { name: /^Item 0,/ })).toBeInTheDocument();
});
