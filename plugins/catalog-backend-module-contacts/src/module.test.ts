import { schedulerServiceFactory } from '@backstage/backend-defaults/scheduler';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import catalogPlugin from '@backstage/plugin-catalog-backend';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import { catalogModulePeople } from './module';

const user = (name: string, namespace: string, spec: object = {}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: { name, namespace },
  spec: { memberOf: [], ...spec },
});

describe('catalogModulePeople', () => {
  const dir = mkdtempSync(join(tmpdir(), 'catalog-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('adds people to a real catalog, and keeps them off other entities', async () => {
    mkdirSync(join(dir, 'people'));
    const file = (path: string, entities: Entity[]) => {
      const target = join(dir, path);
      // JSON is YAML too.
      writeFileSync(
        target,
        entities.map(e => JSON.stringify(e)).join('\n---\n'),
      );
      return { type: 'file', target };
    };
    const { server } = await startTestBackend({
      features: [
        catalogPlugin,
        schedulerServiceFactory,
        mockServices.rootConfig.factory({
          data: {
            catalog: {
              rules: [{ allow: ['User'] }],
              locations: [
                file('users.yaml', [
                  user('alex', 'default', { details: { birthday: '06-14' } }),
                ]),
                file('people/all.yaml', [
                  user('jane', 'people', {
                    relationships: [
                      { type: 'spouse', target: 'john' },
                      { type: 'friend', target: 'user:default/alex' },
                      { type: 'friend', target: 'nobody' },
                    ],
                  }),
                  user('john', 'people'),
                  user('no-namespace', 'default'),
                  user('member', 'people', { memberOf: ['family'] }),
                  user('bad-date', 'people', {
                    details: { birthday: '1990-02-30' },
                  }),
                ]),
              ],
            },
          },
        }),
        catalogModulePeople,
      ],
    });
    const list = async () => {
      const { body } = await request(server).get(
        '/api/catalog/entities?filter=kind=user',
      );
      return Object.fromEntries(
        body.map((e: Entity) => [
          `${e.metadata.namespace}/${e.metadata.name}`,
          (e.relations ?? []).map(r => `${r.type} ${r.targetRef}`).sort(),
        ]),
      );
    };
    const deadline = Date.now() + 20_000;
    while (!(await list())['people/john']?.length && Date.now() < deadline) {
      await new Promise(done => setTimeout(done, 100));
    }

    expect(await list()).toEqual({
      'default/alex': [],
      'people/john': ['personSpouse user:people/jane'],
      'people/jane': [
        'personFriend user:default/alex',
        'personFriend user:people/nobody',
        'personSpouse user:people/john',
      ],
    });
  }, 30_000);
});
