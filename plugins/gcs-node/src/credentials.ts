import { Config } from '@backstage/config';
import { InputError } from '@backstage/errors';
import { createPrivateKey } from 'crypto';

/** The parts of a service account key that are used. */
export interface GcsCredentials {
  clientEmail: string;
  privateKey: string;
  projectId?: string;
}

// Says what is wrong without quoting the value or a parser's message, which
// could have part of the key in it.
function invalid(problem: string): InputError {
  return new InputError(`Invalid config at gcs.credentials: ${problem}`);
}

function isPrivateKey(value: string): boolean {
  try {
    createPrivateKey(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads `gcs.credentials`, or gives undefined to use Application Default
 * Credentials. Kept apart from `readGcsConfig`, whose result is passed around.
 */
export function readGcsCredentials(config: Config): GcsCredentials | undefined {
  let key: unknown = config.getOptional('gcs.credentials');
  if (key === undefined) {
    return undefined;
  }
  if (typeof key === 'string') {
    try {
      key = JSON.parse(key);
    } catch {
      throw invalid('it is not valid JSON');
    }
  }
  if (typeof key !== 'object' || key === null || Array.isArray(key)) {
    throw invalid('it must be a service account key');
  }
  const {
    client_email: clientEmail,
    private_key: privateKey,
    project_id: projectId,
  } = key as Record<string, unknown>;
  if (typeof clientEmail !== 'string' || !clientEmail) {
    throw invalid('it is not a service account key, as it has no client_email');
  }
  if (typeof privateKey !== 'string' || !isPrivateKey(privateKey)) {
    throw invalid('its private_key is missing or not a private key');
  }
  return {
    clientEmail,
    privateKey,
    ...(typeof projectId === 'string' && projectId ? { projectId } : {}),
  };
}
