import { FakeSensorProvider } from '@beverts312/backstage-plugin-smart-home-node/testUtils';
import express from 'express';
import request from 'supertest';
import {
  EXAMPLE_SENSORS,
  createSensorsFixturesRouter,
} from './sensorsFixtures';

describe('sensors fixtures', () => {
  const provider = new FakeSensorProvider({ sensors: EXAMPLE_SENSORS });
  const app = request(express().use(createSensorsFixturesRouter(provider)));

  it('sets what a sensor measures', async () => {
    const { body } = await app
      .patch('/porch')
      .send({ temperature: 30, reachable: true })
      .expect(200);
    expect(body.readings.temperature.value).toBe(30);
    expect(
      (await provider.readings.getKnownReadings()).get('porch'),
    ).toMatchObject({
      readings: { temperature: { value: 30 }, light: { value: 400 } },
    });
  });

  it.each([
    ['an unknown sensor', '/nothing', { temperature: 1 }, 404],
    ['an unknown field', '/porch', { ageMs: 1 }, 400],
    ['a wrong type', '/porch', { motion: 1 }, 400],
    ['a number for a door', '/contact', { contact: 1 }, 400],
    ['text for a number', '/porch', { temperature: '1' }, 400],
  ])('refuses %s', async (_, path, values, status) => {
    expect((await app.patch(path).send(values)).status).toBe(status);
  });
});
