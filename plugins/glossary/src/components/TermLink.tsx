import { Link } from '@backstage/core-components';
import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { Text } from '@backstage/ui';
import { GlossaryTerm } from '@beverts312/backstage-plugin-glossary-common';
import useAsync from 'react-use/esm/useAsync';
import { glossaryApiRef } from '../api';
import { termRouteRef } from '../routes';

/**
 * Fetches a term by id. `value` is undefined while loading, and also if the
 * term is gone or hidden; `loading` tells the two apart.
 */
export function useTermById(termId: string | null | undefined) {
  const glossaryApi = useApi(glossaryApiRef);
  return useAsync(
    async () =>
      termId ? glossaryApi.getTerm(termId).catch(() => undefined) : undefined,
    [glossaryApi, termId],
  );
}

/** A link to a term's page. */
export const TermLink = ({
  term,
}: {
  term: Pick<GlossaryTerm, 'slug' | 'name'>;
}) => {
  const termRoute = useRouteRef(termRouteRef);
  return (
    <Link to={termRoute?.({ slug: term.slug }) ?? term.slug}>{term.name}</Link>
  );
};

/** A link to a term given only its id; shows the id if the term is gone. */
export const TermLinkById = ({ termId }: { termId: string }) => {
  const { value: term } = useTermById(termId);
  return term ? <TermLink term={term} /> : <Text>{termId}</Text>;
};
