import { parseEntityRef } from '@backstage/catalog-model';
import { useApi, useRouteRef } from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  Alert,
  Checkbox,
  CheckboxGroup,
  Flex,
  Link,
  Text,
} from '@backstage/ui';
import {
  getMediaFormat,
  MediaImportWorkflow,
} from '@beverts312/backstage-plugin-media-common';
import { useCallback, useId, useState } from 'react';
import { mediaApiRef } from '../../api';
import { workflowRunsRouteRef } from '../../routes';
import { messageOf, waitUntil } from '../EditAsset/useSave';

/** Whether a workflow can work with a file. None can with an SVG. */
export function isForFile({ types }: MediaImportWorkflow, key: string) {
  const format = getMediaFormat(key);
  return (
    format !== undefined &&
    format.mimeType !== 'image/svg+xml' &&
    types.includes(format.type)
  );
}

/**
 * Those to start on the asset of a file. Never those that are automatic, as the backend
 * starts them.
 */
export const getChosen = (
  workflows: MediaImportWorkflow[] | undefined,
  ids: string[],
  key: string,
) =>
  (workflows ?? []).filter(
    workflow =>
      !workflow.isAutomatic &&
      ids.includes(workflow.id) &&
      isForFile(workflow, key),
  );

/**
 * Asks which workflows to run on new assets, and says which run by themselves. Nothing if
 * there are none for the files.
 */
export function WorkflowChoices(props: {
  workflows: MediaImportWorkflow[];
  /** The files to import. */
  keys: string[];
  /** The IDs of those that are chosen. */
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const { workflows, keys, value, onChange } = props;
  const labelId = useId();
  const choices = workflows
    .map(workflow => ({
      ...workflow,
      count: keys.filter(key => isForFile(workflow, key)).length,
    }))
    .filter(({ count }) => count > 0);
  if (!choices.length) {
    return null;
  }
  const automatic = choices.filter(({ isAutomatic }) => isAutomatic);
  const optional = choices.filter(({ isAutomatic }) => !isAutomatic);
  const describe = ({
    title,
    description,
    count,
  }: (typeof choices)[number]) => (
    <Flex direction="column" gap="0.5">
      <Text>{title}</Text>
      <Text variant="body-small" color="secondary">
        {[
          description,
          count < keys.length && `For ${count} of ${keys.length} files.`,
        ]
          .filter(Boolean)
          .join(' ')}
      </Text>
    </Flex>
  );
  return (
    <>
      {automatic.length > 0 && (
        <Flex direction="column" gap="2">
          <Text id={labelId} weight="bold">
            Runs automatically
          </Text>
          <ul
            aria-labelledby={labelId}
            style={{ margin: 0, paddingInlineStart: 20 }}
          >
            {automatic.map(workflow => (
              <li key={workflow.id}>{describe(workflow)}</li>
            ))}
          </ul>
        </Flex>
      )}
      {optional.length > 0 && (
        <CheckboxGroup
          label="Run after the import"
          value={value}
          onChange={onChange}
        >
          {optional.map(workflow => (
            <Checkbox key={workflow.id} value={workflow.id}>
              {describe(workflow)}
            </Checkbox>
          ))}
        </CheckboxGroup>
      )}
    </>
  );
}

interface Started {
  /** How many runs are still to start. */
  pending: number;
  started: number;
  failed: Array<{ asset: string; workflow: string; message: string }>;
}

/** What to run on a new asset. */
export interface NewAsset {
  /** The entity ref. */
  asset: string;
  workflows: MediaImportWorkflow[];
}

/**
 * Starts workflows on new assets, each as soon as the catalog has the asset, as workers
 * need it from there. It goes on after the dialog is closed.
 */
export function useNewAssetWorkflows() {
  const mediaApi = useApi(mediaApiRef);
  const catalogApi = useApi(catalogApiRef);
  const [state, setState] = useState<Started>({
    ...{ pending: 0, started: 0, failed: [] },
  });

  const start = useCallback(
    async (assets: NewAsset[]) => {
      const waiting = new Map(
        assets
          .filter(({ workflows }) => workflows.length)
          .map(({ asset, workflows }) => [asset, workflows]),
      );
      const total = [...waiting.values()].flat().length;
      if (!total) {
        return;
      }
      setState(now => ({ ...now, pending: now.pending + total }));
      const settle = (
        asset: string,
        { title }: MediaImportWorkflow,
        message?: string,
      ) =>
        setState(now => ({
          pending: now.pending - 1,
          started: now.started + (message === undefined ? 1 : 0),
          failed:
            message === undefined
              ? now.failed
              : [...now.failed, { asset, workflow: title, message }],
        }));

      const startThoseThere = async () => {
        const entityRefs = [...waiting.keys()];
        const { items } = await catalogApi.getEntitiesByRefs({
          entityRefs,
          fields: ['kind', 'metadata.name', 'metadata.namespace'],
        });
        // One by one, so that many files are no burden for the backend.
        for (const asset of entityRefs.filter((_, index) => items[index])) {
          const workflows = waiting.get(asset)!;
          waiting.delete(asset);
          for (const workflow of workflows) {
            try {
              await mediaApi.startWorkflow(parseEntityRef(asset), workflow.id);
              settle(asset, workflow);
            } catch (e) {
              settle(asset, workflow, messageOf(e as Error));
            }
          }
        }
        return waiting.size === 0;
      };
      // Many assets can take longer, so only give up once no more of them turn up.
      let before;
      do {
        before = waiting.size;
      } while (
        !(await waitUntil(startThoseThere, () => false)) &&
        waiting.size < before
      );
      for (const [asset, workflows] of waiting) {
        for (const workflow of workflows) {
          settle(
            asset,
            workflow,
            "The catalog doesn't have the asset yet. Run it on its page later.",
          );
        }
      }
    },
    [mediaApi, catalogApi],
  );

  return { ...state, start };
}

const runs = (n: number) => `${n} workflow ${n === 1 ? 'run' : 'runs'}`;

/** How far {@link useNewAssetWorkflows} is. Nothing if there was nothing to start. */
export function WorkflowsStarted(props: Started) {
  const { pending, started, failed } = props;
  const runsLink = useRouteRef(workflowRunsRouteRef)?.();
  return (
    <>
      {pending > 0 && (
        <Text role="status">
          {`${runs(
            pending,
          )} will start once the catalog has the assets. You can close this, but don't close or reload Backstage until then.`}
        </Text>
      )}
      {started > 0 && (
        <>
          <Alert
            status="success"
            icon
            role="status"
            title={`Started ${runs(started)}`}
          />
          {runsLink && <Link href={runsLink}>See how the runs go</Link>}
        </>
      )}
      {failed.length > 0 && (
        <>
          <Alert
            status="danger"
            icon
            role="alert"
            title={`Could not start ${runs(failed.length)}`}
          />
          <ul
            style={{
              margin: 0,
              paddingInlineStart: 20,
              overflowWrap: 'anywhere',
            }}
          >
            {failed.map(({ asset, workflow, message }) => (
              <li key={`${asset} ${workflow}`}>
                <Text>
                  {workflow} on {parseEntityRef(asset).name}: {message}
                </Text>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
