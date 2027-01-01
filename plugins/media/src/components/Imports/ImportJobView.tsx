import { parseEntityRef } from '@backstage/catalog-model';
import { useApi } from '@backstage/frontend-plugin-api';
import { catalogApiRef, EntityRefLink } from '@backstage/plugin-catalog-react';
import { Alert, Button, Flex, Text } from '@backstage/ui';
import {
  MediaImportJob,
  MediaImportJobFile,
  MediaImportJobFileList,
} from '@beverts312/backstage-plugin-media-common';
import { useEffect, useState } from 'react';
import { mediaApiRef } from '../../api';
import { messageOf, waitUntil } from '../EditAsset/useSave';
import { fileNameOf } from '../ImportAsset/ImportForm';
import { isRunning } from '../Scans/ScanStatus';

const PAGE_SIZE = 100;

export const count = (n: number) =>
  `${n.toLocaleString()} ${n === 1 ? 'file' : 'files'}`;

export const describeProgress = ({ imported, failed, total }: MediaImportJob) =>
  `${(imported + failed).toLocaleString()} of ${count(total)} done`;

/** Which of these assets the catalog has. Asks again for a while, as it takes some seconds. */
function useInCatalog(refs: string[]): ReadonlySet<string> {
  const catalogApi = useApi(catalogApiRef);
  const [there, setThere] = useState<ReadonlySet<string>>(new Set());
  const key = refs.join(' ');
  useEffect(() => {
    let isGone = false;
    const entityRefs = key ? key.split(' ') : [];
    const check = async () => {
      const { items } = await catalogApi.getEntitiesByRefs({
        entityRefs,
        fields: ['kind', 'metadata.name', 'metadata.namespace'],
      });
      if (!isGone) {
        setThere(new Set(entityRefs.filter((_, i) => items[i])));
      }
      return items.every(Boolean);
    };
    if (entityRefs.length) {
      check()
        .catch(() => false)
        .then(isDone => isDone || waitUntil(check, () => isGone));
    }
    return () => {
      isGone = true;
    };
  }, [catalogApi, key]);
  return there;
}

/** The files of an import that is over with the same outcome, a page at a time. */
function FileList(props: {
  id: string;
  state: MediaImportJobFile['state'];
  label: string;
}) {
  const { id, state, label } = props;
  const mediaApi = useApi(mediaApiRef);
  const [list, setList] = useState<MediaImportJobFileList>();
  const [after, setAfter] = useState<number>();
  const [error, setError] = useState<Error>();
  useEffect(() => {
    let isGone = false;
    setError(undefined);
    mediaApi.getImportJobFiles(id, { state, after, limit: PAGE_SIZE }).then(
      page =>
        !isGone &&
        setList(before => ({
          ...page,
          files: [
            ...((after !== undefined && before?.files) || []),
            ...page.files,
          ],
        })),
      e => !isGone && setError(e),
    );
    return () => {
      isGone = true;
    };
  }, [mediaApi, id, state, after]);
  const next = list?.nextAfter;
  const there = useInCatalog(
    list?.files.flatMap(({ entityRef }) => entityRef ?? []) ?? [],
  );
  return (
    <>
      {error && <Text color="danger">{messageOf(error)}</Text>}
      <ul
        aria-label={label}
        style={{ margin: 0, paddingInlineStart: 20, overflowWrap: 'anywhere' }}
      >
        {list?.files.map(({ path, entityRef, message }) => (
          <li key={path}>
            {entityRef && there.has(entityRef) ? (
              <EntityRefLink entityRef={entityRef}>
                {parseEntityRef(entityRef).name}
              </EntityRefLink>
            ) : (
              <Text>
                {entityRef ? parseEntityRef(entityRef).name : fileNameOf(path)}
                {message && `: ${message}`}
              </Text>
            )}
          </li>
        ))}
      </ul>
      {next !== undefined && (
        <div>
          <Button
            variant="secondary"
            isPending={after === next && !error}
            onPress={() => setAfter(next)}
          >
            Load more
          </Button>
        </div>
      )}
    </>
  );
}

/** How far an import is, or what became of its files. */
export function ImportJobView(props: { job: MediaImportJob; error?: Error }) {
  const { job, error } = props;
  const { id, total, imported, failed } = job;
  const skipped = total - imported - failed;
  return (
    <Flex direction="column" gap="3">
      {error && (
        <Alert
          status="danger"
          icon
          role="alert"
          title="That didn't work"
          description={messageOf(error)}
        />
      )}
      {isRunning(job) ? (
        <Alert
          status="info"
          loading
          role="status"
          title={
            job.isStopping
              ? 'Stopping after this file…'
              : `${describeProgress(job)}…`
          }
          description="It goes on if you close this, or leave Backstage."
        />
      ) : (
        <>
          {imported > 0 && (
            <>
              <Alert
                status="success"
                icon
                role="status"
                title={`Imported ${count(imported)}`}
                description="The catalog can take some seconds to show new assets."
              />
              <FileList key={id} id={id} state="imported" label="Imported" />
            </>
          )}
          {failed > 0 && (
            <>
              <Alert
                status="danger"
                icon
                role="alert"
                title={`Could not import ${count(failed)}`}
              />
              <FileList key={id} id={id} state="failed" label="Failed" />
            </>
          )}
          {skipped > 0 && (
            <Alert
              status="info"
              icon
              title={`Stopped before ${count(skipped)}`}
            />
          )}
        </>
      )}
    </Flex>
  );
}
