import { parseEntityYaml } from '@backstage/plugin-catalog-node';
import {
  DEVICE_CAPABILITIES,
  getDeviceSpec,
} from '@beverts312/backstage-plugin-smart-home-common';
import express from 'express';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import request from 'supertest';
import {
  createExampleProviders,
  createSmartHomeFixturesRouter,
} from './smartHomeFixtures';

describe('smart home fixtures', () => {
  it('has the devices of the examples, with every capability', async () => {
    const target = resolve(__dirname, '../../examples/smart-home.yaml');
    const inCatalog = [
      ...parseEntityYaml(readFileSync(target), { type: 'file', target }),
    ].map(result => {
      const spec = result.type === 'entity' && getDeviceSpec(result.entity);
      if (!spec || !spec.success) {
        throw new Error(`Not a valid device: ${JSON.stringify(result)}`);
      }
      const { provider, deviceId, type, capabilities, measures } = spec.data;
      return { provider, deviceId, type, capabilities, measures };
    });
    const fakes = await Promise.all(
      createExampleProviders().map(async provider =>
        (
          await provider.listDevices()
        ).map(device => ({
          provider: provider.id,
          deviceId: device.deviceId,
          type: device.type,
          capabilities: DEVICE_CAPABILITIES.filter(
            each => device.capabilities[each],
          ),
          measures: device.capabilities.sensor?.measures ?? [],
        })),
      ),
    );
    expect(inCatalog).toEqual(fakes.flat());
    expect(
      new Set(inCatalog.flatMap(({ capabilities }) => capabilities)),
    ).toEqual(new Set(DEVICE_CAPABILITIES));
  });

  it('changes a device, and tells of it', async () => {
    const providers = createExampleProviders();
    const app = request(
      express().use(createSmartHomeFixturesRouter(providers)),
    );
    const listener = jest.fn();
    const stop = providers[0].subscribe(listener);
    const { body } = await app
      .patch('/example/lamp')
      .send({ light: { on: false } })
      .expect(200);
    expect(body.light.on).toBe(false);
    expect(listener.mock.calls).toEqual([
      [{ type: 'state', deviceIds: ['lamp'], capabilities: ['light'] }],
    ]);
    await app.patch('/example/lamp').send({ reachable: false }).expect(200);
    stop();
    // As nobody can reach it.
    await app
      .patch('/example/lamp')
      .send({ light: { on: true } })
      .expect(400);
    await app.patch('/example/strip').send({ on: true }).expect(400);
    await app.patch('/example/nothing').send({ reachable: true }).expect(404);
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
