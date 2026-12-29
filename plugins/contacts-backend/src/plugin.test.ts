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
import { contactsPlugin } from './plugin';

const JANE = `# Met at a conference.
apiVersion: backstage.io/v1alpha1
kind: User
metadata:
  namespace: contacts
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
metadata: { name: sam, namespace: contacts }
spec: { memberOf: [] }
`;
const URL = '/api/contacts/contacts';
const FIELDS = {
  displayName: 'Kim Sample',
  email: 'kim@example.com',
  details: { birthday: '1999-01-02', phones: [], usernames: [] },
  profiles: [{ title: 'GitHub', url: 'https://github.com/kim' }],
  relationships: [{ type: 'friend', target: 'user:contacts/jane' }],
};

describe('contactsPlugin', () => {
  let github: FakeGithub;
  let server: RunningFakeGithub;
  beforeEach(async () => {
    github = new FakeGithub({
      'contacts/jane.yaml': JANE,
      'contacts/others.yaml': SAM,
      'contacts/broken.yaml': 'secret: "x\n',
      'contacts/old/kim.yaml': SAM.replace('sam', 'kim'),
      'users/alex.yaml': SAM.replace('contacts', 'default'),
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
        contactsPlugin,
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
              locations: ['contacts/*.yaml', 'users/*.yaml'].map(path => ({
                type: 'url',
                target: `https://github.example/me/catalog/blob/main/${path}`,
              })),
            },
            contacts: {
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
                permission.name === 'contacts.contact.write'
                  ? AuthorizeResult.ALLOW
                  : AuthorizeResult.DENY,
            })) as any,
        }).factory,
      ],
    });
    return { app: request(backend.server), audit, refreshed, logger };
  }

  const file = (path: string) => github.filesOn('main')[`contacts/${path}`];
  const headMessage = () =>
    github.commits.get(github.refs.get('heads/main')!)!.message;

  it('is healthy without config or sign-in', async () => {
    const { app } = await start({ config: {} });
    const { body } = await app
      .get('/api/contacts/health')
      .set('Authorization', mockCredentials.none.header());
    expect(body).toEqual({ status: 'ok' });
    expect((await app.get(`${URL}/jane`)).status).toBe(501);
  });

  it('gives a contact as it is in the repo', async () => {
    const { app } = await start();
    const { status, body } = await app.get(`${URL}/jane`);
    expect(status).toBe(200);
    expect(body).toEqual({
      name: 'jane',
      version: expect.any(String),
      url: 'https://github.example/me/catalog/blob/main/contacts/jane.yaml',
      fields: {
        displayName: 'Jane Example',
        details: { birthday: '1990-06-14', phones: [], usernames: [] },
        profiles: [{ title: 'GitHub', url: 'https://github.com/jane' }],
        relationships: [{ type: 'spouse', target: 'user:contacts/john' }],
      },
    });
    expect((await app.get(`${URL}/sam`)).body.url).toMatch(/others\.yaml$/);
    // One is in a folder that the catalog doesn't read, and one isn't a contact.
    for (const name of ['kim', 'alex', '..%2Fusers%2Falex', '%2e%2e']) {
      expect((await app.get(`${URL}/${name}`)).status).toBe(404);
    }
  });

  it('adds a contact, and tells the catalog', async () => {
    const { app, audit, refreshed } = await start();
    const { status, body } = await app
      .post(URL)
      .send({ name: 'kim-sample', fields: FIELDS });
    expect(status).toBe(201);
    expect(body).toEqual({
      entityRef: 'user:contacts/kim-sample',
      commitUrl: expect.stringContaining('/commit/'),
    });
    expect(parse(file('kim-sample.yaml'))).toEqual({
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'User',
      metadata: {
        namespace: 'contacts',
        name: 'kim-sample',
        links: [
          { title: 'GitHub', url: 'https://github.com/kim', type: 'social' },
        ],
      },
      spec: {
        profile: { displayName: 'Kim Sample', email: 'kim@example.com' },
        memberOf: [],
        details: { birthday: '1999-01-02' },
        relationships: FIELDS.relationships,
      },
    });
    expect(refreshed).toEqual([
      expect.stringMatching(/^location:default\/generated-/),
    ]);
    // Who and which, and nothing else.
    expect(headMessage()).toBe(
      'Add contact kim-sample\n\nBy user:default/mock in Backstage.',
    );
    expect(audit).toEqual([
      {
        id: 'contact-create',
        contact: 'user:contacts/kim-sample',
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
      target: 'user:contacts/sam',
      label: 'climbing partner',
    });
    const { status } = await app.put(`${URL}/jane`).send({ version, fields });
    expect(status).toBe(200);
    expect(file('jane.yaml')).toBe(
      JANE.replace('title: GitHub', 'title: Code')
        .replace('her card\n', 'her card\n    location: Springfield\n')
        .replace(
          'target: john\n',
          'target: john\n    - type: other\n      target: user:contacts/sam\n      label: climbing partner\n',
        ),
    );
    expect(headMessage()).toMatch(/^Change contact jane\n/);
    expect(JSON.stringify(audit)).not.toMatch(/Springfield|climbing/);
  });

  it('empties fields, and makes no commit without a change', async () => {
    const { app, refreshed } = await start();
    const { version, fields } = (await app.get(`${URL}/jane`)).body;
    const same = await app.put(`${URL}/jane`).send({ version, fields });
    expect(same.body).toEqual({ entityRef: 'user:contacts/jane' });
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

  it('refuses the second of two changes to the same contact', async () => {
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

  it('keeps changes to different contacts at the same time', async () => {
    const { app } = await start();
    const results = await Promise.all(
      ['a', 'b', 'c'].map(name => app.post(URL).send({ name, fields: FIELDS })),
    );
    expect(results.map(({ status }) => status)).toEqual([201, 201, 201]);
    expect(['a', 'b', 'c'].every(name => file(`${name}.yaml`))).toBe(true);
  });

  it('deletes a contact', async () => {
    const { app } = await start();
    const { version } = (await app.get(`${URL}/jane`)).body;
    const { status } = await app.delete(`${URL}/jane`).query({ version });
    expect(status).toBe(200);
    expect(file('jane.yaml')).toBeUndefined();
    expect(file('others.yaml')).toBe(SAM);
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
      'contacts/jane.yaml': JANE.replace("'1990-06-14'", 'June'),
    });
    await server.close();
    server = await github.listen();
    const { app } = await start();
    const { status, body } = await app.get(`${URL}/jane`);
    expect(status).toBe(409);
    expect(body.error.message).toMatch(/on GitHub first.*birthday/);
    expect(body.error.message).not.toContain('June');
  });

  it('refuses everything to those who may not change contacts', async () => {
    const { app, audit } = await start({ allow: false });
    const responses = [
      await app.get(`${URL}/jane`),
      await app.get(`${URL}/nobody`),
      await app.post(URL).send({ name: 'kim', fields: FIELDS }),
      await app.put(`${URL}/jane`).send({ version: 'x', fields: FIELDS }),
      await app.delete(`${URL}/jane`).query({ version: 'x' }),
    ];
    expect(responses.map(({ status }) => status)).toEqual(Array(5).fill(403));
    expect(audit.map(({ error }) => error.name)).toEqual(
      Array(3).fill('NotAllowedError'),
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
