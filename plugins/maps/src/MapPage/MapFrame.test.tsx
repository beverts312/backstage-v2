import { renderInTestApp } from '@backstage/frontend-test-utils';
import { act, screen } from '@testing-library/react';
import { mapsApiRef } from '../api';
import { MapFrame } from './MapFrame';
import { groupMedia } from './markers';

const asset = (title: string, latitude: number) => ({
  ...{ entityRef: `mediaasset:default/${title}`, title },
  ...{ latitude, longitude: 2 },
});
const media = groupMedia([
  asset('secret-a', 1),
  asset('secret-b', 1),
  asset('secret-c', 5),
]);

it('gives the frame positions of media, and takes only IDs that it gave', async () => {
  const onSelectMedia = jest.fn();
  renderInTestApp(
    <MapFrame
      groups={[]}
      media={media}
      onSelect={jest.fn()}
      onSelectMedia={onSelectMedia}
      onFailed={jest.fn()}
    />,
    { apis: [[mapsApiRef, { getFrameUrl: async () => 'about:blank' } as any]] },
  );
  const frame = (await screen.findByTitle('Map')) as HTMLIFrameElement;
  const post = jest.spyOn(frame.contentWindow!, 'postMessage');
  const send = (data: object, source: Window | null = frame.contentWindow) =>
    act(async () => {
      window.dispatchEvent(new MessageEvent('message', { data, source }));
    });

  await send({ type: 'listening' });
  const [message] = post.mock.calls.at(-1)! as any;
  expect(message.media).toEqual([
    { id: '1.00000,2.00000', latitude: 1, longitude: 2, count: 2 },
    { id: '5.00000,2.00000', latitude: 5, longitude: 2, count: 1 },
  ]);
  expect(JSON.stringify(message)).not.toMatch(/secret|mediaasset/);

  const [{ id }] = media;
  await send({ type: 'selectMedia', ids: [id] }, window);
  await send({ type: 'selectMedia', ids: ['other'] });
  await send({ type: 'selectMedia', ids: id });
  await send({ type: 'selectMedia' });
  expect(onSelectMedia).not.toHaveBeenCalled();
  await send({ type: 'selectMedia', ids: ['other', id] });
  expect(onSelectMedia.mock.calls).toEqual([[[id]]]);
});
