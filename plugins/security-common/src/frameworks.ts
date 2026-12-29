import { z } from 'zod';
import { normalizePolicyId, policyIdSchema } from './policies';

/** The most controls that a framework can have. @public */
export const MAX_FRAMEWORK_CONTROLS = 2000;

const text = (maxLength: number) =>
  z.string().trim().min(1, 'Must not be blank').max(maxLength);

const refuseDuplicates =
  <T>(idOf: (item: T) => string, path: string[], message: string) =>
  (items: T[], ctx: z.RefinementCtx) => {
    const seen = new Set<string>();
    items.forEach((item, index) => {
      const id = normalizePolicyId(idOf(item));
      if (seen.has(id)) {
        ctx.addIssue({ code: 'custom', path: [index, ...path], message });
      }
      seen.add(id);
    });
  };

/** Validates the ID of a new framework. @public */
export const frameworkIdSchema = policyIdSchema;

/**
 * Validates a control of a framework. Its ID can have spaces and brackets, as
 * those of some frameworks do. `policies` has IDs or aliases of policies.
 *
 * @public
 */
export const frameworkControlSchema = z.strictObject({
  id: text(100),
  name: text(500),
  description: z.string().max(5000),
  policies: z
    .array(text(200))
    .max(2000)
    .superRefine(
      refuseDuplicates(id => id, [], 'Is the same as another policy'),
    ),
});

/**
 * Validates the content of a framework. Matches the OpenAPI `FrameworkContent`
 * schema and adds what that can't express: texts that aren't blank, and no
 * duplicate controls or policies. The backend checks that the policies exist.
 *
 * @public
 */
export const frameworkContentSchema = z.strictObject({
  name: text(200),
  version: text(50).optional(),
  description: z.string().max(20_000),
  controls: z
    .array(frameworkControlSchema)
    .max(MAX_FRAMEWORK_CONTROLS)
    .superRefine(
      refuseDuplicates(
        ({ id }) => id,
        ['id'],
        'Is the same as that of another control',
      ),
    ),
});

const collator = new Intl.Collator('en', { numeric: true });

/**
 * Sorts the IDs of controls as people do: `CC6.2` goes before `CC6.10`.
 *
 * @public
 */
export const compareControlIds = (a: string, b: string): number =>
  collator.compare(a, b);
