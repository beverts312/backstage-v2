import { mockApis, TestApiProvider } from '@backstage/frontend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { act, renderHook, waitFor } from '@testing-library/react';
import { PropsWithChildren } from 'react';
import { SWRConfig } from 'swr';
import { placesApiRef } from '../client';
import { useCanSetPlaces } from './useCanSetPlaces';

function render(options: { allowed?: boolean; placesApi?: object }) {
  const { allowed = true, placesApi } = options;
  const apis = [
    mockApis.permission({
      authorize: allowed ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
    }),
    ...(placesApi ? [[placesApiRef, placesApi]] : []),
  ];
  const wrapper = ({ children }: PropsWithChildren<{}>) => (
    <TestApiProvider apis={apis as any}>
      {/* Permissions are cached. */}
      <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
    </TestApiProvider>
  );
  return renderHook(() => useCanSetPlaces(), { wrapper }).result;
}

const backend = (has: boolean) => ({ hasBackend: jest.fn(async () => has) });

it('is true with the permission and the backend', async () => {
  const result = render({ placesApi: backend(true) });
  await waitFor(() => expect(result.current).toBe(true));
});

it.each([
  ['the permission', { allowed: false, placesApi: backend(true) }],
  ['the backend', { placesApi: backend(false) }],
  ['an answer', { placesApi: { hasBackend: async () => Promise.reject() } }],
  ['the plugin', {}],
])('is false without %s', async (_, options) => {
  const result = render(options);
  await act(() => new Promise(resolve => setTimeout(resolve, 100)));
  expect(result.current).toBe(false);
});
