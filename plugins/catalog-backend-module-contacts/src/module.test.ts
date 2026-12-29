import { schedulerServiceFactory } from '@backstage/backend-defaults/scheduler';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { Entity } from '@backstage/catalog-model';
import catalogPlugin from '@backstage/plugin-catalog-backend';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import { catalogModuleContacts } from './module';

const user = (name: string, namespace: string, spec: object = {}): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: { name, namespace },
  spec: { memberOf: [], ...spec },
});

describe('catalogModuleContacts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'catalog-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('adds contacts to a real catalog, and keeps them off other entities', async () => {
    mkdirSync(join(dir, 'contacts'));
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
                file('contacts/all.yaml', [
                  user('jane', 'contacts', {
                    relationships: [
                      { type: 'spouse', target: 'john' },
                      { type: 'friend', target: 'user:default/alex' },
                      { type: 'friend', target: 'nobody' },
                    ],
                  }),
                  user('john', 'contacts'),
                  user('no-namespace', 'default'),
                  user('member', 'contacts', { memberOf: ['family'] }),
                  user('bad-date', 'contacts', {
                    details: { birthday: '1990-02-30' },
                  }),
                ]),
              ],
            },
          },
        }),
        catalogModuleContacts,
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
    while (!(await list())['contacts/john']?.length && Date.now() < deadline) {
      await new Promise(done => setTimeout(done, 100));
    }

    expect(await list()).toEqual({
      'default/alex': [],
      'contacts/john': ['contactSpouse user:contacts/jane'],
      'contacts/jane': [
        'contactFriend user:contacts/nobody',
        'contactFriend user:default/alex',
        'contactSpouse user:contacts/john',
      ],
    });
  }, 30_000);
});
