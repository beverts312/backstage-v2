import { ResponseError } from '@backstage/errors';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import {
  AuthorizeResult,
  createPermission,
} from '@backstage/plugin-permission-common';
import { signalApiRef } from '@backstage/plugin-signals-react';
import { LightWithState } from '@beverts312/backstage-plugin-lights-common';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { LightClient } from '../LightStore';
import { LightTexts } from '../types';
import { useLight } from '../useLight';
import { LightControls } from './LightControls';

const permission = createPermission({
  name: 'test.lights.control',
  attributes: { action: 'update' },
});

const texts: LightTexts = {
  unreachable: 'It has no signal.',
  offline: { title: 'The hub is off', description: 'Turn it on.' },
  notFound: { title: 'No such light', description: 'It was removed.' },
};

const lamp = (on: boolean, reachable = true): LightWithState => ({
  capabilities: { brightness: true, color: false },
  state: { on, brightness: 50, reachable },
});

const failure = (statusCode: number) =>
  ResponseError.fromResponse(
    new Response(
      JSON.stringify({
        error: { name: 'Error', message: 'x' },
        response: { statusCode },
      }),
      {
        status: statusCode,
        headers: { 'Content-Type': 'application/json' },
      },
    ),
  );

const concerns = (event: { id: string }) => event.id === 'lamp';

function Lamp({ client }: { client: LightClient }) {
  const { snapshot, change } = useLight({ client, channel: 'test', concerns });
  return (
    <LightControls
      snapshot={snapshot}
      onChange={change}
      permission={permission}
      texts={texts}
    />
  );
}

async function render(client: LightClient, options = { signals: true }) {
  const authorize = jest.fn(
    async (request: { permission: { name: string } }) => ({
      result:
        request.permission.name === permission.name
          ? AuthorizeResult.ALLOW
          : AuthorizeResult.DENY,
    }),
  );
  const subscribe = jest.fn((_channel: string, _onMessage: any) => ({
    unsubscribe: () => {},
  }));
  await renderInTestApp(
    <TestApiProvider
      apis={[
        mockApis.permission.mock({ authorize: authorize as any }),
        ...(options.signals ? [[signalApiRef, { subscribe }] as const] : []),
      ]}
    >
      <SWRConfig value={{ provider: () => new Map() }}>
        <Lamp client={client} />
      </SWRConfig>
    </TestApiProvider>,
  );
  return { subscribe };
}

describe('LightControls', () => {
  it('changes a light with the given client and permission', async () => {
    const client = {
      load: jest.fn(async () => lamp(true)),
      change: jest.fn(async () => lamp(false)),
    };
    await render(client);
    const power = await screen.findByRole('switch', { name: 'On' });
    await waitFor(() => expect(power).toBeEnabled());
    fireEvent.click(power);
    await waitFor(() => expect(power).not.toBeChecked());
    expect(client.change).toHaveBeenCalledWith({ on: false });
  });

  it('reloads for messages on the given channel about this light', async () => {
    const client = {
      load: jest.fn(async () => lamp(true)),
      change: jest.fn(),
    };
    const { subscribe } = await render(client);
    const power = await screen.findByRole('switch', { name: 'On' });
    expect(subscribe).toHaveBeenCalledWith('test', expect.any(Function));
    const emit = subscribe.mock.lastCall![1];
    client.load.mockClear();
    client.load.mockResolvedValue(lamp(false));
    await act(async () => emit({ id: 'other' }));
    expect(client.load).not.toHaveBeenCalled();
    await act(async () => emit({ id: 'lamp' }));
    await waitFor(() => expect(power).not.toBeChecked());
  });

  it('works without signals', async () => {
    await render(
      { load: async () => lamp(true), change: jest.fn() },
      { signals: false },
    );
    expect(await screen.findByRole('switch', { name: 'On' })).toBeChecked();
  });

  it('uses the given text for a light that is not reachable', async () => {
    await render({ load: async () => lamp(true, false), change: jest.fn() });
    expect(await screen.findByText(texts.unreachable)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'On' })).toBeDisabled();
  });

  it.each([
    [503, texts.offline.title],
    [404, texts.notFound.title],
  ])('uses the given text for a %s', async (status, title) => {
    const error = await failure(status);
    await render({
      load: async () => {
        throw error;
      },
      change: jest.fn(),
    });
    expect(await screen.findByText(title)).toBeInTheDocument();
  });
});
