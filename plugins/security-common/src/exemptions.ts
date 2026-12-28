import { z } from 'zod';

const timestamp = z.iso
  .datetime({ offset: true })
  .transform(value => new Date(value));

/**
 * Validates why something is done with an exemption.
 *
 * @public
 */
export const exemptionCommentSchema = z
  .string()
  .trim()
  .min(1, 'Must not be blank')
  .max(2000);

/**
 * Validates a request for an exemption. Matches the OpenAPI
 * `RequestExemptionRequest` schema and adds what that can't express: either a
 * policy or a vulnerability, a comment that isn't blank, and an end after the
 * start. The timestamps become dates.
 *
 * The backend checks the rest, such as whether it ends in time.
 *
 * @public
 */
export const exemptionRequestSchema = z
  .strictObject({
    entityRef: z.string().trim().min(1).max(500),
    policyId: z.string().trim().min(1).max(200).optional(),
    vulnerabilityId: z.string().trim().min(1).max(100).optional(),
    reason: z.enum([
      'accepted-risk',
      'to-be-decommissioned',
      'proof-of-concept',
      'false-positive',
      'other',
    ]),
    comment: exemptionCommentSchema,
    startsAt: timestamp.optional(),
    endsAt: timestamp,
  })
  .refine(
    ({ policyId, vulnerabilityId }) =>
      (policyId === undefined) !== (vulnerabilityId === undefined),
    { message: 'Give either a policyId or a vulnerabilityId' },
  )
  .refine(({ startsAt, endsAt }) => !startsAt || startsAt < endsAt, {
    path: ['endsAt'],
    message: 'Must be after startsAt',
  });
