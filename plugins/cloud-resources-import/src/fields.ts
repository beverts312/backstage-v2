/**
 * One rule of a `firewall` resource, as in its `rules[]` field.
 *
 * @public
 */
export interface FirewallRule {
  direction?: 'ingress' | 'egress';
  action?: 'allow' | 'deny';
  /** Such as `tcp`, or `all`. */
  protocol?: string;
  /** A port or a range, such as `443` or `8000-8100`. */
  ports?: string;
  cidrBlocks?: string[];
  description?: string;
}

const compare = (a: string, b: string) => (a < b ? -1 : Number(a > b));

/**
 * Firewall rules in one form and order, without duplicates, so the order a
 * vendor's API returns them in never changes a file. Undefined when there are
 * none.
 *
 * @public
 */
export function normalizeFirewallRules(
  rules: Iterable<FirewallRule>,
): FirewallRule[] | undefined {
  const byText = new Map<string, FirewallRule>();
  for (const rule of rules) {
    const cidrBlocks = [...new Set(rule.cidrBlocks ?? [])].sort(compare);
    const description = rule.description?.trim();
    const normal: FirewallRule = {
      ...(rule.direction ? { direction: rule.direction } : {}),
      ...(rule.action ? { action: rule.action } : {}),
      ...(rule.protocol ? { protocol: rule.protocol.toLowerCase() } : {}),
      ...(rule.ports ? { ports: rule.ports } : {}),
      ...(cidrBlocks.length ? { cidrBlocks } : {}),
      ...(description ? { description } : {}),
    };
    byText.set(JSON.stringify(normal), normal);
  }
  const sorted = [...byText]
    .sort(([a], [b]) => compare(a, b))
    .map(([, rule]) => rule);
  return sorted.length ? sorted : undefined;
}

/**
 * A container image without its tag or digest, which change on every deploy.
 *
 * @public
 */
export const imageRepository = (image?: string): string | undefined =>
  image?.replace(/@.*$/, '').replace(/:[^/:]*$/, '') || undefined;
