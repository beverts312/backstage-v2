import { ResponseError } from '@backstage/errors';
import {
  ControlStatus,
  ControlStatusCounts,
  PolicyStatusCounts,
} from '@beverts312/backstage-plugin-security-common';
import { countOf } from './components/format';

/** The count of each status. */
export const CONTROL_COUNTS: Record<ControlStatus, keyof ControlStatusCounts> =
  {
    failing: 'failing',
    incomplete: 'incomplete',
    'not-evaluated': 'notEvaluated',
    'not-covered': 'notCovered',
    'not-applicable': 'notApplicable',
    passing: 'passing',
  };

/** Nothing, rather than an error, for users who may not see any findings. */
export const ifAllowed = <T>(result: Promise<T>): Promise<T | undefined> =>
  result.catch(error => {
    if (ResponseError.is(error) && error.statusCode === 403) {
      return undefined;
    }
    throw error;
  });

/**
 * How a policy does on the entities it applies to, in a few words. With
 * `isLimited` there may be more than the user can see.
 */
export function describeEntities(
  counts: PolicyStatusCounts,
  isLimited = false,
): string {
  const { pass, fail, exempt, error, stale, notEvaluated } = counts;
  const total = pass + fail + exempt + error + stale + notEvaluated;
  if (total === 0) {
    return isLimited
      ? 'Applies to no entities that you may see'
      : 'Applies to no entities';
  }
  if (notEvaluated === total) {
    return `No results for ${countOf(total, 'entity', 'entities')}`;
  }
  const parts: Array<[count: number, what: string]> = [
    [fail, 'fail'],
    [error, 'could not be checked'],
    [stale, 'out of date'],
    [notEvaluated, 'not evaluated'],
    [exempt, 'exempt'],
    [pass, 'pass'],
  ];
  const found = parts
    .filter(([count]) => count > 0)
    .map(([count, what]) => `${count} ${what}`)
    .join(', ');
  return `Of ${countOf(total, 'entity', 'entities')}: ${found}`;
}
