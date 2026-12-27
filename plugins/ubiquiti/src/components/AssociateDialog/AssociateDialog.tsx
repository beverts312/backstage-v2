import { Entity, RELATION_DEPENDENCY_OF } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { Alert, Button, Flex, Text } from '@backstage/ui';
import {
  UbiquitiAssociationChange,
  UbiquitiAssociationPreview,
  UbiquitiAssociationProblem,
  UbiquitiAssociationResult,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { useEffect, useRef, useState } from 'react';
import { ubiquitiApiRef } from '../../api';
import { LIST, LIST_ITEM, loading } from '../parts';
import {
  FileContent,
  PullRequestDialog,
  resultStep,
  useRequest,
} from '../PullRequestDialog';
import { EntityPicker } from './EntityPicker';
import { FoundEntity } from './useEntitySearch';

/** As many as the backend takes. */
const MAX_CHANGES = 50;

const RECORDED_IN = {
  'entity-file': 'in its own file',
  'associations-file': "in the site's associations file",
};

/** The changes to files, and which entity is recorded in which. */
function Changes(props: {
  preview: UbiquitiAssociationPreview;
  titleOf: (ref: string) => string;
}) {
  const { preview, titleOf } = props;
  return (
    <>
      <Text>
        A pull request makes these changes in the catalog repo. They apply once
        it is merged.
      </Text>
      <ul aria-label="Where it is recorded" style={LIST}>
        {preview.entities.map(({ entityRef, recordedIn, path }) => (
          <li key={`${entityRef} ${path}`} style={LIST_ITEM}>
            <Text>{titleOf(entityRef)}</Text>
            <Text color="secondary">{RECORDED_IN[recordedIn]}</Text>
          </li>
        ))}
      </ul>
      {preview.files.map(({ path, diff }) => (
        <FileContent key={path} path={path} content={diff} isDiff />
      ))}
    </>
  );
}

/** The entities that were picked, which stay while searching for more. */
function Picked(props: {
  entities: FoundEntity[];
  problems: UbiquitiAssociationProblem[];
  onLeaveOut: (entity: FoundEntity) => void;
}) {
  const { entities, problems, onLeaveOut } = props;
  return (
    <ul aria-label="Picked entities" style={LIST}>
      {entities.map(entity => {
        const problem = problems.find(p => p.entityRef === entity.ref);
        return (
          <li key={entity.ref} style={{ padding: 'var(--bui-space-1) 0' }}>
            <Flex justify="between" align="center" gap="3">
              <Text style={{ overflowWrap: 'anywhere' }}>{entity.title}</Text>
              <Button
                variant="tertiary"
                size="small"
                aria-label={`Leave out ${entity.title}`}
                onPress={() => onLeaveOut(entity)}
              >
                Leave out
              </Button>
            </Flex>
            {problem && <Alert status="danger" icon title={problem.message} />}
          </li>
        );
      })}
    </ul>
  );
}

export interface AssociateDialogProps {
  site: UbiquitiSiteRef;
  siteEntity: Entity;
  /** To link one entity to this client. */
  client?: {
    name: string;
    macAddress: string;
    hasRandomizedMacAddress: boolean;
  };
  onClose: () => void;
  onDone?: () => void;
}

/**
 * Asks for entities, shows what associating them with a site changes, and
 * opens a pull request for that.
 */
export function AssociateDialog(props: AssociateDialogProps) {
  const { site, siteEntity, client, onClose, onDone } = props;
  const ubiquitiApi = useApi(ubiquitiApiRef);
  const [picked, setPicked] = useState<FoundEntity[]>([]);
  const [problems, setProblems] = useState<UbiquitiAssociationProblem[]>([]);
  /** Set while it is shown. */
  const [preview, setPreview] = useState<UbiquitiAssociationPreview>();
  const [result, setResult] = useState<UbiquitiAssociationResult>();
  const { isBusy, failure, run, forget } = useRequest();

  const siteTitle = siteEntity.metadata.title ?? siteEntity.metadata.name;
  const associated = new Set(
    (siteEntity.relations ?? [])
      .filter(({ type }) => type === RELATION_DEPENDENCY_OF)
      .map(({ targetRef }) => targetRef),
  );
  const what =
    picked.length === 1 ? picked[0].title : `${picked.length} entities`;

  const pick = (entities: FoundEntity[]) => {
    setPicked(entities);
    // Each is about one entity, and only as long as that is picked.
    setProblems(previous =>
      previous.filter(p => entities.some(({ ref }) => ref === p.entityRef)),
    );
  };
  const changes = () =>
    picked.map(
      ({ ref }): UbiquitiAssociationChange => ({
        entityRef: ref,
        action: 'associate',
        ...(client && { clientMac: client.macAddress }),
      }),
    );

  if (result) {
    return (
      <PullRequestDialog
        {...resultStep({
          result,
          what: client
            ? `links ${what} to ${client.name}`
            : `associates ${what} with ${siteTitle}`,
          onClose,
        })}
      />
    );
  }

  if (preview) {
    return (
      <PullRequestDialog
        title="Check the changes"
        step="changes"
        failure={failure}
        onClose={onClose}
        actions={
          <>
            <Button
              variant="secondary"
              isDisabled={isBusy}
              onPress={() => {
                setPreview(undefined);
                forget();
              }}
            >
              Back
            </Button>
            <Button
              variant="primary"
              isPending={isBusy}
              onPress={() =>
                run('Could not open the pull request', async () => {
                  setResult(
                    await ubiquitiApi.associateEntities(site, changes()),
                  );
                  onDone?.();
                })
              }
            >
              Open pull request
            </Button>
          </>
        }
      >
        <Changes
          preview={preview}
          titleOf={ref => picked.find(p => p.ref === ref)?.title ?? ref}
        />
      </PullRequestDialog>
    );
  }

  return (
    <PullRequestDialog
      title={
        client
          ? `Link ${client.name} to an existing entity`
          : `Associate entities with ${siteTitle}`
      }
      step="entities"
      failure={failure}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onPress={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            isPending={isBusy}
            isDisabled={!picked.length || picked.length > MAX_CHANGES}
            onPress={() =>
              run('Could not make a preview', async () => {
                const response = await ubiquitiApi.previewAssociation(
                  site,
                  changes(),
                );
                setProblems(response.problems);
                if (!response.problems.length) {
                  setPreview(response);
                }
              })
            }
          >
            Preview
          </Button>
        </>
      }
    >
      {client && (
        <Text>
          The entity gets the MAC address {client.macAddress}, and is in{' '}
          {siteTitle} from then on.
        </Text>
      )}
      {client?.hasRandomizedMacAddress && (
        <Alert
          status="warning"
          icon
          title="This client uses a randomized MAC address"
          description="When it changes, the entity no longer matches the client."
        />
      )}
      {problems.length > 0 && (
        <Alert
          status="danger"
          icon
          role="alert"
          title={
            problems.length === 1
              ? 'There is a problem with 1 entity'
              : `There are problems with ${problems.length} entities`
          }
          description={
            client
              ? 'See below, or pick another one.'
              : 'See below, and leave them out to go on with the others.'
          }
        />
      )}
      <EntityPicker
        picked={picked}
        onPick={pick}
        associated={associated}
        single={client !== undefined}
      />
      {picked.length > 0 && (
        <>
          <Text weight="bold" role="status">
            {picked.length > MAX_CHANGES
              ? `${picked.length} picked, but at most ${MAX_CHANGES} at a time`
              : `${picked.length} picked`}
          </Text>
          <Picked
            entities={picked}
            problems={problems}
            onLeaveOut={entity =>
              pick(picked.filter(({ ref }) => ref !== entity.ref))
            }
          />
        </>
      )}
    </PullRequestDialog>
  );
}

/** Shows what removing an entity from a site changes, and does it. */
export function RemoveDialog(props: {
  site: UbiquitiSiteRef;
  siteEntity: Entity;
  entity: Pick<FoundEntity, 'ref' | 'title'>;
  onClose: () => void;
}) {
  const { site, siteEntity, entity, onClose } = props;
  const ubiquitiApi = useApi(ubiquitiApiRef);
  const [preview, setPreview] = useState<UbiquitiAssociationPreview>();
  const [result, setResult] = useState<UbiquitiAssociationResult>();
  const { isBusy, failure, run } = useRequest();
  const siteTitle = siteEntity.metadata.title ?? siteEntity.metadata.name;
  const changes: UbiquitiAssociationChange[] = [
    { entityRef: entity.ref, action: 'remove' },
  ];

  const load = () =>
    run('Could not make a preview', async () => {
      setPreview(await ubiquitiApi.previewAssociation(site, changes));
    });
  const isStarted = useRef(false);
  useEffect(() => {
    if (!isStarted.current) {
      isStarted.current = true;
      load();
    }
  });

  if (result) {
    return (
      <PullRequestDialog
        {...resultStep({
          result,
          what: `removes ${entity.title} from ${siteTitle}`,
          onClose,
        })}
      />
    );
  }

  let body = failure ? null : loading;
  let action = failure ? (
    <Button variant="primary" onPress={load}>
      Try again
    </Button>
  ) : null;
  if (preview?.problems.length) {
    body = (
      <Alert
        status="danger"
        icon
        role="alert"
        title={`${entity.title} can't be removed here`}
        description={preview.problems.map(p => p.message).join(' ')}
        style={{ overflowWrap: 'anywhere' }}
      />
    );
  } else if (preview) {
    body = <Changes preview={preview} titleOf={() => entity.title} />;
    action = (
      <Button
        variant="primary"
        isPending={isBusy}
        onPress={() =>
          run('Could not open the pull request', async () =>
            setResult(await ubiquitiApi.associateEntities(site, changes)),
          )
        }
      >
        Open pull request
      </Button>
    );
  }
  return (
    <PullRequestDialog
      title={`Remove ${entity.title} from ${siteTitle}`}
      step="changes"
      failure={failure}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onPress={onClose}>
            {preview?.problems.length ? 'Close' : 'Cancel'}
          </Button>
          {action}
        </>
      }
    >
      {body}
    </PullRequestDialog>
  );
}
