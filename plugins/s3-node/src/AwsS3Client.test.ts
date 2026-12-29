import { S3Client } from '@aws-sdk/client-s3';
import { AwsS3Client } from './AwsS3Client';

it.each([
  [undefined, {}],
  [null, { IfNoneMatch: '*' }],
  ['abc', { IfMatch: '"abc"' }],
])('sends the condition of a write: %s', async (ifMatch, expected) => {
  const send = jest.fn(async (_command: { input: object }) => ({}));
  await new AwsS3Client({ send } as unknown as S3Client).putObject({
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
