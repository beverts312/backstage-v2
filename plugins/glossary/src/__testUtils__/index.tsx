import { mockApis, renderTestApp } from '@backstage/frontend-test-utils';
import userEvent from '@testing-library/user-event';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { ResponseError } from '@backstage/errors';
import { convertLegacyRouteRef } from '@backstage/core-compat-api';
import { entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import {
  ChangeRequest,
  GlossaryTerm,
  TermRevision,
} from '@beverts312/backstage-plugin-glossary-common';
import { GlossaryApi, glossaryApiRef } from '../api';
import { glossaryPlugin } from '../plugin';

/** A term with defaults for every field. */
export function makeTerm(overrides: Partial<GlossaryTerm> = {}): GlossaryTerm {
  const slug = overrides.slug ?? 'service-level-objective';
  return {
    id: `id-${slug}`,
    slug,
    name: 'Service Level Objective',
    definition: 'A **target** value for a service level indicator.',
    aliases: [
      { alias: 'SLO', kind: 'acronym' },
      { alias: 'Reliability target', kind: 'synonym' },
    ],
    relatedTerms: [],
    ownerRef: 'group:default/sre',
    currentRevisionId: `rev-${slug}`,
    createdBy: 'user:default/alice',
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-11-02T10:00:00.000Z',
    ...overrides,
  };
}

/** A revision with defaults for every field. */
export function makeRevision(
  term: GlossaryTerm,
  overrides: Partial<TermRevision> = {},
): TermRevision {
  return {
    id: term.currentRevisionId,
    termId: term.id,
    snapshot: {
      name: term.name,
      definition: term.definition,
      aliases: term.aliases,
      relatedTermIds: term.relatedTerms.map(r => r.id),
      ownerRef: term.ownerRef,
    },
    authorRef: 'user:default/alice',
    approvedBy: null,
    changeRequestId: null,
    createdAt: term.updatedAt,
    ...overrides,
  };
}

/** A change request with defaults for every field. */
export function makeChangeRequest(
  overrides: Partial<ChangeRequest> = {},
): ChangeRequest {
  return {
    id: 'cr-1',
    termId: null,
    action: 'create',
    proposed: {
      name: 'Error Budget',
      definition: 'How much **unreliability** a service may have.',
      aliases: [],
      relatedTermIds: [],
      ownerRef: 'group:default/sre',
    },
    baseRevisionId: null,
    status: 'open',
    authorRef: 'user:default/guest',
    comment: null,
    reviewerRef: null,
    reviewComment: null,
    createdAt: '2026-11-03T10:00:00.000Z',
    updatedAt: '2026-11-03T10:00:00.000Z',
    ...overrides,
  };
}

/**
 * Enters text into a field in one input event. Typing key by key is slow
 * enough to time out on busy CI runners, and the forms don't react per key.
 */
export async function enterText(field: HTMLElement, text: string) {
  await userEvent.click(field);
  await userEvent.paste(text);
}

/** A 409 from the glossary backend, with `extra` fields in its body. */
export async function conflictError(
  message: string,
  extra: Record<string, unknown> = {},
): Promise<ResponseError> {
  return ResponseError.fromResponse(
    new Response(
      JSON.stringify({
        error: { name: 'ConflictError', message },
        request: { method: 'PUT', url: '/terms' },
        response: { statusCode: 409 },
        ...extra,
      }),
      { status: 409, headers: { 'Content-Type': 'application/json' } },
    ),
  );
}

/** A mocked glossary API; every method is a jest mock. */
export function mockGlossaryApi(): jest.Mocked<GlossaryApi> {
  return {
    listTerms: jest.fn<ReturnType<GlossaryApi['listTerms']>, any>(async () => ({
      items: [],
      totalCount: 0,
    })),
    getTerm: jest.fn(),
    listTermRevisions: jest.fn<
      ReturnType<GlossaryApi['listTermRevisions']>,
      any
    >(async () => ({ items: [], totalCount: 0 })),
    createTerm: jest.fn(),
    importTerms: jest.fn(),
    updateTerm: jest.fn(),
    deleteTerm: jest.fn<ReturnType<GlossaryApi['deleteTerm']>, any>(
      async () => {},
    ),
    createChangeRequest: jest.fn(),
    getChangeRequest: jest.fn(),
    withdrawChangeRequest: jest.fn(),
    listChangeRequests: jest.fn<
      ReturnType<GlossaryApi['listChangeRequests']>,
      any
    >(async () => ({ items: [], totalCount: 0 })),
    getTermRevision: jest.fn(),
    approveChangeRequest: jest.fn(),
    rejectChangeRequest: jest.fn(),
  };
}

/** Which glossary permissions the signed-in user has; all by default. */
export interface GlossaryTestOptions {
  /** Permission names to deny, such as `glossary.term.update`. */
  deny?: string[];
  userEntityRef?: string;
}

/**
 * Renders the glossary plugin in a test app at `path`, with the given
 * glossary API and a catalog holding two groups.
 */
export function renderGlossary(
  path: string,
  api: GlossaryApi,
  { deny = [], userEntityRef = 'user:default/guest' }: GlossaryTestOptions = {},
) {
  return renderTestApp({
    features: [glossaryPlugin],
    initialRouteEntries: [path],
    // Entity links go to the catalog, which the real app installs.
    mountedRoutes: {
      '/catalog/:namespace/:kind/:name': convertLegacyRouteRef(entityRouteRef),
    },
    apis: [
      [glossaryApiRef, api],
      mockApis.permission({
        authorize: request =>
          deny.includes(request.permission.name)
            ? AuthorizeResult.DENY
            : AuthorizeResult.ALLOW,
      }),
      mockApis.identity({ userEntityRef }),
      catalogApiMock({
        entities: [
          {
            apiVersion: 'backstage.io/v1alpha1',
            kind: 'Group',
            metadata: { name: 'sre', title: 'Site Reliability' },
            spec: { type: 'team', children: [] },
          },
          {
            apiVersion: 'backstage.io/v1alpha1',
            kind: 'Group',
            metadata: { name: 'platform' },
            spec: { type: 'team', children: [] },
          },
          {
            apiVersion: 'backstage.io/v1alpha1',
            kind: 'User',
            metadata: { name: 'guest' },
            spec: {},
          },
        ],
      }),
    ],
  });
}
