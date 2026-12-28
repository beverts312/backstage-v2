import {
  BundlePolicy,
  bundlePolicySchema,
  MAX_BUNDLE_POLICIES,
  normalizePolicyId,
  POLICY_BUNDLE_VERSION,
  PolicyImportError,
} from '@beverts312/backstage-plugin-security-common';
import { parse } from 'yaml';
import { z } from 'zod';

/** A policy of a bundle, with its place in it, starting at 1. */
export interface ParsedPolicy {
  position: number;
  policy: BundlePolicy;
}

const bundleSchema = z.strictObject({
  version: z.literal(POLICY_BUNDLE_VERSION, {
    message: `Must be ${POLICY_BUNDLE_VERSION}`,
  }),
  policies: z.array(z.unknown()).min(1).max(MAX_BUNDLE_POLICIES),
});

/** YAML can have JSON in it, but its parser is much slower. */
function parseText(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return parse(text);
  }
}

function errorsOf(error: z.ZodError): PolicyImportError[] {
  return error.issues.map(({ path, message }) => ({
    ...(path.length > 0 && { field: path.join('.') }),
    message,
  }));
}

/**
 * Reads a JSON or YAML bundle. Policies with a problem are left out, and every
 * problem is in `errors`.
 */
export function parseBundle(text: string): {
  policies: ParsedPolicy[];
  errors: PolicyImportError[];
} {
  let value: unknown;
  try {
    value = parseText(text);
  } catch (error) {
    const message = `Is neither JSON nor YAML: ${(error as Error).message}`;
    return { policies: [], errors: [{ message }] };
  }
  const bundle = bundleSchema.safeParse(value);
  if (!bundle.success) {
    return { policies: [], errors: errorsOf(bundle.error) };
  }

  const policies: ParsedPolicy[] = [];
  const errors: PolicyImportError[] = [];
  const positions = new Map<string, number>();
  bundle.data.policies.forEach((item, index) => {
    const position = index + 1;
    const given = (item as { id?: unknown } | null)?.id;
    const id = typeof given === 'string' ? given : undefined;
    const at = { position, ...(id !== undefined && { id }) };

    const earlier = id && positions.get(normalizePolicyId(id));
    if (id && earlier) {
      errors.push({
        ...at,
        field: 'id',
        message: `Is the same as that of policy number ${earlier}`,
      });
    } else if (id) {
      positions.set(normalizePolicyId(id), position);
    }
    const parsed = bundlePolicySchema.safeParse(item);
    if (!parsed.success) {
      errors.push(...errorsOf(parsed.error).map(e => ({ ...at, ...e })));
    } else if (!earlier) {
      policies.push({ position, policy: parsed.data });
    }
  });
  return { policies, errors };
}
