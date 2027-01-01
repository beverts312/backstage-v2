import { Entity } from '@backstage/catalog-model';
import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { EntityDisplayName } from '@backstage/plugin-catalog-react';
import {
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
  Flex,
  Link,
  Text,
} from '@backstage/ui';
import {
  MediaAssetChange,
  MediaImportJob,
  MediaImportJobFile,
  MediaImportWorkflow,
} from '@beverts312/backstage-plugin-media-common';
import { useEffect, useId, useRef, useState } from 'react';
import { MediaApi, mediaApiRef } from '../../api';
import { formatCapturedAt } from '../../format';
import { importsRouteRef } from '../../routes';
import { messageOf } from '../EditAsset/useSave';
import { ImportJobView } from '../Imports/ImportJobView';
import { useImportJob } from '../Imports/useImportJob';
import { isRunning } from '../Scans/ScanStatus';
import { fileNameOf, ImportForm, titleOf, useImportInfo } from './ImportForm';
import { getChosen } from './ImportWorkflows';

/** How many files the form lists, so that thousands don't make it slow. */
const MAX_SHOWN = 100;
/** The longest title that an asset can have. */
const MAX_TITLE = 500;

const LIST_STYLE = {
  margin: 0,
  paddingInlineStart: 20,
  overflowWrap: 'anywhere',
} as const;

const count = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`;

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
  /** The IDs of workflows, such as `thumbnail`, that are ticked at first if they are there.
   * Those that run automatically have nothing to tick. */
  workflowIds?: string[];
  /**
   * Called when an import starts in the background, with its files. If the dialog is still
   * open when it ends, called again with those that are assets now.
   */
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
 * names unless they have one, and what people choose is the same for all. The backend does
 * the work, so the dialog can be closed meanwhile.
 */
export function ImportAssetsDialog<T extends MediaImportFile>(
  props: MediaImportDialogProps<T>,
) {
  const { entity, objects, isRestricted, onClose } = props;
  const mediaApi = useApi(mediaApiRef);
  const formId = useId();
  const importInfo = useImportInfo(entity);
  const importsPath = useRouteRef(importsRouteRef)?.();
  const [workflowIds, setWorkflowIds] = useState(props.workflowIds ?? []);
  /** Those to import. After a try, those that it left. */
  const [rest, setRest] = useState(objects);
  const [started, setStarted] = useState<MediaImportJob>();
  const [isForm, setIsForm] = useState(true);
  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState<Error>();
  const { job, error, stop, isStopping } = useImportJob(started);
  const onDone = useRef(props.onDone);
  onDone.current = props.onDone;

  async function submit({ details, relatedTo, sharing }: MediaAssetChange) {
    const { title: _, ...shared } = details!;
    setStartError(undefined);
    setIsStarting(true);
    try {
      setStarted(
        await mediaApi.startImportJob({
          bucket: importInfo.bucket,
          files: rest.map(file => ({
            path: file.key,
            title: titleFor(file),
            ...(file.capturedAt && { capturedAt: file.capturedAt }),
            ...(file.relatedTo?.length && { relatedTo: file.relatedTo }),
          })),
          details: shared,
          ...(relatedTo?.length && { relatedTo }),
          sharing: sharing!,
          ...getWorkflows(importInfo.value?.info.workflows, workflowIds, rest),
        }),
      );
      setIsForm(false);
      onDone.current(rest);
    } catch (e) {
      setStartError(e as Error);
    } finally {
      setIsStarting(false);
    }
  }

  const overId = job && !isRunning(job) ? job.id : undefined;
  const [filesError, setFilesError] = useState<Error>();
  /** The import that `rest` is from. */
  const [restOf, setRestOf] = useState<string>();
  useEffect(() => {
    if (!overId) {
      return undefined;
    }
    let isGone = false;
    setFilesError(undefined);
    getStates(mediaApi, overId).then(
      states => {
        if (!isGone) {
          setRestOf(overId);
          setRest(
            objects.filter(({ key }) =>
              ['failed', 'skipped'].includes(states.get(key)!),
            ),
          );
          onDone.current(
            objects.filter(({ key }) => states.get(key) === 'imported'),
          );
        }
      },
      e => !isGone && setFilesError(e),
    );
    return () => {
      isGone = true;
    };
    // The objects are only those of the time when it ended.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mediaApi, overId]);

  const left = started ? rest.length - started.total : 0;
  const canRetry = overId !== undefined && restOf === overId && rest.length > 0;
  return (
    <Dialog isOpen onOpenChange={isOpen => !isOpen && onClose()} width={640}>
      <DialogHeader>
        Import {count(isForm || !job ? rest.length : job.total)}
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
                  {rest.slice(0, MAX_SHOWN).map(file => (
                    <li key={file.key}>
                      <Text>
                        {file.title ? titleFor(file) : fileNameOf(file.key)}
                      </Text>
                      <KnownFields file={file} />
                    </li>
                  ))}
                </ul>
                {rest.length > MAX_SHOWN && (
                  <Text variant="body-small" color="secondary">
                    And {count(rest.length - MAX_SHOWN)} more.
                  </Text>
                )}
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
            {startError && (
              <Alert
                status="danger"
                icon
                role="alert"
                title="The import can't be started"
                description={messageOf(startError)}
              />
            )}
          </Flex>
        </div>
        {!isForm && job && (
          <Flex direction="column" gap="3">
            {isRunning(job) && left > 0 && (
              <Text>
                Another import has {count(left)} of these already, so this one
                leaves them out.
              </Text>
            )}
            <ImportJobView job={job} error={error ?? filesError} />
            {importsPath && (
              <Link href={importsPath}>See all your imports</Link>
            )}
          </Flex>
        )}
      </DialogBody>
      <DialogFooter>
        {!isForm && job && isRunning(job) && (
          <Button
            variant="secondary"
            isPending={isStopping || job.isStopping}
            onPress={stop}
          >
            Stop
          </Button>
        )}
        <Button variant="secondary" onPress={onClose}>
          {isForm && importInfo.value ? 'Cancel' : 'Close'}
        </Button>
        {isForm && importInfo.value && (
          <Button type="submit" form={formId} isPending={isStarting}>
            Import
          </Button>
        )}
        {!isForm && canRetry && (
          <Button onPress={() => setIsForm(true)}>Try the rest again</Button>
        )}
      </DialogFooter>
    </Dialog>
  );
}

/** Those that the user chose, and that are for any of the files. */
function getWorkflows(
  workflows: MediaImportWorkflow[] | undefined,
  ids: string[],
  files: MediaImportFile[],
): { workflows?: string[] } {
  const chosen = new Set(
    files.flatMap(({ key }) =>
      getChosen(workflows, ids, key).map(({ id }) => id),
    ),
  );
  return chosen.size ? { workflows: [...chosen] } : {};
}

/** What became of each file of an import, by its path. */
async function getStates(
  mediaApi: MediaApi,
  id: string,
): Promise<Map<string, MediaImportJobFile['state']>> {
  const states = new Map<string, MediaImportJobFile['state']>();
  let after: number | undefined;
  do {
    const page = await mediaApi.getImportJobFiles(id, { after, limit: 1000 });
    page.files.forEach(({ path, state }) => states.set(path, state));
    after = page.nextAfter;
  } while (after !== undefined);
  return states;
}
