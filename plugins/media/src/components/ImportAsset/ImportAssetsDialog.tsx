import { Entity, parseEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import {
  catalogApiRef,
  EntityDisplayName,
  EntityRefLink,
} from '@backstage/plugin-catalog-react';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Text,
} from '@backstage/ui';
import { MediaAssetChange } from '@beverts312/backstage-plugin-media-common';
import { useEffect, useId, useRef, useState } from 'react';
import { mediaApiRef } from '../../api';
import { formatCapturedAt } from '../../format';
import { messageOf, waitUntil } from '../EditAsset/useSave';
import { fileNameOf, ImportForm, titleOf, useImportInfo } from './ImportForm';
import {
  isForFile,
  NewAsset,
  useNewAssetWorkflows,
  WorkflowsStarted,
} from './ImportWorkflows';

/** The longest title that an asset can have. */
const MAX_TITLE = 500;

const LIST_STYLE = {
  margin: 0,
  paddingInlineStart: 20,
  overflowWrap: 'anywhere',
} as const;

const count = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`;

/** What became of the files. */
function Outcome(props: {
  /** The entity refs of the new assets. */
  imported: string[];
  failed: Array<{ key: string; message: string }>;
  /** How many weren't tried, as someone stopped it. */
  skipped: number;
  catalogStatus: 'waiting' | 'there' | 'late';
}) {
  const { imported, failed, skipped, catalogStatus } = props;
  return (
    <Flex direction="column" gap="3">
      {imported.length > 0 && (
        <>
          <Alert
            status="success"
            icon
            role="status"
            title={`Imported ${count(imported.length)}`}
            description={
              {
                there: 'The assets are in the catalog.',
                waiting:
                  'Waiting for the catalog to show them. You can close this.',
                late: "The catalog doesn't show all of them yet, but will later.",
              }[catalogStatus]
            }
          />
          <ul style={LIST_STYLE}>
            {imported.map(ref => (
              <li key={ref}>
                {catalogStatus === 'there' ? (
                  <EntityRefLink entityRef={ref}>
                    {parseEntityRef(ref).name}
                  </EntityRefLink>
                ) : (
                  <Text>{parseEntityRef(ref).name}</Text>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {failed.length > 0 && (
        <>
          <Alert
            status="danger"
            icon
            role="alert"
            title={`Could not import ${count(failed.length)}`}
          />
          <ul style={LIST_STYLE}>
            {failed.map(({ key, message }) => (
              <li key={key}>
                <Text>
                  {fileNameOf(key)}: {message}
                </Text>
              </li>
            ))}
          </ul>
        </>
      )}
      {skipped > 0 && (
        <Alert status="info" icon title={`Stopped before ${count(skipped)}`} />
      )}
    </Flex>
  );
}

/** A file to import, and what is known about it already. @public */
export interface MediaImportFile {
  /** Where it is in the bucket. */
  key: string;
  /** The title of its asset. Defaults to one from the file name. */
  title?: string;
  /** When it was made: a date, or a date and time with an offset. */
  capturedAt?: string;
  /** Entity refs of what it shows, besides those that people choose for all files. */
  relatedTo?: string[];
}

/** @public */
export interface MediaImportDialogProps<
  T extends MediaImportFile = MediaImportFile,
> {
  /** The bucket. */
  entity: Entity;
  /** At least one. */
  objects: T[];
  /**
   * Starts with the user as the only viewer, and not with everyone. People can change that.
   * It does nothing for a public bucket, whose assets have to be for everyone.
   */
  isRestricted?: boolean;
  /** The IDs of workflows, such as `thumbnail`, that are ticked at first if they are there. */
  workflowIds?: string[];
  /** Called after each try, with those that are assets now. */
  onDone: (objects: T[]) => void;
  onClose: () => void;
}

const titleFor = ({ key, title }: MediaImportFile) =>
  (title?.trim() || titleOf(key)).slice(0, MAX_TITLE);

/** What a file has of its own, for people to check. */
function KnownFields({ file }: { file: MediaImportFile }) {
  const { key, title, capturedAt, relatedTo = [] } = file;
  if (!title && !capturedAt && !relatedTo.length) {
    return null;
  }
  return (
    <Text as="p" variant="body-small" color="secondary">
      {title && fileNameOf(key)}
      {title && capturedAt && ' · '}
      {capturedAt && formatCapturedAt(capturedAt)}
      {relatedTo.map((ref, i) => (
        <span key={ref}>
          {(i > 0 || title || capturedAt) && ' · '}
          <EntityDisplayName entityRef={ref} hideIcon disableTooltip />
        </span>
      ))}
    </Text>
  );
}

/**
 * Makes a media asset of each of many files in a bucket. They get titles from their file
 * names unless they have one, and what people choose is the same for all.
 */
export function ImportAssetsDialog<T extends MediaImportFile>(
  props: MediaImportDialogProps<T>,
) {
  const { entity, objects, isRestricted, onDone, onClose } = props;
  const mediaApi = useApi(mediaApiRef);
  const catalogApi = useApi(catalogApiRef);
  const formId = useId();
  const importInfo = useImportInfo(entity);
  const [status, setStatus] = useState<'form' | 'running' | 'finished'>('form');
  const [workflowIds, setWorkflowIds] = useState(props.workflowIds ?? []);
  const { start, ...started } = useNewAssetWorkflows();
  const [isStopping, setIsStopping] = useState(false);
  /** Entity refs of the new assets, by the key of their file. */
  const [imported, setImported] = useState<ReadonlyMap<string, string>>(
    new Map(),
  );
  /** What went wrong the last time, by key. */
  const [failed, setFailed] = useState<ReadonlyMap<string, string>>(new Map());
  const [catalogStatus, setCatalogStatus] = useState<
    'waiting' | 'there' | 'late'
  >('waiting');
  const shouldStop = useRef(false);
  const isGone = useRef(false);
  /** Which run is the latest, as only that one may say what the catalog has. */
  const latest = useRef(0);
  useEffect(() => {
    isGone.current = false;
    return () => {
      isGone.current = true;
    };
  }, []);

  const rest = objects.filter(({ key }) => !imported.has(key));

  async function submit({ details, relatedTo, sharing }: MediaAssetChange) {
    const run = ++latest.current;
    shouldStop.current = false;
    setIsStopping(false);
    setStatus('running');
    setCatalogStatus('waiting');
    const done = new Map(imported);
    const problems = new Map<string, string>();
    const chosen = (importInfo.value?.info.workflows ?? []).filter(({ id }) =>
      workflowIds.includes(id),
    );
    const added: NewAsset[] = [];
    setFailed(problems);
    // One by one, so that many files are no burden for the backend.
    for (const file of rest) {
      const { key, capturedAt } = file;
      const related = [
        ...new Set([...(file.relatedTo ?? []), ...(relatedTo ?? [])]),
      ];
      if (shouldStop.current || isGone.current) {
        break;
      }
      try {
        const { entityRef } = await mediaApi.importAsset({
          bucket: importInfo.bucket,
          path: key,
          details: { ...details!, title: titleFor(file) },
          ...(related.length && { relatedTo: related }),
          ...(capturedAt && { capturedAt }),
          sharing: sharing!,
        });
        done.set(key, entityRef);
        added.push({
          asset: entityRef,
          workflows: chosen.filter(workflow => isForFile(workflow, key)),
        });
      } catch (e) {
        problems.set(key, messageOf(e as Error));
      }
      if (!isGone.current) {
        setImported(new Map(done));
        setFailed(new Map(problems));
      }
    }
    start(added);
    if (isGone.current) {
      return;
    }
    setStatus('finished');
    onDone(objects.filter(({ key }) => done.has(key)));
    if (!done.size) {
      return;
    }
    const entityRefs = [...done.values()];
    const isOver = () => isGone.current || run !== latest.current;
    const areThere = await waitUntil(async () => {
      const { items } = await catalogApi.getEntitiesByRefs({
        entityRefs,
        fields: ['kind', 'metadata.name', 'metadata.namespace'],
      });
      return items.every(Boolean);
    }, isOver);
    if (!isOver()) {
      setCatalogStatus(areThere ? 'there' : 'late');
    }
  }

  const isRunning = status === 'running';
  const isForm = status === 'form';
  return (
    <Dialog
      isOpen
      // While it runs, it has to be stopped first.
      onOpenChange={isOpen => !isOpen && !isRunning && onClose()}
      width={640}
    >
      <DialogHeader>
        Import {count(isForm ? rest.length : objects.length)}
      </DialogHeader>
      <DialogBody>
        {/* Stays there, to try again with the same values. */}
        <div hidden={!isForm}>
          <Flex direction="column" gap="4">
            {importInfo.value && (
              <>
                <Text>
                  {objects.some(({ title }) => title)
                    ? 'Each file becomes an asset with the title below.'
                    : 'Each file becomes an asset with a title from its name.'}{' '}
                  What you choose here is for all of them.
                </Text>
                <ul
                  aria-label="Files"
                  style={{ ...LIST_STYLE, maxHeight: 160, overflowY: 'auto' }}
                >
                  {rest.map(file => (
                    <li key={file.key}>
                      <Text>
                        {file.title ? titleFor(file) : fileNameOf(file.key)}
                      </Text>
                      <KnownFields file={file} />
                    </li>
                  ))}
                </ul>
              </>
            )}
            <ImportForm
              id={formId}
              importInfo={importInfo}
              isRestricted={isRestricted}
              keys={rest.map(({ key }) => key)}
              workflowIds={workflowIds}
              onWorkflowIds={setWorkflowIds}
              onSubmit={submit}
            />
          </Flex>
        </div>
        {isRunning && (
          <Text role="status">
            {isStopping
              ? 'Stopping after this file…'
              : `${imported.size + failed.size} of ${count(
                  objects.length,
                )} done…`}
          </Text>
        )}
        {status === 'finished' && (
          <Flex direction="column" gap="3">
            <Outcome
              imported={[...imported.values()]}
              failed={[...failed].map(([key, message]) => ({ key, message }))}
              skipped={rest.length - failed.size}
              catalogStatus={catalogStatus}
            />
            <WorkflowsStarted {...started} />
          </Flex>
        )}
      </DialogBody>
      <DialogFooter>
        {isRunning ? (
          <Button
            variant="secondary"
            isDisabled={isStopping}
            onPress={() => {
              shouldStop.current = true;
              setIsStopping(true);
            }}
          >
            Stop
          </Button>
        ) : (
          <Button variant="secondary" onPress={onClose}>
            {isForm && importInfo.value ? 'Cancel' : 'Close'}
          </Button>
        )}
        {isForm && importInfo.value && (
          <Button type="submit" form={formId}>
            Import
          </Button>
        )}
        {status === 'finished' && rest.length > 0 && (
          <Button onPress={() => setStatus('form')}>Try the rest again</Button>
        )}
      </DialogFooter>
    </Dialog>
  );
}
