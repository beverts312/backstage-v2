import { encodeMessage, MessageReader } from './protocol';

describe('protocol', () => {
  it('encodes as Kasa devices do', () => {
    // The start of the query that every Kasa client sends.
    expect(encodeMessage('{"system"').toString('hex')).toBe(
      '00000009d0f281f88bff9af7d5',
    );
  });

  it('decodes replies that arrive in pieces, or together', () => {
    const reader = new MessageReader();
    const data = Buffer.concat([
      encodeMessage('{"a":"é"}'),
      encodeMessage('{"b":2}'),
    ]);
    const messages = [...data].flatMap(byte => reader.push(Buffer.of(byte)));
    expect(messages).toEqual(['{"a":"é"}', '{"b":2}']);
    expect(new MessageReader().push(data)).toEqual(messages);
  });

  it('refuses a reply that is too long before it arrives', () => {
    expect(() =>
      new MessageReader().push(Buffer.from('HTTP/1.1 400 Bad Request')),
    ).toThrow('not a Kasa device');
  });
});
