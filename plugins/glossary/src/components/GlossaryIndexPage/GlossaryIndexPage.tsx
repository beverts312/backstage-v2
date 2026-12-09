import {
  Content,
  EmptyState,
  Link,
  Progress,
  ResponseErrorPanel,
} from '@backstage/core-components';
import {
  useApi,
  useAppSearchParams,
  useRouteRef,
} from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { stringifyEntityRef } from '@backstage/catalog-model';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardBody,
  Flex,
  SearchField,
  Select,
  Text,
} from '@backstage/ui';
import {
  GlossaryTerm,
  definitionPreview,
} from '@beverts312/backstage-plugin-glossary-common';
import { useEffect, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { glossaryApiRef } from '../../api';
import {
  importRouteRef,
  newTermRouteRef,
  reviewsRouteRef,
  termRouteRef,
} from '../../routes';

import { useDebouncedValue } from '../useDebouncedValue';
import { useCreatePermissions } from '../usePermissions';

/** "New term" for those who may create terms, "Propose a term" otherwise. */
const NewTermButton = () => {
  const newTermRoute = useRouteRef(newTermRouteRef);
  const { loading, canCreate, canPropose } = useCreatePermissions();
  const href = newTermRoute?.();
  if (loading || !href || (!canCreate && !canPropose)) {
    return null;
  }
  return (
    <ButtonLink variant={canCreate ? 'primary' : 'secondary'} href={href}>
      {canCreate ? 'New term' : 'Propose a term'}
    </ButtonLink>
  );
};

/** A link to the CSV import, for those who may create terms. */
const ImportButton = () => {
  const importRoute = useRouteRef(importRouteRef);
  const { loading, canCreate } = useCreatePermissions();
  const href = importRoute?.();
  if (loading || !href || !canCreate) {
    return null;
  }
  return (
    <ButtonLink variant="secondary" href={href}>
      Import
    </ButtonLink>
  );
};

/**
 * A link to the review inbox, with the number of open requests the user may
 * review. Everyone sees it, since it also lists their own proposals.
 */
const ReviewsButton = () => {
  const glossaryApi = useApi(glossaryApiRef);
  const reviewsRoute = useRouteRef(reviewsRouteRef);
  const { value: count } = useAsync(
    async () =>
      (await glossaryApi.listChangeRequests({ reviewable: true, limit: 1 }))
        .totalCount,
    [glossaryApi],
  );
  const href = reviewsRoute?.();
  if (!href) {
    return null;
  }
  return (
    <ButtonLink
      variant="secondary"
      href={href}
      aria-label={count ? `Reviews, ${count} awaiting your review` : 'Reviews'}
    >
      <Flex align="center" gap="2">
        Reviews
        {!!count && <Badge>{count}</Badge>}
      </Flex>
    </ButtonLink>
  );
};

/** How many terms a page of the index shows. */
export const PAGE_SIZE = 50;

/** How long the search box waits for typing to stop, in milliseconds. */
export const SEARCH_DEBOUNCE_MS = 300;

const LETTERS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '#'];

/** Lists the groups in the catalog, as options for the owner filter. */
function useOwnerOptions() {
  const catalogApi = useApi(catalogApiRef);
  const { value } = useAsync(async () => {
    const { items } = await catalogApi.getEntities({
      filter: { kind: 'Group' },
      fields: ['kind', 'metadata.namespace', 'metadata.name', 'metadata.title'],
    });
    return items
      .map(group => ({
        id: stringifyEntityRef(group),
        label: group.metadata.title ?? group.metadata.name,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [catalogApi]);
  return value ?? [];
}

const TermCard = ({ term }: { term: GlossaryTerm }) => {
  const termRoute = useRouteRef(termRouteRef);
  const acronyms = term.aliases
    .filter(alias => alias.kind === 'acronym')
    .map(alias => alias.alias);
  return (
    <Card>
      <CardBody>
        <Flex direction="column" gap="1">
          <Flex gap="2" align="baseline">
            <Text variant="title-x-small" weight="bold">
              <Link to={termRoute?.({ slug: term.slug }) ?? term.slug}>
                {term.name}
              </Link>
            </Text>
            {acronyms.length > 0 && (
              <Text variant="body-small" color="secondary">
                {acronyms.join(', ')}
              </Text>
            )}
          </Flex>
          <Text variant="body-medium" color="secondary">
            {definitionPreview(term.definition)}
          </Text>
        </Flex>
      </CardBody>
    </Card>
  );
};

/**
 * The glossary index: searchable, by letter and by owner. The filters are
 * kept in the URL, so a filtered list can be shared.
 */
export const GlossaryIndexPage = () => {
  const glossaryApi = useApi(glossaryApiRef);
  const [params, setParams] = useAppSearchParams();
  const q = params.get('q') ?? '';
  const letter = params.get('letter') ?? '';
  const ownerRef = params.get('owner') ?? '';
  const page = Math.max(0, Number(params.get('page') ?? 0) || 0);

  const update = (changes: Record<string, string | undefined>) => {
    setParams(
      current => {
        const next = new URLSearchParams(current);
        for (const [key, value] of Object.entries(changes)) {
          if (value) {
            next.set(key, value);
          } else {
            next.delete(key);
          }
        }
        if (!('page' in changes)) {
          next.delete('page');
        }
        return next;
      },
      { replace: true },
    );
  };

  const [search, setSearch] = useState(q);
  const debouncedSearch = useDebouncedValue(search, SEARCH_DEBOUNCE_MS);
  useEffect(() => {
    if (debouncedSearch.trim() !== q) {
      update({ q: debouncedSearch.trim() || undefined });
    }
    // Only a settled change in the search box updates the URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const owners = useOwnerOptions();

  const { value, loading, error } = useAsync(
    () =>
      glossaryApi.listTerms({
        q: q || undefined,
        letter: letter || undefined,
        ownerRef: ownerRef || undefined,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      }),
    [glossaryApi, q, letter, ownerRef, page],
  );

  const filtered = Boolean(q || letter || ownerRef);
  const first = page * PAGE_SIZE + 1;
  const last = page * PAGE_SIZE + (value?.items.length ?? 0);

  let body;
  if (error) {
    body = <ResponseErrorPanel error={error} />;
  } else if (loading || !value) {
    body = <Progress />;
  } else if (value.items.length === 0) {
    body = filtered ? (
      <EmptyState
        missing="data"
        title="No matching terms"
        description="Try a different search, letter or owner."
      />
    ) : (
      <EmptyState
        missing="content"
        title="No terms yet"
        description="Glossary terms and their definitions will appear here."
      />
    );
  } else {
    body = (
      <Flex direction="column" gap="3">
        <Text variant="body-small" color="secondary">
          {value.totalCount === 1
            ? '1 term'
            : `Showing ${first}–${last} of ${value.totalCount} terms`}
        </Text>
        <Flex direction="column" gap="2" role="list" aria-label="Terms">
          {value.items.map(term => (
            <div role="listitem" key={term.id}>
              <TermCard term={term} />
            </div>
          ))}
        </Flex>
        {value.totalCount > PAGE_SIZE && (
          <Flex gap="2" justify="end">
            <Button
              variant="secondary"
              isDisabled={page === 0}
              onPress={() => update({ page: String(page - 1) })}
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              isDisabled={last >= value.totalCount}
              onPress={() => update({ page: String(page + 1) })}
            >
              Next
            </Button>
          </Flex>
        )}
      </Flex>
    );
  }

  return (
    <Content>
      <Flex direction="column" gap="4">
        <Flex gap="3" align="end">
          <SearchField
            label="Search"
            placeholder="Search names, acronyms and definitions"
            value={search}
            onChange={setSearch}
            style={{ flexGrow: 1 }}
          />
          <Select
            label="Owner"
            selectedKey={ownerRef}
            onSelectionChange={key =>
              update({ owner: key ? String(key) : undefined })
            }
            options={[{ id: '', label: 'Any owner' }, ...owners]}
          />
          <ReviewsButton />
          <ImportButton />
          <NewTermButton />
        </Flex>
        <Flex gap="1" role="group" aria-label="First letter">
          <Button
            size="small"
            variant={letter ? 'tertiary' : 'primary'}
            aria-pressed={!letter}
            onPress={() => update({ letter: undefined })}
          >
            All
          </Button>
          {LETTERS.map(l => (
            <Button
              key={l}
              size="small"
              variant={letter === l.toLowerCase() ? 'primary' : 'tertiary'}
              aria-pressed={letter === l.toLowerCase()}
              aria-label={l === '#' ? 'Other' : l}
              onPress={() => update({ letter: l.toLowerCase() })}
            >
              {l}
            </Button>
          ))}
        </Flex>
        {body}
      </Flex>
    </Content>
  );
};
