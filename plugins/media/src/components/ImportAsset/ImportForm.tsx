import { Entity, stringifyEntityRef } from '@backstage/catalog-model';
import { identityApiRef, useApi } from '@backstage/frontend-plugin-api';
import { Alert, Skeleton, Text } from '@backstage/ui';
import { MediaAssetChange } from '@beverts312/backstage-plugin-media-common';
import useAsync from 'react-use/esm/useAsync';
import { mediaApiRef } from '../../api';
import { AssetForm } from '../EditAsset/AssetForm';
import { messageOf } from '../EditAsset/useSave';
import { toValues } from '../EditAsset/values';
import { WorkflowChoices } from './ImportWorkflows';

export const fileNameOf = (key: string) => key.slice(key.lastIndexOf('/') + 1);

/** `day 1/beach_at-dawn.final.mov` becomes `beach at dawn.final`. */
export const titleOf = (key: string) =>
  fileNameOf(key)
    .replace(/\.[^.]+$/, '')
    .replace(/[_\s-]+/g, ' ')
    .trim();

/** What to know before files of a bucket are imported. Has an error if none can be. */
export function useImportInfo(entity: Entity) {
  const mediaApi = useApi(mediaApiRef);
  const identityApi = useApi(identityApiRef);
  const bucket = stringifyEntityRef(entity);
  const state = useAsync(async () => {
    const [info, { userEntityRef }] = await Promise.all([
      mediaApi.getImportInfo(bucket),
      identityApi.getBackstageIdentity(),
    ]);
    return { info, userEntityRef };
  }, [mediaApi, identityApi, bucket]);
  return { bucket, ...state };
}

/** Asks for what new assets need, or says why there can't be any. */
export function ImportForm(props: {
  /** For the button that submits it. */
  id: string;
  importInfo: ReturnType<typeof useImportInfo>;
  title?: string;
  /** The name of the file. Without it, the form is for many and has no title. */
  shownTitle?: string;
  /** Whether it starts with only the user as viewer. */
  isRestricted?: boolean;
  /** The files to import. */
  keys: string[];
  /** The IDs of the workflows to run on the new assets. */
  workflowIds: string[];
  onWorkflowIds: (ids: string[]) => void;
  onSubmit: (change: MediaAssetChange) => void;
}) {
  const { id, importInfo, title, shownTitle, isRestricted, onSubmit } = props;
  const { keys, workflowIds, onWorkflowIds } = props;
  const { value, error } = importInfo;
  if (error) {
    return (
      <Alert
        status="danger"
        icon
        role="alert"
        title="This can't be imported"
        description={messageOf(error)}
      />
    );
  }
  if (!value) {
    return (
      <div role="status" aria-label="Loading">
        <Skeleton height={200} />
      </div>
    );
  }
  const { info, userEntityRef } = value;
  const isOne = shownTitle !== undefined;
  return (
    <>
      {info.isPublic && (
        <Alert
          status="warning"
          icon
          title="This bucket is public"
          description={
            isOne
              ? 'People can read the file without Backstage, so the asset has to be for everyone.'
              : 'People can read the files without Backstage, so the assets have to be for everyone.'
          }
        />
      )}
      <AssetForm
        id={id}
        initial={toValues({ title, tags: [] }, [], {
          owner: userEntityRef,
          ...(isRestricted &&
            !info.isPublic && { access: { readers: [userEntityRef] } }),
        })}
        shownTitle={shownTitle}
        canShare
        onSubmit={onSubmit}
      />
      <WorkflowChoices
        workflows={info.workflows ?? []}
        keys={keys}
        value={workflowIds}
        onChange={onWorkflowIds}
      />
      <Text
        variant="body-small"
        color="secondary"
        style={{ overflowWrap: 'anywhere' }}
      >
        {isOne
          ? "The file stays where it is. The asset's YAML goes to "
          : 'The files stay where they are. The YAML of each asset goes to '}
        {info.target}
      </Text>
    </>
  );
}
