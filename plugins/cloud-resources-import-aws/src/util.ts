import {
  DiscoveredReferences,
  DiscoveredResource,
  ExternalRef,
} from '@beverts312/backstage-plugin-cloud-resources-import';

/** A resource without the fields that are the same for a whole session. */
export type Found = Omit<
  DiscoveredResource,
  'vendor' | 'account' | 'accountAlias'
>;

/** Every item of a paginated call. */
export async function all<P, T>(
  pages: AsyncIterable<P>,
  pick: (page: P) => T[] | undefined,
): Promise<T[]> {
  const items: T[] = [];
  for await (const page of pages) items.push(...(pick(page) ?? []));
  return items;
}

/** Like `Promise.all` over `map`, with a limit on how many run at once. */
export async function mapLimit<T, R>(
  items: readonly T[],
  fn: (item: T) => Promise<R>,
  limit = 8,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const work = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, work),
  );
  return results;
}

/** Undefined when AWS answers with one of these errors, which mean "not set". */
export async function unlessError<T>(
  promise: Promise<T>,
  ...names: string[]
): Promise<T | undefined> {
  try {
    return await promise;
  } catch (e) {
    if (names.includes((e as Error).name)) return undefined;
    throw e;
  }
}

/** The reference to a resource, if there is an id. */
export const ref = (externalId?: string): ExternalRef | undefined =>
  externalId ? { externalId } : undefined;

/** References without the ones that aren't set. */
export function refs(
  fields: Record<string, ExternalRef | (ExternalRef | undefined)[] | undefined>,
): DiscoveredReferences {
  const result: DiscoveredReferences = {};
  for (const [field, value] of Object.entries(fields)) {
    if (Array.isArray(value)) {
      const set = value.filter((r): r is ExternalRef => Boolean(r));
      if (set.length) result[field] = set;
    } else if (value) {
      result[field] = value;
    }
  }
  return result;
}

export const nonEmpty = <T>(values?: T[]) =>
  values?.length ? values : undefined;

/** AWS's tag lists as a record. */
export const toTags = (tags?: { Key?: string; Value?: string }[]) =>
  Object.fromEntries((tags ?? []).map(t => [t.Key ?? '', t.Value ?? '']));

export const lastSegment = (path: string) => path.split('/').pop()!;

/** `15.4` and `8.0.35` → `15.4` and `8.0`: AWS installs patches by itself. */
export const minorVersion = (version?: string) =>
  version && (/^\d+(\.\d+)?/.exec(version)?.[0] ?? version);

/** A Lambda function's ARN without its version or alias. */
export const functionArn = (arn: string) =>
  arn.split(':').slice(0, 7).join(':');
