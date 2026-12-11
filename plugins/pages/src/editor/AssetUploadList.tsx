import { Button, Flex, Text } from '@backstage/ui';
import { AssetUpload } from './useAssetUploads';

/** Uploads in progress, with their progress, and failed uploads to retry. */
export const AssetUploadList = ({
  uploads,
  onRetry,
  onDismiss,
}: {
  uploads: AssetUpload[];
  onRetry: (id: string) => void;
  onDismiss: (id: string) => void;
}) => {
  if (uploads.length === 0) {
    return null;
  }
  return (
    <Flex direction="column" gap="1" aria-label="Uploads" role="list">
      {uploads.map(upload => (
        <Flex key={upload.id} gap="2" align="center" role="listitem">
          {upload.status === 'uploading' ? (
            <>
              <Text variant="body-small">Uploading {upload.filename}</Text>
              <progress
                aria-label={`Uploading ${upload.filename}`}
                max={1}
                value={upload.progress}
                style={{ width: 120 }}
              />
              <Button
                size="small"
                variant="tertiary"
                onPress={() => onDismiss(upload.id)}
              >
                Cancel
              </Button>
            </>
          ) : (
            <>
              <Text variant="body-small" color="danger" role="alert">
                Could not upload {upload.filename}: {upload.error}
              </Text>
              <Button
                size="small"
                variant="tertiary"
                onPress={() => onRetry(upload.id)}
              >
                Retry
              </Button>
              <Button
                size="small"
                variant="tertiary"
                onPress={() => onDismiss(upload.id)}
              >
                Dismiss
              </Button>
            </>
          )}
        </Flex>
      ))}
    </Flex>
  );
};
