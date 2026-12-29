import { ConfigReader } from '@backstage/config';
import { mockServices } from '@backstage/backend-test-utils';
import { createHash, createHmac } from 'crypto';
import { createServer, IncomingMessage, Server } from 'http';
import { AddressInfo } from 'net';
import { createS3Service } from './createS3Service';

const SECRET = 'wasabi-secret-0123456789';
const wasabi = {
  name: 'footage',
  region: 'eu-central-1',
  endpoint: 'https://s3.eu-central-1.wasabisys.com',
  credentials: { accessKeyId: 'WASABIKEY', secretAccessKey: SECRET },
};
const serviceFor = (s3: object, logger = mockServices.logger.mock()) =>
  createS3Service({ config: new ConfigReader({ s3 } as any), logger });
const keyId = (url: URL) =>
  url.searchParams.get('X-Amz-Credential')?.split('/')[0];

describe('buckets in different stores', () => {
  const env = { ...process.env };
  beforeEach(() => {
    process.env.AWS_ACCESS_KEY_ID = 'AWSKEY';
    process.env.AWS_SECRET_ACCESS_KEY = 'aws-secret';
    delete process.env.AWS_SESSION_TOKEN;
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it('signs for each store with its own endpoint, region and key', async () => {
    const s3 = serviceFor({
      region: 'us-east-1',
      buckets: [
        { name: 'documents', prefix: 'root' },
        wasabi,
        { ...wasabi, name: 'by-path', forcePathStyle: true },
      ],
    });
    const sign = async (bucket: string) =>
      new URL(
        await s3.bucket(bucket).signedReadUrl('a b.mp4', {
          expiresIn: 900,
          contentType: 'video/mp4',
        }),
      );
    const aws = await sign('documents');
    expect(aws.host).toBe('documents.s3.us-east-1.amazonaws.com');
    expect(aws.pathname).toBe('/root/a%20b.mp4');
    expect(aws.searchParams.get('X-Amz-Expires')).toBe('900');
    expect(aws.searchParams.get('response-content-type')).toBe('video/mp4');
    expect(aws.searchParams.get('X-Amz-Signature')).toBeTruthy();
    // Only the host is signed, as a browser can't send other headers by itself.
    expect(aws.searchParams.get('X-Amz-SignedHeaders')).toBe('host');
    expect(keyId(aws)).toBe('AWSKEY');

    const other = await sign('footage');
    expect(other.host).toBe('footage.s3.eu-central-1.wasabisys.com');
    expect(other.searchParams.get('X-Amz-Credential')).toMatch(
      /^WASABIKEY\/\d{8}\/eu-central-1\/s3\//,
    );
    expect((await sign('by-path')).pathname).toBe('/by-path/a%20b.mp4');
  });

  it('signs the way S3 checks it', async () => {
    const url = new URL(
      await serviceFor({ buckets: [wasabi] })
        .bucket('footage')
        .signedReadUrl('d/ü (1)+&.mp4', {
          expiresIn: 60,
          contentType: 'video/mp4',
          download: "Jane's Größe.mp4",
        }),
    );
    const encode = (value: string) =>
      encodeURIComponent(value).replace(
        /[!'()*]/g,
        c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
      );
    // From the decoded values, as S3 does it.
    const params = [...url.searchParams]
      .filter(([name]) => name !== 'X-Amz-Signature')
      .map(([name, value]) => `${encode(name)}=${encode(value)}`)
      .sort()
      .join('&');
    const path = decodeURIComponent(url.pathname)
      .split('/')
      .map(encode)
      .join('/');
    const request = `GET\n${path}\n${params}\nhost:${url.host}\n\nhost\nUNSIGNED-PAYLOAD`;
    const [, ...scope] = url.searchParams.get('X-Amz-Credential')!.split('/');
    const text = [
      'AWS4-HMAC-SHA256',
      url.searchParams.get('X-Amz-Date'),
      scope.join('/'),
      createHash('sha256').update(request).digest('hex'),
    ].join('\n');
    const hmac = (key: string | Buffer, value: string) =>
      createHmac('sha256', key).update(value).digest();
    expect(url.searchParams.get('X-Amz-Signature')).toBe(
      hmac(scope.reduce(hmac, `AWS4${SECRET}` as any), text).toString('hex'),
    );
  });

  it('uses the settings of s3 for a bucket without its own', async () => {
    const s3 = serviceFor({
      region: 'us-east-1',
      endpoint: 'https://minio.example.com',
      forcePathStyle: true,
      buckets: [{ name: 'one' }, { ...wasabi, forcePathStyle: false }],
    });
    const sign = async (bucket: string) =>
      new URL(await s3.bucket(bucket).signedReadUrl('k', { expiresIn: 60 }));
    const one = await sign('one');
    expect(`${one.host}${one.pathname}`).toBe('minio.example.com/one/k');
    expect(keyId(one)).toBe('AWSKEY');
    expect((await sign('footage')).host).toBe(
      'footage.s3.eu-central-1.wasabisys.com',
    );
  });

  describe('with servers', () => {
    const servers: Server[] = [];
    const serve = async () => {
      const requests: IncomingMessage[] = [];
      const server = createServer((req, res) => {
        requests.push(req);
        res.setHeader('content-type', 'application/xml');
        if (req.url?.includes('list-type')) {
          res.end(
            '<ListBucketResult><Contents><Key>a/b</Key><Size>1</Size></Contents></ListBucketResult>',
          );
        } else {
          res.statusCode = 403;
          res.end('<Error><Code>AccessDenied</Code></Error>');
        }
      });
      servers.push(server);
      await new Promise<void>(done => {
        server.listen(0, '127.0.0.1', done);
      });
      const { port } = server.address() as AddressInfo;
      return { requests, endpoint: `http://127.0.0.1:${port}` };
    };
    afterEach(() => {
      servers.splice(0).forEach(server => {
        server.closeAllConnections();
        server.close();
      });
    });

    it('sends each request to its own store, and keeps secrets out', async () => {
      const [first, second] = [await serve(), await serve()];
      const logger = mockServices.logger.mock();
      const s3 = serviceFor(
        {
          region: 'us-east-1',
          endpoint: first.endpoint,
          forcePathStyle: true,
          buckets: [{ name: 'one' }, { ...wasabi, endpoint: second.endpoint }],
        },
        logger,
      );
      for (const bucket of ['one', 'footage']) {
        const { objects } = await s3.bucket(bucket).list({ recursive: true });
        expect(objects.map(o => o.key)).toEqual(['a/b']);
      }
      expect(first.requests).toHaveLength(1);
      expect(first.requests[0].url).not.toContain('delimiter');
      expect(first.requests[0].headers.authorization).toContain('AWSKEY/');
      expect(second.requests).toHaveLength(1);
      expect(second.requests[0].headers.authorization).toContain('WASABIKEY/');

      const error = await s3
        .bucket('footage')
        .download('k')
        .catch(e => e);
      expect(error.name).toBe('AccessDenied');
      expect(
        `${error.stack}${JSON.stringify(error)}${JSON.stringify(
          logger.info.mock.calls,
        )}`,
      ).not.toContain(SECRET);
    });
  });

  it.each([
    [{ accessKeyId: 'WASABIKEY' }, 'secretAccessKey'],
    [{ secretAccessKey: SECRET }, 'accessKeyId'],
    [{ accessKeyId: '', secretAccessKey: SECRET }, 'accessKeyId'],
    [
      { accessKeyId: 'WASABIKEY', secretAccessKey: [SECRET] },
      'secretAccessKey',
    ],
    [{}, 'accessKeyId'],
    [SECRET, 'accessKeyId'],
  ])('refuses half a key without showing it', (credentials, field) => {
    let message = '';
    try {
      serviceFor({ buckets: [{ ...wasabi, credentials }] });
    } catch (e) {
      message = String(e);
    }
    expect(message).toContain(`s3.buckets[0].credentials.${field}`);
    expect(message).not.toContain(SECRET);
  });
});
