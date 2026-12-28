import { z } from 'zod';

/**
 * The severities of vulnerabilities, worst first.
 *
 * @public
 */
export const VULNERABILITY_SEVERITIES = [
  'critical',
  'high',
  'medium',
  'low',
  'unknown',
] as const;

const text = (maxLength: number) =>
  z.string().trim().min(1, 'Must not be blank').max(maxLength);

const subject = text(500).optional();

const policyResultSchema = z.strictObject({
  id: text(200),
  result: z.enum(['pass', 'fail', 'error']),
  subject,
  message: z.string().trim().max(2000).optional(),
});

const vulnerabilitySchema = z.strictObject({
  id: text(100).regex(/^\S+$/, 'Must not contain spaces'),
  aliases: z
    .array(
      z
        .string()
        .trim()
        .regex(/^(CVE-\d{4}-\d{4,}|GHSA(-[0-9a-z]{4}){3})$/i, {
          message: 'Must be a CVE or GHSA ID',
        }),
    )
    .max(20)
    .default([]),
  severity: z.enum(VULNERABILITY_SEVERITIES),
  cvss: z.number().min(0).max(10).optional(),
  summary: z.string().trim().max(2000).optional(),
  links: z
    .array(z.url({ protocol: /^https?$/ }).max(1000))
    .max(10)
    .default([]),
  package: text(300),
  installed: text(200).optional(),
  fixed: text(200).optional(),
  subject,
});

/**
 * Validates a report. Matches the OpenAPI `CreateReportRequest` schema and adds
 * what that can't express, such as that only a failed report has an `error`,
 * and has no results.
 *
 * @public
 */
export const reportSchema = z
  .strictObject({
    target: z.union(
      [
        z.strictObject({ entityRef: text(500) }),
        z.strictObject({ externalId: text(200) }),
        z.strictObject({ githubRepo: text(200) }),
      ],
      { error: 'Must have one of entityRef, externalId and githubRepo' },
    ),
    scope: text(200),
    status: z.enum(['succeeded', 'failed']),
    error: text(2000).optional(),
    completedAt: z.iso
      .datetime({ offset: true })
      .transform(value => new Date(value)),
    commit: text(100).optional(),
    policies: z.array(policyResultSchema).max(10_000).default([]),
    vulnerabilities: z.array(vulnerabilitySchema).max(10_000).default([]),
  })
  .superRefine((report, ctx) => {
    const failed = report.status === 'failed';
    if (failed !== (report.error !== undefined)) {
      ctx.addIssue({
        code: 'custom',
        path: ['error'],
        message: failed
          ? 'A failed report must say why'
          : 'Only a failed report has an error',
      });
    }
    for (const field of ['policies', 'vulnerabilities'] as const) {
      if (failed && report[field].length > 0) {
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: 'A failed report has no results',
        });
      }
    }
  });
