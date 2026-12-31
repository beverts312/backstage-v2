import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import { createServiceFactory } from '@backstage/backend-plugin-api';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  FakeGithub,
  RunningFakeGithub,
} from '@beverts312/backstage-plugin-catalog-repo-node/testUtils';
import { temporalClientServiceRef } from '@beverts312/backstage-plugin-temporal-node';
import request from 'supertest';
import { parse } from 'yaml';
import { contactsPlugin } from './plugin';

const contact = (name: string) => `# By hand.
apiVersion: backstage.io/v1alpha1
kind: User
metadata:
  namespace: contacts
  name: ${name}
  links:
    - title: Code
      url: https://github.com/janeexample
      type: social
spec:
  memberOf: []
  details:
    usernames: [janeexample]
`;
const GITHUB = 'https://www.github.com/JaneExample';
const GITLAB = 'https://gitlab.com/jane.other';
const RESULTS = [
  ['JaneExample', 'GitHub', 'found', GITHUB, null],
  ['jane.other', 'GitLab', 'found', GITLAB, null],
  ['jane.other', 'Vimeo', 'not-found', null, null],
  ['jane.other', 'YouTube', 'unknown', null, 'blocked'],
  ['jane.other', 'Plain', 'found', 'http://plain.example/jane', null],
].map(([username, site, status, url, reason]) => ({
  ...{ username, site, status, url, reason },
}));

const named = (name: string) => Object.assign(new Error('SECRET'), { name });

/** As much of Temporal as is used. */
class FakeTemporal {
  readonly runs = new Map<string, any>();
  lastWorker = Date.now();
  isDown = false;
  hasProgress = true;

  getClient = async () => {
    if (this.isDown) throw new Error('down at 10.0.0.1');
    return {
      withDeadline: (_: number, work: () => unknown) => work(),
      workflowService: {
        describeTaskQueue: async () => ({
          pollers: this.lastWorker
            ? [{ lastAccessTime: { seconds: this.lastWorker / 1000 } }]
            : [],
        }),
      },
      workflow: {
        start: async (type: string, options: any) => {
          this.runs.set(options.workflowId, {
            ...{ type, options, memo: options.memo },
            workflowId: options.workflowId,
            startTime: new Date(1_000_000 * (this.runs.size + 1)),
            status: { name: 'RUNNING' },
          });
        },
        list: () => {
          const runs = [...this.runs.values()];
          return (async function* all() {
            yield* runs;
          })();
        },
        getHandle: (id: string) => ({
          describe: async () => {
            if (!this.runs.has(id)) throw named('WorkflowNotFoundError');
            return this.runs.get(id);
          },
          query: async () => {
            if (!this.hasProgress) throw new Error('no worker');
            return { done: 3, total: 41 };
          },
          cancel: async () => {
            this.runs.get(id).status = { name: 'CANCELLED' };
          },
          result: async () => ({ results: RESULTS }),
        }),
      },
    } as any;
  };

  finish() {
    for (const run of this.runs.values()) run.status = { name: 'COMPLETED' };
  }
}

describe('the search for profiles', () => {
  let github: FakeGithub;
  let server: RunningFakeGithub;
  let temporal: FakeTemporal;
  beforeEach(async () => {
    github = new FakeGithub({
      'contacts/jane.yaml': contact('jane'),
      'contacts/sam.yaml': contact('sam'),
    });
    server = await github.listen();
    temporal = new FakeTemporal();
  });
  afterEach(() => server.close());

  async function start(
    options: {
      allowed?: string[];
      search?: object;
      hasTemporal?: boolean;
    } = {},
  ) {
    const {
      allowed = ['contacts.profiles.search', 'contacts.contact.write'],
      hasTemporal = true,
    } = options;
    const audit: any[] = [];
    const logger = mockServices.logger.mock();
    logger.child.mockReturnValue(logger);
    const backend = await startTestBackend({
      features: [
        contactsPlugin,
        logger.factory,
        createServiceFactory({
          service: temporalClientServiceRef,
          deps: {},
          factory: () => temporal as any,
        }),
        mockServices.rootConfig.factory({
          data: {
            integrations: {
              github: [
                {
                  host: 'github.example',
                  apiBaseUrl: server.url,
                  token: 'fake-token',
                },
              ],
            },
            contacts: {
              catalogRepo: { url: 'https://github.example/me/catalog' },
              search: options.search,
            },
            temporal: hasTemporal
              ? { connections: [{ name: 'local', address: 'localhost:1' }] }
              : undefined,
          },
        }),
        catalogServiceMock.mock({
          refreshEntity: async () => {},
          getEntityByRef: async (ref: any) =>
            /^user:contacts\/(jane|sam)$/.test(ref)
              ? ({ metadata: {} } as any)
              : undefined,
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
              result: allowed.includes(permission.name)
                ? AuthorizeResult.ALLOW
                : AuthorizeResult.DENY,
            })) as any,
        }).factory,
      ],
    });
    const app = request(backend.server);
    const url = (name: string, path = '') =>
      `/api/contacts/contacts/${name}/profile-searches${path}`;
    const search = async (usernames = ['JaneExample', 'jane.other']) =>
      app.post(url('jane')).send({ usernames });
    return { app, audit, logger, search, url };
  }

  const jane = () => github.filesOn('main')['contacts/jane.yaml'];

  it('starts one, without the contact in its ID', async () => {
    const { audit, search } = await start({ search: { sites: ['GitHub'] } });
    const { status, body } = await search();
    expect(status).toBe(201);
    expect(body).toMatchObject({ state: 'running' });
    const [[workflowId, run]] = [...temporal.runs];
    expect(workflowId).toBe(`contacts-profiles-${body.id}`);
    expect(run).toMatchObject({
      type: 'findProfilesWorkflow',
      memo: { contact: 'user:contacts/jane' },
      options: {
        taskQueue: 'sherlock',
        args: [{ usernames: ['JaneExample', 'jane.other'], sites: ['GitHub'] }],
      },
    });
    // Who and which, and not the usernames.
    expect(audit).toEqual([
      { id: 'profile-search-start', contact: 'user:contacts/jane' },
    ]);
  });

  it('finds the latest again, and follows it to its results', async () => {
    const { app, search, url } = await start();
    const latest = async (name = 'jane') =>
      (await app.get(url(name, '/latest'))).body.search;
    expect(await latest()).toBeUndefined();
    await search();
    const { id } = (await search()).body;
    expect(await latest()).toMatchObject({
      id,
      state: 'running',
      progress: { done: 3, total: 41 },
    });
    expect(await latest('sam')).toBeUndefined();

    temporal.hasProgress = false;
    const { body } = await app.get(url('jane', `/${id}`));
    expect(body.state).toBe('running');
    expect(body.progress).toBeUndefined();

    temporal.finish();
    const { results } = (await app.get(url('jane', `/${id}`))).body;
    expect(results).toEqual([
      ...[
        {
          username: 'JaneExample',
          site: 'GitHub',
          status: 'found',
          url: GITHUB,
        },
        {
          username: 'jane.other',
          site: 'GitLab',
          status: 'found',
          url: GITLAB,
        },
        { username: 'jane.other', site: 'Vimeo', status: 'not-found' },
      ],
      {
        ...{ username: 'jane.other', site: 'YouTube', status: 'unknown' },
        reason: 'blocked',
      },
      // Not https.
      {
        ...{ username: 'jane.other', site: 'Plain', status: 'unknown' },
        reason: 'failed',
      },
    ]);
  });

  it('adds what was chosen once, with its username', async () => {
    const { app, audit, search, url } = await start();
    const { id } = (await search()).body;
    temporal.finish();
    const add = (urls: string[]) =>
      app.post(url('jane', `/${id}/profiles`)).send({ urls });
    const before = jane();

    // The contact has this one, written differently.
    expect((await add([GITHUB])).body).toEqual({
      entityRef: 'user:contacts/jane',
    });
    expect(jane()).toBe(before);

    const { status, body } = await add([GITHUB, GITLAB]);
    expect(status).toBe(200);
    expect(body.commitUrl).toContain('/commit/');
    const { metadata, spec } = parse(jane());
    expect(metadata.links).toEqual([
      {
        title: 'Code',
        url: 'https://github.com/janeexample',
        type: 'social',
      },
      { title: 'GitLab', url: GITLAB, type: 'social' },
    ]);
    expect(spec.details.usernames).toEqual(['janeexample', 'jane.other']);
    expect(jane()).toMatch(/^# By hand\./);
    const after = jane();
    expect((await add([GITLAB])).body.commitUrl).toBeUndefined();
    expect(jane()).toBe(after);
    expect(audit.at(-2)).toEqual({
      id: 'contact-add-profiles',
      contact: 'user:contacts/jane',
      commitUrl: body.commitUrl,
    });
  });

  it('adds only what that search found', async () => {
    const { app, search, url } = await start();
    const { id } = (await search()).body;
    const add = async (urls: string[], name = 'jane') =>
      (await app.post(url(name, `/${id}/profiles`)).send({ urls })).status;
    // It isn't done.
    expect(await add([GITLAB])).toBe(400);
    temporal.finish();
    const before = github.commits.size;
    for (const other of [
      'https://evil.example',
      'http://plain.example/jane',
      `${GITLAB}/`,
    ]) {
      expect(await add([GITLAB, other])).toBe(400);
    }
    expect(await add([GITLAB], 'sam')).toBe(404);
    expect(github.commits.size).toBe(before);
  });

  it('stops one', async () => {
    const { app, audit, search, url } = await start();
    const { id } = (await search()).body;
    expect((await app.post(url('sam', `/${id}/cancel`))).status).toBe(404);
    expect((await app.post(url('jane', `/${id}/cancel`))).status).toBe(204);
    expect((await app.get(url('jane', `/${id}`))).body.state).toBe('cancelled');
    expect(audit.at(-1)).toEqual({
      id: 'profile-search-cancel',
      contact: 'user:contacts/jane',
    });
  });

  it('refuses usernames that could be something else', async () => {
    const { search, audit } = await start();
    for (const name of ['-x', 'a/b', 'a b', '..', '']) {
      expect((await search([name])).status).toBe(400);
    }
    expect((await search([])).status).toBe(400);
    expect((await search(['a', 'b', 'c', 'd', 'e', 'f'])).status).toBe(400);
    expect(temporal.runs.size).toBe(0);
    expect(audit.map(({ error }) => String(error)).join()).not.toContain('a/b');
  });

  it('knows only searches, and contacts that the user may see', async () => {
    const { app, url } = await start();
    const other = '00000000-0000-0000-0000-000000000000';
    for (const id of [other, 'x', '..%2Fx']) {
      expect((await app.get(url('jane', `/${id}`))).status).toBe(404);
    }
    const hidden = await app.post(url('kim')).send({ usernames: ['kim'] });
    expect(hidden.status).toBe(404);
    expect(temporal.runs.size).toBe(0);
  });

  it('is only for those with the permission', async () => {
    const id = '00000000-0000-0000-0000-000000000000';
    const { app, search, url } = await start({
      allowed: ['contacts.contact.write'],
    });
    const responses = [
      await app.get('/api/contacts/profile-search'),
      await search(),
      await app.get(url('jane', '/latest')),
      await app.get(url('jane', `/${id}`)),
      await app.post(url('jane', `/${id}/cancel`)),
      await app.post(url('jane', `/${id}/profiles`)).send({ urls: [GITLAB] }),
    ];
    expect(responses.map(({ status }) => status)).toEqual(Array(6).fill(403));
    expect(temporal.runs.size).toBe(0);
  });

  it('needs the permission to change contacts to add profiles', async () => {
    const { app, search, url } = await start({
      allowed: ['contacts.profiles.search'],
    });
    const { id } = (await search()).body;
    temporal.finish();
    const { status, body } = await app
      .post(url('jane', `/${id}/profiles`))
      .send({ urls: [GITLAB] });
    expect(status).toBe(403);
    expect(body.error.message).toContain('contacts.contact.write');
  });

  it('says why it is off, and the rest works', async () => {
    const { app, search } = await start();
    const status = async () =>
      (await app.get('/api/contacts/profile-search')).body;
    expect(await status()).toEqual({ isAvailable: true });
    // Temporal still lists a worker for a while after it stopped.
    temporal.lastWorker = Date.now() - 4 * 60_000;
    expect(await status()).toEqual({ isAvailable: false, reason: 'no-worker' });
    temporal.lastWorker = 0;
    expect((await status()).reason).toBe('no-worker');
    temporal.isDown = true;
    expect((await status()).reason).toBe('unreachable');
    const failed = await search();
    expect(failed.status).toBe(503);
    expect(failed.body.error.message).not.toContain('10.0.0.1');
    expect((await app.get('/api/contacts/contacts/jane')).status).toBe(200);
  });

  it('works without a Temporal connection', async () => {
    const { app, search } = await start({ hasTemporal: false });
    expect((await app.get('/api/contacts/profile-search')).body).toEqual({
      isAvailable: false,
      reason: 'not-configured',
    });
    expect((await search()).status).toBe(501);
    expect((await app.get('/api/contacts/contacts/jane')).status).toBe(200);
  });
});
