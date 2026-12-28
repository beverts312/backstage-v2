import { InputError } from '@backstage/errors';
import type { ActionContext } from '@backstage/plugin-scaffolder-node';
import {
  SearchAttributePair,
  defineSearchAttributeKey,
} from '@temporalio/common';
import { TemporalScaffolderConfig } from './config';

/** Memo keys with this prefix are only set here. */
const MEMO_PREFIX = 'backstage.';

const INITIATED_BY = defineSearchAttributeKey(
  'BackstageInitiatedBy',
  'KEYWORD',
);
const TEMPLATE = defineSearchAttributeKey('BackstageTemplate', 'KEYWORD');

/** Search attributes that a template may not set. */
const RESERVED_SEARCH_ATTRIBUTES: string[] = [INITIATED_BY.name, TEMPLATE.name];

/** The parts of a scaffolder action's context that say who runs it. */
export type AuditContext = Pick<
  ActionContext<any, any>,
  'task' | 'templateInfo' | 'user'
>;

export interface AuditFields {
  memo: Record<string, unknown>;
  typedSearchAttributes: SearchAttributePair[];
}

/**
 * What to start a workflow with, to record who started it and from where. A
 * template can add its own memo, but can't set or replace these fields.
 */
export function auditFields(
  config: Pick<TemporalScaffolderConfig, 'auditSearchAttributes'>,
  ctx: AuditContext,
  memo: Record<string, unknown> = {},
): AuditFields {
  const reserved = Object.keys(memo).find(key => key.startsWith(MEMO_PREFIX));
  if (reserved !== undefined) {
    throw new InputError(
      `The memo key '${reserved}' is reserved: keys can't start with '${MEMO_PREFIX}'`,
    );
  }
  // Not set for a task that a service started.
  const initiatedBy = ctx.user?.ref;
  const template = ctx.templateInfo?.entityRef;

  const typedSearchAttributes: SearchAttributePair[] = [];
  if (config.auditSearchAttributes) {
    if (initiatedBy) {
      typedSearchAttributes.push({ key: INITIATED_BY, value: initiatedBy });
    }
    if (template) {
      typedSearchAttributes.push({ key: TEMPLATE, value: template });
    }
  }
  return {
    memo: {
      ...memo,
      [`${MEMO_PREFIX}taskId`]: ctx.task.id,
      ...(initiatedBy ? { [`${MEMO_PREFIX}initiatedBy`]: initiatedBy } : {}),
      ...(template ? { [`${MEMO_PREFIX}template`]: template } : {}),
    },
    typedSearchAttributes,
  };
}

/** Refuses search attributes from a template that only Backstage may set. */
export function assertSearchAttributesAllowed(names: string[]): void {
  const reserved = names.find(name =>
    RESERVED_SEARCH_ATTRIBUTES.includes(name),
  );
  if (reserved !== undefined) {
    throw new InputError(`The search attribute '${reserved}' is reserved`);
  }
}
