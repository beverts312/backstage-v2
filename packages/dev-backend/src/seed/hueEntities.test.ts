import {
  FAKE_HUE,
  FakeHueBridge,
} from '@beverts312/backstage-plugin-hue-node/testUtils';
import {
  getHueTarget,
  isHueControllable,
} from '@beverts312/backstage-plugin-hue-common';
import { parseEntityYaml } from '@backstage/plugin-catalog-node';
import { readFileSync } from 'fs';
import { resolve } from 'path';

const location = {
  type: 'file',
  target: resolve(__dirname, '../../examples/hue.yaml'),
};

describe('hue seed data', () => {
  it('has an entity for everything on the fake bridge', async () => {
    const bridge = await new FakeHueBridge().listen();
    try {
      const response = await fetch(`${bridge.url}/clip/v2/resource`, {
        headers: { 'hue-application-key': FAKE_HUE.applicationKey },
      });
      const { data } = await response.json();
      const onBridge = data
        .filter((r: any) => ['device', 'room', 'zone'].includes(r.type))
        .map((r: any) => [r.id, r.metadata.name]);

      const entities = [
        ...parseEntityYaml(readFileSync(location.target), location),
      ].map(result => (result as any).entity);
      expect(
        entities.map(e => [getHueTarget(e)?.resourceId, e.metadata.title]),
      ).toEqual(expect.arrayContaining(onBridge));
      expect(entities).toHaveLength(onBridge.length);
      expect(entities.filter(isHueControllable)).toHaveLength(6);
    } finally {
      await bridge.close();
    }
  });
});
