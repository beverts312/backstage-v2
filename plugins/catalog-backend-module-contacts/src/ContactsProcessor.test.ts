import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { CatalogProcessorResult } from '@backstage/plugin-catalog-node';
import { LOCATED_IN_ANNOTATION } from '@beverts312/backstage-plugin-places-common';
import { ContactsProcessor } from './ContactsProcessor';

const processor = new ContactsProcessor();
const REPO = 'https://github.com/example/catalog/blob/main';

const user = (spec: object, namespace?: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: { name: 'Jane', namespace },
  spec: { memberOf: [], ...spec },
});
const check = (entity: Entity, target = `${REPO}/contacts/jane.yaml`) =>
  processor.preProcessEntity(entity, { type: 'url', target });

async function relationsOf(entity: Entity) {
  const results: CatalogProcessorResult[] = [];
  await processor.postProcessEntity(entity, { type: 'url', target: REPO }, r =>
    results.push(r),
  );
  return results.map(r => {
    if (r.type !== 'relation') {
      throw new Error(`Unexpected ${r.type}`);
    }
    const { source, type, target } = r.relation;
    return `${stringifyEntityRef(source)} ${type} ${stringifyEntityRef(
      target,
    )}`;
  });
}

describe('preProcessEntity', () => {
  it('accepts contacts, and leaves other kinds alone', async () => {
    const contact = user({ details: { birthday: '06-14' } }, 'contacts');
    await expect(check(contact)).resolves.toBe(contact);
    const group = { ...user({ details: 1 }), kind: 'Group' };
    await expect(check(group)).resolves.toBe(group);
  });

  it('says everything that is wrong', async () => {
    const contact = user(
      { memberOf: ['family'], details: { birthday: 'x' } },
      'contacts',
    );
    await expect(check(contact)).rejects.toThrow(
      /^Invalid person: spec\.details\.birthday: .*; spec\.memberOf: /,
    );
  });

  it('refuses a user in the folder contacts with another namespace', async () => {
    const error = /metadata\.namespace: Must be contacts/;
    await expect(check(user({}))).rejects.toThrow(error);
    await expect(check(user({}, 'other'))).rejects.toThrow(error);
    await expect(
      check(user({}), `${REPO}/contacts/jane.yaml?ref=main`),
    ).rejects.toThrow(error);
    for (const path of ['users/jane.yaml', 'users/contacts.yaml']) {
      await expect(check(user({}), `${REPO}/${path}`)).resolves.toBeDefined();
    }
  });

  it('refuses to put a contact in a place, whose page would show it', async () => {
    const contact = user({}, 'contacts');
    contact.metadata.annotations = { [LOCATED_IN_ANNOTATION]: 'house' };
    await expect(check(contact)).rejects.toThrow(/Not for contacts/);
  });
});

describe('postProcessEntity', () => {
  it('relates contacts to each other from both sides', async () => {
    const relationships = [
      { type: 'parent', target: 'mary' },
      { type: 'sibling', target: 'sam' },
    ];
    await expect(
      relationsOf(user({ relationships }, 'contacts')),
    ).resolves.toEqual([
      'user:contacts/jane contactParent user:contacts/mary',
      'user:contacts/mary contactChild user:contacts/jane',
      'user:contacts/jane contactSibling user:contacts/sam',
      'user:contacts/sam contactSibling user:contacts/jane',
    ]);
  });

  it('puts no relation on someone who is not a contact', async () => {
    const relationships = [{ type: 'friend', target: 'user:default/alex' }];
    await expect(
      relationsOf(user({ relationships }, 'contacts')),
    ).resolves.toEqual(['user:contacts/jane contactFriend user:default/alex']);
    await expect(relationsOf(user({ relationships }))).resolves.toEqual([]);
  });
});
