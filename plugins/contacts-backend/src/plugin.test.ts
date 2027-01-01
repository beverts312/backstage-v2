import {
  mockCredentials,
  mockServices,
  startTestBackend,
} from '@backstage/backend-test-utils';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  FakeGithub,
  RunningFakeGithub,
} from '@beverts312/backstage-plugin-catalog-repo-node/testUtils';
import request from 'supertest';
import { parse } from 'yaml';
import { peoplePlugin } from './plugin';

const JANE = `# Met at a conference.
apiVersion: backstage.io/v1alpha1
kind: User
metadata:
  namespace: people
  name: jane
  labels: { from: conference }
  links:
    - title: Blog
      url: https://jane.example
    - title: GitHub
      url: https://github.com/jane
      type: social
      icon: github
spec:
  profile:
    displayName: Jane Example
  memberOf: []
  details:
    birthday: '1990-06-14' # from her card
  relationships:
    - type: spouse
      target: john
`;
const SAM = `kind: User
apiVersion: backstage.io/v1alpha1
metadata: { name: sam, namespace: people }
spec: { memberOf: [] }
`;
const URL = '/api/people/people';
const FIELDS = {
  displayName: 'Kim Sample',
  email: 'kim@example.com',
  details: { birthday: '1999-01-02', phones: [], usernames: [] },
  profiles: [{ title: 'GitHub', url: 'https://github.com/kim' }],
  companies: [{ company: 'company:default/example', start: '2020' }],
  relationships: [{ type: 'friend', target: 'user:people/jane' }],
};

describe('peoplePlugin', () => {
  let github: FakeGithub;
  let server: RunningFakeGithub;
  beforeEach(async () => {
    github = new FakeGithub({
      'people/jane.yaml': JANE,
      'people/others.yaml': SAM,
      'people/broken.yaml': 'secret: "x\n',
      'people/old/kim.yaml': SAM.replace('sam', 'kim'),
      'users/alex.yaml': SAM.replace('people', 'default'),
    });
    server = await github.listen();
  });
  afterEach(() => server.close());

  async function start(options: { allow?: boolean; config?: object } = {}) {
    const audit: any[] = [];
    const refreshed: string[] = [];
    const logger = mockServices.logger.mock();
    logger.child.mockReturnValue(logger);
    const backend = await startTestBackend({
      features: [
        peoplePlugin,
        logger.factory,
        mockServices.rootConfig.factory({
          data: options.config ?? {
            integrations: {
              github: [
                {
                  host: 'github.example',
                  apiBaseUrl: server.url,
                  token: 'fake-token',
                },
              ],
            },
            catalog: {
              locations: ['people/*.yaml', 'users/*.yaml'].map(path => ({
                type: 'url',
                target: `https://github.example/me/catalog/blob/main/${path}`,
              })),
            },
            people: {
              catalogRepo: { url: 'https://github.example/me/catalog' },
            },
          },
        }),
        catalogServiceMock.mock({
          refreshEntity: async (ref: any) => {
            refreshed.push(ref);
          },
        }).factory,
        mockServices.auditor.mock({
          createEvent: async (event: any) => ({
            success: async (more: any) => {
              audit.push({ id: event.eventId, ...event.meta, ...more?.meta });
            },
            fail: async ({ error }: any) => {
              audit.push({ id: event.eventId, ...event.meta, error });
            },
          }),
        }).factory,
        mockServices.permissions.mock({
          authorize: async (requests: any[]) =>
            requests.map(({ permission }) => ({
              result:
                options.allow !== false &&
                permission.name === 'people.person.write'
                  ? AuthorizeResult.ALLOW
                  : AuthorizeResult.DENY,
            })) as any,
        }).factory,
      ],
    });
    return { app: request(backend.server), audit, refreshed, logger };
  }

  const file = (path: string) => github.filesOn('main')[`people/${path}`];
  const headMessage = () =>
    github.commits.get(github.refs.get('heads/main')!)!.message;

  it('is healthy without config or sign-in', async () => {
    const { app } = await start({ config: {} });
    const { body } = await app
      .get('/api/people/health')
      .set('Authorization', mockCredentials.none.header());
    expect(body).toEqual({ status: 'ok' });
    expect((await app.get(`${URL}/jane`)).status).toBe(501);
  });

  it('gives a person as it is in the repo', async () => {
    const { app } = await start();
    const { status, body } = await app.get(`${URL}/jane`);
    expect(status).toBe(200);
    expect(body).toEqual({
      name: 'jane',
      version: expect.any(String),
      url: 'https://github.example/me/catalog/blob/main/people/jane.yaml',
      fields: {
        displayName: 'Jane Example',
        details: { birthday: '1990-06-14', phones: [], usernames: [] },
        profiles: [{ title: 'GitHub', url: 'https://github.com/jane' }],
        companies: [],
        relationships: [{ type: 'spouse', target: 'user:people/john' }],
      },
    });
    expect((await app.get(`${URL}/sam`)).body.url).toMatch(/others\.yaml$/);
    // One is in a folder that the catalog doesn't read, and one isn't a person.
    for (const name of ['kim', 'alex', '..%2Fusers%2Falex', '%2e%2e']) {
      expect((await app.get(`${URL}/${name}`)).status).toBe(404);
    }
  });

  it('adds a person, and tells the catalog', async () => {
    const { app, audit, refreshed } = await start();
    const { status, body } = await app
      .post(URL)
      .send({ name: 'kim-sample', fields: FIELDS });
    expect(status).toBe(201);
    expect(body).toEqual({
      entityRef: 'user:people/kim-sample',
      isChanged: true,
      commitUrl: expect.stringContaining('/commit/'),
    });
    expect(parse(file('kim-sample.yaml'))).toEqual({
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'User',
      metadata: {
        namespace: 'people',
        name: 'kim-sample',
        links: [
          { title: 'GitHub', url: 'https://github.com/kim', type: 'social' },
        ],
      },
      spec: {
        profile: { displayName: 'Kim Sample', email: 'kim@example.com' },
        memberOf: [],
        details: { birthday: '1999-01-02' },
        companies: FIELDS.companies,
        relationships: FIELDS.relationships,
      },
    });
    expect(refreshed).toEqual([
      expect.stringMatching(/^location:default\/generated-/),
    ]);
    // Who and which, and nothing else.
    expect(headMessage()).toBe(
      'Add person kim-sample\n\nBy user:default/mock in Backstage.',
    );
    expect(audit).toEqual([
      {
        id: 'person-create',
        person: 'user:people/kim-sample',
        commitUrl: body.commitUrl,
      },
    ]);
  });

  it('refuses names that are taken, or not in the folder', async () => {
    const { app } = await start();
    const add = async (name: string) =>
      (await app.post(URL).send({ name, fields: FIELDS })).status;
    // `sam` is in another file, and `others` and `broken` are only files.
    for (const name of ['sam', 'others', 'broken']) {
      expect(await add(name)).toBe(409);
    }
    for (const name of ['../users/eve', 'a/b', '..', 'Eve', '']) {
      expect(await add(name)).toBe(400);
    }
    expect(github.commits.size).toBe(1);
  });

  it('changes only what is different', async () => {
    const { app, audit } = await start();
    const { version, fields } = (await app.get(`${URL}/jane`)).body;
    fields.details.location = 'Springfield';
    fields.profiles[0].title = 'Code';
    fields.relationships.push({
      type: 'other',
      target: 'user:people/sam',
      label: 'climbing partner',
    });
    const { status } = await app.put(`${URL}/jane`).send({ version, fields });
    expect(status).toBe(200);
    expect(file('jane.yaml')).toBe(
      JANE.replace('title: GitHub', 'title: Code')
        .replace('her card\n', 'her card\n    location: Springfield\n')
        .replace(
          'target: john\n',
          'target: john\n    - type: other\n      target: user:people/sam\n      label: climbing partner\n',
        ),
    );
    expect(headMessage()).toMatch(/^Change person jane\n/);
    expect(JSON.stringify(audit)).not.toMatch(/Springfield|climbing/);
  });

  it('changes the dates of a relationship, and nothing else of it', async () => {
    const { app } = await start();
    const { version, fields } = (await app.get(`${URL}/jane`)).body;
    fields.relationships[0].start = '2015';
    const { status } = await app.put(`${URL}/jane`).send({ version, fields });
    expect(status).toBe(200);
    expect(file('jane.yaml')).toBe(
      JANE.replace('target: john\n', 'target: john\n      start: "2015"\n'),
    );
  });

  describe('the other side of relationships', () => {
    const relationshipsOf = async (app: any, name: string) =>
      (await app.get(`${URL}/${name}`)).body.fields.relationships;
    const setRelationships = async (
      app: any,
      name: string,
      relationships: object[],
    ) => {
      const { version, fields } = (await app.get(`${URL}/${name}`)).body;
      const { status } = await app
        .put(`${URL}/${name}`)
        .send({ version, fields: { ...fields, relationships } });
      expect(status).toBe(200);
    };
    const [jane, sam] = ['user:people/jane', 'user:people/sam'];

    it.each([
      ['child', 'parent'],
      ['parent', 'child'],
      ['spouse', 'spouse'],
      ['sibling', 'sibling'],
      ['cousin', 'cousin'],
      ['friend', 'friend'],
      ['colleague', 'colleague'],
    ])('of a %s is a %s', async (type, inverse) => {
      const { app } = await start();
      await setRelationships(app, 'jane', [
        { type, target: sam, start: '2015' },
      ]);
      expect(await relationshipsOf(app, 'sam')).toEqual([
        { type: inverse, target: jane, start: '2015' },
      ]);
      // In the same commit.
      expect(github.commits.size).toBe(2);
    });

    it('is there for a new person, and keeps what was there', async () => {
      const { app } = await start();
      const { status } = await app
        .post(URL)
        .send({ name: 'kim', fields: FIELDS });
      expect(status).toBe(201);
      expect(file('jane.yaml')).toBe(
        JANE.replace(
          'target: john\n',
          'target: john\n    - type: friend\n      target: user:people/kim\n',
        ),
      );
    });

    it('changes, and goes away, with the relationship', async () => {
      const { app } = await start();
      const spouse = { type: 'spouse', target: sam };
      await setRelationships(app, 'jane', [spouse]);
      await setRelationships(app, 'sam', [
        { type: 'spouse', target: jane, start: '2015', end: '2019' },
      ]);
      expect(await relationshipsOf(app, 'jane')).toEqual([
        { ...spouse, start: '2015', end: '2019' },
      ]);
      await setRelationships(app, 'jane', [{ type: 'friend', target: sam }]);
      expect(await relationshipsOf(app, 'sam')).toEqual([
        { type: 'friend', target: jane },
      ]);
      await setRelationships(app, 'sam', []);
      expect(await relationshipsOf(app, 'jane')).toEqual([]);
    });

    it('has the details of colleagues too', async () => {
      const { app } = await start();
      const [acme, labs] = ['company:default/acme', 'company:default/labs'];
      const details = [
        { company: acme, type: 'coworker', start: '2015', end: '2018-06' },
        { company: labs, type: 'sales' },
      ];
      const colleague = { type: 'colleague', target: sam };
      await setRelationships(app, 'jane', [{ ...colleague, details }]);
      const ofSam = { type: 'colleague', target: jane };
      expect(await relationshipsOf(app, 'sam')).toEqual([
        { ...ofSam, details },
      ]);
      await setRelationships(app, 'sam', [{ ...ofSam, details: [details[1]] }]);
      expect(await relationshipsOf(app, 'jane')).toEqual([
        { ...colleague, details: [details[1]] },
      ]);
      await setRelationships(app, 'jane', [colleague]);
      expect(await relationshipsOf(app, 'sam')).toEqual([ofSam]);
    });

    it('has how friends met too, until whom they met through is deleted', async () => {
      const { app } = await start();
      const kim = 'user:people/kim';
      await app.post(URL).send({
        name: 'kim',
        fields: { ...FIELDS, relationships: [] },
      });
      const met = { type: 'friend', met: 'friend', metThrough: kim };
      await setRelationships(app, 'jane', [{ ...met, target: sam }]);
      expect(await relationshipsOf(app, 'sam')).toEqual([
        { ...met, target: jane },
      ]);

      const { version } = (await app.get(`${URL}/kim`)).body;
      await app.delete(`${URL}/kim`).query({ version });
      expect(await relationshipsOf(app, 'jane')).toEqual([
        { type: 'friend', met: 'friend', target: sam },
      ]);
      expect(await relationshipsOf(app, 'sam')).toEqual([
        { type: 'friend', met: 'friend', target: jane },
      ]);
    });

    it('has what a service provider does for both', async () => {
      const { app } = await start();
      const service = 'Tattoo artist';
      const provider = { type: 'service-provider', target: sam, service };
      await setRelationships(app, 'jane', [provider]);
      expect(await relationshipsOf(app, 'sam')).toEqual([
        { type: 'client', target: jane, service },
      ]);
      await setRelationships(app, 'jane', [{ ...provider, service: 'Barber' }]);
      expect(await relationshipsOf(app, 'sam')).toEqual([
        { type: 'client', target: jane, service: 'Barber' },
      ]);
    });

    it('goes away with the person', async () => {
      const { app } = await start();
      await setRelationships(app, 'jane', [{ type: 'child', target: sam }]);
      const { version } = (await app.get(`${URL}/jane`)).body;
      await app.delete(`${URL}/jane`).query({ version });
      expect(file('jane.yaml')).toBeUndefined();
      expect(await relationshipsOf(app, 'sam')).toEqual([]);
    });

    it('is not written for others, or those who can sign in', async () => {
      const { app } = await start();
      await setRelationships(app, 'jane', [
        { type: 'other', target: sam, label: 'landlord' },
        { type: 'friend', target: 'user:default/sam' },
        { type: 'friend', target: 'user:people/nobody' },
      ]);
      expect(file('others.yaml')).toBe(SAM);
      expect(github.filesOn('main')['users/alex.yaml']).toBe(
        SAM.replace('people', 'default'),
      );
    });

    it('is added for several people at once', async () => {
      const { app, audit } = await start();
      await app.post(URL).send({
        name: 'kim',
        fields: { ...FIELDS, relationships: [] },
      });
      const before = github.commits.size;
      const add = (body: object) =>
        app.post('/api/people/relationships').send(body);
      const body = { people: ['sam', 'kim'], type: 'parent', target: jane };
      const added = await add(body);
      expect(added.status).toBe(200);
      expect(added.body).toEqual({
        isChanged: true,
        commitUrl: expect.stringContaining('/commit/'),
      });
      expect(github.commits.size).toBe(before + 1);
      expect(headMessage()).toMatch(/^Add relationships to 2 people\n/);
      expect(audit.at(-1)).toEqual({
        id: 'person-add-relationships',
        people: [sam, 'user:people/kim'],
        commitUrl: added.body.commitUrl,
      });
      for (const name of ['sam', 'kim']) {
        expect(await relationshipsOf(app, name)).toEqual([
          { type: 'parent', target: jane },
        ]);
      }
      expect(await relationshipsOf(app, 'jane')).toEqual([
        { type: 'spouse', target: 'user:people/john' },
        { type: 'child', target: sam },
        { type: 'child', target: 'user:people/kim' },
      ]);

      expect((await add(body)).body).toEqual({ isChanged: false });
      // With someone who can sign in, it is only in the files of the people.
      const alex = 'user:default/sam';
      await add({ people: ['jane'], type: 'friend', target: alex });
      expect((await relationshipsOf(app, 'jane')).at(-1).target).toBe(alex);
      expect(github.filesOn('main')['users/alex.yaml']).toBe(
        SAM.replace('people', 'default'),
      );
    });

    it('is added with a service, except for those who have it already', async () => {
      const { app } = await start();
      await app.post(URL).send({
        name: 'kim',
        fields: { ...FIELDS, relationships: [] },
      });
      const add = async (service: string, type = 'client') =>
        (
          await app
            .post('/api/people/relationships')
            .send({ people: ['sam', 'kim'], type, target: jane, service })
        ).status;
      await setRelationships(app, 'sam', [
        { type: 'client', target: jane, service: 'Barber' },
      ]);
      expect(await add('Plumber')).toBe(200);
      const ofSam = { type: 'client', target: jane, service: 'Barber' };
      expect(await relationshipsOf(app, 'sam')).toEqual([ofSam]);
      expect(await relationshipsOf(app, 'kim')).toEqual([
        { ...ofSam, service: 'Plumber' },
      ]);
      expect((await relationshipsOf(app, 'jane')).slice(1)).toEqual([
        { type: 'service-provider', target: sam, service: 'Barber' },
        {
          type: 'service-provider',
          target: 'user:people/kim',
          service: 'Plumber',
        },
      ]);
      expect(await add('Plumber', 'friend')).toBe(400);
    });

    it('is added for all of several people, or none', async () => {
      const { app } = await start();
      const add = async (changes: object) =>
        (
          await app.post('/api/people/relationships').send({
            people: ['sam', 'jane'],
            type: 'friend',
            target: 'user:default/alice',
            ...changes,
          })
        ).status;
      expect(await add({ people: ['sam', 'nobody'] })).toBe(404);
      expect(await add({ target: 'user:people/nobody' })).toBe(404);
      expect(await add({ target: jane })).toBe(400);
      expect(await add({ target: 'group:default/all' })).toBe(400);
      expect(await add({ type: 'other' })).toBe(400);
      expect(await add({ people: [] })).toBe(400);
      expect(github.commits.size).toBe(1);
    });

    it('works for two in the same file', async () => {
      github = new FakeGithub({
        'people/all.yaml': [JANE, SAM].join('---\n'),
      });
      await server.close();
      server = await github.listen();
      const { app } = await start();
      await setRelationships(app, 'sam', [{ type: 'parent', target: jane }]);
      expect(await relationshipsOf(app, 'jane')).toEqual([
        { type: 'spouse', target: 'user:people/john' },
        { type: 'child', target: sam },
      ]);
      const { version } = (await app.get(`${URL}/sam`)).body;
      await app.delete(`${URL}/sam`).query({ version });
      expect(file('all.yaml')).toBe(JANE);
    });
  });

  it('changes companies, and keeps how the others are written', async () => {
    const companies = `  companies:
    - company: acme # her first
      end: '2018'
`;
    github = new FakeGithub({
      'people/jane.yaml': JANE.replace(
        '  relationships:\n',
        `${companies}  relationships:\n`,
      ),
    });
    await server.close();
    server = await github.listen();
    const { app } = await start();
    const { version, fields } = (await app.get(`${URL}/jane`)).body;
    expect(fields.companies).toEqual([
      { company: 'company:default/acme', end: '2018' },
    ]);
    fields.companies.push({ company: 'company:default/labs', start: '2019' });
    const { status } = await app.put(`${URL}/jane`).send({ version, fields });
    expect(status).toBe(200);
    expect(file('jane.yaml')).toContain(companies);
    expect(parse(file('jane.yaml')).spec.companies).toEqual([
      { company: 'acme', end: '2018' },
      { company: 'company:default/labs', start: '2019' },
    ]);
  });

  it('empties fields, and makes no commit without a change', async () => {
    const { app, refreshed } = await start();
    const { version, fields } = (await app.get(`${URL}/jane`)).body;
    const same = await app.put(`${URL}/jane`).send({ version, fields });
    expect(same.body).toEqual({
      entityRef: 'user:people/jane',
      isChanged: false,
    });
    expect(refreshed).toEqual([]);

    delete fields.details.birthday;
    fields.profiles = [];
    fields.relationships = [];
    await app.put(`${URL}/jane`).send({ version, fields });
    const { metadata, spec } = parse(file('jane.yaml'));
    expect(metadata.links).toEqual([
      { title: 'Blog', url: 'https://jane.example' },
    ]);
    expect(metadata.labels).toEqual({ from: 'conference' });
    expect(spec).toEqual({
      profile: { displayName: 'Jane Example' },
      memberOf: [],
    });
  });

  it('refuses the second of two changes to the same person', async () => {
    const { app } = await start();
    const { version, fields } = (await app.get(`${URL}/jane`)).body;
    const change = (location: string) =>
      app.put(`${URL}/jane`).send({
        version,
        fields: { ...fields, details: { ...fields.details, location } },
      });
    const results = await Promise.all([change('A'), change('B')]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    const removed = await app.delete(`${URL}/jane`).query({ version });
    expect(removed.status).toBe(409);
    expect(file('jane.yaml')).toBeDefined();
  });

  it('keeps changes to different people at the same time', async () => {
    const { app } = await start();
    const results = await Promise.all(
      ['a', 'b', 'c'].map(name => app.post(URL).send({ name, fields: FIELDS })),
    );
    expect(results.map(({ status }) => status)).toEqual([201, 201, 201]);
    expect(['a', 'b', 'c'].every(name => file(`${name}.yaml`))).toBe(true);
  });

  it('deletes a person', async () => {
    const { app } = await start();
    const { version } = (await app.get(`${URL}/jane`)).body;
    const { status } = await app.delete(`${URL}/jane`).query({ version });
    expect(status).toBe(200);
    expect(file('jane.yaml')).toBeUndefined();
    expect(file('others.yaml')).toBe(SAM);
  });

  describe('merging', () => {
    const KIM = `kind: User
apiVersion: backstage.io/v1alpha1
metadata:
  name: kim
  namespace: people
  labels: { from: work, team: blue }
  links:
    - url: https://kim.example
spec:
  memberOf: []
  relationships:
    - type: friend # since school
      target: janie
    - type: friend
      target: jane
    - type: parent
      target: user:people/JANIE
`;
    const JANIE = SAM.replace('sam', 'janie').replace(
      'namespace: people',
      'namespace: people, labels: { from: gym, size: s }, links: [{ url: "https://janie.example" }]',
    );
    beforeEach(async () => {
      github = new FakeGithub({
        'people/jane.yaml': JANE,
        // Three in one file, of whom one goes away.
        'people/others.yaml': [KIM, JANIE, SAM].join('---\n'),
        'people/broken.yaml': 'secret: "x\n',
      });
      await server.close();
      server = await github.listen();
    });

    const mergeBody = async (app: any) => {
      const jane = (await app.get(`${URL}/jane`)).body;
      const janie = (await app.get(`${URL}/janie`)).body;
      return {
        version: jane.version,
        other: 'janie',
        otherVersion: janie.version,
        fields: { ...jane.fields, email: 'jane@example.com' },
      };
    };

    it('changes everyone in one commit', async () => {
      const { app, audit } = await start();
      const before = github.commits.size;
      const { status, body } = await app
        .post(`${URL}/jane/merge`)
        .send(await mergeBody(app));
      expect(status).toBe(200);
      expect(body.entityRef).toBe('user:people/jane');
      expect(github.commits.size).toBe(before + 1);
      expect(headMessage()).toMatch(/^Merge person janie into jane\n/);
      expect(audit).toEqual([
        {
          id: 'person-merge',
          person: 'user:people/jane',
          mergedPerson: 'user:people/janie',
          commitUrl: body.commitUrl,
        },
      ]);

      const jane = parse(file('jane.yaml'));
      expect(file('jane.yaml')).toContain('# Met at a conference.');
      expect(jane.spec.profile.email).toBe('jane@example.com');
      expect(jane.metadata.labels).toEqual({ from: 'conference', size: 's' });
      expect(jane.metadata.links.map(({ url }: any) => url)).toEqual([
        'https://jane.example',
        'https://github.com/jane',
        'https://janie.example',
      ]);

      const [kim, sam, ...rest] = file('others.yaml').split('---\n');
      expect(rest).toEqual([]);
      expect(parse(sam)).toEqual(parse(SAM));
      expect(kim).toContain('# since school');
      expect(parse(kim).spec.relationships).toEqual([
        { type: 'friend', target: 'user:people/jane' },
        { type: 'parent', target: 'user:people/jane' },
      ]);
    });

    it('changes through whom friends met', async () => {
      github = new FakeGithub({
        'people/jane.yaml': JANE,
        'people/janie.yaml': JANIE,
        'people/sam.yaml': SAM.replace(
          'memberOf: []',
          `memberOf: [], relationships: [
            { type: friend, target: tim, met: friend, metThrough: janie },
            { type: friend, target: jane, met: friend, metThrough: janie }]`,
        ),
      });
      await server.close();
      server = await github.listen();
      const { app } = await start();
      const { status } = await app
        .post(`${URL}/jane/merge`)
        .send(await mergeBody(app));
      expect(status).toBe(200);
      expect(parse(file('sam.yaml')).spec.relationships).toEqual([
        {
          type: 'friend',
          target: 'tim',
          met: 'friend',
          metThrough: 'user:people/jane',
        },
        // Not through herself.
        { type: 'friend', target: 'jane', met: 'friend' },
      ]);
    });

    it('deletes the file of someone who was alone in it', async () => {
      const { app } = await start();
      const { body: sam } = await app.get(`${URL}/sam`);
      const { body: jane } = await app.get(`${URL}/jane`);
      const { status } = await app.post(`${URL}/sam/merge`).send({
        version: sam.version,
        other: 'jane',
        otherVersion: jane.version,
        fields: jane.fields,
      });
      expect(status).toBe(200);
      expect(file('jane.yaml')).toBeUndefined();
      expect((await app.get(`${URL}/sam`)).body.fields).toEqual(jane.fields);
    });

    it('changes nothing if either is not as it was, or they are one', async () => {
      const { app } = await start();
      const body = await mergeBody(app);
      const merge = async (changes: object) =>
        (await app.post(`${URL}/jane/merge`).send({ ...body, ...changes }))
          .status;
      expect(await merge({ version: 'x' })).toBe(409);
      expect(await merge({ otherVersion: 'x' })).toBe(409);
      expect(await merge({ other: 'nobody' })).toBe(404);
      expect(await merge({ other: 'Jane' })).toBe(400);
      expect(
        await merge({
          fields: {
            ...body.fields,
            relationships: [{ type: 'friend', target: 'janie' }],
          },
        }),
      ).toBe(400);
      expect(github.commits.size).toBe(1);
    });
  });

  it('checks what is in it, without repeating it', async () => {
    const { app, audit } = await start();
    const { status, body } = await app.post(URL).send({
      name: 'kim',
      fields: {
        ...FIELDS,
        details: { birthday: '1990-02-30', phones: [], usernames: [] },
      },
    });
    expect(status).toBe(400);
    expect(body.error.message).toMatch(/^details\.birthday: Must be a date/);
    expect(String(audit[0].error)).not.toContain('1990-02-30');
  });

  it('leaves a file with a mistake to be changed by hand', async () => {
    github = new FakeGithub({
      'people/jane.yaml': JANE.replace("'1990-06-14'", 'June'),
    });
    await server.close();
    server = await github.listen();
    const { app } = await start();
    const { status, body } = await app.get(`${URL}/jane`);
    expect(status).toBe(409);
    expect(body.error.message).toMatch(/by hand first.*birthday/);
    expect(body.error.message).not.toContain('June');
  });

  it('refuses everything to those who may not change people', async () => {
    const { app, audit } = await start({ allow: false });
    const responses = [
      await app.get(`${URL}/jane`),
      await app.get(`${URL}/nobody`),
      await app.post(URL).send({ name: 'kim', fields: FIELDS }),
      await app.put(`${URL}/jane`).send({ version: 'x', fields: FIELDS }),
      await app.delete(`${URL}/jane`).query({ version: 'x' }),
      await app.post(`${URL}/jane/merge`).send({
        version: 'x',
        other: 'sam',
        otherVersion: 'x',
        fields: FIELDS,
      }),
      await app.post('/api/people/relationships').send({
        people: ['sam'],
        type: 'friend',
        target: 'user:people/jane',
      }),
    ];
    expect(responses.map(({ status }) => status)).toEqual(Array(7).fill(403));
    expect(audit.map(({ error }) => error.name)).toEqual(
      Array(5).fill('NotAllowedError'),
    );
    expect(github.calls).toEqual([]);
  });

  it('says so if GitHub fails, or takes no direct commits', async () => {
    const { app } = await start();
    github.protectedBranches.add('main');
    const add = () => app.post(URL).send({ name: 'kim', fields: FIELDS });
    const refused = await add();
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toContain('direct commits');
    await server.close();
    const failed = await add();
    expect(failed.status).toBe(503);
    expect(failed.body.error.message).not.toContain('127.0.0.1');
  });
});
