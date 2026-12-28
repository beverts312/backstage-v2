import { ListQueuesCommand, SQSClient } from '@aws-sdk/client-sqs';
import { Sessions } from './session';

// Without a mocked client, so the SDK's own retries run.
it('retries throttled requests', async () => {
  const config = new Sessions('us-east-1', async () => ({
    accessKeyId: 'a',
    secretAccessKey: 'b',
  })).baseConfig();
  const answers = [
    { statusCode: 400, body: { __type: 'ThrottlingException' } },
    { statusCode: 200, body: { QueueUrls: ['https://sqs.example/1/orders'] } },
  ];
  const handle = jest.fn(async () => {
    const { statusCode, body } = answers.shift()!;
    return {
      response: {
        statusCode,
        headers: { 'content-type': 'application/x-amz-json-1.0' },
        body: Buffer.from(JSON.stringify(body)),
      },
    };
  });
  const client = new SQSClient({
    ...config,
    requestHandler: { handle } as any,
  });
  const { QueueUrls } = await client.send(new ListQueuesCommand({}));
  expect(QueueUrls).toHaveLength(1);
  expect(handle).toHaveBeenCalledTimes(2);
});
