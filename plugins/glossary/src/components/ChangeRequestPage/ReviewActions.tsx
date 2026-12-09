import { useApi } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Text,
  TextAreaField,
} from '@backstage/ui';
import {
  ChangeRequest,
  MAX_COMMENT_LENGTH,
} from '@beverts312/backstage-plugin-glossary-common';
import { useState } from 'react';
import { conflictOf, errorMessage, glossaryApiRef } from '../../api';
import { useDialogAction } from '../useDialogAction';

/** Explains why an approval was refused. */
export function approvalErrorMessage(error: Error): string {
  const conflict = conflictOf(error);
  switch (conflict?.kind) {
    case 'stale':
      return 'The term changed since the suggestion was made, so it can no longer be applied. Ask the author to suggest the change again.';
    case 'name':
      return `"${conflict.alias || 'A name'}" is now used by ${
        conflict.conflictingTerm.name
      }. Reject the suggestion, or rename that term first.`;
    default:
      return errorMessage(error);
  }
}

const ReviewDialog = ({
  label,
  title,
  description,
  commentLabel,
  commentRequired,
  primary,
  isDisabled,
  errorTitle,
  describeError,
  onSubmit,
}: {
  label: string;
  title: string;
  description: string;
  commentLabel: string;
  commentRequired: boolean;
  primary: boolean;
  isDisabled?: boolean;
  errorTitle: string;
  describeError(error: Error): string;
  onSubmit(comment: string | undefined): Promise<void>;
}) => {
  const { open, setOpen, busy, error, run } = useDialogAction();
  const [comment, setComment] = useState('');
  const trimmed = comment.trim();
  const tooLong = comment.length > MAX_COMMENT_LENGTH;
  const missing = commentRequired && !trimmed;

  return (
    <>
      <Button
        variant={primary ? 'primary' : 'secondary'}
        isDisabled={isDisabled}
        onPress={() => setOpen(true)}
      >
        {label}
      </Button>
      <Dialog isOpen={open} onOpenChange={setOpen} width={480}>
        <DialogHeader>{title}</DialogHeader>
        <DialogBody>
          <Flex direction="column" gap="3">
            <Text>{description}</Text>
            <TextAreaField
              label={commentLabel}
              isRequired={commentRequired}
              value={comment}
              onChange={setComment}
              isInvalid={tooLong}
              description={`${comment.length} / ${MAX_COMMENT_LENGTH}`}
            />
            {error && (
              <Alert
                status="danger"
                title={errorTitle}
                description={describeError(error)}
              />
            )}
          </Flex>
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onPress={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            isDisabled={busy || tooLong || missing}
            onPress={() =>
              run(async () => {
                await onSubmit(trimmed || undefined);
                setOpen(false);
              })
            }
          >
            {label}
          </Button>
        </DialogFooter>
      </Dialog>
    </>
  );
};

/**
 * Approve and Reject for a reviewer. Approve is disabled when the term
 * changed since the request's base revision, which the backend would refuse.
 */
export const ReviewActions = ({
  request,
  stale,
  onReviewed,
}: {
  request: ChangeRequest;
  stale: boolean;
  onReviewed(): void;
}) => {
  const glossaryApi = useApi(glossaryApiRef);
  const effect = {
    create: 'The term is added to the glossary.',
    update: 'The term is changed as suggested.',
    delete: 'The term and its history are removed from the glossary.',
  }[request.action];

  return (
    <>
      <ReviewDialog
        label="Approve"
        title="Approve this suggestion?"
        description={`${effect} The author can see your comment.`}
        commentLabel="Comment (optional)"
        commentRequired={false}
        primary
        isDisabled={stale}
        errorTitle="Could not approve"
        describeError={approvalErrorMessage}
        onSubmit={async comment => {
          await glossaryApi.approveChangeRequest(request.id, comment);
          onReviewed();
        }}
      />
      <ReviewDialog
        label="Reject"
        title="Reject this suggestion?"
        description="Tell the author why, so they can improve it or try again."
        commentLabel="Why are you rejecting it?"
        commentRequired
        primary={false}
        errorTitle="Could not reject"
        describeError={errorMessage}
        onSubmit={async comment => {
          await glossaryApi.rejectChangeRequest(request.id, comment!);
          onReviewed();
        }}
      />
    </>
  );
};
