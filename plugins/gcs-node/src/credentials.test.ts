import { ConfigReader } from '@backstage/config';
import { Storage } from '@google-cloud/storage';
import { generateKeyPairSync } from 'crypto';
import { createGcsService } from './createGcsService';

jest.mock('@google-cloud/storage', () => ({
  Storage: jest.fn(() => ({ bucket: jest.fn() })),
}));

const privateKey = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
}).privateKey;
const key = {
  type: 'service_account',
  project_id: 'key-project',
  client_email: 'reader@example.com',
  private_key: privateKey,
};
const credentials = {
  client_email: 'reader@example.com',
  private_key: privateKey,
};

const configWith = (gcs: object) =>
  new ConfigReader({ gcs: { buckets: [{ name: 'files' }], ...gcs } } as any);

describe('gcs.credentials', () => {
  beforeEach(() => jest.clearAllMocks());

  it.each([
    ['nothing, for the default credentials', {}, {}],
    [
      'an object',
      { credentials: key },
      { projectId: 'key-project', credentials },
    ],
    [
      'JSON text, as from $file',
      { credentials: JSON.stringify(key) },
      { projectId: 'key-project', credentials },
    ],
    [
      'a key and another project',
      { credentials: key, projectId: 'p' },
      { projectId: 'p', credentials },
    ],
  ])('makes a client from %s', (_, gcs, expected) => {
    createGcsService({ config: configWith(gcs) }).bucket('files');
    expect(Storage).toHaveBeenCalledTimes(1);
    expect(Storage).toHaveBeenCalledWith(expected);
  });

  it.each([
    ['', /not valid JSON/],
    ['{"private_key": "hunter2', /not valid JSON/],
    ['"hunter2"', /must be a service account key/],
    [['hunter2'], /must be a service account key/],
    [{ private_key: 'hunter2' }, /no client_email/],
    [{ client_email: 'a@b.c' }, /private_key is missing/],
    [{ client_email: 'a@b.c', private_key: 'hunter2' }, /not a private key/],
  ])('stops the start for %j, without repeating it', (value, message) => {
    const config = configWith({ credentials: value });
    let error: Error | undefined;
    try {
      createGcsService({ config });
    } catch (e) {
      error = e as Error;
    }
    expect(error?.message).toMatch(message);
    expect(error?.stack).not.toContain('hunter2');
    expect(error?.cause).toBeUndefined();
  });
});
