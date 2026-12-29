import {
  bundleFrameworkSchema,
  BundlePolicy,
  bundlePolicySchema,
  MAX_BUNDLE_FRAMEWORKS,
  MAX_BUNDLE_POLICIES,
  normalizePolicyId,
  POLICY_BUNDLE_VERSION,
  PolicyImportError,
} from '@beverts312/backstage-plugin-security-common';
import { parse } from 'yaml';
import { z } from 'zod';
import { ParsedFramework } from '../frameworks/planFrameworks';

/** A policy of a bundle, with its place in it, starting at 1. */
export interface ParsedPolicy {
  position: number;
  policy: BundlePolicy;
}

const bundleSchema = z
  .strictObject({
    version: z.literal(POLICY_BUNDLE_VERSION, {
      message: `Must be ${POLICY_BUNDLE_VERSION}`,
    }),
    policies: z.array(z.unknown()).max(MAX_BUNDLE_POLICIES).default([]),
    frameworks: z.array(z.unknown()).max(MAX_BUNDLE_FRAMEWORKS).default([]),
  })
  .refine(b => b.policies.length + b.frameworks.length > 0, {
    path: ['policies'],
    message: 'There are no policies or frameworks',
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

/** Validates each item of a list by itself, so that every problem is found. */
function parseItems<T>(
  items: unknown[],
  schema: z.ZodType<T>,
  what: string,
): {
  parsed: Array<{ position: number; value: T }>;
  errors: PolicyImportError[];
} {
  const parsed: Array<{ position: number; value: T }> = [];
  const errors: PolicyImportError[] = [];
  const positions = new Map<string, number>();
  items.forEach((item, index) => {
    const position = index + 1;
    const given = (item as { id?: unknown } | null)?.id;
    const id = typeof given === 'string' ? given : undefined;
    const at = { position, ...(id !== undefined && { id }) };

    const earlier = id && positions.get(normalizePolicyId(id));
    if (id && earlier) {
      errors.push({
        ...at,
        field: 'id',
        message: `Is the same as that of ${what} number ${earlier}`,
      });
    } else if (id) {
      positions.set(normalizePolicyId(id), position);
    }
    const result = schema.safeParse(item);
    if (!result.success) {
      errors.push(...errorsOf(result.error).map(e => ({ ...at, ...e })));
    } else if (!earlier) {
      parsed.push({ position, value: result.data });
    }
  });
  return { parsed, errors };
}

/**
 * Reads a JSON or YAML bundle. Policies and frameworks with a problem are left
 * out, and every problem is in `errors`.
 */
export function parseBundle(text: string): {
  policies: ParsedPolicy[];
  frameworks: ParsedFramework[];
  errors: PolicyImportError[];
} {
  const nothing = { policies: [], frameworks: [] };
  let value: unknown;
  try {
    value = parseText(text);
  } catch (error) {
    const message = `Is neither JSON nor YAML: ${(error as Error).message}`;
    return { ...nothing, errors: [{ message }] };
  }
  const bundle = bundleSchema.safeParse(value);
  if (!bundle.success) {
    return { ...nothing, errors: errorsOf(bundle.error) };
  }
  const { data } = bundle;
  const policies = parseItems(data.policies, bundlePolicySchema, 'policy');
  const frameworks = parseItems(
    data.frameworks,
    bundleFrameworkSchema,
    'framework',
  );
  return {
    policies: policies.parsed.map(({ position, value: policy }) => ({
      position,
      policy,
    })),
    frameworks: frameworks.parsed.map(({ position, value: framework }) => ({
      position,
      framework,
    })),
    errors: [
      ...policies.errors,
      ...frameworks.errors.map(error => ({ ...error, isFramework: true })),
    ],
  };
}
