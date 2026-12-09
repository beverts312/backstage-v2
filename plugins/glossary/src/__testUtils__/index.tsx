import { renderTestApp } from '@backstage/frontend-test-utils';
import { convertLegacyRouteRef } from '@backstage/core-compat-api';
import { entityRouteRef } from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import {
  GlossaryTerm,
  TermRevision,
} from '@internal/backstage-plugin-glossary-common';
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
  };
}

/**
 * Renders the glossary plugin in a test app at `path`, with the given
 * glossary API and a catalog holding two groups.
 */
export function renderGlossary(path: string, api: GlossaryApi) {
  return renderTestApp({
    features: [glossaryPlugin],
    initialRouteEntries: [path],
    // Entity links go to the catalog, which the real app installs.
    mountedRoutes: {
      '/catalog/:namespace/:kind/:name': convertLegacyRouteRef(entityRouteRef),
    },
    apis: [
      [glossaryApiRef, api],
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
        ],
      }),
    ],
  });
}
