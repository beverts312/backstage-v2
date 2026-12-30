import { ResponseError } from '@backstage/errors';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { signalApiRef } from '@backstage/plugin-signals-react';
import {
  RingLinkInfo,
  RingSignal,
} from '@beverts312/backstage-plugin-ring-common';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { ringApiRef } from '../api';
import { rootRouteRef } from '../routes';
import { AccountPage } from './AccountPage';
import { LinkPage } from './LinkPage';

const failure = (status: number, message: string) =>
  ResponseError.fromResponse(
    new Response(
      JSON.stringify({
        error: { name: 'E', message },
        response: { statusCode: status },
      }),
      {
        status,
        headers: { 'Content-Type': 'application/json' },
      },
    ),
  );

async function render(
  options: {
    status?: RingLinkInfo['status'];
    error?: Error;
    allowed?: boolean;
    /** Opens the link page with this. */
    query?: string;
  } = {},
) {
  const { error, query, allowed = true } = options;
  const backend = { status: options.status ?? 'linked' };
  const api = {
    getLink: jest.fn(async (): Promise<RingLinkInfo> => {
      if (error) {
        throw error;
      }
      return { status: backend.status };
    }),
    claimLink: jest.fn(async (_: object): Promise<RingLinkInfo> => {
      backend.status = 'linked';
      return { status: 'linked' };
    }),
    unlink: jest.fn(async () => {
      backend.status = 'not-linked';
    }),
  };
  const listeners = new Set<(signal: RingSignal) => void>();
  const signals = {
    subscribe: (_channel: string, onMessage: any) => {
      listeners.add(onMessage);
      return { unsubscribe: () => listeners.delete(onMessage) };
    },
  };
  await renderInTestApp(
    <TestApiProvider
      apis={[
        [ringApiRef, api],
        [signalApiRef, signals],
        mockApis.permission({
          authorize: allowed ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
        }),
      ]}
    >
      <SWRConfig value={{ provider: () => new Map() }}>
        {query === undefined ? <AccountPage /> : <LinkPage />}
      </SWRConfig>
    </TestApiProvider>,
    {
      mountedRoutes: { '/ring': rootRouteRef },
      initialRouteEntries: [`/ring/link${query ?? ''}`],
    },
  );
  return {
    api,
    backend,
    signal: (signal: RingSignal) =>
      act(async () => listeners.forEach(listener => listener(signal))),
  };
}
const button = (name: string) => screen.findByRole('button', { name });

describe('AccountPage', () => {
  it.each([
    ['off', /Ring is not set up/],
    ['not-linked', 'No Ring account is linked'],
    ['expired', 'The link to Ring has expired'],
    ['linked', 'A Ring account is linked'],
  ] as const)('says that it is %s', async (status, text) => {
    await render({ status });
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('unlinks, after asking', async () => {
    const { api } = await render();
    await userEvent.click(await button('Unlink account'));
    expect(
      await screen.findByText(/remove it at Ring too/),
    ).toBeInTheDocument();
    expect(api.unlink).not.toHaveBeenCalled();
    await userEvent.click(await button('Unlink'));
    expect(
      await screen.findByText('No Ring account is linked'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Unlink account' })).toBeNull();
  });

  it('keeps asking if that fails', async () => {
    const { api } = await render();
    api.unlink.mockRejectedValueOnce(await failure(500, 'no database'));
    await userEvent.click(await button('Unlink account'));
    await userEvent.click(await button('Unlink'));
    expect(await screen.findByText('no database')).toBeInTheDocument();
    expect(await button('Unlink')).toBeEnabled();
  });

  it('only shows readers the state, and follows it', async () => {
    const { backend, signal } = await render({ allowed: false });
    expect(
      await screen.findByText('A Ring account is linked'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    backend.status = 'not-linked';
    await signal({ type: 'motion', deviceId: 'd' });
    expect(screen.getByText('A Ring account is linked')).toBeInTheDocument();
    await signal({ type: 'link' });
    expect(
      await screen.findByText('No Ring account is linked'),
    ).toBeInTheDocument();
  });

  it('says why it can not be seen', async () => {
    await render({
      error: await failure(403, 'You are not allowed to see Ring'),
    });
    expect(
      await screen.findByText('You are not allowed to see Ring'),
    ).toBeInTheDocument();
  });
});

describe('LinkPage', () => {
  const query = '?nonce=a-b_c&time=123';

  it('links the account, after asking', async () => {
    const { api } = await render({ status: 'not-linked', query });
    const link = await button('Link account');
    expect(api.claimLink).not.toHaveBeenCalled();
    expect(screen.queryByText(/This replaces/)).toBeNull();
    await userEvent.click(link);
    await waitFor(() =>
      expect(api.claimLink.mock.calls).toEqual([
        [{ nonce: 'a-b_c', time: '123' }],
      ]),
    );
  });

  it('warns that it replaces an account, and says why it fails', async () => {
    const { api } = await render({ query });
    expect(await screen.findByText(/This replaces/)).toBeInTheDocument();
    api.claimLink.mockRejectedValueOnce(await failure(400, 'It is too old'));
    await userEvent.click(await button('Link account'));
    expect(await screen.findByText('It is too old')).toBeInTheDocument();
    expect(await button('Link account')).toBeEnabled();
  });

  it('does not let readers link', async () => {
    await render({ query, allowed: false });
    expect(
      await screen.findByText('You are not allowed to link a Ring account'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says how to get here', async () => {
    await render({ query: '' });
    expect(await screen.findByText('Ring opens this page')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
