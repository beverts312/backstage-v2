import { smartHomeExtensionPoint } from './extensionPoint';
import { DeviceError } from './errors';

describe('smart-home-node', () => {
  it('has an extension point of the plugin', () => {
    expect(smartHomeExtensionPoint.id).toBe('smart-home.providers');
  });

  it('gives errors for users the status of the response', () => {
    expect(new DeviceError('It refused')).toMatchObject({
      name: 'DeviceError',
      message: 'It refused',
      status: 502,
    });
    expect(new DeviceError('Wait', { status: 429 }).status).toBe(429);
  });
});
