import { toFolderName, toKey } from './names';

it.each([
  ['Front Door', 'front-door'],
  ['  Entrée / 2 ', 'entree-2'],
  ['../..', 'camera'],
  ['玄関', 'camera'],
])('makes a folder of %p', (name, folder) => {
  expect(toFolderName(name)).toBe(folder);
});

it('has the time in UTC, and nothing of the ID of the event', () => {
  expect(
    toKey({
      folder: 'ring/door',
      eventId: 'ava1.ring.event.X',
      kind: 'ding',
      start: new Date('2026-12-30T23:59:59.999-07:00'),
    }),
  ).toMatch(/^ring\/door\/2026\/12\/31\/065959Z-ding-[0-9a-f]{8}\.mp4$/);
});
