import { Entity } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import {
  mockApis,
  renderInTestApp,
  TestApiProvider,
} from '@backstage/frontend-test-utils';
import {
  catalogApiRef,
  EntityProvider,
  entityRouteRef,
} from '@backstage/plugin-catalog-react';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import {
  UbiquitiClientImport,
  UbiquitiConnectedClient,
  UbiquitiImportPreview,
  UbiquitiImportResult,
  UbiquitiSiteRef,
} from '@beverts312/backstage-plugin-ubiquiti-common';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import { ubiquitiApiRef } from '../../api';
import { UbiquitiClientsContent } from './ClientsContent';

const SITE = { console: 'home', site: 'default' };
const PULL_REQUEST = 'https://github.test/org/catalog/pull/7';
const COMMIT = 'https://github.test/org/catalog/commit/abc';
const ACCESS_POINT = 'resource:default/ubiquiti-access-point-00005e005303';
const SWITCH = 'resource:default/ubiquiti-switch-00005e005302';

const resource = (name: string, title: string, type: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: {
    namespace: 'default',
    name,
    title,
    annotations: {
      'ubiquiti.beverts312.io/console': 'home',
      'ubiquiti.beverts312.io/site-reference': 'default',
    },
  },
  spec: { type },
});
const accessPoint = resource(
  'ubiquiti-access-point-00005e005303',
  'Garden AP',
  'ubiquiti-access-point',
);
accessPoint.metadata.annotations!['ubiquiti.beverts312.io/device-mac'] =
  '00:00:5e:00:53:03';
const site: Entity = {
  ...resource('ubiquiti-site-home-default', 'Home', 'ubiquiti-site'),
  relations: [{ type: 'dependencyOf', targetRef: ACCESS_POINT }],
};
const group = (name: string, displayName: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Group',
  metadata: { namespace: 'default', name },
  spec: { type: 'team', profile: { displayName }, children: [] },
});
const place = (name: string, title: string, spec: object): Entity => ({
  apiVersion: 'places.beverts312.io/v1alpha1',
  kind: 'Place',
  metadata: { namespace: 'default', name, title },
  spec: { owner: 'home', ...spec } as Entity['spec'],
});
const system = (name: string, title?: string): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'System',
  metadata: { namespace: 'default', name, title },
  spec: { owner: 'home' },
});
const PLACES = [
  place('house-hall', 'Hall', { type: 'room', parent: 'house' }),
  place('house-yard', 'Back yard', { type: 'outdoor', parent: 'house' }),
  place('cabin', 'Cabin', { type: 'building' }),
  place('house', 'House', { type: 'building' }),
  // Of another plugin that has the same kind.
  { ...place('shop', 'Shop', {}), apiVersion: 'example.com/v1' },
];

const client = (
  n: number,
  name: string,
  more: Partial<UbiquitiConnectedClient> = {},
): UbiquitiConnectedClient => ({
  id: `client-${n}`,
  name,
  type: 'wireless',
  macAddress: `00:00:5e:00:53:1${n}`,
  hasRandomizedMacAddress: false,
  ipAddress: `192.0.2.1${n}`,
  connectedAt: '2026-01-02T03:04:05Z',
  deviceRef: ACCESS_POINT,
  catalog: { status: 'not-in-catalog' },
  ...more,
});
const CLIENTS = [
  client(1, 'Doorbell'),
  client(2, 'Printer', { type: 'wired', deviceRef: SWITCH }),
  client(3, 'Phone', { hasRandomizedMacAddress: true }),
  client(4, 'Laptop', {
    type: 'vpn',
    macAddress: undefined,
    deviceRef: undefined,
  }),
  client(5, 'NAS', {
    catalog: { status: 'in-catalog', entityRef: 'resource:default/nas' },
  }),
  client(6, 'TV', {
    catalog: { status: 'in-pull-request', pullRequestUrl: PULL_REQUEST },
  }),
  client(7, 'Mystery', { catalog: { status: 'unknown' } }),
];

const failure = (status: number, message: string) =>
  ResponseError.fromResponse(
    new Response(
      JSON.stringify({
        error: { name: 'E', message },
        response: { statusCode: status },
      }),
      { status, headers: { 'Content-Type': 'application/json' } },
    ),
  );

async function render(
  options: {
    allowed?: boolean;
    error?: Error;
    /** May only import by pull request. */
    onlyPullRequests?: boolean;
    places?: Entity[];
    systems?: Entity[];
    /** For these kinds, the catalog fails. */
    failing?: string[];
  } = {},
) {
  const {
    allowed = true,
    error,
    onlyPullRequests = false,
    places = [],
    systems = [],
    failing = [],
  } = options;
  const api = {
    listDevices: jest.fn(),
    previewAssociation: jest.fn(),
    associateEntities: jest.fn(),
    listClients: jest.fn(async () => {
      if (error) {
        throw error;
      }
      return { items: [...CLIENTS] };
    }),
    previewImport: jest.fn(
      async (
        _site: UbiquitiSiteRef,
        clients: UbiquitiClientImport[],
      ): Promise<UbiquitiImportPreview> => ({
        files: clients.map(({ macAddress, name }) => ({
          macAddress,
          path: `ubiquiti/${name}.yaml`,
          content: `kind: Resource # ${name}`,
        })),
        problems: [],
      }),
    ),
    importClients: jest.fn(
      async (
        _site: UbiquitiSiteRef,
        _clients: UbiquitiClientImport[],
        { direct }: { direct?: boolean } = {},
      ): Promise<UbiquitiImportResult> =>
        direct
          ? { status: 'committed', commitUrl: COMMIT }
          : { status: 'created', pullRequestUrl: PULL_REQUEST },
    ),
  };
  const catalogApi = catalogApiMock({
    entities: [
      accessPoint,
      site,
      group('home', 'Household'),
      group('admins', 'Admins'),
      ...places,
      ...systems,
    ],
  });
  const getEntities = catalogApi.getEntities.bind(catalogApi);
  catalogApi.getEntities = async (request, ...rest) => {
    const { kind = '' } = (request?.filter ?? {}) as { kind?: string };
    if (failing.includes(kind)) {
      throw new Error(`No ${kind} today`);
    }
    return getEntities(request, ...rest);
  };
  await renderInTestApp(
    // Permission decisions are kept in the cache.
    <SWRConfig value={{ provider: () => new Map() }}>
      <TestApiProvider
        apis={[
          [ubiquitiApiRef, api],
          [catalogApiRef, catalogApi],
          mockApis.permission({
            authorize: ({ permission }) =>
              allowed &&
              !(
                onlyPullRequests &&
                permission.name === 'ubiquiti.client.import-direct'
              )
                ? AuthorizeResult.ALLOW
                : AuthorizeResult.DENY,
          }),
          mockApis.identity({
            userEntityRef: 'user:default/ada',
            ownershipEntityRefs: ['user:default/ada', 'group:default/home'],
          }),
        ]}
      >
        <EntityProvider entity={site}>
          <UbiquitiClientsContent />
        </EntityProvider>
      </TestApiProvider>
    </SWRConfig>,
    { mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef } },
  );
  return api;
}

const rowOf = (name: string) =>
  within(
    screen.getByRole('rowheader', { name: new RegExp(name) }).closest('tr')!,
  );
const names = () =>
  screen
    .getAllByRole('rowheader')
    .map(header => header.querySelector('p')!.textContent);
const checkboxOf = (name: string) => rowOf(name).getByRole('checkbox');
const button = (name: string | RegExp) => screen.getByRole('button', { name });

async function pick(label: string, option: string) {
  await userEvent.click(button(new RegExp(`${label}$`)));
  await userEvent.click(await screen.findByRole('option', { name: option }));
}

/** Opens the dialog for some clients. */
async function startImport(...clients: string[]) {
  await screen.findByRole('heading', { name: '7 connected clients' });
  for (const name of clients) {
    await userEvent.click(checkboxOf(name));
  }
  await userEvent.click(button(`Import ${clients.length}`));
  const dialog = within(await screen.findByRole('dialog'));
  await waitFor(() =>
    expect(dialog.getByRole('combobox', { name: /Owner/ })).toHaveValue(
      'Household',
    ),
  );
  return dialog;
}

describe('clients', () => {
  it('shows each catalog status, and what can be selected', async () => {
    await render();
    expect(
      await screen.findByRole('heading', { name: '7 connected clients' }),
    ).toBeInTheDocument();
    expect(names()).toEqual([
      'Doorbell',
      'Laptop',
      'Mystery',
      'NAS',
      'Phone',
      'Printer',
      'TV',
    ]);
    expect(
      rowOf('Doorbell').getByText('Not in the catalog'),
    ).toBeInTheDocument();
    expect(rowOf('NAS').getByRole('link', { name: /nas/ })).toHaveAttribute(
      'href',
      '/catalog/default/resource/nas',
    );
    expect(
      rowOf('TV').getByRole('link', { name: /In a pull request/ }),
    ).toHaveAttribute('href', PULL_REQUEST);
    expect(rowOf('Mystery').getByText('Not known')).toBeInTheDocument();
    expect(
      screen.getByText(/The catalog repo can't be read/),
    ).toBeInTheDocument();
    expect(
      rowOf('Laptop').getByText("VPN clients can't be imported"),
    ).toBeInTheDocument();
    expect(rowOf('Phone').getByText(/Randomized MAC/)).toBeInTheDocument();

    for (const name of ['Doorbell', 'Phone', 'Printer']) {
      expect(checkboxOf(name)).toBeEnabled();
    }
    for (const name of ['Laptop', 'Mystery', 'NAS', 'TV']) {
      expect(checkboxOf(name)).toBeDisabled();
    }
  });

  it('filters', async () => {
    await render();
    await screen.findByRole('heading', { name: '7 connected clients' });
    await pick('Connection', 'Wired');
    expect(names()).toEqual(['Printer']);
    expect(
      screen.getByRole('heading', { name: '1 of 7 connected clients' }),
    ).toBeInTheDocument();
    await pick('Connection', 'All');
    await pick('Connected to', 'Garden AP');
    expect(names()).not.toContain('Printer');
    await pick('Catalog', 'In the catalog');
    expect(names()).toEqual(['NAS']);
    await pick('Catalog', 'All');
    await pick('Connected to', 'All');

    const search = screen.getByRole('searchbox', { name: 'Search clients' });
    await userEvent.type(search, '53:12');
    expect(names()).toEqual(['Printer']);
    await userEvent.clear(search);
    await userEvent.type(search, 'nothing like it');
    expect(
      screen.getByText('No client matches the filters.'),
    ).toBeInTheDocument();
  });

  it('leaves randomized MAC addresses out of "select all"', async () => {
    await render();
    await screen.findByRole('heading', { name: '7 connected clients' });
    const all = () => screen.getAllByRole('checkbox')[0];
    await userEvent.click(all());
    expect(checkboxOf('Doorbell')).toBeChecked();
    expect(checkboxOf('Printer')).toBeChecked();
    expect(checkboxOf('Phone')).not.toBeChecked();
    expect(button('Import 2')).toBeEnabled();
    // Everything it can select is, so it clears that.
    await userEvent.click(all());
    expect(checkboxOf('Doorbell')).not.toBeChecked();
    expect(button('Import')).toBeDisabled();
  });

  it('keeps what is selected when a filter hides it', async () => {
    await render();
    await screen.findByRole('heading', { name: '7 connected clients' });
    await userEvent.click(checkboxOf('Doorbell'));
    await pick('Connection', 'Wired');
    await userEvent.click(checkboxOf('Printer'));
    expect(button('Import 2')).toBeEnabled();
    await userEvent.click(button('Clear selection'));
    expect(button('Import')).toBeDisabled();
  });

  it('only shows them to those who may not import', async () => {
    await render({ allowed: false });
    expect(
      await screen.findByRole('heading', { name: '7 connected clients' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Import/ }),
    ).not.toBeInTheDocument();
  });

  it('gets them again on request', async () => {
    const { listClients } = await render();
    await screen.findByRole('heading', { name: '7 connected clients' });
    listClients.mockResolvedValue({ items: [CLIENTS[0]] });
    await userEvent.click(button('Refresh'));
    expect(
      await screen.findByRole('heading', { name: '1 connected client' }),
    ).toBeInTheDocument();
    listClients.mockResolvedValue({ items: [] });
    await userEvent.click(button('Refresh'));
    expect(
      await screen.findByText('No clients are connected.'),
    ).toBeInTheDocument();
  });

  it.each([
    [403, 'You are not allowed to see the connected clients'],
    [404, 'This site was not found in UniFi'],
    [503, "The UniFi console can't be reached"],
    [500, 'Could not get the connected clients'],
  ])('says why there are none after a %d', async (status, text) => {
    await render({ error: await failure(status, 'It broke') });
    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});

describe('import', () => {
  it('opens a pull request', async () => {
    const { previewImport, importClients, listClients } = await render();
    const dialog = await startImport('Doorbell', 'Phone');
    expect(
      dialog.getByText('This client uses a randomized MAC address'),
    ).toBeInTheDocument();
    const phone = within(dialog.getByRole('group', { name: 'Phone' }));
    const name = phone.getByRole('textbox', { name: /Name/ });
    expect(name).toHaveValue('phone');
    await userEvent.clear(name);
    await userEvent.type(name, 'adas-phone');
    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }));

    expect(
      await dialog.findByText('kind: Resource # adas-phone'),
    ).toBeInTheDocument();
    expect(importClients).not.toHaveBeenCalled();
    await userEvent.click(
      dialog.getByRole('button', { name: 'Open pull request' }),
    );
    expect(
      await dialog.findByRole('link', { name: /See the pull request/ }),
    ).toHaveAttribute('href', PULL_REQUEST);

    const expected = [
      {
        macAddress: '00:00:5e:00:53:11',
        name: 'doorbell',
        title: 'Doorbell',
        type: 'network-device',
        owner: 'group:default/home',
      },
      {
        macAddress: '00:00:5e:00:53:13',
        name: 'adas-phone',
        title: 'Phone',
        type: 'network-device',
        owner: 'group:default/home',
      },
    ];
    expect(previewImport).toHaveBeenCalledWith(SITE, expected);
    expect(importClients).toHaveBeenCalledWith(SITE, expected);
    expect(listClients).toHaveBeenCalledTimes(2);
    await userEvent.click(dialog.getByRole('button', { name: 'Done' }));
    expect(button('Import')).toBeDisabled();
  });

  it('marks what is wrong with some of them', async () => {
    const { previewImport, importClients } = await render();
    const dialog = await startImport('Doorbell', 'Printer', 'Phone');
    previewImport.mockResolvedValueOnce({
      files: [],
      problems: [
        {
          macAddress: '00:00:5e:00:53:11',
          field: 'name',
          message: 'The name is taken',
        },
        {
          macAddress: '00:00:5e:00:53:13',
          field: 'macAddress',
          message: 'It is no longer connected',
        },
      ],
    });
    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }));
    expect(
      await dialog.findByText('There are problems with 2 clients'),
    ).toBeInTheDocument();
    const doorbell = within(dialog.getByRole('group', { name: 'Doorbell' }));
    const name = doorbell.getByRole('textbox', { name: /Name/ });
    expect(name).toBeInvalid();
    expect(name).toHaveAccessibleDescription(/The name is taken/);
    expect(
      within(dialog.getByRole('group', { name: 'Printer' })).getByRole(
        'textbox',
        { name: /Name/ },
      ),
    ).toBeValid();

    await userEvent.type(name, '-2');
    expect(name).toBeValid();
    expect(dialog.getByText('It is no longer connected')).toBeInTheDocument();
    await userEvent.click(
      dialog.getByRole('button', { name: 'Leave out Phone' }),
    );
    expect(dialog.queryByText(/problem/)).not.toBeInTheDocument();

    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }));
    await userEvent.click(
      await dialog.findByRole('button', { name: 'Open pull request' }),
    );
    await dialog.findByText(/that adds 2 clients/);
    expect(importClients.mock.calls[0][1].map(c => c.name)).toEqual([
      'doorbell-2',
      'printer',
    ]);
  });

  it('keeps what was typed when the pull request fails', async () => {
    const { importClients } = await render();
    const dialog = await startImport('Doorbell');
    const field = (name: RegExp) => dialog.getByRole('textbox', { name });
    await userEvent.clear(field(/Name/));
    await userEvent.type(field(/Name/), 'front-door');
    await userEvent.clear(field(/Type/));
    await userEvent.type(field(/Type/), 'camera');
    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }));
    importClients.mockRejectedValueOnce(
      await failure(503, 'GitHub is not available'),
    );
    await userEvent.click(
      await dialog.findByRole('button', { name: 'Open pull request' }),
    );
    expect(await dialog.findByRole('alert')).toHaveTextContent(
      'GitHub is not available',
    );

    await userEvent.click(dialog.getByRole('button', { name: 'Back' }));
    expect(dialog.queryByRole('alert')).not.toBeInTheDocument();
    expect(field(/Name/)).toHaveValue('front-door');
    expect(field(/Type/)).toHaveValue('camera');
    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }));
    await userEvent.click(
      await dialog.findByRole('button', { name: 'Open pull request' }),
    );
    expect(await dialog.findByText('Pull request opened')).toBeInTheDocument();
  });

  it('can put each client in a place', async () => {
    const { previewImport, importClients } = await render({ places: PLACES });
    const dialog = await startImport('Doorbell', 'Printer', 'Phone');
    const placeOf = async (name: string) =>
      within(dialog.getByRole('group', { name })).findByRole('combobox', {
        name: /Place/,
      });
    const choose = async (name: string, option: string) => {
      await userEvent.click(await placeOf(name));
      await userEvent.click(
        await screen.findByRole('option', { name: option }),
      );
    };
    await userEvent.click(await placeOf('Doorbell'));
    expect(
      (await screen.findAllByRole('option')).map(o => o.textContent),
    ).toEqual(['Cabin', 'House', 'House / Back yard', 'House / Hall']);
    await userEvent.click(screen.getByRole('option', { name: 'House / Hall' }));
    await choose('Printer', 'Cabin');
    // It can be taken back.
    await choose('Phone', 'Cabin');
    await userEvent.clear(await placeOf('Phone'));
    await userEvent.tab(); // closes the list

    previewImport.mockResolvedValueOnce({
      files: [],
      problems: [
        {
          macAddress: '00:00:5e:00:53:12',
          field: 'place',
          message: 'The place is gone',
        },
      ],
    });
    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }));
    await dialog.findByText('There is a problem with 1 client');
    expect(await placeOf('Printer')).toHaveAccessibleDescription(
      /The place is gone/,
    );
    await choose('Printer', 'House');
    expect(dialog.queryByText(/problem/)).not.toBeInTheDocument();

    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }));
    await userEvent.click(
      await dialog.findByRole('button', { name: 'Open pull request' }),
    );
    await dialog.findByText('Pull request opened');
    expect(
      Object.fromEntries(
        importClients.mock.calls[0][1].map(c => [c.title, c.place]),
      ),
    ).toEqual({
      Doorbell: 'place:default/house-hall',
      Printer: 'place:default/house',
      Phone: undefined,
    });
  });

  it('can put each client in a system', async () => {
    const { importClients, previewImport } = await render({
      systems: [system('network', 'Home network'), system('alarm')],
    });
    const dialog = await startImport('Doorbell', 'Printer');
    const field = await within(
      dialog.getByRole('group', { name: 'Doorbell' }),
    ).findByRole('combobox', { name: /System/ });
    await userEvent.click(field);
    expect(
      (await screen.findAllByRole('option')).map(o => o.textContent),
    ).toEqual(['alarm', 'Home network']);
    await userEvent.click(screen.getByRole('option', { name: 'alarm' }));
    previewImport.mockResolvedValueOnce({
      files: [],
      problems: [
        {
          macAddress: '00:00:5e:00:53:11',
          field: 'system',
          message: 'The system is gone',
        },
      ],
    });
    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }));
    await dialog.findByText('There is a problem with 1 client');
    expect(field).toHaveAccessibleDescription(/The system is gone/);
    await userEvent.click(field);
    await userEvent.click(
      await screen.findByRole('option', { name: 'Home network' }),
    );
    expect(dialog.queryByText(/problem/)).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }));
    await userEvent.click(
      await dialog.findByRole('button', { name: 'Open pull request' }),
    );
    await dialog.findByText('Pull request opened');
    expect(importClients.mock.calls[0][1].map(c => c.system)).toEqual([
      'system:default/network',
      undefined,
    ]);
  });

  it('can say which clients are Kasa devices', async () => {
    const { importClients, previewImport } = await render();
    const dialog = await startImport('Doorbell', 'Printer', 'Phone');
    const field = (name: string) =>
      within(dialog.getByRole('group', { name })).getByRole('button', {
        name: /Kasa device/,
      });
    const choose = async (name: string, type: string) => {
      await userEvent.click(field(name));
      await userEvent.click(await screen.findByRole('option', { name: type }));
    };
    expect(field('Doorbell')).toHaveTextContent('No');
    await choose('Printer', 'Power strip');
    expect(field('Printer')).toHaveTextContent('Power strip');
    expect(dialog.getByText(/unless its file/)).toBeInTheDocument();
    // It can be taken back.
    await choose('Phone', 'Dimmer');
    await choose('Phone', 'No');

    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }));
    await userEvent.click(await dialog.findByRole('button', { name: 'Back' }));
    expect(field('Printer')).toHaveTextContent('Power strip');
    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }));
    await userEvent.click(
      await dialog.findByRole('button', { name: 'Open pull request' }),
    );
    await dialog.findByText('Pull request opened');
    const sent = importClients.mock.calls[0][1];
    expect(sent.map(c => [c.title, c.kasaType])).toEqual([
      ['Doorbell', undefined],
      ['Phone', undefined],
      ['Printer', 'power-strip'],
    ]);
    expect(previewImport).toHaveBeenLastCalledWith(SITE, sent);
  });

  it('can import without a pull request', async () => {
    const { importClients, listClients } = await render();
    const dialog = await startImport('Doorbell');
    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }));
    const direct = await dialog.findByRole('button', {
      name: 'Import directly',
    });
    importClients.mockRejectedValueOnce(
      await failure(409, "The branch 'main' does not accept direct commits"),
    );
    await userEvent.click(direct);
    expect(await dialog.findByRole('alert')).toHaveTextContent(
      /Could not import directly.*does not accept direct commits/,
    );
    await userEvent.click(direct);
    expect(
      await dialog.findByRole('link', { name: /See the commit/ }),
    ).toHaveAttribute('href', COMMIT);
    expect(dialog.getByText('Imported')).toBeInTheDocument();
    expect(dialog.queryByText(/merged/)).not.toBeInTheDocument();
    expect(importClients).toHaveBeenLastCalledWith(SITE, [expect.anything()], {
      direct: true,
    });
    expect(listClients).toHaveBeenCalledTimes(2);
  });

  it('only offers a pull request to those who may not commit', async () => {
    await render({ onlyPullRequests: true });
    const dialog = await startImport('Doorbell');
    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }));
    await dialog.findByRole('button', { name: 'Open pull request' });
    expect(
      dialog.queryByRole('button', { name: 'Import directly' }),
    ).not.toBeInTheDocument();
  });

  it('does not ask for a place when there are none', async () => {
    await render();
    const dialog = await startImport('Doorbell');
    expect(
      dialog.queryByRole('combobox', { name: /Place/ }),
    ).not.toBeInTheDocument();
  });

  it('can import when the places and systems can not be read', async () => {
    await render({ failing: ['Place', 'System'] });
    const dialog = await startImport('Doorbell');
    expect(await dialog.findByText(/No Place today/)).toBeInTheDocument();
    expect(await dialog.findByText(/No System today/)).toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: 'Preview' }));
    expect(
      await dialog.findByRole('button', { name: 'Open pull request' }),
    ).toBeInTheDocument();
  });

  it('works by keyboard', async () => {
    const { importClients } = await render();
    await screen.findByRole('heading', { name: '7 connected clients' });
    checkboxOf('Doorbell').focus();
    await userEvent.keyboard(' ');
    button('Import 1').focus();
    await userEvent.keyboard('{Enter}');
    const dialog = within(await screen.findByRole('dialog'));
    const preview = dialog.getByRole('button', { name: 'Preview' });
    await waitFor(() => expect(preview).toBeEnabled());
    for (let i = 0; i < 20 && document.activeElement !== preview; i++) {
      await userEvent.tab();
    }
    expect(preview).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const open = await dialog.findByRole('button', {
      name: 'Open pull request',
    });
    for (let i = 0; i < 20 && document.activeElement !== open; i++) {
      await userEvent.tab();
    }
    expect(open).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await dialog.findByText('Pull request opened');
    expect(importClients).toHaveBeenCalledTimes(1);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
