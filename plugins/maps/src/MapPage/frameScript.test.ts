import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** The script of the frame, which is in the backend, with the stand-in for Google's. */
const read = (path: string) =>
  readFileSync(resolve(__dirname, '../../..', path), 'utf8');
const FRAME = read('maps-backend/assets/frame.js');
const GOOGLE = read('maps/e2e-tests/fakeGoogleMaps.js');

const run = (code: string) => {
  const script = document.createElement('script');
  script.textContent = code;
  document.head.append(script);
};
const idle = () => new Promise(done => setTimeout(done, 20));

const sent: any[] = [];
/** As the app does. This window is also its own parent. */
async function show(message: object) {
  window.dispatchEvent(
    new MessageEvent('message', {
      data: { type: 'show', dark: false, markers: [], ...message },
      source: window,
    }),
  );
  await idle();
}
const markers = () =>
  [...document.querySelectorAll<HTMLElement>('#map [role=button]')].map(
    element => element.title,
  );
const choose = async (title: string) => {
  document.querySelector<HTMLElement>(`#map [title='${title}']`)!.click();
  await idle();
};
const zoom = () =>
  Number(document.querySelector<HTMLElement>('#map')!.dataset.zoom);
const at = (latitude: number, longitude: number, count = 1) => ({
  ...{ id: `${latitude},${longitude}`, latitude, longitude, count },
});

beforeAll(async () => {
  document.body.innerHTML = '<div id="map"></div>';
  // There is no layout here.
  for (const name of ['clientWidth', 'clientHeight']) {
    Object.defineProperty(HTMLElement.prototype, name, { value: 600 });
  }
  jest
    .spyOn(window, 'postMessage')
    .mockImplementation((message: any) => sent.push(message));
  run(FRAME);
  run(GOOGLE);
  await idle();
});
beforeEach(async () => {
  // A new map, as for another color scheme.
  await show({ dark: true });
  await show({});
  sent.length = 0;
});

const area = {
  ...{ id: 'city', latitude: 10, longitude: 10, precision: 'city' },
  ...{ label: 'In Denver', count: 1 },
};

it('splits a cluster when it is chosen', async () => {
  await show({ media: [at(10, 10), at(10.5, 10.5, 2), at(-40, -100)] });
  expect(markers()).toEqual(['3 media assets', 'Media asset']);
  await choose('3 media assets');
  expect(markers()).toEqual(['Media asset', '2 media assets']);
  expect(zoom()).toBeGreaterThan(2);
  expect(sent.filter(({ type }) => type === 'selectMedia')).toEqual([]);

  await choose('2 media assets');
  expect(sent.at(-1)).toEqual({ type: 'selectMedia', ids: ['10.5,10.5'] });
});

it('says what is in a cluster that zooming in does not split', async () => {
  await show({ media: [at(10, 10), at(10.00001, 10)] });
  await choose('2 media assets');
  expect(sent.at(-1)).toEqual({
    type: 'selectMedia',
    ids: ['10,10', '10.00001,10'],
  });
  expect(zoom()).toBe(2);
});

it('never has media in a marker with something else', async () => {
  const house = { ...area, id: 'house', precision: 'address', label: 'House' };
  await show({ markers: [area, house], media: [at(10, 10)] });
  expect(markers().sort()).toEqual(['House', 'In Denver', 'Media asset']);
  await choose('In Denver');
  expect(sent.at(-1)).toEqual({ type: 'select', id: 'city' });
});

it('goes to an asset that was chosen in the list, and marks it', async () => {
  const media = [at(10, 10), at(10.5, 10.5), at(-40, -100)];
  await show({ media });
  await show({ media, selectedMedia: ['-40,-100'], zoomTo: 1 });
  expect(zoom()).toBe(15);
  // The others are too far away now to have a marker.
  expect(markers()).toEqual(['Media asset']);
  expect(document.querySelectorAll('#map .selected')).toHaveLength(1);
});

it('shows media on both sides of the date line', async () => {
  const media = [at(0, 179.99), at(0, -179.99)];
  await show({ media });
  await show({ media, selectedMedia: ['0,179.99'], zoomTo: 1 });
  // Both are in view there, and too far apart for one marker.
  expect(markers()).toHaveLength(2);
  await show({ media: [] });
  expect(markers()).toEqual([]);
});

it('has few markers for thousands of assets, and is fast', async () => {
  const media = Array.from({ length: 5000 }, (_, i) =>
    at(30 + (i % 71) * 0.1, -110 + Math.floor(i / 71) * 0.1),
  );
  const start = performance.now();
  await show({ media });
  expect(markers().length).toBeLessThan(50);
  let total = 0;
  markers().forEach(title => {
    total += Number(/^\d+/.exec(title)?.[0] ?? 1);
  });
  expect(total).toBe(5000);
  await show({ media, selectedMedia: [media[2500].id], zoomTo: 1 });
  expect(markers().length).toBeLessThan(400);
  // Much more than it takes, as this also runs on slow machines.
  expect(performance.now() - start).toBeLessThan(3000);
});
