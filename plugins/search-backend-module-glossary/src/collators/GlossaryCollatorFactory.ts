import { AuthService, DiscoveryService } from '@backstage/backend-plugin-api';
import { ResponseError } from '@backstage/errors';
import {
  DocumentCollatorFactory,
  IndexableDocument,
} from '@backstage/plugin-search-common';
import {
  DefaultApiClient,
  GLOSSARY_PLUGIN_ID,
  GLOSSARY_TERM_RESOURCE_TYPE,
  GlossaryTerm,
  definitionPreview,
  glossaryTermReadPermission,
  markdownToPlainText,
} from '@beverts312/backstage-plugin-glossary-common';
import { Readable } from 'node:stream';

/** The search document type of glossary terms. */
export const GLOSSARY_SEARCH_TYPE = GLOSSARY_TERM_RESOURCE_TYPE;

/**
 * A glossary term in the search index.
 *
 * @public
 */
export interface GlossaryTermDocument extends IndexableDocument {
  /** The term's own name; `title` adds its acronyms. */
  name: string;
  /** The term's slug, as in `/glossary/:slug`. */
  slug: string;
  /** The term's acronyms, such as `SLO`. */
  acronyms: string[];
  /** The term's other names. */
  synonyms: string[];
  /** The first line of the definition as plain text. */
  summary: string;
  /** The user or group that owns the term. */
  ownerRef: string;
}

/** How many terms to fetch per request; the API's maximum. */
const PAGE_SIZE = 500;

/** Turns a term into its search document. */
export function toDocument(term: GlossaryTerm): GlossaryTermDocument {
  const acronyms = term.aliases
    .filter(alias => alias.kind === 'acronym')
    .map(alias => alias.alias);
  const synonyms = term.aliases
    .filter(alias => alias.kind !== 'acronym')
    .map(alias => alias.alias);
  return {
    // Acronyms go in the title, which the Postgres engine weights above the
    // text, so a search for `SLO` ranks its term above terms that only
    // mention it.
    title: acronyms.length
      ? `${term.name} (${acronyms.join(', ')})`
      : term.name,
    // All names, then the plain definition. Repeating the acronyms here
    // helps engines that weight every field the same, such as Lunr.
    text: [...acronyms, ...synonyms, markdownToPlainText(term.definition)]
      .filter(Boolean)
      .join('\n'),
    location: `/glossary/${encodeURIComponent(term.slug)}`,
    authorization: { resourceRef: term.id },
    name: term.name,
    slug: term.slug,
    acronyms,
    synonyms,
    summary: definitionPreview(term.definition),
    ownerRef: term.ownerRef,
  };
}

/**
 * Collates glossary terms for the search index. Terms are read with the
 * search backend's own credentials, so every term is indexed; each document
 * carries the term's id, so the search backend only shows a user the terms
 * they may read.
 *
 * @public
 */
export class GlossaryCollatorFactory implements DocumentCollatorFactory {
  readonly type = GLOSSARY_SEARCH_TYPE;
  readonly visibilityPermission = glossaryTermReadPermission;

  private readonly auth: AuthService;
  private readonly client: DefaultApiClient;

  constructor(options: {
    auth: AuthService;
    discovery: DiscoveryService;
    fetch?: typeof fetch;
  }) {
    this.auth = options.auth;
    this.client = new DefaultApiClient({
      discoveryApi: options.discovery,
      fetchApi: { fetch: options.fetch ?? fetch },
    });
  }

  async getCollator(): Promise<Readable> {
    return Readable.from(this.execute());
  }

  private async *execute(): AsyncGenerator<GlossaryTermDocument> {
    const { token } = await this.auth.getPluginRequestToken({
      onBehalfOf: await this.auth.getOwnServiceCredentials(),
      targetPluginId: GLOSSARY_PLUGIN_ID,
    });

    let offset = 0;
    for (;;) {
      const response = await this.client.listTerms(
        { query: { limit: PAGE_SIZE, offset } },
        { token },
      );
      if (!response.ok) {
        throw await ResponseError.fromResponse(response as Response);
      }
      const page = await response.json();
      for (const term of page.items) {
        yield toDocument(term);
      }
      offset += page.items.length;
      if (page.items.length === 0 || offset >= page.totalCount) {
        return;
      }
    }
  }
}
