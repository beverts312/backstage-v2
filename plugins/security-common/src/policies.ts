import { z } from 'zod';
import { SECURITY_ENTITY_KINDS } from './constants';
import type { PolicyState } from './schema/openapi';

/**
 * A policy ID or alias as it is compared with others: IDs and aliases are
 * unique across all policies, ignoring case.
 *
 * @public
 */
export function normalizePolicyId(id: string): string {
  return id.trim().toLowerCase();
}

/**
 * The states that a policy can change to from each state. A policy that has been
 * in use can't be a draft again, and a retired one comes back as disabled.
 *
 * @public
 */
export const POLICY_STATE_CHANGES: Record<PolicyState, PolicyState[]> = {
  draft: ['enabled', 'disabled', 'retired'],
  enabled: ['disabled', 'retired'],
  disabled: ['enabled', 'retired'],
  retired: ['disabled'],
};

/**
 * Whether results that are reported for a policy in this state are recorded.
 *
 * @public
 */
export function policyAcceptsResults(state: PolicyState): boolean {
  return state !== 'retired';
}

/**
 * Validates the ID of a new policy.
 *
 * @public
 */
export const policyIdSchema = z
  .string()
  .max(200)
  .regex(/^[A-Za-z0-9][\w.:-]*$/, {
    message:
      "Must start with a letter or digit, and have only letters, digits, '.', '_', ':' and '-'",
  });

const text = (maxLength: number) =>
  z.string().trim().min(1, 'Must not be blank').max(maxLength);

const markdown = z.string().max(20_000);

const targetSchema = z
  .strictObject({
    kind: z.enum(SECURITY_ENTITY_KINDS),
    type: text(100).toLowerCase().optional(),
    vendor: text(100).toLowerCase().optional(),
  })
  .refine(target => !target.vendor || target.kind === 'Resource', {
    path: ['vendor'],
    message: 'Only a Resource has a vendor',
  });

/** Adds an issue for each value that is the same as an earlier one. */
function refuseDuplicates(
  values: string[],
  ctx: z.RefinementCtx,
  message: string,
) {
  const seen = new Set<string>();
  values.forEach((value, index) => {
    if (seen.has(value)) {
      ctx.addIssue({ code: 'custom', path: [index], message });
    }
    seen.add(value);
  });
}

/**
 * Validates the content of a policy. Matches the OpenAPI `PolicyContent` schema
 * and adds what that can't express: texts that aren't blank, a vendor only for
 * resources, and no duplicate targets or aliases. The types and vendors of
 * targets are made lower case, as the catalog ignores case.
 *
 * The backend checks that no other policy has the aliases.
 *
 * @public
 */
export const policyContentSchema = z.strictObject({
  name: text(200),
  category: text(100),
  severity: z.enum(['critical', 'high', 'medium', 'low']),
  description: markdown.refine(value => value.trim() !== '', {
    message: 'Must not be blank',
  }),
  remediation: markdown,
  targets: z
    .array(targetSchema)
    .min(1)
    .max(50)
    .superRefine((targets, ctx) =>
      refuseDuplicates(
        targets.map(({ kind, type, vendor }) =>
          JSON.stringify([kind, type, vendor]),
        ),
        ctx,
        'Is the same as another target',
      ),
    ),
  aliases: z
    .array(
      text(200).refine(value => !/\s/.test(value), {
        message: 'Must not contain spaces',
      }),
    )
    .max(100)
    .superRefine((aliases, ctx) =>
      refuseDuplicates(
        aliases.map(normalizePolicyId),
        ctx,
        'Is the same as another alias',
      ),
    ),
});
