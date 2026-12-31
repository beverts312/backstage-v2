import { loadProviders } from './providers';

it.each(['aws', 'cloudflare', 'google'])('loads the %s package', vendor => {
  expect(loadProviders([vendor])).toEqual([
    expect.objectContaining({ vendor, discover: expect.any(Function) }),
  ]);
});

it('loads a provider once for several sources', () => {
  const load = jest.fn(() => ({ createAwsProvider: () => ({}) }));
  expect(loadProviders(['aws', 'AWS'], load)).toHaveLength(1);
  expect(load).toHaveBeenCalledTimes(1);
});

it('names the package that is missing', () => {
  expect(() => loadProviders(['azure'])).toThrow(
    'npm install @beverts312/backstage-plugin-cloud-resources-import-azure',
  );
});

it('does not load what is not a vendor name', () => {
  const load = jest.fn();
  expect(() => loadProviders(['../evil'], load)).toThrow("isn't the name");
  expect(load).not.toHaveBeenCalled();
});

it('says when a package has no provider', () => {
  expect(() => loadProviders(['aws'], () => ({}))).toThrow(
    'has no createAwsProvider',
  );
});
