import { ConfigReader } from '@backstage/config';
import { createVerify, createHash, generateKeyPairSync } from 'crypto';
import { createGcsService } from './createGcsService';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

it('signs with the key in gcs.credentials, without a request', async () => {
  const gcs = createGcsService({
    config: new ConfigReader({
      gcs: {
        credentials: {
          client_email: 'reader@example.com',
          private_key: privateKey,
        },
        buckets: [{ name: 'files', prefix: 'root' }],
      },
    }),
  });
  const url = new URL(
    await gcs.bucket('files').signedReadUrl('a b.mp4', {
      expiresIn: 604800,
      contentType: 'video/mp4',
      download: 'Größe.mp4',
    }),
  );
  expect(`${url.origin}${url.pathname}`).toBe(
    'https://storage.googleapis.com/files/root/a%20b.mp4',
  );
  const { searchParams: params } = url;
  expect(params.get('X-Goog-Expires')).toBe('604800');
  expect(params.get('X-Goog-Credential')).toMatch(/^reader@example\.com\//);
  expect(params.get('response-content-type')).toBe('video/mp4');
  expect(params.get('response-content-disposition')).toContain('Gr%C3%B6');
  // Only the host is signed, as a browser can't send other headers by itself.
  expect(params.get('X-Goog-SignedHeaders')).toBe('host');

  // Check the signature as Cloud Storage does, from the URL itself.
  const query = url.search
    .slice(1)
    .split('&')
    .filter(p => !p.startsWith('X-Goog-Signature='))
    .sort()
    .join('&');
  const request = `GET\n${url.pathname}\n${query}\nhost:${url.host}\n\nhost\nUNSIGNED-PAYLOAD`;
  const text = [
    'GOOG4-RSA-SHA256',
    params.get('X-Goog-Date'),
    params.get('X-Goog-Credential')!.split('/').slice(1).join('/'),
    createHash('sha256').update(request).digest('hex'),
  ].join('\n');
  expect(
    createVerify('RSA-SHA256')
      .update(text)
      .verify(publicKey, params.get('X-Goog-Signature')!, 'hex'),
  ).toBe(true);
});
