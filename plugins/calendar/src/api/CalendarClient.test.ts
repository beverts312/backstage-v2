import { CalendarClient } from './CalendarClient';

describe('CalendarClient', () => {
  it('sends the range as from and to', async () => {
    const fetch = jest.fn(
      async (_url: string) =>
        new Response(JSON.stringify({ items: [] }), {
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    const client = new CalendarClient({
      discoveryApi: { getBaseUrl: async () => 'http://backend/api/calendar' },
      fetchApi: { fetch: fetch as any },
    });

    await client.listOccurrences({
      from: new Date('2026-12-01T07:00:00Z'),
      to: new Date('2027-01-01T07:00:00Z'),
      category: 'holiday',
    });

    const url = new URL(fetch.mock.calls[0][0]);
    expect(url.pathname).toBe('/api/calendar/occurrences');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      from: '2026-12-01T07:00:00.000Z',
      to: '2027-01-01T07:00:00.000Z',
      category: 'holiday',
    });
  });

  it('throws a ResponseError for an error response', async () => {
    const client = new CalendarClient({
      discoveryApi: { getBaseUrl: async () => 'http://backend/api/calendar' },
      fetchApi: {
        fetch: (async () =>
          new Response(
            JSON.stringify({
              error: { name: 'NotAllowedError', message: 'Nope' },
              request: { method: 'DELETE', url: '/events/x' },
              response: { statusCode: 403 },
            }),
            { status: 403, headers: { 'Content-Type': 'application/json' } },
          )) as any,
      },
    });
    await expect(
      client.deleteEvent('00000000-0000-4000-8000-000000000001'),
    ).rejects.toMatchObject({ name: 'ResponseError' });
  });
});
