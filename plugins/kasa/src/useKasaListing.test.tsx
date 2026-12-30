import { mockApis, TestApiProvider } from '@backstage/frontend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { signalApiRef } from '@backstage/plugin-signals-react';
import { renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { kasaApiRef } from './api';
import { useKasaListing } from './useKasaListing';

const render = (devices: object[]) =>
  renderHook(() => useKasaListing(), {
    wrapper: ({ children }) => (
      <TestApiProvider
        apis={
          [
            [kasaApiRef, { listDevices: async () => ({ items: devices }) }],
            [signalApiRef, { subscribe: () => ({ unsubscribe: () => {} }) }],
            mockApis.permission({ authorize: AuthorizeResult.DENY }),
          ] as any
        }
      >
        <SWRConfig value={{ provider: () => new Map() }}>{children}</SWRConfig>
      </TestApiProvider>
    ),
  }).result;

it('has the devices, also by the names of their outlets', async () => {
  const result = render([
    {
      entityRef: 'resource:default/strip',
      name: 'Strip',
      type: 'power-strip',
      reachable: true,
      on: true,
      outlets: [{ outlet: 1, name: 'Monitor', on: true }],
    },
    {
      entityRef: 'resource:default/fan',
      name: 'Fan',
      reachable: false,
      on: true,
    },
  ]);
  await waitFor(() => expect(result.current.devices).toHaveLength(2));
  expect(result.current.devices).toMatchObject([
    {
      name: 'Strip',
      otherNames: ['Monitor'],
      type: 'power-strip',
      state: 'on',
      entityRef: 'resource:default/strip',
    },
    { name: 'Fan', type: undefined, state: 'offline' },
  ]);
  expect(result.current.notice).toBeUndefined();
});

it('says that there are no devices', async () => {
  const result = render([]);
  await waitFor(() => expect(result.current.notice).toBeDefined());
});
