import { identityApiRef, useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  useEntityRefLink,
} from '@backstage/plugin-catalog-react';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Skeleton,
  Text,
  TextAreaField,
  TextField,
} from '@backstage/ui';
import {
  MediaCollectionRequest,
  parseMediaCollectionRequest,
} from '@beverts312/backstage-plugin-media-common';
import { useEffect, useId, useRef, useState } from 'react';
import useAsync from 'react-use/esm/useAsync';
import { useNavigate } from 'react-router-dom';
import { mediaApiRef } from '../../api';
import { SharingFields } from '../EditAsset/SharingFields';
import { useChoices } from '../EditAsset/useChoices';
import { SaveState, messageOf, waitUntil } from '../EditAsset/useSave';
import {
  SharingValues,
  toErrors,
  toSharing,
  toSharingValues,
} from '../EditAsset/values';
import { WithError } from '../EditAsset/WithError';

/** Creates a collection, and then opens its page once the catalog has it. */
function useCreate() {
  const mediaApi = useApi(mediaApiRef);
  const catalogApi = useApi(catalogApiRef);
  const navigate = useNavigate();
  const link = useEntityRefLink();
  const [state, setState] = useState<SaveState>({ status: 'idle' });
  const isGone = useRef(false);
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);

  async function create(request: MediaCollectionRequest) {
    setState({ status: 'saving' });
    let entityRef: string;
    try {
      ({ entityRef } = await mediaApi.createCollection(request));
    } catch (error) {
      setState({ status: 'failed', error: error as Error });
      return;
    }
    setState({ status: 'waiting' });
    const isThere = await waitUntil(
      async () => Boolean(await catalogApi.getEntityByRef(entityRef)),
      () => isGone.current,
    );
    if (isGone.current) {
      return;
    }
    if (isThere) {
      navigate(link(entityRef));
    } else {
      setState({ status: 'late' });
    }
  }
  return { state, create };
}

function CollectionForm(props: {
  /** For the button that submits it. */
  id: string;
  /** The entity ref of the user, who owns it unless they choose someone else. */
  user: string;
  onSubmit: (request: MediaCollectionRequest) => void;
}) {
  const initial = toSharingValues({ owner: props.user });
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [sharing, setSharing] = useState<SharingValues>(initial);
  const [submitted, setSubmitted] = useState(false);
  // Counts how often there was a mistake, to go to the first one each time.
  const [failures, setFailures] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (failures) {
      formRef.current
        ?.querySelector<HTMLElement>(
          '[aria-invalid="true"], [data-invalid] button',
        )
        ?.focus();
    }
  }, [failures]);
  const { people } = useChoices();

  const result = parseMediaCollectionRequest({
    title,
    description,
    sharing: toSharing(sharing),
  });
  const errors = submitted
    ? toErrors(result.success ? [] : result.problems, sharing)
    : {};
  return (
    <form
      id={props.id}
      ref={formRef}
      noValidate
      onSubmit={event => {
        event.preventDefault();
        setSubmitted(true);
        if (result.success) {
          props.onSubmit(result.data);
        } else {
          setFailures(count => count + 1);
        }
      }}
    >
      <Flex direction="column" gap="5">
        <WithError error={errors.title}>
          {a11y => (
            <TextField
              label="Title"
              autoComplete="off"
              isRequired
              value={title}
              onChange={setTitle}
              {...a11y}
            />
          )}
        </WithError>
        <WithError error={errors.description}>
          {a11y => (
            <TextAreaField
              label="Description"
              value={description}
              onChange={setDescription}
              {...a11y}
            />
          )}
        </WithError>
        <SharingFields
          values={sharing}
          initial={initial}
          errors={errors}
          onChange={changes => setSharing(now => ({ ...now, ...changes }))}
          people={people}
          withEditors={false}
        />
        <Text variant="body-small" color="secondary">
          This is only about the collection. Each asset in it keeps its own
          access, and everyone who can view one of them sees the name of the
          collection.
        </Text>
      </Flex>
    </form>
  );
}

/** Asks for what a new collection needs. Mount it when it opens. */
export function NewCollectionDialog({ onClose }: { onClose: () => void }) {
  const identityApi = useApi(identityApiRef);
  const formId = useId();
  const { state, create } = useCreate();
  const { value: user, error } = useAsync(
    async () => (await identityApi.getBackstageIdentity()).userEntityRef,
    [identityApi],
  );
  const isSaved = state.status === 'waiting' || state.status === 'late';
  const canSave = Boolean(user) && !isSaved;
  return (
    <Dialog isOpen onOpenChange={isOpen => !isOpen && onClose()} width={560}>
      <DialogHeader>New collection</DialogHeader>
      <DialogBody>
        {error && (
          <Alert
            status="danger"
            icon
            role="alert"
            title="Could not tell who you are"
            description={error.message}
          />
        )}
        {!user && !error && (
          <div role="status" aria-label="Loading">
            <Skeleton height={200} />
          </div>
        )}
        {user && !isSaved && (
          <CollectionForm id={formId} user={user} onSubmit={create} />
        )}
        {isSaved && (
          <Alert
            status="info"
            icon
            role="status"
            title="Created"
            description={
              state.status === 'waiting'
                ? 'Its page opens once the catalog has it. You can close this.'
                : "The catalog doesn't show it yet, but will later."
            }
          />
        )}
      </DialogBody>
      {state.status === 'failed' && (
        <Flex direction="column" p="3">
          <Alert
            status="danger"
            icon
            role="alert"
            title="Could not create it"
            description={messageOf(state.error)}
          />
        </Flex>
      )}
      <DialogFooter>
        <Button variant="secondary" onPress={onClose}>
          {canSave ? 'Cancel' : 'Close'}
        </Button>
        {canSave && (
          <Button
            type="submit"
            form={formId}
            isPending={state.status === 'saving'}
          >
            Create
          </Button>
        )}
      </DialogFooter>
    </Dialog>
  );
}
