import {
  useApi,
  useAppNavigate,
  useRouteRef,
} from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  ButtonLink,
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
  GlossaryTerm,
  MAX_COMMENT_LENGTH,
} from '@internal/backstage-plugin-glossary-common';
import { useState } from 'react';
import { conflictOf, errorMessage, glossaryApiRef } from '../../api';
import { editTermRouteRef, rootRouteRef } from '../../routes';
import { useTermPermissions } from '../usePermissions';

/** Runs an action for a dialog, keeping its error and progress. */
function useDialogAction() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error>();
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  const onOpenChange = (isOpen: boolean) => {
    setOpen(isOpen);
    if (!isOpen) setError(undefined);
  };
  return { open, setOpen: onOpenChange, busy, error, run };
}

const DeleteDialog = ({ term }: { term: GlossaryTerm }) => {
  const glossaryApi = useApi(glossaryApiRef);
  const navigate = useAppNavigate();
  const rootRoute = useRouteRef(rootRouteRef);
  const { open, setOpen, busy, error, run } = useDialogAction();

  return (
    <>
      <Button variant="secondary" onPress={() => setOpen(true)}>
        Delete
      </Button>
      <Dialog isOpen={open} onOpenChange={setOpen} width={440}>
        <DialogHeader>Delete {term.name}?</DialogHeader>
        <DialogBody>
          <Flex direction="column" gap="3">
            <Text>
              The term and its revision history are removed from the glossary.
              Terms that link to it lose the link.
            </Text>
            {error && (
              <Alert
                status="danger"
                title="Could not delete the term"
                description={errorMessage(error)}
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
            isDisabled={busy}
            onPress={() =>
              run(async () => {
                await glossaryApi.deleteTerm(term.id);
                navigate(rootRoute?.() ?? '..');
              })
            }
          >
            Delete
          </Button>
        </DialogFooter>
      </Dialog>
    </>
  );
};

const SuggestDeletionDialog = ({
  term,
  onSent,
}: {
  term: GlossaryTerm;
  onSent(request: ChangeRequest): void;
}) => {
  const glossaryApi = useApi(glossaryApiRef);
  const { open, setOpen, busy, error, run } = useDialogAction();
  const [comment, setComment] = useState('');
  const tooLong = comment.length > MAX_COMMENT_LENGTH;

  return (
    <>
      <Button variant="secondary" onPress={() => setOpen(true)}>
        Suggest deletion
      </Button>
      <Dialog isOpen={open} onOpenChange={setOpen} width={480}>
        <DialogHeader>Suggest deleting {term.name}</DialogHeader>
        <DialogBody>
          <Flex direction="column" gap="3">
            <Text>
              An owner of the term or a glossary admin will review your
              suggestion.
            </Text>
            <TextAreaField
              label="Why should it be deleted?"
              value={comment}
              onChange={setComment}
              isInvalid={tooLong}
              description={`${comment.length} / ${MAX_COMMENT_LENGTH}`}
            />
            {error && (
              <Alert
                status="danger"
                title="Could not send the suggestion"
                description={
                  conflictOf(error)?.kind === 'duplicate-request'
                    ? 'You already have an open suggestion for this term.'
                    : errorMessage(error)
                }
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
            isDisabled={busy || tooLong}
            onPress={() =>
              run(async () => {
                const request = await glossaryApi.createChangeRequest({
                  action: 'delete',
                  termId: term.id,
                  baseRevisionId: term.currentRevisionId,
                  comment: comment.trim() || undefined,
                });
                setOpen(false);
                onSent(request);
              })
            }
          >
            Send for review
          </Button>
        </DialogFooter>
      </Dialog>
    </>
  );
};

/**
 * The term's edit and delete buttons. Those who may not change the term
 * directly get buttons that suggest the change instead.
 */
export const TermActions = ({
  term,
  onProposalSent,
}: {
  term: GlossaryTerm;
  onProposalSent(request: ChangeRequest): void;
}) => {
  const editTermRoute = useRouteRef(editTermRouteRef);
  const { loading, canUpdate, canDelete, canPropose } = useTermPermissions(
    term.id,
  );
  if (loading) {
    return null;
  }
  const editHref = editTermRoute?.({ slug: term.slug });

  return (
    <>
      {(canUpdate || canPropose) && editHref && (
        <ButtonLink variant="secondary" href={editHref}>
          {canUpdate ? 'Edit' : 'Suggest an edit'}
        </ButtonLink>
      )}
      {canDelete && <DeleteDialog term={term} />}
      {!canDelete && canPropose && (
        <SuggestDeletionDialog term={term} onSent={onProposalSent} />
      )}
    </>
  );
};
