import { ResponseError } from '@backstage/errors';
import { RelatedTermRef } from '@beverts312/backstage-plugin-glossary-common';

/** Why a write was refused with a 409, as far as the form needs to know. */
export type Conflict =
  /** A name or alias is already used by another term. */
  | { kind: 'name'; alias: string; conflictingTerm: RelatedTermRef }
  /** The term changed since the revision the edit started from. */
  | { kind: 'stale'; message: string }
  /** The author already has an open change request for the term. */
  | { kind: 'duplicate-request'; message: string }
  /** Any other conflict, such as a request that is no longer open. */
  | { kind: 'other'; message: string };

/** Describes a 409 from the glossary backend, or returns undefined. */
export function conflictOf(error: unknown): Conflict | undefined {
  if (!(error instanceof ResponseError) || error.statusCode !== 409) {
    return undefined;
  }
  const body = error.body as typeof error.body & {
    conflictingTerm?: RelatedTermRef;
    conflictingAlias?: string;
  };
  const message = body.error?.message ?? error.message;
  if (body.conflictingTerm) {
    return {
      kind: 'name',
      alias: body.conflictingAlias ?? '',
      conflictingTerm: body.conflictingTerm,
    };
  }
  if (/has changed since revision/i.test(message)) {
    return { kind: 'stale', message };
  }
  if (/already have an open change request/i.test(message)) {
    return { kind: 'duplicate-request', message };
  }
  return { kind: 'other', message };
}

/** The backend's own message for an error, or the error's message. */
export function errorMessage(error: unknown): string {
  if (error instanceof ResponseError) {
    return error.body.error?.message || error.message;
  }
  return error instanceof Error ? error.message : String(error);
}
