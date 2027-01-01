import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { CatalogProcessorResult } from '@backstage/plugin-catalog-node';
import { LOCATED_IN_ANNOTATION } from '@beverts312/backstage-plugin-places-common';
import { PeopleProcessor } from './PeopleProcessor';

const processor = new PeopleProcessor();
const REPO = 'https://github.com/example/catalog/blob/main';

const user = (spec: object, namespace?: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'User',
  metadata: { name: 'Jane', namespace },
  spec: { memberOf: [], ...spec },
});
const check = (entity: Entity, target = `${REPO}/people/jane.yaml`) =>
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
  it('accepts people, and leaves other kinds alone', async () => {
    const person = user({ details: { birthday: '06-14' } }, 'people');
    await expect(check(person)).resolves.toBe(person);
    const group = { ...user({ details: 1 }), kind: 'Group' };
    await expect(check(group)).resolves.toBe(group);
  });

  it('says everything that is wrong', async () => {
    const person = user(
      { memberOf: ['family'], details: { birthday: 'x' } },
      'people',
    );
    await expect(check(person)).rejects.toThrow(
      /^Invalid person: spec\.details\.birthday: .*; spec\.memberOf: /,
    );
  });

  it('refuses a user in the folder people with another namespace', async () => {
    const error = /metadata\.namespace: Must be people/;
    await expect(check(user({}))).rejects.toThrow(error);
    await expect(check(user({}, 'other'))).rejects.toThrow(error);
    await expect(
      check(user({}), `${REPO}/people/jane.yaml?ref=main`),
    ).rejects.toThrow(error);
    for (const path of ['users/jane.yaml', 'users/people.yaml']) {
      await expect(check(user({}), `${REPO}/${path}`)).resolves.toBeDefined();
    }
  });

  it('refuses to put a person in a place, whose page would show it', async () => {
    const person = user({}, 'people');
    person.metadata.annotations = { [LOCATED_IN_ANNOTATION]: 'house' };
    await expect(check(person)).rejects.toThrow(/Not for people/);
  });
});

describe('postProcessEntity', () => {
  it('relates people to each other from both sides', async () => {
    const relationships = [
      { type: 'parent', target: 'mary' },
      { type: 'sibling', target: 'sam' },
    ];
    await expect(
      relationsOf(user({ relationships }, 'people')),
    ).resolves.toEqual([
      'user:people/jane personParent user:people/mary',
      'user:people/mary personChild user:people/jane',
      'user:people/jane personSibling user:people/sam',
      'user:people/sam personSibling user:people/jane',
    ]);
  });

  it('relates users to their companies, and not back', async () => {
    const companies = [
      { company: 'example', start: '2010', end: '2012' },
      { company: 'example', start: '2015' },
      { company: 'company:people/secret' },
    ];
    await expect(relationsOf(user({ companies }, 'people'))).resolves.toEqual([
      'user:people/jane personCompany company:default/example',
      'user:people/jane personCompany company:people/secret',
    ]);
    await expect(
      relationsOf(user({ companies: [{ company: 'example' }] })),
    ).resolves.toEqual([
      'user:default/jane personCompany company:default/example',
    ]);
  });

  it('puts no relation on someone who is not a person', async () => {
    const relationships = [{ type: 'friend', target: 'user:default/alex' }];
    await expect(
      relationsOf(user({ relationships }, 'people')),
    ).resolves.toEqual(['user:people/jane personFriend user:default/alex']);
    await expect(relationsOf(user({ relationships }))).resolves.toEqual([]);
  });
});
