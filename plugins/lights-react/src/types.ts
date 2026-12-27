/**
 * What to tell users when something is wrong, in the words of the lights'
 * system.
 *
 * @public
 */
export interface LightTexts {
  /** Why one light can't be controlled when it is not reachable. */
  unreachable: string;
  /** Shown for a 503: the system the lights are on can't be used now. */
  offline: { title: string; description: string };
  /** Shown for a 404. */
  notFound: { title: string; description: string };
}
