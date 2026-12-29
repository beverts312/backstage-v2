import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import {
  GcsCredentials,
  readGcsCredentials,
} from '@beverts312/backstage-plugin-gcs-node';

const DEFAULT_MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

export interface AwsSettings {
  region: string;
  /** The name of the role in other accounts. */
  role: string;
  credentials?: { accessKeyId: string; secretAccessKey: string };
}

export interface StorageSettings {
  maxUploadBytes: number;
  aws: AwsSettings;
  google: { projectId?: string; credentials?: GcsCredentials };
}

/** Reads `storage`. A bad config stops the backend from starting. */
export function readStorageConfig(config: Config): StorageSettings {
  const maxUploadBytes =
    config.getOptionalNumber('storage.maxUploadBytes') ??
    DEFAULT_MAX_UPLOAD_BYTES;
  if (!Number.isSafeInteger(maxUploadBytes) || maxUploadBytes <= 0) {
    throw new InputError(
      'Invalid config at storage.maxUploadBytes: it must be a positive whole number',
    );
  }
  const role =
    config.getOptionalString('storage.aws.role') ??
    'OrganizationAccountAccessRole';
  if (!/^[\w+=,.@/-]+$/.test(role) || role.startsWith('arn:')) {
    throw new InputError(
      'Invalid config at storage.aws.role: it must be the name of a role',
    );
  }
  const key = config.getOptionalConfig('storage.aws.credentials');
  const projectId = config.getOptionalString('storage.google.projectId');
  const credentials = readGcsCredentials(config, 'storage.google.credentials');
  return {
    maxUploadBytes,
    aws: {
      region: config.getOptionalString('storage.aws.region') ?? 'us-east-1',
      role,
      ...(key
        ? {
            credentials: {
              accessKeyId: key.getString('accessKeyId'),
              secretAccessKey: key.getString('secretAccessKey'),
            },
          }
        : {}),
    },
    google: {
      ...(projectId ? { projectId } : {}),
      ...(credentials ? { credentials } : {}),
    },
  };
}
