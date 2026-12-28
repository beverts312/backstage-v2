import { z } from 'zod';
import { policyContentSchema, policyIdSchema } from './policies';

/**
 * Validates one policy of an import bundle: its ID, its content, and optionally
 * its state. Only `remediation` and `aliases` may be left out. In particular
 * there is no default severity, and a field that isn't known is refused.
 *
 * @public
 */
export const bundlePolicySchema = policyContentSchema.extend({
  id: policyIdSchema,
  remediation: policyContentSchema.shape.remediation.default(''),
  aliases: policyContentSchema.shape.aliases.default([]),
  state: z.enum(['draft', 'enabled', 'disabled', 'retired']).optional(),
});

/** One policy of an import bundle. @public */
export type BundlePolicy = z.output<typeof bundlePolicySchema>;

/** The version of the bundle format. @public */
export const POLICY_BUNDLE_VERSION = 1;

/** The most policies in one bundle. @public */
export const MAX_BUNDLE_POLICIES = 5000;
