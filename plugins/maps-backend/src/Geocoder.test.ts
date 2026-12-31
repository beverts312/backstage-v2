import { Geocoder } from './Geocoder';
import { getPrecision } from './getPrecision';

const ADDRESS = '1 Secret Street/2, Denver & Co';

describe('getPrecision', () => {
  it.each([
    ['address', ['street_address']],
    ['address', ['premise', 'street_address']],
    ['address', ['establishment', 'point_of_interest']],
    ['city', ['locality', 'political']],
    ['city', ['postal_code']],
    ['city', ['neighborhood', 'political']],
    ['city', ['political', 'sublocality', 'sublocality_level_1']],
    ['city', ['route']],
    ['region', ['administrative_area_level_1', 'political']],
    ['region', ['administrative_area_level_2', 'political']],
    ['country', ['country', 'political']],
    // Never more exact than it is.
    ['region', ['establishment', 'natural_feature']],
    ['country', ['something_new']],
    ['country', []],
  ])('is %s for %j', (precision, types) => {
    expect(getPrecision(types)).toBe(precision);
  });
});

describe('Geocoder', () => {
  const fetchMock = jest.spyOn(global, 'fetch');
  const answer = (body: unknown, status = 200) =>
    fetchMock.mockResolvedValueOnce(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), {
        status,
      }),
    );
  const find = () => new Geocoder('the-key').find(ADDRESS);

  beforeEach(() => fetchMock.mockReset());
  afterAll(() => fetchMock.mockRestore());

  it('asks only for what it needs, with the key in a header', async () => {
    answer({
      results: [
        {
          location: { latitude: 39.7, longitude: -104.9 },
          types: ['locality'],
        },
        { location: { latitude: 1, longitude: 1 }, types: ['country'] },
      ],
    });
    expect(await find()).toEqual({
      latitude: 39.7,
      longitude: -104.9,
      precision: 'city',
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).not.toContain('the-key');
    expect(new URL(String(url)).searchParams.get('addressQuery')).toBe(ADDRESS);
    expect(init?.headers).toEqual({
      'X-Goog-Api-Key': 'the-key',
      'X-Goog-FieldMask': 'results.location,results.types',
    });
  });

  it('knows a position on the equator', async () => {
    answer({ results: [{ location: { longitude: 9 }, types: ['locality'] }] });
    expect(await find()).toMatchObject({ latitude: 0, longitude: 9 });
  });

  it.each([[{}], [{ results: [] }]])(
    'finds nothing in %j',
    async (body: object) => {
      answer(body);
      expect(await find()).toBeUndefined();
    },
  );

  it.each([
    [
      400,
      {
        error: {
          status: 'INVALID_ARGUMENT',
          message: `No ${ADDRESS}`,
          details: [{ reason: 'API_KEY_INVALID' }],
        },
      },
      'Google answered 400 (INVALID_ARGUMENT, API_KEY_INVALID)',
      true,
    ],
    [
      400,
      { error: { status: 'INVALID_ARGUMENT', message: `No ${ADDRESS}` } },
      'Google answered 400 (INVALID_ARGUMENT)',
      false,
    ],
    [
      429,
      { error: { status: 'RESOURCE_EXHAUSTED' } },
      'Google answered 429 (RESOURCE_EXHAUSTED)',
      true,
    ],
    [403, { error: { status: ADDRESS } }, 'Google answered 403', true],
    [500, `<p>${ADDRESS}</p>`, 'Google answered 500', false],
    [200, `<p>${ADDRESS}</p>`, 'Google answered without JSON', false],
    [
      200,
      { results: [{ types: ['locality'] }] },
      'Google answered without a location',
      false,
    ],
  ])(
    'fails without the address in the message, %s %j',
    async (status, body, message, affectsAll) => {
      answer(body, status);
      await expect(find()).rejects.toMatchObject({ message, affectsAll });
    },
  );

  it('fails without the address if Google cannot be reached', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError(`failed: ${ADDRESS}`));
    await expect(find()).rejects.toMatchObject({
      message: 'Could not reach Google: TypeError',
      affectsAll: true,
    });
  });
});

it('only sends the key without encryption to this machine', () => {
  expect(() => new Geocoder('key', 'http://maps.example/geocode')).toThrow(
    'must start with https://',
  );
  expect(() => new Geocoder('key', 'http://localhost:7007/x')).not.toThrow();
});
