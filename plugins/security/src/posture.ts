import {
  Entity,
  isComponentEntity,
  isResourceEntity,
  isSystemEntity,
  stringifyEntityRef,
} from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import {
  ApplicationPosture,
  EntityPosture,
  PostureSummary,
} from '@beverts312/backstage-plugin-security-common';
import { SecurityApi } from './api';

/** Everything about an entity that the card and the tab start with. */
export interface Posture {
  own: EntityPosture;
  /** Only of systems and components. */
  application?: ApplicationPosture;
}

export type PostureResult =
  | { status: 'loaded'; posture: Posture }
  /** Nothing to show, or not to this user. Which of them isn't said. */
  | { status: 'hidden' }
  | { status: 'failed'; error: Error };

/** How long an answer is used for the next page of the same entity. */
const REUSE_MS = 30_000;
/** How long an entity page waits for the backend. */
const WAIT_MS = 3_000;

const isApplication = (entity: Entity) =>
  isSystemEntity(entity) || isComponentEntity(entity);

const sum = (counts: object) =>
  Object.values(counts).reduce<number>((total, count) => total + count, 0);

/** Whether a policy applies to it, or something was reported about it. */
const hasContent = (summary: PostureSummary) =>
  Boolean(summary.lastScannedAt || summary.exemptVulnerabilities) ||
  sum(summary.policies) + sum(summary.vulnerabilities) > 0;

async function load(api: SecurityApi, entity: Entity): Promise<PostureResult> {
  const entityRef = stringifyEntityRef(entity);
  try {
    const [own, application] = await Promise.all([
      api.getEntityPosture(entityRef),
      isApplication(entity) ? api.getApplicationPosture(entityRef) : undefined,
    ]);
    return hasContent(own.summary) ||
      own.scans.length > 0 ||
      application?.parts.some(hasContent)
      ? { status: 'loaded', posture: { own, application } }
      : { status: 'hidden' };
  } catch (e) {
    const error = e as Error;
    const code = ResponseError.is(error) ? error.statusCode : undefined;
    // Not allowed, not known to the backend yet, or there is no such backend.
    return code === 403 || code === 404
      ? { status: 'hidden' }
      : { status: 'failed', error };
  }
}

interface Entry {
  promise: Promise<PostureResult>;
  result?: PostureResult;
  /** When the page stops waiting. */
  deadline: number;
  settledAt?: number;
}

/**
 * Knows whether an entity has something to show to this user.
 *
 * Entity pages choose their tabs and cards with a filter that has to answer
 * right away, while only the backend knows. So `isVisible` suspends the page
 * until there is an answer, by throwing a promise. The page then has the right
 * tabs from the start, and links to the tab work.
 */
export class PostureLoader {
  /** Kept for an entity as long as its page is open, so that never suspends. */
  private readonly byEntity = new WeakMap<Entity, Entry>();
  private readonly byRef = new Map<string, Entry>();

  constructor(private readonly api: SecurityApi) {}

  /** May throw a promise, so only use it to render. */
  isVisible(entity: Entity): boolean {
    if (!isApplication(entity) && !isResourceEntity(entity)) {
      return false;
    }
    const entry = this.entryOf(entity);
    if (entry.result) {
      return entry.result.status !== 'hidden';
    }
    const wait = entry.deadline - Date.now();
    if (wait <= 0) {
      // Don't hold up the page. The card and tab wait by themselves, and show
      // nothing but why there is nothing to see if that turns out to be so.
      return true;
    }
    throw Promise.race([
      entry.promise,
      new Promise(resolve => setTimeout(resolve, wait)),
    ]);
  }

  /** What is known already. */
  peek(entity: Entity): PostureResult | undefined {
    return this.entryOf(entity).result;
  }

  get(entity: Entity): Promise<PostureResult> {
    return this.entryOf(entity).promise;
  }

  /**
   * Asks again after a change. What there was stays until there is an answer,
   * and if there is none, so the page never loses its tab.
   */
  async refresh(entity: Entity): Promise<PostureResult> {
    const entry = this.entryOf(entity);
    await entry.promise;
    const result = await load(this.api, entity);
    if (result.status !== 'failed') {
      entry.result = result;
      entry.promise = Promise.resolve(result);
      entry.settledAt = Date.now();
    }
    return entry.result ?? result;
  }

  private entryOf(entity: Entity): Entry {
    let entry = this.byEntity.get(entity);
    if (!entry) {
      const ref = stringifyEntityRef(entity);
      entry = this.byRef.get(ref);
      if (!entry || this.isOld(entry)) {
        entry = this.start(entity);
        this.byRef.set(ref, entry);
      }
      this.byEntity.set(entity, entry);
    }
    return entry;
  }

  private isOld({ settledAt, result }: Entry) {
    return (
      settledAt !== undefined &&
      (result?.status === 'failed' || Date.now() - settledAt > REUSE_MS)
    );
  }

  private start(entity: Entity): Entry {
    const entry: Entry = {
      promise: load(this.api, entity).then(result => {
        entry.result = result;
        entry.settledAt = Date.now();
        return result;
      }),
      deadline: Date.now() + WAIT_MS,
    };
    return entry;
  }
}

const loaders = new WeakMap<SecurityApi, PostureLoader>();

/** The one loader for an API, which the filters, card and tab share. */
export function postureLoaderOf(api: SecurityApi): PostureLoader {
  let loader = loaders.get(api);
  if (!loader) {
    loader = new PostureLoader(api);
    loaders.set(api, loader);
  }
  return loader;
}
