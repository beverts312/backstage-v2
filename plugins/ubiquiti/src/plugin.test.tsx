import { Entity } from '@backstage/catalog-model';
import { ResponseError } from '@backstage/errors';
import { renderTestApp } from '@backstage/frontend-test-utils';
import { catalogApiRef, entityRouteRef } from '@backstage/plugin-catalog-react';
import {
  catalogApiMock,
  createTestEntityPage,
} from '@backstage/plugin-catalog-react/testUtils';
import { UbiquitiDeviceStatus } from '@beverts312/backstage-plugin-ubiquiti-common';
import { act, screen, within } from '@testing-library/react';
import { ubiquitiApiRef } from './api';
import {
  deviceCard,
  siteAssociatedCard,
  siteDevicesCard,
  siteDevicesContent,
  siteOverviewCard,
} from './plugin';

const SITE_ANNOTATIONS = {
  'ubiquiti.beverts312.io/console': 'home',
  'ubiquiti.beverts312.io/site-reference': 'default',
};
const resource = (
  name: string,
  title: string,
  type: string,
  annotations = {},
): Entity => ({
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Resource',
  metadata: { namespace: 'default', name, title, annotations },
  spec: { type },
});
const device = (type: string, n: number, title: string, model: string) => {
  const entity = resource(
    `ubiquiti-${type}-00005e00530${n}`,
    title,
    `ubiquiti-${type}`,
    {
      ...SITE_ANNOTATIONS,
      'ubiquiti.beverts312.io/device-mac': `00:00:5e:00:53:0${n}`,
    },
  );
  entity.metadata.description = model;
  return entity;
};
const router = device('router', 1, 'Router', 'UDM Pro');
const officeSwitch = device('switch', 2, 'Office switch', 'USW 24');
const accessPoint = device('access-point', 3, 'Garden AP', 'U6 Mesh');
const nas = resource('nas', 'NAS', 'server');

const siteWith = (...refs: string[]): Entity => ({
  ...resource(
    'ubiquiti-site-home-default',
    'Home',
    'ubiquiti-site',
    SITE_ANNOTATIONS,
  ),
  relations: refs.map(name => ({
    type: 'dependencyOf',
    targetRef: `resource:default/${name}`,
  })),
});
const site = siteWith(
  ...[router, officeSwitch, accessPoint, nas].map(e => e.metadata.name),
  'gone',
);

const statusOf = (
  entity: Entity,
  state: string,
  n: number,
): UbiquitiDeviceStatus => ({
  type: entity.spec!.type!.toString().replace('ubiquiti-', '') as any,
  macAddress: entity.metadata.annotations!['ubiquiti.beverts312.io/device-mac'],
  name: entity.metadata.title!,
  model: entity.metadata.description!,
  state,
  ipAddress: `192.0.2.${n}`,
  firmwareVersion: '7.0.1',
});
const items = [
  statusOf(router, 'ONLINE', 1),
  statusOf(officeSwitch, 'GETTING_READY', 2),
  statusOf(accessPoint, 'OFFLINE', 3),
];

const failure = (status: number) =>
  ResponseError.fromResponse(
    new Response(
      JSON.stringify({
        error: { name: 'E', message: 'It broke' },
        response: { statusCode: status },
      }),
      { status, headers: { 'Content-Type': 'application/json' } },
    ),
  );

function render(
  extension:
    | typeof deviceCard
    | typeof siteAssociatedCard
    | typeof siteDevicesCard
    | typeof siteDevicesContent
    | typeof siteOverviewCard,
  entity: Entity,
  options: { listDevices?: () => Promise<any>; catalogApi?: any } = {},
) {
  const listDevices = jest.fn(options.listDevices ?? (async () => ({ items })));
  renderTestApp({
    extensions: [createTestEntityPage({ entity }), extension],
    apis: [
      [ubiquitiApiRef, { listDevices }],
      [
        catalogApiRef,
        options.catalogApi ??
          catalogApiMock({
            entities: [router, officeSwitch, accessPoint, nas, site],
          }),
      ],
    ],
    mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
  } as Parameters<typeof renderTestApp>[0]);
  return { listDevices };
}

const valueOf = (label: string) =>
  screen.getByText(label).closest('dt')!.nextElementSibling;

const failingCatalog = () =>
  catalogApiMock.mock({
    getEntitiesByRefs: async () => {
      throw new Error('No catalog');
    },
  });

describe('site overview', () => {
  it('has the console status and counts', async () => {
    const { listDevices } = render(siteOverviewCard, site);
    expect(await screen.findByText('Connected')).toBeInTheDocument();
    expect(await screen.findByText('1 (1 offline)')).toBeInTheDocument();
    expect(valueOf('Console')).toHaveTextContent('home');
    expect(valueOf('Routers')).toHaveTextContent(/^1$/);
    expect(valueOf('Switches')).toHaveTextContent(/^1$/);
    expect(valueOf('Access points')).toHaveTextContent('1 (1 offline)');
    expect(valueOf('Associated entities')).toHaveTextContent(/^2$/);
    expect(listDevices).toHaveBeenCalledWith({
      console: 'home',
      site: 'default',
    });
  });

  it.each([
    [403, /not allowed to see the live status/],
    [404, /not found in UniFi/],
    [503, /console can't be reached/],
    [500, /It broke/],
  ])('says why there is no status on a %d, with counts', async (code, text) => {
    render(siteOverviewCard, site, {
      listDevices: async () => {
        throw await failure(code);
      },
    });
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(await screen.findAllByText('1')).toHaveLength(3);
    expect(screen.queryByText('Console status')).toBeNull();
  });

  it('says when the catalog can not be read', async () => {
    render(siteOverviewCard, site, { catalogApi: failingCatalog() });
    expect(await screen.findByRole('alert')).toHaveTextContent('No catalog');
    expect(await screen.findByText('Connected')).toBeInTheDocument();
  });
});

describe('site devices', () => {
  const rowOf = async (name: string) =>
    within((await screen.findByRole('link', { name })).closest('li')!);

  it('lists the devices with their live status', async () => {
    render(siteDevicesCard, site);
    const row = await rowOf('Router');
    expect(row.getByText('Router, UDM Pro')).toBeInTheDocument();
    expect(await row.findByText('Online')).toBeInTheDocument();
    expect(
      (await rowOf('Office switch')).getByText('Getting ready'),
    ).toBeInTheDocument();
    expect((await rowOf('Garden AP')).getByText('Offline')).toBeInTheDocument();
    const list = screen.getByRole('link', { name: 'Router' }).closest('ul')!;
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByRole('link', { name: 'Router' })).toHaveAttribute(
      'href',
      '/catalog/default/resource/ubiquiti-router-00005e005301',
    );
  });

  it('still lists the devices without a live status', async () => {
    render(siteDevicesCard, site, {
      listDevices: async () => {
        throw await failure(503);
      },
    });
    expect(
      await (await rowOf('Router')).findByText('Status not known'),
    ).toBeInTheDocument();
  });

  it('says when a device is not in UniFi', async () => {
    render(siteDevicesCard, site, { listDevices: async () => ({ items: [] }) });
    expect(
      await (await rowOf('Router')).findByText('Not found in UniFi'),
    ).toBeInTheDocument();
  });

  it('says when there are no devices', async () => {
    render(siteDevicesCard, siteWith('nas'));
    expect(await screen.findByText(/no routers, switches/)).toBeInTheDocument();
  });

  it('refreshes, and does not keep a status that may be old', async () => {
    let answer = async (): Promise<any> => ({ items });
    render(siteDevicesCard, site, { listDevices: () => answer() });
    expect(
      await (await rowOf('Router')).findByText('Online'),
    ).toBeInTheDocument();
    answer = async () => {
      throw await failure(503);
    };
    // As when the tab is opened again.
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(
      await (await rowOf('Router')).findByText('Status not known'),
    ).toBeInTheDocument();
  });
});

describe('devices tab', () => {
  const rowOf = (name: RegExp) => screen.findByRole('row', { name });

  it('has the status, addresses and firmware of each device', async () => {
    render(siteDevicesContent, site);
    expect(
      await screen.findByRole('heading', { name: '3 devices' }),
    ).toBeInTheDocument();
    expect(await screen.findByText('Online')).toBeInTheDocument();
    const row = await rowOf(/Garden AP/);
    for (const text of [
      'U6 Mesh',
      'Access point',
      'Offline',
      '192.0.2.3',
      '00:00:5e:00:53:03',
      '7.0.1',
    ]) {
      expect(within(row).getByText(text)).toBeInTheDocument();
    }
    expect(
      within(row).getByRole('link', { name: 'Garden AP' }),
    ).toHaveAttribute(
      'href',
      '/catalog/default/resource/ubiquiti-access-point-00005e005303',
    );
    // Not the NAS, which is only associated with the site.
    expect(screen.getAllByRole('row')).toHaveLength(4);
  });

  it('shows what the catalog has without a live status', async () => {
    render(siteDevicesContent, site, {
      listDevices: async () => {
        throw await failure(503);
      },
    });
    expect(await screen.findByText(/can't be reached/)).toBeInTheDocument();
    const row = await rowOf(/Garden AP/);
    expect(within(row).getByText('Status not known')).toBeInTheDocument();
    expect(within(row).getByText('U6 Mesh')).toBeInTheDocument();
    expect(within(row).getByText('00:00:5e:00:53:03')).toBeInTheDocument();
  });

  it('says when there are no devices', async () => {
    render(siteDevicesContent, siteWith('nas'));
    expect(await screen.findByText(/no routers, switches/)).toBeInTheDocument();
  });

  it('says when the catalog can not be read', async () => {
    render(siteDevicesContent, site, { catalogApi: failingCatalog() });
    expect(await screen.findByRole('alert')).toHaveTextContent('No catalog');
  });
});

describe('associated entities', () => {
  it('lists them, and shows the ones that are gone', async () => {
    render(siteAssociatedCard, site);
    expect(await screen.findByRole('link', { name: 'NAS' })).toHaveAttribute(
      'href',
      '/catalog/default/resource/nas',
    );
    const gone = screen.getByText('resource:default/gone').closest('li')!;
    expect(gone).toHaveTextContent('Not in the catalog');
    expect(within(gone.closest('ul')!).getAllByRole('listitem')).toHaveLength(
      2,
    );
  });

  it('says when there are none', async () => {
    render(siteAssociatedCard, siteWith(router.metadata.name));
    expect(await screen.findByText(/No other entities/)).toBeInTheDocument();
  });

  it('says when the catalog can not be read', async () => {
    render(siteAssociatedCard, site, { catalogApi: failingCatalog() });
    expect(await screen.findByRole('alert')).toHaveTextContent('No catalog');
  });
});

describe('device', () => {
  it.each([
    ['router', router, 'Online', '192.0.2.1'],
    ['switch', officeSwitch, 'Getting ready', '192.0.2.2'],
    ['access point', accessPoint, 'Offline', '192.0.2.3'],
  ])('shows the status of a %s', async (_, entity, state, ip) => {
    render(deviceCard, entity);
    expect(await screen.findByText(state)).toBeInTheDocument();
    expect(valueOf('Model')).toHaveTextContent(entity.metadata.description!);
    expect(valueOf('Firmware')).toHaveTextContent('7.0.1');
    expect(valueOf('IP address')).toHaveTextContent(ip);
    expect(
      within(valueOf('Site') as HTMLElement).getByRole('link'),
    ).toHaveAttribute(
      'href',
      '/catalog/default/resource/ubiquiti-site-home-default',
    );
  });

  it.each([
    [403, /not allowed/],
    [503, /can't be reached/],
  ])('shows what the catalog has on a %d', async (code, text) => {
    render(deviceCard, router, {
      listDevices: async () => {
        throw await failure(code);
      },
    });
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(valueOf('Model')).toHaveTextContent('UDM Pro');
    expect(screen.queryByText('IP address')).toBeNull();
  });
});

it('shows nothing on other entities', async () => {
  const { listDevices } = render(deviceCard, nas);
  render(siteOverviewCard, nas);
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 50));
  });
  expect(screen.queryByText(/^UniFi/)).toBeNull();
  expect(listDevices).not.toHaveBeenCalled();
});
