import { EntityRefLink } from '@backstage/plugin-catalog-react';
import { Flex, Text } from '@backstage/ui';
import { ChangeRequest } from '@beverts312/backstage-plugin-glossary-common';
import { ReactNode } from 'react';
import { formatTimestamp } from '../TermPage/RevisionHistory';

const Entry = ({
  who,
  what,
  when,
  comment,
}: {
  who: ReactNode;
  what: string;
  when: string;
  comment?: string | null;
}) => (
  <Flex direction="column" gap="1" role="listitem">
    <Text>
      {who} {what}{' '}
      <Text as="span" color="secondary">
        · {formatTimestamp(when)}
      </Text>
    </Text>
    {comment && (
      <Text
        style={{
          whiteSpace: 'pre-wrap',
          borderLeft: '3px solid var(--bui-border-2)',
          paddingLeft: 'var(--bui-space-3)',
        }}
      >
        {comment}
      </Text>
    )}
  </Flex>
);

const OUTCOMES = {
  approved: 'approved it',
  rejected: 'rejected it',
  withdrawn: 'withdrew it',
} as const;

/**
 * The request's history: the author's proposal and comment, then how it was
 * closed and the reviewer's comment.
 */
export const Conversation = ({ request }: { request: ChangeRequest }) => (
  <Flex direction="column" gap="3" role="list" aria-label="Conversation">
    <Entry
      who={<EntityRefLink entityRef={request.authorRef} />}
      what="suggested this"
      when={request.createdAt}
      comment={request.comment}
    />
    {request.status !== 'open' && (
      <Entry
        who={
          <EntityRefLink
            entityRef={
              request.status === 'withdrawn'
                ? request.authorRef
                : request.reviewerRef ?? request.authorRef
            }
          />
        }
        what={OUTCOMES[request.status]}
        when={request.updatedAt}
        comment={request.reviewComment}
      />
    )}
  </Flex>
);
