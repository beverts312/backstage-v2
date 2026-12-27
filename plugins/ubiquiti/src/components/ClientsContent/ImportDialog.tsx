import { useApi } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Combobox,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Link,
  Text,
  TextField,
} from '@backstage/ui';
import {
  UbiquitiImportFile,
  UbiquitiImportProblem,
  UbiquitiImportResult,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { useEffect, useId, useRef, useState } from 'react';
import { ubiquitiApiRef } from '../../api';
import { messageOf } from '../parts';
import { ImportableClient } from './clients';
import { toEntityName, withoutDuplicates } from './entityName';
import { useGroups } from './useGroups';

const DEFAULT_TYPE = 'network-device';

interface Entry {
  client: ImportableClient;
  name: string;
  title: string;
}

function toEntries(clients: ImportableClient[]): Entry[] {
  const names = withoutDuplicates(
    clients.map(({ name, macAddress }) => toEntityName(name, macAddress)),
  );
  return clients.map((client, i) => ({
    client,
    name: names[i],
    title: client.name,
  }));
}

function EntryFields(props: {
  entry: Entry;
  problems: UbiquitiImportProblem[];
  onChange: (patch: Partial<Pick<Entry, 'name' | 'title'>>) => void;
  onRemove: () => void;
}) {
  const { entry, problems, onChange, onRemove } = props;
  const { client, name, title } = entry;
  const id = useId();
  const problemWith = (field: UbiquitiImportProblem['field']) =>
    problems.find(problem => problem.field === field)?.message;
  const clientProblem = problemWith('macAddress');
  return (
    <div role="group" aria-labelledby={id}>
      <Flex direction="column" gap="2">
        <Flex justify="between" align="center" gap="3">
          <div style={{ overflowWrap: 'anywhere' }}>
            <Text id={id} weight="bold">
              {client.name}
            </Text>
            <Text as="p" variant="body-small" color="secondary">
              {client.macAddress}
            </Text>
          </div>
          <Button
            variant="tertiary"
            size="small"
            aria-label={`Leave out ${client.name}`}
            onPress={onRemove}
          >
            Leave out
          </Button>
        </Flex>
        {clientProblem && <Alert status="danger" icon title={clientProblem} />}
        {!clientProblem && client.hasRandomizedMacAddress && (
          <Alert
            status="warning"
            icon
            title="This client uses a randomized MAC address"
            description="When it changes, the entity no longer matches the client."
          />
        )}
        <div
          style={{
            display: 'grid',
            // One column on a phone.
            gridTemplateColumns:
              'repeat(auto-fit, minmax(min(100%, 220px), 1fr))',
            gap: 'var(--bui-space-3)',
            alignItems: 'start',
          }}
        >
          <TextField
            label="Name"
            isRequired
            value={name}
            onChange={value => onChange({ name: value })}
            validationBehavior="aria"
            validate={() => problemWith('name')}
          />
          <TextField
            label="Title"
            value={title}
            onChange={value => onChange({ title: value })}
          />
        </div>
      </Flex>
    </div>
  );
}

function Files(props: { files: UbiquitiImportFile[] }) {
  return (
    <>
      {props.files.map(({ path, content }) => (
        <figure key={path} style={{ margin: 0 }}>
          <figcaption style={{ overflowWrap: 'anywhere' }}>
            <Text variant="body-small" weight="bold">
              {path}
            </Text>
          </figcaption>
          <pre
            // Can be scrolled, so it has to be reachable by keyboard.
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
            aria-label={path}
            style={{
              margin: 0,
              padding: 'var(--bui-space-3)',
              overflow: 'auto',
              background: 'var(--bui-bg-neutral-2)',
              borderRadius: 'var(--bui-radius-2)',
            }}
          >
            {content}
          </pre>
        </figure>
      ))}
    </>
  );
}

/**
 * Asks for the names and owner of clients, shows the files for them, and
 * opens a pull request that adds those to the catalog repo.
 */
export function ImportDialog(props: {
  site: UbiquitiSiteRef;
  clients: ImportableClient[];
  onClose: () => void;
  onImported: () => void;
}) {
  const { site, clients, onClose, onImported } = props;
  const ubiquitiApi = useApi(ubiquitiApiRef);
  const { value: groups, error: groupsError } = useGroups();

  const [entries, setEntries] = useState(() => toEntries(clients));
  const [chosenOwner, setChosenOwner] = useState<string>();
  const [type, setType] = useState(DEFAULT_TYPE);
  const [problems, setProblems] = useState<UbiquitiImportProblem[]>([]);
  /** Set while they are shown. */
  const [files, setFiles] = useState<UbiquitiImportFile[]>();
  const [result, setResult] = useState<UbiquitiImportResult>();
  const [error, setError] = useState<{ title: string; message: string }>();
  const [isBusy, setIsBusy] = useState(false);

  // The button that led to another step is gone, and the focus with it.
  const content = useRef<HTMLDivElement>(null);
  let step = 'names';
  if (result) {
    step = 'result';
  } else if (files) {
    step = 'files';
  }
  const lastStep = useRef(step);
  useEffect(() => {
    if (lastStep.current !== step) {
      lastStep.current = step;
      content.current?.focus();
    }
  }, [step]);

  const owner = chosenOwner ?? groups?.own ?? '';
  const count = entries.length === 1 ? '1 client' : `${entries.length} clients`;

  const forget = (isSolved: (problem: UbiquitiImportProblem) => boolean) =>
    setProblems(previous => previous.filter(problem => !isSolved(problem)));

  const change = (entry: Entry, patch: Partial<Entry>) => {
    setEntries(previous =>
      previous.map(other =>
        other.client.id === entry.client.id ? { ...other, ...patch } : other,
      ),
    );
    if (patch.name !== undefined) {
      forget(
        ({ macAddress, field }) =>
          macAddress === entry.client.macAddress && field === 'name',
      );
    }
  };

  const leaveOut = (entry: Entry) => {
    setEntries(previous =>
      previous.filter(({ client }) => client.id !== entry.client.id),
    );
    forget(({ macAddress }) => macAddress === entry.client.macAddress);
  };

  const send = async (title: string, action: () => Promise<void>) => {
    setIsBusy(true);
    setError(undefined);
    try {
      await action();
    } catch (e) {
      setError({ title, message: messageOf(e as Error) });
    } finally {
      setIsBusy(false);
    }
  };

  const imports = () =>
    entries.map(({ client, name, title }) => ({
      macAddress: client.macAddress,
      name: name.trim(),
      ...(title.trim() && { title: title.trim() }),
      type: type.trim(),
      owner,
    }));

  const preview = () =>
    send('Could not make a preview', async () => {
      const response = await ubiquitiApi.previewImport(site, imports());
      setProblems(response.problems);
      if (!response.problems.length) {
        setFiles(response.files);
      }
    });

  const openPullRequest = () =>
    send('Could not open the pull request', async () => {
      setResult(await ubiquitiApi.importClients(site, imports()));
      onImported();
    });

  const problemCount = new Set(problems.map(p => p.macAddress)).size;
  let title = `Import ${count}`;
  let body = (
    <>
      {groupsError && (
        <Alert
          status="danger"
          icon
          role="alert"
          title="Could not get the groups"
          description={messageOf(groupsError)}
        />
      )}
      {problems.length > 0 && (
        <Alert
          status="danger"
          icon
          role="alert"
          title={
            problemCount === 1
              ? 'There is a problem with 1 client'
              : `There are problems with ${problemCount} clients`
          }
          description="Change what is marked, or leave the client out."
        />
      )}
      <Combobox
        label="Owner"
        description="The group that owns all of them."
        isRequired
        options={groups?.groups ?? []}
        search
        selectedKey={owner || null}
        onSelectionChange={key => {
          setChosenOwner(key ? String(key) : '');
          forget(({ field }) => field === 'owner');
        }}
        validationBehavior="aria"
        validate={() =>
          problems.find(({ field }) => field === 'owner')?.message
        }
      />
      <TextField
        label="Type"
        description="What all of them are, such as network-device, printer or tv."
        isRequired
        value={type}
        onChange={setType}
      />
      {entries.map(entry => (
        <EntryFields
          key={entry.client.id}
          entry={entry}
          problems={problems.filter(
            ({ macAddress }) => macAddress === entry.client.macAddress,
          )}
          onChange={patch => change(entry, patch)}
          onRemove={() => leaveOut(entry)}
        />
      ))}
      {!entries.length && <Text>Every client is left out.</Text>}
    </>
  );
  let actions = (
    <>
      <Button variant="secondary" onPress={onClose}>
        Cancel
      </Button>
      <Button
        variant="primary"
        onPress={preview}
        isPending={isBusy}
        isDisabled={!entries.length || !owner || !type.trim()}
      >
        Preview
      </Button>
    </>
  );

  if (files) {
    title = 'Check the files';
    body = (
      <>
        <Text>
          A pull request adds these to the catalog repo. They are in the catalog
          once it is merged.
        </Text>
        <Files files={files} />
      </>
    );
    actions = (
      <>
        <Button
          variant="secondary"
          isDisabled={isBusy}
          onPress={() => {
            setFiles(undefined);
            setError(undefined);
          }}
        >
          Back
        </Button>
        <Button variant="primary" onPress={openPullRequest} isPending={isBusy}>
          Open pull request
        </Button>
      </>
    );
  }

  if (result) {
    title =
      result.status === 'created'
        ? 'Pull request opened'
        : 'The pull request was already open';
    body = (
      <Text role="status">
        <Link href={result.pullRequestUrl} target="_blank">
          See the pull request
        </Link>{' '}
        that adds {count}. After it is merged, it can take a few minutes until
        they are in the catalog.
      </Text>
    );
    actions = (
      <Button variant="primary" onPress={onClose}>
        Done
      </Button>
    );
  }

  return (
    <Dialog isOpen onOpenChange={open => !open && onClose()} width={640}>
      <DialogHeader>{title}</DialogHeader>
      <DialogBody>
        <Flex
          ref={content}
          tabIndex={-1}
          direction="column"
          gap="4"
          style={{ outline: 'none' }}
        >
          {error && (
            <Alert
              status="danger"
              icon
              role="alert"
              title={error.title}
              description={error.message}
            />
          )}
          {body}
        </Flex>
      </DialogBody>
      <DialogFooter>{actions}</DialogFooter>
    </Dialog>
  );
}
