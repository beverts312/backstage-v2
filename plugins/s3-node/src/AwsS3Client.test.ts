import { S3Client } from '@aws-sdk/client-s3';
import { Readable } from 'stream';
import { AwsS3Client } from './AwsS3Client';

it.each([
  [undefined, {}],
  [null, { IfNoneMatch: '*' }],
  ['abc', { IfMatch: '"abc"' }],
])('sends the condition of a write: %s', async (ifMatch, expected) => {
  const client = new S3Client({
    region: 'eu-central-1',
    credentials: { accessKeyId: 'a', secretAccessKey: 'b' },
  });
  const send = jest.spyOn(client, 'send').mockImplementation(async () => ({}));
  await new AwsS3Client(client).putObject({
    bucket: 'b',
    key: 'k',
    body: Buffer.from('x'),
    contentType: 'text/plain',
    ifMatch,
  });
  const { Bucket, Key, Body, ContentType, ...rest } = send.mock.calls[0][0]
    .input as Record<string, unknown>;
  expect(rest).toEqual(expected);
});

it('also refuses to write over an object when it uploads in parts', async () => {
  const client = new S3Client({
    region: 'eu-central-1',
    credentials: { accessKeyId: 'a', secretAccessKey: 'b' },
  });
  const sent: Array<{ name: string; input: any }> = [];
  jest.spyOn(client, 'send').mockImplementation(async (command: any) => {
    sent.push({ name: command.constructor.name, input: command.input });
    return { UploadId: '1', ETag: '"x"' };
  });
  await new AwsS3Client(client).putObject({
    bucket: 'acme-media',
    key: 'proxy.mp4',
    body: Readable.from([Buffer.alloc(6 * 1024 * 1024), Buffer.alloc(1024)]),
    contentType: 'video/mp4',
    ifMatch: null,
  });
  expect(sent.map(({ name }) => name)).toEqual([
    'CreateMultipartUploadCommand',
    'UploadPartCommand',
    'UploadPartCommand',
    'CompleteMultipartUploadCommand',
  ]);
  expect(sent.at(-1)!.input).toMatchObject({ IfNoneMatch: '*' });
});

it('names the account that must own the bucket in every request', async () => {
  const client = new S3Client({
    region: 'eu-central-1',
    credentials: { accessKeyId: 'a', secretAccessKey: 'b' },
  });
  const send = jest.spyOn(client, 'send').mockImplementation(async () => ({}));
  const s3 = new AwsS3Client(client, { expectedBucketOwner: '123456789012' });
  const object = { bucket: 'b', key: 'k' };
  await s3.putObject({
    ...object,
    body: Buffer.from('x'),
    contentType: 'text/plain',
  });
  await s3.headObject(object);
  await s3.getObject(object);
  await s3.deleteObject(object);
  await s3.listObjects({ bucket: 'b', prefix: '' });
  expect(send).toHaveBeenCalledTimes(5);
  for (const [{ input }] of send.mock.calls) {
    expect(input).toMatchObject({ ExpectedBucketOwner: '123456789012' });
  }
});
