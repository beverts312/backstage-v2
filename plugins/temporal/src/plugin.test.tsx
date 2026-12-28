import { ResponseError } from '@backstage/errors';
import {
  AppRootElementBlueprint,
  createFrontendModule,
  useAppLocation,
} from '@backstage/frontend-plugin-api';
import { renderTestApp } from '@backstage/frontend-test-utils';
import { AppRootWrapperBlueprint } from '@backstage/plugin-app-react';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import {
  TemporalScheduleDetail,
  TemporalWorkflowRunDetail,
  TemporalWorkflowStatus,
} from '@beverts312/backstage-plugin-temporal-common';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { TemporalApi, temporalApiRef } from './api';
import { temporalPage } from './plugin';

const namespace = (name: string, more = {}) => ({
  name,
  connection: 'local',
  state: 'registered' as const,
  retentionSeconds: 86_400,
  uiUrl: `http://ui/${name}`,
  ...more,
});
const run = (workflowId: string, more = {}) => ({
  workflowId,
  runId: `run-${workflowId.length}`,
  workflowType: 'greet',
  status: 'completed' as const,
  taskQueue: 'samples',
  startTime: '2026-12-01T00:00:00.000Z',
  closeTime: '2026-12-01T00:01:05.000Z',
  ...more,
});

const detail = (
  more: Partial<TemporalWorkflowRunDetail> = {},
): TemporalWorkflowRunDetail => ({
  ...run('one'),
  pendingActivities: [],
  uiUrl: 'http://ui/one',
  ...more,
});

const spec = {
  calendars: [
    {
      second: '0',
      minute: '30',
      hour: '3',
      dayOfMonth: '*',
      month: '*',
      dayOfWeek: '1-5',
      year: '*',
    },
  ],
  intervals: [{ everySeconds: 7200, offsetSeconds: 900 }],
  excluded: [],
};
const schedule = (
  more: Partial<TemporalScheduleDetail> = {},
): TemporalScheduleDetail => ({
  scheduleId: 'nightly',
  workflowType: 'import',
  paused: false,
  spec,
  recentRuns: [
    {
      startTime: '2026-12-01T03:30:00.000Z',
      workflowId: 'nightly-1',
      runId: 'run-1',
      status: 'failed',
    },
  ],
  nextRunTimes: ['2027-12-02T03:30:00.000Z'],
  overlapPolicy: 'skip',
  pauseOnFailure: false,
  runCount: 1,
  activeRuns: [],
  uiUrl: 'http://ui/nightly',
  ...more,
});

const failure = async (status: number, message = 'It broke') => {
  throw await ResponseError.fromResponse(
    new Response(
      JSON.stringify({
        error: { name: 'E', message },
        response: { statusCode: status },
      }),
      { status, headers: { 'Content-Type': 'application/json' } },
    ),
  );
};
const never = () => new Promise<never>(() => {});

/** Permissions are cached, which mustn't be between tests. */
const ownCache = createFrontendModule({
  pluginId: 'app',
  extensions: [
    AppRootWrapperBlueprint.make({
      params: {
        component: ({ children }) => (
          <SWRConfig value={{ provider: () => new Map() }}>
            {children}
          </SWRConfig>
        ),
      },
    }),
  ],
});

let location: { pathname: string; search: string };
function Location() {
  location = useAppLocation();
  return null;
}

function render(path: string, api: Partial<TemporalApi> = {}, isAdmin = true) {
  const temporalApi: TemporalApi = {
    listNamespaces: async () => ({
      connections: [{ name: 'local' }],
      items: [namespace('default'), namespace('other')],
    }),
    getNamespace: async name => namespace(name),
    listWorkflowRuns: async () => ({ items: [run('one')] }),
    getWorkflowRun: async (_, { workflowId }) => detail({ workflowId }),
    getWorkflowRunPayloads: async () => ({ input: [], memo: {} }),
    listSchedules: async () => ({ items: [schedule()] }),
    getSchedule: async () => schedule(),
    getSchedulePayloads: async () => ({ input: [], memo: {} }),
    pauseSchedule: async () => {},
    unpauseSchedule: async () => {},
    triggerSchedule: async () => {},
    ...api,
  };
  const listWorkflowRuns = jest.spyOn(temporalApi, 'listWorkflowRuns');
  const getWorkflowRun = jest.spyOn(temporalApi, 'getWorkflowRun');
  const getPayloads = jest.spyOn(temporalApi, 'getWorkflowRunPayloads');
  renderTestApp({
    features: [ownCache],
    extensions: [
      temporalPage,
      AppRootElementBlueprint.make({ params: { element: <Location /> } }),
    ],
    apis: [
      [temporalApiRef, temporalApi],
      [catalogApiRef, catalogApiMock()],
      [
        permissionApiRef,
        {
          authorize: async () => ({
            result: isAdmin ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
          }),
        },
      ],
    ],
    mountedRoutes: {
      '/catalog/:namespace/:kind/:name': entityRouteRef,
    },
    initialRouteEntries: [path],
  } as Parameters<typeof renderTestApp>[0]);
  return { listWorkflowRuns, getWorkflowRun, getPayloads };
}

const WORKFLOWS = '/temporal/default/workflows';
const button = (name: string) => screen.getByRole('button', { name });

describe('namespaces', () => {
  it('lists them, with links', async () => {
    render('/temporal');
    const link = await screen.findByRole('link', { name: 'default' });
    expect(link).toHaveAttribute('href', WORKFLOWS);
    const row = within(link.closest('[role="row"], tr') as HTMLElement);
    expect(row.getByText('Active')).toBeInTheDocument();
    expect(row.getByText('1 day')).toBeInTheDocument();
    // There is only one.
    expect(screen.queryByText('Connection')).toBeNull();
  });

  it('can have the name of a column', async () => {
    render('/temporal', {
      listNamespaces: async () => ({
        connections: [{ name: 'local' }],
        items: [namespace('name'), namespace('state')],
      }),
    });
    expect(await screen.findByRole('link', { name: 'state' })).toBeVisible();
  });

  it('opens the only one', async () => {
    render('/temporal', {
      listNamespaces: async () => ({
        connections: [{ name: 'local' }],
        items: [namespace('default')],
      }),
    });
    expect(await screen.findByText('one')).toBeInTheDocument();
    expect(location.pathname).toBe(WORKFLOWS);
  });

  it('says which cluster is down, and still lists the others', async () => {
    render('/temporal', {
      listNamespaces: async () => ({
        connections: [
          { name: 'local' },
          { name: 'cloud', error: 'unavailable' as const },
        ],
        items: [namespace('default')],
      }),
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      `The Temporal cluster "cloud" can't be reached`,
    );
    expect(screen.getByRole('link', { name: 'default' })).toBeInTheDocument();
    expect(screen.getByText('local')).toBeInTheDocument();
  });

  it('says when a namespace is not in Temporal', async () => {
    render('/temporal', {
      listNamespaces: async () => ({
        connections: [{ name: 'local' }],
        items: [
          { name: 'gone', connection: 'local', error: 'not-found' as const },
        ],
      }),
    });
    expect(await screen.findByText('Not found in Temporal')).toBeVisible();
    expect(location.pathname).toBe('/temporal');
  });

  it('says when there are none', async () => {
    render('/temporal', {
      listNamespaces: async () => ({ connections: [], items: [] }),
    });
    expect(await screen.findByText(/no namespaces/)).toBeInTheDocument();
  });

  it('says when the user may not see them', async () => {
    render('/temporal', { listNamespaces: () => failure(403) });
    expect(
      await screen.findByText('You are not allowed to see Temporal namespaces'),
    ).toBeInTheDocument();
  });
});

describe('workflow runs', () => {
  it('lists them, below the namespace', async () => {
    const api = render('/temporal/default');
    const row = within(
      (await screen.findByText('one')).closest(
        '[role="row"], tr',
      ) as HTMLElement,
    );
    for (const text of ['Completed', 'greet', 'samples', '1m 5s']) {
      expect(row.getByText(text)).toBeInTheDocument();
    }
    expect(row.getByRole('link', { name: 'one' })).toHaveAttribute(
      'href',
      `${WORKFLOWS}/one/run-3`,
    );
    expect(location.pathname).toBe(WORKFLOWS);
    expect(api.listWorkflowRuns).toHaveBeenCalledWith('default', {});
    expect(
      await screen.findByRole('link', { name: /Open in Temporal/ }),
    ).toHaveAttribute('href', 'http://ui/default');
    expect(screen.queryByRole('button', { name: 'Next page' })).toBeNull();
  });

  it('shows that it is loading', async () => {
    render(WORKFLOWS, { listWorkflowRuns: never });
    expect(await screen.findByText('Loading table data.')).toBeInTheDocument();
    expect(screen.queryByText(/no workflow runs/)).toBeNull();
  });

  it.each([
    ['', 'There are no workflow runs in this namespace.'],
    ['?taskQueue=x', 'No workflow run matches the filters.'],
    ['?cursor=x', 'There are no more workflow runs.'],
  ])('says when there are none: %s', async (search, text) => {
    render(WORKFLOWS + search, {
      listWorkflowRuns: async () => ({ items: [] }),
    });
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it.each([
    [400, "Can't filter on that"],
    [403, 'You are not allowed to see workflow runs'],
    [503, "Temporal can't be reached"],
  ])('says why there is nothing on a %d', async (status, text) => {
    render(WORKFLOWS, {
      listWorkflowRuns: () => failure(status, "Can't filter on that"),
    });
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.queryByText(/no workflow runs/)).toBeNull();
  });

  it('loads again', async () => {
    let answer: TemporalApi['listWorkflowRuns'] = () => failure(503);
    render(WORKFLOWS, { listWorkflowRuns: () => answer('') });
    await screen.findByText("Temporal can't be reached");
    answer = async () => ({ items: [run('two')] });
    await userEvent.click(button('Refresh'));
    expect(await screen.findByText('two')).toBeInTheDocument();
    expect(screen.queryByText("Temporal can't be reached")).toBeNull();
  });

  it('takes the filter and page from the URL', async () => {
    const api = render(
      `${WORKFLOWS}?status=failed&status=running&workflowId=ab&startedAfter=2026-12-01T00:00:00.000Z&cursor=x`,
    );
    await screen.findByText('one');
    expect(api.listWorkflowRuns.mock.calls).toEqual([
      [
        'default',
        {
          status: ['failed', 'running'],
          workflowId: 'ab',
          startedAfter: '2026-12-01T00:00:00.000Z',
          cursor: 'x',
        },
      ],
    ]);
    expect(screen.getByLabelText('Workflow ID starts with')).toHaveValue('ab');
    // It isn't known what was before.
    expect(button('Previous page')).toBeDisabled();
    await userEvent.click(button('First page'));
    await waitFor(() => expect(location.search).not.toContain('cursor'));
    expect(location.search).toContain('workflowId=ab');
  });

  it('puts the filter in the URL on submit, from the first page', async () => {
    const api = render(`${WORKFLOWS}?cursor=x`);
    await screen.findByText('one');
    await userEvent.type(screen.getByLabelText('Task queue'), 'samples');
    expect(api.listWorkflowRuns).toHaveBeenCalledTimes(1);
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(location.search).toBe('?taskQueue=samples'));
    expect(api.listWorkflowRuns).toHaveBeenLastCalledWith('default', {
      taskQueue: 'samples',
    });
    await userEvent.click(button('Clear'));
    await waitFor(() => expect(location.search).toBe(''));
    expect(screen.getByLabelText('Task queue')).toHaveValue('');
  });

  it('filters on a status', async () => {
    render(WORKFLOWS);
    await screen.findByText('one');
    await userEvent.click(screen.getByRole('button', { name: /Status/ }));
    await userEvent.click(
      await screen.findByRole('option', { name: 'Failed' }),
    );
    await userEvent.keyboard('{Escape}');
    await userEvent.click(button('Apply'));
    await waitFor(() => expect(location.search).toBe('?status=failed'));
  });

  it('goes to the next pages and back', async () => {
    const pages = ['', 'b', 'c'];
    render(`${WORKFLOWS}?taskQueue=q`, {
      listWorkflowRuns: async (_, query) => {
        const index = pages.indexOf(query?.cursor ?? '');
        return { items: [run(`page-${index}`)], nextCursor: pages[index + 1] };
      },
    });
    await screen.findByText('page-0');
    await userEvent.click(button('Next page'));
    await screen.findByText('page-1');
    expect(location.search).toBe('?taskQueue=q&cursor=b');
    await userEvent.click(button('Next page'));
    await screen.findByText('page-2');
    expect(button('Next page')).toBeDisabled();
    await userEvent.click(button('Previous page'));
    await screen.findByText('page-1');
    await userEvent.click(button('Previous page'));
    await screen.findByText('page-0');
    expect(location.search).toBe('?taskQueue=q');
    expect(button('Previous page')).toBeDisabled();
  });
});

const valueOf = (label: string) =>
  screen.getByText(label).closest('dt')!.nextElementSibling;

describe('workflow run', () => {
  const RUN = `${WORKFLOWS}/a%2Fb/run-1`;
  const REF = { workflowId: 'a/b', runId: 'run-1' };

  it('shows where it came from', async () => {
    const api = render(RUN, {
      getWorkflowRun: async () =>
        detail({
          parent: { workflowId: 'mother', runId: 'run-0' },
          initiator: {
            user: 'user:default/alice',
            template: 'not a ref',
            taskId: 'task-1',
          },
        }),
    });
    expect(await screen.findByText('1m 5s')).toBeInTheDocument();
    expect(api.getWorkflowRun).toHaveBeenCalledWith('default', REF);
    expect(screen.getByRole('heading', { name: 'a/b' })).toBeInTheDocument();
    expect(valueOf('Type')).toHaveTextContent('greet');
    expect(valueOf('Task queue')).toHaveTextContent('samples');
    expect(screen.getByRole('link', { name: 'mother' })).toHaveAttribute(
      'href',
      `${WORKFLOWS}/mother/run-0`,
    );
    expect(
      within(valueOf('Started by') as HTMLElement).getByRole('link'),
    ).toHaveAttribute('href', '/catalog/default/user/alice');
    expect(valueOf('Template')).toHaveTextContent('not a ref');
    // The scaffolder isn't in this app.
    expect(valueOf('Scaffolder task')).toHaveTextContent('task-1');
    expect(
      screen.getByRole('link', { name: /Open in Temporal/ }),
    ).toHaveAttribute('href', 'http://ui/one');
  });

  it.each<[TemporalWorkflowStatus, string, boolean]>([
    ['running', 'Running', false],
    ['completed', 'Completed', true],
    ['failed', 'Failed', false],
    ['canceled', 'Canceled', false],
    ['terminated', 'Terminated', false],
    ['timed-out', 'Timed out', false],
    ['continued-as-new', 'Continued as new', false],
    ['paused', 'Paused', false],
  ])('shows a run that is %s', async (status, label, hasResult) => {
    render(RUN, { getWorkflowRun: async () => detail({ status }) });
    expect(await screen.findByText(label)).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Input' })).toBeVisible();
    expect(!!screen.queryByRole('button', { name: 'Result' })).toBe(hasResult);
    expect(screen.queryByText('Pending activities')).toBeNull();
    expect(screen.queryByText('Started by')).toBeNull();
  });

  it('says why it failed', async () => {
    render(RUN, {
      getWorkflowRun: async () =>
        detail({
          status: 'failed',
          failure: [
            { message: 'Activity failed' },
            { message: 'No route', type: 'NetworkError' },
          ],
        }),
    });
    expect(await screen.findByText('Activity failed')).toBeInTheDocument();
    expect(
      screen.getByText('Caused by: NetworkError: No route'),
    ).toBeInTheDocument();
  });

  it('shows what it waits for', async () => {
    render(RUN, {
      getWorkflowRun: async () =>
        detail({
          status: 'running',
          closeTime: undefined,
          pendingActivities: [
            {
              activityId: '7',
              activityType: 'import',
              state: 'scheduled',
              attempt: 2,
              maximumAttempts: 5,
              lastFailure: [{ message: 'Too slow' }],
            },
          ],
        }),
    });
    const activity = within(
      await screen.findByRole('region', { name: 'import (7)' }),
    );
    for (const text of ['Waiting to start', '2 of 5', 'Too slow']) {
      expect(activity.getByText(text)).toBeInTheDocument();
    }
    expect(screen.queryByText('Closed')).toBeNull();
    expect(screen.queryByText('Duration')).toBeNull();
  });

  it('loads input and result once, when opened', async () => {
    const json = (value: unknown) => ({
      encoding: 'json/plain',
      sizeBytes: 9,
      value,
    });
    const api = render(RUN, {
      getWorkflowRunPayloads: async () => ({
        input: [
          json({ name: 'Ada' }),
          {
            encoding: 'binary/encrypted',
            sizeBytes: 2048,
            omitted: 'not-json' as const,
          },
        ],
        result: [json(null)],
        memo: {},
      }),
    });
    const input = await screen.findByRole('button', { name: 'Input' });
    expect(api.getPayloads).not.toHaveBeenCalled();
    await userEvent.click(input);
    expect(await screen.findByText(/"name": "Ada"/)).toBeVisible();
    expect(
      screen.getByText('Not JSON, but binary/encrypted (2 KB)'),
    ).toBeVisible();
    await userEvent.click(button('Result'));
    expect(screen.getByText('null')).toBeVisible();
    await userEvent.click(button('Memo'));
    expect(screen.getByText('None')).toBeVisible();
    expect(api.getPayloads.mock.calls).toEqual([
      ['default', expect.objectContaining({ runId: 'run-3' })],
    ]);
  });

  it('says when they can not be loaded', async () => {
    render(RUN, { getWorkflowRunPayloads: () => failure(503) });
    await userEvent.click(await screen.findByRole('button', { name: 'Input' }));
    expect(
      (await screen.findAllByText("Temporal can't be reached"))[0],
    ).toBeVisible();
  });

  it('has no input or result without the permission', async () => {
    const api = render(RUN, {}, false);
    await screen.findByText('Completed');
    // The permission is asked for after that.
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(screen.queryByRole('button', { name: 'Input' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Result' })).toBeNull();
    expect(api.getPayloads).not.toHaveBeenCalled();
  });

  it.each([
    [403, 'You are not allowed to see this workflow run'],
    [404, /is not in Temporal/],
    [503, "Temporal can't be reached"],
  ])('says why there is nothing on a %d', async (status, text) => {
    render(RUN, { getWorkflowRun: () => failure(status) });
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('opens from the list, whatever is in its ID', async () => {
    const workflowId = 'a/b 100%/ü?#';
    const api = render(WORKFLOWS, {
      listWorkflowRuns: async () => ({ items: [run(workflowId)] }),
    });
    await userEvent.click(
      await screen.findByRole('link', { name: workflowId }),
    );
    await screen.findByText('Overview');
    expect(api.getWorkflowRun).toHaveBeenCalledWith('default', {
      workflowId,
      runId: 'run-12',
    });
  });

  it('shows that it is loading', async () => {
    render(RUN, { getWorkflowRun: never });
    expect(
      await screen.findByRole('status', { name: 'Loading' }),
    ).toBeInTheDocument();
  });
});

const SCHEDULES = '/temporal/default/schedules';

describe('schedules', () => {
  it('lists them', async () => {
    render(WORKFLOWS, {
      listSchedules: async () => ({
        items: [
          schedule(),
          schedule({ scheduleId: 'b', paused: true, recentRuns: [] }),
        ],
      }),
    });
    await userEvent.click(
      await screen.findByRole('link', { name: 'Schedules' }),
    );
    const link = await screen.findByRole('link', { name: 'nightly' });
    expect(link).toHaveAttribute('href', `${SCHEDULES}/nightly`);
    const row = within(link.closest('[role="row"], tr') as HTMLElement);
    for (const text of [
      'import',
      'Weekdays at 03:30 (UTC)',
      'and 1 more',
      'Active',
      'Failed',
      /Dec \d+, 2027/,
    ]) {
      expect(row.getByText(text)).toBeInTheDocument();
    }
    const paused = within(
      screen
        .getByRole('link', { name: 'b' })
        .closest('[role="row"], tr') as HTMLElement,
    );
    expect(paused.getByText('Paused')).toBeInTheDocument();
    // It won't run then.
    expect(paused.queryByText(/2027/)).toBeNull();
  });

  it('goes to the next page', async () => {
    render(SCHEDULES, {
      listSchedules: async (_, query) =>
        query?.cursor
          ? // Also the ID of a column.
            { items: [schedule({ scheduleId: 'last' })] }
          : { items: [schedule()], nextCursor: 'x' },
    });
    await screen.findByText('nightly');
    await userEvent.click(button('Next page'));
    expect(await screen.findByText('last')).toBeInTheDocument();
    expect(location.search).toBe('?cursor=x');
  });

  it('says when there are none', async () => {
    render(SCHEDULES, { listSchedules: async () => ({ items: [] }) });
    expect(
      await screen.findByText('There are no schedules in this namespace.'),
    ).toBeInTheDocument();
  });

  it.each([
    [403, 'You are not allowed to see schedules'],
    [503, "Temporal can't be reached"],
  ])('says why there is nothing on a %d', async (status, text) => {
    render(SCHEDULES, { listSchedules: () => failure(status) });
    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});

describe('schedule', () => {
  const SCHEDULE = `${SCHEDULES}/a%2Fb`;
  const dialog = async () => within(await screen.findByRole('dialog'));

  it('shows it, with its runs', async () => {
    render(SCHEDULE, {
      getSchedule: async () =>
        schedule({
          note: 'Hello',
          remainingRuns: 0,
          activeRuns: [{ workflowId: 'nightly-2', runId: 'run-2' }],
        }),
    });
    expect(await screen.findByText('Hello')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'a/b' })).toBeInTheDocument();
    expect(valueOf('Runs')).toHaveTextContent('Weekdays at 03:30 (UTC)');
    expect(valueOf('Runs')).toHaveTextContent('Every 2h, offset by 15m');
    expect(valueOf('Runs left')).toHaveTextContent('0');
    expect(screen.queryByText('Next runs')).toBeNull();
    for (const [name, href] of [
      ['nightly-1', `${WORKFLOWS}/nightly-1/run-1`],
      ['nightly-2', `${WORKFLOWS}/nightly-2/run-2`],
      ['All runs of this schedule', `${WORKFLOWS}?scheduleId=nightly`],
    ]) {
      expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
    }
  });

  it('has no actions or input for readers', async () => {
    const getSchedulePayloads = jest.fn();
    render(SCHEDULE, { getSchedulePayloads }, false);
    await screen.findByText('Overview');
    // The permissions are asked for after that.
    await new Promise(resolve => setTimeout(resolve, 50));
    for (const name of ['Run now', 'Pause', 'Unpause', 'Input']) {
      expect(screen.queryByRole('button', { name })).toBeNull();
    }
    expect(getSchedulePayloads).not.toHaveBeenCalled();
  });

  it('shows the input when opened', async () => {
    render(SCHEDULE, {
      getSchedulePayloads: async () => ({
        input: [{ encoding: 'json/plain', sizeBytes: 5, value: 'aws' }],
        memo: {},
      }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Input' }));
    expect(await screen.findByText('"aws"')).toBeVisible();
  });

  it('pauses after a confirmation, with a note', async () => {
    let paused = false;
    const pauseSchedule = jest.fn(async () => {
      paused = true;
    });
    render(SCHEDULE, {
      getSchedule: async () => schedule({ paused }),
      pauseSchedule,
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Pause' }));
    const open = await dialog();
    expect(open.getByText('nightly')).toBeInTheDocument();
    expect(open.getByText('import')).toBeInTheDocument();
    expect(pauseSchedule).not.toHaveBeenCalled();
    await userEvent.type(open.getByLabelText(/Note/), ' Broken ');
    await userEvent.click(open.getByRole('button', { name: 'Pause' }));
    expect(
      await screen.findByRole('button', { name: 'Unpause' }),
    ).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(pauseSchedule.mock.calls).toEqual([
      ['default', 'nightly', 'Broken'],
    ]);
  });

  it('unpauses', async () => {
    const unpauseSchedule = jest.fn(async () => {});
    render(SCHEDULE, {
      getSchedule: async () => schedule({ paused: true }),
      unpauseSchedule,
    });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Unpause' }),
    );
    await userEvent.click(
      (await dialog()).getByRole('button', { name: 'Unpause' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(unpauseSchedule.mock.calls).toEqual([
      ['default', 'nightly', undefined],
    ]);
  });

  it('does nothing when canceled', async () => {
    const triggerSchedule = jest.fn(async () => {});
    render(SCHEDULE, { triggerSchedule });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Run now' }),
    );
    await userEvent.click(
      (await dialog()).getByRole('button', { name: 'Cancel' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(triggerSchedule).not.toHaveBeenCalled();
  });

  it('runs now, and links to the run', async () => {
    let recentRuns = schedule().recentRuns;
    const triggerSchedule = jest.fn(async () => {
      recentRuns = [{ workflowId: 'nightly-2', runId: 'run-2' }, ...recentRuns];
    });
    render(SCHEDULE, {
      getSchedule: async () => schedule({ recentRuns }),
      triggerSchedule,
    });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Run now' }),
    );
    const open = await dialog();
    expect(open.getByText('import')).toBeInTheDocument();
    expect(open.getByText(/still active, this does nothing/)).toBeVisible();
    await userEvent.click(open.getByRole('button', { name: 'Run now' }));
    expect(
      await open.findByRole('link', { name: 'nightly-2' }, { timeout: 3000 }),
    ).toHaveAttribute('href', `${WORKFLOWS}/nightly-2/run-2`);
    expect(triggerSchedule.mock.calls).toEqual([['default', 'nightly']]);
  });

  it('says when no run started', async () => {
    render(SCHEDULE);
    await userEvent.click(
      await screen.findByRole('button', { name: 'Run now' }),
    );
    const open = await dialog();
    await userEvent.click(open.getByRole('button', { name: 'Run now' }));
    expect(
      await open.findByText('No new run was seen yet', {}, { timeout: 4500 }),
    ).toBeVisible();
    expect(open.queryByRole('button', { name: 'Run now' })).toBeNull();
  }, 10_000);

  it.each([
    ['Pause', false, 'Could not pause the schedule'],
    ['Unpause', true, 'Could not unpause the schedule'],
    ['Run now', false, 'Could not run the schedule'],
  ])('says when it could not %s', async (name, paused, title) => {
    const fail = () => failure(503, 'Offline');
    render(SCHEDULE, {
      getSchedule: async () => schedule({ paused }),
      pauseSchedule: fail,
      unpauseSchedule: fail,
      triggerSchedule: fail,
    });
    await userEvent.click(await screen.findByRole('button', { name }));
    const open = await dialog();
    await userEvent.click(open.getByRole('button', { name }));
    const alert = await open.findByRole('alert');
    expect(alert).toHaveTextContent(title);
    expect(alert).toHaveTextContent('Offline');
    // To try again.
    expect(open.getByRole('button', { name })).toBeEnabled();
  });

  it('says when it is gone', async () => {
    render(SCHEDULE, { getSchedule: () => failure(404) });
    expect(
      await screen.findByText(/This schedule is not in Temporal/),
    ).toBeInTheDocument();
  });
});
