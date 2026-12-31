import { randomUUID } from 'crypto';
import { LoggerService } from '@backstage/backend-plugin-api';
import {
  InputError,
  NotFoundError,
  NotImplementedError,
  ServiceUnavailableError,
} from '@backstage/errors';
import {
  isSearchableUsername,
  ProfileSearch,
  ProfileSearchResult,
  ProfileSearchStatus,
  SocialProfile,
} from '@beverts312/backstage-plugin-contacts-common';
import { TemporalClientService } from '@beverts312/backstage-plugin-temporal-node';
import { SearchConfig } from './config';

/** In temporal/sherlock-worker. */
const WORKFLOW_TYPE = 'findProfilesWorkflow';
/** More people can see workflow IDs than contacts, so the rest of it is random. */
const ID_PREFIX = 'contacts-profiles-';

/** How long to wait for Temporal. */
const DEADLINE_MS = 10_000;
/** How long to wait for the worker, which says how far a search is. */
const PROGRESS_DEADLINE_MS = 3_000;
/** The worker stops after 5 minutes. This also ends those that no worker takes. */
const MAX_RUN = '15 minutes';
/** A worker asks for work at least every minute. Temporal lists it for longer. */
const WORKER_SEEN_MS = 2 * 60_000;
/** `TASK_QUEUE_TYPE_WORKFLOW` in Temporal's API. */
const WORKFLOW_QUEUE = 1;

type Client = Awaited<ReturnType<TemporalClientService['getClient']>>;
type Handle = ReturnType<Client['workflow']['getHandle']>;
type Description = Awaited<ReturnType<Handle['describe']>>;

/** What the worker gives for a username on a site. */
interface WorkerResult {
  username: string;
  site: string;
  status: ProfileSearchResult['status'];
  url?: string | null;
  reason?: string | null;
}

const isNamed = (error: unknown, name: string) =>
  (error as Error | undefined)?.name === name;

const notFound = () => new NotFoundError('There is no such search');

function toState({ status }: Description): ProfileSearch['state'] {
  switch (status.name) {
    case 'RUNNING':
      return 'running';
    case 'COMPLETED':
      return 'done';
    case 'CANCELLED':
      return 'cancelled';
    default:
      return 'failed';
  }
}

const isHttps = (url: string) =>
  URL.canParse(url) && new URL(url).protocol === 'https:';

function toResult(result: WorkerResult): ProfileSearchResult {
  const { username, site, status, url, reason } = result;
  if (status === 'found' && !(url && isHttps(url))) {
    return { username, site, status: 'unknown', reason: 'failed' };
  }
  return {
    username,
    site,
    status,
    ...(status === 'found' && url ? { url } : {}),
    ...(reason ? { reason } : {}),
  };
}

/**
 * Searches for the social profiles of contacts, with a workflow in Temporal. That
 * also keeps the results. Does not check permissions.
 */
export class ProfileSearches {
  constructor(
    private readonly options: {
      config: SearchConfig;
      logger: LoggerService;
      /** Undefined if no connection is configured. */
      temporal?: TemporalClientService;
    },
  ) {}

  /** Never throws. */
  async getStatus(): Promise<ProfileSearchStatus> {
    const { config, temporal } = this.options;
    if (!temporal) {
      return { isAvailable: false, reason: 'not-configured' };
    }
    const { namespace, taskQueue } = config;
    try {
      const { pollers } = await this.withClient(client =>
        client.workflowService.describeTaskQueue({
          namespace,
          taskQueue: { name: taskQueue },
          taskQueueType: WORKFLOW_QUEUE,
        }),
      );
      const since = Date.now() - WORKER_SEEN_MS;
      const hasWorker = pollers.some(
        ({ lastAccessTime }) =>
          Number(lastAccessTime?.seconds ?? 0) * 1000 >= since,
      );
      return hasWorker
        ? { isAvailable: true }
        : { isAvailable: false, reason: 'no-worker' };
    } catch {
      // The log has it.
      return { isAvailable: false, reason: 'unreachable' };
    }
  }

  async start(contact: string, usernames: string[]): Promise<ProfileSearch> {
    const problem = usernames.findIndex(name => !isSearchableUsername(name));
    if (problem >= 0) {
      // Doesn't repeat it, as errors are logged.
      throw new InputError(
        `Username ${problem + 1} may only have letters, digits, _, . and -`,
      );
    }
    const { sites, taskQueue } = this.options.config;
    const id = randomUUID();
    await this.withClient(client =>
      client.workflow.start(WORKFLOW_TYPE, {
        taskQueue,
        workflowId: `${ID_PREFIX}${id}`,
        workflowExecutionTimeout: MAX_RUN,
        args: [{ usernames, ...(sites ? { sites } : {}) }],
        // Only those who can see the usernames can see this.
        memo: { contact },
      }),
    );
    return { id, state: 'running', startedAt: new Date().toISOString() };
  }

  /** The latest one that Temporal still has. */
  async getLatest(contact: string): Promise<ProfileSearch | undefined> {
    return this.withClient(async client => {
      let latest: { workflowId: string; startTime: Date } | undefined;
      for await (const run of client.workflow.list({
        query: `WorkflowType = '${WORKFLOW_TYPE}' AND WorkflowId STARTS_WITH '${ID_PREFIX}'`,
      })) {
        if (
          run.memo?.contact === contact &&
          (!latest || run.startTime > latest.startTime)
        ) {
          latest = run;
        }
      }
      return (
        latest &&
        this.read(client, contact, latest.workflowId.slice(ID_PREFIX.length))
      );
    });
  }

  async get(contact: string, id: string): Promise<ProfileSearch> {
    return this.withClient(client => this.read(client, contact, id));
  }

  async cancel(contact: string, id: string): Promise<void> {
    await this.withClient(async client => {
      const { handle, description } = await this.find(client, contact, id);
      if (description.status.name === 'RUNNING') {
        await handle.cancel();
      }
    });
  }

  /** What to save for some of the URLs that a search found, and only those. */
  async choose(
    contact: string,
    id: string,
    urls: string[],
  ): Promise<{ profiles: SocialProfile[]; usernames: string[] }> {
    const { results = [] } = await this.get(contact, id);
    const chosen = [...new Set(urls)].map(url => {
      const result = results.find(r => r.status === 'found' && r.url === url);
      if (!result) {
        throw new InputError(
          'Only profiles that this search found can be added',
        );
      }
      return { url, ...result };
    });
    return {
      profiles: chosen.map(({ site, url }) => ({ title: site, url })),
      usernames: [...new Set(chosen.map(({ username }) => username))],
    };
  }

  private async read(
    client: Client,
    contact: string,
    id: string,
  ): Promise<ProfileSearch> {
    const { handle, description } = await this.find(client, contact, id);
    const state = toState(description);
    const search: ProfileSearch = {
      id,
      state,
      startedAt: description.startTime.toISOString(),
    };
    if (state === 'running') {
      try {
        const { done, total } = await client.withDeadline(
          Date.now() + PROGRESS_DEADLINE_MS,
          () => handle.query<{ done: number; total: number }>('progress'),
        );
        return { ...search, progress: { done, total } };
      } catch {
        // No worker has it yet, or it is busy. It is still running.
        return search;
      }
    }
    if (state === 'done') {
      const { results } = (await handle.result()) as {
        results: WorkerResult[];
      };
      return { ...search, results: results.map(toResult) };
    }
    return search;
  }

  /** Not those of other contacts, nor other workflows. */
  private async find(client: Client, contact: string, id: string) {
    if (!/^[0-9a-f-]{36}$/.test(id)) {
      throw notFound();
    }
    const handle = client.workflow.getHandle(`${ID_PREFIX}${id}`);
    let description;
    try {
      description = await handle.describe();
    } catch (error) {
      throw isNamed(error, 'WorkflowNotFoundError') ? notFound() : error;
    }
    if (description.memo?.contact !== contact) {
      throw notFound();
    }
    return { handle, description };
  }

  /** The log says why Temporal failed, and the caller only that it did. */
  private async withClient<T>(
    action: (client: Client) => Promise<T>,
  ): Promise<T> {
    const { config, logger, temporal } = this.options;
    if (!temporal) {
      throw new NotImplementedError(
        'Profiles can only be searched for when temporal.connections is configured',
      );
    }
    try {
      const client = await temporal.getClient(config.namespace);
      return await client.withDeadline(Date.now() + DEADLINE_MS, () =>
        action(client),
      );
    } catch (error) {
      if (isNamed(error, 'NotFoundError')) {
        throw error;
      }
      logger.error(
        `Could not search for profiles: ${(error as Error).message}`,
      );
      throw new ServiceUnavailableError(
        'Could not reach Temporal, which searches for profiles. Try again later.',
      );
    }
  }
}
