import { parseWebhook } from './webhook';

const webhook = (type: string, attributes: object = {}, meta: object = {}) =>
  Buffer.from(
    JSON.stringify({
      meta: { request_id: 'request', account_id: 'account', ...meta },
      data: {
        type,
        attributes: {
          source: 'device',
          timestamp: 1770989995231,
          ...attributes,
        },
      },
    }),
  );
const eventOf = (type: string, attributes?: object) =>
  parseWebhook(webhook(type, attributes)).event;
const at = '2026-02-13T13:39:55.231Z';

describe('parseWebhook', () => {
  it.each([
    ['human', 'person'],
    ['vehicle', 'vehicle'],
    ['animal', 'animal'],
    ['package_delivery', 'other'],
    ['motion', 'other'],
    ['constructor', 'other'],
    [undefined, 'other'],
  ])('reads motion of %s', (subType, detection) => {
    expect(eventOf('motion_detected', { sub_type: subType })).toEqual({
      type: 'motion',
      deviceId: 'device',
      at,
      detection,
    });
  });

  it('reads the others', () => {
    expect(eventOf('button_press')).toEqual({
      type: 'ding',
      deviceId: 'device',
      at,
    });
    expect(eventOf('device_online')).toMatchObject({ online: true });
    expect(eventOf('device_offline')).toMatchObject({ online: false });
    expect(eventOf('device_added')).toEqual({ type: 'devices' });
    expect(eventOf('device_removed')).toEqual({ type: 'devices' });
    expect(eventOf('motion_detected', { sub_type: 'glass_break' })).toBe(
      undefined,
    );
    expect(eventOf('subscription_activated')).toBeUndefined();
    expect(parseWebhook(webhook('app_integration_removed'))).toMatchObject({
      requestId: 'request',
      accountId: 'account',
      isUnlink: true,
    });
  });

  it.each([
    ['no JSON', Buffer.from('{')],
    ['null', Buffer.from('null')],
    ['no time', webhook('button_press', { timestamp: 'x' })],
    ['no request ID', webhook('button_press', {}, { request_id: 1 })],
    ['a long ID', webhook('button_press', {}, { request_id: 'x'.repeat(256) })],
  ])('refuses %s', (_, body) => {
    expect(() => parseWebhook(body)).toThrow('This is not a webhook of Ring');
  });
});
