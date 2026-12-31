import { useApi } from '@backstage/frontend-plugin-api';
import {
  Alert,
  Button,
  Combobox,
  Flex,
  Select,
  Text,
  TextField,
} from '@backstage/ui';
import { usePermission } from '@backstage/plugin-permission-react';
import {
  ubiquitiClientImportDirectPermission,
  UbiquitiClientImport,
  UbiquitiImportFile,
  UbiquitiImportProblem,
  UbiquitiImportResult,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { useId, useState } from 'react';
import { ubiquitiApiRef } from '../../api';
import { messageOf } from '../parts';
import {
  FileContent,
  PullRequestDialog,
  resultStep,
  useRequest,
} from '../PullRequestDialog';
import { ImportableClient } from './clients';
import { toEntityName, withoutDuplicates } from './entityName';
import { useGroups } from './useGroups';
import { usePlaces } from './usePlaces';
import { useSystems } from './useSystems';

const DEFAULT_TYPE = 'network-device';

type KasaType = NonNullable<UbiquitiClientImport['kasaType']>;

const NOT_KASA = 'no';

const KASA_TYPES: { value: KasaType | typeof NOT_KASA; label: string }[] = [
  { value: NOT_KASA, label: 'No' },
  { value: 'plug', label: 'Plug' },
  { value: 'power-strip', label: 'Power strip' },
  { value: 'switch', label: 'Switch' },
  { value: 'dimmer', label: 'Dimmer' },
];

interface Entry {
  client: ImportableClient;
  name: string;
  title: string;
  /** The ref of the system that it is part of. */
  system?: string;
  /** The ref of the building or room that it is in. */
  place?: string;
  /** What it is, if it is a Kasa device for the smart home plugin. */
  kasaType?: KasaType;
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

interface Option {
  id: string;
  label: string;
}

function EntryFields(props: {
  entry: Entry;
  problems: UbiquitiImportProblem[];
  systems: Option[];
  places: Option[];
  onChange: (patch: Partial<Omit<Entry, 'client'>>) => void;
  onRemove: () => void;
}) {
  const { entry, problems, systems, places, onChange, onRemove } = props;
  const { client, name, title, system, place, kasaType } = entry;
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
          {systems.length > 0 && (
            <Combobox
              label="System"
              placeholder="None"
              options={systems}
              search
              selectedKey={system ?? null}
              onSelectionChange={key =>
                onChange({ system: key ? String(key) : undefined })
              }
              validationBehavior="aria"
              validate={() => problemWith('system')}
            />
          )}
          {places.length > 0 && (
            <Combobox
              label="Place"
              placeholder="None"
              options={places}
              search
              selectedKey={place ?? null}
              onSelectionChange={key =>
                onChange({ place: key ? String(key) : undefined })
              }
              validationBehavior="aria"
              validate={() => problemWith('place')}
            />
          )}
        </div>
        <Select
          label="Kasa device"
          options={KASA_TYPES}
          value={kasaType ?? NOT_KASA}
          onChange={key =>
            onChange({
              kasaType: key === NOT_KASA ? undefined : (key as KasaType),
            })
          }
        />
        {kasaType && (
          <Text variant="body-small" color="secondary">
            It is added as a smart home device of this type. Those who may
            control these can then switch it from Backstage, unless its file
            also says that it is protected.
          </Text>
        )}
      </Flex>
    </div>
  );
}

/**
 * Asks for the names and owner of clients, shows the files for them, and adds
 * those to the catalog repo: by pull request, or directly for those who may.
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
  const { value: systems = [], error: systemsError } = useSystems();
  const { value: places = [], error: placesError } = usePlaces();

  const { allowed: canCommit } = usePermission({
    permission: ubiquitiClientImportDirectPermission,
  });

  const [entries, setEntries] = useState(() => toEntries(clients));
  const [chosenOwner, setChosenOwner] = useState<string>();
  const [type, setType] = useState(DEFAULT_TYPE);
  const [problems, setProblems] = useState<UbiquitiImportProblem[]>([]);
  /** Set while they are shown. */
  const [files, setFiles] = useState<UbiquitiImportFile[]>();
  const [result, setResult] = useState<UbiquitiImportResult>();
  /** Which of the two ways to import was chosen last. */
  const [isCommitting, setIsCommitting] = useState(false);
  const { isBusy, failure, run, forget: forgetFailure } = useRequest();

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
    forget(
      ({ macAddress, field }) =>
        macAddress === entry.client.macAddress && field in patch,
    );
  };

  const leaveOut = (entry: Entry) => {
    setEntries(previous =>
      previous.filter(({ client }) => client.id !== entry.client.id),
    );
    forget(({ macAddress }) => macAddress === entry.client.macAddress);
  };

  const imports = () =>
    entries.map(({ client, name, title, system, place, kasaType }) => ({
      macAddress: client.macAddress,
      name: name.trim(),
      ...(title.trim() && { title: title.trim() }),
      type: type.trim(),
      owner,
      ...(system && { system }),
      ...(place && { place }),
      ...(kasaType && { kasaType }),
    }));

  const preview = () =>
    run('Could not make a preview', async () => {
      const response = await ubiquitiApi.previewImport(site, imports());
      setProblems(response.problems);
      if (!response.problems.length) {
        setFiles(response.files);
      }
    });

  const openPullRequest = () => {
    setIsCommitting(false);
    return run('Could not open the pull request', async () => {
      setResult(await ubiquitiApi.importClients(site, imports()));
      onImported();
    });
  };

  const commit = () => {
    setIsCommitting(true);
    return run('Could not import directly', async () => {
      setResult(
        await ubiquitiApi.importClients(site, imports(), { direct: true }),
      );
      onImported();
    });
  };

  if (result) {
    return (
      <PullRequestDialog
        {...resultStep({
          result,
          what: `adds ${count}`,
          onClose,
        })}
      />
    );
  }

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
      {systemsError && (
        <Alert
          status="warning"
          icon
          title="Could not get the systems"
          description={`You can import without them. ${messageOf(
            systemsError,
          )}`}
        />
      )}
      {placesError && (
        <Alert
          status="warning"
          icon
          title="Could not get the places"
          description={`You can import without them. ${messageOf(placesError)}`}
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
          systems={systems}
          places={places}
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
          {canCommit &&
            ' You can also import directly, which commits them without a pull request.'}
        </Text>
        {files.map(({ path, content }) => (
          <FileContent key={path} path={path} content={content} />
        ))}
      </>
    );
    actions = (
      <>
        <Button
          variant="secondary"
          isDisabled={isBusy}
          onPress={() => {
            setFiles(undefined);
            forgetFailure();
          }}
        >
          Back
        </Button>
        {canCommit && (
          <Button
            variant="secondary"
            onPress={commit}
            isPending={isBusy && isCommitting}
            isDisabled={isBusy && !isCommitting}
          >
            Import directly
          </Button>
        )}
        <Button
          variant="primary"
          onPress={openPullRequest}
          isPending={isBusy && !isCommitting}
          isDisabled={isBusy && isCommitting}
        >
          Open pull request
        </Button>
      </>
    );
  }

  return (
    <PullRequestDialog
      title={title}
      step={files ? 'files' : 'names'}
      failure={failure}
      actions={actions}
      onClose={onClose}
    >
      {body}
    </PullRequestDialog>
  );
}
