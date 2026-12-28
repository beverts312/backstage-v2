import { MAX_PAYLOAD_BYTES, toPayload, toPayloads } from './payloads';

const raw = (encoding: string, data = '') => ({
  metadata: { encoding: Buffer.from(encoding) },
  data: Buffer.from(data),
});

describe('toPayload', () => {
  it.each([
    ['json/plain', '{"a":[1]}', { a: [1] }],
    ['json/plain', 'false', false],
    ['json/protobuf', '{"b":2}', { b: 2 }],
    ['binary/null', '', null],
  ])('reads %s %s', (encoding, data, value) => {
    expect(toPayload(raw(encoding, data))).toEqual({
      encoding,
      sizeBytes: data.length,
      value,
    });
  });

  it.each([
    ['binary/plain', 'bytes'],
    ['binary/encrypted', 'secret'],
    ['json/plain', '{broken'],
  ])('only describes %s %s', (encoding, data) => {
    expect(toPayload(raw(encoding, data))).toEqual({
      encoding,
      sizeBytes: data.length,
      omitted: 'not-json',
    });
  });

  it('has a size limit', () => {
    const fits = JSON.stringify('x'.repeat(MAX_PAYLOAD_BYTES - 2));
    expect(toPayload(raw('json/plain', fits)).omitted).toBeUndefined();
    expect(toPayload(raw('json/plain', `${fits} `))).toEqual({
      encoding: 'json/plain',
      sizeBytes: MAX_PAYLOAD_BYTES + 1,
      omitted: 'too-large',
    });
  });

  it('copes with nothing', () => {
    expect(toPayload({})).toEqual({
      encoding: 'unknown',
      sizeBytes: 0,
      omitted: 'not-json',
    });
    expect(toPayloads(undefined)).toEqual([]);
  });
});
